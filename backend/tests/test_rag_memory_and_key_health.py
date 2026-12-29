"""Unit & API tests for RAG Memory Manager CRUD, JSON Backup, and Live Key Health."""

from __future__ import annotations

import json
import logging
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient

from app.db.models import (
    EMBEDDING_DIMENSIONS,
    BaseCv,
    KeyModelHealth,
    LlmApiKey,
    LlmRoutingConfig,
    RagFact,
)
from app.db.session import get_db_session
from app.llm.key_pool import (
    STATUS_ACTIVE,
    STATUS_COOLDOWN,
    STATUS_EXHAUSTED,
    STATUS_INVALID,
)
from app.main import create_app
from app.rag.embeddings import get_embedding_provider
from app.security.vault import LocalVault, get_vault, mask_api_key
from tests.conftest import InMemoryAsyncSession


class _TrackingEmbedder:
    """Deterministic local embedder that records every embed_texts call."""

    dimensions = EMBEDDING_DIMENSIONS

    def __init__(self) -> None:
        self.embed_texts_calls: list[list[str]] = []

    def _encode(self, text: str) -> list[float]:
        vec = [0.0] * self.dimensions
        vec[0] = float(len(text) % 100) / 100.0
        vec[1] = 1.0
        return vec

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        self.embed_texts_calls.append(list(texts))
        return [self._encode(t) for t in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._encode(text)


def _build_test_app(
    session: InMemoryAsyncSession,
    vault: LocalVault,
    embedder: _TrackingEmbedder,
) -> Any:
    app = create_app()

    async def override_db():
        yield session

    app.dependency_overrides[get_db_session] = override_db
    app.dependency_overrides[get_vault] = lambda: vault
    app.dependency_overrides[get_embedding_provider] = lambda: embedder
    return app


async def test_rag_crud_filters_reembedding_and_zero_pii_logs(
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
) -> None:
    session = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path)
    await vault.initialize(session)
    embedder = _TrackingEmbedder()

    cv = BaseCv(
        filename="jane_resume.pdf",
        content_type="application/pdf",
        file_size_bytes=2048,
        raw_text="CONFIDENTIAL_CV_BODY_TEXT_12345",
        detected_language="en",
        is_active=True,
    )
    session.add(cv)
    session.add(
        RagFact(
            category="skill",
            content="Built FastAPI microservices in Python.",
            context_note="Acme backend team",
            source="base_cv",
            embedding=embedder.embed_query("python"),
            is_active=True,
        )
    )
    session.add(
        RagFact(
            category="metric",
            content="Reduced P99 API latency by 40%.",
            context_note="Checkout service",
            source="interview",
            embedding=embedder.embed_query("latency"),
            is_active=True,
        )
    )
    await session.commit()

    app = _build_test_app(session, vault, embedder)
    secret_fact_text = "PRIVATE_MANUAL_FACT_SECRET_999"

    with caplog.at_level(logging.INFO):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # 1. List all facts + active profile summary (no raw_text)
            res = await client.get("/api/v1/rag/facts")
            assert res.status_code == 200
            data = res.json()
            assert data["total"] == 2
            assert data["categories"] == ["metric", "skill"]
            assert data["sources"] == ["base_cv", "interview"]
            assert data["active_profile"]["filename"] == "jane_resume.pdf"
            assert "raw_text" not in data["active_profile"]
            assert data["facts"][0]["updated_at"].endswith("Z")

            # 2. Filter by category, source, and q (matching context_note)
            by_cat = await client.get("/api/v1/rag/facts?category=skill")
            assert by_cat.status_code == 200
            assert by_cat.json()["total"] == 1
            assert by_cat.json()["categories"] == ["metric", "skill"]

            by_src = await client.get("/api/v1/rag/facts?source=interview")
            assert by_src.status_code == 200
            assert by_src.json()["total"] == 1
            assert by_src.json()["facts"][0]["category"] == "metric"

            by_q = await client.get("/api/v1/rag/facts?q=checkout")
            assert by_q.status_code == 200
            assert by_q.json()["total"] == 1
            assert "P99" in by_q.json()["facts"][0]["content"]

            # 3. Create manual fact -> 201 and embeds locally (canonical EN only)
            create_res = await client.post(
                "/api/v1/rag/facts",
                json={
                    "category": "project",
                    "content": secret_fact_text,
                    "content_pt": "Fato manual traduzido para português.",
                    "context_note": "2026 launch",
                },
            )
            assert create_res.status_code == 201
            created = create_res.json()
            assert created["source"] == "manual"
            assert created["content"] == secret_fact_text
            assert created["content_pt"] == "Fato manual traduzido para português."
            assert embedder.embed_texts_calls == [[secret_fact_text]]
            fact_id = created["id"]

            # Blank content rejected with 400
            bad_create = await client.post(
                "/api/v1/rag/facts",
                json={"category": "skill", "content": "   "},
            )
            assert bad_create.status_code == 400
            assert bad_create.json()["error"] == "invalid_request"

            # 4. Patch category and content_pt only -> does NOT re-embed
            patch_meta = await client.patch(
                f"/api/v1/rag/facts/{fact_id}",
                json={
                    "category": "experience",
                    "content_pt": "Liderou migração para workers em Python.",
                },
            )
            assert patch_meta.status_code == 200
            assert patch_meta.json()["category"] == "experience"
            assert patch_meta.json()["content_pt"] == "Liderou migração para workers em Python."
            assert len(embedder.embed_texts_calls) == 1

            # 5. Patch content -> DOES re-embed
            updated_text = "Led migration to event-driven Python workers."
            patch_content = await client.patch(
                f"/api/v1/rag/facts/{fact_id}",
                json={"content": updated_text},
            )
            assert patch_content.status_code == 200
            assert patch_content.json()["content"] == updated_text
            assert len(embedder.embed_texts_calls) == 2
            assert embedder.embed_texts_calls[-1] == [updated_text]

            # Empty patch rejected with 400; missing ID returns 404
            empty_patch = await client.patch(f"/api/v1/rag/facts/{fact_id}", json={})
            assert empty_patch.status_code == 400
            missing_patch = await client.patch(
                f"/api/v1/rag/facts/{uuid.uuid4()}",
                json={"category": "skill"},
            )
            assert missing_patch.status_code == 404

            # 6. Delete fact -> 204; second delete -> 404
            del_res = await client.delete(f"/api/v1/rag/facts/{fact_id}")
            assert del_res.status_code == 204
            del_again = await client.delete(f"/api/v1/rag/facts/{fact_id}")
            assert del_again.status_code == 404

            final_list = await client.get("/api/v1/rag/facts")
            assert final_list.json()["total"] == 2

    log_dump = "\n".join(record.getMessage() for record in caplog.records)
    assert secret_fact_text not in log_dump
    assert updated_text not in log_dump
    assert "CONFIDENTIAL_CV_BODY_TEXT_12345" not in log_dump


