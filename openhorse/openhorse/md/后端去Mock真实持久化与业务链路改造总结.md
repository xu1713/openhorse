# 去 Mock 改造对话与代码修改总结

生成时间：2026-06-05

## 1. 本轮对话总结

本轮围绕 OpenHorse 平台从 mock 数据走向真实后端业务链路展开，核心目标是：

```text
后端 mock -> 真实持久化 / 真实业务链路
```

前面先确认了当前状态：

```text
前端页面内 mock 数据 -> 后端 API：已基本完成
后端 API -> 真实持久化 / 真实业务链路：仍未完成
```

也就是说，前端已经开始调用后端接口，但后端仍有不少接口使用内存数组、硬编码账号或占位逻辑。

随后根据：

```text
E:\cowhorse平台\openhorse\openhorse\md\Mock数据模块清单.md
E:\cowhorse平台\国产AI智能体系统设计文档.md 第 5 节
```

梳理并生成 / 更新了：

```text
E:\cowhorse平台\openhorse\openhorse\md\后端去Mock真实持久化与业务链路改造方案.md
```

数据库方案从 SQLite 调整为 PostgreSQL 主方案，并明确写入生产级要求：

```text
1. 使用 asyncpg / psycopg_pool 连接池
2. token_usage 自动分区，不能只手写一个示例分区
3. 高频查询补充组合索引
4. Dashboard 查询量大时使用日/月聚合表
```

最后根据该改造方案，开始修改后端代码，把账号、认证、充值、Provider、Dashboard 等核心 mock 链路切向 PostgreSQL。

## 2. 上面修改了什么

### 2.1 新增 PostgreSQL 数据库基础模块

新增文件：

```text
hermes_cli/openhorse_db.py
```

主要内容：

```text
1. 读取 OPENHORSE_DATABASE_URL / DATABASE_URL
2. 使用 asyncpg.create_pool 创建连接池
3. 提供 connection() / transaction() 复用连接
4. 服务启动时自动执行迁移
5. 未配置数据库时返回明确错误，不再静默回退 mock
```

迁移中创建了核心表：

```text
users
auth_sessions
channels
channel_users
model_providers
model_provider_models
recharge_records
wallet_ledger
payment_callbacks
audit_logs
token_usage
dashboard_daily_stats
dashboard_monthly_stats
user_daily_stats
model_daily_stats
agents
scheduled_tasks
system_config
```

并实现：

```text
token_usage 按 created_at 月分区
ensure_token_usage_month_partition()
ensure_token_usage_partitions()
```

同时补充了高频组合索引：

```text
token_usage(user_id, created_at)
token_usage(channel_id, created_at)
token_usage(model_name, created_at)
token_usage(session_id, created_at)
recharge_records(user_id, created_at)
recharge_records(channel_id, paid_at)
users(channel_id, created_at)
wallet_ledger(user_id, created_at)
```

### 2.2 新增真实认证与账户模块

新增文件：

```text
hermes_cli/openhorse_auth.py
```

主要修改：

```text
1. 使用 users 表保存账号
2. 使用 auth_sessions 表保存登录 session
3. 密码使用 PBKDF2-HMAC-SHA256 哈希
4. 默认种子账号 root / user 写入数据库，而不是硬编码内存账号
5. /api/auth/login 改为数据库登录
6. /api/auth/me 改为数据库 session 校验
7. 管理员启用 / 禁用 / 删除账号改为更新 users 表
8. 禁用或重置密码时撤销 auth_sessions
```

涉及修改：

```text
hermes_cli/web_server.py
```

原来的：

```text
_AUTH_USERS
_AUTH_SESSIONS
_AUTH_TOKENS
```

不再作为真实认证来源。

### 2.3 新增充值与钱包模块

新增文件：

```text
hermes_cli/openhorse_recharge.py
```

主要修改：

```text
1. /api/recharge/balance 从 users.token_balance 查询
2. /api/recharge/orders 从 recharge_records 查询
3. /api/recharge/orders 创建真实订单记录
4. /api/recharge/orders/{id}/cancel 更新订单状态
5. 开发用 complete 接口使用数据库事务入账
6. 入账时写 wallet_ledger，并更新 users.token_balance
```

