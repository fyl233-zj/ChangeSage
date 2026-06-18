// ChangeSage v2 — All-in-One Service Worker

// ============================================================
// DB LAYER (inline to avoid importScripts failures)
// ============================================================
const DB_NAME = "changesage";
const DB_VERSION = 1;
let _db = null;

function openDB() {
  return new Promise((resolve, reject) => {
    if (_db) return resolve(_db);
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains("monitors")) {
        const m = db.createObjectStore("monitors", { keyPath: "id", autoIncrement: true });
        m.createIndex("isActive", "isActive", { unique: false });
      }
      if (!db.objectStoreNames.contains("snapshots")) {
        const s = db.createObjectStore("snapshots", { keyPath: "id", autoIncrement: true });
        s.createIndex("monitorId", "monitorId", { unique: false });
      }
      if (!db.objectStoreNames.contains("changes")) {
        const c = db.createObjectStore("changes", { keyPath: "id", autoIncrement: true });
        c.createIndex("monitorId", "monitorId", { unique: false });
      }
      if (!db.objectStoreNames.contains("settings")) {
        db.createObjectStore("settings", { keyPath: "key" });
      }
    };
    req.onsuccess = (e) => { _db = e.target.result; resolve(_db); };
    req.onerror = (e) => reject(e.target.error);
  });
}

function dbGetActiveMonitors() {
  return openDB().then(db => new Promise((resolve) => {
    const tx = db.transaction("monitors", "readonly");
    const idx = tx.objectStore("monitors").index("isActive");
    const req = idx.getAll(true);
    req.onsuccess = () => resolve(req.result || []);
  }));
}

function dbGetAllMonitors() {
  return openDB().then(db => new Promise((resolve) => {
    const tx = db.transaction("monitors", "readonly");
    const req = tx.objectStore("monitors").getAll();
    req.onsuccess = () => resolve(req.result || []);
  }));
}

function dbAddMonitor(data) {
  return openDB().then(db => new Promise((resolve) => {
    const tx = db.transaction("monitors", "readwrite");
    const record = {
      url: data.url, name: data.name || data.url,
      selector: data.selector || null,
      frequency: data.frequency || 600,
      isActive: true, createdAt: Date.now(),
      lastCheckedAt: null, lastChangedAt: null
    };
    const req = tx.objectStore("monitors").add(record);
    req.onsuccess = () => resolve(req.result);
  }));
}

function dbUpdateMonitor(id, updates) {
  return openDB().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction("monitors", "readwrite");
    const store = tx.objectStore("monitors");
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const m = getReq.result;
      if (!m) return reject(new Error("not found"));
      Object.assign(m, updates);
      store.put(m).onsuccess = () => resolve(m);
    };
  }));
}

function dbDeleteMonitor(id) {
  return openDB().then(db => new Promise((resolve) => {
    const tx = db.transaction(["monitors", "snapshots", "changes"], "readwrite");
    tx.objectStore("monitors").delete(id);
    const snapIdx = tx.objectStore("snapshots").index("monitorId");
    snapIdx.getAllKeys(id).onsuccess = (e) => {
      for (const key of e.target.result) tx.objectStore("snapshots").delete(key);
    };
    const chIdx = tx.objectStore("changes").index("monitorId");
    chIdx.getAllKeys(id).onsuccess = (e) => {
      for (const key of e.target.result) tx.objectStore("changes").delete(key);
    };
    tx.oncomplete = resolve;
  }));
}

function dbGetMonitorCount() {
  return openDB().then(db => new Promise((resolve) => {
    const req = db.transaction("monitors", "readonly").objectStore("monitors").count();
    req.onsuccess = () => resolve(req.result);
  }));
}

function dbAddSnapshot(data) {
  return openDB().then(db => new Promise((resolve) => {
    const req = db.transaction("snapshots", "readwrite").objectStore("snapshots").add(data);
    req.onsuccess = () => resolve(req.result);
  }));
}

