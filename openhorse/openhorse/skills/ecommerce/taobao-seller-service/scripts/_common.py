"""Shared helpers for taobao-seller-service scripts."""
from __future__ import annotations

import json
import re
import time
from pathlib import Path
from typing import Any, Optional


def skill_root() -> Path:
    return Path(__file__).resolve().parent.parent


def scripts_dir() -> Path:
    return Path(__file__).resolve().parent


def parse_number(text: str) -> Optional[float]:
    if text is None:
        return None
    raw = str(text).strip().replace(",", "").replace("，", "")
    if not raw or raw in {"-", "--", "—"}:
        return None
    m = re.search(r"-?\d+(?:\.\d+)?", raw)
    if not m:
        return None
    try:
        return float(m.group(0))
    except ValueError:
        return None


def parse_percent(text: str) -> Optional[float]:
    if text is None:
        return None
    raw = str(text).strip().replace(",", "")
    if not raw:
        return None
    if raw.endswith("%"):
        val = parse_number(raw[:-1])
        return val / 100.0 if val is not None else None
    val = parse_number(raw)
    if val is None:
        return None
    if val <= 1:
        return val
    return val / 100.0


def format_percent(value: Optional[float]) -> Optional[str]:
    if value is None:
        return None
    if value <= 1:
        return f"{value * 100:.2f}%"
    return f"{value:.2f}%"


def safe_div(numerator: Optional[float], denominator: Optional[float]) -> Optional[float]:
    if numerator is None or denominator in (None, 0):
        return None
    return numerator / denominator


def load_json(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save_json(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def wait_stable(seconds: float = 1.0) -> None:
    time.sleep(seconds)
