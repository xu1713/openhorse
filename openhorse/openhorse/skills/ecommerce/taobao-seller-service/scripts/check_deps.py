#!/usr/bin/env python3
"""Check optional dependencies for taobao-seller-service."""
from __future__ import annotations

import importlib
import sys


def check() -> dict:
    missing = []
    for pkg in ("playwright", "openpyxl"):
        try:
            importlib.import_module(pkg)
        except ImportError:
            missing.append(pkg)
    ok = not missing
    install = []
    if "playwright" in missing:
        install.append("pip install playwright && playwright install chromium")
    if "openpyxl" in missing:
        install.append("pip install openpyxl")
    return {"ok": ok, "missing": missing, "install": install}


def main() -> int:
    result = check()
    if result["ok"]:
        print("OK: playwright and openpyxl installed")
        return 0
    print("Missing:", ", ".join(result["missing"]))
    for line in result["install"]:
        print(" ", line)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
