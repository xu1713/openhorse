"""Excel read/write for 沫纱数据表."""
from __future__ import annotations

import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterator, Optional

_SCRIPTS = Path(__file__).resolve().parent
if str(_SCRIPTS) not in sys.path:
    sys.path.insert(0, str(_SCRIPTS))

from column_map import ColumnMapping, build_mapping, col_index_to_letter, detect_pattern


@dataclass
class ProductRow:
    row_num: int
    item_id: str
    subtype: str
    name: str
    pattern: str


class ExcelWorkbook:
    def __init__(self, path: Path):
        self.path = path
        try:
            from openpyxl import load_workbook
        except ImportError as exc:
            raise RuntimeError("Missing openpyxl — run: pip install openpyxl") from exc
        if not path.exists():
            raise FileNotFoundError(f"Excel not found: {path}")
        self._wb = load_workbook(path)
        self.ws = self._wb.active

    def headers(self) -> list[Any]:
        max_col = self.ws.max_column or 26
        return [self.ws.cell(row=1, column=c).value for c in range(1, max_col + 1)]

    def mapping(self) -> ColumnMapping:
        return build_mapping(self.headers())

    def iter_products(self) -> Iterator[ProductRow]:
        row = 2
        while True:
            item_id = self.ws.cell(row=row, column=1).value
            if item_id is None or str(item_id).strip() == "":
                break
            subtype_val = self.ws.cell(row=row, column=2).value
            subtype = "" if subtype_val is None else str(subtype_val).strip()
            name_val = self.ws.cell(row=row, column=3).value
            name = "" if name_val is None else str(name_val).strip()
            pattern = detect_pattern(subtype)
            yield ProductRow(
                row_num=row,
                item_id=str(item_id).strip(),
                subtype=subtype,
                name=name,
                pattern=pattern,
            )
            row += 1

    def write_value(self, row: int, col_letter: str, value: Any) -> None:
        self.ws[f"{col_letter}{row}"] = value

    def write_formula(self, row: int, col_letter: str, formula: str) -> None:
        self.ws[f"{col_letter}{row}"] = formula

    def read_cell(self, row: int, col_letter: str) -> Any:
        return self.ws[f"{col_letter}{row}"].value

    def save(self) -> None:
        self._wb.save(self.path)


def validate_row_complete(mapping: ColumnMapping, book: ExcelWorkbook, row: int) -> list[str]:
    missing: list[str] = []
    for field in ("visitors", "cart_count", "uv"):
        col = getattr(mapping, field, None)
        if not col:
            continue
        letter = col_index_to_letter(col)
        val = book.read_cell(row, letter)
        if val is None or str(val).strip() == "":
            missing.append(field)
    return missing
