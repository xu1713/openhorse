# Mock 数据模块清单

## 1. 结论

当前代码中仍在使用 mock 数据的业务模块主要有 4 个：

```text
1. 渠道商管理
2. 账号管理
3. 数据面板
4. 充值页面
```

这些模块中，有些前端完全没有调用后端 API，有些后端虽然已经有路由，但后端路由本身也使用内存 mock 数据。

后端 mock 路由集中在：

```text
hermes_cli/web_server_extensions.py
```

该文件会在 dashboard 启动时通过下面代码注册：

```text
hermes_cli/web_server.py
  start_server()
    -> from hermes_cli.web_server_extensions import setup_openhorse_routes
    -> setup_openhorse_routes(app)
```

也就是说：后端路由是存在的，但数据源不是数据库，也没有真正接入支付、账号、渠道商或 Hermes 运行时。

## 2. Mock 模块与后端路由对照表

| 模块 | 前端文件 | 前端是否 mock | 是否有后端路由 | 后端路由是否 mock | 说明 |
| --- | --- | --- | --- | --- | --- |
| 渠道商管理 | `web/src/pages/admin/AdminProvidersPage.tsx` | 是 | 有 | 是 | 前端使用 `INITIAL_PROVIDERS`；后端也有 `_DOMESTIC_PROVIDERS` 内存数据 |
| 账号管理 | `web/src/pages/admin/AdminAccountsPage.tsx` | 是 | 有 | 是 | 前端写死 `mockData`；后端有 `_ACCOUNTS` 内存数据 |
| 数据面板 | `web/src/pages/admin/AdminDashboardPage.tsx` | 是 | 有 | 是 | 前端写死统计和排行；后端统计也基于 `_ACCOUNTS`、`_RECHARGE_ORDERS`，部分字段写死 |
| 充值页面 | `web/src/pages/RechargePage.tsx` | 是 | 有 | 是 | 前端余额、订单、创建订单均为 mock；后端订单在 `_RECHARGE_ORDERS` 内存数组中 |

## 3. 渠道商管理

### 3.1 前端 mock 位置

文件：

```text
web/src/pages/admin/AdminProvidersPage.tsx
```

关键 mock 点：

```text
const INITIAL_PROVIDERS: DomesticProvider[] = [...]
```

当前前端写死了阿里云和 DeepSeek 示例数据，例如：

```text
apiKey: "sk-alibaba-example"
apiKey: "sk-deepseek-example"
```

页面状态初始化为：

```text
const [providers, setProviders] = useState<DomesticProvider[]>(INITIAL_PROVIDERS);
```

添加渠道商时，只执行：

```text
setProviders((current) => [nextProvider, ...current]);
```

开启、关闭、测试连接也只是更新前端 state：

```text
toggleProvider()
handleTest()
```

这些操作没有真正写入后端，也没有写入 Hermes 的 `.env`、`config.yaml`、auth store 或运行时 provider 链路。

### 3.2 对应后端路由

后端文件：

```text
hermes_cli/web_server_extensions.py
```

对应路由：

```text
GET  /api/admin/providers/domestic
POST /api/admin/providers/{provider_id}/enable
POST /api/admin/providers/{provider_id}/disable
POST /api/admin/providers/{provider_id}/test
POST /api/admin/providers/{provider_id}/enable-sync
POST /api/admin/providers/{provider_id}/disable-sync
```

### 3.3 后端是否也 mock

是。

后端数据源是：

```text
_DOMESTIC_PROVIDERS: List[DomesticProvider] = [...]
```

并且测试连接路由里有明确注释：

```text
# Mock test - in production, actually test the API
```

所以后端虽然有路由，但仍然是内存 mock，不是真实渠道商配置。

### 3.4 当前状态

```text
前端：mock
后端：mock
持久化：无
真实测试请求：无
Hermes runtime 接入：无
```

## 4. 账号管理

### 4.1 前端 mock 位置

文件：

```text
web/src/pages/admin/AdminAccountsPage.tsx
```

关键注释：

```text
// TODO: 调用实际的 API
// 临时 mock 数据
```

前端直接创建：

