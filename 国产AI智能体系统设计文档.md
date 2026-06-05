# 国产AI智能体系统设计文档

> **版本：** V1.0  
> **日期：** 2026-05-30 
> **状态：** 初稿  

---

## 修订记录

| 版本 | 日期 | 修订人 | 修订内容 |
|------|------|--------|---------|
| V1.0 | 2026-06-03 | — | 初始版本，完整系统设计 |

---

## 目录

1. [项目背景与目标](#1-项目背景与目标)
2. [系统总体架构](#2-系统总体架构)
3. [AI 智能体（Agent Core）](#3-ai-智能体agent-core)
4. [智能体管理平台（Console）](#4-智能体管理平台console)
5. [数据库设计](#5-数据库设计)
6. [接口设计](#6-接口设计)
7. [安全设计](#7-安全设计)
8. [部署架构](#8-部署架构)
9. [开发计划](#9-开发计划)

---

## 1. 项目背景与目标

### 1.1 项目背景

国产化 AI 智能体系统旨在提供一个**完全自主可控、适配国产化环境**的 AI 智能体平台。基于开源 Hermes Agent 进行二次开发，剔除国外依赖，接入国产大模型生态，打造面向政企市场的智能体解决方案。

### 1.2 项目目标

| 目标 | 说明 |
|------|------|
| **国产化适配** | 去掉国外大模型、国外工具链，全栈国产化 |
| **安全可控** | 安全加固、访问控制、操作授权机制 |
| **一键部署** | 封装安装过程，支持 Windows/MacOS/Linux/国产OS |
| **技能生态** | 内置运营/市场/运维三大核心助理技能 |
| **管理平台** | 多租户、多层级管理，用户/渠道商双角色体系 |
| **按量付费** | Token 计费系统，支持微信/支付宝充值 |

### 1.3 技术选型原则

- **后端**：Python（与 Hermes Agent 生态一致）
- **前端**：Vue 3 + Element Plus（管理平台）
- **数据库**：PostgreSQL（主库）+ Redis（缓存/会话）
- **消息队列**：RabbitMQ / Redis Stream
- **API 风格**：RESTful + WebSocket（实时推送）
- **部署**：Docker + Docker Compose，支持国产芯片（ARM64）

---

## 2. 系统总体架构

### 2.1 架构层次

```
┌─────────────────────────────────────────────────────────────────────┐
│                          终端用户层                                  │
│             微信 / Web / 邮件 / 终端CLI / API                        │
└───────────────────────────┬─────────────────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────────────────┐
│                      接入网关 (Gateway)                              │
│          路由转发 · 身份认证 · 请求限流 · 安全过滤                   │
└───────────────────────────┬─────────────────────────────────────────┘
                            │
┌──────────────┬────────────▼────────────┬───────────────────────────┐
│  AI智能体核心 │     技能引擎            │    管理平台 (Console)      │
│  (Agent Core)│  (Skill Engine)         │                           │
│              │                         │                           │
│ · 对话引擎    │ · 运营助理              │ · 智能体管理               │
│ · 任务编排    │ · 市场助理              │ · 用户管理                 │
│ · 工具调用    │ · 运维助理              │ · 渠道商管理               │
│ · 记忆系统    │ · 定时任务              │ · 充值/兑换               │
│ · 学习系统    │ · 自定义技能            │ · Token 统计              │
└──────┬───────┴──────────┬──────────────┴──────────┬────────────────┘
       │                  │                         │
       ▼                  ▼                         ▼
┌─────────────────────────────────────────────────────────────────────┐
│                         模型接入层 (Model Hub)                       │
│   通义千问 · 文心一言 · 智谱GLM · 月之暗面 · 百川 · DeepSeek       │
│              动态路由 · 负载均衡 · 失败重试                         │
└─────────────────────────────────────────────────────────────────────┘
```

### 2.2 核心模块划分

| 模块 | 职责 | 技术选型 |
|------|------|---------|
| **agent-core** | AI 智能体引擎核心，基于 Hermes Agent 改造 | Python 3.11+ |
| **skill-engine** | 技能注册、加载、执行、生命周期管理 | Python Plugin System |
| **model-hub** | 国产大模型统一接入与动态路由 | Python + HTTP/gRPC |
| **gateway** | 统一接入网关，安全过滤，授权校验 | Nginx + OpenResty |
| **console-backend** | 管理平台后端 API | FastAPI + SQLAlchemy |
| **console-frontend** | 管理平台前端 | Vue 3 + Element Plus |
| **task-scheduler** | 定时任务调度引擎 | APScheduler + Redis |
| **payment** | 支付/充值子系统 | 微信支付 + 支付宝 SDK |

---

## 3. AI 智能体（Agent Core）

### 3.1 基于 Hermes Agent 的改造

#### 3.1.1 原始 Hermes 组件与改动

| 原始组件 | 改动 | 说明 |
|---------|------|------|
| LLM Provider | ❌ 替换 | 移除 OpenAI/Anthropic 等，接入 Model Hub |
| Skills | ❌ 重写 | 移除原有 skills，替换为国产化技能体系 |
| Channels | ❌ 移除 | 移除 Discord/Slack 等，保留微信/Web API |
| Tool System | ✅ 改造 | 保留工具调用框架，增加安全校验层 |
| Memory System | ✅ 改造 | 保留记忆系统，增加隐私过滤 |
| Gateway | ❌ 重写 | 移除原 gateway，替换为自研安全网关 |
| Agent Logic | ✅ 保留 | 核心 Agent 循环和推理逻辑保留 |

#### 3.1.2 Agent Core 内部结构

```
┌─────────────────────────────────────────────┐
│              Agent Core                      │
│                                              │
│  ┌─────────┐  ┌─────────┐  ┌────────────┐  │
│  │ 消息入口  │→│ 上下文   │→│ 意图识别    │  │
│  └─────────┘  │ 管理器   │  │ + 任务规划  │  │
│               └─────────┘  └──────┬───────┘  │
│                                    │          │
│  ┌─────────┐  ┌─────────┐  ┌──────▼───────┐  │
│  │ 工具调用  │←│ 安全校验 │←│  推理引擎    │  │
│  │ (Tool)   │  │ (Guard) │  │ (推理/规划) │  │
│  └────┬────┘  └─────────┘  └──────────────┘  │
│       │                                        │
│  ┌────▼────┐  ┌─────────┐  ┌────────────┐  │
│  │ 技能引擎  │  │ 记忆系统 │  │ 模型路由   │  │
│  │ (Skills) │  │ (Memory)│  │ (Model Hub)│  │
│  └─────────┘  └─────────┘  └────────────┘  │
└─────────────────────────────────────────────┘
```

### 3.2 安全加固

#### 3.2.1 Gateway 访问控制

| 安全项 | 实现方式 |
|--------|---------|
| **API 鉴权** | JWT Token + API Key 双重校验 |
| **IP 白名单** | 管理接口只允许内网/IP白名单访问 |
| **速率限制** | 按用户/Token 级别的请求限流 |
| **请求审计** | 所有 API 请求记录日志，可追溯 |
| **CORS 限制** | 只允许指定域名跨域访问 |

#### 3.2.2 安全边界（Guard Layer）

所有工具调用和外部操作必须经过安全校验层：

```
Agent 决策 → 安全校验层 → [通过] → 执行操作
                       → [拒绝] → 返回错误 + 记录日志
                       → [需授权] → 等待用户授权 → 执行/拒绝
```

| 安全级别 | 说明 | 示例 |
|---------|------|------|
| **安全操作** | 自动执行，无需授权 | 文件读取（白名单目录）、数据查询 |
| **敏感操作** | 需要用户手动授权 | 文件删除、发送邮件、修改系统配置 |
| **危险操作** | 默认禁止，需超级管理员授权 | 执行系统命令、修改安全策略 |

#### 3.2.3 危险操作黑名单

```yaml
dangerous_operations:
  # 文件系统
  - pattern: "rm -rf /*"
  - pattern: "dd if=.*of=/dev/"
  - pattern: "chmod 777 /etc"
  - pattern: "> /etc/passwd"
  
  # 网络
  - pattern: "iptables -F"
  - pattern: "ufw disable"
  
  # 进程
  - pattern: "kill -9 1"
  - pattern: "killall .*"
  
  # 系统
  - pattern: "init 0"
  - pattern: "reboot"
  - pattern: "shutdown"
  
  # 数据库危险操作
  - pattern: "DROP DATABASE"
  - pattern: "TRUNCATE TABLE"
```

### 3.3 模型配置与管理

#### 3.3.1 模型统一接入接口

```python
# models/base.py - 模型抽象基类

class BaseModelProvider(ABC):
    """国产大模型统一接入接口"""
    
    @abstractmethod
    async def chat(self, messages: list, **kwargs) -> ChatResponse:
        """对话接口"""
        pass
    
    @abstractmethod
    async def chat_stream(self, messages: list, **kwargs) -> AsyncIterator[ChatResponse]:
        """流式对话接口"""
        pass
    
    @abstractmethod
    async def embed(self, text: str, **kwargs) -> list[float]:
        """向量化接口"""
        pass

    @abstractmethod
    def get_model_info(self) -> ModelInfo:
        """获取模型信息"""
        pass
```

#### 3.3.2 支持的国产模型

| 厂商 | 模型 | 接入方式 | 状态 |
|------|------|---------|------|
| 阿里云 | 通义千问 (Qwen) QwQ-32B | HTTP API | ✅ 已完成 |
| 阿里云 | 通义千问 Qwen-Max | HTTP API | ✅ 已完成 |
| 百度 | 文心一言 ERNIE 4.5 | HTTP API | ✅ 已完成 |
| 智谱 AI | GLM-4 | HTTP API | ✅ 已完成 |
| DeepSeek | DeepSeek-V3 / R1 | HTTP API | ✅ 已完成 |
| 月之暗面 | Moonshot | HTTP API | 🔄 开发中 |
| 百川 | Baichuan | HTTP API | 🔄 开发中 |

#### 3.3.3 模型动态路由

```python
# router.py - 模型路由规则

class ModelRouter:
    """
    根据任务类型动态选择最优模型
    """
    
    ROUTING_RULES = {
        # 简单对话任务 → 轻量模型
        "chat_simple": {"prefer": ["qwen-turbo", "glm-4-flash"], "strategy": "cost_first"},
        
        # 复杂推理任务 → 强推理模型
        "complex_reasoning": {"prefer": ["deepseek-r1", "qwen-max"], "strategy": "quality_first"},
        
        # 数据分析任务 → 代码能力强的模型
        "data_analysis": {"prefer": ["deepseek-v3", "qwen-max"], "strategy": "code_capability"},
        
        # 文档处理任务 → 长上下文模型
        "document_processing": {"prefer": ["qwen-long", "glm-4"], "strategy": "context_length"},
        
        # 多模态任务
        "multimodal": {"prefer": ["qwen-vl", "glm-4v"], "strategy": "only_supported"},
    }
```

### 3.4 技能系统（Skill Engine）

#### 3.4.1 技能架构

```
skills/
├── __init__.py
├── base.py                  # Skill 基类
├── registry.py              # 技能注册中心
├── market_assistant/        # 市场助理技能包
│   ├── __init__.py
│   ├── manifest.yaml        # 技能清单
│   ├── document_convert.py  # 文档转换
│   ├── table_analyze.py     # 表格分析
│   ├── email_sender.py      # 发送邮件
│   ├── wechat_reply.py      # 回复微信
│   └── email_receiver.py    # 自动收取邮件
├── operations_assistant/    # 运营助理技能包
│   ├── __init__.py
│   ├── manifest.yaml
│   ├── ecommerce_data.py    # 电商数据采集
│   ├── data_query.py        # 数据统计查询
│   ├── report_gen.py        # 报表生成
│   └── data_export.py       # 数据导出
└── ops_assistant/           # 运维助理技能包
    ├── __init__.py
    ├── manifest.yaml
    ├── ssh_client.py        # 免密登录
    ├── server_monitor.py    # 服务器监控(top/df/free)
    ├── log_analyzer.py      # 日志分析
    ├── disk_cleaner.py      # 磁盘清理
    └── backup_manager.py    # 备份管理
```

#### 3.4.2 Skill 基类定义

```python
# base.py

class BaseSkill(ABC):
    """技能基类"""
    
    # 技能元信息
    name: str                          # 技能唯一名称
    description: str                   # 技能描述
    version: str = "1.0.0"            # 版本
    author: str = ""                   # 作者
    
    # 安全级别
    security_level: SecurityLevel = SecurityLevel.SAFE
    
    # 需要的配置
    config_schema: dict = {}           # JSON Schema 格式
    required_permissions: list = []    # 需要的权限
    
    @abstractmethod
    async def execute(self, context: SkillContext, params: dict) -> SkillResult:
        """执行技能"""
        pass
    
    async def validate_params(self, params: dict) -> bool:
        """参数校验"""
        pass
    
    def get_manifest(self) -> SkillManifest:
        """获取技能清单"""
        pass
```

#### 3.4.3 运营助理技能详情

```
技能：运营助理
├── ecommerce_data_collect
│   ├── 描述：电商平台数据采集（淘宝/京东/拼多多/抖音）
│   ├── 输入：平台、店铺、时间段
│   ├── 输出：结构化数据
│   ├── 安全级别：SAFE
│   └── 依赖：数据库连接配置
│
├── data_query_analysis
│   ├── 描述：多维度数据统计查询
│   ├── 输入：查询条件 SQL/NL
│   ├── 输出：统计结果
│   ├── 安全级别：SAFE
│   └── 特点：支持自然语言转SQL
│
├── report_generation
│   ├── 描述：自动生成报表（日/周/月报）
│   ├── 输入：报表模板、数据范围
│   ├── 输出：Excel/PDF/HTML 报表
│   ├── 安全级别：SAFE
│   └── 特点：支持自定义模板
│
└── data_export
    ├── 描述：数据导出到指定格式
    ├── 输入：数据筛选条件、导出格式
    ├── 输出：文件下载
    └── 安全级别：SAFE
```

#### 3.4.4 市场助理技能详情

```
技能：市场助理
├── document_convert
│   ├── 描述：文档格式转换 (PDF↔Word↔Excel↔PPT)
│   ├── 输入：源文件、目标格式
│   ├── 输出：转换后文件
│   ├── 安全级别：SAFE
│   └── 支持：批量转换
│
├── table_analysis
│   ├── 描述：表格数据分析、统计、可视化
│   ├── 输入：数据表格
│   ├── 输出：分析报告、图表
│   ├── 安全级别：SAFE
│   └── 特点：自动异常检测
│
├── email_sender
│   ├── 描述：发送邮件（支持附件、模板）
│   ├── 输入：收件人、主题、内容、附件
│   ├── 输出：发送结果
│   ├── 安全级别：SENSITIVE（需授权）
│   └── 限制：频率控制，防滥用
│
├── wechat_communicator
│   ├── 描述：自动化微信消息回复
│   ├── 输入：消息内容、发送目标
│   ├── 输出：回复结果
│   ├── 安全级别：SENSITIVE（需授权）
│   └── 特点：支持上下文管理
│
└── email_receiver
    ├── 描述：自动收取邮件、分类、摘要
    ├── 输入：邮箱配置、收件规则
    ├── 输出：邮件摘要、附件存储
    ├── 安全级别：SAFE
    └── 特点：自动分类标记
```

#### 3.4.5 运维助理技能详情

```
技能：运维助理
├── ssh_connect
│   ├── 描述：服务器免密登录（基于密钥对）
│   ├── 输入：服务器地址、用户名
│   ├── 输出：SSH 连接会话
│   ├── 安全级别：SENSITIVE（需授权）
│   └── 特点：密钥托管，自动适配
│
├── server_monitor
│   ├── 描述：服务器运行状态监控 (top/df/free)
│   ├── 输入：服务器列表
│   ├── 输出：状态报告、异常告警
│   ├── 安全级别：SAFE
│   └── 特点：自动采集、趋势分析
│
├── log_analyzer
│   ├── 描述：日志文件读取、分析
│   ├── 输入：日志路径、分析条件
│   ├── 输出：分析报告、异常定位
│   ├── 安全级别：SAFE
│   └── 特点：支持日志模式匹配
│
├── disk_cleaner
│   ├── 描述：磁盘空间清理
│   ├── 输入：清理策略（目录、天数、文件类型）
│   ├── 输出：清理结果
│   ├── 安全级别：DANGEROUS（默认禁止）
│   └── 要求：超级管理员授权
│
└── backup_manager
    ├── 描述：备份管理
    ├── 输入：备份策略
    ├── 输出：备份结果
    ├── 安全级别：SENSITIVE
    └── 特点：自动定时备份
```

### 3.5 定时任务（Task Scheduler）

#### 3.5.1 架构

```
┌──────────────────────────────────────────────┐
│              Task Scheduler                   │
│  ┌──────────┐  ┌──────────┐  ┌────────────┐ │
│  │ 触发器    │  │ 任务队列  │  │ 执行器      │ │
│  │ (Trigger) │→│ (Queue)  │→│ (Executor) │ │
│  └──────────┘  └──────────┘  └──────┬─────┘ │
│                                       │       │
│  ┌──────────┐  ┌──────────┐           │       │
│  │ Cron     │  │ Interval │  ┌───────▼─────┐ │
│  │ 表达式   │  │ 定时     │  │ Skill 调用  │ │
│  └──────────┘  └──────────┘  └─────────────┘ │
└──────────────────────────────────────────────┘
```

#### 3.5.2 任务类型

| 类型 | 说明 | 配置方式 |
|------|------|---------|
| **一键定时技能** | 选择已有技能，设置执行时间 | 可视化选择，Cron 表达式 |
| **自定义任务** | 手动编写任务逻辑 | 代码编辑器 + Cron 表达式 |
| **间隔任务** | 每隔 N 时间执行一次 | 填写间隔时间 |
| **一次性任务** | 指定时间执行一次 | 选择时间 |

#### 3.5.3 任务数据结构

```json
{
  "id": "task_001",
  "name": "每日服务器巡检",
  "type": "cron",
  "cron": "0 8 * * *",
  "timezone": "Asia/Shanghai",
  "skill": "ops_assistant.server_monitor",
  "params": {
    "servers": ["web-01", "db-01", "cache-01"]
  },
  "status": "active",
  "last_run": "2026-06-03T08:00:00+08:00",
  "next_run": "2026-06-04T08:00:00+08:00",
  "owner": "user_001",
  "notify_on_failure": true,
  "notify_channel": "wechat",
  "retry_policy": {
    "max_retries": 3,
    "retry_interval": 300
  }
}
```

### 3.6 记忆系统（Memory System）

```
记忆系统
├── 短期记忆 (Short-term)
│   ├── 当前会话上下文 (Conversation Buffer)
│   ├── 最近 N 条消息
│   └── 当前任务状态
│
├── 长期记忆 (Long-term)  
│   ├── 向量记忆 (Vector Memory)
│   │   ├── 历史对话摘要
│   │   ├── 用户偏好
│   │   └── 行业知识
│   └── 结构化记忆 (Structured Memory)
│       ├── 用户信息
│       ├── 业务数据
│       └── 技能执行记录
│
└── 记忆管理
    ├── 记忆合并 (Memory Consolidation)
    ├── 记忆检索 (Memory Retrieval)
    └── 隐私过滤 (Privacy Filter)
```

### 3.7 Token 用量统计

#### 3.7.1 实时统计

```python
# token_tracker.py

class TokenTracker:
    """
    Token 用量实时统计
    """
    
    def __init__(self):
        self.redis = Redis()
    
    async def record_usage(self, user_id: str, model: str, 
                           prompt_tokens: int, completion_tokens: int):
        """记录 Token 消耗"""
        # 实时更新
        key = f"token:user:{user_id}:{datetime.now():%Y%m}"
        await self.redis.hincrby(key, "prompt_tokens", prompt_tokens)
        await self.redis.hincrby(key, "completion_tokens", completion_tokens)
        await self.redis.hincrby(key, "total_tokens", prompt_tokens + completion_tokens)
        
        # 按模型细分
        model_key = f"token:user:{user_id}:{datetime.now():%Y%m}:model:{model}"
        await self.redis.hincrby(model_key, "total", prompt_tokens + completion_tokens)
    
    async def get_current_usage(self, user_id: str) -> dict:
        """获取当前用量"""
        current_month = datetime.now().strftime("%Y%m")
        key = f"token:user:{user_id}:{current_month}"
        data = await self.redis.hgetall(key)
        return {
            "prompt_tokens": int(data.get("prompt_tokens", 0)),
            "completion_tokens": int(data.get("completion_tokens", 0)),
            "total_tokens": int(data.get("total_tokens", 0)),
        }
    
    async def get_realtime_ws(self, user_id: str):
        """WebSocket 实时推送"""
        # 每次模型调用完成后，通过 WebSocket 推送最新用量
        pass
```

---

## 4. 智能体管理平台（Console）

### 4.1 功能架构

```
智能体管理平台
├── 仪表盘
│   ├── 智能体运行状态概览
│   ├── Token 消耗趋势图
│   ├── 活跃用户/渠道统计
│   └── 系统告警信息
│
├── 智能体管理
│   ├── 智能体列表（状态/模型/版本）
│   ├── 智能体详情（配置/日志/用量）
│   ├── 远程控制（启动/停止/重启）
│   └── 远程升级
│
├── 用户系统
│   ├── 用户注册/登录
│   ├── 用户信息管理
│   ├── Token 余额查询
│   ├── 模型选择配置
│   ├── 充值记录
│   └── 用量明细
│
├── 渠道商管理（后台）
│   ├── 渠道商信息管理
│   ├── 渠道商充值/赠送
│   ├── 下级用户列表
│   ├── 下级用户消费记录
│   ├── 渠道商收益统计
│   ├── 邀请码管理
│   └── 优惠券管理
│
├── 充值系统
│   ├── 微信支付（扫码/H5）
│   ├── 支付宝支付（扫码/H5）
│   ├── 最低起充 10 元
│   ├── 充值记录
│   └── 余额变动明细
│
├── 系统设置
│   ├── 模型管理（添加/配置/启用/禁用）
│   ├── 技能管理（安装/卸载/配置）
│   ├── 定时任务管理
│   ├── 安全策略配置
│   └── 系统升级管理
│
└── 通知告警
    ├── 低余额提醒（阈值可配置）
    ├── 任务执行失败通知
    └── 系统异常告警
```

### 4.2 角色权限模型

#### 4.2.1 角色层级

```
超级管理员 (Super Admin)
    │
    ├── 渠道商 (Channel Partner)
    │       │
    │       └── 普通用户 (User)
    │
    └── 普通用户 (User) ← 直接注册
```

#### 4.2.2 角色权限矩阵

| 功能 | 超级管理员 | 渠道商 | 普通用户 |
|------|-----------|--------|---------|
| 管理智能体 | ✅ | ❌ | ❌ |
| 查看所有用户 | ✅ | 仅自己下级的 | 仅自己 |
| 查看 Token 统计 | ✅ | 自己+下级的 | 仅自己 |
| 充值 | ✅ | ✅ | ✅ |
| 创建邀请码 | ✅ | ✅ | ❌ |
| 查看收益 | ❌ | ✅ | ❌ |
| 管理渠道商 | ✅ | ❌ | ❌ |
| 系统设置 | ✅ | ❌ | ❌ |
| 技能管理 | ✅ | ❌ | ❌ |
| 模型配置 | ✅ | ❌ | ❌ |
| 远程升级 | ✅ | ❌ | ❌ |

### 4.3 邀请制注册流程

```
渠道商登录
    │
    ├── 生成邀请码/邀请链接
    │       │
    │       └── 发送给用户
    │               │
    ▼               ▼
用户点击邀请链接 → 注册页面（已关联渠道商ID）
    │
    ├── 填写信息（手机/邮箱/密码）
    ├── 填写邀请码（自动填入）
    ├── 同意协议
    │
    ▼
注册成功 → 自动开通账号 → 赠送体验 Token
    │
    ▼
用户登录 → 可充值/选择模型/使用智能体
```

### 4.4 充值系统

#### 4.4.1 支付流程

```
用户发起充值
    │
    ├── 输入金额（最低 10 元，自定义）
    ├── 选择支付方式（微信/支付宝）
    │
    ▼
生成订单 → 调用支付 SDK → 获取支付链接/二维码
    │
    ▼
用户扫码/跳转支付 → 异步回调通知
    │
    ▼
支付成功 → 更新订单状态 → 增加 Token 余额
    │
    ▼
WebSocket 实时通知用户
```

#### 4.4.2 Token 计价模型

```
Token 单价（示例）：

根据使用的大模型不同，Token 单价不同：
├── 通用模型（如 qwen-turbo）：0.001 元/千token
├── 高级模型（如 deepseek-v3）：0.002 元/千token
├── 多模态模型（如 qwen-vl）：0.004 元/千token
└── 最强模型（如 deepseek-r1）：0.004 元/千token

渠道商分成：
├── 通用模型：10% (0.0001 元/千token)
├── 高级模型：20% (0.0004 元/千token)
├── 多模态模型：30% (0.0012 元/千token)
└── 最强模型：30% (0.0012 元/千token)
```

### 4.5 前端路由设计

```javascript
// 前端路由表（Vue Router）

const routes = [
  // 公开页面
  { path: '/login', component: Login },
  { path: '/register', component: Register },
  { path: '/invite/:code', component: Register },  // 邀请链接
  
  // 用户页面（需要登录）
  { 
    path: '/user',
    component: UserLayout,
    children: [
      { path: 'dashboard', component: UserDashboard },       // 我的面板
      { path: 'models', component: ModelSelector },           // 模型选择
      { path: 'recharge', component: Recharge },              // 充值
      { path: 'token-usage', component: TokenUsage },         // Token 用量
      { path: 'recharge-records', component: RechargeRecords }, // 充值记录
      { path: 'settings', component: UserSettings },          // 设置
    ]
  },
  
  // 渠道商页面
  { 
    path: '/channel',
    component: ChannelLayout,
    children: [
      { path: 'dashboard', component: ChannelDashboard },     // 渠道面板
      { path: 'users', component: ChannelUsers },             // 下级用户
      { path: 'user-usage/:id', component: UserUsageDetail }, // 用户用量
      { path: 'revenue', component: RevenueStats },           // 收益统计
      { path: 'invite-codes', component: InviteCodes },       // 邀请码
      { path: 'coupons', component: CouponManager },          // 优惠券
      { path: 'recharge', component: ChannelRecharge },       // 充值
    ]
  },
  
  // 管理员页面
  { 
    path: '/admin',
    component: AdminLayout,
    children: [
      { path: 'dashboard', component: AdminDashboard },       // 总览面板
      { path: 'agents', component: AgentManager },            // 智能体管理
      { path: 'channels', component: ChannelManager },        // 渠道商管理
      { path: 'users', component: AllUsers },                 // 所有用户
      { path: 'models', component: ModelManager },            // 模型管理
      { path: 'skills', component: SkillManager },            // 技能管理
      { path: 'tasks', component: TaskManager },              // 定时任务
      { path: 'settings', component: SystemSettings },        // 系统设置
      { path: 'upgrade', component: SystemUpgrade },          // 系统升级
      { path: 'security', component: SecurityConfig },        // 安全策略
    ]
  }
]
```

### 4.6 WebSocket 实时推送

| 事件 | 推送时机 | 目标 |
|------|---------|------|
| `token_usage` | 每次模型调用完成后 | 当前用户 |
| `task_result` | 定时任务执行完毕 | 任务创建者 |
| `low_balance` | Token 余额低于阈值 | 用户 + 渠道商 |
| `agent_status` | 智能体状态变化 | 管理员 |
| `recharge_success` | 充值成功 | 用户 |
| `system_alert` | 系统异常 | 管理员 |

---

## 5. 数据库设计

### 5.1 ER 图（核心表）

```
┌───────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   users       │    │  channel_users   │    │  channels       │
│───────────────│    │─────────────────│    │─────────────────│
│ id (PK)       │──1→│ user_id (FK)     │    │ id (PK)         │
│ username       │    │ channel_id (FK)  │←──│ user_id (FK)    │
│ email          │    │ invited_by      │    │ channel_name    │
│ password_hash  │    │ created_at      │    │ contact_person  │
│ role           │    └─────────────────┘    │ commission_rate │
│ status         │                           │ status          │
│ token_balance  │                           └─────────────────┘
│ created_at     │
└───────┬───────┘
        │
        │ 1
        │
        │ N
┌───────▼───────────┐    ┌─────────────────┐
│  recharge_records │    │  token_usage     │
│───────────────────│    │─────────────────│
│ id (PK)           │    │ id (PK)          │
│ user_id (FK)      │    │ user_id (FK)     │
│ channel_id (FK)   │    │ model_name       │
│ amount            │    │ prompt_tokens    │
│ token_amount      │    │ completion_tokens│
│ payment_method    │    │ total_cost       │
│ payment_status    │    │ task_type        │
│ created_at        │    │ created_at       │
└───────────────────┘    └─────────────────┘

┌───────────────────┐    ┌─────────────────┐
│   agents          │    │  scheduled_tasks │
│───────────────────│    │─────────────────│
│ id (PK)           │    │ id (PK)          │
│ name              │    │ user_id (FK)     │
│ version           │    │ name             │
│ status            │    │ skill_name       │
│ current_model     │    │ cron_expr        │
│ config (JSON)     │    │ params (JSON)    │
│ host_info         │    │ status           │
│ last_heartbeat    │    │ last_run_at      │
│ created_at        │    │ next_run_at      │
└───────────────────┘    └─────────────────┘
```

### 5.2 核心表结构

#### 5.2.1 users（用户表）

```sql
CREATE TABLE users (
    id              BIGSERIAL PRIMARY KEY,
    username        VARCHAR(64) NOT NULL UNIQUE,
    email           VARCHAR(128),
    phone           VARCHAR(20),
    password_hash   VARCHAR(256) NOT NULL,
    role            VARCHAR(20) NOT NULL DEFAULT 'user',  -- user | channel | admin
    avatar          VARCHAR(256),
    status          VARCHAR(20) NOT NULL DEFAULT 'active', -- active | disabled | frozen
    token_balance   DECIMAL(20, 4) NOT NULL DEFAULT 0,    -- 当前Token余额
    invite_code     VARCHAR(32),                           -- 自己的邀请码
    invited_by      VARCHAR(64),                           -- 被谁邀请
    last_login_at   TIMESTAMP,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    
    INDEX idx_users_role (role),
    INDEX idx_users_status (status),
    INDEX idx_users_invite_code (invite_code)
);
```

#### 5.2.2 channels（渠道商表）

```sql
CREATE TABLE channels (
    id              BIGSERIAL PRIMARY KEY,
    user_id         BIGINT NOT NULL REFERENCES users(id),   -- 关联用户ID
    channel_name    VARCHAR(128) NOT NULL,
    contact_person  VARCHAR(64),
    contact_phone   VARCHAR(20),
    contact_email   VARCHAR(128),
    commission_rate DECIMAL(5, 2) DEFAULT 20.00,            -- 分成比例
    token_gift_rate DECIMAL(5, 2) DEFAULT 10.00,            -- 赠送比例
    prepaid_balance DECIMAL(20, 4) DEFAULT 0,               -- 预充值余额
    status          VARCHAR(20) NOT NULL DEFAULT 'active',
    level           VARCHAR(20) DEFAULT 'silver',           -- silver | gold | diamond | strategy
    remark          TEXT,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    
    INDEX idx_channels_user_id (user_id),
    INDEX idx_channels_status (status)
);
```

#### 5.2.3 channel_users（渠道用户关联表）

```sql
CREATE TABLE channel_users (
    id              BIGSERIAL PRIMARY KEY,
    channel_id      BIGINT NOT NULL REFERENCES channels(id),
    user_id         BIGINT NOT NULL REFERENCES users(id),
    invited_by      BIGINT REFERENCES users(id),            -- 邀请人
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    
    UNIQUE (channel_id, user_id),
    INDEX idx_channel_users_channel (channel_id),
    INDEX idx_channel_users_user (user_id)
);
```

#### 5.2.4 recharge_records（充值记录）

```sql
CREATE TABLE recharge_records (
    id              BIGSERIAL PRIMARY KEY,
    user_id         BIGINT NOT NULL REFERENCES users(id),
    channel_id      BIGINT REFERENCES channels(id),
    order_no        VARCHAR(64) NOT NULL UNIQUE,             -- 订单号
    amount          DECIMAL(12, 2) NOT NULL,                 -- 支付金额(元)
    token_amount    DECIMAL(20, 4) NOT NULL,                 -- 获得Token数
    bonus_tokens    DECIMAL(20, 4) DEFAULT 0,                -- 赠送Token数
    token_price     DECIMAL(10, 4) NOT NULL,                 -- 单价
    payment_method  VARCHAR(20) NOT NULL,                    -- wechat | alipay
    payment_status  VARCHAR(20) NOT NULL DEFAULT 'pending',  -- pending | success | failed | refunded
    payment_time    TIMESTAMP,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    
    INDEX idx_recharge_user (user_id),
    INDEX idx_recharge_channel (channel_id),
    INDEX idx_recharge_order (order_no),
    INDEX idx_recharge_status (payment_status)
);
```

#### 5.2.5 token_usage（Token 用量明细）

```sql
CREATE TABLE token_usage (
    id              BIGSERIAL PRIMARY KEY,
    user_id         BIGINT NOT NULL REFERENCES users(id),
    channel_id      BIGINT REFERENCES channels(id),
    agent_id        BIGINT REFERENCES agents(id),
    model_name      VARCHAR(64) NOT NULL,
    prompt_tokens   INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    total_tokens    INTEGER NOT NULL DEFAULT 0,
    unit_price      DECIMAL(10, 6) NOT NULL,                -- 单价
    total_cost      DECIMAL(12, 4) NOT NULL,                -- 总花费
    task_type       VARCHAR(64),                             -- chat | skill | task
    skill_name      VARCHAR(64),
    session_id      VARCHAR(64),
    status          VARCHAR(20) NOT NULL DEFAULT 'success',
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    
    INDEX idx_usage_user (user_id),
    INDEX idx_usage_channel (channel_id),
    INDEX idx_usage_model (model_name),
    INDEX idx_usage_time (created_at),
    INDEX idx_usage_session (session_id)
);

-- 按月分区（高频表）
CREATE TABLE token_usage_202606 PARTITION OF token_usage
    FOR VALUES FROM ('2026-06-01') TO ('2026-07-01');
```

#### 5.2.6 agents（智能体表）

```sql
CREATE TABLE agents (
    id              BIGSERIAL PRIMARY KEY,
    name            VARCHAR(128) NOT NULL,
    version         VARCHAR(32) NOT NULL,
    description     TEXT,
    status          VARCHAR(20) NOT NULL DEFAULT 'offline', -- online | offline | error | upgrading
    current_model   VARCHAR(64),
    config          JSONB,
    host_info       JSONB,                                  -- 部署主机信息
    last_heartbeat  TIMESTAMP,
    upgrade_status  VARCHAR(20) DEFAULT 'up_to_date',       -- up_to_date | upgrading | failed
    upgrade_version VARCHAR(32),
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    
    INDEX idx_agents_status (status),
    INDEX idx_agents_name (name)
);
```

#### 5.2.7 scheduled_tasks（定时任务表）

```sql
CREATE TABLE scheduled_tasks (
    id              BIGSERIAL PRIMARY KEY,
    user_id         BIGINT NOT NULL REFERENCES users(id),
    agent_id        BIGINT REFERENCES agents(id),
    name            VARCHAR(128) NOT NULL,
    type            VARCHAR(20) NOT NULL,                   -- cron | interval | once
    cron_expr       VARCHAR(64),
    interval_secs   INTEGER,
    run_once_at     TIMESTAMP,
    timezone        VARCHAR(64) DEFAULT 'Asia/Shanghai',
    skill_name      VARCHAR(128) NOT NULL,
    params          JSONB,
    status          VARCHAR(20) NOT NULL DEFAULT 'active',  -- active | paused | completed | failed
    last_run_at     TIMESTAMP,
    last_run_result TEXT,
    next_run_at     TIMESTAMP,
    retry_policy    JSONB,
    notify_on_fail  BOOLEAN DEFAULT TRUE,
    notify_channel  VARCHAR(20) DEFAULT 'wechat',
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    
    INDEX idx_tasks_user (user_id),
    INDEX idx_tasks_status (status),
    INDEX idx_tasks_next_run (next_run_at)
);
```

#### 5.2.8 system_config（系统配置表）

```sql
CREATE TABLE system_config (
    id              BIGSERIAL PRIMARY KEY,
    config_key      VARCHAR(128) NOT NULL UNIQUE,
    config_value    JSONB NOT NULL,
    description     TEXT,
    updated_by      BIGINT REFERENCES users(id),
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    
    INDEX idx_config_key (config_key)
);

-- 预设配置项示例
-- key: 'models'           → 所有可用大模型列表及配置
-- key: 'token_pricing'    → Token 定价规则
-- key: 'security_policy'  → 安全策略
-- key: 'gateway_config'   → 网关配置
-- key: 'low_balance_alert'→ 低余额告警阈值
```

---

## 6. 接口设计

### 6.1 API 路由总览

```
API Base: /api/v1

# 认证
POST   /auth/login                    # 登录
POST   /auth/register                 # 注册（含邀请码）
POST   /auth/refresh                  # 刷新 Token
GET    /auth/me                       # 获取当前用户信息

# 智能体
GET    /agents                        # 智能体列表
GET    /agents/:id                    # 智能体详情
POST   /agents/:id/restart            # 重启智能体
POST   /agents/:id/upgrade            # 升级智能体
GET    /agents/:id/logs               # 智能体日志

# 模型
GET    /models                        # 可用模型列表
GET    /models/:name                  # 模型详情
POST   /models/:name/switch           # 切换模型（用户端）
PUT    /models/:name                  # 更新模型配置（管理端）

# 技能
GET    /skills                        # 可用技能列表
GET    /skills/:name                  # 技能详情
POST   /skills/install                # 安装技能
POST   /skills/uninstall              # 卸载技能

# 定时任务
GET    /tasks                         # 任务列表
POST   /tasks                         # 创建任务
PUT    /tasks/:id                     # 更新任务
DELETE /tasks/:id                     # 删除任务
POST   /tasks/:id/pause               # 暂停任务
POST   /tasks/:id/resume              # 恢复任务
POST   /tasks/:id/run                 # 立即执行

# Token 用量
GET    /token/balance                 # 当前余额
GET    /token/usage                   # 用量明细（分页）
GET    /token/usage/stats             # 用量统计（图表数据）
GET    /token/usage/realtime          # WebSocket 实时用量

# 充值
POST   /recharge/create               # 创建充值订单
GET    /recharge/records              # 充值记录
POST   /recharge/notify               # 支付回调通知

# 渠道商
GET    /channel/dashboard             # 渠道商面板数据
GET    /channel/users                 # 下级用户列表
GET    /channel/users/:id/usage       # 指定用户用量
GET    /channel/revenue               # 收益统计
POST   /channel/invite-codes          # 生成邀请码
GET    /channel/invite-codes          # 邀请码列表
POST   /channel/coupons               # 生成优惠券

# 管理员
GET    /admin/dashboard               # 总览数据
GET    /admin/channels                # 渠道商列表
POST   /admin/channels                # 创建渠道商
PUT    /admin/channels/:id            # 更新渠道商
GET    /admin/users                   # 用户列表（管理端）
PUT    /admin/users/:id               # 更新用户
GET    /admin/agents                  # 所有智能体
POST   /admin/upgrade                 # 系统升级
PUT    /admin/settings                # 系统设置
```

### 6.2 WebSocket 接口

```
WS /ws/v1/connect?token=<jwt_token>

# 客户端 → 服务端
{"type": "subscribe", "channels": ["token_usage", "task_result"]}

# 服务端 → 客户端 (推送)
{"type": "token_usage", "data": {"prompt_tokens": 100, "completion_tokens": 200, "total_cost": 0.003}}
{"type": "task_result", "data": {"task_id": "task_001", "status": "success", "result": "..."}}
{"type": "low_balance", "data": {"balance": 50, "threshold": 100}}
{"type": "recharge_success", "data": {"amount": 100, "token_amount": 100000}}
```

### 6.3 关键接口详细设计

#### 6.3.1 用户登录

```
POST /api/v1/auth/login

Request:
{
    "username": "user@example.com",
    "password": "password_hash",
    "captcha_id": "uuid",
    "captcha_code": "A1B2"
}

Response 200:
{
    "code": 0,
    "data": {
        "access_token": "eyJ...",
        "refresh_token": "eyJ...",
        "expires_in": 7200,
        "user": {
            "id": 1,
            "username": "user@example.com",
            "role": "user",
            "token_balance": 10000.00
        }
    }
}

Response 401:
{
    "code": 401,
    "message": "用户名或密码错误"
}
```

#### 6.3.2 创建充值订单

```
POST /api/v1/recharge/create

Request:
{
    "amount": 100.00,                       // 充值金额（元）
    "payment_method": "wechat",             // wechat | alipay
    "channel_id": null                      // 渠道商ID（如有）
}

Response 200:
{
    "code": 0,
    "data": {
        "order_no": "RE2026060312345678",
        "amount": 100.00,
        "token_amount": 100000,              // 基础Token
        "bonus_tokens": 10000,               // 赠送Token
        "payment_url": "weixin://...",       // 支付链接
        "qrcode_url": "https://...",         // 二维码URL
        "expires_in": 300                    // 过期时间（秒）
    }
}
```

#### 6.3.3 渠道商面板

```
GET /api/v1/channel/dashboard

Response 200:
{
    "code": 0,
    "data": {
        "channel_info": {
            "name": "XX渠道商",
            "level": "gold",
            "commission_rate": 20.00,
            "prepaid_balance": 500000
        },
        "stats": {
            "total_users": 128,
            "active_users_today": 35,
            "total_revenue": 12580.50,            // 累计收益
            "this_month_revenue": 2350.80,         // 本月收益
            "this_month_usage": 2350000            // 本月用户消耗
        },
        "recent_users": [
            {"id": 1, "username": "user1", "usage_this_month": 50000, "last_active": "2026-06-03T10:00:00"},
            ...
        ],
        "revenue_trend": [
            {"date": "2026-06-01", "revenue": 120.50},
            {"date": "2026-06-02", "revenue": 85.30},
            ...
        ]
    }
}
```

---

## 7. 安全设计

### 7.1 认证与授权

| 安全层次 | 实现 | 说明 |
|---------|------|------|
| **用户认证** | JWT (access + refresh) | 双 Token 机制，access 2h 过期，refresh 7d 过期 |
| **API 鉴权** | Middleware 拦截 | 未认证接口返回 401 |
| **角色授权** | RBAC 权限模型 | admin/channel/user 三级角色 |
| **操作授权** | 敏感操作二次确认 | 用户需在 Web/微信确认后才执行 |
| **邀请制** | 邀请码绑定 | 用户注册必须使用有效邀请码 |

### 7.2 数据安全

| 安全项 | 措施 |
|--------|------|
| **密码存储** | bcrypt 哈希，加盐 |
| **传输加密** | 全链路 HTTPS |
| **敏感数据** | API Key、SSH 密钥等加密存储 (AES-256) |
| **日志脱敏** | 日志中自动过滤密码、Token、密钥 |
| **数据备份** | 每日自动备份，保留 30 天 |
| **数据隔离** | 用户间数据严格隔离，不可越权访问 |

### 7.3 智能体安全边界

```python
# guard.py - Agent 安全守卫

class SecurityGuard:
    """Agent 操作安全守卫"""
    
    # 安全级别定义
    LEVEL_SAFE = "safe"           # 自动执行
    LEVEL_SENSITIVE = "sensitive" # 需要用户确认
    LEVEL_DANGEROUS = "dangerous" # 默认禁止
    
    # 危险操作模式（正则匹配）
    DANGEROUS_PATTERNS = [
        r"rm\s+-rf\s+/\s*$",
        r"dd\s+if=.*of=\s*/dev/",
        r":\(\)\s*\{.*\};\s*:",  # Fork bomb
        r"chmod\s+777\s+/",
        r">\s*/etc/passwd",
        r"init\s+0\s*$",
        r"shutdown\s+.*-h",
        r"reboot",
        r"DROP\s+DATABASE",
        r"TRUNCATE\s+TABLE",
    ]
    
    async def check_operation(self, operation: str, context: GuardContext) -> GuardResult:
        """
        检查操作是否安全
        返回: (允许, 级别, 原因)
        """
        # 1. 检查危险操作黑名单
        for pattern in self.DANGEROUS_PATTERNS:
            if re.search(pattern, operation, re.IGNORECASE):
                return GuardResult(
                    allowed=False,
                    level=self.LEVEL_DANGEROUS,
                    reason=f"匹配到危险操作模式: {pattern}"
                )
        
        # 2. 检查操作级别
        level = self._classify_operation(operation, context)
        
        if level == self.LEVEL_SAFE:
            return GuardResult(allowed=True, level=level)
        
        elif level == self.LEVEL_SENSITIVE:
            # 需要用户确认
            if await self._require_confirmation(context):
                return GuardResult(allowed=True, level=level)
            else:
                return GuardResult(
                    allowed=False,
                    level=level,
                    reason="需要用户授权确认",
                    requires_confirmation=True
                )
        
        else:  # DANGEROUS
            return GuardResult(
                allowed=False,
                level=level,
                reason="危险操作，默认禁止"
            )
```

---

## 8. 部署架构

### 8.1 一键安装流程

```
install.sh
    │
    ├── 1. 环境检测
    │   ├── OS 检测 (Windows/MacOS/Linux/国产OS)
    │   ├── CPU 架构检测 (x86_64/ARM64)
    │   ├── Python 版本检测 (>= 3.10)
    │   ├── Docker 检测（可选）
    │   └── 端口冲突检测
    │
    ├── 2. 依赖安装
    │   ├── 系统依赖（自动识别 OS 包管理器）
    │   ├── Python 依赖（国内镜像源）
    │   └── 初始化虚拟环境
    │
    ├── 3. 配置生成
    │   ├── 生成配置文件
    │   ├── 初始化数据库（建表/迁移）
    │   └── 创建管理员账号
    │
    ├── 4. 启动服务
    │   ├── 启动 Agent Core
    │   ├── 启动 Console Backend
    │   ├── 启动 Task Scheduler
    │   └── 启动 Nginx Gateway
    │
    └── 5. 安装完成
        ├── 输出访问地址
        ├── 输出管理员账号密码
        └── 启动健康检查
```

### 8.2 容器化部署（推荐）

```yaml
# docker-compose.yml
version: '3.8'

services:
  postgres:
    image: postgres:15
    environment:
      POSTGRES_DB: agent_platform
      POSTGRES_USER: agent
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    volumes:
      - pgdata:/var/lib/postgresql/data
    networks:
      - agent_net
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U agent"]
      interval: 10s

  redis:
    image: redis:7-alpine
    volumes:
      - redisdata:/data
    networks:
      - agent_net

  agent-core:
    build: ./agent-core
    depends_on:
      - postgres
      - redis
    environment:
      DB_URL: postgresql://agent:${DB_PASSWORD}@postgres/agent_platform
      REDIS_URL: redis://redis:6379/0
      MODEL_CONFIG: ${MODEL_CONFIG}
    volumes:
      - ./skills:/app/skills
      - ./config:/app/config
    networks:
      - agent_net
    restart: unless-stopped

  console-backend:
    build: ./console-backend
    depends_on:
      - postgres
      - redis
    environment:
      DB_URL: postgresql://agent:${DB_PASSWORD}@postgres/agent_platform
      REDIS_URL: redis://redis:6379/0
    networks:
      - agent_net
    restart: unless-stopped

  task-scheduler:
    build: ./task-scheduler
    depends_on:
      - postgres
      - redis
    environment:
      DB_URL: postgresql://agent:${DB_PASSWORD}@postgres/agent_platform
      REDIS_URL: redis://redis:6379/0
    networks:
      - agent_net
    restart: unless-stopped

  nginx:
    image: nginx:alpine
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx/conf.d:/etc/nginx/conf.d
      - ./console-frontend/dist:/usr/share/nginx/html
    depends_on:
      - console-backend
      - agent-core
    networks:
      - agent_net
    restart: unless-stopped

volumes:
  pgdata:
  redisdata:

networks:
  agent_net:
    driver: bridge
```

### 8.3 国产化适配

| 环境 | 适配状态 | 备注 |
|------|---------|------|
| **芯片** | | |
| x86_64 | ✅ 原生支持 | Intel/AMD |
| ARM64 | ✅ 支持 | 华为鲲鹏、Apple Silicon |
| 飞腾 | ✅ 支持 | FT-2000+/S2500 |
| 海光 | ✅ 支持 | Hygon x86 兼容 |
| 龙芯 | 🔄 开发中 | LoongArch 架构 |
| 申威 | 🔄 开发中 | SW 架构 |
| **操作系统** | | |
| Linux (CentOS/Ubuntu/Debian) | ✅ 原生支持 | |
| 麒麟OS | ✅ 支持 | |
| 统信 UOS | ✅ 支持 | |
| macOS | ✅ 支持 | 开发环境 |
| Windows | ✅ 支持 | WSL2 / 原生 |

---

## 9. 开发计划

### 9.1 阶段划分

```
Phase 1 (第1-4周) — 基础框架
├── Hermes Agent 改造（移除国外依赖）
├── Gateway 安全加固
├── 模型 Hub 接入（首批 3-5 家模型）
├── 数据库建表、基础 API
├── 用户认证系统
└── 一键安装脚本（Linux/MacOS）

Phase 2 (第5-8周) — 核心功能
├── 技能引擎（注册/加载/执行）
├── 运营助理技能包
├── 市场助理技能包
├── 运维助理技能包
├── 定时任务调度引擎
├── 管理平台前端（用户端）
└── Token 用量统计

Phase 3 (第9-12周) — 管理平台
├── 渠道商管理系统
├── 充值系统（微信/支付宝）
├── 智能体远程管理
├── 远程升级系统
├── WebSocket 实时推送
├── 低余额告警
└── 安全策略管理

Phase 4 (第13-16周) — 完善与测试
├── 全链路安全测试
├── 性能压测与优化
├── 国产化环境适配测试
├── 文档完善
├── 邀请码/优惠券系统
└── 数据看板优化
```

### 9.2 技术栈总结

| 层级 | 技术选型 |
|------|---------|
| **Agent Core** | Python 3.11+, 基于 Hermes Agent 改造 |
| **Console Backend** | FastAPI, SQLAlchemy, Alembic, Celery |
| **Console Frontend** | Vue 3, Element Plus, ECharts, Pinia |
| **数据库** | PostgreSQL 15, Redis 7 |
| **消息** | Redis Stream / WebSocket |
| **部署** | Docker, Docker Compose |
| **反向代理** | Nginx / OpenResty |
| **支付** | 微信支付 (JSAPI/H5), 支付宝 (Web/H5) |
| **监控** | Prometheus + Grafana (可选) |

---

## 附录

### A. 术语表

| 术语 | 说明 |
|------|------|
| **Agent** | AI 智能体，自主执行任务的程序实体 |
| **Skill** | 技能，Agent 可调用的能力模块 |
| **Tool** | 工具，Agent 执行具体操作的接口 |
| **Memory** | Agent 的记忆系统，存储和检索上下文 |
| **Model Hub** | 模型中心，统一管理各类国产大模型 |
| **Token** | 计费单位，按模型调用量计算 |
| **Console** | 管理控制台 |

### B. 配置文件示例

```yaml
# config.yaml
app:
  name: "国产AI智能体"
  version: "1.0.0"
  debug: false

server:
  host: "0.0.0.0"
  port: 8000
  workers: 4

database:
  url: "postgresql://agent:password@localhost:5432/agent_platform"
  pool_size: 10
  max_overflow: 20

redis:
  url: "redis://localhost:6379/0"

models:
  default_provider: "qwen"
  routing_enabled: true
  providers:
    qwen:
      api_key: "${QWEN_API_KEY}"
      base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1"
      models:
        - name: "qwen-turbo"
          type: "chat"
          pricing: 0.001  # 元/千token
        - name: "qwen-max"
          type: "chat"
          pricing: 0.002
    deepseek:
      api_key: "${DEEPSEEK_API_KEY}"
      base_url: "https://api.deepseek.com/v1"
      models:
        - name: "deepseek-chat"
          type: "chat"
          pricing: 0.001
        - name: "deepseek-reasoner"
          type: "chat"
          pricing: 0.004

security:
  jwt_secret: "${JWT_SECRET}"
  jwt_access_expire: 7200
  jwt_refresh_expire: 604800
  rate_limit: 100  # 每分钟最大请求数
  dangerous_operations: []
```

---

> **文档结束**
>
> 本文档为系统设计初稿，实际开发中可能根据需求调整。
