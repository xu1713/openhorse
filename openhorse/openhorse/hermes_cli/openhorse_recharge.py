"""Database-backed recharge and wallet operations for OpenHorse."""

from __future__ import annotations

import time
import secrets
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

from fastapi import HTTPException, Request

from hermes_cli import openhorse_auth, openhorse_db


TOKEN_RATE = Decimal("1000")


def _decimal_to_float(value: Any) -> float:
    if isinstance(value, Decimal):
        return float(value)
    return float(value or 0)


def _decimal_to_int(value: Any) -> int:
    if isinstance(value, Decimal):
        return int(value)
    return int(value or 0)


async def current_balance(request: Request) -> dict[str, int]:
    user = await openhorse_auth.get_request_user(request)
    async with openhorse_db.connection() as conn:
        balance = await conn.fetchval("SELECT token_balance FROM users WHERE id = $1", user["id"])
    return {"balance": _decimal_to_int(balance)}


async def list_orders(request: Request) -> list[dict[str, Any]]:
    user = await openhorse_auth.get_request_user(request)
    async with openhorse_db.connection() as conn:
        rows = await conn.fetch(
            """
            SELECT r.*, u.username
            FROM recharge_records r
            JOIN users u ON u.id = r.user_id
            WHERE r.user_id = $1
            ORDER BY r.created_at DESC
            LIMIT 100
            """,
            user["id"],
        )
    return [_order_from_row(row) for row in rows]


async def create_order(amount_cny: float, payment_method: str, request: Request) -> dict[str, Any]:
    user = await openhorse_auth.get_request_user(request)
    if amount_cny < 10:
        raise HTTPException(status_code=400, detail="Minimum recharge amount is 10 CNY")
    if payment_method not in {"wechat", "alipay"}:
        raise HTTPException(status_code=400, detail="Unsupported payment method")

    amount = Decimal(str(amount_cny)).quantize(Decimal("0.01"))
    token_amount = (amount * TOKEN_RATE).quantize(Decimal("0.0001"))
    order_no = f"RC{int(time.time())}{user['id']:04d}{secrets.token_hex(3).upper()}"
    expired_at = datetime.now(timezone.utc) + timedelta(minutes=15)

    async with openhorse_db.transaction() as conn:
        row = await conn.fetchrow(
            """
            INSERT INTO recharge_records (
              order_no, user_id, amount_cny, token_amount, payment_method,
              payment_status, qr_code_url, expired_at
            )
            VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7)
            RETURNING *
            """,
            order_no,
            user["id"],
            amount,
            token_amount,
            payment_method,
            "pending-payment-provider",
            expired_at,
        )
        username = await conn.fetchval("SELECT username FROM users WHERE id = $1", user["id"])
    return _order_from_row(dict(row, username=username))


async def cancel_order(order_id: str, request: Request) -> dict[str, Any]:
    user = await openhorse_auth.get_request_user(request)
    async with openhorse_db.transaction() as conn:
        row = await conn.fetchrow(
            """
            UPDATE recharge_records
            SET payment_status = 'cancelled'
            WHERE id = $1::bigint AND user_id = $2 AND payment_status = 'pending'
            RETURNING id, payment_status
            """,
            order_id,
            user["id"],
        )
        if not row:
            exists = await conn.fetchval(
                "SELECT EXISTS (SELECT 1 FROM recharge_records WHERE id = $1::bigint AND user_id = $2)",
                order_id,
                user["id"],
            )
            if not exists:
                raise HTTPException(status_code=404, detail="Order not found")
            raise HTTPException(status_code=400, detail="Order cannot be cancelled")
    return {"ok": True, "id": str(row["id"]), "status": "cancelled"}


async def complete_order_for_dev(order_id: str) -> dict[str, Any]:
    """Development-only completion path; real production should use payment callbacks."""

    async with openhorse_db.transaction() as conn:
        order = await conn.fetchrow(
            """
            SELECT *
            FROM recharge_records
            WHERE id = $1::bigint
            FOR UPDATE
            """,
            order_id,
        )
        if not order:
            raise HTTPException(status_code=404, detail="Order not found")
        if order["payment_status"] != "pending":
            raise HTTPException(status_code=400, detail="Order already completed or cancelled")

        user = await conn.fetchrow("SELECT id, token_balance FROM users WHERE id = $1 FOR UPDATE", order["user_id"])
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        new_balance = Decimal(user["token_balance"]) + Decimal(order["token_amount"])
        await conn.execute(
            """
            UPDATE recharge_records
            SET payment_status = 'success', paid_at = NOW()
            WHERE id = $1
            """,
            order["id"],
        )
        await conn.execute(
            """
            UPDATE users
            SET token_balance = $2, total_recharge = total_recharge + $3
            WHERE id = $1
            """,
            user["id"],
            new_balance,
            order["amount_cny"],
        )
        await conn.execute(
            """
            INSERT INTO wallet_ledger (user_id, source_type, source_id, amount, balance_after, remark)
            VALUES ($1, 'recharge', $2, $3, $4, 'Recharge order completed')
            """,
            user["id"],
            order["id"],
            order["token_amount"],
            new_balance,
        )

    return {"ok": True, "id": str(order["id"]), "status": "paid"}


def _order_from_row(row: Any) -> dict[str, Any]:
    status = row["payment_status"]
    if status == "success":
        status = "paid"
    return {
        "id": str(row["id"]),
        "orderNo": row["order_no"],
        "userId": str(row["user_id"]),
        "username": row["username"],
        "amountCny": _decimal_to_float(row["amount_cny"]),
        "tokenAmount": _decimal_to_int(row["token_amount"]),
        "paymentMethod": row["payment_method"],
        "paymentUrl": row["payment_url"],
        "qrCodeUrl": row["qr_code_url"],
        "status": status,
        "createdAt": row["created_at"].isoformat(),
        "paidAt": row["paid_at"].isoformat() if row["paid_at"] else None,
        "expiredAt": row["expired_at"].isoformat() if row["expired_at"] else None,
    }