```text
const mockData: Account[] = [...]
setAccounts(mockData);
```

启用、禁用、重置密码、删除账号也都是 TODO：

```text
// await api.enableAccount(id);
// await api.disableAccount(id);
// const newPassword = await api.resetAccountPassword(id);
// await api.deleteAccount(id);
```

当前这些操作并不会真正修改数据库或用户认证系统。

### 4.2 对应后端路由

后端文件：

```text
hermes_cli/web_server_extensions.py
```

对应路由：

```text
GET    /api/admin/accounts
POST   /api/admin/accounts/{account_id}/enable
POST   /api/admin/accounts/{account_id}/disable
POST   /api/admin/accounts/{account_id}/reset-password
DELETE /api/admin/accounts/{account_id}
```

### 4.3 后端是否也 mock

是。

后端数据源是：

```text
_ACCOUNTS: List[Account] = [...]
```

代码注释也写明：

```text
# Accounts (mock data - in production, use actual user database)
```

重置密码也是 mock：

```text
# Mock password reset - in production, generate actual password
new_password = "temp123456"
```

### 4.4 当前状态

```text
前端：mock
后端：mock
持久化：无
真实用户数据库：无
真实密码重置：无
真实登录状态同步：无
```

## 5. 数据面板

### 5.1 前端 mock 位置

文件：

```text
web/src/pages/admin/AdminDashboardPage.tsx
```

关键注释：

```text
// TODO: 调用实际的 API
// 临时 mock 数据
```

前端写死了：

```text
mockSummary
mockRechargeRanking
mockTokenRanking
```

例如：

```text
totalRecharge: 15680
todayRecharge: 320
monthRecharge: 4500
totalTokenUsed: 8750000
```

当前页面展示的经营数据、充值排行、Token 消耗排行都不是真实统计。

### 5.2 对应后端路由

后端文件：

```text
hermes_cli/web_server_extensions.py
```

对应路由：

```text
GET /api/admin/dashboard/summary
GET /api/admin/dashboard/users-ranking/recharge
GET /api/admin/dashboard/users-ranking/token
```

### 5.3 后端是否也 mock

是。

后端统计基于：

```text
_ACCOUNTS
_RECHARGE_ORDERS
```

其中部分字段仍然直接写死：

```text
todayRecharge=320.0
monthRecharge=4500.0
todayTokenUsed=125000
monthTokenUsed=2340000
```

所以即使前端接入这些路由，数据也仍然不是真实业务统计。

### 5.4 当前状态

```text
前端：mock
后端：mock
持久化：无
真实订单统计：无
真实 Token 用量统计：无
真实用户活跃统计：无
```

## 6. 充值页面

### 6.1 前端 mock 位置

文件：

```text
web/src/pages/RechargePage.tsx
```

关键注释：

```text
// TODO: 调用实际的 API
```

前端当前 mock 了：

```text
余额：mockBalance = 85000
订单列表：mockOrders
创建订单：mockOrder
取消订单：只清空 currentOrder
```

创建订单时二维码也是占位：

```text
qrCodeUrl: "https://placeholder.com/qrcode"
```

### 6.2 对应后端路由

后端文件：

```text
hermes_cli/web_server_extensions.py
```

对应路由：

```text
GET  /api/recharge/balance
GET  /api/recharge/orders
POST /api/recharge/orders
POST /api/recharge/orders/{order_id}/cancel
POST /api/recharge/orders/{order_id}/complete
```

### 6.3 后端是否也 mock

是。

后端余额接口直接返回：

```text
return {"balance": 85000}
```

订单存在内存数组中：

```text
_RECHARGE_ORDERS: List[RechargeOrder] = []
```

创建订单时用户也是 mock：

```text
userId="2"
username="user001"
```

二维码也是占位：

```text
qrCodeUrl="https://placeholder.com/qrcode"
```

没有真实微信支付、支付宝支付、订单回调、余额入账或账务流水。

### 6.4 当前状态

```text
前端：mock
后端：mock
持久化：无
真实支付：无
真实余额：无
真实订单回调：无
```

## 7. 不是纯 Mock，但需要注意的模块

