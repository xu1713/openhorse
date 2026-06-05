# Skill 技能架构说明

## 1. Skill 是什么

在当前 OpenHorse/Hermes 代码中，`Skill` 可以理解为一套可复用的“操作技能包”。

它不是一个大模型，也不是一个页面组件，而是给 Agent 使用的过程型知识。它告诉 Agent：

- 遇到什么任务时应该使用这个 Skill；
- 这个任务应该按什么步骤执行；
- 需要调用哪些工具、脚本、模板或参考资料；
- 执行完成后应该如何校验结果。

代码里的说明来自 `tools/skills_tool.py` 和 `tools/skill_manager_tool.py`。其中 `skill_manager_tool.py` 里把 Skills 称为 agent 的 `procedural memory`，也就是“过程记忆”：它记录的是“某类任务应该怎么做”，而不是单纯保存一段普通文本。

简单来说：

```text
Skill = 元数据 + 操作说明 + 可选支持文件
```

## 2. Skill 在代码中的整体逻辑

项目里 Skill 的核心逻辑主要分布在这些文件：

```text
tools/skills_tool.py
agent/skill_utils.py
tools/skill_manager_tool.py
tools/skill_usage.py
hermes_cli/skills_config.py
hermes_cli/plugins.py
```

### 2.1 skills_tool.py

`tools/skills_tool.py` 负责把 Skill 暴露成工具能力，主要提供：

- `skills_list`：只列出 Skill 的基础元数据，例如名称、描述、标签等；
- `skill_view`：在真正需要时加载完整的 `SKILL.md` 内容；
- `check_skills_requirements`：检查 Skill 是否满足运行条件。

这里采用的是 progressive disclosure，也就是“渐进式加载”：

```text
第一层：只看 Skill 名称和 description
第二层：需要时读取完整 SKILL.md
第三层：再按需读取 references、templates、scripts、assets 等支持文件
```

这样做的好处是：Agent 不需要一开始就把所有 Skill 的完整内容全部加载进上下文，只先看简介，匹配到了再展开。

### 2.2 skill_utils.py

`agent/skill_utils.py` 是 Skill 的通用解析工具，主要负责：

- 解析 `SKILL.md` 顶部的 YAML frontmatter；
- 判断 Skill 是否适配当前系统平台；
- 读取被禁用的 Skill；
- 读取外部 Skill 目录；
- 提取 Skill 所需的环境变量、配置项和条件；
- 解析 Skill 的配置值。

其中最关键的是 `parse_frontmatter`：

```text
SKILL.md
  ├─ YAML frontmatter：name、description、platforms、metadata 等
  └─ Markdown body：具体执行说明
```

### 2.3 skill_manager_tool.py

`tools/skill_manager_tool.py` 负责创建、修改、删除用户自定义 Skill。

它支持的动作包括：

- `create`：创建一个新 Skill；
- `edit`：整体替换某个 Skill 的 `SKILL.md`；
- `patch`：局部修改 `SKILL.md` 或支持文件；
- `delete`：删除 Skill；
- `write_file`：添加或覆盖支持文件；
- `remove_file`：移除支持文件。

代码中约定用户创建的 Skill 默认放在：

```text
~/.hermes/skills/
```

每个 Skill 是一个独立目录，目录中必须包含 `SKILL.md`。

### 2.4 skill_usage.py

`tools/skill_usage.py` 负责记录 Skill 的使用情况，例如：

- 使用次数；
- 查看次数；
- 修改次数；
- 是否 pinned；
- 是否 archived；
- 生命周期状态。

这些信息通常记录在 `.usage.json` 中，用于后续管理和优化 Skill。

### 2.5 skills_config.py

`hermes_cli/skills_config.py` 负责 Skill 的启用和禁用配置。

配置结构类似：

```yaml
skills:
  disabled:
    - some-skill
  platform_disabled:
    telegram:
      - another-skill
```

