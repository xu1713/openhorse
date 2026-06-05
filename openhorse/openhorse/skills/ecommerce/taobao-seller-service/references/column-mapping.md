# Excel column mapping (沫纱数据表)

Always read row 1 headers with `excel_io.read_headers()` before writing.

## Sheet layout

| Column | Field |
|--------|--------|
| A | 商品 ID（PID / itemId） |
| B | 子类型名（空 = Pattern A） |
| C | 商品名 |
| D+ | 指标列（见下方） |

Data rows start at **row 2**.

## Pattern A — B 列为空（甜甜圈挡帘 / 金鱼风筝）

| Col | Header keywords |
|-----|-----------------|
| D | 访客数 |
| E | 关键词推广 |
| F | 支付转化率 + 关键词 |
| G | 手淘搜索 |
| H | 支付转化率 + 手搜 |
| I | UV值 |
| J | 手淘推荐 |
| K | 支付转化率 + 推荐 |
| L | 加购人数 |
| M | 加购率 |
| V | 支付转化率 + 整体 |

## Pattern B — B 列有商品名（两用托盘）

| Col | Header keywords |
|-----|-----------------|
| D | 总访客 |
| E | 直通车 |
| F | 车转化 |
| G | 手搜 |
| H | 转化 |
| I | UV值 |
| J | 手淘推荐 |
| K | 转化 |
| L | 加购人数 |
| M | 加购率 |
| V | 转化率 / 支付转化率 |

## Derived fields

- **I (UV值)** = 手淘搜索支付金额 ÷ 手淘搜索访客数（脚本写入数值）
- **M (加购率)** = Excel 公式 `=L{row}/D{row}`
