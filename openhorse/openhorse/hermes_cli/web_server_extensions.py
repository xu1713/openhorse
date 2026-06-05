"""
OPENHORSE Platform Extensions for web_server.py

This module contains additional API endpoints for:
- Provider management (domestic model providers)
- Account management
- Recharge system
- Admin dashboard
- WebSocket-based real-time sync

These endpoints should be imported and registered in web_server.py
"""

import time
import asyncio
import re
from datetime import datetime
from typing import List, Optional, Set
from pydantic import BaseModel


# ============================================================================
# WebSocket Connection Manager for Real-time Sync
# ============================================================================

class ConnectionManager:
    """Manage WebSocket connections for real-time updates."""

    def __init__(self):
        self.active_connections: Set = set()

    async def connect(self, websocket):
        """Accept a new WebSocket connection."""
        await websocket.accept()
        self.active_connections.add(websocket)

    def disconnect(self, websocket):
        """Remove a WebSocket connection."""
        self.active_connections.discard(websocket)

    async def broadcast(self, message: dict):
        """Broadcast a message to all connected clients."""
        disconnected = set()
        for connection in self.active_connections:
            try:
                await connection.send_json(message)
            except Exception:
                disconnected.add(connection)

        # Clean up disconnected clients
        for conn in disconnected:
            self.disconnect(conn)


# Global connection manager
_connection_manager = ConnectionManager()


# ============================================================================
# Data Models
# ============================================================================

# Provider Management Models
class DomesticProviderModel(BaseModel):
    id: str
    name: str
    model: str
    description: str
    contextWindow: Optional[int] = None
    supportsTools: Optional[bool] = False
    supportsVision: Optional[bool] = False
    supportsReasoning: Optional[bool] = False


class DomesticProvider(BaseModel):
    id: str
    vendor: str
    displayName: str
    models: List[DomesticProviderModel]
    apiMode: str = "http_api"
    baseUrl: str
    apiKeyConfigured: bool
    status: str  # "completed" | "developing" | "disabled"
    enabled: bool
    lastTestedAt: Optional[str] = None
    createdAt: str
    updatedAt: str


class CreateProviderRequest(BaseModel):
    provider: str
    apiKey: str
    baseUrl: str
    model: str


# Account Management Models
class Account(BaseModel):
    id: str
    username: str
    role: str  # "user" | "admin"
    status: str  # "active" | "disabled"
    tokenBalance: int
    totalRechargeAmount: float
    totalTokenUsed: int
    createdAt: str
    lastLoginAt: Optional[str] = None


class AccountUpdate(BaseModel):
    status: Optional[str] = None
    tokenBalance: Optional[int] = None


# Recharge Models
class RechargeOrder(BaseModel):
    id: str
    orderNo: str
    userId: str
    username: str
    amountCny: float
    tokenAmount: int
    paymentMethod: str  # "wechat" | "alipay"
    paymentUrl: Optional[str] = None
    qrCodeUrl: Optional[str] = None
    status: str  # "pending" | "paid" | "failed" | "cancelled" | "expired"
    createdAt: str
    paidAt: Optional[str] = None
    expiredAt: Optional[str] = None


class CreateRechargeOrderRequest(BaseModel):
    amountCny: float
    paymentMethod: str  # "wechat" | "alipay"


# Dashboard Models
class DashboardSummary(BaseModel):
    totalRecharge: float
    todayRecharge: float
    monthRecharge: float
    totalTokenUsed: int
    todayTokenUsed: int
    monthTokenUsed: int
    totalUsers: int
    activeUsers: int
    totalOrders: int
    successOrders: int
    failedOrders: int


class UserRanking(BaseModel):
    username: str
    amount: float


# ============================================================================
# Mock Data Storage (Replace with actual database in production)
# ============================================================================