并处理了订单号并发问题：

```text
order_no 增加随机后缀，避免同一用户同一秒多笔充值发生唯一键冲突。
```

### 2.4 新增 Dashboard 统计模块

新增文件：

```text
hermes_cli/openhorse_dashboard.py
```

主要修改：

```text
1. /api/admin/dashboard/summary 不再从 _ACCOUNTS / _RECHARGE_ORDERS 聚合
2. 总充值、订单数、用户数从 PostgreSQL 查询
3. token 用量从 token_usage 查询
4. 今日 / 本月统计优先使用 dashboard_daily_stats / dashboard_monthly_stats
5. 聚合表无数据时 fallback 查询明细
6. 用户充值排行 / token 用量排行改为 SQL 查询
```

### 2.5 新增 Provider 持久化模块

新增文件：

```text
hermes_cli/openhorse_providers.py
```

主要修改：

```text
1. 内置 Provider 作为默认种子写入 model_providers / model_provider_models
2. Provider 列表从数据库读取
3. 新增 Provider 写入数据库
4. API Key 不写入数据库明文字段，而是通过 save_env_value 写入 env
5. 数据库只保存 api_key_env_name
6. 启用 / 禁用 Provider 更新数据库 enabled/status
7. test 接口更新 last_tested_at
```

涉及修改：

```text
hermes_cli/web_server_extensions.py
```

### 2.6 改造 OpenHorse 扩展路由

修改文件：

```text
hermes_cli/web_server_extensions.py
```

主要变化：

```text
1. admin 鉴权改为 await _require_admin()
2. account 接口从数据库模块读取
3. recharge 接口从数据库模块读取
4. dashboard 接口从数据库模块读取
5. provider 接口从数据库模块读取
6. 删除 _ACCOUNTS / _RECHARGE_ORDERS / _ORDER_COUNTER 这类内存 mock 数据
7. 数据库未配置或缺少 asyncpg 时返回 503
```

### 2.7 接入 FastAPI 生命周期

修改文件：

```text
hermes_cli/web_server.py
```

新增：

```text
@app.on_event("startup")
async def _openhorse_startup():
    await openhorse_db.startup()

@app.on_event("shutdown")
async def _openhorse_shutdown():
    await openhorse_db.shutdown()
```

作用：

```text
1. 服务启动时初始化 PostgreSQL 连接池
2. 启动时执行迁移
3. 服务关闭时关闭连接池
```

### 2.8 更新依赖

修改文件：

```text
pyproject.toml
uv.lock
tools/lazy_deps.py
```

主要变化：

```text
web extra 增加 asyncpg==0.31.0
tool.dashboard 懒安装依赖增加 asyncpg==0.31.0
uv.lock 中 asyncpg 同时关联 matrix / web extra
```

### 2.9 已做验证

已执行 Python 语法编译检查：

```text
python -m py_compile
  hermes_cli/openhorse_db.py
  hermes_cli/openhorse_auth.py
  hermes_cli/openhorse_recharge.py
  hermes_cli/openhorse_dashboard.py
  hermes_cli/openhorse_providers.py
  hermes_cli/web_server.py
  hermes_cli/web_server_extensions.py
  tools/lazy_deps.py
```

结果：

```text
通过
```

并搜索确认核心旧 mock 标记已清理：

```text
_AUTH_USERS
_AUTH_SESSIONS
_AUTH_TOKENS
_ACCOUNTS
_RECHARGE_ORDERS
_ORDER_COUNTER
```

在改造目标文件中未再作为业务数据源出现。

## 3. 没有完成的任务

### 3.1 尚未做真实 PostgreSQL 连库验证

当前代码已经实现连接池和迁移，但还没有配置真实连接串：

```text
OPENHORSE_DATABASE_URL=postgresql://openhorse:<password>@127.0.0.1:5432/openhorse
```

因此还没完成：

