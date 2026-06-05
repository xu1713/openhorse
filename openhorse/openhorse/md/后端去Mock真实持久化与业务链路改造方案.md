# 后端去 Mock：真实持久化与业务链路改造方案

## 0. 当前结论

当前项目已经完成了第一步：

```text
前端页面内 mock 数据 -> 后端 API
```

也就是说，前端已经开始调用：

```text
GET    /api/admin/providers/domestic
POST   /api/admin/providers/{id}/enable
POST   /api/admin/providers/{id}/disable
POST   /api/admin/providers/{id}/test

GET    /api/admin/accounts
POST   /api/admin/accounts/{id}/enable
POST   /api/admin/accounts/{id}/disable
POST   /api/admin/accounts/{id}/reset-password
DELETE /api/admin/accounts/{id}

GET    /api/recharge/balance
GET    /api/recharge/orders
POST   /api/recharge/orders
POST   /api/recharge/orders/{id}/cancel

GET    /api/admin/dashboard/summary
GET    /api/admin/dashboard/users-ranking/recharge
GET    /api/admin/dashboard/users-ranking/token
```

但后端仍然不是完整真实业务：

```text
前端 -> 后端 API：已连接
后端 API -> 真实持久化：未完成
后端 API -> 真实账号体系：未完成
后端 API -> 真实支付链路：未完成
后端 API -> Hermes runtime 模型配置：未完成
后端 API -> 真实统计聚合：未完成
```

核心 mock 位置仍集中在：

```text
hermes_cli/web_server_extensions.py
```

认证相关硬编码仍在：

```text
hermes_cli/web_server.py
```

已有可复用的真实落盘和配置能力：

```text
hermes_cli/web_server.py
  ADMIN_PUBLISHED_DIR = ~/.hermes/data/admin-published
  announcements.json
  skills.json
  models.json

hermes_cli/config.py
  load_config()
  save_config()
  save_env_value()
  get_env_value()
  get_hermes_home()
```

## 1. 目标状态

最终目标不是简单把内存数组写成 JSON，而是形成完整业务闭环：

```text
账号登录 -> 真实用户表
账号状态 -> 登录鉴权生效
渠道商配置 -> 持久化
API Key -> 安全保存到 .env 或 auth store
启用渠道商 -> 写入 config.yaml 和 .env
测试连接 -> 请求真实 provider API
充值订单 -> 真实订单表
支付回调 -> 验签、入账、幂等
余额 -> 钱包流水聚合
数据面板 -> 从真实订单、钱包、用量、用户表聚合
审计日志 -> 关键管理操作可追踪
```

## 2. 推荐技术路线

### 2.1 使用 PostgreSQL 作为生产主库

参考 `E:\cowhorse平台\国产AI智能体系统设计文档.md` 第 5 节，本系统的正式数据库应以 PostgreSQL 为主，而不是 SQLite。

推荐生产数据库：

```text
PostgreSQL 15+
```

推荐连接配置：

```text
OPENHORSE_DATABASE_URL=postgresql://openhorse:<password>@127.0.0.1:5432/openhorse
```

原因：

1. 系统设计文档中的表结构使用了 `BIGSERIAL`、`JSONB`、索引和 `token_usage` 按月分区，明显是 PostgreSQL 风格。
2. `token_usage` 是高频写入表，需要分区、索引、聚合优化和长期归档能力。
3. 充值、支付回调、钱包流水需要事务、唯一约束、行级锁和幂等控制。
4. 渠道商、用户、智能体、定时任务、系统配置属于平台级多用户数据，后续会超过本机 JSON/SQLite 的适用边界。
5. SQLite 只适合本地开发或单机演示，不应作为最终生产方案。

本地开发可选：

```text
开发环境可以临时使用 SQLite 适配层，但数据库设计、字段类型、迁移脚本和业务逻辑必须以 PostgreSQL 为准。
```

建议新增文件：

```text
hermes_cli/openhorse_db.py
hermes_cli/openhorse_auth.py
hermes_cli/openhorse_providers.py
hermes_cli/openhorse_recharge.py
hermes_cli/openhorse_dashboard.py
hermes_cli/openhorse_audit.py
hermes_cli/openhorse_migrations.py
```

如果想先少建文件，也可以先只建：

```text
hermes_cli/openhorse_store.py
```

但长期建议按业务域拆分。

### 2.2 不要把 API Key 存进数据库明文字段

渠道商表只保存：

```text
api_key_env_name
api_key_configured
api_key_preview
```

真实 API Key 使用现有能力保存：

```python
from hermes_cli.config import save_env_value
save_env_value("DEEPSEEK_API_KEY", api_key)
```

前端永远只拿到：

```json
{
  "apiKeyConfigured": true,
  "apiKeyPreview": "sk-***abcd"
}
```

不要返回明文 `apiKey`。

### 2.3 账号、充值、钱包必须用事务

支付回调成功时必须在同一个事务中完成：

```text
1. 锁定订单
2. 判断订单是否已支付
3. 更新订单为 paid
4. 写钱包入账流水
5. 更新用户 token_balance
6. 写支付回调记录
7. 写审计日志
```

这样才能避免重复回调导致重复入账。

### 2.4 生产性能必须项

为了满足“高并发写入 + 大量 token_usage 明细 + 支付订单 + 多用户/渠道商运营统计”，PostgreSQL 方案必须同时实现以下四项，而不是只建表：

```text
1. 数据库连接池
   使用 psycopg_pool 或 asyncpg pool，所有 API 请求复用连接池，不允许每个请求临时创建新连接。

2. token_usage 自动分区
   token_usage 必须按 created_at 自动创建月分区或日分区，不能只手工创建 token_usage_202606 示例分区。

3. 高频查询组合索引
   按实际接口补充组合索引，例如：
   (user_id, created_at)
   (channel_id, created_at)
   (model_name, created_at)
   (session_id, created_at)
   recharge_records(user_id, created_at)
   recharge_records(channel_id, payment_time)

4. 数据面板聚合表
   当 dashboard 查询量或 token_usage 明细量变大时，必须增加日/月聚合表，避免每次请求都扫描明细分区。
```

这些要求应作为上线前验收项。如果只完成表结构而没有连接池、自动分区、组合索引和聚合表策略，该方案仍不能算满足生产目标。

## 3. 数据库设计

本章数据库设计以 `E:\cowhorse平台\国产AI智能体系统设计文档.md` 第 5 节为主线，采用 PostgreSQL 语法和平台级表结构。当前 OpenHorse 去 mock 的实现应向这些表落地，而不是另起一套 SQLite 专用模型。

