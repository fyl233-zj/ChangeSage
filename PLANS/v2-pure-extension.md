# ChangeSage v2 — 纯浏览器插件 完整开发计划书

> 砍掉 Python 后端，全部逻辑在 Chrome 插件内完成。用户安装即用，零配置。

---

## 一、产品架构总览

```
Chrome Extension (Manifest V3)
│
├── Service Worker (background.js) ← 主引擎
│   ├── chrome.alarms → 每 N 分钟触发检查
│   ├── fetcher.js → fetch() 抓取目标网页
│   ├── parser.js → DOMParser 提取文本/CSS选择器
│   ├── differ.js → 文本 diff 对比（JS 版 difflib）
│   ├── summarizer.js → 调 DeepSeek API 生成 AI 摘要
│   ├── db.js → IndexedDB 存储全部数据
│   ├── chrome.notifications → 桌面通知
│   └── chrome.contextMenus → 右键菜单添加监控
│
├── Popup (popup.html/js/css) ← 用户界面
│   ├── 监控列表 + 添加 + 删除
│   ├── 变更历史查看
│   ├── API Key 设置
│   └── 升级入口（Chrome Web Store 支付）
│
└── No Backend Needed
    数据: IndexedDB
    调度: chrome.alarms
    抓取: fetch() + host_permissions
    AI: 直连 DeepSeek API
```

数据流：
```
用户右键网页 → popup 预填 URL → 存入 IndexedDB
                      ↓
chrome.alarms 触发 → fetcher 抓取 → parser 提取文本
                      ↓
            differ 对比上次快照 → 有变更？
                      ↓ 是
           summarizer 调 DeepSeek → AI 摘要存入 IndexedDB
                      ↓
         chrome.notifications → 桌面弹窗 + badge 数字
                      ↓
          popup 展示变更列表（含 AI 摘要）
```

---

## 二、模块清单与状态

| # | 模块 | 状态 | 优先级 | 说明 |
|---|------|------|--------|------|
| M1 | manifest.json 更新 | ⬜ | P0 | 权限配置：alarms, notifications, storage, host_permissions |
| M2 | IndexedDB 存储层 (db.js) | ⬜ | P0 | 替代 SQLite：monitors/snapshots/changes 三张表 |
| M3 | 页面抓取引擎 (fetcher.js) | ⬜ | P0 | fetch() + DOMParser + CSS 选择器支持 |
| M4 | 文本 diff 引擎 (differ.js) | ⬜ | P0 | JS 版 difflib，3% 误报阈值 |
| M5 | AI 摘要 (summarizer.js) | ⬜ | P1 | 调用 DeepSeek API，后台静默执行 |
| M6 | 定时调度 (alarms) | ⬜ | P0 | chrome.alarms 替代 APScheduler，默认 10 分钟 |
| M7 | 通知系统 | ⬜ | P1 | chrome.notifications + badge 数字 |
| M8 | Popup UI 改造 | ⬜ | P0 | 砍掉 API 调用，改用 IndexedDB 直接读写 |
| M9 | 右键菜单 | ⬜ | P1 | 复用现有 contextMenus 逻辑 |
| M10 | Chrome Web Store 上架准备 | ⬜ | P1 | 图标、截图、描述、隐私政策 |
| M11 | 清理 Python 后端 | ⬜ | P2 | 删除 backend/ 目录（保留备份） |
| M12 | 安装说明 | ⬜ | P1 | 简化为"Chrome 加载扩展程序"3 步 |

---

## 三、详细设计

### M1: manifest.json

```json
{
  "manifest_version": 3,
  "name": "ChangeSage — AI Website Change Monitor",
  "version": "2.0",
  "description": "Monitor any webpage for changes. AI tells you what changed and why it matters.",
  "permissions": ["storage", "alarms", "notifications", "contextMenus", "unlimitedStorage"],
  "host_permissions": ["<all_urls>", "https://api.deepseek.com/*"],
  "background": {"service_worker": "background.js"},
  "action": {"default_popup": "popup/popup.html"},
  "icons": {"16": "icons/icon16.png", "48": "icons/icon48.png", "128": "icons/icon128.png"}
}
```

关键变更：
- 新增 `unlimitedStorage`：IndexedDB 存快照可能需要较大空间
- 新增 `host_permissions: ["<all_urls>"]`：允许 fetch 任意网页
- 移除 `http://localhost:8000/*`

### M2: IndexedDB 存储层 (db.js)

三张"表"（IndexedDB object stores）：

```javascript
// monitors store
{
  id: autoIncrement,
  url: string,
  name: string,
  selector: string | null,
  frequency: number,        // 秒，默认 600
  lastCheckedAt: Date | null,
  lastChangedAt: Date | null,
  isActive: boolean,
  createdAt: Date
}

// snapshots store
{
  id: autoIncrement,
  monitorId: number,
  html: string,
  text: string,
  fetchedAt: Date,
  statusCode: number
}

// changes store
{
  id: autoIncrement,
  monitorId: number,
  oldSnapshotId: number,
  newSnapshotId: number,
  addedLines: string | null,
  removedLines: string | null,
  changedSections: string | null,
  aiSummary: string | null,
  detectedAt: Date
}

// settings store (key-value)
{
  key: "apiKey" | "plan" | "email",
  value: string
}
```

