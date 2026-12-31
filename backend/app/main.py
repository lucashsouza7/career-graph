"""FastAPI application entrypoint."""

from __future__ import annotations

import asyncio
import contextlib
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.batches import router as batches_router
from app.api.chat import router as chat_router
from app.api.coach import router as coach_router
from app.api.health import router as health_router
from app.api.jobs import router as jobs_router
from app.api.llm import router as llm_router
from app.api.onboarding import router as onboarding_router
from app.api.rag import router as rag_router
from app.api.system import router as system_router
from app.api.tailor import router as tailor_router
from app.api.telemetry import router as telemetry_router
from app.api.tracker import router as tracker_router
from app.api.vault import router as vault_router
from app.batches.orchestrator import get_batch_orchestrator
from app.config import get_settings
from app.db.session import dispose_engine, get_session_factory
from app.graph.tailor_graph import ensure_langgraph_checkpointer_setup
from app.observability.logging import configure_logging, log_event
from app.observability.middleware import CorrelationIdMiddleware
from app.observability.telemetry import prune_old_telemetry_events
from app.security.vault import get_vault
from app.system.version_check import check_for_updates

logger = logging.getLogger("career_graph.app")

TELEMETRY_PRUNE_INTERVAL_SECONDS = 6 * 60 * 60


async def _telemetry_prune_loop() -> None:
    """Prune expired telemetry rows immediately on startup and every 6 hours thereafter."""
    await prune_old_telemetry_events()
    while True:
        await asyncio.sleep(TELEMETRY_PRUNE_INTERVAL_SECONDS)
        await prune_old_telemetry_events()


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Emit structured startup/shutdown events, initialize vault, and dispose DB resources."""
    settings = get_settings()
    log_event(
        logger,
        logging.INFO,
        "app.startup",
        version=settings.app_version,
        environment=settings.app_env,
    )
    try:
        factory = get_session_factory()
        async with factory() as session:
            await get_vault().initialize(session)
    except Exception as exc:
        log_event(
            logger,
            logging.WARNING,
            "vault.init.deferred",
            reason=type(exc).__name__,
        )
    await ensure_langgraph_checkpointer_setup()
    telemetry_prune_task = asyncio.create_task(_telemetry_prune_loop())
    update_check_task: asyncio.Task[dict[str, object]] | None = None
    if settings.update_check_enabled:
        update_check_task = asyncio.create_task(check_for_updates(force=False, emit_log=True))
    else:
        log_event(
            logger,
            logging.INFO,
            "system.update_check_skipped",
            reason="disabled",
        )
    try:
        yield
    finally:
        if not telemetry_prune_task.done():
            telemetry_prune_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await telemetry_prune_task
        if update_check_task is not None and not update_check_task.done():
            update_check_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await update_check_task
        await get_batch_orchestrator().shutdown()
        await dispose_engine()
        log_event(logger, logging.INFO, "app.shutdown")


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    settings = get_settings()
    configure_logging(level=settings.log_level, service_name=settings.service_name)

    app = FastAPI(
        title="CareerGraph API",
        version=settings.app_version,
        lifespan=lifespan,
    )
    app.add_middleware(CorrelationIdMiddleware)
    app.include_router(health_router)
    app.include_router(vault_router)
    app.include_router(llm_router)
    app.include_router(onboarding_router)
    app.include_router(rag_router)
    app.include_router(jobs_router)
    app.include_router(tailor_router)
    app.include_router(batches_router)
    app.include_router(tracker_router)
    app.include_router(telemetry_router)
    app.include_router(chat_router)
    app.include_router(coach_router)
    app.include_router(system_router)
    return app


app = create_app()
