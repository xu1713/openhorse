"""Map header row to logical columns for Pattern A / B."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Optional


@dataclass
class ColumnMapping:
    pattern: str
    visitors: Optional[int] = None
    keyword_visitors: Optional[int] = None
    keyword_cvr: Optional[int] = None
    handsearch_visitors: Optional[int] = None
    handsearch_cvr: Optional[int] = None
    uv: Optional[int] = None
    recommend_visitors: Optional[int] = None
    recommend_cvr: Optional[int] = None
    cart_count: Optional[int] = None
    cart_rate: Optional[int] = None
    overall_cvr: Optional[int] = None


PATTERN_A = "A"
PATTERN_B = "B"


def detect_pattern(subtype: str) -> str:
    return PATTERN_B if subtype.strip() else PATTERN_A


def col_index_to_letter(index: int) -> str:
    """1-based column index → Excel letter."""
    result = ""
    n = index
    while n > 0:
        n, rem = divmod(n - 1, 26)
        result = chr(65 + rem) + result
    return result


def _norm_header(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip().replace("\n", "").replace(" ", "")


def _find_col(headers: list[Any], *keywords: str, exclude: tuple[str, ...] = ()) -> Optional[int]:
    for idx, raw in enumerate(headers, start=1):
        h = _norm_header(raw)
        if not h:
            continue
        if any(ex in h for ex in exclude):
            continue
        if all(k in h for k in keywords):
            return idx
    return None


def build_mapping(headers: list[Any]) -> ColumnMapping:
    """Resolve columns from row-1 headers (works for Pattern A and B)."""
    visitors = _find_col(headers, "访客") or _find_col(headers, "总访客")
    keyword_visitors = _find_col(headers, "关键词") or _find_col(headers, "直通车")
    keyword_cvr = _find_col(headers, "关键词", "转化") or _find_col(headers, "车转化")
    handsearch_visitors = _find_col(headers, "手淘搜索") or _find_col(headers, "手搜")
    handsearch_cvr = _find_col(headers, "手搜", "转化") or _find_col(
        headers, "支付转化率", exclude=("关键词", "推荐", "整体")
    )
    uv = _find_col(headers, "UV")
    recommend_visitors = _find_col(headers, "手淘推荐") or _find_col(headers, "推荐")
    recommend_cvr = _find_col(headers, "推荐", "转化") or _find_col(headers, "支付转化率", "推荐")
    cart_count = _find_col(headers, "加购人数") or _find_col(headers, "加购")
    cart_rate = _find_col(headers, "加购率")
    overall_cvr = _find_col(headers, "整体", "转化") or _find_col(headers, "支付转化率", "整体")
    if overall_cvr is None:
        overall_cvr = _find_col(headers, "转化率")

    pattern = PATTERN_A
    if keyword_visitors and _norm_header(headers[keyword_visitors - 1]).find("直通车") >= 0:
        pattern = PATTERN_B

    return ColumnMapping(
        pattern=pattern,
        visitors=visitors,
        keyword_visitors=keyword_visitors,
        keyword_cvr=keyword_cvr,
        handsearch_visitors=handsearch_visitors,
        handsearch_cvr=handsearch_cvr,
        uv=uv,
        recommend_visitors=recommend_visitors,
        recommend_cvr=recommend_cvr,
        cart_count=cart_count,
        cart_rate=cart_rate,
        overall_cvr=overall_cvr,
    )
