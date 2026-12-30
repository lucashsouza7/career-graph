"""Unit and security tests for Workspace Backup/Restore and Selective/Full Hard Reset."""

from __future__ import annotations

import json
import stat
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.api import system as system_api_mod
from app.db.models import (
    BaseCv,
    Batch,
    BatchItem,
    ChatMessage,
    ChatSession,
    JobPosting,
    LlmApiKey,
    LlmRoutingConfig,
    LlmTelemetryEvent,
    MasterProfile,
    ProfileCoachSuggestion,
    RagFact,
    TailorRun,
    VaultConfig,
)
from app.db.session import get_db_session
from app.main import create_app
from app.rag.embeddings import get_embedding_provider
from app.security.vault import LocalVault, get_vault
from tests.conftest import InMemoryAsyncSession


class _TrackingEmbedder:
    def __init__(self) -> None:
        self.embedded_batches: list[list[str]] = []

    def embed_query(self, text: str) -> list[float]:
        del text
        return [0.2] * 384

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        self.embedded_batches.append(list(texts))
        return [[0.2] * 384 for _ in texts]


def _seed_full_workspace(db: InMemoryAsyncSession, vault: LocalVault) -> dict[str, Any]:
    vault_cfg = VaultConfig(id=1, mode="auto_key")
    db.add(vault_cfg)
    key_path = vault._master_key_path()
    vault._active_key = vault._load_or_create_master_key()
    vault._initialized = True
    ct, nonce = vault.encrypt("AIzaSySuperSecretKeyDoNotExport123456")
    api_key = LlmApiKey(
        provider="gemini",
        masked_key="AIza••••3456",
        ciphertext=ct,
        nonce=nonce,
        priority=10,
        enabled=True,
    )
    db.add(api_key)
    db.add(LlmRoutingConfig(id=1, default_provider="gemini", default_model="gemini-3.5-flash-lite"))

    cv = BaseCv(
        filename="candidate_cv.pdf",
        content_type="application/pdf",
        file_size_bytes=2048,
        raw_text="Morgan Silva - Senior Data Engineer with Python, Airflow, and PostgreSQL.",
        detected_language="en",
        is_active=True,
    )
    db.add(cv)

    fact = RagFact(
        category="project",
        content="Reduced warehouse ETL latency by 45% using Python and dbt.",
        content_pt="Reduziu latência de ETL em 45% usando Python e dbt.",
        source="base_cv",
        source_cv_id=cv.id,
        embedding=[0.3] * 384,
        is_active=True,
    )
    db.add(fact)

    job = JobPosting(
        source_url="https://example.com/jobs/123",
        ats_platform="greenhouse",
        title="Staff Data Engineer",
        company="Northstar Data",
        description_text="Looking for Python, dbt, and Airflow expertise.",
        job_language="en",
        target_cv_language="en",
        status="ingested",
    )
    db.add(job)

    run = TailorRun(
        job_id=job.id,
        base_cv_id=cv.id,
        thread_id="thread-1",
        status="completed",
        tailoring_level="balanced",
        target_language="en",
        ats_platform="greenhouse",
        recruiter_score=91,
        anti_hallucination_passed=True,
        parser_audit_passed=True,
        pdf_bytes=b"%PDF-1.4 fake binary bytes",
        docx_bytes=b"PK\x03\x04 fake docx bytes",
        markdown_text="# Morgan Silva\nTailored CV",
        application_status="applied",
        tracker_notes="Referred by Alex",
    )
    db.add(run)

    batch = Batch(status="completed", total_items=1, completed_items=1)
    db.add(batch)
    db.add(BatchItem(batch_id=batch.id, position=1, job_posting_id=job.id, tailor_run_id=run.id))

    chat_session = ChatSession(
        workspace="career_chat",
        title="Northstar recruiter",
        platform=None,
    )
    db.add(chat_session)
    db.add(
        ChatMessage(
            session_id=chat_session.id,
            role="user",
            mode="recruiter_reply",
            content="Draft a reply to Northstar.",
        )
    )
    db.add(
        ChatMessage(
            session_id=chat_session.id,
            role="assistant",
            mode="recruiter_reply",
            content="Thanks for reaching out about the Staff Data Engineer role.",
            cited_fact_ids=[str(fact.id)],
        )
    )

    db.add(
        ProfileCoachSuggestion(
            fingerprint="job_trend:dbt",
            platform="all",
            title_en="Highlight dbt",
            title_pt="Destaque dbt",
            body_en="dbt appeared in 3 saved jobs.",
            body_pt="dbt apareceu em 3 vagas salvas.",
            source_kind="job_trend",
            evidence_count=3,
            suggested_prompt_en="Position dbt in my headline.",
            suggested_prompt_pt="Destaque dbt no meu título.",
            status="unread",
        )
    )

    db.add(
        MasterProfile(
            id=1,
            profile_json={
                "headline": "Senior Data Engineer",
                "summary": "Data platform specialist in Python, Airflow, and dbt.",
                "experiences": [],
                "education": [],
                "certifications": [],
                "skills": ["Python", "Airflow", "dbt"],
                "languages": ["English", "Portuguese"],
            },
        )
    )

    db.add(
        LlmTelemetryEvent(
            agent_name="career_chat",
            operation="career_chat_general",
            provider="gemini",
            model_name="gemini-3.5-flash-lite",
            status="ok",
            latency_ms=420,
            total_tokens=210,
        )
    )
    return {
        "master_key_path": key_path,
        "secret_plaintext": "AIzaSySuperSecretKeyDoNotExport123456",
    }