async def test_backup_export_excludes_secrets_and_vectors(tmp_path: Path) -> None:
    session = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path)
    await vault.initialize(session)
    embedder = _TrackingEmbedder()

    secret_api_key = "AIzaSuperSecretKeyNeverExported9999"
    ct, nonce = vault.encrypt(secret_api_key)
    session.add(
        LlmApiKey(
            provider="gemini",
            masked_key=mask_api_key(secret_api_key),
            ciphertext=ct,
            nonce=nonce,
            priority=1,
            enabled=True,
            is_invalid=False,
        )
    )
    session.add(
        BaseCv(
            filename="lucas_cv.pdf",
            content_type="application/pdf",
            file_size_bytes=512,
            raw_text="Senior Engineer with Python and FastAPI experience.",
            detected_language="en",
            is_active=True,
        )
    )
    session.add(
        RagFact(
            category="skill",
            content="PostgreSQL and pgvector performance tuning.",
            content_pt="Otimização de desempenho em PostgreSQL e pgvector.",
            context_note=None,
            source="base_cv",
            embedding=embedder.embed_query("postgres"),
            is_active=True,
        )
    )
    await session.commit()

    app = _build_test_app(session, vault, embedder)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.get("/api/v1/rag/backup/export")
        assert res.status_code == 200
        assert "application/json" in res.headers["content-type"]
        assert 'attachment; filename="careergraph-backup-' in res.headers["content-disposition"]
        assert res.headers["x-content-type-options"] == "nosniff"

        raw_text = res.text
        assert secret_api_key not in raw_text
        assert "ciphertext" not in raw_text
        assert "embedding" not in raw_text

        body = res.json()
        assert body["schema_version"] == 1
        assert body["app"] == "careergraph"
        assert body["exported_at"].endswith("Z")
        assert body["profile"]["filename"] == "lucas_cv.pdf"
        assert len(body["facts"]) == 1
        assert set(body["facts"][0].keys()) == {
            "category",
            "content",
            "content_pt",
            "context_note",
            "source",
            "created_at",
        }
        assert (
            body["facts"][0]["content_pt"] == "Otimização de desempenho em PostgreSQL e pgvector."
        )