以下模块不是纯前端 mock，但还没有完全进入真实业务运行链路。

### 7.1 智能体

文件：

```text
web/src/pages/admin/AdminSkillsPage.tsx
hermes_cli/web_server.py
```

当前状态：

```text
前端调用真实 API
后端写入 skills.json
上传 zip 会解压到 admin-published/skills
```

但它仍然是管理员发布/智能体广场数据，不等于已经安装到 Hermes runtime 的：

```text
~/.hermes/skills/
```

因此：

```text
不是纯 mock
但还不是 Hermes runtime Skill 安装链路
```

### 7.2 发布模型

文件：

```text
web/src/pages/admin/AdminModelsPage.tsx
hermes_cli/web_server.py
```

当前状态：

```text
前端调用真实 API
后端写入 models.json
```

但它是模型广场/发布展示数据，不等于当前 Hermes 运行模型配置。

真正运行模型配置走：

```text
POST /api/model/set
config.yaml model.provider / model.default / model.base_url
```

因此：

```text
不是纯 mock
但还不是 Hermes 当前运行模型链路
```

### 7.3 系统公告

文件：

```text
web/src/pages/admin/AdminAnnouncementsPage.tsx
hermes_cli/web_server.py
```

当前公告数据写入：

```text
announcements.json
```

该模块不属于 mock 数据模块。

## 8. 建议改造优先级

### 优先级 1：渠道商管理

原因：

```text
它直接关系到 DeepSeek/API Key/Base URL/默认模型是否真正可用。
```

建议接入：

```text
保存 API Key 到 .env 或 auth store
写入 config.yaml 的 model.provider、model.default、model.base_url
调用真实 /models 或 chat/completions 测试
启停状态持久化
```

### 优先级 2：充值页面

原因：

```text
它涉及金额、Token 余额、订单状态，属于高风险业务数据。
```

建议接入：

```text
真实订单表
真实支付渠道
支付回调验签
余额入账流水
订单过期和取消逻辑
```

### 优先级 3：账号管理

原因：

```text
它涉及用户权限、禁用账号、重置密码。
```

建议接入：

```text
真实用户表
密码哈希
角色权限
账号禁用状态
审计日志
```

### 优先级 4：数据面板

原因：

```text
它依赖账号、充值、Token 用量等真实数据源。
```

建议在充值和账号数据真实化后，再改造数据面板。

## 9. 总结

当前 mock 状态可以概括为：

```text
真正还在用 mock 的模块：
1. 渠道商管理
2. 账号管理
3. 数据面板
4. 充值页面

存在对应后端路由：
全部都有。

但对应后端路由本身也是 mock：
全部都是。
```

## 10. 去 Mock 改造任务清单

本节用于把当前前端 mock 数据改成真实调用后端路由，并进一步把后端 mock 路由改成真实持久化和真实业务逻辑。

整体原则：

```text
第一步：前端先调用已有后端路由，不再使用页面内 mock 数组。
第二步：后端路由不再使用内存 mock，改为真实数据库、配置文件或 Hermes runtime 链路。
第三步：关键操作增加校验、错误处理、审计日志和权限控制。
```

### 10.1 通用前端任务

#### 任务 F-001：在 api.ts 中补齐 OpenHorse 业务 API client

文件：

```text
web/src/lib/api.ts
```

需要新增这些方法：

```text
getAdminDomesticProviders()
enableAdminProvider(providerId)
disableAdminProvider(providerId)
testAdminProvider(providerId)

getAdminAccounts()
enableAdminAccount(accountId)
disableAdminAccount(accountId)
resetAdminAccountPassword(accountId)
deleteAdminAccount(accountId)

getAdminDashboardSummary()
getAdminRechargeRanking()
getAdminTokenUsageRanking()

getRechargeBalance()
getRechargeOrders()
createRechargeOrder(body)
cancelRechargeOrder(orderId)
```

对应后端路由：