### 3.0 PostgreSQL 基础约定

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;
```

推荐约定：

```text
主键：BIGSERIAL 或 UUID，生产平台建议逐步使用 UUID
时间：TIMESTAMPTZ，统一保存带时区时间
金额：DECIMAL，不使用 FLOAT/REAL
Token：DECIMAL(20, 4) 或 BIGINT，取决于业务是否允许小数 Token
JSON：使用 JSONB
高频明细：token_usage 按月分区
```

推荐补充更新时间触发器：

```sql
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
```

### 3.1 users 用户表

对齐系统设计文档 `5.2.1 users`，同时满足当前登录、账号管理和余额展示。

```sql
CREATE TABLE IF NOT EXISTS users (
  id              BIGSERIAL PRIMARY KEY,
  username        VARCHAR(64) NOT NULL UNIQUE,
  email           VARCHAR(128),
  phone           VARCHAR(20),
  password_hash   VARCHAR(256) NOT NULL,
  role            VARCHAR(20) NOT NULL DEFAULT 'user'
                  CHECK (role IN ('user', 'channel', 'admin')),
  avatar          VARCHAR(256),
  status          VARCHAR(20) NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'disabled', 'frozen')),
  token_balance   DECIMAL(20, 4) NOT NULL DEFAULT 0,
  invite_code     VARCHAR(32),
  invited_by      VARCHAR(64),
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at   TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
CREATE INDEX IF NOT EXISTS idx_users_invite_code ON users(invite_code);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at);
```

用途：

```text
替代 web_server.py 里的 _AUTH_USERS
替代 web_server_extensions.py 里的 _ACCOUNTS
支撑账号管理、登录鉴权、余额展示、渠道邀请关系
```

### 3.2 auth_sessions 登录会话表

系统设计文档第 5 节没有展开 session 表，但当前 OpenHorse 有 Bearer token 机制，必须落库替代 `_AUTH_TOKENS`。

```sql
CREATE TABLE IF NOT EXISTS auth_sessions (
  token           VARCHAR(128) PRIMARY KEY,
  user_id         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  username        VARCHAR(64) NOT NULL,
  role            VARCHAR(20) NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at      TIMESTAMPTZ NOT NULL,
  revoked_at      TIMESTAMPTZ,
  user_agent      TEXT,
  ip_address      INET
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires ON auth_sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_revoked ON auth_sessions(revoked_at);
```

用途：

```text
替代 web_server.py 里的 _AUTH_SESSIONS / _AUTH_TOKENS
服务重启后登录态仍可校验
禁用账号时可批量 revoke token
```

### 3.3 channels 渠道商表

注意：这里的 `channels` 是业务渠道商，不是大模型供应商。它对齐系统设计文档 `5.2.2 channels`，用于渠道分成、邀请和预充值。

```sql
CREATE TABLE IF NOT EXISTS channels (
  id              BIGSERIAL PRIMARY KEY,
  user_id         BIGINT NOT NULL REFERENCES users(id),
  channel_name    VARCHAR(128) NOT NULL,
  contact_person  VARCHAR(64),
  contact_phone   VARCHAR(20),
  contact_email   VARCHAR(128),
  commission_rate DECIMAL(5, 2) DEFAULT 20.00,
  token_gift_rate DECIMAL(5, 2) DEFAULT 10.00,
  prepaid_balance DECIMAL(20, 4) DEFAULT 0,
  status          VARCHAR(20) NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'disabled', 'frozen')),
  level           VARCHAR(20) DEFAULT 'silver'
                  CHECK (level IN ('silver', 'gold', 'diamond', 'strategy')),
  remark          TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_channels_user_id ON channels(user_id);
