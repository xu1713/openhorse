"""Fetch metrics from 生意参谋 (SYCM) pages."""
from __future__ import annotations

import re
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

_SCRIPTS = Path(__file__).resolve().parent
if str(_SCRIPTS) not in sys.path:
    sys.path.insert(0, str(_SCRIPTS))

from _common import parse_number, parse_percent, safe_div, wait_stable


@dataclass
class SourceMetrics:
    keyword_visitors: Optional[float] = None
    keyword_cvr: Optional[float] = None
    keyword_pay: Optional[float] = None
    handsearch_visitors: Optional[float] = None
    handsearch_cvr: Optional[float] = None
    handsearch_pay: Optional[float] = None
    recommend_visitors: Optional[float] = None
    recommend_cvr: Optional[float] = None
    recommend_pay: Optional[float] = None


@dataclass
class RankMetrics:
    visitors: Optional[float] = None
    overall_cvr: Optional[float] = None


def _click_text(page, text: str, timeout: float = 8000) -> bool:
    for locator in (
        page.get_by_text(text, exact=True),
        page.get_by_text(text),
        page.locator(f"text={text}"),
    ):
        try:
            if locator.count() > 0:
                locator.first.click(timeout=timeout)
                wait_stable(0.8)
                return True
        except Exception:
            continue
    return False


def _click_day_tab(page) -> None:
    _click_text(page, "日")


def _nudge_date_forward(page) -> None:
    selectors = [
        ".anticon-angle-right",
        "[class*='angle-right']",
        "button[aria-label='next']",
    ]
    for sel in selectors:
        try:
            loc = page.locator(sel)
            if loc.count() > 0:
                loc.first.click(timeout=3000)
                wait_stable(0.5)
                return
        except Exception:
            continue


def _extract_label_number(page, label: str) -> Optional[float]:
    try:
        body = page.inner_text("body", timeout=15000)
    except Exception:
        return None
    patterns = [
        rf"{re.escape(label)}[^\d]{{0,20}}([\d,]+(?:\.\d+)?)",
        rf"{re.escape(label)}[\s\S]{{0,40}}?([\d,]+(?:\.\d+)?)",
    ]
    for pat in patterns:
        m = re.search(pat, body)
        if m:
            return parse_number(m.group(1))
    return None


def fetch_cart_count(page, item_id: str, target_date: str) -> Optional[float]:
    url = (
        "https://sycm.taobao.com/cc/item_archives"
        f"?activeKey=sale&dateRange={target_date}|{target_date}"
        f"&dateType=day&itemId={item_id}"
    )
    page.goto(url, wait_until="domcontentloaded", timeout=90000)
    wait_stable(1.5)
    _click_day_tab(page)
    _nudge_date_forward(page)
    wait_stable(1.0)
    for label in ("商品加购人数", "加购人数", "加购"):
        val = _extract_label_number(page, label)
        if val is not None:
            return val
    return None


def _parse_source_table(page) -> SourceMetrics:
    metrics = SourceMetrics()
    try:
        rows = page.locator("table tr")
        count = rows.count()
    except Exception:
        count = 0

    def assign_row(name: str, row_text: str) -> None:
        nums = [parse_number(x) for x in re.findall(r"[\d,]+(?:\.\d+)?", row_text)]
        pcts = [parse_percent(x) for x in re.findall(r"[\d.]+%", row_text)]
        visitors = nums[0] if nums else None
        pay = nums[1] if len(nums) > 1 else None
        cvr = pcts[0] if pcts else None
        if "关键词" in name:
            metrics.keyword_visitors = visitors
            metrics.keyword_pay = pay
            metrics.keyword_cvr = cvr
        elif "手淘搜索" in name or name.strip() == "手搜":
            metrics.handsearch_visitors = visitors
            metrics.handsearch_pay = pay
            metrics.handsearch_cvr = cvr
        elif "手淘推荐" in name or "推荐" in name:
            metrics.recommend_visitors = visitors
            metrics.recommend_pay = pay
            metrics.recommend_cvr = cvr

    for i in range(count):
        try:
            text = rows.nth(i).inner_text(timeout=2000)
        except Exception:
            continue
        if "关键词" in text:
            assign_row("关键词", text)
        elif "手淘搜索" in text:
            assign_row("手淘搜索", text)
        elif "手淘推荐" in text:
            assign_row("手淘推荐", text)

    if metrics.keyword_visitors is None:
        body = page.inner_text("body", timeout=10000)
        for name in ("关键词推广", "关键词"):
            if name in body:
                assign_row("关键词", body)
                break
    return metrics


def fetch_item_source(page, item_id: str, target_date: str) -> SourceMetrics:
    url = (
        "https://sycm.taobao.com/flow/monitor/itemsource"
        f"?dateRange={target_date}|{target_date}&dateType=day&selfItemId={item_id}"
    )
    page.goto(url, wait_until="domcontentloaded", timeout=90000)
    wait_stable(1.5)
    _click_text(page, "返回旧版")
    _click_text(page, "支付金额")
    wait_stable(1.2)
    return _parse_source_table(page)


def fetch_item_rank(page, item_id: str, target_date: str) -> RankMetrics:
    url = (
        "https://sycm.taobao.com/flow/monitor/itemrank"
        f"?dateRange={target_date}|{target_date}&dateType=day"
    )
    page.goto(url, wait_until="domcontentloaded", timeout=90000)
    wait_stable(1.5)

    metrics = RankMetrics()
    try:
        body = page.inner_text("body", timeout=15000)
    except Exception:
        return metrics

    if item_id not in body:
        for _ in range(5):
            try:
                page.mouse.wheel(0, 1200)
            except Exception:
                break
            wait_stable(0.6)
            try:
                body = page.inner_text("body", timeout=10000)
            except Exception:
                break
            if item_id in body:
                break

    chunk = body
    idx = body.find(item_id)
    if idx >= 0:
        chunk = body[max(0, idx - 80) : idx + 200]

    nums = [parse_number(x) for x in re.findall(r"[\d,]+(?:\.\d+)?", chunk)]
    pcts = [parse_percent(x) for x in re.findall(r"[\d.]+%", chunk)]
    if nums:
        metrics.visitors = nums[0]
    if pcts:
        metrics.overall_cvr = pcts[0]
    return metrics


def compute_uv(source: SourceMetrics) -> Optional[float]:
    return safe_div(source.handsearch_pay, source.handsearch_visitors)