def _make_client(
    db: InMemoryAsyncSession,
    vault: LocalVault,
    embedder: _TrackingEmbedder,
) -> TestClient:
    app = create_app()

    async def _override_db() -> AsyncIterator[InMemoryAsyncSession]:
        yield db

    app.dependency_overrides[get_db_session] = _override_db
    app.dependency_overrides[get_vault] = lambda: vault
    app.dependency_overrides[get_embedding_provider] = lambda: embedder
    return TestClient(app)


def test_workspace_backup_export_is_zero_secret_and_roundtrips_cleanly(tmp_path: Path) -> None:
    """Exported workspace JSON omits secrets/binaries and restores cleanly via local fastembed."""
    db = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path / "secrets")
    embedder = _TrackingEmbedder()
    seeded = _seed_full_workspace(db, vault)
    client = _make_client(db, vault, embedder)

    export_res = client.get("/api/v1/system/backup/export")
    assert export_res.status_code == 200
    assert export_res.headers["x-content-type-options"] == "nosniff"
    assert (
        'attachment; filename="careergraph-workspace-backup-'
        in export_res.headers["content-disposition"]
    )

    raw_text = export_res.text
    assert seeded["secret_plaintext"] not in raw_text
    assert "llm_api_keys" not in raw_text
    assert "vault_config" not in raw_text
    assert "pdf_bytes" not in raw_text
    assert "docx_bytes" not in raw_text

    exported = export_res.json()
    assert exported["schema_version"] == 2
    assert exported["base_cv"]["filename"] == "candidate_cv.pdf"
    assert len(exported["rag_facts"]) == 1
    assert len(exported["job_postings"]) == 1
    assert len(exported["tailor_runs"]) == 1
    assert exported["tailor_runs"][0]["tracker_notes"] == "Referred by Alex"
    assert len(exported["chat_sessions"]) == 1
    assert len(exported["chat_sessions"][0]["messages"]) == 2
    assert len(exported["profile_coach_suggestions"]) == 1
    assert len(exported["telemetry_events"]) == 1

    # Import into a brand-new empty workspace (simulating a new computer)
    target_db = InMemoryAsyncSession()
    target_vault = LocalVault(secrets_dir=tmp_path / "secrets_new")
    target_embedder = _TrackingEmbedder()
    target_client = _make_client(target_db, target_vault, target_embedder)

    import_res = target_client.post(
        "/api/v1/system/backup/import",
        json={"mode": "replace", "backup": exported},
    )
    assert import_res.status_code == 200
    summary = import_res.json()
    assert summary["imported"] is True
    assert summary["counts"]["base_cv"] == 1
    assert summary["counts"]["rag_facts"] == 1
    assert summary["counts"]["job_postings"] == 1
    assert summary["counts"]["tailor_runs"] == 1
    assert summary["counts"]["chat_sessions"] == 1
    assert summary["counts"]["chat_messages"] == 2
    assert summary["counts"]["suggestions"] == 1
    # Confirmed local re-embedding via embedder
    assert len(target_embedder.embedded_batches) == 1

    # Extra unknown field (e.g. injected secrets) must be rejected with 422
    injected = dict(exported)
    injected["llm_api_keys"] = [{"key": "leaked"}]
    bad_schema = target_client.post(
        "/api/v1/system/backup/import",
        json={"mode": "merge", "backup": injected},
    )
    assert bad_schema.status_code == 422