# Domestic Providers
_DOMESTIC_PROVIDERS: List[DomesticProvider] = [
    DomesticProvider(
        id="alibaba",
        vendor="alibaba",
        displayName="阿里云 / 通义千问",
        models=[
            DomesticProviderModel(
                id="qwen-max",
                name="Qwen-Max",
                model="qwen-max",
                description="通义千问最强模型",
                contextWindow=32000,
                supportsTools=True,
            ),
            DomesticProviderModel(
                id="qwq-32b",
                name="QwQ-32B",
                model="qwq-32b-preview",
                description="具备推理能力的模型",
                contextWindow=32000,
                supportsReasoning=True,
            ),
        ],
        apiMode="http_api",
        baseUrl="https://dashscope.aliyuncs.com/api/v1",
        apiKeyConfigured=True,
        status="completed",
        enabled=True,
        lastTestedAt=datetime.now().isoformat(),
        createdAt="2026-01-01T00:00:00Z",
        updatedAt=datetime.now().isoformat(),
    ),
    DomesticProvider(
        id="zhipu",
        vendor="zai",
        displayName="智谱 AI / GLM-4",
        models=[
            DomesticProviderModel(
                id="glm-4",
                name="GLM-4",
                model="glm-4",
                description="智谱 AI 第四代大模型",
                contextWindow=128000,
                supportsTools=True,
            ),
        ],
        apiMode="http_api",
        baseUrl="https://open.bigmodel.cn/api/paas/v4",
        apiKeyConfigured=True,
        status="completed",
        enabled=True,
        createdAt="2026-01-01T00:00:00Z",
        updatedAt=datetime.now().isoformat(),
    ),
    DomesticProvider(
        id="deepseek",
        vendor="deepseek",
        displayName="DeepSeek",
        models=[
            DomesticProviderModel(
                id="deepseek-v3",
                name="DeepSeek-V3",
                model="deepseek-chat",
                description="DeepSeek 第三代模型",
                supportsReasoning=True,
            ),
            DomesticProviderModel(
                id="deepseek-r1",
                name="DeepSeek-R1",
                model="deepseek-reasoner",
                description="具备强大推理能力",
                supportsReasoning=True,
            ),
        ],
        apiMode="http_api",
        baseUrl="https://api.deepseek.com/v1",
        apiKeyConfigured=True,
        status="completed",
        enabled=True,
        createdAt="2026-01-01T00:00:00Z",
        updatedAt=datetime.now().isoformat(),
    ),
    DomesticProvider(
        id="moonshot",
        vendor="kimi-coding",
        displayName="月之暗面 / Moonshot",
        models=[
            DomesticProviderModel(
                id="moonshot-v1",
                name="Moonshot-v1",
                model="moonshot-v1-128k",
                description="支持长上下文的对话模型",
                contextWindow=128000,
            ),
        ],
        apiMode="http_api",
        baseUrl="https://api.moonshot.cn/v1",
        apiKeyConfigured=False,
        status="developing",
        enabled=False,
        createdAt="2026-01-01T00:00:00Z",
        updatedAt=datetime.now().isoformat(),
    ),
    DomesticProvider(
        id="baidu",
        vendor="baidu",
        displayName="百度 / 文心一言",
        models=[
            DomesticProviderModel(
                id="ernie-4.5",
                name="ERNIE 4.5",
                model="ernie-4.5",
                description="文心一言 4.5",
            ),
        ],
        apiMode="http_api",
        baseUrl="https://aip.baidubce.com/rpc/2.0/ai_custom/v1",
        apiKeyConfigured=False,
        status="developing",
        enabled=False,
        createdAt="2026-01-01T00:00:00Z",
        updatedAt=datetime.now().isoformat(),
    ),
]

def _slugify_provider_id(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.strip().lower()).strip("-")
    return slug or "provider"


def _unique_provider_id(value: str) -> str:
    base = _slugify_provider_id(value)
    existing = {provider.id for provider in _DOMESTIC_PROVIDERS}
    if base not in existing:
        return base

    index = 2
    while f"{base}-{index}" in existing:
        index += 1
    return f"{base}-{index}"


# ============================================================================
# API Endpoint Functions
# ============================================================================

