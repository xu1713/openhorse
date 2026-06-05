"""Playwright CDP session for Google Chrome."""
from __future__ import annotations

import socket
import subprocess
import time
import urllib.parse
from pathlib import Path
from typing import Any, Optional


def _cdp_port(cdp_url: str) -> int:
    parsed = urllib.parse.urlparse(cdp_url)
    return parsed.port or 9222


def cdp_reachable(cdp_url: str, timeout: float = 1.5) -> bool:
    try:
        import urllib.request

        host = urllib.parse.urlparse(cdp_url).hostname or "127.0.0.1"
        port = _cdp_port(cdp_url)
        with socket.create_connection((host, port), timeout=timeout):
            pass
        url = cdp_url.rstrip("/") + "/json/version"
        with urllib.request.urlopen(url, timeout=timeout) as resp:
            return resp.status == 200
    except Exception:
        return False


def launch_chrome(chrome_path: Path, cdp_url: str, user_data_dir: Path) -> None:
    if not chrome_path.exists():
        raise FileNotFoundError(
            f"Chrome not found at {chrome_path}. "
            "Set skills.config.taobao.chrome_path in config.yaml."
        )
    port = _cdp_port(cdp_url)
    user_data_dir.mkdir(parents=True, exist_ok=True)
    args = [
        str(chrome_path),
        f"--remote-debugging-port={port}",
        f'--user-data-dir={user_data_dir}',
        "--no-first-run",
        "--no-default-browser-check",
    ]
    subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(30):
        if cdp_reachable(cdp_url, timeout=1.0):
            return
        time.sleep(0.5)
    raise RuntimeError(f"Chrome started but CDP {cdp_url} not reachable after 15s")


def connect_browser(cdp_url: str, *, launch_path: Optional[Path] = None, user_data_dir: Optional[Path] = None):
    try:
        from playwright.sync_api import sync_playwright
    except ImportError as exc:
        raise RuntimeError("Missing playwright — run: pip install playwright && playwright install chromium") from exc

    if not cdp_reachable(cdp_url):
        if launch_path and user_data_dir:
            launch_chrome(launch_path, cdp_url, user_data_dir)
        else:
            raise RuntimeError(
                f"CDP not reachable at {cdp_url}. "
                "Start Chrome with --remote-debugging-port=9222 or pass --launch-chrome."
            )

    pw = sync_playwright().start()
    browser = pw.chromium.connect_over_cdp(cdp_url)
    context = browser.contexts[0] if browser.contexts else browser.new_context()
    page = context.pages[0] if context.pages else context.new_page()
    return pw, browser, context, page


def close_browser(pw: Any, browser: Any) -> None:
    try:
        browser.close()
    except Exception:
        pass
    try:
        pw.stop()
    except Exception:
        pass
