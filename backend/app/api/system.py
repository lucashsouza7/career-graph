"""Full workspace computer-migration backup/restore and selective/full hard reset endpoints."""

from __future__ import annotations

import asyncio
import base64
import binascii
import json
import logging
import os
import shutil
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated, Any, Literal

from argon2.low_level import Type as Argon2Type
from argon2.low_level import hash_secret_raw
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.profile_coach import normalize_master_profile
from app.api.chat import iso_utc
from app.batches.orchestrator import get_batch_orchestrator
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
from app.db.session import get_db_session
from app.observability.logging import log_event
from app.rag.backup import MAX_CV_RAW_TEXT_LEN, MAX_FACT_CONTENT_LEN, BackupFact, BackupProfile
from app.rag.cv_parser import CvValidationError, sanitize_filename
from app.rag.embeddings import EmbeddingProvider, get_embedding_provider
from app.security.vault import (
    AES_KEY_BYTES,
    AES_NONCE_BYTES,
    ARGON2_MEMORY_COST,
    ARGON2_PARALLELISM,
    ARGON2_SALT_BYTES,
    ARGON2_TIME_COST,
    LocalVault,
    VaultLockedError,
    get_vault,
    mask_api_key,
)

router = APIRouter(prefix="/api/v1/system", tags=["system"])
logger = logging.getLogger("career_graph.system_api")

DbSession = Annotated[AsyncSession, Depends(get_db_session)]
EmbeddingDep = Annotated[EmbeddingProvider, Depends(get_embedding_provider)]
VaultDep = Annotated[LocalVault, Depends(get_vault)]

WORKSPACE_BACKUP_SCHEMA_VERSION = 2
MAX_WORKSPACE_BACKUP_BYTES = 25 * 1024 * 1024
EXPORTS_DIR = Path("/data/exports")

ResetScope = Literal[
    "base_cv",
    "rag_memory",
    "jobs_and_runs",
    "chat_and_coach",
    "telemetry",
    "llm_and_vault",
]

_LANGGRAPH_CHECKPOINT_TABLES: tuple[str, ...] = (
    "checkpoint_writes",
    "checkpoint_blobs",
    "checkpoints",
)


class WorkspaceJobPostingBackup(BaseModel):
    """Serialized JobPosting row inside a workspace backup."""

    model_config = ConfigDict(extra="forbid")

    id: str | None = Field(default=None, max_length=64)
    source_url: str | None = Field(default=None, max_length=2048)
    resolved_url: str | None = Field(default=None, max_length=2048)
    ats_platform: str = Field(default="generic", max_length=64)
    ats_rules: dict[str, Any] = Field(default_factory=dict)
    title: str | None = Field(default=None, max_length=255)
    company: str | None = Field(default=None, max_length=255)
    location: str | None = Field(default=None, max_length=255)
    description_text: str | None = Field(default=None, max_length=200_000)
    job_language: str = Field(default="unknown", max_length=16)
    target_cv_language: str = Field(default="unknown", max_length=16)
    language_override_reason: str | None = Field(default=None, max_length=255)
    ingestion_layer: str = Field(default="layer1_html", max_length=32)
    status: str = Field(default="ingested", max_length=32)
    block_reason: str | None = Field(default=None, max_length=255)
    created_at: str | None = Field(default=None, max_length=64)


class WorkspaceTailorRunBackup(BaseModel):
    """Serialized TailorRun row (strictly excluding raw binary PDF/DOCX bytes)."""

    model_config = ConfigDict(extra="forbid")

    id: str | None = Field(default=None, max_length=64)
    job_id: str = Field(..., min_length=1, max_length=64)
    status: str = Field(default="completed", max_length=32)
    tailoring_level: str = Field(default="balanced", max_length=32)
    target_language: str = Field(default="en", max_length=16)
    ats_platform: str = Field(default="generic", max_length=64)
    analyst_output: dict[str, Any] = Field(default_factory=dict)
    structured_cv: dict[str, Any] = Field(default_factory=dict)
    recruiter_score: int | None = None
    anti_hallucination_passed: bool = False
    hallucination_issues: list[str] = Field(default_factory=list)
    revision_count: int = 0
    recruiter_feedback: str | None = None
    changes_summary: list[str] = Field(default_factory=list)
    parser_audit_passed: bool = False
    parser_audit_issues: list[str] = Field(default_factory=list)
    parser_extracted_text: str | None = None
    parser_word_count: int = 0
    parser_page_count: int = 0
    export_filename_stem: str | None = Field(default=None, max_length=200)
    markdown_text: str | None = None
    cover_letter_text: str | None = None
    cover_letter_language: str | None = Field(default=None, max_length=16)
    recruiter_message_text: str | None = None
    recruiter_message_language: str | None = Field(default=None, max_length=16)
    application_status: str = Field(default="generated", max_length=32)
    tracker_notes: str | None = None
    created_at: str | None = Field(default=None, max_length=64)
    completed_at: str | None = Field(default=None, max_length=64)


class WorkspaceChatMessageBackup(BaseModel):
    """Serialized ChatMessage inside a workspace backup."""

    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    mode: str | None = Field(default=None, max_length=32)
    content: str = Field(..., min_length=1, max_length=40_000)
    cited_fact_ids: list[str] = Field(default_factory=list)
    cited_facts_preview: list[dict[str, Any]] = Field(default_factory=list)
    attachments_preview: list[dict[str, Any]] = Field(default_factory=list)
    linked_job_id: str | None = Field(default=None, max_length=64)
    linked_batch_id: str | None = Field(default=None, max_length=64)
    created_at: str | None = Field(default=None, max_length=64)


class WorkspaceChatSessionBackup(BaseModel):
    """Serialized ChatSession with messages inside a workspace backup."""

    model_config = ConfigDict(extra="forbid")

    id: str | None = Field(default=None, max_length=64)
    workspace: Literal["career_chat", "profile_coach"] = "career_chat"
    title: str = Field(default="New conversation", max_length=200)
    platform: str | None = Field(default=None, max_length=64)
    profile_source_text: str | None = Field(default=None, max_length=200_000)
    profile_source_filename: str | None = Field(default=None, max_length=255)
    created_at: str | None = Field(default=None, max_length=64)
    updated_at: str | None = Field(default=None, max_length=64)
    messages: list[WorkspaceChatMessageBackup] = Field(default_factory=list, max_length=500)


