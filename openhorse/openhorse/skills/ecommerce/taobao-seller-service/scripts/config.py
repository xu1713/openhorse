"""Configuration resolution for taobao-seller-service."""
from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from pathlib import Path


DEFAULT_CHROME_PATH = (
    r"C:\Users\Administrator\AppData\Local\Google\Chrome\Application\chrome.exe"
)
DEFAULT_CDP_URL = "http://127.0.0.1:9222"
DEFAULT_EXCEL = Path.home() / "Desktop" / "数据表" / "沫纱数据表.xlsx"


@dataclass
class RunConfig:
    excel_path: Path
    cdp_url: str
    chrome_path: Path
    target_date: str
    chrome_user_data: Path
    state_path: Path
    dry_run: bool = False
    item_limit: int = 0


def _hermes_home() -> Path:
    try:
        from hermes_constants import get_hermes_home

        return Path(get_hermes_home())
    except Exception:
        return Path(os.environ.get("HERMES_HOME", Path.home() / ".hermes"))


def _skill_config(key: str, default: str = "") -> str:
    try:
        from hermes_cli.config import load_config

        cfg = load_config()
        skills = cfg.get("skills") if isinstance(cfg, dict) else {}
        if not isinstance(skills, dict):
            return default
        nested = skills.get("config")
        if not isinstance(nested, dict):
            return default
        val = nested.get(key)
        return str(val).strip() if val is not None else default
    except Exception:
        return default


def resolve_date(raw: str | None) -> str:
    text = (raw or _skill_config("taobao.date", "")).strip()
    if text:
        return text
    return (date.today() - timedelta(days=1)).isoformat()


def resolve_config(
    *,
    excel: str | None = None,
    cdp: str | None = None,
    chrome: str | None = None,
    target_date: str | None = None,
    dry_run: bool = False,
    item_limit: int = 0,
) -> RunConfig:
    home = _hermes_home()
    excel_raw = (excel or _skill_config("taobao.excel_path", "") or str(DEFAULT_EXCEL)).strip()
    cdp_url = (cdp or _skill_config("taobao.cdp_url", "") or os.getenv("BROWSER_CDP_URL", DEFAULT_CDP_URL)).strip()
    chrome_raw = (chrome or _skill_config("taobao.chrome_path", "") or DEFAULT_CHROME_PATH).strip()
    state_dir = home / "taobao-seller-service"
    return RunConfig(
        excel_path=Path(excel_raw).expanduser(),
        cdp_url=cdp_url,
        chrome_path=Path(chrome_raw),
        target_date=resolve_date(target_date),
        chrome_user_data=state_dir / "chrome-profile",
        state_path=state_dir / "run-state.json",
        dry_run=dry_run,
        item_limit=max(0, int(item_limit or 0)),
    )
