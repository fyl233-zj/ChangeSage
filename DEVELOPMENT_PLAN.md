# ChangeSage 完整开发计划书

> AI网页变更监控 + 智能摘要。对标 Visualping (200万用户, 2-36/mo)，核心差异化：AI告诉你"变了什么 + 对你有什么影响"。

---

## 二、模块清单与状态

| # | 模块 | 状态 | 优先级 | 说明 |
|---|------|------|--------|------|
| M1 | 项目脚手架 | ✅ | P0 | FastAPI项目结构, venv, requirements |
| M2 | 用户认证系统 | ✅ | P0 | 注册/登录/JWT, API Key管理 |
| M3 | 监控配置CRUD | ✅ | P0 | 用户创建/管理监控任务, 删除 |
| M4 | 页面抓取引擎 | ✅ | P0 | HTTP抓取, BeautifulSoup解析 |
| M5 | 变更检测引擎 | ✅ | P0 | HTML文本diff, 阈值过滤 |
| M6 | AI变更摘要 | ✅ | P1 | DeepSeek API集成, 自动摘要存储 |
| M7 | Stripe支付集成 | ✅ | P1 | 订阅计划, Webhook处理 |
| M8 | Chrome插件-基础 | ✅ | P0 | Manifest V3, popup登录+CRUD |
| M9 | Chrome插件-右键菜单 | ✅ | P0 | 右键添加监控, 预填URL |
| M10 | Chrome插件-通知 | ✅ | P1 | alarms轮询变更, badge, notification |
| M11 | Landing Page | ⬜ | P1 | 定价页, 功能展示 |
| M12 | 定时调度器 | ✅ | P0 | APScheduler每10分钟检查 |
| M13 | 邮件通知 | ⬜ | P2 | SendGrid |
| M14 | 数据看板 | ⬜ | P2 | 变更历史 |
| M15 | Chrome商店上架 | ⬜ | P1 | 图标, 截图, 描述 |
| M16 | 产品启动 | ⬜ | P1 | 部署, DNS |

---

## 三、已完成功能

- 用户注册/登录 (JWT + bcrypt)
- DeepSeek API Key管理 (加密存储)
- 监控CRUD (创建/列表/更新/删除, 含计划限制)
- 页面抓取 (httpx + BeautifulSoup)
- 文本变更检测 (difflib, 过滤器)
- AI摘要 (检测到变更自动调DeepSeek生成摘要)
- Stripe支付 (checkout + webhook)
- Chrome插件 popup (登录/监控管理/API Key设置/升级)
- 右键菜单 (任意网页一键添加监控)
- 定时调度 (每10分钟自动检查所有监控)
- 变更通知 (5分钟轮询, badge计数, 桌面通知)
- 首次检查立即触发

## 四、下次继续

- M11: Landing Page
- M13: 邮件通知
- M14: 数据看板
- M15: Chrome商店上架
