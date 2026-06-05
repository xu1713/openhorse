# OpenHorse Agent — 国内优化版

> 基于 Hermes Agent 改造，屏蔽国外服务，启用国内替代

## 快速开始

```bash
# 1. 安装依赖（国内镜像已配置）
pip install -e .

# 2. 使用国内优化配置启动
hermes --config ~/openhorse/openhorse_config.yaml
```

Web 管理面板侧边栏默认显示 **用量统计**（`dashboard.show_token_analytics: true`），可查看历史 Token 用量。

## 国内化改造清单

### ✅ 已完成改造

#### 1. 下载源（系统级）
| 源 | 国内镜像 | 配置文件 |
|---|---|---|
| pip | mirrors.aliyun.com | `~/.pip/pip.conf` |
| npm | registry.npmmirror.com | `~/.npmrc` + `项目/.npmrc` |
| uv | mirrors.aliyun.com | `项目/uv.toml` |

#### 2. 运行时配置
| 配置 | 文件 |
|---|---|
| 国内优化配置 | `openhorse_config.yaml` |

#### 3. 模型提供商
| 国内提供商 | 状态 | 说明 |
|---|---|---|
| DeepSeek | ✅ **默认** | deepseek-v4-flash / deepseek-chat |
| 阿里通义千问 | ✅ 已配置 | qwen-plus / qwen-max (DashScope) |
| MiniMax | ✅ 已配置 | minimax-text-01 |
| 阶跃星辰 (StepFun) | ✅ 已配置 | step-2-16k |
| 月之暗面 Kimi | ✅ 已配置 | kimi-k2 |

#### 4. 国内消息平台
| 平台 | 状态 | 工具集 |
|---|---|---|
| 钉钉 | ✅ 已启用 | hermes-dingtalk |
| 飞书 | ✅ 已启用 | hermes-feishu + feishu_doc/feishu_drive |
| 企业微信 | ✅ 已启用 | hermes-wecom / hermes-wecom-callback |
| 微信 | ✅ 已启用 | hermes-weixin |
| QQ 机器人 | ✅ 已启用 | hermes-qqbot |
| 腾讯元宝 | ✅ 已启用 | hermes-yuanbao |

#### 5. 屏蔽的国外服务
| 国外服务 | 状态 | 国内替代建议 |
|---|---|---|
| Discord | ❌ 已屏蔽 | 飞书/钉钉/企微 |
| Slack | ❌ 已屏蔽 | 钉钉/飞书 |
| WhatsApp | ❌ 已屏蔽 | 微信 |
| Signal | ❌ 已屏蔽 | 微信 |
| Telegram | 可选保留 | — |
| X/Twitter 搜索 | ❌ 已屏蔽 | 微博搜索 |
| Spotify | ❌ 已屏蔽 | 网易云音乐/QQ音乐 |
| Home Assistant | ❌ 已屏蔽 | 米家/天猫精灵 |
| Google Meet | ❌ 已屏蔽 | 腾讯会议/钉钉会议 |
| Twilio SMS | ❌ 已屏蔽 | 国内短信服务 |
| Mattermost | ❌ 已屏蔽 | 钉钉/飞书 |
| Matrix | ❌ 已屏蔽 | 微信 |

### 📝 填写 API Key 即可使用

编辑 `openhorse_config.yaml`，填入对应服务的 API Key：

```yaml
providers:
  alibaba:
    api_key: "sk-xxxx"          # https://dashscope.aliyun.com/
  minimax:
    api_key: "sk-xxxx"          # https://platform.minimax.com/
  stepfun:
    api_key: "sk-xxxx"          # https://platform.stepfun.com/
  kimi:
    api_key: "sk-xxxx"          # https://platform.moonshot.cn/
```

## 代码结构国内化标注

`toolsets.py` 中的每个工具集已添加标签：

```
[CN-DOMESTIC] ✅  = 国内平台/工具
[CN-FOREIGN]  ❌  = 国外平台/工具
[CN-NEUTRAL]      = 通用工具（无国界限制）
```

## 建议新增的技能

以下国内技能可以按需开发：

- weibo-search — 微博内容搜索
- netease-music — 网易云音乐播放/搜索
- xiaomi-home — 米家智能家居控制
- baidu-search — 百度搜索集成
- aliyun-oss — 阿里云 OSS 文件管理
- tencent-cos — 腾讯云 COS 文件管理
- alipay — 支付宝支付查询
- wechat-pay — 微信支付查询