async def test_backup_import_merge_replace_and_security_validations(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    session = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path)
    await vault.initialize(session)
    embedder = _TrackingEmbedder()

    session.add(
        RagFact(
            category="skill",
            content="Built FastAPI APIs.",
            source="base_cv",
            embedding=embedder.embed_query("fastapi"),
            is_active=True,
        )
    )
    await session.commit()

    app = _build_test_app(session, vault, embedder)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # 1. Merge mode: deduplicates case-insensitively, embeds only new facts, restores profile
        merge_payload = {
            "mode": "merge",
            "restore_profile": True,
            "backup": {
                "schema_version": 1,
                "app": "careergraph",
                "profile": {
                    "filename": "restored_cv.txt",
                    "content_type": "text/plain",
                    "detected_language": "en",
                    "raw_text": "Restored resume content.",
                },
                "facts": [
                    {
                        "category": "SKILL",
                        "content": "  built fastapi apis.  ",
                        "source": "manual",
                    },
                    {
                        "category": "metric",
                        "content": "Cut cloud spend by 30%.",
                        "source": "manual",
                    },
                    {
                        "category": "metric",
                        "content": "Cut cloud spend by 30%.",
                        "source": "manual",
                    },
                ],
            },
        }
        merge_res = await client.post("/api/v1/rag/backup/import", json=merge_payload)
        assert merge_res.status_code == 200
        mdata = merge_res.json()
        assert mdata["mode"] == "merge"
        assert mdata["facts_added"] == 1
        assert mdata["facts_skipped"] == 2
        assert mdata["facts_replaced"] == 0
        assert mdata["profile_restored"] is True
        assert mdata["total_active_facts"] == 2
        assert embedder.embed_texts_calls == [["Cut cloud spend by 30%."]]

        # 2. Replace mode: removes old facts, sanitizes filename, inserts new active profile
        replace_payload = {
            "mode": "replace",
            "restore_profile": True,
            "backup": {
                "schema_version": 1,
                "app": "careergraph",
                "profile": {
                    "filename": "../../../etc/passwd_cv.pdf",
                    "content_type": "application/pdf",
                    "detected_language": "pt",
                    "raw_text": "Currículo atualizado em português.",
                },
                "facts": [
                    {
                        "category": "experience",
                        "content": "Liderou migração de plataforma.",
                        "source": "base_cv",
                    }
                ],
            },
        }
        replace_res = await client.post("/api/v1/rag/backup/import", json=replace_payload)
        assert replace_res.status_code == 200
        rdata = replace_res.json()
        assert rdata["mode"] == "replace"
        assert rdata["facts_replaced"] == 2
        assert rdata["facts_added"] == 1
        assert rdata["profile_restored"] is True
        assert rdata["total_active_facts"] == 1

        list_after = await client.get("/api/v1/rag/facts")
        assert list_after.json()["total"] == 1
        assert list_after.json()["active_profile"]["filename"] == "passwd_cv.pdf"

        # 3. extra="forbid" rejects unexpected secret/vector fields
        forbid_res = await client.post(
            "/api/v1/rag/backup/import",
            json={
                "mode": "merge",
                "restore_profile": False,
                "backup": {
                    "schema_version": 1,
                    "app": "careergraph",
                    "api_keys": ["AIzaLeakedSecret"],
                    "facts": [],
                },
            },
        )
        assert forbid_res.status_code == 400
        assert forbid_res.json()["error"] == "invalid_backup_schema"
        assert "AIzaLeakedSecret" not in forbid_res.text

        # 4. Unsupported schema version returns 400 unsupported_schema_version
        ver_res = await client.post(
            "/api/v1/rag/backup/import",
            json={
                "mode": "merge",
                "restore_profile": False,
                "backup": {"schema_version": 99, "app": "careergraph", "facts": []},
            },
        )
        assert ver_res.status_code == 400
        assert ver_res.json()["error"] == "unsupported_schema_version"

        # 5. Invalid JSON returns 400 invalid_json
        bad_json = await client.post(
            "/api/v1/rag/backup/import",
            content=b"{not-valid-json",
            headers={"Content-Type": "application/json"},
        )
        assert bad_json.status_code == 400
        assert bad_json.json()["error"] == "invalid_json"

        # 6. >10 MB payload cap returns 413 payload_too_large
        monkeypatch.setattr("app.api.rag.MAX_BACKUP_BYTES", 256)
        oversized = await client.post(
            "/api/v1/rag/backup/import",
            content=json.dumps(replace_payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
        )
        assert oversized.status_code == 413
        assert oversized.json()["error"] == "payload_too_large"


async def test_llm_pool_health_and_reset_entry(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    session = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path)
    await vault.initialize(session)
    embedder = _TrackingEmbedder()

    session.add(
        LlmRoutingConfig(
            id=1,
            default_provider="gemini",
            default_model="gemini-3.5-flash-lite",
            ollama_base_url="http://host.docker.internal:11434",
            agent_overrides={"agent_2": {"provider": "openai", "model": "gpt-6-luna"}},
            fallback_to_ollama_on_exhausted=False,
        )
    )

    secret_1 = "test-gemini-active-key-1111"
    secret_2 = "test-gemini-invalid-key-2222"
    secret_3 = "test-openai-untested-key-3333"
    ct1, n1 = vault.encrypt(secret_1)
    ct2, n2 = vault.encrypt(secret_2)
    ct3, n3 = vault.encrypt(secret_3)

    key1 = LlmApiKey(
        provider="gemini",
        masked_key=mask_api_key(secret_1),
        ciphertext=ct1,
        nonce=n1,
        priority=1,
        enabled=True,
        is_invalid=False,
    )
    key2 = LlmApiKey(
        provider="gemini",
        masked_key=mask_api_key(secret_2),
        ciphertext=ct2,
        nonce=n2,
        priority=2,
        enabled=True,
        is_invalid=True,
    )
    key3 = LlmApiKey(
        provider="openai",
        masked_key=mask_api_key(secret_3),
        ciphertext=ct3,
        nonce=n3,
        priority=1,
        enabled=True,
        is_invalid=False,
    )
    session.add(key1)
    session.add(key2)
    session.add(key3)
    await session.flush()

    session.add(
        KeyModelHealth(
            key_id=key1.id,
            model_name="gemini-3.5-flash-lite",
            status=STATUS_COOLDOWN,
            cooldown_until=datetime.now(UTC) + timedelta(seconds=60),
            last_error_code="429",
        )
    )
    session.add(
        KeyModelHealth(
            key_id=key2.id,
            model_name="gemini-3.5-flash-lite",
            status=STATUS_EXHAUSTED,
            last_error_code="401",
        )
    )
    await session.commit()

    async def fake_phoenix_online() -> dict[str, Any]:
        return {"reachable": True, "ui_url": "http://localhost:6006"}

    monkeypatch.setattr("app.api.llm._probe_phoenix", fake_phoenix_online)

    app = _build_test_app(session, vault, embedder)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # 1. Full health matrix across providers (masked keys only)
        res = await client.get("/api/v1/llm/pool/health")
        assert res.status_code == 200
        raw_body = res.text
        assert secret_1 not in raw_body
        assert secret_2 not in raw_body
        assert secret_3 not in raw_body

        data = res.json()
        assert data["phoenix"] == {"reachable": True, "ui_url": "http://localhost:6006"}
        assert data["summary"] == {
            "total_keys": 3,
            "enabled_keys": 3,
            "active_entries": 0,
            "cooldown_entries": 1,
            "exhausted_entries": 0,
            "invalid_entries": 1,
            "untested_entries": 1,
        }
        entries_by_id = {e["key_id"]: e for e in data["entries"]}
        assert "label" not in entries_by_id[str(key1.id)]
        assert entries_by_id[str(key1.id)]["status"] == STATUS_COOLDOWN
        assert entries_by_id[str(key1.id)]["has_health_record"] is True
        assert entries_by_id[str(key2.id)]["status"] == STATUS_INVALID
        assert entries_by_id[str(key3.id)]["status"] == "UNTESTED"
        assert entries_by_id[str(key3.id)]["model_name"] == "gpt-6-luna"
        assert entries_by_id[str(key3.id)]["has_health_record"] is False

        # 2. Provider filter
        filtered = await client.get("/api/v1/llm/pool/health?provider=openai")
        assert filtered.status_code == 200
        assert filtered.json()["summary"]["total_keys"] == 1

        # 3. Reset single entry clears cooldown and invalid flag
        r1 = await client.post(
            "/api/v1/llm/pool/reset-entry",
            json={
                "key_id": str(key1.id),
                "model_name": "gemini-3.5-flash-lite",
                "include_invalid": True,
            },
        )
        assert r1.status_code == 200
        assert r1.json() == {
            "key_id": str(key1.id),
            "model_name": "gemini-3.5-flash-lite",
            "status": STATUS_ACTIVE,
            "reset": True,
        }

        r2 = await client.post(
            "/api/v1/llm/pool/reset-entry",
            json={
                "key_id": str(key2.id),
                "model_name": "gemini-3.5-flash-lite",
                "include_invalid": True,
            },
        )
        assert r2.status_code == 200
        assert key2.is_invalid is False

        # 4. Missing key returns 404
        r404 = await client.post(
            "/api/v1/llm/pool/reset-entry",
            json={"key_id": str(uuid.uuid4()), "model_name": "gemini-3.5-flash-lite"},
        )
        assert r404.status_code == 404
        assert r404.json()["error"] == "key_not_found"

        # 5. Phoenix unreachable never fails endpoint
        async def fake_phoenix_offline() -> dict[str, Any]:
            return {"reachable": False, "ui_url": "http://localhost:6006"}

        monkeypatch.setattr("app.api.llm._probe_phoenix", fake_phoenix_offline)
        after = await client.get("/api/v1/llm/pool/health")
        assert after.status_code == 200
        assert after.json()["phoenix"]["reachable"] is False
        assert after.json()["summary"]["active_entries"] == 2
        assert after.json()["summary"]["invalid_entries"] == 0
        assert after.json()["summary"]["cooldown_entries"] == 0
