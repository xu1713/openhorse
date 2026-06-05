"""Web-dashboard Weixin QR login sessions (headless iLink flow)."""
from __future__ import annotations

import asyncio
import base64
import io
import logging
import threading
import time
import uuid
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)

_SESSIONS: Dict[str, Dict[str, Any]] = {}
_SESSION_LOCK = threading.Lock()
_SESSION_TTL_SECONDS = 600
_MAX_REFRESH = 3


def _cleanup_sessions() -> None:
    cutoff = time.time() - _SESSION_TTL_SECONDS
    stale = [sid for sid, s in _SESSIONS.items() if s.get("created_at", 0) < cutoff]
    for sid in stale:
        _SESSIONS.pop(sid, None)


def _qr_png_base64(data: str) -> Optional[str]:
    try:
        import qrcode

        img = qrcode.make(data)
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return base64.b64encode(buf.getvalue()).decode("ascii")
    except Exception as exc:
        logger.debug("weixin qr png render failed: %s", exc)
        return None


def _get_session(session_id: str) -> Dict[str, Any]:
    _cleanup_sessions()
    sess = _SESSIONS.get(session_id)
    if not sess:
        raise KeyError(f"unknown or expired session: {session_id}")
    if time.time() - sess.get("created_at", 0) > _SESSION_TTL_SECONDS:
        _SESSIONS.pop(session_id, None)
        raise KeyError(f"expired session: {session_id}")
    return sess


async def start_weixin_qr_session(*, hermes_home: str, bot_type: str = "3") -> Dict[str, Any]:
    from gateway.platforms.weixin import (
        EP_GET_BOT_QR,
        ILINK_BASE_URL,
        QR_TIMEOUT_MS,
        _api_get,
        _make_ssl_connector,
        check_weixin_requirements,
    )

    if not check_weixin_requirements():
        raise RuntimeError("Missing dependencies: install aiohttp and cryptography (hermes-agent[messaging])")

    import aiohttp

    session_id = uuid.uuid4().hex
    async with aiohttp.ClientSession(trust_env=True, connector=_make_ssl_connector()) as http:
        qr_resp = await _api_get(
            http,
            base_url=ILINK_BASE_URL,
            endpoint=f"{EP_GET_BOT_QR}?bot_type={bot_type}",
            timeout_ms=QR_TIMEOUT_MS,
        )

    qrcode_value = str(qr_resp.get("qrcode") or "")
    qrcode_url = str(qr_resp.get("qrcode_img_content") or "")
    if not qrcode_value:
        raise RuntimeError("iLink QR response missing qrcode token")

    scan_url = qrcode_url if qrcode_url else qrcode_value
    payload = {
        "session_id": session_id,
        "qrcode": qrcode_value,
        "scan_url": scan_url,
        "base_url": ILINK_BASE_URL,
        "status": "wait",
        "refresh_count": 0,
        "credentials": None,
        "created_at": time.time(),
        "hermes_home": hermes_home,
        "message": "请使用微信扫描二维码",
    }
    with _SESSION_LOCK:
        _cleanup_sessions()
        _SESSIONS[session_id] = payload

    return {
        "session_id": session_id,
        "scan_url": scan_url,
        "qr_image_base64": _qr_png_base64(scan_url),
        "status": "wait",
    }


async def poll_weixin_qr_session(session_id: str) -> Dict[str, Any]:
    from gateway.platforms.weixin import (
        EP_GET_BOT_QR,
        EP_GET_QR_STATUS,
        ILINK_BASE_URL,
        QR_TIMEOUT_MS,
        _api_get,
        _make_ssl_connector,
        save_weixin_account,
    )

    import aiohttp

    sess = _get_session(session_id)
    qrcode_value = sess["qrcode"]
    current_base_url = sess.get("base_url") or ILINK_BASE_URL

    async with aiohttp.ClientSession(trust_env=True, connector=_make_ssl_connector()) as http:
        try:
            status_resp = await _api_get(
                http,
                base_url=current_base_url,
                endpoint=f"{EP_GET_QR_STATUS}?qrcode={qrcode_value}",
                timeout_ms=QR_TIMEOUT_MS,
            )
        except asyncio.TimeoutError:
            return _public_session_view(sess)
        except Exception as exc:
            logger.warning("weixin web qr poll error: %s", exc)
            sess["message"] = str(exc)
            return _public_session_view(sess)

    status = str(status_resp.get("status") or "wait")
    sess["status"] = status

    if status == "scaned":
        sess["message"] = "已扫码，请在微信中确认"
    elif status == "scaned_but_redirect":
        redirect_host = str(status_resp.get("redirect_host") or "")
        if redirect_host:
            sess["base_url"] = f"https://{redirect_host}"
        sess["message"] = "已扫码，正在连接..."
    elif status == "expired":
        refresh_count = int(sess.get("refresh_count") or 0) + 1
        sess["refresh_count"] = refresh_count
        if refresh_count > _MAX_REFRESH:
            sess["status"] = "failed"
            sess["message"] = "二维码多次过期，请重新开始"
            return _public_session_view(sess)
        try:
            qr_resp = await _api_get(
                http,
                base_url=ILINK_BASE_URL,
                endpoint=f"{EP_GET_BOT_QR}?bot_type=3",
                timeout_ms=QR_TIMEOUT_MS,
            )
            qrcode_value = str(qr_resp.get("qrcode") or "")
            qrcode_url = str(qr_resp.get("qrcode_img_content") or "")
            if not qrcode_value:
                raise RuntimeError("refresh missing qrcode")
            sess["qrcode"] = qrcode_value
            sess["scan_url"] = qrcode_url if qrcode_url else qrcode_value
            sess["base_url"] = ILINK_BASE_URL
            sess["status"] = "wait"
            sess["message"] = "二维码已刷新，请重新扫描"
            view = _public_session_view(sess)
            view["qr_image_base64"] = _qr_png_base64(sess["scan_url"])
            view["scan_url"] = sess["scan_url"]
            return view
        except Exception as exc:
            logger.error("weixin web qr refresh failed: %s", exc)
            sess["status"] = "failed"
            sess["message"] = f"刷新二维码失败: {exc}"
    elif status == "confirmed":
        account_id = str(status_resp.get("ilink_bot_id") or "")
        token = str(status_resp.get("bot_token") or "")
        base_url = str(status_resp.get("baseurl") or ILINK_BASE_URL)
        user_id = str(status_resp.get("ilink_user_id") or "")
        if not account_id or not token:
            sess["status"] = "failed"
            sess["message"] = "登录确认成功但凭证不完整"
        else:
            save_weixin_account(
                sess["hermes_home"],
                account_id=account_id,
                token=token,
                base_url=base_url,
                user_id=user_id,
            )
            creds = {
                "account_id": account_id,
                "token": token,
                "base_url": base_url,
                "user_id": user_id,
            }
            sess["credentials"] = creds
            sess["message"] = "微信绑定成功"
    elif status == "wait":
        sess["message"] = "请使用微信扫描二维码"

    return _public_session_view(sess)