class WorkspaceSuggestionBackup(BaseModel):
    """Serialized ProfileCoachSuggestion inside a workspace backup."""

    model_config = ConfigDict(extra="forbid")

    fingerprint: str = Field(..., min_length=1, max_length=128)
    platform: str = Field(default="all", max_length=64)
    title_en: str = Field(..., min_length=1, max_length=200)
    title_pt: str = Field(..., min_length=1, max_length=200)
    body_en: str = Field(..., min_length=1, max_length=5000)
    body_pt: str = Field(..., min_length=1, max_length=5000)
    source_kind: str = Field(default="job_trend", max_length=32)
    evidence_count: int = Field(default=1, ge=1)
    suggested_prompt_en: str = Field(..., min_length=1, max_length=5000)
    suggested_prompt_pt: str = Field(..., min_length=1, max_length=5000)
    status: Literal["unread", "read", "dismissed", "applied"] = "unread"
    created_at: str | None = Field(default=None, max_length=64)


class EncryptedLlmBundle(BaseModel):
    """Argon2id + AES-256-GCM encrypted bundle of LLM API keys and routing settings."""

    model_config = ConfigDict(extra="forbid")

    kdf: Literal["argon2id"] = "argon2id"
    salt_b64: str = Field(..., min_length=1, max_length=128)
    nonce_b64: str = Field(..., min_length=1, max_length=128)
    ciphertext_b64: str = Field(..., min_length=1)


class WorkspaceTelemetryEventBackup(BaseModel):
    """Serialized LlmTelemetryEvent inside a workspace backup (zero PII/prompts)."""

    model_config = ConfigDict(extra="forbid")

    agent_name: str = Field(..., min_length=1, max_length=64)
    operation: str = Field(..., min_length=1, max_length=128)
    provider: str = Field(..., min_length=1, max_length=32)
    model_name: str = Field(..., min_length=1, max_length=128)
    status: str = Field(default="ok", max_length=32)
    latency_ms: int = Field(default=0, ge=0)
    input_tokens: int | None = None
    output_tokens: int | None = None
    total_tokens: int | None = None
    error_type: str | None = Field(default=None, max_length=128)
    used_ollama_fallback: bool = False
    created_at: str | None = Field(default=None, max_length=64)


class WorkspaceBackupPayload(BaseModel):
    """Full workspace backup payload for moving CareerGraph to another computer."""

    model_config = ConfigDict(extra="forbid")

    schema_version: Literal[2] = WORKSPACE_BACKUP_SCHEMA_VERSION
    exported_at: str | None = Field(default=None, max_length=64)
    app: str = Field(default="careergraph", min_length=1, max_length=64)
    base_cv: BackupProfile | None = None
    master_profile: dict[str, Any] | None = None
    rag_facts: list[BackupFact] = Field(default_factory=list, max_length=5000)
    job_postings: list[WorkspaceJobPostingBackup] = Field(default_factory=list, max_length=2000)
    tailor_runs: list[WorkspaceTailorRunBackup] = Field(default_factory=list, max_length=2000)
    chat_sessions: list[WorkspaceChatSessionBackup] = Field(default_factory=list, max_length=500)
    profile_coach_suggestions: list[WorkspaceSuggestionBackup] = Field(
        default_factory=list,
        max_length=500,
    )
    telemetry_events: list[WorkspaceTelemetryEventBackup] = Field(
        default_factory=list,
        max_length=5000,
    )
    encrypted_llm_bundle: EncryptedLlmBundle | None = None


class WorkspaceBackupExportRequest(BaseModel):
    """Export options allowing optional passphrase-encrypted LLM API keys and routing."""

    model_config = ConfigDict(extra="forbid")

    include_llm_keys: bool = False
    passphrase: str | None = Field(default=None, max_length=256)


class WorkspaceBackupImportRequest(BaseModel):
    """Import request for a full workspace backup (with optional bundle passphrase)."""

    model_config = ConfigDict(extra="forbid")

    mode: Literal["replace", "merge"] = "merge"
    backup: WorkspaceBackupPayload
    passphrase: str | None = Field(default=None, max_length=256)


class SystemResetRequest(BaseModel):
    """Strict confirmation payload for selective or full hard reset."""

    model_config = ConfigDict(extra="forbid")

    confirm: Literal["RESET"]
    scopes: list[ResetScope] = Field(..., min_length=1, max_length=6)


def _parse_iso_dt(value: str | None) -> datetime:
    if not value:
        return datetime.now(UTC)
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed if parsed.tzinfo is not None else parsed.replace(tzinfo=UTC)
    except ValueError:
        return datetime.now(UTC)


def _safe_uuid(value: str | None) -> uuid.UUID | None:
    if not value:
        return None
    try:
        return uuid.UUID(value)
    except ValueError:
        return None


def _safe_filename(raw_filename: str) -> str:
    try:
        return sanitize_filename(raw_filename)
    except CvValidationError:
        return "imported_resume.txt"


def _clean_exports_dir(exports_dir: Path | None = None) -> int:
    """Remove generated files inside /data/exports without deleting the mount point itself."""
    target = exports_dir or EXPORTS_DIR
    if not target.exists() or not target.is_dir():
        return 0
    removed = 0
    for child in list(target.iterdir()):
        try:
            if child.is_dir() and not child.is_symlink():
                shutil.rmtree(child)
            else:
                child.unlink(missing_ok=True)
            removed += 1
        except OSError:
            continue
    return removed


async def _clear_langgraph_checkpoints(session: AsyncSession) -> None:
    """Clear LangGraph PostgreSQL checkpoint tables if they exist in the current database."""
    for table_name in _LANGGRAPH_CHECKPOINT_TABLES:
        try:
            async with session.begin_nested():
                await session.execute(text(f"DELETE FROM {table_name}"))
        except Exception:
            # Table may not exist yet or session may be an in-memory unit-test double.
            continue


async def _delete_all_rows(session: AsyncSession, model: type[Any]) -> int:
    """Delete all rows of a model cleanly across both PostgreSQL and InMemoryAsyncSession."""
    rows = list((await session.execute(select(model))).scalars().all())
    if not rows:
        return 0
    try:
        result = await session.execute(delete(model))
        rowcount = getattr(result, "rowcount", None)
        if isinstance(rowcount, int) and rowcount >= len(rows):
            return rowcount
    except Exception:
        pass
    for row in rows:
        await session.delete(row)
    return len(rows)


def _format_validation_error(exc: ValidationError) -> str:
    errors = exc.errors()
    if not errors:
        return "Workspace backup failed schema validation."
    first = errors[0]
    loc = ".".join(str(part) for part in first.get("loc", ()) if part != "__root__")
    msg = str(first.get("msg", "Invalid value."))
    return f"Invalid workspace backup at '{loc or 'backup'}': {msg}"


