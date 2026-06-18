// ChangeSage — IndexedDB Storage Layer
// Replaces SQLite backend. All data stored in browser.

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
        m.createIndex("userId", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains("snapshots")) {
        const s = db.createObjectStore("snapshots", { keyPath: "id", autoIncrement: true });
        s.createIndex("monitorId", "monitorId", { unique: false });
        s.createIndex("fetchedAt", "fetchedAt", { unique: false });
      }
      if (!db.objectStoreNames.contains("changes")) {
        const c = db.createObjectStore("changes", { keyPath: "id", autoIncrement: true });
        c.createIndex("monitorId", "monitorId", { unique: false });
        c.createIndex("detectedAt", "detectedAt", { unique: false });
      }
      if (!db.objectStoreNames.contains("settings")) {
        db.createObjectStore("settings", { keyPath: "key" });
      }
    };
    req.onsuccess = (e) => { _db = e.target.result; resolve(_db); };
    req.onerror = (e) => reject(e.target.error);
  });
}

// ---- Monitors ----

async function getMonitors() {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction("monitors", "readonly");
    const req = tx.objectStore("monitors").getAll();
    req.onsuccess = () => {
      const list = req.result || [];
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      resolve(list);
    };
  });
}

async function getActiveMonitors() {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction("monitors", "readonly");
    const idx = tx.objectStore("monitors").index("isActive");
    const req = idx.getAll(true);
    req.onsuccess = () => resolve(req.result || []);
  });
}

async function getMonitor(id) {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction("monitors", "readonly");
    const req = tx.objectStore("monitors").get(id);
    req.onsuccess = () => resolve(req.result || null);
  });
}

async function addMonitor(data) {
  const db = await openDB();
  const record = {
    url: data.url,
    name: data.name || data.url,
    selector: data.selector || null,
    frequency: data.frequency || 600,
    isActive: true,
    createdAt: Date.now(),
    lastCheckedAt: null,
    lastChangedAt: null
  };
  return new Promise((resolve) => {
    const tx = db.transaction("monitors", "readwrite");
    const req = tx.objectStore("monitors").add(record);
    req.onsuccess = () => resolve(req.result);
  });
}

async function updateMonitor(id, updates) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("monitors", "readwrite");
    const store = tx.objectStore("monitors");
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const m = getReq.result;
      if (!m) return reject(new Error("Monitor not found"));
      Object.assign(m, updates);
      store.put(m).onsuccess = () => resolve(m);
    };
  });
}

async function deleteMonitor(id) {
  const db = await openDB();
  // Delete monitor + related snapshots + related changes
  const tx = db.transaction(["monitors", "snapshots", "changes"], "readwrite");
  tx.objectStore("monitors").delete(id);

  const snapIdx = tx.objectStore("snapshots").index("monitorId");
  const snapReq = snapIdx.getAllKeys(id);
  snapReq.onsuccess = () => {
    for (const key of snapReq.result) {
      tx.objectStore("snapshots").delete(key);
    }
  };

  const chIdx = tx.objectStore("changes").index("monitorId");
  const chReq = chIdx.getAllKeys(id);
  chReq.onsuccess = () => {
    for (const key of chReq.result) {
      tx.objectStore("changes").delete(key);
    }
  };

  return new Promise((resolve) => { tx.oncomplete = resolve; });
}

// ---- Snapshots ----

async function addSnapshot(data) {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction("snapshots", "readwrite");
    const req = tx.objectStore("snapshots").add(data);
    req.onsuccess = () => resolve(req.result);
  });
}

async function getLatestSnapshot(monitorId) {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction("snapshots", "readonly");
    const idx = tx.objectStore("snapshots").index("monitorId");
    const req = idx.getAll(monitorId);
    req.onsuccess = () => {
      const list = req.result || [];
      list.sort((a, b) => (b.fetchedAt || 0) - (a.fetchedAt || 0));
      resolve(list[0] || null);
    };
  });
}

async function getSnapshots(monitorId) {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction("snapshots", "readonly");
    const idx = tx.objectStore("snapshots").index("monitorId");
    const req = idx.getAll(monitorId);
    req.onsuccess = () => {
      const list = req.result || [];
      list.sort((a, b) => (b.fetchedAt || 0) - (a.fetchedAt || 0));
      resolve(list);
    };
  });
}

// ---- Changes ----

async function addChange(data) {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction("changes", "readwrite");
    const req = tx.objectStore("changes").add(data);
    req.onsuccess = () => resolve(req.result);
  });
}

async function getChanges(monitorId, limit = 50) {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction("changes", "readonly");
    const idx = tx.objectStore("changes").index("monitorId");
    const req = idx.getAll(monitorId);
    req.onsuccess = () => {
      const list = req.result || [];
      list.sort((a, b) => (b.detectedAt || 0) - (a.detectedAt || 0));
      resolve(list.slice(0, limit));
    };
  });
}

async function getRecentChanges(limit = 20) {
  const db = await openDB();
  // Need to get all changes across all monitors, sorted by time
  return new Promise((resolve) => {
    const tx = db.transaction("changes", "readonly");
    const req = tx.objectStore("changes").getAll();
    req.onsuccess = () => {
      const list = req.result || [];
      list.sort((a, b) => (b.detectedAt || 0) - (a.detectedAt || 0));
      resolve(list.slice(0, limit));
    };
  });
}

async function updateChange(id, updates) {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction("changes", "readwrite");
    const store = tx.objectStore("changes");
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const c = getReq.result;
      if (!c) return resolve(null);
      Object.assign(c, updates);
      store.put(c).onsuccess = () => resolve(c);
    };
  });
}

// ---- Settings ----

async function getSetting(key) {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction("settings", "readonly");
    const req = tx.objectStore("settings").get(key);
    req.onsuccess = () => resolve(req.result?.value ?? null);
  });
}

async function setSetting(key, value) {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction("settings", "readwrite");
    tx.objectStore("settings").put({ key, value });
    tx.oncomplete = resolve;
  });
}

// ---- Stats ----

async function getMonitorCount() {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction("monitors", "readonly");
    const req = tx.objectStore("monitors").count();
    req.onsuccess = () => resolve(req.result);
  });
}
