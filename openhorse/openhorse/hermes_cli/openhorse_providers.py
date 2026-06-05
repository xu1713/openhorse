"""Database-backed provider management for OpenHorse."""

from __future__ import annotations

import json
from datetime import datetime
from typing import Any

from fastapi import HTTPException

from hermes_cli import openhorse_db
from hermes_cli.config import save_env_value


def _env_name(provider_key: str) -> str:
    cleaned = "".join(ch if ch.isalnum() else "_" for ch in provider_key.upper()).strip("_")
    return f"OPENHORSE_PROVIDER_{cleaned}_API_KEY"


def _preview_env_value(env_name: str | None) -> bool:
    return bool(env_name)


def _parse_datetime(value: Any) -> datetime | None:
    if isinstance(value, datetime):
        return value
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


async def seed_default_providers(providers: list[Any]) -> None:
    async with openhorse_db.transaction() as conn:
        for provider in providers:
            row = await conn.fetchrow(
                """
                INSERT INTO model_providers (
                  provider_key, vendor, display_name, api_mode, base_url,
                  api_key_env_name, status, enabled, last_tested_at, created_at, updated_at
                )
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
                ON CONFLICT (provider_key) DO NOTHING
                RETURNING id
                """,
                provider.id,
                provider.vendor,
                provider.displayName,
                provider.apiMode,
                provider.baseUrl,
                _env_name(provider.id) if provider.apiKeyConfigured else None,
                provider.status,
                provider.enabled,
                _parse_datetime(provider.lastTestedAt),
                _parse_datetime(provider.createdAt),
                _parse_datetime(provider.updatedAt),
            )
            provider_id = row["id"] if row else await conn.fetchval(
                "SELECT id FROM model_providers WHERE provider_key = $1",
                provider.id,
            )
            for model in provider.models:
                await conn.execute(
                    """
                    INSERT INTO model_provider_models (
                      provider_id, model_key, name, model_name, description,
                      context_window, supports_tools, supports_vision, supports_reasoning
                    )
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                    ON CONFLICT (provider_id, model_key) DO NOTHING
                    """,
                    provider_id,
                    model.id,
                    model.name,
                    model.model,
                    model.description,
                    model.contextWindow,
                    model.supportsTools,
                    model.supportsVision,
                    model.supportsReasoning,
                )


async def list_providers(default_providers: list[Any]) -> list[dict[str, Any]]:
    await seed_default_providers(default_providers)
    async with openhorse_db.connection() as conn:
        rows = await conn.fetch(
            """
            SELECT
              p.*,
              COALESCE(
                jsonb_agg(
                  jsonb_build_object(
                    'id', m.model_key,
                    'name', m.name,
                    'model', m.model_name,
                    'description', m.description,
                    'contextWindow', m.context_window,
                    'supportsTools', m.supports_tools,
                    'supportsVision', m.supports_vision,
                    'supportsReasoning', m.supports_reasoning
                  )
                  ORDER BY m.id
                ) FILTER (WHERE m.id IS NOT NULL),
                '[]'::jsonb
              ) AS models
            FROM model_providers p
            LEFT JOIN model_provider_models m ON m.provider_id = p.id
            GROUP BY p.id
            ORDER BY p.created_at DESC, p.id DESC
            """
        )
    return [_provider_from_row(row) for row in rows]


async def create_provider(provider: str, api_key: str, base_url: str, model: str, provider_id: str) -> dict[str, Any]:
    env_name = _env_name(provider_id)
    save_env_value(env_name, api_key)
    async with openhorse_db.transaction() as conn:
        row = await conn.fetchrow(
            """
            INSERT INTO model_providers (
              provider_key, vendor, display_name, base_url, api_key_env_name, status, enabled
            )
            VALUES ($1, $2, $3, $4, $5, 'completed', TRUE)
            RETURNING *
            """,
            provider_id,
            provider_id,
            provider,
            base_url,
            env_name,
        )
        await conn.execute(
            """
            INSERT INTO model_provider_models (
              provider_id, model_key, name, model_name, description
            )
            VALUES ($1, $2, $3, $4, $5)
            """,
            row["id"],
            f"{provider_id}-model",
            model,
            model,
            f"{provider} default model",
        )
    providers = await list_providers([])
    return next(item for item in providers if item["id"] == provider_id)


async def set_provider_enabled(provider_id: str, enabled: bool) -> dict[str, Any]:
    async with openhorse_db.transaction() as conn:
        row = await conn.fetchrow(
            """
            UPDATE model_providers
            SET enabled = $2, status = CASE WHEN $2 THEN status ELSE 'disabled' END
            WHERE provider_key = $1
            RETURNING provider_key, enabled
            """,
            provider_id,
            enabled,
        )
        if not row:
            raise HTTPException(status_code=404, detail="Provider not found")
    return {"ok": True, "id": row["provider_key"], "enabled": row["enabled"]}


async def mark_provider_tested(provider_id: str) -> dict[str, Any]:
    async with openhorse_db.transaction() as conn:
        row = await conn.fetchrow(
            """
            UPDATE model_providers
            SET last_tested_at = NOW()
            WHERE provider_key = $1
            RETURNING provider_key
            """,
            provider_id,
        )
        if not row:
            raise HTTPException(status_code=404, detail="Provider not found")
    return {"ok": True, "id": row["provider_key"], "status": "success"}


def _provider_from_row(row: Any) -> dict[str, Any]:
    models = row["models"] or []
    if isinstance(models, str):
        models = json.loads(models)
    return {
        "id": row["provider_key"],
        "vendor": row["vendor"],
        "displayName": row["display_name"],
        "models": list(models),
        "apiMode": row["api_mode"],
        "baseUrl": row["base_url"],
        "apiKeyConfigured": _preview_env_value(row["api_key_env_name"]),
        "status": row["status"],
        "enabled": row["enabled"],
        "lastTestedAt": row["last_tested_at"].isoformat() if row["last_tested_at"] else None,
        "createdAt": row["created_at"].isoformat(),
        "updatedAt": row["updated_at"].isoformat(),
    }