def test_workspace_backup_import_rejects_payload_over_25mb(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Import enforces the 25 MB byte cap with HTTP 413."""
    db = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path / "secrets")
    embedder = _TrackingEmbedder()
    client = _make_client(db, vault, embedder)

    monkeypatch.setattr(system_api_mod, "MAX_WORKSPACE_BACKUP_BYTES", 64)
    res = client.post(
        "/api/v1/system/backup/import",
        content=json.dumps({"mode": "merge", "backup": {"schema_version": 2, "pad": "x" * 200}}),
        headers={"Content-Type": "application/json"},
    )
    assert res.status_code == 413


def test_system_reset_validation_and_selective_wipe(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Selective reset enforces strict confirm='RESET' and wipes only requested categories."""
    db = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path / "secrets")
    embedder = _TrackingEmbedder()
    seeded = _seed_full_workspace(db, vault)
    original_master_key = seeded["master_key_path"].read_bytes()

    exports_dir = tmp_path / "exports"
    exports_dir.mkdir()
    (exports_dir / "old_resume.pdf").write_bytes(b"%PDF-1.4")
    monkeypatch.setattr(system_api_mod, "EXPORTS_DIR", exports_dir)

    cancelled_calls: list[int] = []

    class _FakeOrchestrator:
        async def cancel_all_active_batches(self) -> int:
            cancelled_calls.append(1)
            return 1

    monkeypatch.setattr(system_api_mod, "get_batch_orchestrator", lambda: _FakeOrchestrator())

    client = _make_client(db, vault, embedder)

    # Preview returns accurate counts before reset
    preview = client.get("/api/v1/system/reset/preview")
    assert preview.status_code == 200
    p = preview.json()
    assert p["base_cv"] == {"count": 1, "has_base_cv": True}
    assert p["rag_memory"] == {"count": 1}
    assert p["jobs_and_runs"] == {"jobs_count": 1, "runs_count": 1, "batches_count": 1}
    assert p["chat_and_coach"] == {"sessions_count": 1, "messages_count": 2, "suggestions_count": 1}
    assert p["telemetry"] == {"events_count": 1}
    assert p["llm_and_vault"]["keys_count"] == 1

    # Strict confirmation gate tests (Critical-Domain TDD)
    assert (
        client.post(
            "/api/v1/system/reset",
            json={"confirm": "reset", "scopes": ["telemetry"]},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/system/reset",
            json={"confirm": "RESET", "scopes": []},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/system/reset",
            json={"confirm": "RESET", "scopes": ["unknown_scope"]},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/system/reset",
            json={"confirm": "RESET", "scopes": ["telemetry"], "extra_key": True},
        ).status_code
        == 422
    )

    # Selective reset: wipe chat_and_coach + telemetry only
    sel = client.post(
        "/api/v1/system/reset",
        json={"confirm": "RESET", "scopes": ["chat_and_coach", "telemetry"]},
    )
    assert sel.status_code == 200
    sel_data = sel.json()
    assert sel_data["reset"] is True
    assert sel_data["requires_setup"] is False
    assert sel_data["scopes_cleared"] == ["chat_and_coach", "telemetry"]
    assert len(db.chat_sessions) == 0
    assert len(db.chat_messages) == 0
    assert len(db.profile_coach_suggestions) == 0
    assert len(db.master_profiles) == 0
    assert len(db.telemetry_events) == 0
    # Preserved untouched categories
    assert len(db.base_cvs) == 1
    assert len(db.rag_facts) == 1
    assert len(db.job_postings) == 1
    assert len(db.api_keys) == 1
    assert seeded["master_key_path"].read_bytes() == original_master_key

    # Full reset of remaining scopes: cancels batches, cleans exports, rotates master.key (0600)
    full = client.post(
        "/api/v1/system/reset",
        json={
            "confirm": "RESET",
            "scopes": ["base_cv", "rag_memory", "jobs_and_runs", "llm_and_vault"],
        },
    )
    assert full.status_code == 200
    full_data = full.json()
    assert full_data["reset"] is True
    assert full_data["requires_setup"] is True
    assert len(cancelled_calls) == 1
    assert not (exports_dir / "old_resume.pdf").exists()

    # Master key was rotated and keeps 0600 permissions
    rotated_master_key = seeded["master_key_path"].read_bytes()
    assert len(rotated_master_key) == 32
    assert rotated_master_key != original_master_key
    mode_bits = stat.S_IMODE(seeded["master_key_path"].stat().st_mode)
    assert mode_bits == 0o600

    # Preview confirms zero remaining records
    after = client.get("/api/v1/system/reset/preview").json()
    assert after["base_cv"]["count"] == 0
    assert after["rag_memory"]["count"] == 0
    assert after["jobs_and_runs"] == {"jobs_count": 0, "runs_count": 0, "batches_count": 0}
    assert after["llm_and_vault"]["keys_count"] == 0