MIN_BACKUP_PASSPHRASE_LENGTH = 6


def _derive_backup_key(passphrase: str, salt: bytes) -> bytes:
    """Derive a 256-bit AES key from a backup passphrase using Argon2id."""
    return hash_secret_raw(
        secret=passphrase.encode("utf-8"),
        salt=salt,
        time_cost=ARGON2_TIME_COST,
        memory_cost=ARGON2_MEMORY_COST,
        parallelism=ARGON2_PARALLELISM,
        hash_len=AES_KEY_BYTES,
        type=Argon2Type.ID,
    )


def _encrypt_llm_bundle(bundle_data: dict[str, Any], passphrase: str) -> dict[str, str]:
    """Encrypt serialized LLM keys + routing JSON using Argon2id + AES-256-GCM."""
    salt = os.urandom(ARGON2_SALT_BYTES)
    nonce = os.urandom(AES_NONCE_BYTES)
    derived_key = _derive_backup_key(passphrase, salt)
    plaintext = json.dumps(bundle_data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    ciphertext = AESGCM(derived_key).encrypt(nonce, plaintext, None)
    return {
        "kdf": "argon2id",
        "salt_b64": base64.b64encode(salt).decode("ascii"),
        "nonce_b64": base64.b64encode(nonce).decode("ascii"),
        "ciphertext_b64": base64.b64encode(ciphertext).decode("ascii"),
    }


def _decrypt_llm_bundle(bundle: EncryptedLlmBundle, passphrase: str) -> dict[str, Any]:
    """Decrypt an Argon2id + AES-256-GCM encrypted LLM bundle; raises ValueError on failure."""
    try:
        salt = base64.b64decode(bundle.salt_b64, validate=True)
        nonce = base64.b64decode(bundle.nonce_b64, validate=True)
        ciphertext = base64.b64decode(bundle.ciphertext_b64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("Corrupted base64 in encrypted key bundle.") from exc

    if len(salt) != ARGON2_SALT_BYTES or len(nonce) != AES_NONCE_BYTES or not ciphertext:
        raise ValueError("Invalid cryptographic parameters in encrypted key bundle.")

    derived_key = _derive_backup_key(passphrase, salt)
    try:
        plaintext = AESGCM(derived_key).decrypt(nonce, ciphertext, None)
    except InvalidTag as exc:
        raise ValueError("Incorrect backup passphrase.") from exc

    try:
        parsed = json.loads(plaintext.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValueError("Decrypted bundle is not valid JSON.") from exc

    if not isinstance(parsed, dict):
        raise ValueError("Decrypted bundle has invalid structure.")
    return parsed


async def _build_workspace_backup_response(
    session: AsyncSession,
    vault: LocalVault | None = None,
    *,
    include_llm_keys: bool = False,
    passphrase: str | None = None,
) -> Response:
    """Serialize workspace data and optionally attach an encrypted LLM key/routing bundle."""
    encrypted_llm_bundle: dict[str, str] | None = None
    exported_keys_count = 0

    if include_llm_keys:
        if not passphrase or len(passphrase) < MIN_BACKUP_PASSPHRASE_LENGTH:
            return JSONResponse(
                status_code=400,
                content={
                    "error": "backup_passphrase_required",
                    "message": (
                        "Enter a passphrase of at least 6 characters to encrypt your API keys."
                    ),
                },
            )
        if vault is None:
            return JSONResponse(
                status_code=423,
                content={
                    "error": "vault_locked",
                    "message": (
                        "Your local API key vault is locked. Unlock it in Settings first."
                    ),
                },
            )
        await vault.ensure_initialized(session)
        if not vault.unlocked:
            return JSONResponse(
                status_code=423,
                content={
                    "error": "vault_locked",
                    "message": (
                        "Your local API key vault is locked. Unlock it in Settings first."
                    ),
                },
            )

        api_keys = list(
            (await session.execute(select(LlmApiKey).order_by(LlmApiKey.priority.asc())))
            .scalars()
            .all()
        )
        decrypted_keys: list[dict[str, Any]] = []
        try:
            for key_row in api_keys:
                plaintext_key = vault.decrypt(key_row.ciphertext, key_row.nonce)
                decrypted_keys.append(
                    {
                        "provider": key_row.provider,
                        "api_key": plaintext_key,
                        "masked_key": key_row.masked_key,
                        "priority": int(key_row.priority),
                        "enabled": bool(key_row.enabled),
                        "is_invalid": bool(key_row.is_invalid),
                    }
                )
        except VaultLockedError:
            return JSONResponse(
                status_code=423,
                content={
                    "error": "vault_locked",
                    "message": (
                        "Your local API key vault is locked. Unlock it in Settings first."
                    ),
                },
            )

        routing_row = await session.get(LlmRoutingConfig, 1)
        routing_payload: dict[str, Any] | None = None
        if routing_row is not None:
            routing_payload = {
                "default_provider": routing_row.default_provider,
                "default_model": routing_row.default_model,
                "ollama_base_url": routing_row.ollama_base_url,
                "azure_endpoint": routing_row.azure_endpoint,
                "azure_api_version": routing_row.azure_api_version,
                "github_models_base_url": routing_row.github_models_base_url,
                "agent_overrides": (
                    routing_row.agent_overrides
                    if isinstance(routing_row.agent_overrides, dict)
                    else {}
                ),
                "fallback_to_ollama_on_exhausted": bool(
                    routing_row.fallback_to_ollama_on_exhausted
                ),
                "ollama_fallback_model": routing_row.ollama_fallback_model,
            }

        encrypted_llm_bundle = _encrypt_llm_bundle(
            {"llm_api_keys": decrypted_keys, "routing": routing_payload},
            passphrase,
        )
        exported_keys_count = len(decrypted_keys)

    active_cv = (
        await session.execute(
            select(BaseCv)
            .where(BaseCv.is_active.is_(True))
            .order_by(BaseCv.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    master_profile_row = await session.get(MasterProfile, 1)

    active_facts = list(
        (
            await session.execute(
                select(RagFact)
                .where(RagFact.is_active.is_(True))
                .order_by(RagFact.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    jobs = list(
        (await session.execute(select(JobPosting).order_by(JobPosting.created_at.desc())))
        .scalars()
        .all()
    )
    runs = list(
        (await session.execute(select(TailorRun).order_by(TailorRun.created_at.desc())))
        .scalars()
        .all()
    )
    sessions = list(
        (await session.execute(select(ChatSession).order_by(ChatSession.created_at.desc())))
        .scalars()
        .all()
    )
    all_messages = list(
        (await session.execute(select(ChatMessage).order_by(ChatMessage.created_at.asc())))
        .scalars()
        .all()
    )
    suggestions = list(
        (
            await session.execute(
                select(ProfileCoachSuggestion).order_by(ProfileCoachSuggestion.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    telemetry_rows = list(
        (
            await session.execute(
                select(LlmTelemetryEvent)
                .order_by(LlmTelemetryEvent.created_at.desc())
                .limit(5000)
            )
        )
        .scalars()
        .all()
    )

    messages_by_session: dict[uuid.UUID, list[ChatMessage]] = {}
    for msg in all_messages:
        messages_by_session.setdefault(msg.session_id, []).append(msg)

    base_cv_payload: dict[str, Any] | None = None
    if active_cv is not None:
        base_cv_payload = {
            "filename": active_cv.filename,
            "content_type": active_cv.content_type,
            "detected_language": active_cv.detected_language,
            "raw_text": active_cv.raw_text,
            "created_at": iso_utc(active_cv.created_at),
        }

    master_profile_payload: dict[str, Any] | None = (
        normalize_master_profile(master_profile_row.profile_json)
        if master_profile_row is not None and master_profile_row.profile_json
        else None
    )

    payload: dict[str, Any] = {
        "schema_version": WORKSPACE_BACKUP_SCHEMA_VERSION,
        "exported_at": iso_utc(datetime.now(UTC)),
        "app": "careergraph",
        "base_cv": base_cv_payload,
        "master_profile": master_profile_payload,
        "rag_facts": [
            {
                "category": fact.category,
                "content": fact.content,
                "content_pt": fact.content_pt,
                "context_note": fact.context_note,
                "source": fact.source,
                "created_at": iso_utc(fact.created_at),
            }
            for fact in active_facts
        ],
        "job_postings": [
            {
                "id": str(job.id),
                "source_url": job.source_url,
                "resolved_url": job.resolved_url,
                "ats_platform": job.ats_platform or "generic",
                "ats_rules": job.ats_rules if isinstance(job.ats_rules, dict) else {},
                "title": job.title,
                "company": job.company,
                "location": job.location,
                "description_text": job.description_text,
                "job_language": job.job_language or "unknown",
                "target_cv_language": job.target_cv_language or "unknown",
                "language_override_reason": job.language_override_reason,
                "ingestion_layer": job.ingestion_layer or "layer1_html",
                "status": job.status or "ingested",
                "block_reason": job.block_reason,
                "created_at": iso_utc(job.created_at),
            }
            for job in jobs
        ],
        "tailor_runs": [
            {
                "id": str(run.id),
                "job_id": str(run.job_id),
                "status": run.status,
                "tailoring_level": run.tailoring_level,
                "target_language": run.target_language,
                "ats_platform": run.ats_platform,
                "analyst_output": (
                    run.analyst_output if isinstance(run.analyst_output, dict) else {}
                ),
                "structured_cv": run.structured_cv if isinstance(run.structured_cv, dict) else {},
                "recruiter_score": run.recruiter_score,
                "anti_hallucination_passed": bool(run.anti_hallucination_passed),
                "hallucination_issues": list(run.hallucination_issues or []),
                "revision_count": int(run.revision_count or 0),
                "recruiter_feedback": run.recruiter_feedback,
                "changes_summary": list(run.changes_summary or []),
                "parser_audit_passed": bool(run.parser_audit_passed),
                "parser_audit_issues": list(run.parser_audit_issues or []),
                "parser_extracted_text": run.parser_extracted_text,
                "parser_word_count": int(run.parser_word_count or 0),
                "parser_page_count": int(run.parser_page_count or 0),
                "export_filename_stem": run.export_filename_stem,
                "markdown_text": run.markdown_text,
                "cover_letter_text": run.cover_letter_text,
                "cover_letter_language": run.cover_letter_language,
                "recruiter_message_text": run.recruiter_message_text,
                "recruiter_message_language": run.recruiter_message_language,
                "application_status": run.application_status,
                "tracker_notes": run.tracker_notes,
                "created_at": iso_utc(run.created_at),
                "completed_at": iso_utc(run.completed_at),
            }
            for run in runs
        ],
        "chat_sessions": [
            {
                "id": str(cs.id),
                "workspace": cs.workspace,
                "title": cs.title,
                "platform": cs.platform,
                "profile_source_text": cs.profile_source_text,
                "profile_source_filename": cs.profile_source_filename,
                "created_at": iso_utc(cs.created_at),
                "updated_at": iso_utc(cs.updated_at),
                "messages": [
                    {
                        "role": msg.role,
                        "mode": msg.mode,
                        "content": msg.content,
                        "cited_fact_ids": list(msg.cited_fact_ids or []),
                        "cited_facts_preview": list(msg.cited_facts_preview or []),
                        "attachments_preview": list(
                            getattr(msg, "attachments_preview", None) or []
                        ),
                        "linked_job_id": str(msg.linked_job_id) if msg.linked_job_id else None,
                        "linked_batch_id": (
                            str(msg.linked_batch_id) if msg.linked_batch_id else None
                        ),
                        "created_at": iso_utc(msg.created_at),
                    }
                    for msg in sorted(
                        messages_by_session.get(cs.id, []),
                        key=lambda m: m.created_at,
                    )
                ],
            }
            for cs in sessions
        ],
        "profile_coach_suggestions": [
            {
                "fingerprint": s.fingerprint,
                "platform": s.platform,
                "title_en": s.title_en,
                "title_pt": s.title_pt,
                "body_en": s.body_en,
                "body_pt": s.body_pt,
                "source_kind": s.source_kind,
                "evidence_count": s.evidence_count,
                "suggested_prompt_en": s.suggested_prompt_en,
                "suggested_prompt_pt": s.suggested_prompt_pt,
                "status": s.status,
                "created_at": iso_utc(s.created_at),
            }
            for s in suggestions
        ],
        "telemetry_events": [
            {
                "agent_name": ev.agent_name,
                "operation": ev.operation,
                "provider": ev.provider,
                "model_name": ev.model_name,
                "status": ev.status,
                "latency_ms": int(ev.latency_ms or 0),
                "input_tokens": ev.input_tokens,
                "output_tokens": ev.output_tokens,
                "total_tokens": ev.total_tokens,
                "error_type": ev.error_type,
                "used_ollama_fallback": bool(ev.used_ollama_fallback),
                "created_at": iso_utc(ev.created_at),
            }
            for ev in telemetry_rows
        ],
    }

    if encrypted_llm_bundle is not None:
        payload["encrypted_llm_bundle"] = encrypted_llm_bundle

    date_stamp = datetime.now(UTC).strftime("%Y-%m-%d")
    filename = f"careergraph-workspace-backup-{date_stamp}.json"
    body = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")

    log_event(
        logger,
        logging.INFO,
        "system.backup_exported",
        has_base_cv=active_cv is not None,
        has_master_profile=master_profile_payload is not None,
        includes_encrypted_llm_bundle=encrypted_llm_bundle is not None,
        encrypted_keys_count=exported_keys_count,
        rag_facts_count=len(active_facts),
        jobs_count=len(jobs),
        runs_count=len(runs),
        chat_sessions_count=len(sessions),
        suggestions_count=len(suggestions),
    )
    return Response(
        content=body,
        media_type="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
        },
    )


@router.get("/backup/export")
async def export_workspace_backup(session: DbSession) -> Response:
    """Export a zero-secret full workspace JSON backup for computer migration."""
    return await _build_workspace_backup_response(session, include_llm_keys=False)


@router.post("/backup/export")
async def export_workspace_backup_post(
    payload: WorkspaceBackupExportRequest,
    session: DbSession,
    vault: VaultDep,
) -> Response:
    """Export full workspace JSON backup, optionally including Argon2id+AES-256-GCM LLM keys."""
    return await _build_workspace_backup_response(
        session,
        vault=vault,
        include_llm_keys=payload.include_llm_keys,
        passphrase=payload.passphrase,
    )


@router.post("/backup/import")
async def import_workspace_backup(
    request: Request,
    session: DbSession,
    embedder: EmbeddingDep,
    vault: VaultDep,
) -> Any:
    """Import a full workspace backup (25 MB cap, optional encrypted LLM bundle, re-embedding)."""
    raw_body = await request.body()
    if len(raw_body) > MAX_WORKSPACE_BACKUP_BYTES:
        return JSONResponse(
            status_code=413,
            content={
                "error": "backup_too_large",
                "message": "Workspace backup exceeds the 25 MB limit.",
            },
        )

    try:
        parsed_json = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return JSONResponse(
            status_code=400,
            content={
                "error": "invalid_json",
                "message": "Backup file is not valid UTF-8 JSON.",
            },
        )

    try:
        import_req = WorkspaceBackupImportRequest.model_validate(parsed_json)
    except ValidationError as exc:
        return JSONResponse(
            status_code=422,
            content={
                "error": "invalid_backup_schema",
                "message": _format_validation_error(exc),
            },
        )

    backup = import_req.backup
    mode = import_req.mode

    # Decrypt and validate encrypted LLM bundle BEFORE mutating any database state
    decrypted_llm_bundle: dict[str, Any] | None = None
    if backup.encrypted_llm_bundle is not None:
        if not import_req.passphrase:
            return JSONResponse(
                status_code=400,
                content={
                    "error": "backup_passphrase_required",
                    "message": (
                        "This backup includes encrypted API keys. Enter the backup passphrase "
                        "to restore them."
                    ),
                },
            )
        try:
            decrypted_llm_bundle = _decrypt_llm_bundle(
                backup.encrypted_llm_bundle,
                import_req.passphrase,
            )
        except ValueError:
            return JSONResponse(
                status_code=400,
                content={
                    "error": "invalid_backup_passphrase",
                    "message": "Incorrect backup passphrase or corrupted encrypted key bundle.",
                },
            )
        await vault.ensure_initialized(session)
        if not vault.unlocked:
            return JSONResponse(
                status_code=423,
                content={
                    "error": "vault_locked",
                    "message": (
                        "Your local API key vault is locked. Unlock it in Settings before "
                        "restoring encrypted API keys."
                    ),
                },
            )

    if mode == "replace":
        await get_batch_orchestrator().cancel_all_active_batches()
        await _delete_all_rows(session, ChatMessage)
        await _delete_all_rows(session, ChatSession)
        await _delete_all_rows(session, ProfileCoachSuggestion)
        await _delete_all_rows(session, MasterProfile)
        await _delete_all_rows(session, BatchItem)
        await _delete_all_rows(session, Batch)
        await _delete_all_rows(session, TailorRun)
        await _delete_all_rows(session, JobPosting)
        await _delete_all_rows(session, FactConflict)
        await _delete_all_rows(session, RagFact)
        await _delete_all_rows(session, OnboardingSession)
        await _delete_all_rows(session, BaseCv)
        await _delete_all_rows(session, LlmTelemetryEvent)
        if decrypted_llm_bundle is not None:
            await _delete_all_rows(session, KeyModelHealth)
            await _delete_all_rows(session, LlmApiKey)

    # 1. Restore Base CV
    restored_cv_id: uuid.UUID | None = None
    base_cv_count = 0
    if backup.base_cv is not None:
        existing_cvs = list(
            (await session.execute(select(BaseCv).where(BaseCv.is_active.is_(True))))
            .scalars()
            .all()
        )
        if mode == "replace" or not existing_cvs:
            raw_text = backup.base_cv.raw_text.strip()[:MAX_CV_RAW_TEXT_LEN]
            if raw_text:
                new_cv = BaseCv(
                    filename=_safe_filename(backup.base_cv.filename),
                    content_type=backup.base_cv.content_type.strip() or "text/plain",
                    file_size_bytes=len(raw_text.encode("utf-8")),
                    raw_text=raw_text,
                    detected_language=backup.base_cv.detected_language.strip() or "unknown",
                    is_active=True,
                )
                session.add(new_cv)
                await session.flush()
                restored_cv_id = new_cv.id
                base_cv_count = 1
        elif existing_cvs:
            restored_cv_id = existing_cvs[0].id

    # 2. Restore & locally re-embed RAG facts
    existing_facts = list(
        (await session.execute(select(RagFact).where(RagFact.is_active.is_(True)))).scalars().all()
    )
    seen_facts = (
        {(f.category.strip().lower(), f.content.strip().lower()) for f in existing_facts}
        if mode == "merge"
        else set()
    )
    facts_to_insert: list[dict[str, Any]] = []
    for fact_item in backup.rag_facts:
        cat = fact_item.category.strip()[:64]
        content = fact_item.content.strip()[:MAX_FACT_CONTENT_LEN]
        if not cat or not content:
            continue
        key = (cat.lower(), content.lower())
        if key in seen_facts:
            continue
        seen_facts.add(key)
        facts_to_insert.append(
            {
                "category": cat,
                "content": content,
                "content_pt": (
                    fact_item.content_pt.strip()[:MAX_FACT_CONTENT_LEN]
                    if fact_item.content_pt
                    else None
                ),
                "context_note": (
                    fact_item.context_note.strip()[:255] if fact_item.context_note else None
                ),
                "source": fact_item.source.strip()[:32] or "manual",
            }
        )

    if facts_to_insert:
        vectors = await asyncio.to_thread(
            embedder.embed_texts,
            [item["content"] for item in facts_to_insert],
        )
        for item, vector in zip(facts_to_insert, vectors, strict=True):
            session.add(
                RagFact(
                    category=item["category"],
                    content=item["content"],
                    content_pt=item["content_pt"],
                    context_note=item["context_note"],
                    source=item["source"],
                    source_cv_id=restored_cv_id if item["source"] == "base_cv" else None,
                    embedding=vector,
                    is_active=True,
                )
            )

    # 3. Restore JobPostings
    job_id_map: dict[str, uuid.UUID] = {}
    existing_jobs = list((await session.execute(select(JobPosting))).scalars().all())
    existing_job_ids = {row.id for row in existing_jobs}
    jobs_imported = 0
    for job_item in backup.job_postings:
        orig_uuid = _safe_uuid(job_item.id)
        if mode == "merge" and orig_uuid is not None and orig_uuid in existing_job_ids:
            job_id_map[str(orig_uuid)] = orig_uuid
            continue
        new_job_id = (
            orig_uuid
            if orig_uuid is not None and orig_uuid not in existing_job_ids
            else uuid.uuid4()
        )
        existing_job_ids.add(new_job_id)
        job_row = JobPosting(
            id=new_job_id,
            source_url=job_item.source_url,
            resolved_url=job_item.resolved_url,
            ats_platform=job_item.ats_platform,
            ats_rules=job_item.ats_rules,
            title=job_item.title,
            company=job_item.company,
            location=job_item.location,
            description_text=job_item.description_text,
            job_language=job_item.job_language,
            target_cv_language=job_item.target_cv_language,
            language_override_reason=job_item.language_override_reason,
            ingestion_layer=job_item.ingestion_layer,
            status=job_item.status,
            block_reason=job_item.block_reason,
            created_at=_parse_iso_dt(job_item.created_at),
        )
        session.add(job_row)
        if job_item.id:
            job_id_map[job_item.id] = new_job_id
        jobs_imported += 1

    await session.flush()

    # 4. Restore TailorRuns (without binary pdf/docx)
    existing_runs = list((await session.execute(select(TailorRun))).scalars().all())
    existing_run_ids = {row.id for row in existing_runs}
    runs_imported = 0
    for run_item in backup.tailor_runs:
        mapped_job_id = job_id_map.get(run_item.job_id) or _safe_uuid(run_item.job_id)
        if mapped_job_id is None or mapped_job_id not in existing_job_ids:
            continue
        orig_run_id = _safe_uuid(run_item.id)
        if mode == "merge" and orig_run_id is not None and orig_run_id in existing_run_ids:
            continue
        new_run_id = (
            orig_run_id
            if orig_run_id is not None and orig_run_id not in existing_run_ids
            else uuid.uuid4()
        )
        existing_run_ids.add(new_run_id)
        session.add(
            TailorRun(
                id=new_run_id,
                job_id=mapped_job_id,
                base_cv_id=restored_cv_id,
                thread_id=str(new_run_id),
                status=run_item.status,
                tailoring_level=run_item.tailoring_level,
                target_language=run_item.target_language,
                ats_platform=run_item.ats_platform,
                analyst_output=run_item.analyst_output,
                structured_cv=run_item.structured_cv,
                recruiter_score=run_item.recruiter_score,
                anti_hallucination_passed=run_item.anti_hallucination_passed,
                hallucination_issues=run_item.hallucination_issues,
                revision_count=run_item.revision_count,
                recruiter_feedback=run_item.recruiter_feedback,
                changes_summary=run_item.changes_summary,
                parser_audit_passed=run_item.parser_audit_passed,
                parser_audit_issues=run_item.parser_audit_issues,
                parser_extracted_text=run_item.parser_extracted_text,
                parser_word_count=run_item.parser_word_count,
                parser_page_count=run_item.parser_page_count,
                export_filename_stem=run_item.export_filename_stem,
                markdown_text=run_item.markdown_text,
                cover_letter_text=run_item.cover_letter_text,
                cover_letter_language=run_item.cover_letter_language,
                recruiter_message_text=run_item.recruiter_message_text,
                recruiter_message_language=run_item.recruiter_message_language,
                application_status=run_item.application_status,
                tracker_notes=run_item.tracker_notes,
                created_at=_parse_iso_dt(run_item.created_at),
                completed_at=_parse_iso_dt(run_item.completed_at)
                if run_item.completed_at
                else None,
            )
        )
        runs_imported += 1

    # 5. Restore ChatSessions + ChatMessages
    existing_sessions = list((await session.execute(select(ChatSession))).scalars().all())
    existing_session_ids = {row.id for row in existing_sessions}
    sessions_imported = 0
    messages_imported = 0
    for cs_item in backup.chat_sessions:
        orig_cs_id = _safe_uuid(cs_item.id)
        if mode == "merge" and orig_cs_id is not None and orig_cs_id in existing_session_ids:
            continue
        new_cs_id = (
            orig_cs_id
            if orig_cs_id is not None and orig_cs_id not in existing_session_ids
            else uuid.uuid4()
        )
        existing_session_ids.add(new_cs_id)
        cs_row = ChatSession(
            id=new_cs_id,
            workspace=cs_item.workspace,
            title=cs_item.title,
            platform=cs_item.platform,
            profile_source_text=cs_item.profile_source_text,
            profile_source_filename=cs_item.profile_source_filename,
            created_at=_parse_iso_dt(cs_item.created_at),
            updated_at=_parse_iso_dt(cs_item.updated_at),
        )
        session.add(cs_row)
        sessions_imported += 1

        for msg_item in cs_item.messages:
            linked_job_uuid = (
                job_id_map.get(msg_item.linked_job_id)
                if msg_item.linked_job_id
                else None
            ) or _safe_uuid(msg_item.linked_job_id)
            session.add(
                ChatMessage(
                    session_id=new_cs_id,
                    role=msg_item.role,
                    mode=msg_item.mode,
                    content=msg_item.content,
                    cited_fact_ids=msg_item.cited_fact_ids,
                    cited_facts_preview=msg_item.cited_facts_preview,
                    attachments_preview=msg_item.attachments_preview,
                    linked_job_id=linked_job_uuid,
                    linked_batch_id=_safe_uuid(msg_item.linked_batch_id),
                    created_at=_parse_iso_dt(msg_item.created_at),
                )
            )
            messages_imported += 1

    # 6. Restore ProfileCoachSuggestions (deduped by fingerprint)
    existing_suggestions = list(
        (await session.execute(select(ProfileCoachSuggestion))).scalars().all()
    )
    seen_fps = {row.fingerprint for row in existing_suggestions} if mode == "merge" else set()
    suggestions_imported = 0
    for sug_item in backup.profile_coach_suggestions:
        if sug_item.fingerprint in seen_fps:
            continue
        seen_fps.add(sug_item.fingerprint)
        session.add(
            ProfileCoachSuggestion(
                fingerprint=sug_item.fingerprint,
                platform=sug_item.platform,
                title_en=sug_item.title_en,
                title_pt=sug_item.title_pt,
                body_en=sug_item.body_en,
                body_pt=sug_item.body_pt,
                source_kind=sug_item.source_kind,
                evidence_count=sug_item.evidence_count,
                suggested_prompt_en=sug_item.suggested_prompt_en,
                suggested_prompt_pt=sug_item.suggested_prompt_pt,
                status=sug_item.status,
                created_at=_parse_iso_dt(sug_item.created_at),
            )
        )
        suggestions_imported += 1

    # 7. Restore MasterProfile if present
    master_profile_imported = 0
    if backup.master_profile is not None:
        existing_mp = await session.get(MasterProfile, 1)
        normalized_mp = normalize_master_profile(backup.master_profile)
        now_mp = datetime.now(UTC)
        if existing_mp is None:
            session.add(MasterProfile(id=1, profile_json=normalized_mp, updated_at=now_mp))
            master_profile_imported = 1
        elif mode == "replace" or not existing_mp.profile_json:
            existing_mp.profile_json = normalized_mp
            existing_mp.updated_at = now_mp
            master_profile_imported = 1

    # 7b. Restore AI Telemetry Events (zero PII/prompts)
    telemetry_imported = 0
    if backup.telemetry_events:
        for ev_item in backup.telemetry_events:
            session.add(
                LlmTelemetryEvent(
                    agent_name=ev_item.agent_name,
                    operation=ev_item.operation,
                    provider=ev_item.provider,
                    model_name=ev_item.model_name,
                    status=ev_item.status,
                    latency_ms=ev_item.latency_ms,
                    input_tokens=ev_item.input_tokens,
                    output_tokens=ev_item.output_tokens,
                    total_tokens=ev_item.total_tokens,
                    error_type=ev_item.error_type,
                    used_ollama_fallback=ev_item.used_ollama_fallback,
                    created_at=_parse_iso_dt(ev_item.created_at),
                )
            )
            telemetry_imported += 1

    # 8. Restore encrypted LLM API keys & routing config (re-encrypted under local vault)
    llm_keys_imported = 0
    llm_routing_restored = 0
    if decrypted_llm_bundle is not None:
        existing_keys = list((await session.execute(select(LlmApiKey))).scalars().all())
        seen_key_pairs: set[tuple[str, str]] = set()
        if mode == "merge":
            for ek in existing_keys:
                try:
                    seen_key_pairs.add((ek.provider, vault.decrypt(ek.ciphertext, ek.nonce)))
                except Exception:
                    seen_key_pairs.add((ek.provider, ek.masked_key))

        raw_keys = decrypted_llm_bundle.get("llm_api_keys")
        if isinstance(raw_keys, list):
            for key_entry in raw_keys:
                if not isinstance(key_entry, dict):
                    continue
                provider = str(key_entry.get("provider") or "").strip().lower()[:32]
                plaintext_key = str(key_entry.get("api_key") or "").strip()
                if not provider or not plaintext_key:
                    continue
                if mode == "merge" and (provider, plaintext_key) in seen_key_pairs:
                    continue
                seen_key_pairs.add((provider, plaintext_key))
                ciphertext, nonce = vault.encrypt(plaintext_key)
                masked = str(key_entry.get("masked_key") or "").strip()[:32] or mask_api_key(
                    plaintext_key
                )
                session.add(
                    LlmApiKey(
                        provider=provider,
                        masked_key=masked,
                        ciphertext=ciphertext,
                        nonce=nonce,
                        priority=int(key_entry.get("priority", 100)),
                        enabled=bool(key_entry.get("enabled", True)),
                        is_invalid=bool(key_entry.get("is_invalid", False)),
                    )
                )
                llm_keys_imported += 1

        raw_routing = decrypted_llm_bundle.get("routing")
        if isinstance(raw_routing, dict):
            routing_row = await session.get(LlmRoutingConfig, 1)
            if routing_row is None:
                routing_row = LlmRoutingConfig(id=1)
                session.add(routing_row)
            if raw_routing.get("default_provider"):
                routing_row.default_provider = str(raw_routing["default_provider"])[:32]
            if raw_routing.get("default_model"):
                routing_row.default_model = str(raw_routing["default_model"])[:128]
            if raw_routing.get("ollama_base_url"):
                routing_row.ollama_base_url = str(raw_routing["ollama_base_url"])[:255]
            routing_row.azure_endpoint = (
                str(raw_routing["azure_endpoint"])[:255]
                if raw_routing.get("azure_endpoint")
                else None
            )
            if raw_routing.get("azure_api_version"):
                routing_row.azure_api_version = str(raw_routing["azure_api_version"])[:32]
            if raw_routing.get("github_models_base_url"):
                routing_row.github_models_base_url = str(
                    raw_routing["github_models_base_url"]
                )[:255]
            if isinstance(raw_routing.get("agent_overrides"), dict):
                routing_row.agent_overrides = raw_routing["agent_overrides"]
            routing_row.fallback_to_ollama_on_exhausted = bool(
                raw_routing.get("fallback_to_ollama_on_exhausted", False)
            )
            routing_row.ollama_fallback_model = (
                str(raw_routing["ollama_fallback_model"])[:128]
                if raw_routing.get("ollama_fallback_model")
                else None
            )
            routing_row.updated_at = datetime.now(UTC)
            llm_routing_restored = 1

    await session.commit()

    counts = {
        "base_cv": base_cv_count,
        "master_profile": master_profile_imported,
        "rag_facts": len(facts_to_insert),
        "job_postings": jobs_imported,
        "tailor_runs": runs_imported,
        "chat_sessions": sessions_imported,
        "chat_messages": messages_imported,
        "suggestions": suggestions_imported,
        "telemetry_events": telemetry_imported,
        "llm_api_keys": llm_keys_imported,
        "llm_routing_restored": llm_routing_restored,
    }
    log_event(
        logger,
        logging.INFO,
        "system.backup_imported",
        mode=mode,
        **counts,
    )
    return {"imported": True, "mode": mode, "counts": counts}


@router.get("/reset/preview")
async def preview_system_reset(session: DbSession) -> dict[str, Any]:
    """Return live item counts per resettable category so users see exact impact before wiping."""
    base_cvs = list((await session.execute(select(BaseCv))).scalars().all())
    active_cvs = [cv for cv in base_cvs if cv.is_active]
    rag_facts = list(
        (await session.execute(select(RagFact).where(RagFact.is_active.is_(True)))).scalars().all()
    )
    jobs = list((await session.execute(select(JobPosting))).scalars().all())
    runs = list((await session.execute(select(TailorRun))).scalars().all())
    batches = list((await session.execute(select(Batch))).scalars().all())
    chat_sessions = list((await session.execute(select(ChatSession))).scalars().all())
    chat_messages = list((await session.execute(select(ChatMessage))).scalars().all())
    suggestions = list((await session.execute(select(ProfileCoachSuggestion))).scalars().all())
    telemetry_events = list((await session.execute(select(LlmTelemetryEvent))).scalars().all())
    api_keys = list((await session.execute(select(LlmApiKey))).scalars().all())
    routes = list((await session.execute(select(LlmRoutingConfig))).scalars().all())
    vault_cfg = await session.get(VaultConfig, 1)

    return {
        "base_cv": {
            "count": len(base_cvs),
            "has_base_cv": len(active_cvs) > 0,
        },
        "rag_memory": {
            "count": len(rag_facts),
        },
        "jobs_and_runs": {
            "jobs_count": len(jobs),
            "runs_count": len(runs),
            "batches_count": len(batches),
        },
        "chat_and_coach": {
            "sessions_count": len(chat_sessions),
            "messages_count": len(chat_messages),
            "suggestions_count": len(suggestions),
        },
        "telemetry": {
            "events_count": len(telemetry_events),
        },
        "llm_and_vault": {
            "keys_count": len(api_keys),
            "routes_count": len(routes),
            "passphrase_enabled": bool(vault_cfg and vault_cfg.mode == "passphrase"),
        },
    }


@router.post("/reset")
async def execute_system_reset(
    payload: SystemResetRequest,
    session: DbSession,
    vault: VaultDep,
) -> dict[str, Any]:
    """Atomically wipe only the requested categories with strict confirmation and zero PII logs."""
    # Deduplicate scopes while preserving deterministic order
    scopes_cleared: list[ResetScope] = list(dict.fromkeys(payload.scopes))
    deleted_counts: dict[str, int] = {}

    if "jobs_and_runs" in scopes_cleared:
        cancelled_batches = await get_batch_orchestrator().cancel_all_active_batches()
        deleted_counts["cancelled_batches"] = cancelled_batches
        deleted_counts["batch_items"] = await _delete_all_rows(session, BatchItem)
        deleted_counts["batches"] = await _delete_all_rows(session, Batch)
        deleted_counts["tailor_runs"] = await _delete_all_rows(session, TailorRun)
        deleted_counts["job_postings"] = await _delete_all_rows(session, JobPosting)
        await _clear_langgraph_checkpoints(session)
        deleted_counts["export_files"] = _clean_exports_dir()

    if "chat_and_coach" in scopes_cleared:
        deleted_counts["chat_messages"] = await _delete_all_rows(session, ChatMessage)
        deleted_counts["chat_sessions"] = await _delete_all_rows(session, ChatSession)
        deleted_counts["profile_coach_suggestions"] = await _delete_all_rows(
            session, ProfileCoachSuggestion
        )
        deleted_counts["master_profiles"] = await _delete_all_rows(session, MasterProfile)

    if "rag_memory" in scopes_cleared:
        deleted_counts["fact_conflicts"] = await _delete_all_rows(session, FactConflict)
        deleted_counts["rag_facts"] = await _delete_all_rows(session, RagFact)

    if "base_cv" in scopes_cleared:
        if "rag_memory" not in scopes_cleared:
            # Detach FK references before removing BaseCv rows
            linked_facts = list((await session.execute(select(RagFact))).scalars().all())
            for fact in linked_facts:
                if fact.source_cv_id is not None:
                    fact.source_cv_id = None
        if "jobs_and_runs" not in scopes_cleared:
            linked_runs = list((await session.execute(select(TailorRun))).scalars().all())
            for run in linked_runs:
                if run.base_cv_id is not None:
                    run.base_cv_id = None
        deleted_counts["onboarding_sessions"] = await _delete_all_rows(session, OnboardingSession)
        deleted_counts["base_cvs"] = await _delete_all_rows(session, BaseCv)
        if "chat_and_coach" not in scopes_cleared:
            deleted_counts["master_profiles"] = await _delete_all_rows(session, MasterProfile)

    if "telemetry" in scopes_cleared:
        deleted_counts["llm_telemetry_events"] = await _delete_all_rows(
            session, LlmTelemetryEvent
        )

    if "llm_and_vault" in scopes_cleared:
        deleted_counts["key_model_health"] = await _delete_all_rows(session, KeyModelHealth)
        deleted_counts["llm_api_keys"] = await _delete_all_rows(session, LlmApiKey)
        deleted_counts["llm_routing_config"] = await _delete_all_rows(session, LlmRoutingConfig)
        deleted_counts["vault_config"] = await _delete_all_rows(session, VaultConfig)
        await vault.reset_to_fresh_auto_key(session)

    await session.commit()

    requires_setup = ("base_cv" in scopes_cleared) or ("llm_and_vault" in scopes_cleared)
    log_event(
        logger,
        logging.INFO,
        "system_reset_completed",
        scopes=scopes_cleared,
        deleted_counts=deleted_counts,
        requires_setup=requires_setup,
    )
    return {
        "reset": True,
        "scopes_cleared": scopes_cleared,
        "deleted_counts": deleted_counts,
        "requires_setup": requires_setup,
    }
