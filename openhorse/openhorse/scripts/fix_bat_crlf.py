#!/usr/bin/env python3
"""Ensure all Windows batch files use CRLF line endings."""
from __future__ import annotations

import sys
from pathlib import Path


def fix_file(path: Path) -> bool:
    text = path.read_text(encoding="utf-8")
    normalized = text.replace("\r\n", "\n").replace("\r", "\n")
    if not normalized.endswith("\n"):
        normalized += "\n"
    crlf = normalized.replace("\n", "\r\n")
    if path.read_bytes() == crlf.encode("utf-8"):
        return False
    path.write_bytes(crlf.encode("utf-8"))
    return True


def main() -> int:
    root = Path(__file__).resolve().parents[1]
    changed = 0
    for path in sorted(root.glob("*.bat")):
        if fix_file(path):
            print(f"fixed CRLF: {path.name}")
            changed += 1
        else:
            print(f"ok CRLF: {path.name}")
    return 0 if changed >= 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
