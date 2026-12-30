"""SQLAlchemy ORM models for Local Vault, Multi-LLM Key Pool, and Model Routing."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

EMBEDDING_DIMENSIONS = 384


def _utc_now() -> datetime:
    return datetime.now(UTC)


class Base(DeclarativeBase):
    """Declarative base for CareerGraph relational models."""


class VaultConfig(Base):
    """Single-row vault encryption metadata."""

    __tablename__ = "vault_config"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    mode: Mapped[str] = mapped_column(String(32), nullable=False, default="auto_key")
    kdf_salt: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    check_nonce: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    check_ciphertext: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
    )


class LlmApiKey(Base):
    """Encrypted LLM provider API key."""

    __tablename__ = "llm_api_keys"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    provider: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    masked_key: Mapped[str] = mapped_column(String(32), nullable=False)
    ciphertext: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    nonce: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    priority: Mapped[int] = mapped_column(Integer, nullable=False, default=100)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_invalid: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
    )

    model_health: Mapped[list[KeyModelHealth]] = relationship(
        back_populates="api_key",
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class KeyModelHealth(Base):
    """Circuit-breaker health status tracked per (key_id, model_name)."""

    __tablename__ = "key_model_health"
    __table_args__ = (UniqueConstraint("key_id", "model_name", name="uq_key_model_health"),)

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    key_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("llm_api_keys.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    model_name: Mapped[str] = mapped_column(String(128), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="ACTIVE")
    cooldown_until: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    last_error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
    )

    api_key: Mapped[LlmApiKey] = relationship(back_populates="model_health")


class LlmRoutingConfig(Base):
    """Single-row default and per-agent model routing configuration."""

    __tablename__ = "llm_routing_config"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    default_provider: Mapped[str] = mapped_column(String(32), nullable=False, default="gemini")
    default_model: Mapped[str] = mapped_column(
        String(128),
        nullable=False,
        default="gemini-3.5-flash-lite",
    )
    ollama_base_url: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        default="http://host.docker.internal:11434",
    )
    azure_endpoint: Mapped[str | None] = mapped_column(String(255), nullable=True)
    azure_api_version: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="2024-10-21",
    )
    github_models_base_url: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        default="https://models.inference.ai.azure.com",
    )
    agent_overrides: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
    )
    fallback_to_ollama_on_exhausted: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
    )
    ollama_fallback_model: Mapped[str | None] = mapped_column(String(128), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
    )


class BaseCv(Base):
    """Uploaded user base resume (raw_text is PII and must never be logged)."""

    __tablename__ = "base_cvs"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(String(128), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    raw_text: Mapped[str] = mapped_column(Text, nullable=False)
    detected_language: Mapped[str] = mapped_column(String(16), nullable=False, default="unknown")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
    )


class RagFact(Base):
    """Atomic career fact indexed with a local multilingual pgvector embedding."""

    __tablename__ = "rag_facts"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    category: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    content_pt: Mapped[str | None] = mapped_column(Text, nullable=True)
    context_note: Mapped[str | None] = mapped_column(String(255), nullable=True)
    source: Mapped[str] = mapped_column(String(32), nullable=False, default="base_cv")
    source_cv_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("base_cvs.id", ondelete="SET NULL"),
        nullable=True,
    )
    embedding: Mapped[list[float] | None] = mapped_column(
        Vector(EMBEDDING_DIMENSIONS),
        nullable=True,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
    )


class OnboardingSession(Base):
    """Tracks browser onboarding progress and Agent 0 gap-interview questions."""

    __tablename__ = "onboarding_sessions"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="llm_check")
    base_cv_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("base_cvs.id", ondelete="SET NULL"),
        nullable=True,
    )
    questions: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB,
        nullable=False,
        default=list,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
    )


class FactConflict(Base):
    """Pending or resolved contradiction between an existing RAG fact and a new candidate fact."""

    __tablename__ = "fact_conflicts"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    session_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("onboarding_sessions.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    existing_fact_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("rag_facts.id", ondelete="CASCADE"),
        nullable=False,
    )
    candidate_category: Mapped[str] = mapped_column(String(64), nullable=False)
    candidate_content: Mapped[str] = mapped_column(Text, nullable=False)
    candidate_source: Mapped[str] = mapped_column(String(32), nullable=False)
    similarity_score: Mapped[float] = mapped_column(Float, nullable=False)
    reason: Mapped[str] = mapped_column(String(512), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending", index=True)
    resolution: Mapped[str | None] = mapped_column(String(32), nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
    )

    existing_fact: Mapped[RagFact] = relationship(lazy="selectin")


class JobPosting(Base):
    """Ingested job posting with ATS platform rules and language detection metadata."""

    __tablename__ = "job_postings"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    source_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    resolved_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    ats_platform: Mapped[str] = mapped_column(String(64), nullable=False, default="generic")
    ats_rules: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    title: Mapped[str | None] = mapped_column(String(255), nullable=True)
    company: Mapped[str | None] = mapped_column(String(255), nullable=True)
    location: Mapped[str | None] = mapped_column(String(255), nullable=True)
    description_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    job_language: Mapped[str] = mapped_column(String(16), nullable=False, default="unknown")
    target_cv_language: Mapped[str] = mapped_column(String(16), nullable=False, default="unknown")
    language_override_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    ingestion_layer: Mapped[str] = mapped_column(String(32), nullable=False, default="layer1_html")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="ingested", index=True)
    block_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
    )


class TailorRun(Base):
    """Persisted single-job LangGraph tailoring run (Agents 1-4) and ATS-safe exports."""

    __tablename__ = "tailor_runs"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    job_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("job_postings.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    base_cv_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("base_cvs.id", ondelete="SET NULL"),
        nullable=True,
    )
    thread_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="running", index=True)
    tailoring_level: Mapped[str] = mapped_column(String(32), nullable=False, default="balanced")
    target_language: Mapped[str] = mapped_column(String(16), nullable=False, default="en")
    ats_platform: Mapped[str] = mapped_column(String(64), nullable=False, default="generic")
    analyst_output: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    structured_cv: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    recruiter_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    anti_hallucination_passed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    hallucination_issues: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    revision_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    recruiter_feedback: Mapped[str | None] = mapped_column(Text, nullable=True)
    changes_summary: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    parser_audit_passed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    parser_audit_issues: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    parser_extracted_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    parser_word_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    parser_page_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    export_filename_stem: Mapped[str | None] = mapped_column(String(200), nullable=True)
    pdf_bytes: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    docx_bytes: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    markdown_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    cover_letter_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    cover_letter_language: Mapped[str | None] = mapped_column(String(16), nullable=True)
    cover_letter_generated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    recruiter_message_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    recruiter_message_language: Mapped[str | None] = mapped_column(String(16), nullable=True)
    recruiter_message_generated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    application_status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="generated",
        index=True,
    )
    applied_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    status_updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    tracker_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    agent_execution_meta: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
    )
    error_message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    correlation_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )


class Batch(Base):
    """Linear sequential batch queue run for tailoring multiple jobs."""

    __tablename__ = "batches"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="queued", index=True)
    tailoring_level: Mapped[str] = mapped_column(String(32), nullable=False, default="balanced")
    target_language_override: Mapped[str | None] = mapped_column(String(16), nullable=True)
    candidate_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    total_items: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    completed_items: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    failed_items: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    skipped_items: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    key_pool_reset_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    correlation_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
    )
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
    )

    items: Mapped[list[BatchItem]] = relationship(
        back_populates="batch",
        cascade="all, delete-orphan",
        order_by="BatchItem.position",
        lazy="selectin",
    )


class BatchItem(Base):
    """Single ordered job item inside a linear batch queue with HITL pause state."""

    __tablename__ = "batch_items"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    batch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("batches.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    input_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    job_posting_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("job_postings.id", ondelete="SET NULL"),
        nullable=True,
    )
    tailor_run_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tailor_runs.id", ondelete="SET NULL"),
        nullable=True,
    )
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="queued", index=True)
    stage_label: Mapped[str] = mapped_column(String(120), nullable=False, default="Queued")
    progress_pct: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    hitl_type: Mapped[str | None] = mapped_column(String(32), nullable=True)
    hitl_payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    error_message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
    )
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
    )

    batch: Mapped[Batch] = relationship(back_populates="items")
    job_posting: Mapped[JobPosting | None] = relationship(lazy="selectin")
    tailor_run: Mapped[TailorRun | None] = relationship(lazy="selectin")


class LlmTelemetryEvent(Base):
    """Privacy-safe LLM telemetry row storing token usage, latency, and status."""

    __tablename__ = "llm_telemetry_events"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        index=True,
    )
    correlation_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    run_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True, index=True)
    agent_name: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    operation: Mapped[str] = mapped_column(String(120), nullable=False)
    provider: Mapped[str] = mapped_column(String(32), nullable=False)
    model_name: Mapped[str] = mapped_column(String(120), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False)
    latency_ms: Mapped[int] = mapped_column(Integer, nullable=False)
    input_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    output_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    total_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    used_ollama_fallback: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    error_type: Mapped[str | None] = mapped_column(String(120), nullable=True)


class ChatSession(Base):
    """Persistent conversation thread for Career Chat or Multi-Platform Profile Coach."""

    __tablename__ = "chat_sessions"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    workspace: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="career_chat",
        index=True,
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False, default="New conversation")
    platform: Mapped[str | None] = mapped_column(String(64), nullable=True)
    profile_source_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    profile_source_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
    )

    messages: Mapped[list[ChatMessage]] = relationship(
        back_populates="session",
        cascade="all, delete-orphan",
        order_by="ChatMessage.created_at",
        lazy="selectin",
    )


class ChatMessage(Base):
    """Single user or assistant turn inside a Career Chat or Profile Coach session."""

    __tablename__ = "chat_messages"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("chat_sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role: Mapped[str] = mapped_column(String(16), nullable=False)
    mode: Mapped[str | None] = mapped_column(String(32), nullable=True)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    cited_fact_ids: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    cited_facts_preview: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB,
        nullable=False,
        default=list,
    )
    attachments_preview: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB,
        nullable=False,
        default=list,
    )
    linked_job_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    linked_batch_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
    )

    session: Mapped[ChatSession] = relationship(back_populates="messages")


class ProfileCoachSuggestion(Base):
    """Living bilingual profile improvement suggestion derived from jobs and HITL facts."""

    __tablename__ = "profile_coach_suggestions"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    fingerprint: Mapped[str] = mapped_column(String(128), nullable=False, unique=True)
    platform: Mapped[str] = mapped_column(String(64), nullable=False, default="all")
    title_en: Mapped[str] = mapped_column(String(200), nullable=False)
    title_pt: Mapped[str] = mapped_column(String(200), nullable=False)
    body_en: Mapped[str] = mapped_column(Text, nullable=False)
    body_pt: Mapped[str] = mapped_column(Text, nullable=False)
    source_kind: Mapped[str] = mapped_column(String(32), nullable=False)
    evidence_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    suggested_prompt_en: Mapped[str] = mapped_column(Text, nullable=False)
    suggested_prompt_pt: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        String(24),
        nullable=False,
        default="unread",
        index=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
    )


class MasterProfile(Base):
    """Living structured Master Career Profile synced from Base CV, RAG memory, and Coach."""

    __tablename__ = "master_profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    profile_json: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
    )