所有 DB 操作通过 `db.js` 统一封装，暴露 async 接口。

### M3: 页面抓取引擎 (fetcher.js)

```javascript
async function fetchPage(url, selector) {
  const resp = await fetch(url);
  const html = await resp.text();
  let text = html;
  
  if (selector) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const el = doc.querySelector(selector);
    text = el ? el.textContent.trim() : '';
  } else {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    ['script','style','nav','footer','header'].forEach(tag => {
      doc.querySelectorAll(tag).forEach(el => el.remove());
    });
    text = doc.body?.textContent?.trim() || '';
  }
  
  return { html, text, statusCode: resp.status, fetchedAt: new Date() };
}
```

### M4: 文本 diff 引擎 (differ.js)

移植 Python `services/differ.py` 的逻辑：

```javascript
function compareTexts(oldText, newText) {
  if (oldText === newText) return { hasChanges: false, ... };
  
  const oldLines = filteredLines(oldText);
  const newLines = filteredLines(newText);
  
  const added = newLines.filter(l => !oldLines.includes(l));
  const removed = oldLines.filter(l => !newLines.includes(l));
  
  // LCS-based 修改检测
  const changed = findChangedSections(oldLines, newLines);
  
  const total = Math.max(oldLines.length, newLines.length, 1);
  const ratio = (added.length + removed.length + changed.length) / total;
  
  if (ratio < 0.03) return { hasChanges: false, ... };
  
  return { hasChanges: true, changeRatio: ratio, addedLines, removedLines, changedSections };
}
```

### M5: AI 摘要 (summarizer.js)

直接从 Service Worker 调用 DeepSeek API。

### M6: 定时调度 (background.js)

```javascript
chrome.alarms.create('check-monitors', { periodInMinutes: 10 });

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'check-monitors') await checkAllMonitors();
});
```

关键：Service Worker 空闲 30s 后终止，chrome.alarms 自动唤醒。

### M8: Popup UI 改造

现有 popup.html/css 保留。popup.js 改动：
- 砍掉所有 `api()` 调用
- 改用 `db.getMonitors()` / `db.addMonitor()` 等
- API Key 改用 `db.getSetting('apiKey')`

---

## 四、开发顺序

```
Phase 1 (P0): 核心引擎    [预计 2 小时]
  M1 → M2 → M3 → M4 → M6 → M8
  顺序: manifest → 存储层 → 抓取 → diff → 调度 → popup 改造
  验证: 创建监控 → 手动触发抓取 → 查看快照 → 确认 diff 工作

Phase 2 (P1): 差异化功能  [预计 1 小时]
  M5 → M7 → M9
  顺序: AI 摘要 → 通知 → 右键菜单
  验证: 设置 API Key → 变更后收到 AI 摘要通知

Phase 3 (P1): 上架准备    [预计 1 小时]
  M10 → M12
  顺序: 图标截图描述 → 隐私政策 → 安装说明

Phase 4 (P2): 收尾
  M11: 清理 Python 后端（保留 .zip 备份）
```

---

## 五、验收标准

- [ ] 用户在 Chrome 加载扩展程序 → 立即看到 popup
- [ ] 右键任意网页 → "Monitor this page" → 自动添加至列表
- [ ] 10 分钟后自动抓取 → 有变更时桌面弹出通知 + badge 数字
- [ ] 通知内容包含 AI 摘要（如已配置 API Key）
- [ ] 关闭 Chrome 不影响 → 重新打开后 alarm 继续工作
- [ ] 3 个监控为免费上限 → 第 4 个提示升级
- [ ] 无 Python 依赖 → 不需要任何外部安装

---

## 六、遗漏检查（自检）

用户旅程：
1. 获取工具 → Chrome 商店搜索安装 ✅
2. 首次启动 → 点击图标弹出 popup ✅
3. 设置 API Key → 输入 DeepSeek Key ✅
4. 添加监控 → 右键网页或手动输入 URL ✅
5. 等待检测 → 后台定时自动运行 ✅
6. 收到通知 → 桌面弹窗 + AI 摘要 ✅
7. 查看历史 → popup 变更列表 ✅
8. 触发付费 → 免费 3 个，需升级 ⚠️ (P3，先不做支付)
9. 升级激活 → ⚠️ Chrome Web Store Payments（P3）

**未覆盖的缺口：**
- G1: 支付系统 — 先用免费版上架，支付后续补（低优先级）
- G2: 邮件通知 — 砍掉，用桌面通知替代（不需要）
- G3: 多设备同步 — 砍掉，Local-First 不做同步（不需要）