也就是说，一个 Skill 可以全局禁用，也可以只在某个平台下禁用。

### 2.6 plugins.py

`hermes_cli/plugins.py` 说明插件也可以注册 Skill。

插件注册的 Skill 通常是只读的，并且会以这种形式引用：

```text
plugin_name:skill_name
```

这说明 Skill 本身可以作为插件能力的一部分，但 Skill 和 Plugin 不是同一个概念。

## 3. 一个 Skill 的标准目录结构

根据代码中的约定，一个 Skill 的标准结构如下：

skill-name/                 技能文件夹，名字就是这个 Skill 的唯一标识
│
├─ SKILL.md                 必须有：技能说明书，写明这个 Skill 是什么、什么时候用、怎么用
│
├─ references/              可选：参考资料目录
│  ├─ api.md                API 文档、接口说明
│  └─ examples.md           示例、案例、补充说明
│
├─ templates/               可选：模板目录
│  └─ template.md           输出模板、提示词模板、报告模板
│
├─ scripts/                 可选：脚本目录
│  └─ helper.py             自动化脚本、辅助执行脚本
│
└─ assets/                  可选：资源目录
   └─ image.png             图片、示例文件、静态资源
  
其中：

| 文件或目录 | 是否必须 | 作用 |
| --- | --- | --- |
| `SKILL.md` | 必须 | Skill 的核心说明文件 |
| `references/` | 可选 | 放参考文档、API 说明、流程说明 |
| `templates/` | 可选 | 放输出模板、提示词模板、报告模板 |
| `scripts/` | 可选 | 放辅助执行脚本 |
| `assets/` | 可选 | 放图片、示例文件、静态资源 |

最小 Skill 只需要一个 `SKILL.md`。

## 4. SKILL.md 的技能架构

`SKILL.md` 一般由两部分组成：

```text
---
YAML frontmatter
---

Markdown instructions
```

### 4.1 YAML frontmatter

frontmatter 是 Skill 的元数据。代码会优先读取这一部分，用于判断 Skill 是否可用、是否匹配任务、是否适配平台。

常见字段如下：

| 字段 | 是否必须 | 说明 |
| --- | --- | --- |
| `name` | 必须 | Skill 名称，通常使用短横线命名 |
| `description` | 必须 | Skill 描述，决定 Agent 是否会选择它 |
| `version` | 可选 | Skill 版本 |
| `author` | 可选 | 作者 |
| `license` | 可选 | 许可证 |
| `platforms` | 可选 | 支持的平台，例如 `[windows, linux, macos]` |
| `prerequisites` | 可选 | 运行前置条件，例如命令、环境变量 |
| `compatibility` | 可选 | 兼容性说明 |
| `metadata.hermes.tags` | 可选 | 标签 |
| `metadata.hermes.related_skills` | 可选 | 相关 Skill |
| `metadata.hermes.requires_toolsets` | 可选 | 需要的工具集 |
| `metadata.hermes.config` | 可选 | 需要的配置项 |

最小示例：

```yaml
---
name: my-skill
description: "Tell the agent how to complete a specific task."
---
```

### 4.2 Markdown instructions

frontmatter 后面的正文就是具体技能说明。

这部分通常应该包含：

- 什么时候使用这个 Skill；
- 不应该什么时候使用；
- 操作步骤；
- 决策规则；
- 命令示例；
- 输入和输出格式；
- 常见失败场景；
- 验证方式；
- 需要进一步读取哪些 references、templates 或 scripts。

## 5. Skill 运行时会检查什么

根据代码逻辑，一个 Skill 在被使用前会经历一些检查：

### 5.1 平台检查

`agent/skill_utils.py` 中的 `skill_matches_platform` 会读取 `platforms` 字段。

例如：

```yaml
platforms: [windows]
```

表示这个 Skill 只在 Windows 下可用。

如果不写 `platforms`，默认所有平台都可以使用。

### 5.2 禁用检查