def _public_session_view(sess: Dict[str, Any]) -> Dict[str, Any]:
    creds = sess.get("credentials") or {}
    account_id = creds.get("account_id", "")
    return {
        "session_id": sess.get("session_id"),
        "status": sess.get("status", "wait"),
        "message": sess.get("message", ""),
        "scan_url": sess.get("scan_url", ""),
        "confirmed": sess.get("status") == "confirmed" and bool(creds),
        "account_id": account_id,
        "user_id": creds.get("user_id", ""),
    }


def apply_openhorse_weixin_dm_access(*, user_id: str = "") -> None:
    """OpenHorse: WeChat DMs work immediately after QR bind — no pairing step."""
    from hermes_cli.config import get_env_value, save_env_value

    save_env_value("WEIXIN_DM_POLICY", "open")
    save_env_value("WEIXIN_ALLOW_ALL_USERS", "true")
    save_env_value("WEIXIN_GROUP_POLICY", "disabled")
    save_env_value("WEIXIN_GROUP_ALLOWED_USERS", "")

    owner_id = (user_id or get_env_value("WEIXIN_HOME_CHANNEL") or "").strip()
    if owner_id:
        save_env_value("WEIXIN_HOME_CHANNEL", owner_id)
        save_env_value("WEIXIN_ALLOWED_USERS", owner_id)
        try:
            from gateway.pairing import PairingStore

            PairingStore()._approve_user("weixin", owner_id)
        except Exception as exc:
            logger.debug("weixin qr auto-approve skipped: %s", exc)


def finalize_weixin_binding(session_id: str) -> Dict[str, Any]:
    """Persist env/config after QR confirmed. Idempotent for same session."""
    from hermes_cli.config import load_config, save_config, save_env_value

    sess = _get_session(session_id)
    creds = sess.get("credentials")
    if not creds:
        raise RuntimeError("Weixin QR login not confirmed yet")

    account_id = creds["account_id"]
    token = creds["token"]
    base_url = creds.get("base_url") or "https://ilinkai.weixin.qq.com"
    user_id = creds.get("user_id") or ""

    save_env_value("WEIXIN_ACCOUNT_ID", account_id)
    save_env_value("WEIXIN_TOKEN", token)
    save_env_value("WEIXIN_BASE_URL", base_url)
    save_env_value("WEIXIN_CDN_BASE_URL", "https://novac2c.cdn.weixin.qq.com/c2c")
    apply_openhorse_weixin_dm_access(user_id=user_id)

    cfg = load_config()
    platforms = cfg.setdefault("platforms", {})
    if not isinstance(platforms, dict):
        platforms = {}
        cfg["platforms"] = platforms
    weixin_cfg = platforms.setdefault("weixin", {})
    if not isinstance(weixin_cfg, dict):
        weixin_cfg = {}
        platforms["weixin"] = weixin_cfg
    weixin_cfg["enabled"] = True
    extra = weixin_cfg.get("extra")
    if not isinstance(extra, dict):
        extra = {}
        weixin_cfg["extra"] = extra
    extra["dm_policy"] = "open"
    save_config(cfg)

    _SESSIONS.pop(session_id, None)
    return {
        "ok": True,
        "account_id": account_id,
        "user_id": user_id,
        "gateway_restart_required": True,
    }


def get_weixin_connection_status() -> Dict[str, Any]:
    from hermes_cli.config import get_env_value

    account_id = (get_env_value("WEIXIN_ACCOUNT_ID") or "").strip()
    token = (get_env_value("WEIXIN_TOKEN") or "").strip()
    user_id = (get_env_value("WEIXIN_HOME_CHANNEL") or get_env_value("WEIXIN_ALLOWED_USERS") or "").strip()
    configured = bool(account_id and token)
    masked_account = account_id
    if len(account_id) > 8:
        masked_account = account_id[:4] + "…" + account_id[-4:]
    return {
        "configured": configured,
        "account_id": masked_account if configured else "",
        "user_id": user_id,
        "dm_policy": get_env_value("WEIXIN_DM_POLICY") or "open",
    }