```text
1. 实际创建数据库
2. 实际执行迁移
3. 实际验证表结构
4. 实际登录 root/user
5. 实际调用账号、充值、Provider、Dashboard API
```

### 3.2 支付回调还不是真实支付链路

已完成：

```text
充值订单表
钱包流水表
事务入账
payment_callbacks 表
```

未完成：

```text
1. 微信支付回调接入
2. 支付宝回调接入
3. 回调验签
4. provider_order_no / event_id 幂等处理
5. 回调失败重试与告警
6. 真实支付状态同步
```

### 3.3 Provider 测试连接还没有真正请求供应商 API

已完成：

```text
Provider 持久化
启用 / 禁用持久化
API Key 安全保存 env
last_tested_at 更新
```

未完成：

```text
1. DeepSeek / Qwen / GLM / Moonshot 等真实 API 健康检查
2. 根据不同 provider 拼接真实测试请求
3. 区分鉴权失败、网络失败、模型不存在、余额不足等错误
4. 把测试失败原因返回给前端
```

### 3.4 token_usage 还没有接入真实模型调用链路

已完成：

```text
token_usage 表
自动分区函数
组合索引
Dashboard 查询
```

未完成：

```text
1. Hermes runtime 每次模型调用后写入 token_usage
2. 写入 user_id / channel_id / session_id / provider_key / model_name
3. 写入 prompt_tokens / completion_tokens / total_tokens / cost_cny
4. 失败重试或异步写入策略
5. 与用户余额扣减联动
```

### 3.5 Dashboard 聚合表还没有自动刷新任务

已完成：

```text
dashboard_daily_stats
dashboard_monthly_stats
user_daily_stats
model_daily_stats
```

未完成：

```text
1. 每日聚合 upsert 任务
2. 每月聚合 upsert 任务
3. 增量聚合策略
4. 历史分区归档策略
5. 大数据量下的查询压测
```

当前 Dashboard 查询逻辑是：

```text
优先查聚合表
聚合表没有数据时 fallback 扫明细
```

生产环境还需要把聚合任务补上，否则数据量变大后仍可能出现慢查询。

### 3.6 公告、技能、模型发布等模块仍未迁移 PostgreSQL

当前已经改造的重点模块：

```text
认证
账户
充值
Provider
Dashboard
```

仍保留原有文件 / JSON 存储的模块：

```text
公告 announcements
技能 skills
模型发布 models
部分 plaza 订阅逻辑
```

这些模块后续也应按系统设计文档迁移到 PostgreSQL 或明确保留为文件型内容管理。

### 3.7 鉴权仍有一个兼容缓存折中

已完成：

```text
/api/auth/login 走数据库
/api/auth/me 走数据库
OpenHorse 新接口使用 async DB admin 鉴权
```

但为了避免一次性大改所有老路由，当前仍保留：

```text
_AUTH_TOKEN_CACHE
```

它用于兼容旧的同步 admin guard。

后续建议：

```text
1. 把所有 admin 路由统一改为 async 鉴权
2. 删除进程内 token cache
3. 所有权限判断都实时查询 auth_sessions/users
```

### 3.8 还没有完成端到端测试

需要补的测试包括：

```text
1. 登录成功 / 失败
2. 禁用用户后 session 失效
3. 管理员查询账号列表
4. 创建充值订单
5. 取消充值订单
6. 支付成功事务入账
7. Provider 新增 / 启用 / 禁用
8. Dashboard 汇总和排行
9. token_usage 分区自动创建
10. 聚合表查询优先级
```

## 4. 下一步建议

建议下一轮按这个顺序继续：

```text
1. 本地启动 PostgreSQL
2. 配置 OPENHORSE_DATABASE_URL
3. 启动 dashboard，验证自动迁移
4. 用 root/123456 登录
5. 验证账号、充值、Provider、Dashboard API
6. 修复实际连库暴露出的 SQL/类型问题
7. 接入 token_usage 写入真实模型调用链路
8. 实现支付回调验签与幂等入账
9. 实现 Dashboard 日/月聚合刷新任务
```

