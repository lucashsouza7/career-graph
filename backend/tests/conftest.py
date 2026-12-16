"""Pytest configuration and lightweight in-memory AsyncSession for isolated unit tests."""

from __future__ import annotations

import operator
import os
import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.sql import operators
from sqlalchemy.sql.elements import False_, Null, True_

from app.db.models import KeyModelHealth, LlmApiKey, LlmRoutingConfig, VaultConfig


def pytest_configure() -> None:
    os.environ["OTEL_ENABLED"] = "false"


class _FakeScalars:
    def __init__(self, items: list[Any]) -> None:
        self._items = items

    def all(self) -> list[Any]:
        return list(self._items)


class _FakeResult:
    def __init__(self, items: list[Any]) -> None:
        self._items = items

    def scalars(self) -> _FakeScalars:
        return _FakeScalars(self._items)

    def scalar_one_or_none(self) -> Any | None:
        return self._items[0] if self._items else None


def _extract_rhs(expr: Any) -> Any:
    if isinstance(expr, True_):
        return True
    if isinstance(expr, False_):
        return False
    if isinstance(expr, Null):
        return None
    if hasattr(expr, "value"):
        return expr.value
    return expr


class InMemoryAsyncSession:
    """Minimal async session double supporting Sprint 02 ORM models without a live DB."""

    def __init__(self) -> None:
        self.vault_configs: dict[int, VaultConfig] = {}
        self.routing_configs: dict[int, LlmRoutingConfig] = {}
        self.api_keys: dict[uuid.UUID, LlmApiKey] = {}
        self.health_rows: dict[uuid.UUID, KeyModelHealth] = {}

    def _sync_relationships(self) -> None:
        by_key: dict[uuid.UUID, list[KeyModelHealth]] = {k: [] for k in self.api_keys}
        for health in self.health_rows.values():
            if health.key_id in by_key:
                by_key[health.key_id].append(health)
        for key_id, key_row in self.api_keys.items():
            key_row.model_health = by_key.get(key_id, [])

    def add(self, obj: Any) -> None:
        now = datetime.now(UTC)
        if isinstance(obj, VaultConfig):
            if obj.id is None:
                obj.id = 1
            if obj.updated_at is None:
                obj.updated_at = now
            self.vault_configs[obj.id] = obj
        elif isinstance(obj, LlmRoutingConfig):
            if obj.id is None:
                obj.id = 1
            if obj.updated_at is None:
                obj.updated_at = now
            self.routing_configs[obj.id] = obj
        elif isinstance(obj, LlmApiKey):
            if obj.id is None:
                obj.id = uuid.uuid4()
            if obj.created_at is None:
                obj.created_at = now
            if obj.updated_at is None:
                obj.updated_at = now
            self.api_keys[obj.id] = obj
            self._sync_relationships()
        elif isinstance(obj, KeyModelHealth):
            if obj.id is None:
                obj.id = uuid.uuid4()
            if obj.updated_at is None:
                obj.updated_at = now
            self.health_rows[obj.id] = obj
            self._sync_relationships()

    async def get(self, model: type[Any], ident: Any) -> Any | None:
        self._sync_relationships()
        if model is VaultConfig:
            return self.vault_configs.get(ident)
        if model is LlmRoutingConfig:
            return self.routing_configs.get(ident)
        if model is LlmApiKey:
            return self.api_keys.get(ident)
        if model is KeyModelHealth:
            return self.health_rows.get(ident)
        return None

    async def delete(self, obj: Any) -> None:
        if isinstance(obj, LlmApiKey):
            self.api_keys.pop(obj.id, None)
            to_remove = [hid for hid, h in self.health_rows.items() if h.key_id == obj.id]
            for hid in to_remove:
                self.health_rows.pop(hid, None)
            self._sync_relationships()
        elif isinstance(obj, KeyModelHealth):
            self.health_rows.pop(obj.id, None)
            self._sync_relationships()

    async def flush(self) -> None:
        self._sync_relationships()

    async def commit(self) -> None:
        self._sync_relationships()

    async def rollback(self) -> None:
        self._sync_relationships()

    async def refresh(self, obj: Any, attribute_names: list[str] | None = None) -> None:
        self._sync_relationships()

    def _matches_criterion(self, row: Any, criterion: Any) -> bool:
        left = getattr(criterion, "left", None)
        right = getattr(criterion, "right", None)
        op = getattr(criterion, "operator", None)
        if left is None or op is None:
            return True

        table_name = left.table.name
        col_name = left.name
        if isinstance(row, KeyModelHealth) and table_name == "llm_api_keys":
            parent = self.api_keys.get(row.key_id)
            actual = getattr(parent, col_name, None) if parent is not None else None
        else:
            actual = getattr(row, col_name, None)

        expected = _extract_rhs(right)
        if op in (operator.eq, operators.eq):
            return bool(actual == expected)
        if op in (operator.is_, operators.is_):
            return actual is expected
        if op is operators.in_op or getattr(op, "__name__", "") == "in_op":
            return actual in expected
        return True

    async def execute(self, stmt: Any) -> _FakeResult:
        self._sync_relationships()
        entity = stmt.column_descriptions[0]["entity"]
        if entity is LlmApiKey:
            items: list[Any] = list(self.api_keys.values())
        elif entity is KeyModelHealth:
            items = list(self.health_rows.values())
        elif entity is VaultConfig:
            items = list(self.vault_configs.values())
        elif entity is LlmRoutingConfig:
            items = list(self.routing_configs.values())
        else:
            items = []

        for criterion in getattr(stmt, "_where_criteria", ()):
            items = [row for row in items if self._matches_criterion(row, criterion)]

        if entity is LlmApiKey and getattr(stmt, "_order_by_clauses", ()):
            items.sort(key=lambda k: (k.priority, k.created_at))

        return _FakeResult(items)