def setup_openhorse_routes(app):
    """Register all OPENHORSE platform routes to the FastAPI app."""

    from fastapi import HTTPException, Request

    async def _db_call(factory):
        try:
            return await factory()
        except Exception as exc:
            if exc.__class__.__name__ in {"DatabaseNotConfigured", "DatabaseDependencyError"}:
                raise HTTPException(status_code=503, detail=str(exc))
            raise

    # Import authentication helper from main web_server module
    # This function checks if the user is an admin
    async def _require_admin(request: Request):
        """Check if request is from an authenticated admin user."""
        from hermes_cli.web_server import _require_admin_async as require_admin_impl
        return await require_admin_impl(request)

    # ========================================================================
    # Provider Management APIs
    # ========================================================================

    @app.get("/api/admin/providers/domestic")
    async def get_domestic_providers(request: Request):
        """Get all domestic model providers."""
        await _require_admin(request)
        from hermes_cli import openhorse_providers
        return await _db_call(lambda: openhorse_providers.list_providers(_DOMESTIC_PROVIDERS))

    @app.post("/api/admin/providers")
    async def create_provider(req: CreateProviderRequest, request: Request):
        """Create a domestic model provider."""
        await _require_admin(request)
        provider_name = req.provider.strip()
        api_key = req.apiKey.strip()
        base_url = req.baseUrl.strip().rstrip("/")
        model = req.model.strip()

        if not provider_name or not api_key or not base_url or not model:
            raise HTTPException(status_code=400, detail="Provider, API Key, Base URL and model are required")

        provider_id = _unique_provider_id(provider_name)
        from hermes_cli import openhorse_providers
        return await _db_call(
            lambda: openhorse_providers.create_provider(provider_name, api_key, base_url, model, provider_id)
        )

    @app.post("/api/admin/providers/{provider_id}/enable")
    async def enable_provider(provider_id: str, request: Request):
        """Enable a provider."""
        await _require_admin(request)
        from hermes_cli import openhorse_providers
        return await _db_call(lambda: openhorse_providers.set_provider_enabled(provider_id, True))

    @app.post("/api/admin/providers/{provider_id}/disable")
    async def disable_provider(provider_id: str, request: Request):
        """Disable a provider."""
        await _require_admin(request)
        from hermes_cli import openhorse_providers
        return await _db_call(lambda: openhorse_providers.set_provider_enabled(provider_id, False))

    @app.post("/api/admin/providers/{provider_id}/test")
    async def test_provider(provider_id: str, request: Request):
        """Test provider connection."""
        await _require_admin(request)
        from hermes_cli import openhorse_providers
        return await _db_call(lambda: openhorse_providers.mark_provider_tested(provider_id))

    # ========================================================================
    # Account Management APIs
    # ========================================================================

    @app.get("/api/admin/accounts")
    async def get_admin_accounts(request: Request):
        """Get all user accounts."""
        await _require_admin(request)
        from hermes_cli import openhorse_auth
        return await _db_call(openhorse_auth.list_accounts)

    @app.post("/api/admin/accounts/{account_id}/enable")
    async def enable_account(account_id: str, request: Request):
        """Enable an account."""
        await _require_admin(request)
        from hermes_cli import openhorse_auth
        return await _db_call(lambda: openhorse_auth.set_account_status(account_id, "active"))

    @app.post("/api/admin/accounts/{account_id}/disable")
    async def disable_account(account_id: str, request: Request):
        """Disable an account."""
        await _require_admin(request)
        from hermes_cli import openhorse_auth
        return await _db_call(lambda: openhorse_auth.set_account_status(account_id, "disabled"))

    @app.post("/api/admin/accounts/{account_id}/reset-password")
    async def reset_account_password(account_id: str, request: Request):
        """Reset account password."""
        await _require_admin(request)
        from hermes_cli import openhorse_auth
        return await _db_call(lambda: openhorse_auth.reset_account_password(account_id))

    @app.delete("/api/admin/accounts/{account_id}")
    async def delete_account(account_id: str, request: Request):
        """Delete an account."""
        await _require_admin(request)
        from hermes_cli import openhorse_auth
        return await _db_call(lambda: openhorse_auth.delete_account(account_id))

    # ========================================================================
    # Recharge APIs
    # ========================================================================

    @app.get("/api/recharge/balance")
    async def get_recharge_balance(request: Request):
        """Get current user's token balance."""
        from hermes_cli import openhorse_recharge
        return await _db_call(lambda: openhorse_recharge.current_balance(request))

    @app.get("/api/recharge/orders")
    async def get_recharge_orders(request: Request):
        """Get user's recharge orders."""
        from hermes_cli import openhorse_recharge
        return await _db_call(lambda: openhorse_recharge.list_orders(request))

    @app.post("/api/recharge/orders")
    async def create_recharge_order(req: CreateRechargeOrderRequest, request: Request):
        """Create a new recharge order."""
        from hermes_cli import openhorse_recharge
        return await _db_call(lambda: openhorse_recharge.create_order(req.amountCny, req.paymentMethod, request))

    @app.post("/api/recharge/orders/{order_id}/cancel")
    async def cancel_recharge_order(order_id: str, request: Request):
        """Cancel a recharge order."""
        from hermes_cli import openhorse_recharge
        return await _db_call(lambda: openhorse_recharge.cancel_order(order_id, request))

    # ========================================================================
    # Dashboard APIs
    # ========================================================================

    @app.get("/api/admin/dashboard/summary")
    async def get_dashboard_summary(request: Request):
        """Get admin dashboard summary."""
        await _require_admin(request)
        from hermes_cli import openhorse_dashboard
        return await _db_call(openhorse_dashboard.summary)

    @app.get("/api/admin/dashboard/users-ranking/recharge")
    async def get_recharge_ranking(request: Request):
        """Get user recharge ranking."""
        await _require_admin(request)
        from hermes_cli import openhorse_dashboard
        return await _db_call(openhorse_dashboard.recharge_ranking)

    @app.get("/api/admin/dashboard/users-ranking/token")
    async def get_token_usage_ranking(request: Request):
        """Get user token usage ranking."""
        await _require_admin(request)
        from hermes_cli import openhorse_dashboard
        return await _db_call(openhorse_dashboard.token_usage_ranking)

    # ========================================================================
    # WebSocket Endpoints for Real-time Sync
    # ========================================================================

    @app.websocket("/api/sync/events")
    async def websocket_sync_events(websocket):
        """WebSocket endpoint for real-time data synchronization."""
        await _connection_manager.connect(websocket)
        try:
            while True:
                # Keep connection alive and listen for messages
                data = await websocket.receive_text()
                # Echo back for heartbeat
                await websocket.send_json({"type": "pong"})
        except Exception:
            pass
        finally:
            _connection_manager.disconnect(websocket)

    # ========================================================================
    # Helper Functions for Broadcasting Updates
    # ========================================================================

    async def notify_skill_updated(skill_id: str, action: str):
        """Notify all clients about skill updates."""
        await _connection_manager.broadcast({
            "type": "skill_updated",
            "action": action,  # "published", "disabled", "deleted", "updated"
            "skillId": skill_id,
            "timestamp": datetime.now().isoformat(),
        })

    async def notify_provider_updated(provider_id: str, action: str):
        """Notify all clients about provider updates."""
        await _connection_manager.broadcast({
            "type": "provider_updated",
            "action": action,  # "enabled", "disabled"
            "providerId": provider_id,
            "timestamp": datetime.now().isoformat(),
        })

    async def notify_balance_updated(user_id: str, new_balance: int):
        """Notify specific user about balance updates."""
        await _connection_manager.broadcast({
            "type": "balance_updated",
            "userId": user_id,
            "newBalance": new_balance,
            "timestamp": datetime.now().isoformat(),
        })

    async def notify_order_paid(order_id: str, user_id: str):
        """Notify about successful payment."""
        await _connection_manager.broadcast({
            "type": "order_paid",
            "orderId": order_id,
            "userId": user_id,
            "timestamp": datetime.now().isoformat(),
        })

    # ========================================================================
    # Enhanced APIs with Real-time Sync
    # ========================================================================

    @app.post("/api/admin/skills/{skill_id}/publish-sync")
    async def publish_skill_with_sync(skill_id: str):
        """Publish skill and notify all clients."""
        # Call the existing publish logic (would be implemented)
        # ... publish logic here ...

        # Notify all connected clients
        await notify_skill_updated(skill_id, "published")

        return {"ok": True, "id": skill_id, "status": "published"}

    @app.post("/api/admin/skills/{skill_id}/disable-sync")
    async def disable_skill_with_sync(skill_id: str):
        """Disable skill and notify all clients."""
        # Call the existing disable logic
        # ... disable logic here ...

        # Notify all connected clients
        await notify_skill_updated(skill_id, "disabled")

        return {"ok": True, "id": skill_id, "status": "disabled"}

    @app.delete("/api/admin/skills/{skill_id}/delete-sync")
    async def delete_skill_with_sync(skill_id: str):
        """Delete skill and notify all clients."""
        # Call the existing delete logic
        # ... delete logic here ...

        # Notify all connected clients
        await notify_skill_updated(skill_id, "deleted")

        return {"ok": True, "id": skill_id}

    @app.post("/api/admin/providers/{provider_id}/enable-sync")
    async def enable_provider_with_sync(provider_id: str):
        """Enable provider and notify all clients."""
        from hermes_cli import openhorse_providers
        result = await _db_call(lambda: openhorse_providers.set_provider_enabled(provider_id, True))
        await notify_provider_updated(provider_id, "enabled")
        return result

    @app.post("/api/admin/providers/{provider_id}/disable-sync")
    async def disable_provider_with_sync(provider_id: str):
        """Disable provider and notify all clients."""
        from hermes_cli import openhorse_providers
        result = await _db_call(lambda: openhorse_providers.set_provider_enabled(provider_id, False))
        await notify_provider_updated(provider_id, "disabled")
        return result

    @app.post("/api/recharge/orders/{order_id}/complete")
    async def complete_recharge_order(order_id: str):
        """
        Mark order as paid and update user balance.
        This would be called by payment callback in production.
        """
        from hermes_cli import openhorse_recharge
        result = await _db_call(lambda: openhorse_recharge.complete_order_for_dev(order_id))
        await notify_order_paid(order_id, "")
        return result

    # Store helper functions for external use
    app.state.notify_skill_updated = notify_skill_updated
    app.state.notify_provider_updated = notify_provider_updated
    app.state.notify_balance_updated = notify_balance_updated
    app.state.notify_order_paid = notify_order_paid
