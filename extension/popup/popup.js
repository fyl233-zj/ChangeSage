// ChangeSage v2 — Popup Script (with activation system)

var PLAN_LIMITS = { free: 3, pro: 50 };
var currentPlan = "free";

// ====== ACTIVATION SYSTEM ======
// Pre-computed activation hashes: SHA256(code + SALT)[:16]
// User enters code → we hash SHA256(code + SALT)[:16] → check against this list
var ACTIVATION_HASHES = [
  "aa31b2803ddf995d",
  "ef27ad3a08428a17",
  "333da4a3b02e888a",
  "baed3f845ec91201",
  "2fd523721c9fb776",
  "c43d3ec0d8eb56fa",
  "51dfd7f19d57d113",
  "f41740bfa77be0d4",
  "c52ea5bbdd64c25c",
  "621a2bf994d95356",
  "c9d3a2ea1d218e3f",
  "75d32cf029ad353e",
  "46acdcb39c413c3b",
  "27655b2d139ad5db",
  "3a2d06edc9342409",
  "507c7e1a3957227e",
  "6d2f1d6c8e97f531",
  "6b40d1a0b880f44d",
  "3cfb2990b7245962",
  "382a7e1c53688791",
];
var ACTIVATION_SALT = "ChangeSage_2026_SECRET_SALT_kX9mP2";

async function getMachineId() {
  // Unique per browser-install-extenion combo
  var parts = [];
  try { parts.push(navigator.hardwareConcurrency || ""); } catch(e) {}
  try { parts.push(navigator.userAgent || ""); } catch(e) {}
  try { parts.push(chrome.runtime.id || ""); } catch(e) {}
  var raw = parts.join("|");

  // Simple hash for machine ID (not SHA256, just a fingerprint)
  var hash = 0;
  for (var i = 0; i < raw.length; i++) {
    var ch = raw.charCodeAt(i);
    hash = ((hash << 5) - hash) + ch;
    hash |= 0;
  }
  return "M" + Math.abs(hash).toString(16).toUpperCase().substring(0, 12);
}

async function computeActivationHash(code) {
  var input = code.toUpperCase().trim() + "|" + ACTIVATION_SALT + "|";
  var encoder = new TextEncoder();
  var data = encoder.encode(input);
  var hashBuffer = await crypto.subtle.digest("SHA-256", data);
  var hashArray = Array.from(new Uint8Array(hashBuffer));
  var hashHex = hashArray.map(function(b) { return b.toString(16).padStart(2,"0"); }).join("");
  return hashHex.substring(0, 16);
}

async function verifyActivation(code) {
  var hash = await computeActivationHash(code);
  return ACTIVATION_HASHES.indexOf(hash) >= 0;
}

async function activatePro(code) {
  var valid = await verifyActivation(code);
  if (!valid) return false;

  await setSetting("plan", "pro");
  await setSetting("activationCode", code.toUpperCase().trim());
  currentPlan = "pro";
  return true;
}

async function checkExistingActivation() {
  var plan = (await getSetting("plan")) || "free";
  if (plan !== "pro") return false;

  var savedCode = await getSetting("activationCode");
  if (savedCode) {
    var stillValid = await verifyActivation(savedCode);
    if (stillValid) {
      currentPlan = "pro";
      return true;
    }
  }
  // Invalid — revert to free
  await setSetting("plan", "free");
  currentPlan = "free";
  return false;
}

// ====== UI Helpers ======

function showFeedback(msg, color, bg) {
  var el = document.getElementById("feedback");
  el.textContent = msg;
  el.style.display = "block";
  el.style.background = bg || color || "#ecfdf5";
  el.style.color = color || "#065f46";
  el.style.border = "2px solid " + (color || "#a7f3d0");
  clearTimeout(el._timer);
  el._timer = setTimeout(function() { el.style.display = "none"; }, 4000);
}

function esc(t) {
  var d = document.createElement("div");
  d.textContent = t || "";
  return d.innerHTML;
}

function formatFreq(sec) {
  if (sec < 3600) return Math.round(sec/60) + " min";
  if (sec < 86400) return Math.round(sec/3600) + " hr";
  return Math.round(sec/86400) + " day";
}