function dbGetSnapshots(monitorId) {
  return openDB().then(db => new Promise((resolve) => {
    const tx = db.transaction("snapshots", "readonly");
    const idx = tx.objectStore("snapshots").index("monitorId");
    const req = idx.getAll(monitorId);
    req.onsuccess = () => {
      const list = req.result || [];
      list.sort((a, b) => (b.fetchedAt || 0) - (a.fetchedAt || 0));
      resolve(list);
    };
  }));
}

function dbAddChange(data) {
  return openDB().then(db => new Promise((resolve) => {
    const req = db.transaction("changes", "readwrite").objectStore("changes").add(data);
    req.onsuccess = () => resolve(req.result);
  }));
}

function dbGetChanges(monitorId, limit) {
  limit = limit || 50;
  return openDB().then(db => new Promise((resolve) => {
    const tx = db.transaction("changes", "readonly");
    const idx = tx.objectStore("changes").index("monitorId");
    const req = idx.getAll(monitorId);
    req.onsuccess = () => {
      const list = req.result || [];
      list.sort((a, b) => (b.detectedAt || 0) - (a.detectedAt || 0));
      resolve(list.slice(0, limit));
    };
  }));
}

function dbGetRecentChanges(limit) {
  limit = limit || 20;
  return openDB().then(db => new Promise((resolve) => {
    const req = db.transaction("changes", "readonly").objectStore("changes").getAll();
    req.onsuccess = () => {
      const list = req.result || [];
      list.sort((a, b) => (b.detectedAt || 0) - (a.detectedAt || 0));
      resolve(list.slice(0, limit));
    };
  }));
}

function dbUpdateChange(id, updates) {
  return openDB().then(db => new Promise((resolve) => {
    const tx = db.transaction("changes", "readwrite");
    const store = tx.objectStore("changes");
    store.get(id).onsuccess = (e) => {
      const c = e.target.result;
      if (!c) return resolve(null);
      Object.assign(c, updates);
      store.put(c).onsuccess = () => resolve(c);
    };
  }));
}

function dbGetSetting(key) {
  return openDB().then(db => new Promise((resolve) => {
    const req = db.transaction("settings", "readonly").objectStore("settings").get(key);
    req.onsuccess = () => resolve(req.result ? req.result.value : null);
  }));
}

function dbSetSetting(key, value) {
  return openDB().then(db => new Promise((resolve) => {
    const tx = db.transaction("settings", "readwrite");
    tx.objectStore("settings").put({ key: key, value: value });
    tx.oncomplete = resolve;
  }));
}

// ============================================================
// FETCHER
// ============================================================
async function fetchPage(url, selector) {
  const resp = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" }
  });
  if (!resp.ok && resp.status !== 304) {
    return { url: url, html: "", text: "", statusCode: resp.status, fetchedAt: Date.now() };
  }
  const html = await resp.text();
  let text = html;
  if (selector) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const el = doc.querySelector(selector);
    text = el ? el.textContent.replace(/\s+/g, " ").trim() : "";
  } else {
    const doc = new DOMParser().parseFromString(html, "text/html");
    ["script", "style", "nav", "footer", "header", "noscript", "iframe"].forEach(tag => {
      doc.querySelectorAll(tag).forEach(el => el.remove());
    });
    text = (doc.body ? doc.body.textContent : "").replace(/\s+/g, " ").trim();
  }
  return {
    url: url,
    html: html.substring(0, 500000),
    text: text.substring(0, 100000),
    statusCode: resp.status,
    fetchedAt: Date.now()
  };
}