CREATE INDEX IF NOT EXISTS idx_channels_status ON channels(status);
```

用途：

```text
支撑平台业务渠道商
支撑充值订单 channel_id
支撑渠道用户和分成统计
```

### 3.4 channel_users 渠道用户关联表

对齐系统设计文档 `5.2.3 channel_users`。

```sql
CREATE TABLE IF NOT EXISTS channel_users (
  id              BIGSERIAL PRIMARY KEY,
  channel_id      BIGINT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  user_id         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invited_by      BIGINT REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (channel_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_channel_users_channel ON channel_users(channel_id);
CREATE INDEX IF NOT EXISTS idx_channel_users_user ON channel_users(user_id);
```

### 3.5 model_providers 大模型供应商表

当前代码中的“渠道商管理”实际管理的是国产大模型供应商，如 DeepSeek、Qwen、Zhipu、Kimi。为避免与业务渠道商 `channels` 混淆，生产库中建议命名为 `model_providers`，不要继续叫 `domestic_providers` 作为核心业务表。

```sql
CREATE TABLE IF NOT EXISTS model_providers (
  id                VARCHAR(64) PRIMARY KEY,
  vendor            VARCHAR(64) NOT NULL,
  display_name      VARCHAR(128) NOT NULL,
  api_mode          VARCHAR(32) NOT NULL DEFAULT 'http_api',
  base_url          TEXT NOT NULL,
  api_key_env_name  VARCHAR(128),
  status            VARCHAR(20) NOT NULL DEFAULT 'developing'
                    CHECK (status IN ('completed', 'developing', 'disabled', 'gray')),
  enabled           BOOLEAN NOT NULL DEFAULT FALSE,
  is_default        BOOLEAN NOT NULL DEFAULT FALSE,
  last_tested_at    TIMESTAMPTZ,
  last_test_status  VARCHAR(20),
  last_test_message TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_model_providers_vendor ON model_providers(vendor);
CREATE INDEX IF NOT EXISTS idx_model_providers_enabled ON model_providers(enabled);
CREATE INDEX IF NOT EXISTS idx_model_providers_status ON model_providers(status);
```

### 3.6 model_provider_models 大模型目录表

```sql
CREATE TABLE IF NOT EXISTS model_provider_models (
  id                  VARCHAR(128) PRIMARY KEY,
  provider_id         VARCHAR(64) NOT NULL REFERENCES model_providers(id) ON DELETE CASCADE,
  name                VARCHAR(128) NOT NULL,
  model               VARCHAR(128) NOT NULL,
  description         TEXT NOT NULL DEFAULT '',
  context_window      INTEGER,
  supports_tools      BOOLEAN NOT NULL DEFAULT FALSE,
  supports_vision     BOOLEAN NOT NULL DEFAULT FALSE,
  supports_reasoning  BOOLEAN NOT NULL DEFAULT FALSE,
  enabled             BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order          INTEGER NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(provider_id, model)
);

CREATE INDEX IF NOT EXISTS idx_provider_models_provider ON model_provider_models(provider_id);
CREATE INDEX IF NOT EXISTS idx_provider_models_model ON model_provider_models(model);
```

用途：

```text
替代 web_server_extensions.py 里的 _DOMESTIC_PROVIDERS
支撑管理端模型供应商配置
支撑用户端模型广场/模型选择
```

### 3.7 recharge_records 充值记录表

对齐系统设计文档 `5.2.4 recharge_records`，并补充支付链接、二维码、支付平台订单号等当前充值页需要的字段。

```sql
CREATE TABLE IF NOT EXISTS recharge_records (
  id                BIGSERIAL PRIMARY KEY,
  user_id           BIGINT NOT NULL REFERENCES users(id),
  channel_id        BIGINT REFERENCES channels(id),
  order_no          VARCHAR(64) NOT NULL UNIQUE,
  amount            DECIMAL(12, 2) NOT NULL,
  token_amount      DECIMAL(20, 4) NOT NULL,
  bonus_tokens      DECIMAL(20, 4) DEFAULT 0,
  token_price       DECIMAL(10, 4) NOT NULL,
  payment_method    VARCHAR(20) NOT NULL CHECK (payment_method IN ('wechat', 'alipay', 'sandbox')),
  payment_status    VARCHAR(20) NOT NULL DEFAULT 'pending'
                    CHECK (payment_status IN ('pending', 'success', 'failed', 'refunded', 'cancelled', 'expired')),
  payment_provider  VARCHAR(32),
  payment_url       TEXT,
  qr_code_url       TEXT,
  provider_order_id VARCHAR(128),
  payment_time      TIMESTAMPTZ,
  expired_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recharge_user ON recharge_records(user_id);
CREATE INDEX IF NOT EXISTS idx_recharge_channel ON recharge_records(channel_id);
CREATE INDEX IF NOT EXISTS idx_recharge_order ON recharge_records(order_no);
CREATE INDEX IF NOT EXISTS idx_recharge_status ON recharge_records(payment_status);
CREATE INDEX IF NOT EXISTS idx_recharge_created_at ON recharge_records(created_at);
CREATE INDEX IF NOT EXISTS idx_recharge_payment_time ON recharge_records(payment_time);
CREATE INDEX IF NOT EXISTS idx_recharge_user_created ON recharge_records(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_recharge_user_status_created ON recharge_records(user_id, payment_status, created_at);
CREATE INDEX IF NOT EXISTS idx_recharge_channel_payment_time ON recharge_records(channel_id, payment_time);
CREATE INDEX IF NOT EXISTS idx_recharge_status_payment_time ON recharge_records(payment_status, payment_time);
```

用途：

```text
替代 web_server_extensions.py 里的 _RECHARGE_ORDERS
替代 _ORDER_COUNTER
支撑充值记录、支付回调、渠道分成、数据面板充值统计
```

### 3.8 wallet_ledger 钱包流水表

系统设计文档中 users 有 `token_balance`，recharge_records 和 token_usage 分别记录入账和消耗。为保证余额可审计，建议保留钱包流水表。

```sql
CREATE TABLE IF NOT EXISTS wallet_ledger (
  id              BIGSERIAL PRIMARY KEY,
  user_id         BIGINT NOT NULL REFERENCES users(id),
  channel_id      BIGINT REFERENCES channels(id),
  delta_tokens    DECIMAL(20, 4) NOT NULL,
  balance_after   DECIMAL(20, 4) NOT NULL,
  reason          VARCHAR(32) NOT NULL
                  CHECK (reason IN ('recharge', 'usage', 'refund', 'admin_adjustment', 'bonus')),
  source_type     VARCHAR(32),
  source_id       VARCHAR(128),
  remark          TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallet_ledger_user ON wallet_ledger(user_id);
CREATE INDEX IF NOT EXISTS idx_wallet_ledger_channel ON wallet_ledger(channel_id);
CREATE INDEX IF NOT EXISTS idx_wallet_ledger_reason ON wallet_ledger(reason);
CREATE INDEX IF NOT EXISTS idx_wallet_ledger_created_at ON wallet_ledger(created_at);
CREATE INDEX IF NOT EXISTS idx_wallet_ledger_source ON wallet_ledger(source_type, source_id);
```

### 3.9 token_usage Token 用量明细表

对齐系统设计文档 `5.2.5 token_usage`。这是高频表，必须按时间分区。

```sql
CREATE TABLE IF NOT EXISTS token_usage (
  id                  BIGSERIAL,
  user_id             BIGINT NOT NULL REFERENCES users(id),
  channel_id          BIGINT REFERENCES channels(id),
  agent_id            BIGINT,
  model_name          VARCHAR(128) NOT NULL,
  model_provider      VARCHAR(64),
  prompt_tokens       INTEGER NOT NULL DEFAULT 0,
  completion_tokens   INTEGER NOT NULL DEFAULT 0,
  total_tokens        INTEGER NOT NULL DEFAULT 0,
  unit_price          DECIMAL(10, 6) NOT NULL DEFAULT 0,
  total_cost          DECIMAL(12, 4) NOT NULL DEFAULT 0,
  task_type           VARCHAR(64),
  skill_name          VARCHAR(128),
  session_id          VARCHAR(128),
  status              VARCHAR(20) NOT NULL DEFAULT 'success'
                      CHECK (status IN ('success', 'failed', 'cancelled')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

CREATE INDEX IF NOT EXISTS idx_usage_user ON token_usage(user_id);
CREATE INDEX IF NOT EXISTS idx_usage_channel ON token_usage(channel_id);
CREATE INDEX IF NOT EXISTS idx_usage_model ON token_usage(model_name);
CREATE INDEX IF NOT EXISTS idx_usage_time ON token_usage(created_at);
CREATE INDEX IF NOT EXISTS idx_usage_session ON token_usage(session_id);
CREATE INDEX IF NOT EXISTS idx_usage_user_time ON token_usage(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_usage_channel_time ON token_usage(channel_id, created_at);
CREATE INDEX IF NOT EXISTS idx_usage_model_time ON token_usage(model_name, created_at);
CREATE INDEX IF NOT EXISTS idx_usage_session_time ON token_usage(session_id, created_at);
```

示例月分区：

```sql
CREATE TABLE IF NOT EXISTS token_usage_202606 PARTITION OF token_usage
  FOR VALUES FROM ('2026-06-01') TO ('2026-07-01');
```

生产要求：

```text
示例分区只能用于说明。实际实现必须自动创建未来分区，不能依赖人工每月执行 CREATE TABLE。
```

建议新增自动分区函数：

```sql
CREATE OR REPLACE FUNCTION ensure_token_usage_month_partition(target_date DATE)
RETURNS VOID AS $$
DECLARE
  start_date DATE := date_trunc('month', target_date)::DATE;
  end_date   DATE := (date_trunc('month', target_date) + INTERVAL '1 month')::DATE;
  table_name TEXT := 'token_usage_' || to_char(start_date, 'YYYYMM');
BEGIN
  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS %I PARTITION OF token_usage FOR VALUES FROM (%L) TO (%L)',
    table_name,
    start_date,
    end_date
  );

  EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (user_id, created_at)', table_name || '_user_time_idx', table_name);
  EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (channel_id, created_at)', table_name || '_channel_time_idx', table_name);
  EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (model_name, created_at)', table_name || '_model_time_idx', table_name);
  EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (session_id, created_at)', table_name || '_session_time_idx', table_name);
END;
$$ LANGUAGE plpgsql;
```

应用启动或定时任务中必须预创建分区：

```text
启动时：创建当前月、下月分区
定时任务：每天检查并预创建未来 2-3 个月分区
历史归档：按保留策略 detach/drop 老分区或转入冷库
```

用途：

```text
数据面板 Token 消耗统计
用户 Token 消耗排行
渠道商消耗统计
余额扣减依据
```

如果当前 Hermes runtime 暂时还没有按用户绑定 usage，可以先从已有 analytics/session DB 做聚合，再逐步补 `user_id`、`channel_id`。

### 3.10 agents 智能体表

对齐系统设计文档 `5.2.6 agents`。

```sql
CREATE TABLE IF NOT EXISTS agents (
  id              BIGSERIAL PRIMARY KEY,
  name            VARCHAR(128) NOT NULL,
  version         VARCHAR(32) NOT NULL,
  description     TEXT,
  status          VARCHAR(20) NOT NULL DEFAULT 'offline'
                  CHECK (status IN ('online', 'offline', 'error', 'upgrading')),
  current_model   VARCHAR(128),
  config          JSONB,
  host_info       JSONB,
  last_heartbeat  TIMESTAMPTZ,
  upgrade_status  VARCHAR(20) DEFAULT 'up_to_date'
                  CHECK (upgrade_status IN ('up_to_date', 'upgrading', 'failed')),
  upgrade_version VARCHAR(32),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agents_status ON agents(status);
CREATE INDEX IF NOT EXISTS idx_agents_name ON agents(name);
```

### 3.11 scheduled_tasks 定时任务表

对齐系统设计文档 `5.2.7 scheduled_tasks`。

```sql
CREATE TABLE IF NOT EXISTS scheduled_tasks (
  id              BIGSERIAL PRIMARY KEY,
  user_id         BIGINT NOT NULL REFERENCES users(id),
  agent_id        BIGINT REFERENCES agents(id),
  name            VARCHAR(128) NOT NULL,
  type            VARCHAR(20) NOT NULL CHECK (type IN ('cron', 'interval', 'once')),
  cron_expr       VARCHAR(64),
  interval_secs   INTEGER,
  run_once_at     TIMESTAMPTZ,
  timezone        VARCHAR(64) DEFAULT 'Asia/Shanghai',
  skill_name      VARCHAR(128) NOT NULL,
  params          JSONB,
  status          VARCHAR(20) NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'paused', 'completed', 'failed')),
  last_run_at     TIMESTAMPTZ,
  last_run_result TEXT,
  next_run_at     TIMESTAMPTZ,
  retry_policy    JSONB,
  notify_on_fail  BOOLEAN DEFAULT TRUE,
  notify_channel  VARCHAR(20) DEFAULT 'wechat',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tasks_user ON scheduled_tasks(user_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON scheduled_tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_next_run ON scheduled_tasks(next_run_at);
```

### 3.12 system_config 系统配置表

对齐系统设计文档 `5.2.8 system_config`。平台级模型列表、Token 定价、安全策略、网关配置、低余额告警等应进入此表。Hermes 本机 runtime 仍可同步写入 `config.yaml` 和 `.env`。

```sql
CREATE TABLE IF NOT EXISTS system_config (
  id              BIGSERIAL PRIMARY KEY,
  config_key      VARCHAR(128) NOT NULL UNIQUE,
  config_value    JSONB NOT NULL,
  description     TEXT,
  updated_by      BIGINT REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_config_key ON system_config(config_key);
```

预设配置项：

```text
models            -> 所有可用大模型列表及配置
token_pricing     -> Token 定价规则
security_policy   -> 安全策略
gateway_config    -> 网关配置
low_balance_alert -> 低余额告警阈值
```

### 3.13 payment_callbacks 支付回调审计表

系统设计文档没有单独列出回调表，但真实支付链路必须保留原始回调和处理状态。

```sql
CREATE TABLE IF NOT EXISTS payment_callbacks (
  id                BIGSERIAL PRIMARY KEY,
  payment_method    VARCHAR(20) NOT NULL,
  provider_order_id VARCHAR(128),
  order_no          VARCHAR(64),
  raw_payload       JSONB NOT NULL,
  signature_valid   BOOLEAN NOT NULL DEFAULT FALSE,
  processed         BOOLEAN NOT NULL DEFAULT FALSE,
  error_message     TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_callbacks_order ON payment_callbacks(order_no);
CREATE INDEX IF NOT EXISTS idx_payment_callbacks_provider_order ON payment_callbacks(provider_order_id);
CREATE INDEX IF NOT EXISTS idx_payment_callbacks_created_at ON payment_callbacks(created_at);
```

### 3.14 audit_logs 审计日志表

```sql
CREATE TABLE IF NOT EXISTS audit_logs (
  id              BIGSERIAL PRIMARY KEY,
  actor_user_id   BIGINT REFERENCES users(id),
  actor_username  VARCHAR(64),
  action          VARCHAR(128) NOT NULL,
  target_type     VARCHAR(64) NOT NULL,
  target_id       VARCHAR(128),
  detail_json     JSONB,
  ip_address      INET,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor_user_id);
CREATE INDEX IF NOT EXISTS idx_audit_target ON audit_logs(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs(created_at);
```

用途：

```text
管理员启停模型供应商
账号禁用/启用
重置密码
订单取消/支付确认
配置变更
```
## 4. 新增后端基础模块

### 4.1 hermes_cli/openhorse_db.py

职责：

```text
1. 读取 OPENHORSE_DATABASE_URL
2. 初始化 PostgreSQL 连接池
3. 执行或调度数据库迁移
4. 提供 get_connection()
5. 提供 transaction() 上下文管理器
6. 提供 seed_default_users()
```

连接池要求：

```text
同步 FastAPI 路由：优先使用 psycopg_pool.ConnectionPool
异步 FastAPI 路由：可以使用 asyncpg.create_pool()
最小连接数、最大连接数、超时必须可配置
连接池在 dashboard 启动时初始化，在服务关闭时关闭
```

推荐环境变量：

```text
OPENHORSE_DATABASE_URL=postgresql://openhorse:<password>@127.0.0.1:5432/openhorse
OPENHORSE_DB_POOL_MIN=2
OPENHORSE_DB_POOL_MAX=20
OPENHORSE_DB_POOL_TIMEOUT=10
```

建议接口：

```python
def get_database_url() -> str: ...
def init_openhorse_db_pool() -> None: ...
def close_openhorse_db_pool() -> None: ...
def run_migrations() -> None: ...
def ensure_token_usage_partitions(months_ahead: int = 3) -> None: ...
def get_connection() -> Connection: ...
@contextmanager
def transaction() -> Iterator[Connection]: ...
```

注意：

```text
所有写操作都必须走 transaction()
所有时间字段使用 TIMESTAMPTZ
本地开发可以用 psycopg/asyncpg 直连，生产环境必须配置连接池
迁移脚本必须幂等，不要在接口处理函数里临时 CREATE TABLE
```

### 4.2 hermes_cli/openhorse_auth.py

职责：

```text
1. 密码哈希
2. 登录校验
3. token 创建、读取、撤销
4. 账号启用/禁用后影响鉴权
5. 管理员权限校验
```

建议使用标准库：

```python
hashlib.pbkdf2_hmac()
secrets.token_urlsafe()
secrets.compare_digest()
```

不要继续保存明文密码：

```text
root / 123456
user / 123456
```

可以在首次初始化时 seed 这两个默认账号，但必须写入哈希。

### 4.3 hermes_cli/openhorse_providers.py

职责：

```text
1. provider 列表读取
2. provider 新增/编辑/启用/禁用
3. API Key 写入 .env
4. 启用 provider 时写入 config.yaml
5. 真实测试连接
```

需要复用：

```python
from hermes_cli.config import load_config, save_config, save_env_value, get_env_value
```

### 4.4 hermes_cli/openhorse_recharge.py

职责：

```text
1. 创建充值订单
2. 读取订单
3. 取消订单
4. 支付回调处理
5. 钱包入账
6. WebSocket 通知
```

第一版可以先做“手动支付完成”或“沙箱支付”：

```text
POST /api/recharge/orders/{id}/complete
```

但必须走真实 DB 事务，不再改内存数组。

### 4.5 hermes_cli/openhorse_dashboard.py

职责：

```text
1. 聚合充值金额
2. 聚合订单数量
3. 聚合用户数量
4. 聚合 token usage
5. 返回排行榜
```

### 4.6 hermes_cli/openhorse_audit.py

职责：

```text
1. 写 audit_logs
2. 给所有管理端关键操作留痕
```

## 5. 按模块改造说明

## 5.1 账号管理：从硬编码用户到真实用户表

### 当前 mock 位置

```text
hermes_cli/web_server.py
  _AUTH_USERS
  _AUTH_SESSIONS
  _AUTH_TOKENS

hermes_cli/web_server_extensions.py
  _ACCOUNTS
```

### 改造目标

```text
登录读取 users 表
session token 写入 auth_sessions 表
GET /api/admin/accounts 读取 users 表
禁用账号后无法登录
禁用账号后已有 token 失效
重置密码生成随机临时密码并写入 password_hash
删除用户需要检查角色和关联订单
```

### 需要修改

```text
hermes_cli/web_server.py
  auth_login()
  auth_me()
  _get_auth_user()
  _require_admin()

hermes_cli/web_server_extensions.py
  get_admin_accounts()
  enable_account()
  disable_account()
  reset_account_password()
  delete_account()
```

### 实施步骤

1. 新增 `openhorse_db.py` 并创建 `users`、`auth_sessions` 表。
2. 服务启动或第一次访问时调用 `init_openhorse_db()`。
3. 首次初始化时写入默认账号：

```text
root / 123456 / admin
user / 123456 / user
```

4. `auth_login()` 改成：

```text
查询 users.username
校验 status = active
校验 password_hash
生成 token
写 auth_sessions
更新 last_login_at
```

5. `_get_auth_user()` 改成：

```text
根据 Bearer token 查 auth_sessions
检查 expires_at
检查 revoked_at is null
检查 users.status = active
返回 AuthUser
```

6. 禁用账号时：

```text
users.status = disabled
auth_sessions.revoked_at = now
写 audit_logs
```

7. 重置密码时：

```text
生成随机密码
写 password_hash
must_change_password = 1
撤销该用户所有 session
写 audit_logs
```

### 验收标准

```text
重启 dashboard 后账号仍存在
禁用 user 后 user 无法登录
禁用 user 后旧 token 调用接口返回 401 或 403
root 不能被普通删除接口删除
重置密码不再固定返回 temp123456
```

## 5.2 模型供应商管理：从内存 provider 到配置和 runtime 链路

### 当前 mock 位置

```text
hermes_cli/web_server_extensions.py
  _DOMESTIC_PROVIDERS
  test_provider()
```

### 改造目标

```text
模型供应商元数据保存到 PostgreSQL 的 model_providers
模型目录保存到 PostgreSQL 的 model_provider_models
API Key 保存到 ~/.hermes/.env
启用 provider 后写 config.yaml 的 model.provider / model.default / model.base_url
测试连接请求真实 provider API
前端不接收明文 API Key
```

### 需要修改

```text
hermes_cli/web_server_extensions.py
  get_domestic_providers()
  create_provider()
  enable_provider()
  disable_provider()
  test_provider()

新增：
  hermes_cli/openhorse_providers.py
```

### API Key env 命名规则

建议：

```text
alibaba       -> ALIBABA_API_KEY
deepseek      -> DEEPSEEK_API_KEY
zai           -> ZAI_API_KEY
kimi-coding   -> KIMI_CODING_API_KEY
moonshot      -> MOONSHOT_API_KEY
custom x      -> OPENHORSE_PROVIDER_<ID>_API_KEY
```

### 启用 provider 时写 runtime 配置

需要更新：

```yaml
model:
  provider: deepseek
  default: deepseek-chat
  base_url: https://api.deepseek.com/v1
```

伪代码：

```python
cfg = load_config()
cfg.setdefault("model", {})
cfg["model"]["provider"] = provider.vendor
cfg["model"]["default"] = selected_model
cfg["model"]["base_url"] = provider.base_url
save_config(cfg)
save_env_value(provider.api_key_env_name, api_key)
```

注意：

```text
只在用户明确“设为默认”或“启用并设为默认”时写 model.default
如果只是保存 provider，不要悄悄切换当前运行模型
```

### 真实测试连接

优先测试：

```text
GET {base_url}/models
Authorization: Bearer <api_key>
```

如果 provider 不支持 `/models`，退化为：

```text
POST {base_url}/chat/completions
model: 当前模型
messages: [{"role":"user","content":"ping"}]
max_tokens: 1
```

测试结果保存到：

```text
model_providers.last_tested_at
model_providers.last_test_status
model_providers.last_test_message
```

### 验收标准

```text
重启 dashboard 后 provider 仍存在
启用/禁用状态不丢失
API Key 不在接口响应中明文出现
.env 中能看到对应 key
config.yaml 中能看到对应 model 配置
错误 API Key 测试失败且展示认证错误
错误 base_url 测试失败且展示连接错误
```

## 5.3 充值：从内存订单到真实订单和钱包流水

### 当前 mock 位置

```text
hermes_cli/web_server_extensions.py
  _RECHARGE_ORDERS
  _ORDER_COUNTER
  get_recharge_balance()
  create_recharge_order()
  cancel_recharge_order()
  complete_recharge_order()
```

### 改造目标

```text
订单写入 recharge_records
余额来自 users.token_balance 或 wallet_ledger 聚合
取消订单更新 DB
支付成功走事务
支付回调需要验签和幂等
```

### 需要修改

```text
hermes_cli/web_server_extensions.py
  get_recharge_balance()
  get_recharge_orders()
  create_recharge_order()
  cancel_recharge_order()
  complete_recharge_order()

新增：
  hermes_cli/openhorse_recharge.py
```

### 创建订单逻辑

```text
1. 读取当前登录用户
2. 校验 amountCny >= 10
3. 计算 tokenAmount = amountCny * token_per_cny
4. 生成 order_no
5. 调用支付 provider 创建支付单
6. 保存 payment_url / qr_code_url / provider_order_id
7. 写 recharge_records
8. 返回订单
```

第一版如果没有真实微信/支付宝商户号，可以实现 sandbox provider：

```text
payment_provider = sandbox
qr_code_url = 本地生成的测试二维码或 payment_url
```

但订单必须真实落库。

### 支付成功逻辑

必须事务化：

```text
BEGIN
  SELECT order FOR UPDATE 等效逻辑
  如果 payment_status = success：直接返回 ok，不能重复入账
  如果 payment_status != pending：返回错误
  UPDATE recharge_records SET payment_status='success', payment_time=now
  UPDATE users SET token_balance = token_balance + token_amount
  INSERT wallet_ledger(delta_tokens=token_amount, reason='recharge', source_id=order_id)
  INSERT audit_logs(action='recharge_paid')
COMMIT
```

PostgreSQL 可使用行级锁或条件更新保证幂等：

```sql
SELECT *
FROM recharge_records
WHERE id = $1
FOR UPDATE;

UPDATE recharge_records
SET payment_status = 'success', payment_time = NOW(), updated_at = NOW()
WHERE id = $1 AND payment_status = 'pending';
```

如果 affected rows = 0，再查当前状态判断是否已处理。

### 验收标准

```text
创建订单后重启服务，订单仍存在
取消订单后重启服务，状态仍是 cancelled
支付成功后余额增加
重复调用 complete/callback 不会重复增加余额
GET /api/recharge/balance 返回真实余额
GET /api/recharge/orders 只返回当前用户自己的订单
```

## 5.4 支付渠道：真实微信/支付宝接入

### 第一版建议

建议分两步：

```text
阶段 A：sandbox 支付，验证订单、回调、入账、幂等
阶段 B：接入微信或支付宝真实接口
```

不要一开始同时接入微信和支付宝。

### 支付 provider 抽象

新增：

```text
hermes_cli/payments/base.py
hermes_cli/payments/sandbox.py
hermes_cli/payments/alipay.py
hermes_cli/payments/wechat.py
```

接口：

```python
class PaymentProvider:
    def create_order(order) -> PaymentCreateResult: ...
    def verify_callback(request) -> PaymentCallbackResult: ...
```

### 回调接口

```text
POST /api/payments/wechat/callback
POST /api/payments/alipay/callback
POST /api/payments/sandbox/callback
```

回调必须：

```text
验签
记录 raw_payload
校验金额
校验订单号
幂等入账
返回支付平台要求的成功响应
```

### 验收标准

```text
错误签名被拒绝
金额不一致被拒绝
重复回调不重复入账
支付成功后订单 paid
支付成功后 wallet_ledger 有入账流水
```

## 5.5 数据面板：从写死统计到真实聚合

### 当前 mock 位置

```text
hermes_cli/web_server_extensions.py
  get_dashboard_summary()
  todayRecharge=320.0
  monthRecharge=4500.0
  todayTokenUsed=125000
  monthTokenUsed=2340000
```

### 改造目标

```text
充值金额来自 paid 订单
订单数量来自 recharge_records
用户数量来自 users
Token 消耗来自 token_usage 或 wallet_ledger usage
排行榜来自真实聚合
```

### summary 查询规则

```text
totalRecharge:
  SUM(amount_cny) WHERE status='paid'

todayRecharge:
  SUM(amount_cny) WHERE status='paid' AND paid_at >= 今日 00:00

monthRecharge:
  SUM(amount_cny) WHERE status='paid' AND paid_at >= 本月 1 日 00:00

totalTokenUsed:
  SUM(total_tokens) FROM token_usage
  或 SUM(-delta_tokens) FROM wallet_ledger WHERE reason='usage'

totalUsers:
  COUNT(*) FROM users

activeUsers:
  COUNT(*) FROM users WHERE last_login_at >= 最近 30 天

totalOrders:
  COUNT(*) FROM recharge_records

successOrders:
  COUNT(*) FROM recharge_records WHERE payment_status='success'

failedOrders:
  COUNT(*) FROM recharge_records WHERE payment_status IN ('failed', 'expired', 'cancelled', 'refunded')
```

### 排行榜

充值排行：

```sql
SELECT username, SUM(amount_cny) AS amount
FROM recharge_records
WHERE payment_status = 'success'
GROUP BY user_id, username
ORDER BY amount DESC
LIMIT 5;
```

Token 消耗排行：

```sql
SELECT username, SUM(total_tokens) AS amount
FROM token_usage
GROUP BY user_id, username
ORDER BY amount DESC
LIMIT 5;
```

### 聚合表策略

当 `token_usage` 和 `recharge_records` 数据量变大时，数据面板不能每次请求都扫描明细分区。必须增加日/月聚合表，并通过定时任务或写入后增量更新。

建议新增日聚合表：

```sql
CREATE TABLE IF NOT EXISTS dashboard_daily_stats (
  stat_date             DATE PRIMARY KEY,
  total_recharge        DECIMAL(20, 4) NOT NULL DEFAULT 0,
  success_order_count   INTEGER NOT NULL DEFAULT 0,
  failed_order_count    INTEGER NOT NULL DEFAULT 0,
  total_token_used      BIGINT NOT NULL DEFAULT 0,
  active_user_count     INTEGER NOT NULL DEFAULT 0,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dashboard_daily_stats_date ON dashboard_daily_stats(stat_date);
```

建议新增用户日聚合表：

```sql
CREATE TABLE IF NOT EXISTS user_daily_stats (
  stat_date        DATE NOT NULL,
  user_id          BIGINT NOT NULL REFERENCES users(id),
  username         VARCHAR(64) NOT NULL,
  channel_id       BIGINT REFERENCES channels(id),
  recharge_amount  DECIMAL(20, 4) NOT NULL DEFAULT 0,
  token_used       BIGINT NOT NULL DEFAULT 0,
  api_call_count   INTEGER NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (stat_date, user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_daily_stats_user_date ON user_daily_stats(user_id, stat_date);
CREATE INDEX IF NOT EXISTS idx_user_daily_stats_channel_date ON user_daily_stats(channel_id, stat_date);
CREATE INDEX IF NOT EXISTS idx_user_daily_stats_recharge ON user_daily_stats(stat_date, recharge_amount DESC);
CREATE INDEX IF NOT EXISTS idx_user_daily_stats_token ON user_daily_stats(stat_date, token_used DESC);
```

建议新增模型日聚合表：

```sql
CREATE TABLE IF NOT EXISTS model_daily_stats (
  stat_date       DATE NOT NULL,
  model_provider  VARCHAR(64),
  model_name      VARCHAR(128) NOT NULL,
  total_tokens    BIGINT NOT NULL DEFAULT 0,
  total_cost      DECIMAL(20, 4) NOT NULL DEFAULT 0,
  api_call_count  INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (stat_date, model_name)
);

CREATE INDEX IF NOT EXISTS idx_model_daily_stats_date_tokens ON model_daily_stats(stat_date, total_tokens DESC);
```

刷新策略：

```text
1. 小规模阶段：每 1-5 分钟从明细表增量刷新当天聚合。
2. 中大规模阶段：写入 token_usage/recharge_records 后同步或异步更新当天聚合表。
3. 历史数据：每天凌晨固化昨日聚合，避免反复扫历史分区。
4. 数据面板：默认读取 dashboard_daily_stats/user_daily_stats/model_daily_stats。
5. 明细表：只用于详情页、对账、重新计算聚合和审计。
```

验收要求：

```text
dashboard summary 不直接扫描全量 token_usage
用户充值排行优先读 user_daily_stats
用户 Token 排行优先读 user_daily_stats
模型用量排行优先读 model_daily_stats
聚合表可以通过后台任务从明细表重建
```

### 验收标准

```text
后端没有 todayRecharge=320.0 这类写死值
充值成功后数据面板总充值增加
充值成功后用户充值排行变化
Token usage 写入后 Token 排行变化
空数据时所有统计返回 0，不报错
```

## 5.6 Token usage 与余额扣减

这部分取决于当前 Hermes runtime 如何归属用户。

### 最小可行方案

先在 OpenHorse 层记录 Dashboard 用户发起的会话用量：

```text
user_id
username
session_id
provider
model
input_tokens
output_tokens
total_tokens
created_at
```

每次用量产生后：

```text
1. 写 token_usage
2. 写 wallet_ledger(reason='usage', delta_tokens=-total_tokens)
3. 更新 users.token_balance
```

### 需要确认的位置

当前已有用量统计页面使用：

```text
GET /api/analytics/usage
GET /api/analytics/sessions
```

相关逻辑在：

```text
hermes_cli/web_server.py
```

后续需要把 analytics 里的 session/token 统计和 OpenHorse 用户身份关联起来。

如果暂时无法关联用户：

```text
数据面板的 totalTokenUsed 先来自现有 analytics
用户 Token 排行暂时为空或显示“待接入用户归因”
不要继续编造用户排行
```

## 6. 接口改造清单

### 6.1 认证接口

```text
POST /api/auth/login
GET  /api/auth/me
```

改造后：

```text
读取 users / auth_sessions
禁用账号立即影响鉴权
token 有过期时间
```

### 6.2 账号接口

```text
GET    /api/admin/accounts
POST   /api/admin/accounts/{id}/enable
POST   /api/admin/accounts/{id}/disable
POST   /api/admin/accounts/{id}/reset-password
DELETE /api/admin/accounts/{id}
```

改造后：

```text
全部读取和写入 users 表
写 audit_logs
不再读 _ACCOUNTS
```

### 6.3 模型供应商接口

```text
GET  /api/admin/providers/domestic
POST /api/admin/providers
POST /api/admin/providers/{id}/enable
POST /api/admin/providers/{id}/disable
POST /api/admin/providers/{id}/test
```

改造后：

```text
读取 model_providers / model_provider_models
API Key 写 .env
启用默认 provider 写 config.yaml
测试请求真实 provider
不再读 _DOMESTIC_PROVIDERS
```

建议新增：

```text
PUT    /api/admin/providers/{id}
DELETE /api/admin/providers/{id}
POST   /api/admin/providers/{id}/set-default-model
```

### 6.4 充值接口

```text
GET  /api/recharge/balance
GET  /api/recharge/orders
POST /api/recharge/orders
POST /api/recharge/orders/{id}/cancel
POST /api/recharge/orders/{id}/complete
```

改造后：

```text
读取 users / recharge_records / wallet_ledger
订单只看当前用户
支付成功事务入账
不再读 _RECHARGE_ORDERS
```

### 6.5 数据面板接口

```text
GET /api/admin/dashboard/summary
GET /api/admin/dashboard/users-ranking/recharge
GET /api/admin/dashboard/users-ranking/token
```

改造后：

```text
SQL 聚合真实表
不再使用写死统计值
```

## 7. 建议实施顺序

## 阶段 1：基础持久化

目标：

```text
建立 PostgreSQL 数据库和迁移脚本
users/auth_sessions/audit_logs 可用
账号管理真实化
```

任务：

```text
1. 新增 hermes_cli/openhorse_db.py 和 hermes_cli/openhorse_migrations.py
2. 新增 users/auth_sessions/audit_logs 表迁移
3. 实现 psycopg_pool 或 asyncpg 连接池
4. web_server.py 登录改为 DB
5. web_server_extensions.py 账号管理改为 DB
6. seed root/user 默认账号
```

验收：

```text
重启后账号存在
禁用账号后无法登录
重置密码不再固定 temp123456
```

## 阶段 2：充值与钱包真实化

目标：

```text
订单和余额真实落库
支付成功事务入账
```

任务：

```text
1. 新增 recharge_records/wallet_ledger/payment_callbacks 表
2. create/cancel/complete 全部改 DB
3. balance 从 users.token_balance 读取
4. orders 按当前 user_id 过滤
5. complete 支持幂等
```

验收：

```text
重启后订单仍存在
支付成功后余额增加
重复 complete 不重复入账
```

## 阶段 3：数据面板真实聚合

目标：

```text
所有 dashboard 指标来自 DB
```

任务：

```text
1. summary 改 SQL 聚合
2. recharge ranking 改 SQL 聚合
3. token ranking 接 token_usage 或暂时返回真实空数组
4. 增加 dashboard_daily_stats/user_daily_stats/model_daily_stats 聚合表
5. 高频查询补充组合索引
6. 删除写死 todayRecharge/monthRecharge/todayTokenUsed/monthTokenUsed
```

验收：

```text
没有写死统计值
充值成功后 dashboard 数字变化
```

## 阶段 4：渠道商持久化与 runtime 接入

目标：

```text
provider 配置真实保存
API Key 安全保存
启用 provider 能影响 Hermes runtime
```

任务：

```text
1. 新增 model_providers/model_provider_models 表
2. 初始化时从现有 provider registry/model catalog seed
3. create/update/enable/disable 改 DB
4. API Key 写 .env
5. set-default 写 config.yaml
6. test 请求真实 provider API
```

验收：

```text
重启后 provider 状态不丢
config.yaml 和 .env 被正确更新
错误密钥测试失败
正确密钥测试成功
```

## 阶段 5：真实支付渠道

目标：

```text
接入至少一个真实支付渠道
```

任务：

```text
1. 先实现 sandbox provider
2. 再接支付宝或微信二选一
3. 实现回调验签
4. 实现回调幂等
5. 实现订单过期
```

验收：

```text
真实扫码支付成功后订单 paid
余额增加
重复回调不重复入账
错误签名被拒绝
```

## 阶段 6：Token usage 归因和扣费

目标：

```text
用户使用模型后真实扣减 Token
```

任务：

```text
1. 找到当前 session/token usage 生成点
2. 绑定当前 OpenHorse user_id
3. 写 token_usage
4. 实现 token_usage 自动创建当前月和未来月份分区
5. 写 wallet_ledger usage 负流水
6. 更新 users.token_balance
```

验收：

```text
发起一次会话后 token_usage 有记录
用户余额减少
dashboard Token 消耗增加
用户 Token 排行变化
```

## 8. 文件级改造地图

### 8.1 必改文件

```text
hermes_cli/web_server.py
  认证从 _AUTH_USERS/_AUTH_TOKENS 改为 DB
  _get_auth_user/_require_admin 改为 DB session 校验

hermes_cli/web_server_extensions.py
  删除或停用 _DOMESTIC_PROVIDERS
  删除或停用 _ACCOUNTS
  删除或停用 _RECHARGE_ORDERS
  删除或停用 _ORDER_COUNTER
  dashboard 写死统计改 SQL

web/src/lib/api.ts
  已补齐前端 API client
  后续新增 PUT/DELETE provider 时继续补
```

### 8.2 建议新增文件

```text
hermes_cli/openhorse_db.py
hermes_cli/openhorse_auth.py
hermes_cli/openhorse_providers.py
hermes_cli/openhorse_recharge.py
hermes_cli/openhorse_dashboard.py
hermes_cli/openhorse_audit.py
hermes_cli/payments/base.py
hermes_cli/payments/sandbox.py
hermes_cli/payments/alipay.py
hermes_cli/payments/wechat.py
```

### 8.3 可保留文件

```text
hermes_cli/web_server.py
  announcements.json / skills.json / models.json 已经是落盘
  短期可保留；如果要完全平台化，后续迁移到 PostgreSQL
```

如果未来想统一数据源，再迁移：

```text
announcements
published_skills
published_models
```

## 9. 安全要求

必须满足：

```text
API Key 不进响应明文
密码不明文落盘
session token 有过期时间
禁用用户时撤销 token
管理员接口继续使用 _require_admin
支付回调必须验签
支付回调必须幂等
订单金额必须以后端为准
前端传 amount 后，后端重新计算 tokenAmount
所有管理操作写 audit_logs
```

## 10. 测试建议

### 10.1 后端单元测试

建议新增：

```text
tests/test_openhorse_auth.py
tests/test_openhorse_accounts.py
tests/test_openhorse_recharge.py
tests/test_openhorse_providers.py
tests/test_openhorse_dashboard.py
```

重点测试：

```text
登录成功/失败
禁用用户拒绝登录
重置密码后旧 token 失效
充值订单创建
取消订单
支付成功入账
重复支付回调不重复入账
dashboard 聚合
provider API Key 不回传明文
连接池不会为每个请求新建连接
token_usage 当前月/下月分区可自动创建
高频接口命中组合索引
数据面板优先读取日/月聚合表
```

### 10.2 手工验收流程

```text
1. 创建 PostgreSQL 数据库 openhorse
2. 配置 OPENHORSE_DATABASE_URL
3. 执行 OpenHorse 数据库迁移
4. 启动 dashboard
5. 使用 root / 123456 登录
6. 查看账号管理，应有 root/user
7. 禁用 user
8. user 登录失败
9. 启用 user
10. user 登录成功
11. user 创建充值订单
12. root 查看数据面板订单数增加
13. 调用 complete/callback 支付成功
14. user 余额增加
15. root 查看数据面板充值金额增加
16. 重启 dashboard
17. 账号、订单、余额、provider 状态仍存在
```

## 11. 不建议的做法

不要：

```text
继续用全局 List 变量保存业务数据
把 API Key 存在 provider JSON 或 PostgreSQL 明文字段
把密码明文写进 users.json
用固定 temp123456 重置密码
用前端传来的 tokenAmount 直接入账
支付成功接口不做幂等
dashboard 继续写死 today/month 数据
禁用账号但旧 token 仍可访问接口
```

## 12. 最小可交付版本定义

如果要控制范围，建议第一版最小交付只做：

```text
1. PostgreSQL openhorse 数据库和迁移脚本
2. users/auth_sessions/audit_logs
3. accounts 管理真实化
4. recharge_records/wallet_ledger/payment_callbacks
5. 充值订单真实落库
6. complete 接口事务入账
7. dashboard 从真实充值和用户表聚合
```

这一版可以暂时不接真实微信/支付宝，但不能再使用内存订单和固定余额。

最小交付完成后，系统状态应变为：

```text
前端 -> 后端 API：真实
账号 -> PostgreSQL：真实
充值订单 -> PostgreSQL：真实
余额 -> PostgreSQL/流水：真实
数据面板充值统计 -> PostgreSQL：真实
支付渠道 -> sandbox 或手动 complete
provider runtime -> 下一阶段
```

## 13. 推荐下一步

建议从阶段 1 开始：

```text
新增 hermes_cli/openhorse_db.py
建立 users/auth_sessions/audit_logs
把 web_server.py 的登录和 _require_admin 改成 DB 鉴权
把 web_server_extensions.py 的账号管理改成 users 表
```

完成后再做充值，因为充值依赖真实用户身份和 user_id。
