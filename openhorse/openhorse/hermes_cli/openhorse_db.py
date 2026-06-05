"""PostgreSQL persistence foundation for OpenHorse platform APIs."""

from __future__ import annotations

import asyncio
import os
from contextlib import asynccontextmanager
from datetime import date
from typing import Any, AsyncIterator


class OpenHorseDatabaseError(RuntimeError):
    """Base class for OpenHorse database bootstrap/runtime errors."""


class DatabaseNotConfigured(OpenHorseDatabaseError):
    """Raised when OPENHORSE_DATABASE_URL is required but missing."""


class DatabaseDependencyError(OpenHorseDatabaseError):
    """Raised when the configured database driver is not installed."""


_pool: Any = None
_init_lock = asyncio.Lock()
_migrated = False


def database_url() -> str | None:
    return os.environ.get("OPENHORSE_DATABASE_URL") or os.environ.get("DATABASE_URL")


def is_database_configured() -> bool:
    return bool(database_url())


def _pool_size(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if not raw:
        return default
    try:
        return max(1, int(raw))
    except ValueError:
        return default


def _import_asyncpg():
    try:
        import asyncpg  # type: ignore

        return asyncpg
    except ImportError as exc:
        raise DatabaseDependencyError(
            "OPENHORSE_DATABASE_URL is configured, but asyncpg is not installed. "
            "Install the dashboard web extra after updating dependencies."
        ) from exc


async def init_pool(*, migrate: bool = True) -> Any:
    """Initialize and return the shared asyncpg pool."""

    global _pool, _migrated
    if _pool is not None:
        if migrate and not _migrated:
            async with _pool.acquire() as conn:
                await run_migrations(conn)
            _migrated = True
        return _pool

    url = database_url()
    if not url:
        raise DatabaseNotConfigured(
            "OPENHORSE_DATABASE_URL is not configured; OpenHorse mock-free APIs require PostgreSQL."
        )

    async with _init_lock:
        if _pool is not None:
            return _pool

        asyncpg = _import_asyncpg()
        min_size = _pool_size("OPENHORSE_DB_POOL_MIN_SIZE", 2)
        max_size = _pool_size("OPENHORSE_DB_POOL_MAX_SIZE", 10)
        timeout = float(os.environ.get("OPENHORSE_DB_CONNECT_TIMEOUT", "10"))
        _pool = await asyncpg.create_pool(
            dsn=url,
            min_size=min_size,
            max_size=max(min_size, max_size),
            timeout=timeout,
            command_timeout=float(os.environ.get("OPENHORSE_DB_COMMAND_TIMEOUT", "30")),
        )

        if migrate:
            async with _pool.acquire() as conn:
                await run_migrations(conn)
            _migrated = True

        return _pool


async def startup() -> None:
    """Initialize persistence only when explicitly configured."""

    if not is_database_configured():
        return
    await init_pool(migrate=True)


async def shutdown() -> None:
    global _pool
    if _pool is not None:
        await _pool.close()
        _pool = None


async def get_pool() -> Any:
    return await init_pool(migrate=True)


@asynccontextmanager
async def connection() -> AsyncIterator[Any]:
    pool = await get_pool()
    async with pool.acquire() as conn:
        yield conn


@asynccontextmanager
async def transaction() -> AsyncIterator[Any]:
    pool = await get_pool()
    async with pool.acquire() as conn:
        async with conn.transaction():
            yield conn


async def ensure_token_usage_partition(conn: Any, target_date: date | None = None) -> None:
    await conn.execute("SELECT ensure_token_usage_month_partition($1::date)", target_date or date.today())


async def run_migrations(conn: Any) -> None:
    """Create PostgreSQL schema, indexes, partition helpers, and aggregates."""

    await conn.execute(
        """
        CREATE EXTENSION IF NOT EXISTS pgcrypto;

        CREATE OR REPLACE FUNCTION set_updated_at()
        RETURNS TRIGGER AS $$
        BEGIN
          NEW.updated_at = NOW();
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;

        CREATE TABLE IF NOT EXISTS users (
          id BIGSERIAL PRIMARY KEY,
          username VARCHAR(64) NOT NULL UNIQUE,
          email VARCHAR(128),
          phone VARCHAR(20),
          password_hash VARCHAR(256) NOT NULL,
          role VARCHAR(20) NOT NULL DEFAULT 'user'
            CHECK (role IN ('user', 'channel', 'admin')),
          status VARCHAR(20) NOT NULL DEFAULT 'active'
            CHECK (status IN ('active', 'disabled', 'frozen')),
          channel_id BIGINT,
          token_balance DECIMAL(20, 4) NOT NULL DEFAULT 0,
          total_recharge DECIMAL(20, 2) NOT NULL DEFAULT 0,
          total_token_used BIGINT NOT NULL DEFAULT 0,
          last_login_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          deleted_at TIMESTAMPTZ
        );

        """
    )
    await _ignore_duplicate_trigger(conn)

    await conn.execute(
        """
        CREATE TABLE IF NOT EXISTS auth_sessions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id BIGINT NOT NULL REFERENCES users(id),
          token_hash VARCHAR(128) NOT NULL UNIQUE,
          user_agent TEXT,
          ip_address INET,
          expires_at TIMESTAMPTZ NOT NULL,
          revoked_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS channels (
          id BIGSERIAL PRIMARY KEY,
          name VARCHAR(128) NOT NULL,
          code VARCHAR(64) NOT NULL UNIQUE,
          owner_user_id BIGINT REFERENCES users(id),
          status VARCHAR(20) NOT NULL DEFAULT 'active'
            CHECK (status IN ('active', 'disabled')),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS channel_users (
          channel_id BIGINT NOT NULL REFERENCES channels(id),
          user_id BIGINT NOT NULL REFERENCES users(id),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (channel_id, user_id)
        );

        CREATE TABLE IF NOT EXISTS model_providers (
          id BIGSERIAL PRIMARY KEY,
          provider_key VARCHAR(64) NOT NULL UNIQUE,
          vendor VARCHAR(64) NOT NULL,
          display_name VARCHAR(128) NOT NULL,
          api_mode VARCHAR(32) NOT NULL DEFAULT 'http_api',
          base_url TEXT NOT NULL,
          api_key_env_name VARCHAR(128),
          status VARCHAR(20) NOT NULL DEFAULT 'completed'
            CHECK (status IN ('completed', 'developing', 'disabled')),
          enabled BOOLEAN NOT NULL DEFAULT FALSE,
          last_tested_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS model_provider_models (
          id BIGSERIAL PRIMARY KEY,
          provider_id BIGINT NOT NULL REFERENCES model_providers(id) ON DELETE CASCADE,
          model_key VARCHAR(128) NOT NULL,
          name VARCHAR(128) NOT NULL,
          model_name VARCHAR(128) NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          context_window INTEGER,
          supports_tools BOOLEAN NOT NULL DEFAULT FALSE,
          supports_vision BOOLEAN NOT NULL DEFAULT FALSE,
          supports_reasoning BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (provider_id, model_key)
        );

        CREATE TABLE IF NOT EXISTS recharge_records (
          id BIGSERIAL PRIMARY KEY,
          order_no VARCHAR(64) NOT NULL UNIQUE,
          user_id BIGINT NOT NULL REFERENCES users(id),
          channel_id BIGINT REFERENCES channels(id),
          amount_cny DECIMAL(20, 2) NOT NULL CHECK (amount_cny > 0),
          token_amount DECIMAL(20, 4) NOT NULL CHECK (token_amount >= 0),
          payment_method VARCHAR(32) NOT NULL,
          payment_provider VARCHAR(64),
          provider_order_no VARCHAR(128),
          payment_status VARCHAR(20) NOT NULL DEFAULT 'pending'
            CHECK (payment_status IN ('pending', 'success', 'failed', 'cancelled', 'expired')),
          payment_url TEXT,
          qr_code_url TEXT,
          paid_at TIMESTAMPTZ,
          expired_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS wallet_ledger (
          id BIGSERIAL PRIMARY KEY,
          user_id BIGINT NOT NULL REFERENCES users(id),
          channel_id BIGINT REFERENCES channels(id),
          source_type VARCHAR(32) NOT NULL,
          source_id BIGINT,
          amount DECIMAL(20, 4) NOT NULL,
          balance_after DECIMAL(20, 4) NOT NULL,
          remark TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS payment_callbacks (
          id BIGSERIAL PRIMARY KEY,
          provider VARCHAR(64) NOT NULL,
          provider_order_no VARCHAR(128),
          order_no VARCHAR(64),
          event_id VARCHAR(128),
          payload JSONB NOT NULL DEFAULT '{}'::jsonb,
          signature TEXT,
          verified BOOLEAN NOT NULL DEFAULT FALSE,
          processed BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (provider, event_id)
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
          id BIGSERIAL PRIMARY KEY,
          actor_user_id BIGINT REFERENCES users(id),
          action VARCHAR(128) NOT NULL,
          target_type VARCHAR(64),
          target_id VARCHAR(128),
          details JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        """
    )

    await conn.execute(
        """
        CREATE TABLE IF NOT EXISTS token_usage (
          id BIGSERIAL NOT NULL,
          user_id BIGINT NOT NULL REFERENCES users(id),
          channel_id BIGINT REFERENCES channels(id),
          session_id VARCHAR(128),
          provider_key VARCHAR(64),
          model_name VARCHAR(128) NOT NULL,
          prompt_tokens BIGINT NOT NULL DEFAULT 0,
          completion_tokens BIGINT NOT NULL DEFAULT 0,
          total_tokens BIGINT NOT NULL DEFAULT 0,
          cost_cny DECIMAL(20, 6) NOT NULL DEFAULT 0,
          metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (id, created_at)
        ) PARTITION BY RANGE (created_at);

        CREATE OR REPLACE FUNCTION ensure_token_usage_month_partition(target_date DATE DEFAULT CURRENT_DATE)
        RETURNS void AS $$
        DECLARE
          start_date DATE;
          end_date DATE;
          partition_name TEXT;
        BEGIN
          start_date := date_trunc('month', target_date)::date;
          end_date := (start_date + INTERVAL '1 month')::date;
          partition_name := 'token_usage_' || to_char(start_date, 'YYYYMM');

          EXECUTE format(
            'CREATE TABLE IF NOT EXISTS %I PARTITION OF token_usage FOR VALUES FROM (%L) TO (%L)',
            partition_name,
            start_date,
            end_date
          );
        END;
        $$ LANGUAGE plpgsql;

        CREATE OR REPLACE FUNCTION ensure_token_usage_partitions(months_ahead INTEGER DEFAULT 3)
        RETURNS void AS $$
        DECLARE
          i INTEGER;
        BEGIN
          FOR i IN 0..GREATEST(months_ahead, 0) LOOP
            PERFORM ensure_token_usage_month_partition((CURRENT_DATE + (i || ' month')::interval)::date);
          END LOOP;
        END;
        $$ LANGUAGE plpgsql;
        """
    )

    await conn.execute("SELECT ensure_token_usage_partitions($1)", _pool_size("OPENHORSE_TOKEN_USAGE_MONTHS_AHEAD", 3))

    await conn.execute(
        """
        CREATE TABLE IF NOT EXISTS dashboard_daily_stats (
          stat_date DATE PRIMARY KEY,
          total_recharge DECIMAL(20, 2) NOT NULL DEFAULT 0,
          success_orders BIGINT NOT NULL DEFAULT 0,
          failed_orders BIGINT NOT NULL DEFAULT 0,
          token_used BIGINT NOT NULL DEFAULT 0,
          active_users BIGINT NOT NULL DEFAULT 0,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS dashboard_monthly_stats (
          stat_month DATE PRIMARY KEY,
          total_recharge DECIMAL(20, 2) NOT NULL DEFAULT 0,
          success_orders BIGINT NOT NULL DEFAULT 0,
          failed_orders BIGINT NOT NULL DEFAULT 0,
          token_used BIGINT NOT NULL DEFAULT 0,
          active_users BIGINT NOT NULL DEFAULT 0,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS user_daily_stats (
          stat_date DATE NOT NULL,
          user_id BIGINT NOT NULL REFERENCES users(id),
          channel_id BIGINT REFERENCES channels(id),
          recharge_amount DECIMAL(20, 2) NOT NULL DEFAULT 0,
          token_used BIGINT NOT NULL DEFAULT 0,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (stat_date, user_id)
        );

        CREATE TABLE IF NOT EXISTS model_daily_stats (
          stat_date DATE NOT NULL,
          model_name VARCHAR(128) NOT NULL,
          channel_id BIGINT REFERENCES channels(id),
          token_used BIGINT NOT NULL DEFAULT 0,
          request_count BIGINT NOT NULL DEFAULT 0,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (stat_date, model_name)
        );

        CREATE TABLE IF NOT EXISTS agents (
          id BIGSERIAL PRIMARY KEY,
          user_id BIGINT REFERENCES users(id),
          name VARCHAR(128) NOT NULL,
          config JSONB NOT NULL DEFAULT '{}'::jsonb,
          status VARCHAR(20) NOT NULL DEFAULT 'active',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS scheduled_tasks (
          id BIGSERIAL PRIMARY KEY,
          user_id BIGINT REFERENCES users(id),
          agent_id BIGINT REFERENCES agents(id),
          schedule JSONB NOT NULL DEFAULT '{}'::jsonb,
          status VARCHAR(20) NOT NULL DEFAULT 'active',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS system_config (
          key VARCHAR(128) PRIMARY KEY,
          value JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        """
    )

    await conn.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_users_status_created_at ON users(status, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_users_channel_created_at ON users(channel_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_auth_sessions_token_hash ON auth_sessions(token_hash);
        CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_created_at ON auth_sessions(user_id, created_at DESC);

        CREATE INDEX IF NOT EXISTS idx_recharge_user_created_at ON recharge_records(user_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_recharge_channel_payment_time ON recharge_records(channel_id, paid_at DESC);
        CREATE INDEX IF NOT EXISTS idx_recharge_status_created_at ON recharge_records(payment_status, created_at DESC);

        CREATE INDEX IF NOT EXISTS idx_wallet_user_created_at ON wallet_ledger(user_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_wallet_channel_created_at ON wallet_ledger(channel_id, created_at DESC);

        CREATE INDEX IF NOT EXISTS idx_token_usage_user_created_at ON token_usage(user_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_token_usage_channel_created_at ON token_usage(channel_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_token_usage_model_created_at ON token_usage(model_name, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_token_usage_session_created_at ON token_usage(session_id, created_at DESC);

        CREATE INDEX IF NOT EXISTS idx_dashboard_daily_date ON dashboard_daily_stats(stat_date DESC);
        CREATE INDEX IF NOT EXISTS idx_user_daily_user_date ON user_daily_stats(user_id, stat_date DESC);
        CREATE INDEX IF NOT EXISTS idx_user_daily_channel_date ON user_daily_stats(channel_id, stat_date DESC);
        CREATE INDEX IF NOT EXISTS idx_model_daily_model_date ON model_daily_stats(model_name, stat_date DESC);
        """
    )


async def _ignore_duplicate_trigger(conn: Any) -> None:
    """Remove duplicate-trigger noise from older partial migrations."""

    await conn.execute(
        """
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_trigger WHERE tgname = 'trg_users_updated_at'
          ) THEN
            CREATE TRIGGER trg_users_updated_at
            BEFORE UPDATE ON users
            FOR EACH ROW EXECUTE FUNCTION set_updated_at();
          END IF;
        END;
        $$;
        """
    )
