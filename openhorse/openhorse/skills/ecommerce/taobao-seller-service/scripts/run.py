#!/usr/bin/env python3
"""Main entry — 千牛/生意参谋本店数据采集."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from _common import load_json, save_json, skill_root  # noqa: E402
from browser_session import close_browser, connect_browser  # noqa: E402
from column_map import col_index_to_letter  # noqa: E402
from config import RunConfig, resolve_config  # noqa: E402
from excel_io import ExcelWorkbook, validate_row_complete  # noqa: E402
from login_guard import check_sycm_login  # noqa: E402
from sycm_fetch import compute_uv, fetch_cart_count, fetch_item_rank, fetch_item_source  # noqa: E402


def _write_mapping(book: ExcelWorkbook, row: int, mapping, source, rank, cart, uv) -> None:
    def put(field: str, value) -> None:
        col = getattr(mapping, field, None)
        if col and value is not None:
            book.write_value(row, col_index_to_letter(col), value)

    put("visitors", rank.visitors)
    put("keyword_visitors", source.keyword_visitors)
    put("keyword_cvr", source.keyword_cvr)
    put("handsearch_visitors", source.handsearch_visitors)
    put("handsearch_cvr", source.handsearch_cvr)
    put("uv", uv)
    put("recommend_visitors", source.recommend_visitors)
    put("recommend_cvr", source.recommend_cvr)
    put("cart_count", cart)
    put("overall_cvr", rank.overall_cvr)

    if mapping.cart_rate:
        d = mapping.visitors and col_index_to_letter(mapping.visitors)
        l = mapping.cart_count and col_index_to_letter(mapping.cart_count)
        m = col_index_to_letter(mapping.cart_rate)
        if d and l:
            book.write_formula(row, m, f"={l}{row}/{d}{row}")


def process_item(page, book, product, mapping, cfg: RunConfig) -> dict:
    item_id = product.item_id
    if cfg.dry_run:
        return {"item_id": item_id, "status": "dry_run"}

    cart = fetch_cart_count(page, item_id, cfg.target_date)
    source = fetch_item_source(page, item_id, cfg.target_date)
    rank = fetch_item_rank(page, item_id, cfg.target_date)
    uv = compute_uv(source)

    _write_mapping(book, product.row_num, mapping, source, rank, cart, uv)
    book.save()

    missing = validate_row_complete(mapping, book, product.row_num)
    status = "ok" if not missing else "partial"
    return {
        "item_id": item_id,
        "name": product.name,
        "status": status,
        "missing": missing,
        "cart": cart,
        "visitors": rank.visitors,
        "uv": uv,
    }


def run(cfg: RunConfig) -> int:
    book = ExcelWorkbook(cfg.excel_path)
    mapping = book.mapping()
    state = load_json(cfg.state_path)
    done = set(state.get("done_item_ids") or [])
    failed = dict(state.get("failed") or {})

    pw = browser = None
    try:
        pw, browser, _ctx, page = connect_browser(
            cfg.cdp_url,
            launch_path=cfg.chrome_path,
            user_data_dir=cfg.chrome_user_data,
        )
        login = check_sycm_login(page)
        if login == "NEED_MANUAL_LOGIN":
            print(
                "NEED_MANUAL_LOGIN: 请在已打开的 Chrome 中手工登录千牛/生意参谋，"
                "完成后重新运行本命令（断点续跑）。"
            )
            return 2
        if login == "UNKNOWN":
            print("WARN: 无法确认登录状态，继续尝试采集…")

        results = []
        count = 0
        for product in book.iter_products():
            if product.item_id in done:
                continue
            if cfg.item_limit and count >= cfg.item_limit:
                break
            count += 1
            print(f"[{count}] {product.item_id} {product.name or product.subtype}")
            try:
                result = process_item(page, book, product, mapping, cfg)
                results.append(result)
                if result.get("status") in {"ok", "partial", "dry_run"}:
                    done.add(product.item_id)
                    state["done_item_ids"] = sorted(done)
                    failed.pop(product.item_id, None)
                else:
                    failed[product.item_id] = result
            except Exception as exc:
                failed[product.item_id] = str(exc)
                print(f"  ERROR: {exc}")
            state["failed"] = failed
            state["last_date"] = cfg.target_date
            save_json(cfg.state_path, state)

        ok = sum(1 for r in results if r.get("status") == "ok")
        partial = sum(1 for r in results if r.get("status") == "partial")
        print(f"Done. ok={ok} partial={partial} failed={len(failed)} date={cfg.target_date}")
        report_path = skill_root() / "templates" / "last-run-report.txt"
        report_path.parent.mkdir(parents=True, exist_ok=True)
        lines = [f"date={cfg.target_date}", f"excel={cfg.excel_path}", f"ok={ok}", f"partial={partial}"]
        for r in results:
            lines.append(str(r))
        report_path.write_text("\n".join(lines), encoding="utf-8")
        return 0 if not failed else 1
    finally:
        if pw and browser:
            close_browser(pw, browser)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="淘宝卖家本店数据采集（生意参谋 → Excel）")
    parser.add_argument("--date", help="采集日期 YYYY-MM-DD（默认昨天或 skills.config.taobao.date）")
    parser.add_argument("--excel", help="Excel 路径")
    parser.add_argument("--cdp", help="CDP URL，默认 http://127.0.0.1:9222")
    parser.add_argument("--chrome", help="Google Chrome 可执行文件路径")
    parser.add_argument("--dry-run", action="store_true", help="只列出待处理商品，不采集")
    parser.add_argument("--limit", type=int, default=0, help="最多处理 N 个商品（0=全部）")
    parser.add_argument("--reset-state", action="store_true", help="清除断点续跑状态")
    args = parser.parse_args(argv)

    cfg = resolve_config(
        excel=args.excel,
        cdp=args.cdp,
        chrome=args.chrome,
        target_date=args.date,
        dry_run=args.dry_run,
        item_limit=args.limit,
    )
    if args.reset_state and cfg.state_path.exists():
        cfg.state_path.unlink()

    if args.dry_run:
        book = ExcelWorkbook(cfg.excel_path)
        for p in book.iter_products():
            print(p.row_num, p.item_id, p.name)
        return 0

    return run(cfg)


if __name__ == "__main__":
    raise SystemExit(main())