```text
GET    /api/admin/providers/domestic
POST   /api/admin/providers/{provider_id}/enable
POST   /api/admin/providers/{provider_id}/disable
POST   /api/admin/providers/{provider_id}/test

GET    /api/admin/accounts
POST   /api/admin/accounts/{account_id}/enable
POST   /api/admin/accounts/{account_id}/disable
POST   /api/admin/accounts/{account_id}/reset-password
DELETE /api/admin/accounts/{account_id}

GET    /api/admin/dashboard/summary
GET    /api/admin/dashboard/users-ranking/recharge
GET    /api/admin/dashboard/users-ranking/token

GET    /api/recharge/balance
GET    /api/recharge/orders
POST   /api/recharge/orders
POST   /api/recharge/orders/{order_id}/cancel
```

验收标准：

```text
api.ts 中存在完整方法
页面不再直接写 fetch
所有请求都复用 fetchJSON 和认证头逻辑
TypeScript 类型定义完整
```

## 11. 渠道商管理去 Mock 任务

### 11.1 前端任务

#### 任务 P-001：移除 AdminProvidersPage.tsx 中的 INITIAL_PROVIDERS

文件：

```text
web/src/pages/admin/AdminProvidersPage.tsx
```

当前 mock：

```text
const INITIAL_PROVIDERS: DomesticProvider[] = [...]
const [providers, setProviders] = useState<DomesticProvider[]>(INITIAL_PROVIDERS)
```

改造目标：

```text
页面初始化时调用 api.getAdminDomesticProviders()
providers 初始值改为空数组
loading 改为真实请求状态
error 改为真实请求错误
```

验收标准：

```text
刷新页面后数据来自 GET /api/admin/providers/domestic
删除 INITIAL_PROVIDERS
删除 sk-alibaba-example、sk-deepseek-example 这类示例密钥
```

#### 任务 P-002：开启/关闭渠道商调用真实后端路由

当前 mock：

```text
toggleProvider() 只 setProviders()
```

改造目标：

```text
开启时调用 POST /api/admin/providers/{provider_id}/enable
关闭时调用 POST /api/admin/providers/{provider_id}/disable
成功后重新 loadProviders()
失败时展示错误
```

验收标准：

```text
点击开启/关闭后请求后端
刷新页面后状态仍然存在
```

注意：如果后端仍使用内存 mock，刷新服务后状态会丢失。因此还需要后端任务 P-101。

#### 任务 P-003：测试连接调用真实后端路由

当前 mock：

```text
handleTest() 只更新 lastTestedAt
```

改造目标：

```text
调用 POST /api/admin/providers/{provider_id}/test
展示真实测试结果
测试失败时展示错误原因
```

验收标准：

```text
测试按钮触发后端请求
成功显示最近测试时间
失败显示 provider 返回的错误信息
```

#### 任务 P-004：添加渠道商调用后端创建接口

当前问题：

```text
前端有“添加渠道商”弹窗
但后端目前没有真正的 create provider 路由
```

需要新增后端路由：

```text
POST /api/admin/providers
```

前端改造：

```text
handleAddProvider() 不再 setProviders()
改为 api.createAdminProvider(form)
成功后 loadProviders()
```

验收标准：

```text
添加渠道商后数据持久化
刷新页面后卡片仍存在
API Key 不在前端明文保存
页面只展示脱敏后的 API Key
```

### 11.2 后端任务

#### 任务 P-101：渠道商数据从 _DOMESTIC_PROVIDERS 改为持久化存储

文件：

```text
hermes_cli/web_server_extensions.py
```

当前 mock：

```text
_DOMESTIC_PROVIDERS: List[DomesticProvider] = [...]
```

改造方案：

```text
新增 providers.json 或数据库表
保存 provider、displayName、baseUrl、models、enabled、lastTestedAt
API Key 单独保存到 .env、auth store 或安全密钥存储
返回给前端时只返回 apiKeyConfigured 和脱敏信息
```

建议存储路径：

```text
~/.hermes/data/admin-published/providers.json
```

验收标准：

```text
重启 dashboard 后渠道商数据仍存在
后端响应不返回 API Key 明文
```

#### 任务 P-102：渠道商接入 Hermes runtime 配置链路

目标：

```text
添加或启用渠道商后，可写入 Hermes 运行时配置
```

需要对接：

```text
config.yaml:
  model.provider
  model.default
  model.base_url

.env 或 auth store:
  对应 provider 的 API Key
```

