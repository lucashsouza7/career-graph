"""Pytest configuration and lightweight in-memory AsyncSession for isolated unit tests."""

from __future__ import annotations

import operator
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.sql import operators
from sqlalchemy.sql.dml import Delete
from sqlalchemy.sql.elements import False_, Null, True_

from app.db.models import (
    BaseCv,
    Batch,
    BatchItem,
    ChatMessage,
    ChatSession,
    FactConflict,
    JobPosting,
    KeyModelHealth,
    LlmApiKey,
    LlmRoutingConfig,
    LlmTelemetryEvent,
    MasterProfile,
    OnboardingSession,
    ProfileCoachSuggestion,
    RagFact,
    TailorRun,
    VaultConfig,
)


def pytest_configure() -> None:
    return None


class _FakeScalars:
    def __init__(self, items: list[Any]) -> None:
        self._items = items

    def all(self) -> list[Any]:
        return list(self._items)


class _FakeResult:
    def __init__(self, items: list[Any], *, rowcount: int | None = None) -> None:
        self._items = items
        self.rowcount = rowcount if rowcount is not None else len(items)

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
    """Minimal async session double supporting ORM models without a live DB."""

    def __init__(self) -> None:
        self.vault_configs: dict[int, VaultConfig] = {}
        self.routing_configs: dict[int, LlmRoutingConfig] = {}
        self.api_keys: dict[uuid.UUID, LlmApiKey] = {}
        self.health_rows: dict[uuid.UUID, KeyModelHealth] = {}
        self.base_cvs: dict[uuid.UUID, BaseCv] = {}
        self.rag_facts: dict[uuid.UUID, RagFact] = {}
        self.onboarding_sessions: dict[uuid.UUID, OnboardingSession] = {}
        self.fact_conflicts: dict[uuid.UUID, FactConflict] = {}
        self.job_postings: dict[uuid.UUID, JobPosting] = {}
        self.tailor_runs: dict[uuid.UUID, TailorRun] = {}
        self.batches: dict[uuid.UUID, Batch] = {}
        self.batch_items: dict[uuid.UUID, BatchItem] = {}
        self.chat_sessions: dict[uuid.UUID, ChatSession] = {}
        self.chat_messages: dict[uuid.UUID, ChatMessage] = {}
        self.profile_coach_suggestions: dict[uuid.UUID, ProfileCoachSuggestion] = {}
        self.master_profiles: dict[int, MasterProfile] = {}
        self.telemetry_events: dict[uuid.UUID, LlmTelemetryEvent] = {}

    @asynccontextmanager
    async def begin_nested(self) -> AsyncIterator[None]:
        yield

    def _sync_relationships(self) -> None:
        by_key: dict[uuid.UUID, list[KeyModelHealth]] = {k: [] for k in self.api_keys}
        for health in self.health_rows.values():
            if health.key_id in by_key:
                by_key[health.key_id].append(health)
        for key_id, key_row in self.api_keys.items():
            key_row.model_health = by_key.get(key_id, [])
        for conflict in self.fact_conflicts.values():
            if conflict.existing_fact_id in self.rag_facts:
                conflict.existing_fact = self.rag_facts[conflict.existing_fact_id]
        by_session: dict[uuid.UUID, list[ChatMessage]] = {sid: [] for sid in self.chat_sessions}
        for msg in self.chat_messages.values():
            if msg.session_id in by_session:
                by_session[msg.session_id].append(msg)
        for sid, cs in self.chat_sessions.items():
            cs.messages = sorted(by_session.get(sid, []), key=lambda m: m.created_at)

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
        elif isinstance(obj, BaseCv):
            if obj.id is None:
                obj.id = uuid.uuid4()
            if obj.created_at is None:
                obj.created_at = now
            self.base_cvs[obj.id] = obj
        elif isinstance(obj, RagFact):
            if obj.id is None:
                obj.id = uuid.uuid4()
            if obj.created_at is None:
                obj.created_at = now
            if obj.updated_at is None:
                obj.updated_at = now
            self.rag_facts[obj.id] = obj
            self._sync_relationships()
        elif isinstance(obj, OnboardingSession):
            if obj.id is None:
                obj.id = uuid.uuid4()
            if obj.created_at is None:
                obj.created_at = now
            if obj.updated_at is None:
                obj.updated_at = now
            self.onboarding_sessions[obj.id] = obj
        elif isinstance(obj, FactConflict):
            if obj.id is None:
                obj.id = uuid.uuid4()
            if obj.created_at is None:
                obj.created_at = now
            self.fact_conflicts[obj.id] = obj
            self._sync_relationships()
        elif isinstance(obj, JobPosting):
            if obj.id is None:
                obj.id = uuid.uuid4()
            if obj.created_at is None:
                obj.created_at = now
            if obj.updated_at is None:
                obj.updated_at = now
            self.job_postings[obj.id] = obj
        elif isinstance(obj, TailorRun):
            if obj.id is None:
                obj.id = uuid.uuid4()
            if obj.created_at is None:
                obj.created_at = now
            self.tailor_runs[obj.id] = obj
        elif isinstance(obj, Batch):
            if obj.id is None:
                obj.id = uuid.uuid4()
            if obj.created_at is None:
                obj.created_at = now
            if obj.updated_at is None:
                obj.updated_at = now
            self.batches[obj.id] = obj
        elif isinstance(obj, BatchItem):
            if obj.id is None:
                obj.id = uuid.uuid4()
            if obj.created_at is None:
                obj.created_at = now
            if obj.updated_at is None:
                obj.updated_at = now
            self.batch_items[obj.id] = obj
        elif isinstance(obj, ChatSession):
            if obj.id is None:
                obj.id = uuid.uuid4()
            if obj.created_at is None:
                obj.created_at = now
            if obj.updated_at is None:
                obj.updated_at = now
            self.chat_sessions[obj.id] = obj
            self._sync_relationships()
        elif isinstance(obj, ChatMessage):
            if obj.id is None:
                obj.id = uuid.uuid4()
            if obj.created_at is None:
                obj.created_at = now
            self.chat_messages[obj.id] = obj
            self._sync_relationships()
        elif isinstance(obj, ProfileCoachSuggestion):
            if obj.id is None:
                obj.id = uuid.uuid4()
            if obj.created_at is None:
                obj.created_at = now
            if obj.updated_at is None:
                obj.updated_at = now
            self.profile_coach_suggestions[obj.id] = obj
        elif isinstance(obj, MasterProfile):
            if obj.id is None:
                obj.id = 1
            if obj.updated_at is None:
                obj.updated_at = now
            self.master_profiles[obj.id] = obj
        elif isinstance(obj, LlmTelemetryEvent):
            if obj.id is None:
                obj.id = uuid.uuid4()
            if obj.created_at is None:
                obj.created_at = now
            self.telemetry_events[obj.id] = obj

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
        if model is BaseCv:
            return self.base_cvs.get(ident)
        if model is RagFact:
            return self.rag_facts.get(ident)
        if model is OnboardingSession:
            return self.onboarding_sessions.get(ident)
        if model is FactConflict:
            return self.fact_conflicts.get(ident)
        if model is JobPosting:
            return self.job_postings.get(ident)
        if model is TailorRun:
            return self.tailor_runs.get(ident)
        if model is Batch:
            return self.batches.get(ident)
        if model is BatchItem:
            return self.batch_items.get(ident)
        if model is ChatSession:
            return self.chat_sessions.get(ident)
        if model is ChatMessage:
            return self.chat_messages.get(ident)
        if model is ProfileCoachSuggestion:
            return self.profile_coach_suggestions.get(ident)
        if model is MasterProfile:
            return self.master_profiles.get(ident)
        if model is LlmTelemetryEvent:
            return self.telemetry_events.get(ident)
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
        elif isinstance(obj, RagFact):
            self.rag_facts.pop(obj.id, None)
            to_remove = [
                cid for cid, c in self.fact_conflicts.items() if c.existing_fact_id == obj.id
            ]
            for cid in to_remove:
                self.fact_conflicts.pop(cid, None)
            self._sync_relationships()
        elif isinstance(obj, JobPosting):
            self.job_postings.pop(obj.id, None)
        elif isinstance(obj, TailorRun):
            self.tailor_runs.pop(obj.id, None)
        elif isinstance(obj, Batch):
            self.batches.pop(obj.id, None)
            for bid in [k for k, v in self.batch_items.items() if v.batch_id == obj.id]:
                self.batch_items.pop(bid, None)
        elif isinstance(obj, BatchItem):
            self.batch_items.pop(obj.id, None)
        elif isinstance(obj, ChatSession):
            self.chat_sessions.pop(obj.id, None)
            for mid in [k for k, v in self.chat_messages.items() if v.session_id == obj.id]:
                self.chat_messages.pop(mid, None)
            self._sync_relationships()
        elif isinstance(obj, ChatMessage):
            self.chat_messages.pop(obj.id, None)
            self._sync_relationships()
        elif isinstance(obj, ProfileCoachSuggestion):
            self.profile_coach_suggestions.pop(obj.id, None)
        elif isinstance(obj, MasterProfile):
            self.master_profiles.pop(obj.id, None)
        elif isinstance(obj, BaseCv):
            self.base_cvs.pop(obj.id, None)
        elif isinstance(obj, OnboardingSession):
            self.onboarding_sessions.pop(obj.id, None)
        elif isinstance(obj, FactConflict):
            self.fact_conflicts.pop(obj.id, None)
        elif isinstance(obj, LlmRoutingConfig):
            self.routing_configs.pop(obj.id, None)
        elif isinstance(obj, VaultConfig):
            self.vault_configs.pop(obj.id, None)
        elif isinstance(obj, LlmTelemetryEvent):
            self.telemetry_events.pop(obj.id, None)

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
        if op in (operator.lt, operators.lt):
            return actual is not None and bool(actual < expected)
        if op in (operator.le, operators.le):
            return actual is not None and bool(actual <= expected)
        if op in (operator.gt, operators.gt):
            return actual is not None and bool(actual > expected)
        if op in (operator.ge, operators.ge):
            return actual is not None and bool(actual >= expected)
        if op in (operator.is_, operators.is_):
            return actual is expected
        if op is operators.in_op or getattr(op, "__name__", "") == "in_op":
            return actual in expected
        return True

    async def execute(self, stmt: Any) -> _FakeResult:
        self._sync_relationships()
        if isinstance(stmt, Delete):
            table_name = getattr(stmt.table, "name", "")
            table_stores: dict[str, dict[Any, Any]] = {
                "vault_config": self.vault_configs,
                "llm_routing_config": self.routing_configs,
                "llm_api_keys": self.api_keys,
                "key_model_health": self.health_rows,
                "base_cvs": self.base_cvs,
                "rag_facts": self.rag_facts,
                "onboarding_sessions": self.onboarding_sessions,
                "fact_conflicts": self.fact_conflicts,
                "job_postings": self.job_postings,
                "tailor_runs": self.tailor_runs,
                "batches": self.batches,
                "batch_items": self.batch_items,
                "chat_sessions": self.chat_sessions,
                "chat_messages": self.chat_messages,
                "profile_coach_suggestions": self.profile_coach_suggestions,
                "master_profiles": self.master_profiles,
                "llm_telemetry_events": self.telemetry_events,
            }
            store = table_stores.get(table_name)
            if store is not None:
                criteria = getattr(stmt, "_where_criteria", ())
                if not criteria:
                    deleted = len(store)
                    store.clear()
                    self._sync_relationships()
                    return _FakeResult([], rowcount=deleted)
                to_delete = [
                    key
                    for key, row in store.items()
                    if all(self._matches_criterion(row, c) for c in criteria)
                ]
                for key in to_delete:
                    store.pop(key, None)
                self._sync_relationships()
                return _FakeResult([], rowcount=len(to_delete))
            return _FakeResult([], rowcount=0)

        col_desc = stmt.column_descriptions[0]
        entity = col_desc["entity"]
        expr = col_desc.get("expr")
        if entity is None and expr is not None and "count(" in str(expr).lower():
            if "llm_telemetry_events" in str(expr):
                return _FakeResult([len(self.telemetry_events)])
            return _FakeResult([0])

        if entity is LlmApiKey:
            items: list[Any] = list(self.api_keys.values())
        elif entity is KeyModelHealth:
            items = list(self.health_rows.values())
        elif entity is VaultConfig:
            items = list(self.vault_configs.values())
        elif entity is LlmRoutingConfig:
            items = list(self.routing_configs.values())
        elif entity is BaseCv:
            items = list(self.base_cvs.values())
        elif entity is RagFact:
            items = list(self.rag_facts.values())
        elif entity is OnboardingSession:
            items = list(self.onboarding_sessions.values())
        elif entity is FactConflict:
            items = list(self.fact_conflicts.values())
        elif entity is JobPosting:
            items = list(self.job_postings.values())
        elif entity is TailorRun:
            items = list(self.tailor_runs.values())
        elif entity is Batch:
            items = list(self.batches.values())
        elif entity is BatchItem:
            items = list(self.batch_items.values())
        elif entity is ChatSession:
            items = list(self.chat_sessions.values())
        elif entity is ChatMessage:
            items = list(self.chat_messages.values())
        elif entity is ProfileCoachSuggestion:
            items = list(self.profile_coach_suggestions.values())
        elif entity is MasterProfile:
            items = list(self.master_profiles.values())
        elif entity is LlmTelemetryEvent:
            items = list(self.telemetry_events.values())
        else:
            items = []

        for criterion in getattr(stmt, "_where_criteria", ()):
            items = [row for row in items if self._matches_criterion(row, criterion)]

        if entity is LlmApiKey and getattr(stmt, "_order_by_clauses", ()):
            items.sort(key=lambda k: (k.priority, k.created_at))
        elif entity in (
            BaseCv,
            RagFact,
            OnboardingSession,
            FactConflict,
            JobPosting,
            TailorRun,
            Batch,
            BatchItem,
            ChatSession,
            ChatMessage,
            ProfileCoachSuggestion,
            LlmTelemetryEvent,
        ) and getattr(stmt, "_order_by_clauses", ()):
            items.sort(key=lambda row: row.created_at, reverse=True)

        limit_clause = getattr(stmt, "_limit_clause", None)
        if limit_clause is not None:
            limit_val = getattr(limit_clause, "value", None)
            if isinstance(limit_val, int):
                items = items[:limit_val]

        return _FakeResult(items)
