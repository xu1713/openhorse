"""Tests for web-dashboard Weixin QR binding helpers."""
from __future__ import annotations

import asyncio
import sys
from unittest.mock import AsyncMock, patch

import pytest

import gateway.platforms.weixin_qr_web as qr_web


@pytest.fixture(autouse=True)
def _clear_qr_sessions():
    qr_web._SESSIONS.clear()
    yield
    qr_web._SESSIONS.clear()


def test_get_weixin_connection_status_unconfigured(monkeypatch, tmp_path):
    home = tmp_path / ".hermes"
    home.mkdir()
    monkeypatch.setenv("HERMES_HOME", str(home))

    status = qr_web.get_weixin_connection_status()
    assert status["configured"] is False
    assert status["account_id"] == ""


def test_get_weixin_connection_status_configured(monkeypatch, tmp_path):
    from hermes_cli.config import save_env_value

    home = tmp_path / ".hermes"
    home.mkdir()
    monkeypatch.setenv("HERMES_HOME", str(home))
    save_env_value("WEIXIN_ACCOUNT_ID", "wxid_test123456")
    save_env_value("WEIXIN_TOKEN", "secret-token")
    save_env_value("WEIXIN_DM_POLICY", "pairing")

    status = qr_web.get_weixin_connection_status()
    assert status["configured"] is True
    assert status["account_id"].startswith("wxid")
    assert status["dm_policy"] == "pairing"


def test_start_weixin_qr_session_stores_session(monkeypatch, tmp_path):
    home = tmp_path / ".hermes"
    home.mkdir()

    class _FakeSession:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

    async def _run():
        with patch("gateway.platforms.weixin.check_weixin_requirements", return_value=True), patch(
            "gateway.platforms.weixin._api_get",
            new=AsyncMock(
                return_value={
                    "qrcode": "qr-token-abc",
                    "qrcode_img_content": "https://example.com/qr",
                }
            ),
        ), patch(
            "gateway.platforms.weixin_qr_web._qr_png_base64",
            return_value="fakepng",
        ), patch.dict(
            "sys.modules",
            {"aiohttp": type("aiohttp", (), {"ClientSession": lambda **kw: _FakeSession()})},
        ):
            return await qr_web.start_weixin_qr_session(hermes_home=str(home))

    resp = asyncio.run(_run())

    assert resp["session_id"]
    assert resp["scan_url"] == "https://example.com/qr"
    assert resp["qr_image_base64"] == "fakepng"
    assert resp["status"] == "wait"
    assert resp["session_id"] in qr_web._SESSIONS


def test_poll_weixin_qr_session_confirmed(monkeypatch, tmp_path):
    home = tmp_path / ".hermes"
    home.mkdir()
    session_id = "sess-1"
    qr_web._SESSIONS[session_id] = {
        "session_id": session_id,
        "qrcode": "qr-token-abc",
        "scan_url": "https://example.com/qr",
        "base_url": "https://ilinkai.weixin.qq.com",
        "status": "wait",
        "refresh_count": 0,
        "credentials": None,
        "created_at": qr_web.time.time(),
        "hermes_home": str(home),
        "message": "",
    }

    class _FakeSession:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

    async def _run():
        with patch(
            "gateway.platforms.weixin._api_get",
            new=AsyncMock(
                return_value={
                    "status": "confirmed",
                    "ilink_bot_id": "bot-123",
                    "bot_token": "tok-456",
                    "baseurl": "https://ilink.example.com",
                    "ilink_user_id": "wxid_user",
                }
            ),
        ), patch("gateway.platforms.weixin.save_weixin_account") as save_mock, patch.dict(
            "sys.modules",
            {"aiohttp": type("aiohttp", (), {"ClientSession": lambda **kw: _FakeSession()})},
        ):
            view = await qr_web.poll_weixin_qr_session(session_id)
        return view, save_mock

    view, save_mock = asyncio.run(_run())

    assert view["confirmed"] is True
    assert view["account_id"] == "bot-123"
    assert view["user_id"] == "wxid_user"
    save_mock.assert_called_once()


def test_apply_openhorse_weixin_dm_access_sets_open_policy(monkeypatch, tmp_path):
    from hermes_cli.config import get_env_value

    home = tmp_path / ".hermes"
    home.mkdir()
    monkeypatch.setenv("HERMES_HOME", str(home))

    qr_web.apply_openhorse_weixin_dm_access(user_id="wxid_owner")

    assert get_env_value("WEIXIN_DM_POLICY") == "open"
    assert get_env_value("WEIXIN_ALLOW_ALL_USERS") == "true"
    assert get_env_value("WEIXIN_ALLOWED_USERS") == "wxid_owner"
    assert get_env_value("WEIXIN_HOME_CHANNEL") == "wxid_owner"


def test_finalize_weixin_binding_persists_env_and_config(monkeypatch, tmp_path):
    from hermes_cli.config import get_env_value, load_config

    home = tmp_path / ".hermes"
    home.mkdir()
    monkeypatch.setenv("HERMES_HOME", str(home))

    session_id = "sess-finalize"
    qr_web._SESSIONS[session_id] = {
        "session_id": session_id,
        "qrcode": "qr-token",
        "scan_url": "https://example.com/qr",
        "base_url": "https://ilinkai.weixin.qq.com",
        "status": "confirmed",
        "refresh_count": 0,
        "credentials": {
            "account_id": "bot-789",
            "token": "tok-abc",
            "base_url": "https://ilink.example.com",
            "user_id": "wxid_home",
        },
        "created_at": qr_web.time.time(),
        "hermes_home": str(home),
        "message": "",
    }

    result = qr_web.finalize_weixin_binding(session_id)
    assert result["ok"] is True
    assert result["account_id"] == "bot-789"
    assert get_env_value("WEIXIN_ACCOUNT_ID") == "bot-789"
    assert get_env_value("WEIXIN_TOKEN") == "tok-abc"
    assert get_env_value("WEIXIN_HOME_CHANNEL") == "wxid_home"
    assert get_env_value("WEIXIN_ALLOWED_USERS") == "wxid_home"
    assert get_env_value("WEIXIN_DM_POLICY") == "open"
    assert get_env_value("WEIXIN_ALLOW_ALL_USERS") == "true"

    cfg = load_config()
    assert cfg["platforms"]["weixin"]["enabled"] is True
    assert cfg["platforms"]["weixin"]["extra"]["dm_policy"] == "open"
    assert session_id not in qr_web._SESSIONS


def test_finalize_weixin_binding_requires_confirmation(tmp_path):
    session_id = "sess-pending"
    qr_web._SESSIONS[session_id] = {
        "session_id": session_id,
        "qrcode": "qr-token",
        "scan_url": "https://example.com/qr",
        "base_url": "https://ilinkai.weixin.qq.com",
        "status": "wait",
        "refresh_count": 0,
        "credentials": None,
        "created_at": qr_web.time.time(),
        "hermes_home": str(tmp_path),
        "message": "",
    }

    with pytest.raises(RuntimeError, match="not confirmed"):
        qr_web.finalize_weixin_binding(session_id)
