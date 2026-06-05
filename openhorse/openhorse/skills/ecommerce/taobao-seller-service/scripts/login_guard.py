"""Detect 千牛/生意参谋 login state."""
from __future__ import annotations

LOGIN_HOST_MARKERS = ("login.taobao.com", "login.tmall.com", "passport.taobao.com")
SYCM_OK_MARKERS = ("sycm.taobao.com", "myseller.taobao.com")


def check_sycm_login(page) -> str:
    """Return OK | NEED_MANUAL_LOGIN | UNKNOWN."""
    try:
        page.goto("https://sycm.taobao.com/", wait_until="domcontentloaded", timeout=60000)
    except Exception:
        pass

    url = (page.url or "").lower()
    if any(marker in url for marker in LOGIN_HOST_MARKERS):
        return "NEED_MANUAL_LOGIN"

    body = ""
    try:
        body = page.inner_text("body", timeout=10000)
    except Exception:
        body = ""

    login_hints = ("请登录", "登录", "扫码登录", "密码登录")
    if any(h in body for h in login_hints) and "生意参谋" not in body:
        return "NEED_MANUAL_LOGIN"

    if any(marker in url for marker in SYCM_OK_MARKERS):
        return "OK"

    if "生意参谋" in body or "数据" in body:
        return "OK"

    return "UNKNOWN"
