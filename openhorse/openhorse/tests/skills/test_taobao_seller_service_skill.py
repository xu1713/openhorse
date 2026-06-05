from __future__ import annotations

import importlib.util
import re
import sys
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

SKILL_ROOT = (
    Path(__file__).resolve().parents[2]
    / "skills"
    / "ecommerce"
    / "taobao-seller-service"
)
SCRIPTS = SKILL_ROOT / "scripts"
SKILL_MD = SKILL_ROOT / "SKILL.md"


def load_module(name: str, filename: str):
    path = SCRIPTS / filename
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def test_skill_frontmatter_valid():
    text = SKILL_MD.read_text(encoding="utf-8")
    assert text.startswith("---")
    m = re.search(r"\n---\s*\n", text[3:])
    assert m
    import yaml

    fm = yaml.safe_load(text[3 : m.start() + 3])
    assert fm["name"] == "taobao-seller-service"
    assert len(fm["description"]) <= 60
    assert fm["description"].endswith("。")
    body = text[m.end() + 3 :].strip()
    assert len(body) > 100


def test_detect_pattern():
    col = load_module("tb_col", "column_map.py")
    assert col.detect_pattern("") == "A"
    assert col.detect_pattern("两用托盘") == "B"


def test_build_mapping_pattern_a():
    col = load_module("tb_col2", "column_map.py")
    headers = [
        "商品ID",
        "",
        "商品名",
        "访客数",
        "关键词推广(访客数)",
        "支付转化率(关键词)",
        "手淘搜索(访客数)",
        "支付转化率(手搜)",
        "UV值",
        "手淘推荐(访客数)",
        "支付转化率(推荐)",
        "加购人数",
        "加购率",
    ] + [None] * 10 + ["支付转化率(整体)"]
    mapping = col.build_mapping(headers)
    assert mapping.visitors == 4
    assert mapping.cart_count == 12
    assert mapping.uv == 9


def test_parse_numbers():
    common = load_module("tb_common", "_common.py")
    assert common.parse_number("1,234") == 1234.0
    assert common.parse_percent("12.5%") == 0.125
    assert common.safe_div(100.0, 50.0) == 2.0


def test_resolve_config_defaults(tmp_path, monkeypatch):
    monkeypatch.setenv("HERMES_HOME", str(tmp_path / ".hermes"))
    cfg_mod = load_module("tb_cfg", "config.py")
    cfg = cfg_mod.resolve_config()
    assert "Chrome" in str(cfg.chrome_path) or "chrome.exe" in str(cfg.chrome_path).lower()
    assert cfg.cdp_url == "http://127.0.0.1:9222"


def test_excel_iter_products(tmp_path):
    openpyxl = pytest.importorskip("openpyxl")
    col = load_module("tb_col3", "column_map.py")
    excel = load_module("tb_excel", "excel_io.py")

    xlsx = tmp_path / "book.xlsx"
    wb = openpyxl.Workbook()
    ws = wb.active
    ws["A1"] = "商品ID"
    ws["C1"] = "商品名"
    ws["D1"] = "访客数"
    ws["L1"] = "加购人数"
    ws["A2"] = "123456"
    ws["C2"] = "测试商品"
    ws["A3"] = "789"
    ws["C3"] = "第二个"
    wb.save(xlsx)

    book = excel.ExcelWorkbook(xlsx)
    rows = list(book.iter_products())
    assert len(rows) == 2
    assert rows[0].item_id == "123456"
    assert rows[0].pattern == col.PATTERN_A


def test_check_deps_structure():
    deps = load_module("tb_deps", "check_deps.py")
    result = deps.check()
    assert "ok" in result
    assert "missing" in result


def test_login_guard_need_manual():
    login = load_module("tb_login", "login_guard.py")
    page = MagicMock()
    page.url = "https://login.taobao.com/member/login.jhtml"
    page.inner_text.return_value = "请登录"
    assert login.check_sycm_login(page) == "NEED_MANUAL_LOGIN"


def test_compute_uv():
    sycm = load_module("tb_sycm", "sycm_fetch.py")
    src = sycm.SourceMetrics(handsearch_pay=500.0, handsearch_visitors=100.0)
    assert sycm.compute_uv(src) == 5.0


def test_run_dry_run(tmp_path, monkeypatch):
    openpyxl = pytest.importorskip("openpyxl")
    monkeypatch.setenv("HERMES_HOME", str(tmp_path / ".hermes"))
    xlsx = tmp_path / "data.xlsx"
    wb = openpyxl.Workbook()
    ws = wb.active
    ws["A1"] = "ID"
    ws["A2"] = "111"
    wb.save(xlsx)

    run_mod = load_module("tb_run", "run.py")
    cfg_mod = load_module("tb_cfg2", "config.py")
    cfg = cfg_mod.resolve_config(excel=str(xlsx))
    cfg.dry_run = True

    with patch.object(run_mod, "resolve_config", return_value=cfg):
        code = run_mod.main(["--dry-run", "--excel", str(xlsx)])
    assert code == 0
