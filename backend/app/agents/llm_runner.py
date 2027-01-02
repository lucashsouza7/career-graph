"""Shared structured LLM invocation helper routed through KeyPoolManager."""

from __future__ import annotations

import asyncio
import json
import re
import time
from contextvars import ContextVar
from typing import Any

from langchain_core.messages import BaseMessage, HumanMessage, SystemMessage
from langchain_core.prompts import ChatPromptTemplate
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import LlmRoutingConfig
from app.llm.key_pool import KeyPoolManager, LlmExecutionMeta
from app.llm.providers import create_chat_model, effective_llm_timeout
from app.observability.telemetry import extract_token_usage, record_llm_telemetry
from app.security.vault import LocalVault

DEFAULT_LLM_TIMEOUT_SECONDS = 60.0

_THINK_TAG_RE = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)
_CODE_FENCE_RE = re.compile(r"```(?:json)?\s*(.*?)\s*```", re.DOTALL | re.IGNORECASE)

_AGENT_SLOT_TO_NAME: dict[str, str] = {
    "agent_0": "agent0_curator",
    "agent_1": "agent1_analyst",
    "agent_2": "agent2_writer",
    "agent_3": "agent3_recruiter",
    "agent_4": "agent4_auditor",
}
_OUTREACH_SCHEMAS: frozenset[str] = frozenset({"CoverLetterDraft", "RecruiterMessageDraft"})

TokenUsage = tuple[int | None, int | None, int | None]

_last_token_usage_var: ContextVar[TokenUsage] = ContextVar(
    "llm_runner_last_token_usage",
    default=(None, None, None),
)


def escape_xml_delimiters(text: str) -> str:
    """Neutralize closing XML tag sequences inside untrusted user/web text."""
    return (text or "").replace("</", "&lt;/")


def _resolve_agent_name(agent_slot: str, schema_name: str) -> str:
    if schema_name in _OUTREACH_SCHEMAS:
        return "outreach_writer"
    return _AGENT_SLOT_TO_NAME.get(agent_slot, agent_slot)


def extract_json_blob(raw_text: str) -> str:
    """Strip reasoning tags and markdown fences and isolate the outermost JSON object."""
    cleaned = _THINK_TAG_RE.sub("", raw_text).strip()
    fence_match = _CODE_FENCE_RE.search(cleaned)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        return cleaned[start : end + 1]
    return cleaned


def coerce_message_text(response: Any) -> str:
    """Extract plain text from a LangChain AIMessage or raw string response."""
    content = getattr(response, "content", response)
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and isinstance(item.get("text"), str):
                parts.append(item["text"])
        return "\n".join(parts)
    return str(content)


def render_prompt_template(
    prompt_template: ChatPromptTemplate,
    variables: dict[str, Any],
) -> tuple[str, str]:
    """Render a LangChain ChatPromptTemplate into (system_prompt, user_prompt) strings."""
    formatted: list[BaseMessage] = prompt_template.format_messages(**variables)
    system_parts: list[str] = []
    human_parts: list[str] = []
    for msg in formatted:
        text = coerce_message_text(msg)
        if isinstance(msg, SystemMessage):
            system_parts.append(text)
        else:
            human_parts.append(text)
    return "\n\n".join(system_parts), "\n\n".join(human_parts)


def _build_human_message(
    user_prompt: str,
    image_attachments: list[dict[str, str]] | None = None,
) -> HumanMessage:
    """Build a text-only or multimodal LangChain HumanMessage when images are attached."""
    if not image_attachments:
        return HumanMessage(content=user_prompt)
    blocks: list[dict[str, Any]] = [{"type": "text", "text": user_prompt}]
    for img in image_attachments:
        mime = img["mime_type"]
        b64 = img["data_base64"]
        blocks.append(
            {
                "type": "image_url",
                "image_url": {"url": f"data:{mime};base64,{b64}"},
            }
        )
    return HumanMessage(content=blocks)


async def invoke_structured_model_with_usage[SchemaT: BaseModel](
    chat_model: Any,
    system_prompt: str,
    user_prompt: str,
    schema: type[SchemaT],
    timeout_seconds: float = DEFAULT_LLM_TIMEOUT_SECONDS,
    image_attachments: list[dict[str, str]] | None = None,
) -> tuple[SchemaT, TokenUsage]:
    """Invoke a chat model for a Pydantic schema and return (parsed_output, token_usage)."""
    human_msg = _build_human_message(user_prompt, image_attachments)
    messages = [SystemMessage(content=system_prompt), human_msg]
    try:
        try:
            structured_model = chat_model.with_structured_output(schema, include_raw=True)
        except TypeError:
            structured_model = chat_model.with_structured_output(schema)

        result = await asyncio.wait_for(
            structured_model.ainvoke(messages),
            timeout=timeout_seconds,
        )
        if isinstance(result, dict) and ("raw" in result or "parsed" in result):
            usage = extract_token_usage(result.get("raw"))
            parsed = result.get("parsed")
            if isinstance(parsed, schema):
                return parsed, usage
            if isinstance(parsed, dict):
                return schema.model_validate(parsed), usage
        elif isinstance(result, schema):
            return result, (None, None, None)
        elif isinstance(result, dict):
            return schema.model_validate(result), (None, None, None)
    except TimeoutError:
        raise
    except Exception:
        # Fall back to raw JSON completion (common for local Ollama or reasoning models).
        pass

    compact_schema = json.dumps(schema.model_json_schema(), separators=(",", ":"))
    json_hint = (
        f"{system_prompt}\n\n"
        "Respond ONLY with valid JSON matching this schema (no markdown, no commentary): "
        f"{compact_schema}"
    )
    raw_messages = [SystemMessage(content=json_hint), human_msg]
    raw_response = await asyncio.wait_for(
        chat_model.ainvoke(raw_messages),
        timeout=timeout_seconds,
    )
    usage = extract_token_usage(raw_response)
    blob = extract_json_blob(coerce_message_text(raw_response))
    return schema.model_validate_json(blob), usage


