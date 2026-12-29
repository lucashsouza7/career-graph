"""Shared structured LLM invocation helper routed through KeyPoolManager."""

from __future__ import annotations

import asyncio
import json
import re
from typing import Any, TypeVar

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import LlmRoutingConfig
from app.llm.key_pool import KeyPoolManager, LlmExecutionMeta
from app.llm.providers import create_chat_model
from app.observability.tracing import ai_span, set_span_output
from app.security.vault import LocalVault

DEFAULT_LLM_TIMEOUT_SECONDS = 60.0

_THINK_TAG_RE = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)
_CODE_FENCE_RE = re.compile(r"```(?:json)?\s*(.*?)\s*```", re.DOTALL | re.IGNORECASE)

SchemaT = TypeVar("SchemaT", bound=BaseModel)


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


async def invoke_structured_model(
    chat_model: Any,
    system_prompt: str,
    user_prompt: str,
    schema: type[SchemaT],
    timeout_seconds: float = DEFAULT_LLM_TIMEOUT_SECONDS,
) -> SchemaT:
    """Invoke a chat model for a Pydantic schema with JSON completion fallback."""
    messages = [SystemMessage(content=system_prompt), HumanMessage(content=user_prompt)]
    try:
        structured_model = chat_model.with_structured_output(schema)
        result = await asyncio.wait_for(
            structured_model.ainvoke(messages),
            timeout=timeout_seconds,
        )
        if isinstance(result, schema):
            return result
        if isinstance(result, dict):
            return schema.model_validate(result)
    except Exception:
        # Fall back to raw JSON completion (common for local Ollama or reasoning models).
        pass

    json_hint = (
        f"{system_prompt}\n\n"
        "Respond ONLY with valid JSON matching this schema (no markdown, no commentary): "
        f"{json.dumps(schema.model_json_schema())}"
    )
    raw_messages = [SystemMessage(content=json_hint), HumanMessage(content=user_prompt)]
    raw_response = await asyncio.wait_for(
        chat_model.ainvoke(raw_messages),
        timeout=timeout_seconds,
    )
    blob = extract_json_blob(coerce_message_text(raw_response))
    return schema.model_validate_json(blob)


async def run_structured_agent_call(
    *,
    session: AsyncSession,
    routing: LlmRoutingConfig,
    vault: LocalVault,
    agent_slot: str,
    system_prompt: str,
    user_prompt: str,
    schema: type[SchemaT],
    timeout_seconds: float = DEFAULT_LLM_TIMEOUT_SECONDS,
) -> tuple[SchemaT, LlmExecutionMeta]:
    """Execute a structured agent LLM call through KeyPoolManager with circuit-breaker health."""
    pool = KeyPoolManager(vault=vault)

    async def call_fn(
        provider: str,
        model_name: str,
        api_key: str | None,
    ) -> SchemaT:
        chat_model = create_chat_model(
            provider=provider,
            model_name=model_name,
            api_key=api_key,
            routing=routing,
            timeout_seconds=timeout_seconds,
        )
        return await invoke_structured_model(
            chat_model=chat_model,
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            schema=schema,
            timeout_seconds=timeout_seconds,
        )

    with ai_span(
        f"careergraph.{agent_slot}.{schema.__name__}",
        kind="AGENT",
        input_value=user_prompt,
        metadata={"agent_slot": agent_slot, "schema": schema.__name__},
    ) as span:
        result, llm_meta = await pool.execute_for_agent(session, routing, agent_slot, call_fn)
        set_span_output(
            span,
            result.model_dump(mode="json"),
            model_name=llm_meta.model,
            provider=llm_meta.provider,
            metadata={
                "agent_slot": agent_slot,
                "schema": schema.__name__,
                "used_ollama_fallback": llm_meta.used_ollama_fallback,
            },
        )
        return result, llm_meta