function updatePlanUI() {
  var limit = PLAN_LIMITS[currentPlan] || 3;
  document.getElementById("plan-badge").textContent = currentPlan === "pro" ? "Pro" : "Free";
  document.getElementById("plan-badge").className = currentPlan === "pro" ? "badge pro" : "badge";
  document.getElementById("monitor-limit").textContent = limit;
  document.getElementById("upgrade-banner").style.display = currentPlan === "free" ? "block" : "none";

  var statusEl = document.getElementById("activation-status");
  if (currentPlan === "pro") {
    statusEl.textContent = "Pro activated! 50 monitors, all features.";
    statusEl.style.color = "#059669";
    document.getElementById("activation-input").style.display = "none";
    document.getElementById("btn-activate").style.display = "none";
  } else {
    statusEl.textContent = "Free plan. Enter activation code to unlock Pro.";
    statusEl.style.color = "#6b7280";
  }
}

// ====== Tabs ======

document.getElementById("tab-monitors").onclick = function() {
  document.getElementById("tab-monitors").className = "tab active";
  document.getElementById("tab-changes").className = "tab";
  document.getElementById("panel-monitors").style.display = "block";
  document.getElementById("panel-changes").style.display = "none";
};

document.getElementById("tab-changes").onclick = function() {
  document.getElementById("tab-monitors").className = "tab";
  document.getElementById("tab-changes").className = "tab active";
  document.getElementById("panel-monitors").style.display = "none";
  document.getElementById("panel-changes").style.display = "block";
  loadChanges();
};

// ====== Settings ======

document.getElementById("settings-toggle").onclick = function() {
  var p = document.getElementById("settings-panel");
  var i = document.getElementById("toggle-icon");
  p.style.display = p.style.display === "none" ? "block" : "none";
  i.textContent = p.style.display === "none" ? "+" : "-";
};

document.getElementById("btn-save-key").onclick = async function() {
  var key = document.getElementById("api-key-input").value.trim();
  if (!key) { showFeedback("Enter API key", "#dc2626", "#fef2f2"); return; }
  try {
    await setSetting("apiKey", key);
    document.getElementById("api-key-input").value = "";
    loadApiKey();
    showFeedback("API key saved!", "#059669", "#ecfdf5");
  } catch(e) { showFeedback("Failed: " + e.message, "#dc2626", "#fef2f2"); }
};

document.getElementById("btn-clear-key").onclick = async function() {
  await setSetting("apiKey", "");
  document.getElementById("api-key-input").value = "";
  loadApiKey();
};

async function loadApiKey() {
  var key = await getSetting("apiKey");
  var el = document.getElementById("api-key-status");
  el.textContent = key ? ("Key: " + key.substring(0,8) + "..." + key.slice(-4)) : "No API key set";
}

// ====== Activation ======

document.getElementById("btn-activate").onclick = async function() {
  var code = document.getElementById("activation-input").value.trim();
  if (!code) { showFeedback("Enter activation code", "#dc2626", "#fef2f2"); return; }
  if (code.indexOf("CS-") !== 0) { showFeedback("Invalid code format. Should be CS-XXXX-XXXX-XXXX", "#dc2626", "#fef2f2"); return; }

  var btn = this;
  btn.disabled = true;
  btn.textContent = "Verifying...";

  var success = await activatePro(code);
  if (success) {
    showFeedback("Pro activated! 50 monitors unlocked.", "#059669", "#ecfdf5");
    updatePlanUI();
    document.getElementById("activation-input").value = "";
    loadMonitors();
  } else {
    showFeedback("Invalid or already used activation code.", "#dc2626", "#fef2f2");
  }

  btn.disabled = false;
  btn.textContent = "Activate Pro";
};

// ====== Add Monitor ======