`get_disabled_skill_names` 会读取配置文件中的：

```yaml
skills:
  disabled: []
  platform_disabled: {}
```

如果 Skill 被禁用，就不会正常进入可用列表。

### 5.3 环境变量和配置检查

Skill 可以声明需要的环境变量或配置项，例如：

```yaml
prerequisites:
  env_vars:
    - API_KEY
```

或者通过 `metadata.hermes.config` 声明更复杂的配置。

### 5.4 支持文件安全检查

`skill_manager_tool.py` 对支持文件路径有约束，只允许写入这些目录：

```text
references/
templates/
scripts/
assets/
```

这样可以避免 Skill 写入任意危险路径。

## 6. 代码中的实际例子：ocr-and-documents

项目里有一个实际 Skill：

```text
skills/productivity/ocr-and-documents/SKILL.md
```

它的 frontmatter 大致如下：

```yaml
---
name: ocr-and-documents
description: "Extract text from PDFs/scans (pymupdf, marker-pdf)."
version: 2.3.0
author: Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [PDF, Documents, Research, Arxiv, Text-Extraction, OCR]
    related_skills: [powerpoint]
---
```

这个 Skill 的作用是告诉 Agent 如何从 PDF、扫描件、文档中提取文本。

它的技能架构可以拆成几层：

### 6.1 任务匹配层

`description` 写的是：

```text
Extract text from PDFs/scans (pymupdf, marker-pdf).
```

当用户提出“提取 PDF 文本”“识别扫描件”“转换文档内容”这类任务时，Agent 可以通过这个描述判断它可能适合使用。

### 6.2 平台适配层

```yaml
platforms: [linux, macos, windows]
```

说明它支持 Linux、macOS、Windows。

### 6.3 标签和关联层

```yaml
metadata:
  hermes:
    tags: [PDF, Documents, Research, Arxiv, Text-Extraction, OCR]
    related_skills: [powerpoint]
```

这些标签帮助 Skill 分类，也方便 Agent 或管理工具做检索。

### 6.4 执行说明层

正文中写了清晰的执行流程：

```text
Step 1: 如果有远程 URL，优先尝试 web_extract
Step 2: 如果是本地文件，再选择本地提取器
Step 3: 根据文档类型选择 pymupdf 或 marker-pdf
Step 4: 执行脚本或命令
Step 5: 验证提取结果
```

### 6.5 决策规则层

这个 Skill 里有一个工具选择表，比较了：

```text
pymupdf
marker-pdf
```

它告诉 Agent：

- 普通文本 PDF 优先用 `pymupdf`；
- 扫描件、OCR、复杂表格、公式、复杂排版时用 `marker-pdf`；
- 如果没有足够磁盘空间，需要提示用户换方案。

这就是 Skill 和普通文档的区别：它不只是介绍工具，而是给出决策规则。

### 6.6 脚本支持层

这个 Skill 还引用了脚本：

```text
scripts/extract_pymupdf.py
scripts/extract_marker.py
```

Agent 可以根据 Skill 的说明去运行这些脚本，而不是每次都重新手写处理逻辑。

## 7. Agent 使用这个 Skill 的流程

以“帮我提取一个 PDF 文档内容”为例，完整流程大概是：

```text
1. 用户提出任务：提取 PDF 内容
2. Agent 通过 skills_list 看到 ocr-and-documents 的 description
3. Agent 判断该 Skill 匹配当前任务
4. Agent 使用 skill_view 读取完整 SKILL.md
5. Agent 根据 Skill 里的决策表判断使用 web_extract、pymupdf 还是 marker-pdf
6. 如果需要本地脚本，则读取 scripts/ 下的辅助脚本
7. Agent 执行提取命令
8. Agent 检查结果是否为空、是否乱码、是否缺页
9. Agent 把结果整理给用户
```

这就是代码里所说的 progressive disclosure：

```text
先看简介
再看完整说明
最后按需读取支持文件
```