// ============================================================
// DIFFER
// ============================================================
function compareTexts(oldText, newText) {
  if (!oldText && !newText) return { hasChanges: false, changeRatio: 0, addedLines: [], removedLines: [], changedSections: [] };
  if (oldText === newText) return { hasChanges: false, changeRatio: 0, addedLines: [], removedLines: [], changedSections: [] };
  const oldLines = filterLines(oldText || "");
  const newLines = filterLines(newText || "");
  const added = newLines.filter(l => oldLines.indexOf(l) === -1);
  const removed = oldLines.filter(l => newLines.indexOf(l) === -1);
  const changed = findReplacements(oldLines, newLines);
  const total = Math.max(oldLines.length, newLines.length, 1);
  const changes = added.length + removed.length + changed.length;
  const ratio = changes / total;
  if (ratio < 0.03) return { hasChanges: false, changeRatio: ratio, addedLines: [], removedLines: [], changedSections: [] };
  return { hasChanges: true, changeRatio: ratio, addedLines: added.slice(0, 20), removedLines: removed.slice(0, 20), changedSections: changed.slice(0, 10) };
}

function filterLines(text) {
  return text.split("\n").map(l => l.trim()).filter(l => {
    if (!l || l.length < 5) return false;
    if (/^[\d.,\s]+$/.test(l)) return false;
    return true;
  });
}

function findReplacements(oldLines, newLines) {
  const result = [];
  const lcs = buildLCS(oldLines, newLines);
  const lcsSet = new Set(lcs.map(x => x.oldIdx));
  let i = 0;
  while (i < oldLines.length) {
    if (lcsSet.has(i)) { i++; continue; }
    let j = i;
    while (j < oldLines.length && !lcsSet.has(j)) j++;
    if (j - i >= 1) {
      const prevLcs = lcs.filter(x => x.oldIdx < i);
      const nextLcs = lcs.filter(x => x.oldIdx >= j);
      const newStart = prevLcs.length > 0 ? prevLcs[prevLcs.length - 1].newIdx + 1 : 0;
      const newEnd = nextLcs.length > 0 ? nextLcs[0].newIdx : newLines.length;
      const oldPart = oldLines.slice(i, j).join(" | ");
      const newPart = newLines.slice(newStart, newEnd).join(" | ");
      if (oldPart !== newPart) {
        result.push("Line " + (i + 1) + "-" + j + ": " + oldPart.substring(0, 80) + " -> " + newPart.substring(0, 80));
      }
    }
    i = j;
  }
  return result;
}

function buildLCS(a, b) {
  const m = a.length, n = b.length;
  const dp = [];
  for (let x = 0; x <= m; x++) { dp[x] = []; for (let y = 0; y <= n; y++) dp[x][y] = 0; }
  for (let x = 1; x <= m; x++) {
    for (let y = 1; y <= n; y++) {
      dp[x][y] = a[x - 1] === b[y - 1] ? dp[x - 1][y - 1] + 1 : Math.max(dp[x - 1][y], dp[x][y - 1]);
    }
  }
  const lcs = [];
  let x = m, y = n;
  while (x > 0 && y > 0) {
    if (a[x - 1] === b[y - 1]) {
      lcs.unshift({ line: a[x - 1], oldIdx: x - 1, newIdx: y - 1 });
      x--; y--;
    } else if (dp[x - 1][y] >= dp[x][y - 1]) { x--; }
    else { y--; }
  }
  return lcs;
}

// ============================================================
// SUMMARIZER
// ============================================================
const SUMMARY_PROMPT = "You are ChangeSage, an AI that monitors webpages for users. A monitored page has changed.\n\nURL: {url}\nPage title: {name}\n\nChanges detected:\nAdded content: {added}\nRemoved content: {removed}\nModified content: {changed}\n\nSummarize the changes in 2-3 sentences a regular person can understand.\nThen add 1 sentence about the practical impact: what does this mean for the person monitoring this page?\nFormat: SUMMARY: [your 2-3 sentence summary] IMPACT: [1 sentence impact]";

async function summarizeChanges(apiKey, url, name, added, removed, changed) {
  if (!apiKey) return null;
  const prompt = SUMMARY_PROMPT
    .replace("{url}", url).replace("{name}", name)
    .replace("{added}", added || "(none)")
    .replace("{removed}", removed || "(none)")
    .replace("{changed}", changed || "(none)");
  try {
    const resp = await fetch("https://api.deepseek.com/v1/chat/completions", {
      method: "POST",
      headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "deepseek-chat", messages: [{ role: "user", content: prompt }], max_tokens: 300, temperature: 0.3 })
    });
    if (resp.ok) {
      const data = await resp.json();
      return data.choices[0].message.content.trim();
    }
  } catch (e) { console.error("[ChangeSage] AI error:", e.message); }
  return null;
}

