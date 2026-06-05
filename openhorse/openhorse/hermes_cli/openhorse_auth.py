"""Database-backed OpenHorse authentication and account management."""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

from fastapi import HTTPException, Request

from hermes_cli import openhorse_db


PASSWORD_ALGORITHM = "pbkdf2_sha256"
PASSWORD_ITERATIONS = 260_000
SESSION_DAYS = int(os.environ.get("OPENHORSE_SESSION_DAYS", "7"))


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        PASSWORD_ITERATIONS,
    )
    return "$".join(
        [
            PASSWORD_ALGORITHM,
            str(PASSWORD_ITERATIONS),
            base64.b64encode(salt).decode("ascii"),
            base64.b64encode(digest).decode("ascii"),
        ]
    )


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algorithm, iterations_raw, salt_raw, digest_raw = stored_hash.split("$", 3)
        if algorithm != PASSWORD_ALGORITHM:
            return False
        iterations = int(iterations_raw)
        salt = base64.b64decode(salt_raw.encode("ascii"))
        expected = base64.b64decode(digest_raw.encode("ascii"))
    except Exception:
        return False

    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return hmac.compare_digest(actual, expected)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def bearer_token_from_request(request: Request) -> str | None:
    auth_header = request.headers.get("authorization", "")
    if not auth_header.startswith("Bearer "):
        return None
    token = auth_header[7:].strip()
    return token or None


def _decimal_to_float(value: Any) -> float:
    if isinstance(value, Decimal):
        return float(value)
    return float(value or 0)


def _decimal_to_int(value: Any) -> int:
    if isinstance(value, Decimal):
        return int(value)
    return int(value or 0)


async def ensure_default_users() -> None:
    async with openhorse_db.transaction() as conn:
        await conn.execute(
            """
            INSERT INTO users (username, password_hash, role, status, token_balance)
            VALUES
              ('root', $1, 'admin', 'active', 1000000),
              ('user', $2, 'user', 'active', 85000)
            ON CONFLICT (username) DO NOTHING
            """,
            hash_password(os.environ.get("OPENHORSE_ROOT_PASSWORD", "123456")),
            hash_password(os.environ.get("OPENHORSE_USER_PASSWORD", "123456")),
        )