相关现有能力：

```text
POST /api/model/set
hermes_cli.config.save_config()
hermes_cli.config.save_env_value()
hermes_cli.runtime_provider
hermes_cli.auth.resolve_provider()
providers/base.py ProviderProfile
```

验收标准：

```text
管理员端选择默认模型后，Hermes 实际会使用该 provider/model
新开会话时模型配置生效
```

#### 任务 P-103：测试连接发起真实模型请求

目标：

```text
POST /api/admin/providers/{provider_id}/test 不再只更新时间
```

测试方式建议：

```text
优先请求 {baseUrl}/models
如果 provider 不支持 /models，则请求 chat/completions 发送极短测试消息
```

验收标准：

```text
API Key 错误时返回认证失败
Base URL 错误时返回连接失败
模型不可用时返回模型错误
成功时记录 lastTestedAt
```

## 12. 账号管理去 Mock 任务

### 12.1 前端任务

#### 任务 A-001：AdminAccountsPage.tsx 改为调用 api.getAdminAccounts()

当前 mock：

```text
const mockData: Account[] = [...]
setAccounts(mockData)
```

改造目标：

```text
loadAccounts() 调用 api.getAdminAccounts()
删除 mockData
```

验收标准：

```text
账号列表来自 GET /api/admin/accounts
搜索、统计卡片基于真实响应计算
```

#### 任务 A-002：账号操作调用后端路由

当前 mock：

```text
handleEnable()
handleDisable()
handleResetPassword()
handleDelete()
```

改造目标：

```text
启用：POST /api/admin/accounts/{account_id}/enable
禁用：POST /api/admin/accounts/{account_id}/disable
重置密码：POST /api/admin/accounts/{account_id}/reset-password
删除：DELETE /api/admin/accounts/{account_id}
```

验收标准：

```text
操作后重新 loadAccounts()
失败展示后端错误
不能删除管理员账号
```

### 12.2 后端任务

#### 任务 A-101：账号数据从 _ACCOUNTS 改为真实用户存储

当前 mock：

```text
_ACCOUNTS: List[Account] = [...]
```

改造目标：

```text
读取真实用户数据源
至少包含 username、role、status、createdAt、lastLoginAt
```

需要先确认当前登录系统的真实用户存储位置，例如：

```text
auth.json
users.json
数据库
现有 LoginPage 对应的认证后端
```

验收标准：

```text
页面展示真实注册用户
重启服务后账号状态不丢失
```

#### 任务 A-102：账号状态与登录鉴权打通

目标：

```text
禁用账号后，该用户不能继续登录或继续使用接口
```

验收标准：

```text
disabled 用户登录失败
disabled 用户已有 token 被拒绝或过期
管理员账号不能被普通接口禁用
```

#### 任务 A-103：真实密码重置

当前 mock：

```text
new_password = "temp123456"
```

改造目标：

```text
生成随机临时密码
保存密码哈希
记录必须修改密码状态
返回一次性临时密码或走安全通知流程
```

验收标准：

```text
不再使用固定 temp123456
密码不明文落盘
重置操作写审计日志
```

## 13. 充值页面去 Mock 任务

### 13.1 前端任务

#### 任务 R-001：RechargePage.tsx 改为调用真实充值 API

当前 mock：

```text
mockBalance = 85000
mockOrders
mockOrder
```

改造目标：

```text
loadBalance() 调用 api.getRechargeBalance()
loadOrders() 调用 api.getRechargeOrders()
handleSubmit() 调用 api.createRechargeOrder()
handleCancelOrder() 调用 api.cancelRechargeOrder()
```

验收标准：

```text
余额来自 GET /api/recharge/balance
订单来自 GET /api/recharge/orders
创建订单来自 POST /api/recharge/orders
取消订单来自 POST /api/recharge/orders/{order_id}/cancel
```

#### 任务 R-002：前端展示真实支付二维码

当前 mock：

```text
qrCodeUrl: "https://placeholder.com/qrcode"
```

改造目标：

```text
展示后端返回的真实 qrCodeUrl 或 paymentUrl
根据订单状态轮询刷新
```