// ============================================================
// MAIN LOGIC
// ============================================================
const CHECK_INTERVAL_MINUTES = 10;

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "monitor-page",
    title: "用ChangeSage监控此页面",
    contexts: ["page"]
  });
  chrome.alarms.create("check-monitors", { periodInMinutes: CHECK_INTERVAL_MINUTES });
  console.log("[ChangeSage] Ready. Checking every " + CHECK_INTERVAL_MINUTES + " min.");
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.get("check-monitors", (alarm) => {
    if (!alarm) chrome.alarms.create("check-monitors", { periodInMinutes: CHECK_INTERVAL_MINUTES });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "monitor-page") {
    chrome.storage.local.set({ pendingUrl: info.pageUrl || tab.url, pendingTitle: tab.title || "" });
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "check-monitors") checkAllMonitors();
});

async function checkAllMonitors() {
  try {
    const monitors = await dbGetActiveMonitors();
    if (!monitors.length) return;

    // Enforce plan limits
    const plan = (await dbGetSetting("plan")) || "free";
    const limits = { free: 3, pro: 50, business: 200 };
    const maxMonitors = limits[plan] || 3;
    const toCheck = monitors.slice(0, maxMonitors);

    const now = Date.now();
    for (const m of toCheck) {
      if (m.lastCheckedAt && (now - m.lastCheckedAt) / 1000 < m.frequency) continue;
      try { await checkOne(m); } catch (e) { console.error("Check failed:", m.url, e.message); }
      await new Promise(r => setTimeout(r, 500));
    }
  } catch (e) { console.error("checkAll error:", e.message); }
}

async function checkOne(monitor) {
  const page = await fetchPage(monitor.url, monitor.selector);
  await dbAddSnapshot({ monitorId: monitor.id, html: page.html, text: page.text, statusCode: page.statusCode, fetchedAt: page.fetchedAt });
  const snaps = await dbGetSnapshots(monitor.id);
  const prevSnap = snaps.length >= 2 ? snaps[1] : null;
  await dbUpdateMonitor(monitor.id, { lastCheckedAt: page.fetchedAt });
  if (prevSnap && prevSnap.statusCode === 200 && page.statusCode === 200) {
    const result = compareTexts(prevSnap.text || "", page.text || "");
    if (result.hasChanges) {
      const addedStr = result.addedLines.join("\n") || null;
      const removedStr = result.removedLines.join("\n") || null;
      const changedStr = result.changedSections.join("\n") || null;
      const changeId = await dbAddChange({
        monitorId: monitor.id, oldSnapshotId: prevSnap.id, newSnapshotId: snaps[0].id,
        addedLines: addedStr, removedLines: removedStr, changedSections: changedStr,
        aiSummary: null, detectedAt: Date.now()
      });
      await dbUpdateMonitor(monitor.id, { lastChangedAt: Date.now() });
      notifyChange(monitor, changeId, addedStr, removedStr, changedStr);
    }
  }
}

async function notifyChange(monitor, changeId, added, removed, changed) {
  const apiKey = await dbGetSetting("apiKey");
  let summary = null;
  if (apiKey) {
    summary = await summarizeChanges(apiKey, monitor.url, monitor.name, added, removed, changed);
    if (summary) await dbUpdateChange(changeId, { aiSummary: summary });
  }
  const msg = (summary || "Page content has changed.").substring(0, 120);
  chrome.action.setBadgeText({ text: "1" });
  chrome.action.setBadgeBackgroundColor({ color: "#2563eb" });
  chrome.notifications.create("change-" + changeId, {
    type: "basic", iconUrl: "icons/icon128.png",
    title: "ChangeSage: " + monitor.name, message: msg, priority: 1
  });
}