async def login(username: str, password: str, request: Request | None = None) -> dict[str, Any]:
    await ensure_default_users()

    async with openhorse_db.transaction() as conn:
        row = await conn.fetchrow(
            """
            SELECT id, username, password_hash, role, status
            FROM users
            WHERE username = $1 AND deleted_at IS NULL
            """,
            username,
        )
        if not row or not verify_password(password, row["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid username or password")
        if row["status"] != "active":
            raise HTTPException(status_code=403, detail="Account is disabled")

        token = secrets.token_urlsafe(32)
        user_agent = request.headers.get("user-agent") if request else None
        client_host = request.client.host if request and request.client else None
        expires_at = _utcnow() + timedelta(days=SESSION_DAYS)

        await conn.execute(
            """
            INSERT INTO auth_sessions (user_id, token_hash, user_agent, ip_address, expires_at)
            VALUES ($1, $2, $3, $4, $5)
            """,
            row["id"],
            token_hash(token),
            user_agent,
            client_host,
            expires_at,
        )
        await conn.execute("UPDATE users SET last_login_at = NOW() WHERE id = $1", row["id"])

    user = {"username": row["username"], "role": row["role"]}
    return {"ok": True, "user": user, "token": token}


async def get_user_by_token(token: str) -> dict[str, Any] | None:
    async with openhorse_db.connection() as conn:
        row = await conn.fetchrow(
            """
            SELECT u.id, u.username, u.role, u.status
            FROM auth_sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token_hash = $1
              AND s.revoked_at IS NULL
              AND s.expires_at > NOW()
              AND u.deleted_at IS NULL
            """,
            token_hash(token),
        )
        if not row or row["status"] != "active":
            return None
        return {
            "id": int(row["id"]),
            "username": row["username"],
            "role": row["role"],
            "status": row["status"],
        }


async def get_request_user(request: Request) -> dict[str, Any]:
    token = bearer_token_from_request(request)
    if not token:
        raise HTTPException(status_code=401, detail="Missing or invalid authorization header")

    user = await get_user_by_token(token)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    return user


async def require_admin(request: Request) -> dict[str, Any]:
    user = await get_request_user(request)
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return user


async def list_accounts() -> list[dict[str, Any]]:
    async with openhorse_db.connection() as conn:
        rows = await conn.fetch(
            """
            SELECT
              u.id,
              u.username,
              u.role,
              u.status,
              u.token_balance,
              COALESCE(r.total_recharge_amount, 0) AS total_recharge_amount,
              COALESCE(t.total_token_used, u.total_token_used, 0) AS total_token_used,
              u.created_at,
              u.last_login_at
            FROM users u
            LEFT JOIN (
              SELECT user_id, SUM(amount_cny) AS total_recharge_amount
              FROM recharge_records
              WHERE payment_status = 'success'
              GROUP BY user_id
            ) r ON r.user_id = u.id
            LEFT JOIN (
              SELECT user_id, SUM(total_tokens) AS total_token_used
              FROM token_usage
              GROUP BY user_id
            ) t ON t.user_id = u.id
            WHERE u.deleted_at IS NULL
            ORDER BY u.created_at DESC
            """
        )
    return [_account_from_row(row) for row in rows]


def _account_from_row(row: Any) -> dict[str, Any]:
    return {
        "id": str(row["id"]),
        "username": row["username"],
        "role": row["role"],
        "status": "active" if row["status"] == "active" else "disabled",
        "tokenBalance": _decimal_to_int(row["token_balance"]),
        "totalRechargeAmount": _decimal_to_float(row["total_recharge_amount"]),
        "totalTokenUsed": int(row["total_token_used"] or 0),
        "createdAt": row["created_at"].isoformat(),
        "lastLoginAt": row["last_login_at"].isoformat() if row["last_login_at"] else None,
    }


async def set_account_status(account_id: str, status: str) -> dict[str, Any]:
    if status not in {"active", "disabled"}:
        raise HTTPException(status_code=400, detail="Invalid account status")

    async with openhorse_db.transaction() as conn:
        row = await conn.fetchrow(
            """
            UPDATE users
            SET status = $2
            WHERE id = $1::bigint AND deleted_at IS NULL
            RETURNING id, status
            """,
            account_id,
            status,
        )
        if not row:
            raise HTTPException(status_code=404, detail="Account not found")
        if status != "active":
            await conn.execute(
                "UPDATE auth_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL",
                row["id"],
            )
    return {"ok": True, "id": str(row["id"]), "status": row["status"]}


async def reset_account_password(account_id: str) -> dict[str, Any]:
    new_password = secrets.token_urlsafe(9)
    async with openhorse_db.transaction() as conn:
        row = await conn.fetchrow(
            """
            UPDATE users
            SET password_hash = $2
            WHERE id = $1::bigint AND deleted_at IS NULL
            RETURNING id
            """,
            account_id,
            hash_password(new_password),
        )
        if not row:
            raise HTTPException(status_code=404, detail="Account not found")
        await conn.execute(
            "UPDATE auth_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL",
            row["id"],
        )
    return {"ok": True, "id": str(row["id"]), "newPassword": new_password}


async def delete_account(account_id: str) -> dict[str, Any]:
    async with openhorse_db.transaction() as conn:
        row = await conn.fetchrow(
            "SELECT id, role FROM users WHERE id = $1::bigint AND deleted_at IS NULL",
            account_id,
        )
        if not row:
            raise HTTPException(status_code=404, detail="Account not found")
        if row["role"] == "admin":
            raise HTTPException(status_code=403, detail="Cannot delete admin account")
        await conn.execute("UPDATE users SET deleted_at = NOW(), status = 'disabled' WHERE id = $1", row["id"])
        await conn.execute(
            "UPDATE auth_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL",
            row["id"],
        )
    return {"ok": True, "id": str(row["id"])}
