"""OpenHorse post-install defaults (dashboard + WeChat DM policy)."""
from pathlib import Path

import yaml

config_path = Path.home() / ".hermes" / "config.yaml"
cfg: dict = {}
if config_path.exists():
    loaded = yaml.safe_load(config_path.read_text(encoding="utf-8"))
    if isinstance(loaded, dict):
        cfg = loaded

dashboard = cfg.get("dashboard")
if not isinstance(dashboard, dict):
    dashboard = {}
cfg["dashboard"] = dashboard
dashboard["show_token_analytics"] = True
dashboard.setdefault("theme", "openhorse-light")

platforms = cfg.get("platforms")
if not isinstance(platforms, dict):
    platforms = {}
cfg["platforms"] = platforms
weixin = platforms.get("weixin")
if not isinstance(weixin, dict):
    weixin = {}
    platforms["weixin"] = weixin
extra = weixin.get("extra")
if not isinstance(extra, dict):
    extra = {}
    weixin["extra"] = extra
extra.setdefault("dm_policy", "open")

config_path.parent.mkdir(parents=True, exist_ok=True)
config_path.write_text(
    yaml.dump(cfg, allow_unicode=True, default_flow_style=False, sort_keys=False),
    encoding="utf-8",
)
print("dashboard.show_token_analytics enabled")

# WeChat: open DMs after QR bind (no pairing approval step).
import sys

_root = Path(__file__).resolve().parents[1]
if str(_root) not in sys.path:
    sys.path.insert(0, str(_root))
try:
    from gateway.platforms.weixin_qr_web import apply_openhorse_weixin_dm_access

    apply_openhorse_weixin_dm_access()
    print("WeChat DM defaults applied (open, no pairing)")
except Exception as exc:
    print(f"WeChat DM defaults skipped: {exc}")