async def invoke_structured_model[SchemaT: BaseModel](
    chat_model: Any,
    system_prompt: str,
    user_prompt: str,
    schema: type[SchemaT],
    timeout_seconds: float = DEFAULT_LLM_TIMEOUT_SECONDS,
    image_attachments: list[dict[str, str]] | None = None,
) -> SchemaT:
    """Invoke a chat model for a Pydantic schema with JSON completion fallback."""
    parsed, usage = await invoke_structured_model_with_usage(
        chat_model=chat_model,
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        schema=schema,
        timeout_seconds=timeout_seconds,
        image_attachments=image_attachments,
    )
    _last_token_usage_var.set(usage)
    return parsed


async def run_structured_agent_call[SchemaT: BaseModel](
    *,
    session: AsyncSession,
    routing: LlmRoutingConfig,
    vault: LocalVault,
    agent_slot: str,
    system_prompt: str | None = None,
    user_prompt: str | None = None,
    prompt_template: ChatPromptTemplate | None = None,
    prompt_variables: dict[str, Any] | None = None,
    schema: type[SchemaT],
    timeout_seconds: float = DEFAULT_LLM_TIMEOUT_SECONDS,
    agent_name: str | None = None,
    operation: str | None = None,
    image_attachments: list[dict[str, str]] | None = None,
) -> tuple[SchemaT, LlmExecutionMeta]:
    """Execute a structured agent LLM call through KeyPoolManager with telemetry recording."""
    if prompt_template is not None:
        resolved_system, resolved_user = render_prompt_template(
            prompt_template,
            prompt_variables or {},
        )
    else:
        resolved_system = system_prompt or ""
        resolved_user = user_prompt or ""

    pool = KeyPoolManager(vault=vault)
    resolved_agent_name = agent_name or _resolve_agent_name(agent_slot, schema.__name__)
    resolved_operation = operation or schema.__name__
    started = time.monotonic()

    captured_usage: list[TokenUsage] = [(None, None, None)]
    last_provider_model: list[str] = [
        routing.default_provider or "unknown",
        routing.default_model or "unknown",
    ]

    async def call_fn(
        provider: str,
        model_name: str,
        api_key: str | None,
    ) -> SchemaT:
        last_provider_model[0] = provider
        last_provider_model[1] = model_name
        resolved_timeout = effective_llm_timeout(provider, timeout_seconds)
        chat_model = create_chat_model(
            provider=provider,
            model_name=model_name,
            api_key=api_key,
            routing=routing,
            timeout_seconds=resolved_timeout,
        )
        token = _last_token_usage_var.set((None, None, None))
        try:
            invoke_kwargs: dict[str, Any] = {
                "chat_model": chat_model,
                "system_prompt": resolved_system,
                "user_prompt": resolved_user,
                "schema": schema,
                "timeout_seconds": resolved_timeout,
            }
            if image_attachments:
                invoke_kwargs["image_attachments"] = image_attachments
            parsed = await invoke_structured_model(**invoke_kwargs)
            captured_usage[0] = _last_token_usage_var.get()
        finally:
            _last_token_usage_var.reset(token)
        return parsed

    try:
        result, llm_meta = await pool.execute_for_agent(session, routing, agent_slot, call_fn)
    except Exception as exc:
        latency_ms = int((time.monotonic() - started) * 1000)
        await record_llm_telemetry(
            session,
            agent_name=resolved_agent_name,
            operation=resolved_operation,
            provider=last_provider_model[0],
            model_name=last_provider_model[1],
            status="error",
            latency_ms=latency_ms,
            error_type=type(exc).__name__,
        )
        raise

    latency_ms = int((time.monotonic() - started) * 1000)
    input_tokens, output_tokens, total_tokens = captured_usage[0]
    await record_llm_telemetry(
        session,
        agent_name=resolved_agent_name,
        operation=resolved_operation,
        provider=llm_meta.provider,
        model_name=llm_meta.model,
        status="fallback" if llm_meta.used_ollama_fallback else "ok",
        latency_ms=latency_ms,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
        total_tokens=total_tokens,
        used_ollama_fallback=llm_meta.used_ollama_fallback,
    )
    return result, llm_meta
