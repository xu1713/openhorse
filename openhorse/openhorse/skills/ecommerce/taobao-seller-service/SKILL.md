---
name: taobao-seller-service
description: 千牛本店数据采集，自动写入 Excel 表格。
version: 1.0.0
author: OpenHorse
license: MIT
platforms: [windows]
prerequisites:
  commands: [python]
metadata:
  hermes:
    tags: [taobao, qianniu, sycm, ecommerce, excel, seller]
    category: ecommerce
    related_skills: []
    requires_toolsets: [terminal, file]
    config:
      - key: taobao.excel_path
        description: 卖家数据 Excel 完整路径
        default: "~/Desktop/数据表/沫纱数据表.xlsx"
        prompt: Excel 数据表路径（含文件名）
      - key: taobao.cdp_url
        description: Google Chrome CDP 调试地址
        default: "http://127.0.0.1:9222"
        prompt: CDP URL（Chrome 远程调试）
      - key: taobao.chrome_path
        description: Google Chrome 可执行文件
        default: "C:\\Users\\Administrator\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe"
        prompt: Chrome chrome.exe 路径
      - key: taobao.date
        description: 采集日期 YYYY-MM-DD，留空则昨天
        default: ""
        prompt: 采集日期（留空=昨天）
---

# 淘宝卖家本店数据 Skill

自动连接 **Google Chrome（CDP）** 登录的千牛/生意参谋，按 Excel 表头写入访客、来源、加购、UV、转化率等指标。Cookie 失效时停在登录页等待手工登录，登录后重新执行即可断点续跑。

## When to Use

用户说以下任一触发词时加载本技能：

- 「制作淘宝卖家数据」
- 「做本店的数据」
- 「本店数据」
- `/taobao-seller-service`

**不要**用 `browser_navigate` 逐步点页面代替脚本（除非脚本返回 `NEED_MANUAL_LOGIN` 后用户已手工登录，仅需重跑脚本）。

## Prerequisites

1. **依赖**（首次执行前）：

```bash
python skills/ecommerce/taobao-seller-service/scripts/check_deps.py
pip install playwright openpyxl
playwright install chromium
```

2. **Google Chrome** 默认路径：`C:\Users\Administrator\AppData\Local\Google\Chrome\Application\chrome.exe`（可在 `config.yaml` → `skills.config.taobao.chrome_path` 修改）。

3. **启动浏览器（保留 Cookie）** — 二选一：

```bat
"C:\Users\Administrator\AppData\Local\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222
```

或让脚本自动启动（Cookie 存在 `~/.hermes/taobao-seller-service/chrome-profile/`）。

4. **Excel**：默认 `桌面\数据表\沫纱数据表.xlsx`；A 列=商品 ID，C 列=商品名，**第 2 行起**为数据。列映射见 [references/column-mapping.md](references/column-mapping.md)。

5. **配置**（可选，`~/.hermes/config.yaml`）：

```yaml
skills:
  config:
    taobao.excel_path: "C:/Users/你/Desktop/数据表/沫纱数据表.xlsx"
    taobao.cdp_url: "http://127.0.0.1:9222"
    taobao.chrome_path: "C:\\Users\\Administrator\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe"
    taobao.date: "2026-05-25"
```

## How to Run

**唯一标准入口**（用 `terminal` 工具执行）：

```bash
python skills/ecommerce/taobao-seller-service/scripts/run.py --date 2026-05-25
```

常用参数：

| 参数 | 说明 |
|------|------|
| `--excel PATH` | 覆盖 Excel 路径 |
| `--cdp URL` | 覆盖 CDP 地址 |
| `--chrome PATH` | 覆盖 Chrome 路径 |
| `--limit N` | 只处理前 N 个商品（调试） |
| `--dry-run` | 只列出待处理商品 ID |
| `--reset-state` | 清除断点，全量重跑 |

工作目录：OpenHorse 安装根目录（含 `skills/` 文件夹）。

## Quick Reference

| 步骤 | 页面 | 写入列 |
|------|------|--------|
| 商品360 | `item_archives` | L 加购人数 |
| 商品来源 | `itemsource` | E–K 来源访客/转化 |
| 来源排行 | `itemrank` | D 访客、V 整体转化 |
| 计算 UV | 手搜支付÷手搜访客 | I |
| 加购率 | 公式 | M `=L{row}/D{row}` |

## Procedure

1. 运行 `check_deps.py`；缺依赖则 `pip install`。
2. 确认 Chrome 已开且 CDP 9222 可连（或脚本自动启动）。
3. 执行 `run.py`（带 `--date` 或依赖 config 默认昨天）。
4. 若输出 **`NEED_MANUAL_LOGIN`**：通知用户在浏览器中手工登录，**不要关浏览器**，然后**再次执行同一条** `run.py`（已完成的商品会跳过）。
5. 完成后读取 `templates/last-run-report.txt` 与终端摘要；抽查 Excel 若干行。

## Pitfalls

1. **不要用 agent-browser 无头模式** — 本流程依赖 Chrome + CDP，Cookie 登录。
2. **表头变化** — 脚本按第 1 行表头匹配列；改表头后核对 [column-mapping.md](references/column-mapping.md)。
3. **Pattern A/B** — B 列为空为甜甜圈/金鱼风筝；B 列有名为两用托盘，列名不同但脚本自动识别。
4. **生意参谋 UI 变更** — 若某字段长期为空，用 `browser_snapshot` 检查页面后更新 `scripts/sycm_fetch.py` 选择器。

## Verification

- [ ] `run.py` 退出码 0，无 `failed` 条目
- [ ] 每个商品 L（加购）、D（访客）、I（UV）、M（加购率公式）有值
- [ ] `--date` 与生意参谋页面日期一致
- [ ] Web UI「技能」页可见 **taobao-seller-service**（需 `/reload-skills` 或重启 Dashboard）
