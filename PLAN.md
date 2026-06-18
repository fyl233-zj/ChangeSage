# ChangeSage 开发计划

## 产品定位
AI网页变更监控Chrome插件。Local-First架构，用户本地抓取检测，
用自己的API Key调AI摘要。服务器只做支付验证。

## 竞品与空间
Visualping 200万用户, 2-36/mo。但只用服务器端抓取(隐私差)且无AI摘要。
我们: 本地抓取(隐私好) + AI告诉你"变了什么+影响是什么"。

## 技术栈
Backend: Python 3.11 + FastAPI + SQLite
AI: DeepSeek API (用户自带Key)
Chrome: Manifest V3 + Service Worker
支付: Stripe

## 三大壁垒
1. Local-First: 数据不出用户电脑，竞品改不了商业模式
2. 用户自带API Key: 零AI成本，竞品要自建推理基础设施
3. 垂直深度: 先做电商竞品监控，AI不只摘要而是给行动建议

## 16模块 3阶段
Phase 1 (P0, 18h): 脚手架/认证/监控CRUD/抓取/检测/插件/调度
Phase 2 (P1, 14h): AI摘要/Stripe/通知/Landing/商店上架
Phase 3 (P2, 6h): 邮件/看板/Product Hunt

## 定价
Free: 3监控 每天 5次AI试用
Pro: 2.99/mo 50监控 每小时 全部AI
Business: 4.99/mo 200监控 自定义频率

## 分工
你: HTML/CSS/JS(1-2天) + popup UI + API通信 +商店上架()
我: 全部后端 + background.js/content.js + Landing + 部署

## 合规
Local-First = 用户浏览器抓取 = 法律等同于手动刷新网页
不是服务器端爬取，不存储用户数据，不触发CFAA/ToS条款