验收标准：

```text
二维码可扫码
支付成功后订单状态变为 paid
余额自动刷新
```

### 13.2 后端任务

#### 任务 R-101：充值订单从 _RECHARGE_ORDERS 改为真实订单存储

当前 mock：

```text
_RECHARGE_ORDERS: List[RechargeOrder] = []
```

改造目标：

```text
新增订单表或 orders.json
保存 orderNo、userId、amountCny、tokenAmount、paymentMethod、status、createdAt、paidAt、expiredAt
```

验收标准：

```text
重启服务后订单仍存在
不同用户只能看到自己的订单
管理员可统计全部订单
```

#### 任务 R-102：接入真实支付渠道

目标：

```text
微信支付/支付宝至少接入一个真实渠道
```

需要实现：

```text
创建支付订单
生成二维码
支付回调验签
订单状态更新
余额入账
失败和过期处理
```

验收标准：

```text
支付成功后 tokenBalance 增加
重复回调不会重复入账
错误签名被拒绝
```

#### 任务 R-103：余额和流水真实化

目标：

```text
GET /api/recharge/balance 不再返回固定 85000
```

改造目标：

```text
余额从用户账户表或钱包表读取
充值成功写入余额流水
Token 消耗写入消耗流水
```

验收标准：

```text
余额 = 入账 Token - 消耗 Token
前端展示余额与后端一致
```

## 14. 数据面板去 Mock 任务

### 14.1 前端任务

#### 任务 D-001：AdminDashboardPage.tsx 改为调用真实 Dashboard API

当前 mock：

```text
mockSummary
mockRechargeRanking
mockTokenRanking
```

改造目标：

```text
getAdminDashboardSummary()
getAdminRechargeRanking()
getAdminTokenUsageRanking()
```

验收标准：

```text
删除 mockSummary、mockRechargeRanking、mockTokenRanking
页面数据来自后端响应
```

### 14.2 后端任务

#### 任务 D-101：Dashboard summary 从真实数据聚合

当前 mock：

```text
todayRecharge=320.0
monthRecharge=4500.0
todayTokenUsed=125000
monthTokenUsed=2340000
```

改造目标：

```text
totalRecharge 从真实已支付订单求和
todayRecharge 从今日已支付订单求和
monthRecharge 从本月已支付订单求和
totalTokenUsed 从真实 token usage 记录求和
todayTokenUsed 从今日 usage 求和
monthTokenUsed 从本月 usage 求和
totalUsers 从真实用户表统计
activeUsers 从真实登录/活跃记录统计
totalOrders/successOrders/failedOrders 从真实订单表统计
```

验收标准：

```text
移除所有写死统计值
统计口径有明确时间范围
后端返回值与数据库查询一致
```

#### 任务 D-102：用户排行从真实数据聚合

当前：

```text
充值排行基于 _ACCOUNTS.totalRechargeAmount
Token 排行基于 _ACCOUNTS.totalTokenUsed
```

改造目标：

```text
充值排行从订单表按 user 聚合
Token 消耗排行从 usage 表按 user 聚合
```

验收标准：

```text
排行可按时间范围扩展
金额和 Token 与明细流水可追溯
```

## 15. 推荐实施顺序

建议不要一次性全部重写，可以按下面顺序推进：

```text
阶段 1：前端先接已有后端路由
  F-001
  P-001 / P-002 / P-003
  A-001 / A-002
  R-001
  D-001

阶段 2：后端从内存 mock 改成持久化
  P-101
  A-101
  R-101
  D-101 / D-102

阶段 3：接入真实业务能力
  P-102 / P-103
  A-102 / A-103
  R-102 / R-103

阶段 4：补测试和安全
  API 权限测试
  表单校验测试
  支付回调验签测试
  API Key 脱敏测试
  审计日志
```

最优先建议：

```text
1. 先做渠道商管理，因为它直接关系 DeepSeek 是否真正接入 Hermes runtime。
2. 再做充值，因为它涉及金额和余额。
3. 再做账号管理。
4. 最后做数据面板，因为它依赖账号、充值、Token 用量等真实数据源。
```