document.getElementById("btn-add").onclick = async function() {
  var btn = this;
  var url = document.getElementById("monitor-url").value.trim();
  var name = document.getElementById("monitor-name").value.trim() || url;
  var freq = parseInt(document.getElementById("monitor-frequency").value);

  if (!url) { showFeedback("Enter a URL first", "#dc2626", "#fef2f2"); return; }

  btn.textContent = "Adding...";
  btn.style.background = "#059669";
  btn.disabled = true;

  try {
    var count = await getMonitorCount();
    var limit = PLAN_LIMITS[currentPlan] || 3;
    if (count >= limit) {
      showFeedback(currentPlan === "free"
        ? "Free limit: " + limit + " monitors. Get Pro for 50!"
        : "Limit: " + limit + " monitors reached", "#dc2626", "#fef2f2");
      resetBtn(btn);
      return;
    }
    await addMonitor({ url: url, name: name, frequency: freq });
    document.getElementById("monitor-url").value = "";
    document.getElementById("monitor-name").value = "";
    await loadMonitors();
    btn.textContent = "Added!";
    showFeedback("Monitor added! Checks every " + formatFreq(freq), "#059669", "#ecfdf5");
    setTimeout(function() { resetBtn(btn); }, 1500);
  } catch(e) {
    showFeedback("Error: " + (e.message || "Failed"), "#dc2626", "#fef2f2");
    resetBtn(btn);
  }
};

// ====== Check Now ======

// ---- Check logic (runs directly in popup) ----

async function checkOneMonitor(m) {
  var page = await fetchPage(m.url, m.selector);
  await addSnapshot({
    monitorId: m.id, html: page.html, text: page.text,
    statusCode: page.statusCode, fetchedAt: page.fetchedAt
  });
  var snaps = await getSnapshots(m.id);
  var prevSnap = snaps.length >= 2 ? snaps[1] : null;
  await updateMonitor(m.id, { lastCheckedAt: page.fetchedAt });

  if (prevSnap && prevSnap.statusCode === 200 && page.statusCode === 200) {
    var result = compareTexts(prevSnap.text || "", page.text || "");
    if (result.hasChanges) {
      var addedStr = result.addedLines.join("\n") || null;
      var removedStr = result.removedLines.join("\n") || null;
      var changedStr = result.changedSections.join("\n") || null;
      await addChange({
        monitorId: m.id, oldSnapshotId: prevSnap.id, newSnapshotId: snaps[0].id,
        addedLines: addedStr, removedLines: removedStr, changedSections: changedStr,
        aiSummary: null, detectedAt: Date.now()
      });
      await updateMonitor(m.id, { lastChangedAt: Date.now() });
      return { changed: true, added: addedStr, removed: removedStr, changed: changedStr };
    }
  }
  return { changed: false };
}

document.getElementById("btn-check-now").onclick = async function() {
  var btn = this;
  var monitors = await getMonitors();
  if (!monitors.length) {
    showFeedback("No monitors to check. Add one first.", "#dc2626", "#fef2f2");
    return;
  }

  btn.textContent = "Checking...";
  btn.disabled = true;
  btn.style.background = "#f59e0b";

  var changedCount = 0;
  for (var i = 0; i < monitors.length; i++) {
    try {
      btn.textContent = "Checking " + (i+1) + "/" + monitors.length + "...";
      var result = await checkOneMonitor(monitors[i]);
      if (result.changed) changedCount++;
    } catch(e) {
      console.error("Check failed:", monitors[i].url, e.message);
    }
  }

  if (changedCount > 0) {
    showFeedback("Done! " + changedCount + " changes detected. See Changes tab.", "#059669", "#ecfdf5");
  } else {
    showFeedback("Checked " + monitors.length + " monitor(s). No changes (first check = baseline).", "#6b7280", "#eff6ff");
  }

  btn.textContent = "Check All Now";
  btn.style.background = "";
  btn.disabled = false;
  await loadMonitors();
  await loadChanges();
};

function resetBtn(btn) {
  btn.textContent = "Add Monitor";
  btn.style.background = "#2563eb";
  btn.disabled = false;
}

// ====== Monitors List ======

