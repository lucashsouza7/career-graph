"""Local Vault management endpoints."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db_session
from app.security.vault import (
    InvalidPassphraseError,
    LocalVault,
    VaultLockedError,
    get_vault,
)

router = APIRouter(prefix="/api/v1/vault", tags=["vault"])

DbSession = Annotated[AsyncSession, Depends(get_db_session)]
VaultDep = Annotated[LocalVault, Depends(get_vault)]


class PassphraseSetupRequest(BaseModel):
    """Payload to enable Argon2id passphrase mode."""

    passphrase: str = Field(..., min_length=8, max_length=256)


class PassphraseVerifyRequest(BaseModel):
    """Payload to unlock the vault or switch back to auto-key mode."""

    passphrase: str = Field(..., min_length=1, max_length=256)


@router.get("/status")
async def vault_status(session: DbSession, vault: VaultDep) -> dict[str, Any]:
    """Return current vault encryption mode and lock state."""
    await vault.ensure_initialized(session)
    return vault.status()


@router.post("/passphrase")
async def enable_passphrase_mode(
    payload: PassphraseSetupRequest,
    session: DbSession,
    vault: VaultDep,
) -> Any:
    """Switch vault to Argon2id passphrase mode and re-encrypt stored keys."""
    try:
        return await vault.enable_passphrase_mode(session, payload.passphrase)
    except VaultLockedError:
        return JSONResponse(
            status_code=423,
            content={
                "error": "vault_locked",
                "message": "Vault is locked. Unlock it in Settings first.",
            },
        )
    except ValueError as exc:
        return JSONResponse(
            status_code=400,
            content={"error": "invalid_request", "message": str(exc)},
        )


@router.post("/lock")
async def lock_vault(session: DbSession, vault: VaultDep) -> Any:
    """Clear the in-memory vault key (only valid in passphrase mode)."""
    try:
        return await vault.lock(session)
    except ValueError as exc:
        return JSONResponse(
            status_code=400,
            content={"error": "invalid_vault_mode", "message": str(exc)},
        )


@router.post("/unlock")
async def unlock_vault(
    payload: PassphraseVerifyRequest,
    session: DbSession,
    vault: VaultDep,
) -> Any:
    """Unlock the vault using the configured passphrase."""
    try:
        return await vault.unlock(session, payload.passphrase)
    except InvalidPassphraseError:
        return JSONResponse(
            status_code=401,
            content={
                "error": "invalid_passphrase",
                "message": "Incorrect vault passphrase.",
            },
        )


@router.post("/auto-mode")
async def switch_to_auto_mode(
    payload: PassphraseVerifyRequest,
    session: DbSession,
    vault: VaultDep,
) -> Any:
    """Verify passphrase and switch back to local auto-key mode."""
    try:
        return await vault.switch_to_auto_mode(session, payload.passphrase)
    except InvalidPassphraseError:
        return JSONResponse(
            status_code=401,
            content={
                "error": "invalid_passphrase",
                "message": "Incorrect vault passphrase.",
            },
        )