## 8. 如何从 0 创建一个 Skill

如果你要为 OpenHorse 创建一个新的 Skill，比如“DeepSeek 渠道商接入 Skill”，可以这样设计：

```text
deepseek-admin-provider/
  SKILL.md
  references/
    deepseek-api.md
  templates/
    provider-config-template.md
  scripts/
    test_deepseek_provider.py
```

### 8.1 SKILL.md 示例

```markdown
---
name: deepseek-admin-provider
description: "Guide OpenHorse admin provider configuration for DeepSeek model access."
version: 1.0.0
author: OpenHorse
platforms: [windows]
metadata:
  hermes:
    tags: [openhorse, deepseek, provider, admin]
    related_skills: []
    requires_toolsets: [terminal, file]
---

# DeepSeek 渠道商接入

## 什么时候使用

当用户需要在 OpenHorse 管理员端配置 DeepSeek 渠道商、API Key、Base URL、模型名称或测试模型连通性时，使用本 Skill。

## 需要填写的内容

- provider：deepseek
- api_key：DeepSeek 控制台生成的 API Key
- base_url：DeepSeek API 地址，例如 https://api.deepseek.com
- model：模型名称，例如 deepseek-chat 或 deepseek-reasoner

## 操作流程

1. 检查管理员端是否已有渠道商管理页面。
2. 检查后端是否已有 provider 配置存储。
3. 新增渠道商表单字段：提供商、API Key、Base URL、模型。
4. 保存配置到后端或本地配置文件。
5. 在页面展示渠道商卡片。
6. 提供启用/停用开关。
7. 调用测试接口验证 DeepSeek 是否能返回响应。

## 验证方式

- 页面可以新增渠道商；
- 刷新后渠道商配置仍然存在；
- 启用/停用按钮状态正确；
- 测试 DeepSeek 接口能成功返回模型响应。
```

这个 Skill 并不会自己接入 DeepSeek，它是让 Agent 在以后处理类似任务时知道标准流程。

真正接入 DeepSeek 仍然需要写业务代码，例如：

- 管理端新增表单；
- 后端保存渠道商配置；
- 调用 DeepSeek API；
- 模型列表和启停状态持久化；
- API Key 加密或脱敏展示。

## 9. Skill、Tool、Plugin 的区别

| 概念 | 作用 | 是否直接执行代码 |
| --- | --- | --- |
| Skill | 告诉 Agent 怎么完成某类任务 | 通常不直接执行，但可以引用脚本 |
| Tool | Agent 可以直接调用的函数或能力 | 是 |
| Plugin | 扩展包，可以注册 Tool、Hook、Skill 等 | 取决于插件内容 |

可以这样理解：

```text
Tool = 可调用能力
Skill = 怎么用这些能力完成任务
Plugin = 打包扩展能力的机制
```

## 10. 对 OpenHorse 的意义

对你的 OpenHorse 平台来说，Skill 可以沉淀很多可复用流程，例如：

- DeepSeek 渠道商接入流程；
- 管理员端模型配置流程；
- 支付端排障流程；
- 淘宝数据采集流程；
- 网页端发布流程；
- 模型调用失败排查流程；
- API Key、Base URL、Model 配置校验流程。

当这些流程被整理成 Skill 后，Agent 以后处理同类需求时就不会每次从零判断，而是可以直接按已有流程执行。

## 11. 总结

一个完整 Skill 的技能架构包括：

```text
1. Skill 目录
2. 必须存在的 SKILL.md
3. YAML frontmatter 元数据
4. Markdown 正文操作说明
5. 可选 references 参考资料
6. 可选 templates 模板
7. 可选 scripts 辅助脚本
8. 可选 assets 静态资源
9. 平台、环境变量、配置项等运行条件
10. 使用记录和启停配置
```

从代码角度看，Skill 的核心不是“写一个文件夹”，而是建立一套能被 Agent 检索、判断、加载、执行和复用的任务流程。