async function loadMonitors() {
  try {
    var monitors = await getMonitors();
    document.getElementById("monitor-count").textContent = monitors.length;
    var list = document.getElementById("monitor-list");
    if (!monitors.length) {
      list.innerHTML = '<div class="empty">暂无监控。右键任意网页 → "监控此页面" 即可添加。</div>';
      return;
    }
    var h = "";
    for (var i = 0; i < monitors.length; i++) {
      var m = monitors[i];
      var dotClass = m.lastChangedAt ? "dot changed" : (m.lastCheckedAt ? "dot checked" : "dot");
      h += '<div class="monitor-item">' +
        '<span class="' + dotClass + '"></span>' +
        '<div class="monitor-info">' +
        '<div class="monitor-name">' + esc(m.name) + '</div>' +
        '<div class="monitor-url">' + esc(m.url) + ' - ' + formatFreq(m.frequency) + '</div>' +
        '</div>' +
        '<button class="btn-delete" data-id="' + m.id + '">x</button>' +
        '</div>';
    }
    list.innerHTML = h;
    var dels = list.querySelectorAll(".btn-delete");
    for (var j = 0; j < dels.length; j++) {
      dels[j].onclick = async function() {
        var id = parseInt(this.getAttribute("data-id"));
        if (confirm("Delete this monitor?")) {
          await deleteMonitor(id);
          await loadMonitors();
          showFeedback("Monitor deleted", "#6b7280", "#eff6ff");
        }
      };
    }
  } catch(e) { console.error("loadMonitors:", e); }
}

// ====== Changes Tab ======

async function loadChanges() {
  try {
    var changes = await getRecentChanges(50);
    var monitors = await getMonitors();
    var monMap = {};
    for (var i = 0; i < monitors.length; i++) { monMap[monitors[i].id] = monitors[i]; }

    var badge = document.getElementById("changes-badge");
    var newCount = changes.filter(function(c) { return !c.notifiedAt; }).length;
    badge.style.display = newCount > 0 ? "inline" : "none";
    badge.textContent = newCount;

    var list = document.getElementById("changes-list");
    if (!changes.length) {
      list.innerHTML = '<div class="empty">暂无变更。添加监控后等待自动检查。</div>';
      return;
    }

    var h = "";
    for (var i = 0; i < changes.length; i++) {
      var c = changes[i];
      var mon = monMap[c.monitorId];
      var monName = mon ? mon.name : "Unknown";
      var time = c.detectedAt ? new Date(c.detectedAt).toLocaleString() : "";
      var summary = c.aiSummary || "Page changed. No AI summary.";
      var isNew = !c.notifiedAt;

      h += '<div class="change-item' + (isNew ? ' change-new' : '') + '">' +
        '<div class="change-header">' +
        '<span class="change-monitor">' + esc(monName) + '</span>' +
        (isNew ? '<span class="change-new-badge">NEW</span>' : '') +
        '<span class="change-time">' + time + '</span>' +
        '</div>' +
        '<div class="change-summary">' + esc(summary) + '</div>';

      if (c.addedLines || c.removedLines) {
        h += '<div class="change-detail">';
        if (c.addedLines) h += '<div class="change-added">+ ' + esc(c.addedLines.substring(0, 200)) + '</div>';
        if (c.removedLines) h += '<div class="change-removed">- ' + esc(c.removedLines.substring(0, 200)) + '</div>';
        h += '</div>';
      }
      h += '</div>';
    }
    list.innerHTML = h;
  } catch(e) { console.error("loadChanges:", e); }
}

// ====== Context menu prefill ======

async function checkPendingUrl() {
  chrome.storage.local.get(["pendingUrl", "pendingTitle"], async function(d) {
    if (d.pendingUrl) {
      document.getElementById("monitor-url").value = d.pendingUrl;
      document.getElementById("monitor-name").value = d.pendingTitle || d.pendingUrl;
      chrome.storage.local.remove(["pendingUrl", "pendingTitle"]);
      showFeedback("URL pre-filled. Set frequency and click Add.", "#6b7280", "#eff6ff");
    }
  });
}

// ====== Init ======

async function init() {
  await checkExistingActivation();
  updatePlanUI();
  await loadApiKey();
  await loadMonitors();
  await checkPendingUrl();
}

init();