def test_encrypted_llm_bundle_backup_roundtrip_and_passphrase_errors(tmp_path: Path) -> None:
    """Encrypted LLM bundle uses Argon2id+AES-256-GCM, hides secrets, and re-encrypts on import."""
    db = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path / "secrets_src")
    embedder = _TrackingEmbedder()
    seeded = _seed_full_workspace(db, vault)
    db.routing_configs[1].agent_overrides = {
        "career_chat": {"provider": "gemini", "model": "gemini-3.5-flash-lite"}
    }
    client = _make_client(db, vault, embedder)

    # Missing or short passphrase rejected with 400
    no_pw = client.post(
        "/api/v1/system/backup/export",
        json={"include_llm_keys": True},
    )
    assert no_pw.status_code == 400
    assert no_pw.json()["error"] == "backup_passphrase_required"

    short_pw = client.post(
        "/api/v1/system/backup/export",
        json={"include_llm_keys": True, "passphrase": "123"},
    )
    assert short_pw.status_code == 400

    # Locked vault rejected with 423
    vault._active_key = None
    locked_res = client.post(
        "/api/v1/system/backup/export",
        json={"include_llm_keys": True, "passphrase": "my-migration-passphrase"},
    )
    assert locked_res.status_code == 423
    assert locked_res.json()["error"] == "vault_locked"

    # Unlock vault and export encrypted bundle
    vault._active_key = vault._load_or_create_master_key()
    export_res = client.post(
        "/api/v1/system/backup/export",
        json={"include_llm_keys": True, "passphrase": "my-migration-passphrase"},
    )
    assert export_res.status_code == 200
    assert seeded["secret_plaintext"] not in export_res.text

    exported = export_res.json()
    bundle = exported["encrypted_llm_bundle"]
    assert bundle["kdf"] == "argon2id"
    assert bundle["salt_b64"]
    assert bundle["nonce_b64"]
    assert bundle["ciphertext_b64"]
    assert exported["master_profile"]["headline"] == "Senior Data Engineer"

    # Import into a fresh target computer with its own distinct LocalVault master key
    target_db = InMemoryAsyncSession()
    target_vault = LocalVault(secrets_dir=tmp_path / "secrets_dst")
    target_embedder = _TrackingEmbedder()
    target_client = _make_client(target_db, target_vault, target_embedder)

    # Missing passphrase returns 400 backup_passphrase_required
    missing_pw = target_client.post(
        "/api/v1/system/backup/import",
        json={"mode": "replace", "backup": exported},
    )
    assert missing_pw.status_code == 400
    assert missing_pw.json()["error"] == "backup_passphrase_required"

    # Wrong passphrase returns 400 invalid_backup_passphrase
    wrong_pw = target_client.post(
        "/api/v1/system/backup/import",
        json={
            "mode": "replace",
            "backup": exported,
            "passphrase": "wrong-passphrase-123",
        },
    )
    assert wrong_pw.status_code == 400
    assert wrong_pw.json()["error"] == "invalid_backup_passphrase"

    # Correct passphrase restores keys re-encrypted under target vault + routing + master_profile
    ok_res = target_client.post(
        "/api/v1/system/backup/import",
        json={
            "mode": "replace",
            "backup": exported,
            "passphrase": "my-migration-passphrase",
        },
    )
    assert ok_res.status_code == 200
    counts = ok_res.json()["counts"]
    assert counts["llm_api_keys"] == 1
    assert counts["llm_routing_restored"] == 1
    assert counts["master_profile"] == 1

    restored_keys = list(target_db.api_keys.values())
    assert len(restored_keys) == 1
    assert (
        target_vault.decrypt(restored_keys[0].ciphertext, restored_keys[0].nonce)
        == seeded["secret_plaintext"]
    )
    assert target_db.routing_configs[1].agent_overrides == {
        "career_chat": {"provider": "gemini", "model": "gemini-3.5-flash-lite"}
    }
    assert target_db.master_profiles[1].profile_json["headline"] == "Senior Data Engineer"
