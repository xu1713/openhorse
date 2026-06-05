"""Database-backed dashboard aggregation queries for OpenHorse."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

from hermes_cli import openhorse_db


def _float(value: Any) -> float:
    if isinstance(value, Decimal):
        return float(value)
    return float(value or 0)


async def summary() -> dict[str, Any]:
    async with openhorse_db.connection() as conn:
        totals = await conn.fetchrow(
            """
            SELECT
              COALESCE(SUM(amount_cny) FILTER (WHERE payment_status = 'success'), 0) AS total_recharge,
              COUNT(*) AS total_orders,
              COUNT(*) FILTER (WHERE payment_status = 'success') AS success_orders,
              COUNT(*) FILTER (WHERE payment_status IN ('failed', 'expired', 'cancelled')) AS failed_orders
            FROM recharge_records
            """
        )
        today = await conn.fetchrow(
            """
            SELECT
              COALESCE(total_recharge, 0) AS today_recharge,
              COALESCE(token_used, 0) AS today_token_used
            FROM dashboard_daily_stats
            WHERE stat_date = CURRENT_DATE
            """
        )
        month = await conn.fetchrow(
            """
            SELECT
              COALESCE(total_recharge, 0) AS month_recharge,
              COALESCE(token_used, 0) AS month_token_used
            FROM dashboard_monthly_stats
            WHERE stat_month = date_trunc('month', CURRENT_DATE)::date
            """
        )
        token_total = await conn.fetchval("SELECT COALESCE(SUM(total_tokens), 0) FROM token_usage")
        users = await conn.fetchrow(
            """
            SELECT
              COUNT(*) FILTER (WHERE deleted_at IS NULL) AS total_users,
              COUNT(*) FILTER (WHERE deleted_at IS NULL AND status = 'active') AS active_users
            FROM users
            """
        )

        if not today:
            today = await conn.fetchrow(
                """
                SELECT
                  COALESCE(SUM(amount_cny) FILTER (
                    WHERE payment_status = 'success' AND created_at >= CURRENT_DATE
                  ), 0) AS today_recharge,
                  (
                    SELECT COALESCE(SUM(total_tokens), 0)
                    FROM token_usage
                    WHERE created_at >= CURRENT_DATE
                  ) AS today_token_used
                FROM recharge_records
                """
            )
        if not month:
            month = await conn.fetchrow(
                """
                SELECT
                  COALESCE(SUM(amount_cny) FILTER (
                    WHERE payment_status = 'success'
                      AND created_at >= date_trunc('month', CURRENT_DATE)
                  ), 0) AS month_recharge,
                  (
                    SELECT COALESCE(SUM(total_tokens), 0)
                    FROM token_usage
                    WHERE created_at >= date_trunc('month', CURRENT_DATE)
                  ) AS month_token_used
                FROM recharge_records
                """
            )

    return {
        "totalRecharge": _float(totals["total_recharge"]),
        "todayRecharge": _float(today["today_recharge"]),
        "monthRecharge": _float(month["month_recharge"]),
        "totalTokenUsed": int(token_total or 0),
        "todayTokenUsed": int(today["today_token_used"] or 0),
        "monthTokenUsed": int(month["month_token_used"] or 0),
        "totalUsers": int(users["total_users"] or 0),
        "activeUsers": int(users["active_users"] or 0),
        "totalOrders": int(totals["total_orders"] or 0),
        "successOrders": int(totals["success_orders"] or 0),
        "failedOrders": int(totals["failed_orders"] or 0),
    }


async def recharge_ranking(limit: int = 5) -> list[dict[str, Any]]:
    async with openhorse_db.connection() as conn:
        rows = await conn.fetch(
            """
            SELECT u.username, COALESCE(SUM(r.amount_cny), 0) AS amount
            FROM users u
            LEFT JOIN recharge_records r
              ON r.user_id = u.id AND r.payment_status = 'success'
            WHERE u.deleted_at IS NULL
            GROUP BY u.id, u.username
            ORDER BY amount DESC, u.id ASC
            LIMIT $1
            """,
            limit,
        )
    return [{"username": row["username"], "amount": _float(row["amount"])} for row in rows]


async def token_usage_ranking(limit: int = 5) -> list[dict[str, Any]]:
    async with openhorse_db.connection() as conn:
        rows = await conn.fetch(
            """
            SELECT u.username, COALESCE(SUM(t.total_tokens), 0) AS amount
            FROM users u
            LEFT JOIN token_usage t ON t.user_id = u.id
            WHERE u.deleted_at IS NULL
            GROUP BY u.id, u.username
            ORDER BY amount DESC, u.id ASC
            LIMIT $1
            """,
            limit,
        )
    return [{"username": row["username"], "amount": float(row["amount"] or 0)} for row in rows]
