"""CLI entry: apply OpenHorse WeChat DM defaults."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from gateway.platforms.weixin_qr_web import apply_openhorse_weixin_dm_access  # noqa: E402


def main() -> None:
    from hermes_cli.config import get_env_value

    apply_openhorse_weixin_dm_access()
    if (get_env_value("WEIXIN_TOKEN") or "").strip():
        print("WeChat DM access: open (no pairing required)")
    else:
        print("WeChat DM defaults preconfigured for QR bind")


if __name__ == "__main__":
    main()
