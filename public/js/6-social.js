// ============================================================================
// PRIORITY 6: SOCIAL MEDIA HUB, WHATSAPP QUEUE CRM & STOREFRONT BANNERS
// ============================================================================

// ================= 1. WHATSAPP SEQUENTIAL QUEUE & CRM BROADCAST =================
function openCrmBroadcastModal(mode, targetId = null) {
  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText =
      `💬 Direct WhatsApp Push Queue (Sender: +91 ${SUPER_ADMIN_PHONE})`;
  }

  const activeTplList =
    Array.isArray(whatsAppTemplates) && whatsAppTemplates.length > 0
      ? whatsAppTemplates
      : DEFAULT_CRM_WA_TEMPLATES;
  whatsAppTemplates = activeTplList;

  let templateOpts = `<option value="">-- Select a Saved Template --</option>`;
  activeTplList.forEach((t, i) => {
    templateOpts += `<option value="${i}">${t.title || "Template #" + (i + 1)}</option>`;
  });

  const targetCust =
    mode !== "all" ? cachedCustomers.find((c) => c.id === targetId) : null;
  const hasDueContext =
    (targetCust && Number(targetCust.outstanding || 0) > 0) ||
    (mode === "all" && window.activeCrmFilterMode === "pending_due");

  let selectedIdx = activeTplList.length > 0 ? 0 : -1;
  if (activeTplList.length > 0) {
    if (hasDueContext) {
      const dueIdx = activeTplList.findIndex((t) =>
        /due|payment|balance|நிலுவை/i.test(
          String(t.title || "") + " " + String(t.text || ""),
        ),
      );
      if (dueIdx !== -1) selectedIdx = dueIdx;
    } else {
      const specialIdx = activeTplList.findIndex((t) =>
        /special|menu|batch|சிறப்பு/i.test(String(t.title || "")),
      );
      if (specialIdx !== -1) selectedIdx = specialIdx;
    }
  }

  const initialText =
    selectedIdx !== -1 ? activeTplList[selectedIdx]?.text || "" : "";

  let targetOptionsHtml = `<div style="margin-bottom:10px;"><label style="font-size:11px; color:var(--text-muted); display:block; margin-bottom:4px;">Select Target Recipients:</label>`;
  if (mode === "all") {
    const dueUsersCount = cachedCustomers.filter(
      (c) => Number(c.outstanding || 0) > 0,
    ).length;
    targetOptionsHtml += `<select id="broadcast-target" style="padding:9px;">
      <option value="all" ${window.activeCrmFilterMode !== "pending_due" ? "selected" : ""}>🌐 All Customers (${cachedCustomers.length} Users)</option>
      <option value="pending_only" ${window.activeCrmFilterMode === "pending_due" ? "selected" : ""}>⏳ Pending Due Customers Only (${dueUsersCount} Users)</option>`;
    const buildings = [
      ...new Set(cachedCustomers.map((c) => c.building_name).filter(Boolean)),
    ];
    buildings.forEach((b) => {
      targetOptionsHtml += `<option value="bldg_${b}">🏢 Building: ${b}</option>`;
    });
    targetOptionsHtml += `</select>`;
  } else {
    targetOptionsHtml += `<input type="text" value="👤 Individual: ${targetCust ? targetCust.customer_name + " (" + targetCust.phone + ")" : "Customer"}" disabled /><input type="hidden" id="broadcast-target" value="ind_${targetId}" />`;
  }
  targetOptionsHtml += `</div>`;

  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="background:rgba(16,185,129,0.12); border:1px solid #10b981; padding:10px 12px; border-radius:10px; margin-bottom:12px; font-size:11.5px; color:#34d399;">
        📱 <strong>Direct WhatsApp Mode Active:</strong> Messages are pushed directly from your WhatsApp Business number <strong>+91 ${SUPER_ADMIN_PHONE}</strong> one-by-one.
      </div>
      ${targetOptionsHtml}

      <div style="margin-bottom:10px; background:var(--surface-hover); padding:8px 10px; border-radius:8px; border:1px dashed var(--accent);">
        <label style="font-size:10.5px; color:var(--accent); font-weight:bold; display:block; margin-bottom:4px;">📋 Load from Saved WhatsApp Templates:</label>
        <select id="broadcast-template-selector" onchange="applySelectedWhatsAppTemplate(this.value)" style="padding:8px;">
          ${templateOpts}
        </select>
      </div>

      <div style="margin-bottom:12px;">
        <label style="font-size:11px; color:var(--accent); font-weight:bold; display:block; margin-bottom:4px;">
          Message Template (Tags: {customerName}, {buildingName}, {dueAmount}):
        </label>
        <textarea id="broadcast-msg-text" rows="5">${initialText}</textarea>
      </div>
      <button type="button" class="btn" style="width:100%; padding:12px; background:#10b981; color:#060913; font-weight:900;" onclick="prepareWhatsAppPushQueue()">
        🚀 Build Queue & Start Sending
      </button>
      <div id="wa-queue-runner-box" style="margin-top:14px;"></div>
    `;
    const selEl = document.getElementById("broadcast-template-selector");
    if (selEl && selectedIdx !== -1 && activeTplList[selectedIdx]) {
      selEl.value = String(selectedIdx);
    }
  }
  document.getElementById("detail-modal").style.display = "flex";
}
window.openCrmBroadcastModal = openCrmBroadcastModal;

window.applySelectedWhatsAppTemplate = function (indexVal) {
  if (indexVal === "" || isNaN(indexVal)) return;
  const tpl = whatsAppTemplates[Number(indexVal)];
  if (!tpl) return;
  const txtArea = document.getElementById("broadcast-msg-text");
  if (txtArea) {
    txtArea.value = tpl.text || "";
    showToast(`Loaded template: "${tpl.title}"`);
  }
};

function prepareWhatsAppPushQueue() {
  const targetVal = document.getElementById("broadcast-target")?.value || "all";
  const rawTemplate = document
    .getElementById("broadcast-msg-text")
    ?.value.trim();
  if (!rawTemplate) {
    return showToast("Please enter a WhatsApp message template!", "danger");
  }

  let targetList = [];
  if (targetVal === "all") {
    targetList = [...cachedCustomers];
  } else if (targetVal === "pending_only") {
    targetList = cachedCustomers.filter((c) => Number(c.outstanding || 0) > 0);
  } else if (targetVal.startsWith("bldg_")) {
    const bName = targetVal.replace("bldg_", "");
    targetList = cachedCustomers.filter((c) => c.building_name === bName);
  } else if (targetVal.startsWith("ind_")) {
    const cId = targetVal.replace("ind_", "");
    const found = cachedCustomers.find((c) => c.id === cId);
    if (found) targetList = [found];
  }

  waBroadcastQueue = targetList
    .filter((c) => {
      const digits = String(c.phone || "").replace(/\D/g, "");
      return digits.length >= 10;
    })
    .map((c) => {
      const ph10 = String(c.phone || "")
        .replace(/\D/g, "")
        .slice(-10);
      const personalized = rawTemplate
        .replace(/\{customerName\}/g, c.customer_name || "Customer")
        .replace(/\{buildingName\}/g, c.building_name || "Office")
        .replace(/\{dueAmount\}/g, String(c.outstanding || 0));
      return {
        id: c.id,
        name: c.customer_name || "Customer",
        building: c.building_name || "Office",
        phone: "91" + ph10,
        displayPhone: ph10,
        due: Number(c.outstanding || 0),
        message: personalized,
        sent: false,
      };
    });

  waQueueCurrentIndex = 0;

  if (waBroadcastQueue.length === 0) {
    return showToast(
      "No customers with valid 10-digit WhatsApp numbers found!",
      "danger",
    );
  }

  if (waBroadcastQueue.length === 1) {
    triggerQueueItemWhatsApp(0);
    return;
  }

  renderWhatsAppQueueRunnerUI();
}
window.prepareWhatsAppPushQueue = prepareWhatsAppPushQueue;

function renderWhatsAppQueueRunnerUI() {
  const box = document.getElementById("wa-queue-runner-box");
  if (!box) return;

  const sentCount = waBroadcastQueue.filter((q) => q.sent).length;
  const totalCount = waBroadcastQueue.length;
  const nextItem = waBroadcastQueue[waQueueCurrentIndex];

  let nextBtnHtml = "";
  if (nextItem) {
    nextBtnHtml = `
      <div style="background:var(--bg-main); padding:12px; border-radius:10px; border:2px solid #10b981; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <div>
          <span style="font-size:10px; color:#34d399; font-weight:bold; display:block;">NEXT IN QUEUE (${waQueueCurrentIndex + 1} of ${totalCount}):</span>
          <strong style="font-size:13.5px; color:var(--text-main);">👤 ${nextItem.name} (${nextItem.displayPhone})</strong>
          <div style="font-size:11px; color:var(--text-muted);">🏢 ${nextItem.building} | Due: ₹${nextItem.due}</div>
        </div>
        <button type="button" class="btn" style="background:#10b981; color:#060913; padding:10px 16px; font-size:12.5px; font-weight:900;" onclick="triggerQueueItemWhatsApp(${waQueueCurrentIndex})">
          📲 Push Message ${waQueueCurrentIndex + 1}/${totalCount} ➔
        </button>
      </div>`;
  } else {
    nextBtnHtml = `
      <div style="background:rgba(52,211,153,0.2); padding:12px; border-radius:10px; border:1px solid #34d399; text-align:center; color:#34d399; font-weight:bold; margin-bottom:10px;">
        🎉 All ${totalCount} WhatsApp messages in the queue have been pushed!
      </div>`;
  }

  const rowsHtml = waBroadcastQueue
    .map(
      (q, idx) => `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:7px 10px; background:${q.sent ? "rgba(52,211,153,0.1)" : "var(--surface-hover)"}; border-radius:8px; margin-bottom:4px; border:1px solid ${idx === waQueueCurrentIndex ? "#f59e0b" : "var(--border)"}; font-size:11.5px;">
          <div>
            <strong>#${idx + 1} ${q.name}</strong> (${q.displayPhone}) — <span style="color:var(--accent);">${q.building}</span>
          </div>
          <div style="display:flex; gap:6px; align-items:center;">
            <span class="pill ${q.sent ? "active" : ""}">${q.sent ? "SENT ✓" : "QUEUED"}</span>
            <button type="button" class="btn" style="padding:3px 8px; font-size:10px; background:#38bdf8; color:#060913;" onclick="triggerQueueItemWhatsApp(${idx})">
              ${q.sent ? "↻ Resend" : "💬 Send"}
            </button>
          </div>
        </div>`,
    )
    .join("");

  box.innerHTML = `
    <div style="border-top:1px solid var(--border); padding-top:12px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <strong style="color:var(--accent); font-size:12px;">📋 Sequential Queue Progress: ${sentCount} / ${totalCount} Sent</strong>
      </div>
      ${nextBtnHtml}
      <div style="max-height:200px; overflow-y:auto;">${rowsHtml}</div>
    </div>
  `;
}

function triggerQueueItemWhatsApp(idx) {
  const item = waBroadcastQueue[idx];
  if (!item) return;

  window.sendWhatsAppTextOnly(item.displayPhone, item.message);

  item.sent = true;
  if (idx === waQueueCurrentIndex) {
    const nextUnsent = waBroadcastQueue.findIndex((q, i) => i > idx && !q.sent);
    waQueueCurrentIndex =
      nextUnsent !== -1 ? nextUnsent : waBroadcastQueue.length;
  }
  showToast(
    `📲 WhatsApp opened for ${item.name} (${idx + 1}/${waBroadcastQueue.length})`,
  );
  renderWhatsAppQueueRunnerUI();
}
window.triggerQueueItemWhatsApp = triggerQueueItemWhatsApp;
// ================= 2. WHATSAPP TEMPLATES MANAGER (TAMIL DEFAULTS + AUTO SYNC) =================
const DEFAULT_CRM_WA_TEMPLATES = [
  {
    id: "tpl_pay_reminder",
    title: "💳 1. ஊழியர் நிலுவை நினைவூட்டல் (Employee Due)",
    text:
      `*TASTEA F&B — நிலுவை நினைவூட்டல்* ☕\n` +
      `────────────────────\n` +
      `வணக்கம் *{customerName}*,\n` +
      `உங்கள் கணக்கின் இனிமையான நினைவூட்டல்:\n\n` +
      `- அலுவலகம் : {buildingName}\n` +
      `- நிலுவைத் தொகை : *₹{dueAmount}*\n` +
      `────────────────────\n` +
      `வசதியான நேரத்தில் UPI மூலம் செலுத்தி உதவ வேண்டுகிறோம்.\n` +
      `மிக்க நன்றி! 🙏`,
  },
  {
    id: "tpl_sub_due_reminder",
    title: "☕ 2. சப்ஸ்கிரிப்ஷன் நிலுவை (Subscription Due)",
    text:
      `*TASTEA F&B — சப்ஸ்கிரிப்ஷன் நிலுவை* ☕\n` +
      `────────────────────\n` +
      `வணக்கம் *{customerName}*,\n` +
      `*{buildingName}* அலுவலக சப்ஸ்கிரிப்ஷனின் நிலுவை விவரம்:\n\n` +
      `- சப்ஸ்கிரிப்ஷன் நிலுவை : *₹{dueAmount}*\n` +
      `────────────────────\n` +
      `வசதியான நேரத்தில் UPI மூலம் செலுத்தி உதவ வேண்டுகிறோம்.\n` +
      `மிக்க நன்றி! 🙏`,
  },
  {
    id: "tpl_pay_received",
    title: "✅ 3. பணம் பெறப்பட்டது (Payment Received)",
    text:
      `வணக்கம் {customerName},\n` +
      `Tastea - {buildingName}\n` +
      `உங்கள் பணம் பெறப்பட்டது. நன்றி!\n` +
      `www.tasteasnacks.in`,
  },
  {
    id: "tpl_todays_special",
    title: "🍲 4. இன்றைய சிறப்பு மெனு (Today's Special)",
    text:
      `வணக்கம் {customerName},\n` +
      `Tastea - {buildingName}\n\n` +
      `இன்றைய சூடான டீ மற்றும் சிற்றுண்டி வகைகள் இப்போ கிடைக்குது.\n\n` +
      `இங்கே ஆர்டர் செய்யுங்க:\n` +
      `www.tasteasnacks.in`,
  },
  {
    id: "tpl_place_order",
    title: "⏰ 5. புதிய பேட்ச் திறப்பு (Batch Open)",
    text:
      `வணக்கம் {customerName},\n` +
      `Tastea - {buildingName}\n\n` +
      `புதிய பேட்ச் இப்போ திறந்திருக்கு.\n` +
      `அடுத்த 15 நிமிடத்துக்குள்ள ஆர்டர் செய்யலாம்.\n\n` +
      `இங்கே ஆர்டர் செய்யுங்க:\n` +
      `www.tasteasnacks.in`,
  },
  {
    id: "tpl_cutoff_closing",
    title: "🚨 6. ஆர்டர் முடியும் நேரம் (Cutoff Reminder)",
    text:
      `வணக்கம் {customerName},\n` +
      `Tastea - {buildingName}\n\n` +
      `இந்த நேரத்துக்கான ஆர்டர் முடிய இன்னும் 10 நிமிடமே இருக்கு.\n` +
      `சீக்கிரமா ஆர்டர் பண்ணிக்கோங்க.\n\n` +
      `இங்கே ஆர்டர் செய்யுங்க:\n` +
      `www.tasteasnacks.in`,
  },
];

function applyTamilTemplatesToStateAndDb() {
  whatsAppTemplates = DEFAULT_CRM_WA_TEMPLATES.map((t) => ({ ...t }));
  if (typeof renderWhatsAppTemplatesUI === "function") {
    renderWhatsAppTemplatesUI();
  }
  if (typeof db !== "undefined" && db) {
    db.collection("settings_rows")
      .doc("whatsapp_templates_v2")
      .set({
        templates: whatsAppTemplates,
        updated_at: new Date().toISOString(),
      })
      .catch(() => {});
  }
}

function enforceTamilDefaultWaTemplates() {
  const englishMarkers = [
    "payment due reminder",
    "today's special menu",
    "friendly reminder for your office ledger",
    "kindly settle via upi",
  ];

  const hasOldEnglish =
    Array.isArray(whatsAppTemplates) &&
    whatsAppTemplates.some((t) => {
      const blob = `${t.title || ""} ${t.text || ""}`.toLowerCase();
      return englishMarkers.some((m) => blob.includes(m));
    });

  if (
    !Array.isArray(whatsAppTemplates) ||
    whatsAppTemplates.length === 0 ||
    hasOldEnglish
  ) {
    applyTamilTemplatesToStateAndDb();
  }
}

function renderWhatsAppTemplatesUI() {
  const container = document.getElementById("whatsapp-templates-container");
  if (!container) return;

  if (!Array.isArray(whatsAppTemplates) || whatsAppTemplates.length === 0) {
    whatsAppTemplates = DEFAULT_CRM_WA_TEMPLATES.map((t) => ({ ...t }));
  }

  const topBtnWrap = container.previousElementSibling;
  if (topBtnWrap && !document.getElementById("restore-default-wa-tpl-btn")) {
    const restoreBtn = document.createElement("button");
    restoreBtn.type = "button";
    restoreBtn.id = "restore-default-wa-tpl-btn";
    restoreBtn.className = "btn";
    restoreBtn.style.cssText =
      "background:#38bdf8; color:#060913; font-size:11px; font-weight:900; padding:7px 12px; margin-right:6px;";
    restoreBtn.innerHTML = "🔄 Load Default Tamil Templates";
    restoreBtn.onclick = () => restoreDefaultWhatsAppTemplates();
    const createBtn = topBtnWrap.querySelector("button");
    if (createBtn) {
      topBtnWrap.insertBefore(restoreBtn, createBtn);
    }
  }

  let html = "";
  whatsAppTemplates.forEach((t, index) => {
    html += `
      <div style="background:var(--bg-main); padding:14px; border-radius:12px; border:1.5px solid var(--border); margin-bottom:12px;">
        <div style="display:flex; justify-content:space-between; align-items:flex-end; gap:10px; margin-bottom:10px; flex-wrap:wrap;">
          <div style="flex:1; min-width:220px;">
            <label style="font-size:10.5px; color:var(--accent); font-weight:900; display:block; margin-bottom:4px; text-transform:uppercase;">
              🏷️ Template Heading (Shown in CRM Dropdown — For Admin Only):
            </label>
            <input
              type="text"
              id="tpl-title-${index}"
              value="${t.title || ""}"
              placeholder="e.g. 💳 ஊழியர் நிலுவை நினைவூட்டல்"
              style="font-weight:900; color:var(--accent); background:var(--surface); border:1.5px solid var(--accent);"
            />
          </div>
          <div style="display:flex; gap:6px;">
            <button type="button" class="btn" style="padding:8px 12px; font-size:11px; background:#10b981; color:#060913; font-weight:900;" onclick="quickSendTemplateToBroadcast(${index})">
              🚀 Test / Send in CRM
            </button>
            <button type="button" class="btn btn-danger" style="padding:8px 12px; font-size:11px;" onclick="deleteWhatsAppTemplate(${index})">
              🗑️ Delete
            </button>
          </div>
        </div>

        <div>
          <label style="font-size:10.5px; color:var(--text-muted); font-weight:800; display:block; margin-bottom:4px;">
            💬 WhatsApp Message Sent to Customer (Auto-tags: <span style="color:#38bdf8;">{customerName}</span>, <span style="color:#38bdf8;">{buildingName}</span>, <span style="color:#38bdf8;">{dueAmount}</span>):
          </label>
          <textarea
            id="tpl-text-${index}"
            rows="4"
            placeholder="Type the WhatsApp message that goes to the customer..."
          >${t.text || ""}</textarea>
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
}
window.renderWhatsAppTemplatesUI = renderWhatsAppTemplatesUI;

window.restoreDefaultWhatsAppTemplates = async function () {
  applyTamilTemplatesToStateAndDb();
  showToast("✅ Default Tamil CRM Templates loaded & saved!");
};

window.quickSendTemplateToBroadcast = function (index) {
  window.saveWhatsAppTemplates();
  openCrmBroadcastModal("all");
  setTimeout(() => {
    const sel = document.getElementById("broadcast-template-selector");
    if (sel) sel.value = String(index);
    window.applySelectedWhatsAppTemplate(String(index));
  }, 150);
};

window.openNewTemplateModal = function () {
  whatsAppTemplates.forEach((t, index) => {
    const titleEl = document.getElementById(`tpl-title-${index}`);
    const textEl = document.getElementById(`tpl-text-${index}`);
    if (titleEl) t.title = titleEl.value.trim();
    if (textEl) t.text = textEl.value.trim();
  });

  const nextNum = whatsAppTemplates.length + 1;
  whatsAppTemplates.push({
    id: "custom-" + Date.now(),
    title: `✨ ${nextNum}. புதிய நினைவூட்டல்`,
    text: "வணக்கம் {customerName}, {buildingName} அலுவலகத்திற்கான Tastea தகவல்.",
  });
  renderWhatsAppTemplatesUI();
  showToast("New template added below! Edit and tap Save.");
};

window.deleteWhatsAppTemplate = function (index) {
  if (!confirm("Delete this WhatsApp template?")) return;
  whatsAppTemplates.splice(index, 1);
  renderWhatsAppTemplatesUI();
  window.saveWhatsAppTemplates();
};

window.saveWhatsAppTemplates = async function () {
  whatsAppTemplates.forEach((t, index) => {
    const titleEl = document.getElementById(`tpl-title-${index}`);
    const textEl = document.getElementById(`tpl-text-${index}`);
    if (titleEl) {
      t.title = titleEl.value.trim() || `Template #${index + 1}`;
    }
    if (textEl) {
      t.text = textEl.value.trim();
    }
  });
  try {
    await db.collection("settings_rows").doc("whatsapp_templates_v2").set({
      templates: whatsAppTemplates,
      updated_at: new Date().toISOString(),
    });
    showToast("WhatsApp templates saved! Ready to use in CRM 💬 WA.");
  } catch (e) {
    showToast("Failed to save templates.", "danger");
  }
};

// ================= 3. STOREFRONT BANNERS & DYNAMIC GRIDS MANAGER =================
function normalizeBannerType(rawType) {
  const t = String(rawType || "carousel")
    .toLowerCase()
    .trim();
  if (t === "grid") return "grid_top";
  return t;
}

window.setBannerFilter = function (filterType, btn) {
  currentBannerFilter = filterType;
  if (btn && btn.parentElement) {
    btn.parentElement
      .querySelectorAll(".filter-btn")
      .forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
  }
  renderBannersAdminUI();
};

function renderBannersAdminUI() {
  const container = document.getElementById("admin-banners-list-container");
  if (!container) return;

  const parentCard = container.parentElement;
  if (parentCard) {
    const oldHeaderBox = parentCard.querySelector("h4");
    if (
      oldHeaderBox &&
      oldHeaderBox.innerText.includes("Storefront Banners Manager")
    ) {
      oldHeaderBox.parentElement.style.display = "none";
    }
    const legacyTabs = parentCard.querySelector(":scope > .filter-tabs");
    if (legacyTabs) legacyTabs.style.display = "none";
    const legacySaveBtn = parentCard.querySelector(
      'button[onclick*="saveAllBannersConfig"]',
    );
    if (legacySaveBtn) legacySaveBtn.style.display = "none";
  }

  const normalizedList = (storefrontBanners || []).map((b) => ({
    ...b,
    type: normalizeBannerType(b.type),
  }));
  storefrontBanners = normalizedList;

  const countTotal = storefrontBanners.length;
  const countHeader = storefrontBanners.filter(
    (b) => b.type === "carousel",
  ).length;
  const countTopGrid = storefrontBanners.filter(
    (b) => b.type === "grid_top",
  ).length;
  const countMidGrid = storefrontBanners.filter(
    (b) => b.type === "grid_mid",
  ).length;
  const countBotGrid = storefrontBanners.filter(
    (b) => b.type === "grid_bottom",
  ).length;

  const activeFilter =
    currentBannerFilter === "grid" ? "grid_top" : currentBannerFilter || "all";

  const filteredBanners = storefrontBanners.filter((b) => {
    if (activeFilter === "all") return true;
    return b.type === activeFilter;
  });

  const typeLabelMap = {
    carousel: "🖼️ HEADER BANNER",
    grid_top: "1️⃣ TOP GRID (Poster)",
    grid_mid: "2️⃣ MID GRID (Circle)",
    grid_bottom: "3️⃣ BOTTOM GRID (Card)",
  };

  const actionLabelMap = {
    product: "🎯 Direct Product",
    category: "📂 Category",
    explore: "🔍 Explore Menu",
    whatsapp: "💬 WhatsApp Direct",
    enquiry: "💬 WhatsApp Direct",
    external: "🎮 External / Game URL",
  };

  let tableRowsHtml = "";
  filteredBanners.forEach((b) => {
    const absoluteIndex = storefrontBanners.indexOf(b);
    const isAct = b.active !== false;
    const actText =
      actionLabelMap[b.action || "explore"] || b.action || "explore";
    const imgPreview = b.image
      ? `<div style="display:flex; align-items:center; gap:8px;">
           <img src="${b.image}" style="width:48px; height:34px; object-fit:cover; border-radius:6px; border:1px solid var(--border);" onerror="this.style.display='none'" />
           <a href="${b.image}" target="_blank" style="color:#38bdf8; font-size:11px; text-decoration:underline;">View</a>
         </div>`
      : `<span style="color:var(--text-muted); font-size:11px;">No Image</span>`;

    tableRowsHtml += `
      <tr style="${isAct ? "" : "opacity:0.55;"}">
        <td>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
            <strong>#${absoluteIndex + 1} • ${b.title || "Untitled Card"}</strong>
            <div style="display:flex; gap:4px; align-items:center;">
              <span class="pill ${isAct ? "active" : "cancelled"}">${isAct ? "ON" : "OFF"}</span>
              <span class="pill active">${typeLabelMap[b.type] || b.type}</span>
            </div>
          </div>
          <small style="color:var(--text-muted); display:block; margin-top:4px;">
            Tag: <strong>${b.sub || "-"}</strong> • Action: <strong style="color:var(--accent);">${actText}</strong>
            ${b.buttonText ? ` • Btn: <strong style="color:#34d399;">${b.buttonText}</strong>` : ""}
          </small>
        </td>
        <td>${imgPreview}</td>
        <td>
          <div style="display:flex; gap:5px; flex-wrap:wrap;">
            <button type="button" class="btn" style="padding:6px 10px; font-size:10.5px; background:${isAct ? "rgba(248,113,113,0.18)" : "#10b981"}; color:${isAct ? "#f87171" : "#060913"}; font-weight:900;" onclick="toggleStorefrontBannerActive(${absoluteIndex})">
              ${isAct ? "⏸️ Off" : "▶️ On"}
            </button>
            <button type="button" class="btn" style="padding:6px 10px; font-size:10.5px; background:#f59e0b; color:#060913; font-weight:900;" onclick="openBannerEditModal(${absoluteIndex})">⚙️ Edit</button>
            <button type="button" class="btn btn-danger" style="padding:6px 10px; font-size:10.5px;" onclick="deleteStorefrontBanner(${absoluteIndex})">🗑️</button>
          </div>
        </td>
      </tr>
    `;
  });

  const isGridTab = ["grid_top", "grid_mid", "grid_bottom"].includes(
    activeFilter,
  );
  const swipeHintHtml = isGridTab
    ? `<div style="background:rgba(56,189,248,0.1); border:1px solid rgba(56,189,248,0.35); border-radius:10px; padding:8px 12px; font-size:11px; color:#7dd3fc; margin-bottom:10px;">
         ℹ️ <strong>Auto-Swipe Rule:</strong> Add up to <strong>3 cards</strong> for a fixed grid. Add <strong>4+ cards</strong> and the Home Page automatically switches to smooth <strong>Left ↔ Right Swipe</strong>!
       </div>`
    : "";

  container.innerHTML = `
    <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(92px, 1fr)); gap:6px; margin-bottom:12px; width:100%;">
      <button type="button" class="filter-btn ${activeFilter === "all" ? "active" : ""}" onclick="setBannerFilter('all', this)" style="padding:7px 5px; font-size:10.5px; text-align:center;">🌐 All (${countTotal})</button>
      <button type="button" class="filter-btn ${activeFilter === "carousel" ? "active" : ""}" onclick="setBannerFilter('carousel', this)" style="padding:7px 5px; font-size:10.5px; text-align:center;">🖼️ Header (${countHeader})</button>
      <button type="button" class="filter-btn ${activeFilter === "grid_top" ? "active" : ""}" onclick="setBannerFilter('grid_top', this)" style="padding:7px 5px; font-size:10.5px; text-align:center;">1️⃣ Top Grid (${countTopGrid})</button>
      <button type="button" class="filter-btn ${activeFilter === "grid_mid" ? "active" : ""}" onclick="setBannerFilter('grid_mid', this)" style="padding:7px 5px; font-size:10.5px; text-align:center;">2️⃣ Mid Grid (${countMidGrid})</button>
      <button type="button" class="filter-btn ${activeFilter === "grid_bottom" ? "active" : ""}" onclick="setBannerFilter('grid_bottom', this)" style="padding:7px 5px; font-size:10.5px; text-align:center;">3️⃣ Bottom (${countBotGrid})</button>
    </div>

    ${swipeHintHtml}

    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
      <h4 style="margin:0; color:var(--accent); font-size:13.5px;">📋 Active Banners & Grids (${filteredBanners.length} shown)</h4>
      <button type="button" class="btn" style="background:#34d399; color:#060913; padding:8px 14px; font-size:11.5px; font-weight:900;" onclick="openBannerEditModal(-1)">
        ➕ Add New Card / Banner
      </button>
    </div>

    <div class="table-box">
      <table>
        <thead>
          <tr>
            <th>Card Title, Grid Slot & Action</th>
            <th>Image</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${tableRowsHtml || `<tr><td colspan="3" style="text-align:center; color:var(--text-muted); padding:20px;">No cards in this section yet. Tap "➕ Add New Card / Banner" above.</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}
window.renderBannersAdminUI = renderBannersAdminUI;
window.openNewBannerModal = function () {
  openBannerEditModal(-1);
};
window.saveAllBannersConfig = async function () {
  try {
    await db.collection("settings").doc("storefront_banners_v2").set({
      banners: storefrontBanners,
      updated_at: new Date().toISOString(),
    });
    showToast("All banners & grids published! 🚀");
  } catch (e) {
    showToast("Failed to save banners.", "danger");
  }
};

function openBannerEditModal(index) {
  const isEditing = index >= 0;
  const defaultType =
    currentBannerFilter && currentBannerFilter !== "all"
      ? normalizeBannerType(currentBannerFilter)
      : "grid_top";

  const b = isEditing
    ? {
        ...storefrontBanners[index],
        type: normalizeBannerType(storefrontBanners[index].type),
      }
    : {
        id: "b-" + Date.now(),
        type: defaultType,
        title: "",
        sub: "",
        image: "",
        action: "product",
        buttonText: "",
        productId: "",
        category: "snacks",
        url: "",
        whatsappMsg: "",
        active: true,
      };

  const normalizedAct =
    b.action === "enquiry"
      ? "whatsapp"
      : b.action === "explore"
        ? "category"
        : b.action || "product";

  const prodOptions =
    `<option value="">-- Select a Product (Auto-Fills Title, Price & Image) --</option>` +
    (masterCatalog || [])
      .map(
        (p) =>
          `<option value="${p.id}" ${String(b.productId || b.target) === String(p.id) ? "selected" : ""}>🍲 ${p.name} (₹${p.offerPrice || p.price})</option>`,
      )
      .join("");

  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText = isEditing
      ? `⚙️ Edit Card / Banner #${index + 1}`
      : `➕ Add New Banner / Grid Card`;
  }

  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="display:flex; flex-direction:column; gap:10px;" id="banner-modal-form-root" data-edit-idx="${index}">
        <div>
          <label style="font-size:11px; color:var(--accent); font-weight:800; display:block; margin-bottom:4px;">1. Placement Slot *</label>
          <select id="unique-banner-type-input" style="padding:9px; font-weight:700;">
            <option value="carousel" ${b.type === "carousel" ? "selected" : ""}>🖼️ Header Carousel Banner (Home Top)</option>
            <option value="grid_top" ${b.type === "grid_top" ? "selected" : ""}>1️⃣ Top Grid — Poster Style (Home Section 1)</option>
            <option value="grid_mid" ${b.type === "grid_mid" ? "selected" : ""}>2️⃣ Middle Grid — Circle Studio Style (Home Section 2)</option>
            <option value="grid_bottom" ${b.type === "grid_bottom" ? "selected" : ""}>3️⃣ Bottom Grid — Quick-Pick Card (Home Section 3)</option>
          </select>
        </div>

        <div class="form-grid-2">
          <div>
            <label style="font-size:11px; color:var(--accent); font-weight:800;">2. Tap Action (Where User Goes) *</label>
            <select id="unique-banner-action-input" onchange="updateBannerActionFieldHints()" style="padding:9px; font-weight:700;">
              <option value="product" ${normalizedAct === "product" ? "selected" : ""}>🎯 Direct Product (Jump to Item)</option>
              <option value="category" ${normalizedAct === "category" ? "selected" : ""}>📂 Open Menu Category</option>
              <option value="whatsapp" ${normalizedAct === "whatsapp" ? "selected" : ""}>💬 WhatsApp Direct Chat</option>
              <option value="external" ${normalizedAct === "external" ? "selected" : ""}>🎮 External URL / Future Game</option>
            </select>
          </div>
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Action Button Label (Short)</label>
            <input type="text" id="unique-banner-btntext-input" value="${b.buttonText || ""}" placeholder="e.g. Order, Chat, Play, View" />
          </div>
        </div>

        <div id="banner-action-product-box" style="background:var(--surface-hover); padding:9px 10px; border-radius:10px; border:1px dashed var(--accent);">
          <label style="font-size:10.5px; color:var(--accent); font-weight:bold; display:block; margin-bottom:4px;">🎯 Pick Catalog Product (Auto-fills Image, Title & Price):</label>
          <select id="unique-banner-prod-input" onchange="autoFillModalBanner(this.value)" style="padding:8px;">${prodOptions}</select>
        </div>

        <div class="form-grid-2">
          <div><label style="font-size:11px; color:var(--text-muted);">Card / Banner Title *</label><input type="text" id="unique-banner-title-input" value="${b.title || ""}" placeholder="e.g. Hot Samosa & Dum Tea" /></div>
          <div><label style="font-size:11px; color:var(--text-muted);">Price Tag / Subtitle</label><input type="text" id="unique-banner-sub-input" value="${b.sub || ""}" placeholder="e.g. ₹12 or Offer" /></div>
        </div>

        <div>
          <label style="font-size:11px; color:var(--text-muted);">Image URL *</label>
          <input type="text" id="unique-banner-img-input" value="${b.image || ""}" placeholder="https://..." />
        </div>

        <div id="banner-action-category-box">
          <label style="font-size:11px; color:var(--text-muted);">Target Menu Category</label>
          <select id="unique-banner-cat-input" style="padding:9px;">
            <option value="snacks" ${(b.category || "snacks") === "snacks" ? "selected" : ""}>🍿 Snacks</option>
            <option value="beverages" ${b.category === "beverages" ? "selected" : ""}>☕ Beverages</option>
            <option value="food" ${b.category === "food" ? "selected" : ""}>🍲 Food</option>
          </select>
        </div>

        <div id="banner-action-wa-box" style="display:none;">
          <label style="font-size:11px; color:#34d399; font-weight:800;">💬 Custom WhatsApp Pre-filled Message</label>
          <input type="text" id="unique-banner-wamsg-input" value="${b.whatsappMsg || ""}" placeholder="e.g. Hi Tastea, I want to enquire about office orders!" />
        </div>

        <div id="banner-action-url-box" style="display:none;">
          <label style="font-size:11px; color:#38bdf8; font-weight:800;">🎮 External Link / Future Game URL *</label>
          <input type="text" id="unique-banner-url-input" value="${b.url || ""}" placeholder="https://your-game-or-offer-link.com" />
        </div>

        <label style="display:flex; align-items:center; gap:8px; font-size:12px; font-weight:800; color:#34d399; background:var(--bg-main); padding:9px 12px; border-radius:8px; border:1px solid var(--border); cursor:pointer;">
          <input type="checkbox" id="unique-banner-active-input" ${b.active !== false ? "checked" : ""} style="width:auto; margin:0; accent-color:#10b981;" />
          🟢 Visible on Storefront (ON)
        </label>

        <button type="button" class="btn" style="width:100%; padding:12px; background:#34d399; color:#060913; font-weight:900; margin-top:4px;" onclick="saveBannerModalRecord()">
          ✅ Save & Publish Now 🚀
        </button>
      </div>
    `;
  }

  updateBannerActionFieldHints();
  initAllSocialImageUrlButtons();
  document.getElementById("detail-modal").style.display = "flex";
}
window.openBannerEditModal = openBannerEditModal;

window.updateBannerActionFieldHints = function () {
  const act =
    document.getElementById("unique-banner-action-input")?.value || "product";
  const prodBox = document.getElementById("banner-action-product-box");
  const catBox = document.getElementById("banner-action-category-box");
  const waBox = document.getElementById("banner-action-wa-box");
  const urlBox = document.getElementById("banner-action-url-box");

  if (prodBox)
    prodBox.style.display =
      act === "product" || act === "category" ? "block" : "none";
  if (catBox)
    catBox.style.display =
      act === "category" || act === "product" ? "block" : "none";
  if (waBox) waBox.style.display = act === "whatsapp" ? "block" : "none";
  if (urlBox) urlBox.style.display = act === "external" ? "block" : "none";
};

window.autoFillModalBanner = function (prodId) {
  if (!prodId) return;
  const prod = (masterCatalog || []).find(
    (p) => String(p.id) === String(prodId),
  );
  if (!prod) return;
  if (document.getElementById("unique-banner-title-input"))
    document.getElementById("unique-banner-title-input").value =
      prod.name || "";
  if (document.getElementById("unique-banner-sub-input"))
    document.getElementById("unique-banner-sub-input").value =
      `₹${prod.offerPrice || prod.price || 15}`;
  if (document.getElementById("unique-banner-img-input") && prod.image) {
    document.getElementById("unique-banner-img-input").value = prod.image;
    updateSocialImagePreview("unique-banner-img-input", prod.image);
  }
  if (document.getElementById("unique-banner-cat-input") && prod.category)
    document.getElementById("unique-banner-cat-input").value = String(
      prod.category,
    ).toLowerCase();
  if (document.getElementById("unique-banner-action-input"))
    document.getElementById("unique-banner-action-input").value = "product";
  updateBannerActionFieldHints();
  showToast(`Auto-filled from "${prod.name}"!`);
};

async function saveBannerModalRecord() {
  if (
    typeof window.getActiveFranchiseId === "function" &&
    window.getActiveFranchiseId() !== "ALL"
  ) {
    return alert(
      "Access Denied: Only Super Admin can modify storefront banners.",
    );
  }

  const root = document.getElementById("banner-modal-form-root");
  if (!root) return;
  const idx = Number(root.getAttribute("data-edit-idx"));

  const type = normalizeBannerType(
    document.getElementById("unique-banner-type-input")?.value || "grid_top",
  );
  const title =
    document.getElementById("unique-banner-title-input")?.value.trim() || "";
  const sub =
    document.getElementById("unique-banner-sub-input")?.value.trim() || "";
  const image =
    document.getElementById("unique-banner-img-input")?.value.trim() || "";
  const action =
    document.getElementById("unique-banner-action-input")?.value || "product";
  const buttonText =
    document.getElementById("unique-banner-btntext-input")?.value.trim() || "";
  const url =
    document.getElementById("unique-banner-url-input")?.value.trim() || "";
  const whatsappMsg =
    document.getElementById("unique-banner-wamsg-input")?.value.trim() || "";
  const productId =
    document.getElementById("unique-banner-prod-input")?.value || "";
  const category =
    document.getElementById("unique-banner-cat-input")?.value || "snacks";
  const active =
    document.getElementById("unique-banner-active-input")?.checked !== false;

  if (action === "external" && !url) {
    return showToast("Please enter the External / Game URL!", "danger");
  }

  const payload = {
    id:
      idx >= 0 && storefrontBanners[idx]
        ? storefrontBanners[idx].id
        : "b-" + Date.now(),
    type,
    title,
    sub,
    image,
    action,
    buttonText,
    url,
    whatsappMsg,
    productId,
    target: action === "external" ? url : productId || title,
    category,
    active,
  };

  if (idx >= 0 && storefrontBanners[idx]) {
    storefrontBanners[idx] = payload;
  } else {
    storefrontBanners.push(payload);
  }

  try {
    await db.collection("settings").doc("storefront_banners_v2").set({
      banners: storefrontBanners,
      updated_at: new Date().toISOString(),
    });
    closeDetailModal();
    renderBannersAdminUI();
    showToast("Saved & published to Storefront! 🚀");
  } catch (e) {
    showToast("Failed to save banner.", "danger");
  }
}
window.saveBannerModalRecord = saveBannerModalRecord;

window.toggleStorefrontBannerActive = async function (index) {
  if (
    typeof window.getActiveFranchiseId === "function" &&
    window.getActiveFranchiseId() !== "ALL"
  ) {
    return alert(
      "Access Denied: Only Super Admin can modify storefront banners.",
    );
  }
  const b = storefrontBanners[index];
  if (!b) return;
  b.active = b.active === false ? true : false;
  renderBannersAdminUI();
  try {
    await db.collection("settings").doc("storefront_banners_v2").set({
      banners: storefrontBanners,
      updated_at: new Date().toISOString(),
    });
    showToast(`${b.title || "Card"}: ${b.active ? "🟢 ON" : "⏸️ OFF"}`);
  } catch (e) {}
};

function deleteStorefrontBanner(index) {
  if (
    typeof window.getActiveFranchiseId === "function" &&
    window.getActiveFranchiseId() !== "ALL"
  ) {
    alert(
      "Access Denied: Franchise partners are restricted to monitoring sales and collection revenue only.",
    );
    return;
  }
  if (!confirm("Delete this banner / card?")) return;
  storefrontBanners.splice(index, 1);
  renderBannersAdminUI();
  try {
    db.collection("settings").doc("storefront_banners_v2").set({
      banners: storefrontBanners,
      updated_at: new Date().toISOString(),
    });
  } catch (e) {}
  showToast("Deleted successfully!");
}
window.deleteStorefrontBanner = deleteStorefrontBanner;

// ================= 4. SOCIAL MEDIA POST PUSHER & HISTORY =================
function ensureSocialPlatformCheckboxes() {
  const txtEl = document.getElementById("social-post-text");
  if (!txtEl || document.getElementById("post-target-fb")) return;

  const box = document.createElement("div");
  box.style.cssText =
    "display:flex; gap:10px; flex-wrap:wrap; padding:8px 0 4px 0;";
  box.innerHTML = `
    <label style="display:inline-flex; align-items:center; gap:6px; font-size:12px; font-weight:700; cursor:pointer;"><input type="checkbox" id="post-target-fb" checked style="width:auto; accent-color:#f59e0b;" /> 📘 Facebook</label>
    <label style="display:inline-flex; align-items:center; gap:6px; font-size:12px; font-weight:700; cursor:pointer;"><input type="checkbox" id="post-target-insta" checked style="width:auto; accent-color:#f59e0b;" /> 📷 Instagram</label>
    <label style="display:inline-flex; align-items:center; gap:6px; font-size:12px; font-weight:700; cursor:pointer;"><input type="checkbox" id="post-target-x" checked style="width:auto; accent-color:#f59e0b;" /> 🐦 X (Twitter)</label>
    <label style="display:inline-flex; align-items:center; gap:6px; font-size:12px; font-weight:700; cursor:pointer;"><input type="checkbox" id="post-target-linkedin" checked style="width:auto; accent-color:#f59e0b;" /> 💼 LinkedIn</label>
  `;
  txtEl.parentElement.insertBefore(box, txtEl);
}

window.publishSocialPostToAllPages = async function () {
  ensureSocialPlatformCheckboxes();
  const text = document.getElementById("social-post-text")?.value.trim();
  const img = document.getElementById("social-post-img")?.value.trim();
  const fb = document.getElementById("post-target-fb")?.checked;
  const insta = document.getElementById("post-target-insta")?.checked;
  const x = document.getElementById("post-target-x")?.checked;
  const linkedin = document.getElementById("post-target-linkedin")?.checked;

  if (!text) {
    showToast("Please write post content first!", "danger");
    return;
  }

  const targets = [];
  if (fb) targets.push("Facebook");
  if (insta) targets.push("Instagram");
  if (x) targets.push("X (Twitter)");
  if (linkedin) targets.push("LinkedIn");
  if (targets.length === 0) targets.push("All Pages");

  try {
    await db.collection("social_posts_rows").add({
      text,
      img,
      targets,
      created_at: new Date().toISOString(),
    });
    showToast(`Post pushed to: ${targets.join(", ")}! 🚀`);
    document.getElementById("social-post-text").value = "";
    const imgEl = document.getElementById("social-post-img");
    if (imgEl) {
      imgEl.value = "";
      updateSocialImagePreview("social-post-img", "");
    }
    loadSocialPostsHistory();
  } catch (e) {
    showToast("Failed to broadcast post.", "danger");
  }
};

async function loadSocialPostsHistory() {
  const tbody = document.getElementById("social-posts-history-tbody");
  if (!tbody) return;
  ensureSocialPlatformCheckboxes();

  try {
    const snap = await db.collection("social_posts_rows").get();
    const posts = [];
    snap.forEach((doc) => {
      posts.push({ id: doc.id, ...doc.data() });
    });

    posts.sort(
      (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0),
    );

    let html = "";
    posts.forEach((p) => {
      const dateObj = new Date(p.created_at || Date.now());
      const dateStr = isNaN(dateObj.getTime())
        ? "Today"
        : dateObj.toLocaleString("en-IN");
      const targets = Array.isArray(p.targets)
        ? p.targets.join(", ")
        : "All Pages";

      html += `
        <tr>
          <td><small style="color:var(--text-muted);">${dateStr}</small></td>
          <td style="white-space:normal; font-size:12px;">
            <strong>${p.text || ""}</strong>
            ${p.img ? `<br><a href="${p.img}" target="_blank" style="color:#38bdf8; font-size:10.5px; text-decoration:underline;">🖼️ View Media</a>` : ""}
          </td>
          <td><span class="pill active">${targets}</span></td>
          <td>
            <button type="button" class="btn btn-danger" style="padding:5px 10px; font-size:10.5px;" onclick="deleteSocialPostItem('${p.id}')">🗑️ Delete</button>
          </td>
        </tr>`;
    });

    tbody.innerHTML =
      html ||
      `<tr><td colspan="4" style="text-align:center; color: var(--text-muted); padding: 20px;">No social posts published yet.</td></tr>`;
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color: #f87171; padding: 20px;">Failed to load social posts history.</td></tr>`;
  }
}
window.loadSocialPostsHistory = loadSocialPostsHistory;

async function deleteSocialPostItem(postId) {
  if (!confirm("Delete this social post record?")) return;
  try {
    await db.collection("social_posts_rows").doc(postId).delete();
    showToast("Social post deleted!");
    loadSocialPostsHistory();
  } catch (e) {
    showToast("Failed to delete post.", "danger");
  }
}
window.deleteSocialPostItem = deleteSocialPostItem;

// ================= 5. SUB-TAB LISTENERS & INITIALIZATION =================
document.querySelectorAll("#panel-social .tab").forEach((b) => {
  b.addEventListener("click", () => {
    document
      .querySelectorAll("#panel-social .tab")
      .forEach((x) => x.classList.toggle("active", x === b));
    document
      .getElementById("socialsub-whatsapp")
      ?.classList.toggle("hidden", b.dataset.tab !== "whatsapp");
    document
      .getElementById("socialsub-postconnect")
      ?.classList.toggle("hidden", b.dataset.tab !== "postconnect");
    document
      .getElementById("socialsub-banners")
      ?.classList.toggle("hidden", b.dataset.tab !== "banners");

    if (b.dataset.tab === "banners") {
      renderBannersAdminUI();
      initAllSocialImageUrlButtons();
    }
    if (b.dataset.tab === "postconnect") {
      loadSocialPostsHistory();
      initAllSocialImageUrlButtons();
    }
  });
});

if (typeof db !== "undefined" && db) {
  db.collection("settings_rows")
    .doc("whatsapp_templates_v2")
    .get()
    .then((doc) => {
      if (
        doc.exists &&
        Array.isArray(doc.data().templates) &&
        doc.data().templates.length > 0
      ) {
        whatsAppTemplates = doc.data().templates;
      } else {
        whatsAppTemplates = DEFAULT_CRM_WA_TEMPLATES.map((t) => ({ ...t }));
      }
      enforceTamilDefaultWaTemplates();
      renderWhatsAppTemplatesUI();
    })
    .catch(() => {
      applyTamilTemplatesToStateAndDb();
    });

  db.collection("settings")
    .doc("storefront_banners_v2")
    .get()
    .then((doc) => {
      if (doc.exists && doc.data().banners) {
        storefrontBanners = doc.data().banners;
        renderBannersAdminUI();
      }
    });
}

// ============================================================================
// 6. COMPLETE CAMPAIGN MODULE (CART MILESTONES, PROMOS & WIN-BACK) + SUB-CRM SYNC
// ============================================================================
window.storefrontCampaigns = [
  {
    id: "camp_milestone_1",
    title: "🔥 Desk Combo Booster: Flat ₹10 OFF",
    type: "milestone",
    code: "TASTEA10",
    minOrder: 60,
    discountAmt: 10,
    freeDelivery: false,
    autoApply: true,
    active: true,
    bannerText:
      "🎁 Add ₹60+ of Tea & Snacks to get Instant ₹10 OFF at Checkout!",
  },
];

function initAdminCampaignsModule() {
  const tabsBar = document.querySelector("#panel-social .tabs");
  const parentCard = document.querySelector("#panel-social .card");
  if (!tabsBar || !parentCard) return;

  if (!tabsBar.querySelector('[data-tab="campaigns"]')) {
    const campTabBtn = document.createElement("button");
    campTabBtn.className = "tab";
    campTabBtn.setAttribute("data-tab", "campaigns");
    campTabBtn.innerHTML = "🎯 Campaigns & Promos";
    tabsBar.appendChild(campTabBtn);

    const campContainer = document.createElement("div");
    campContainer.id = "socialsub-campaigns";
    campContainer.className = "hidden";
    parentCard.appendChild(campContainer);

    campTabBtn.addEventListener("click", () => {
      document
        .querySelectorAll("#panel-social .tab")
        .forEach((x) => x.classList.toggle("active", x === campTabBtn));
      ["whatsapp", "postconnect", "banners", "campaigns"].forEach((k) => {
        document
          .getElementById("socialsub-" + k)
          ?.classList.toggle("hidden", k !== "campaigns");
      });
      renderCampaignsAdminUI();
    });

    tabsBar
      .querySelectorAll('.tab:not([data-tab="campaigns"])')
      .forEach((b) => {
        b.addEventListener("click", () => {
          document
            .getElementById("socialsub-campaigns")
            ?.classList.add("hidden");
        });
      });
  }

  const socialFabGrid = document.querySelector(
    "#fab-menu-popup .fab-group-box:last-child .fab-sub-grid",
  );
  if (socialFabGrid && !socialFabGrid.querySelector('[onclick*="campaigns"]')) {
    const fabBtn = document.createElement("button");
    fabBtn.type = "button";
    fabBtn.className = "fab-sub-btn";
    fabBtn.setAttribute("onclick", "quickNavSub('social', 'campaigns')");
    fabBtn.innerHTML = "🎯 Campaigns";
    socialFabGrid.appendChild(fabBtn);
  }

  if (typeof db !== "undefined" && db) {
    db.collection("settings")
      .doc("storefront_campaigns_v1")
      .get()
      .then((doc) => {
        if (doc.exists && Array.isArray(doc.data().campaigns)) {
          window.storefrontCampaigns = doc.data().campaigns;
          renderCampaignsAdminUI();
        }
      })
      .catch(() => {});
  }
}

window.renderCampaignsAdminUI = function () {
  const container = document.getElementById("socialsub-campaigns");
  if (!container) return;

  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const inactiveUsers = (window.cachedCustomers || []).filter((c) => {
    const orders =
      typeof getCustomerOrders === "function" ? getCustomerOrders(c) : [];
    if (orders.length === 0) return true;
    const latestTime = Math.max(
      ...orders.map((o) => new Date(o.created_at || 0).getTime()),
    );
    return latestTime < sevenDaysAgo;
  });

  const rowsHtml = (window.storefrontCampaigns || [])
    .map((c, idx) => {
      const isAct = c.active !== false;
      const typeBadge =
        c.type === "earlybird"
          ? "⏰ EARLY-BIRD SLOT"
          : c.type === "coupon"
            ? "🎟️ PROMO CODE"
            : "🍲 CART MILESTONE";

      return `
        <tr>
          <td>
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <strong style="font-size:13.5px; color:var(--text-main);">${c.title || "Campaign"}</strong>
              <span class="pill ${isAct ? "active" : "cancelled"}">${isAct ? "🟢 LIVE" : "⏸️ PAUSED"}</span>
            </div>
            <div style="font-size:11px; color:var(--accent); font-weight:800; margin-top:3px;">
              ${typeBadge} • Code: <strong>${c.code || "AUTO"}</strong>
            </div>
            <small style="color:var(--text-muted); display:block; margin-top:2px;">
              📢 Banner: "${c.bannerText || ""}"
            </small>
          </td>
          <td>
            <strong style="color:#34d399; font-size:14px;">Save ₹${c.discountAmt || 0}</strong>
            ${c.freeDelivery ? `<span class="pill active" style="margin-left:4px;">+ Free Delivery</span>` : ""}
            <br><small style="color:var(--text-muted);">Min Cart Order: ₹${c.minOrder || 0} (${c.autoApply ? "⚡ Auto-Applied" : "Manual Code"})</small>
          </td>
          <td>
            <div style="display:grid; grid-template-columns: 1.2fr 1fr auto; gap:6px;">
              <button type="button" class="btn" style="padding:7px 10px; font-size:11px; background:${isAct ? "rgba(248,113,113,0.2)" : "#10b981"}; color:${isAct ? "#f87171" : "#060913"}; font-weight:900;" onclick="toggleCampaignActive(${idx})">
                ${isAct ? "⏸️ Pause" : "▶️ Go Live"}
              </button>
              <button type="button" class="btn" style="padding:7px 10px; font-size:11px; background:#f59e0b; color:#060913; font-weight:900;" onclick="openCampaignEditModal(${idx})">
                ⚙️ Edit
              </button>
              <button type="button" class="btn btn-danger" style="padding:7px 10px; font-size:11px;" onclick="deleteCampaignItem(${idx})">
                🗑️
              </button>
            </div>
          </td>
        </tr>`;
    })
    .join("");

  container.innerHTML = `
    <div class="card" style="background:var(--surface-hover); border:1.5px solid var(--border);">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
        <div>
          <h4 style="margin:0; color:var(--accent); font-size:14.5px;">🎯 Storefront Sales Campaigns & Auto-Discounts</h4>
          <p style="margin:3px 0 0; font-size:11.5px; color:var(--text-muted);">
            Boost average order value with Cart Milestones, Early-Bird Perks, and Win-Back WhatsApp Offers.
          </p>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" class="btn" style="background:#38bdf8; color:#060913; font-weight:900; font-size:11.5px;" onclick="launchInactiveUsersWinBackCampaign()">
            😴 Win-Back Inactive Users (${inactiveUsers.length})
          </button>
          <button type="button" class="btn" style="background:#34d399; color:#060913; font-weight:900; font-size:11.5px;" onclick="openCampaignEditModal(-1)">
            ➕ Create Campaign
          </button>
        </div>
      </div>

      <div class="table-box">
        <table>
          <thead>
            <tr>
              <th>Campaign Title & Storefront Banner</th>
              <th>Reward & Condition</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="3" style="text-align:center; padding:20px; color:var(--text-muted);">No campaigns created yet. Tap "➕ Create Campaign" above.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
};

window.openCampaignEditModal = function (idx = -1) {
  const isEdit = idx >= 0 && window.storefrontCampaigns[idx];
  const c = isEdit
    ? window.storefrontCampaigns[idx]
    : {
        id: "camp_" + Date.now(),
        title: "🎉 Flat ₹10 OFF on ₹60+ Orders",
        type: "milestone",
        code: "TASTEA10",
        minOrder: 60,
        discountAmt: 10,
        freeDelivery: false,
        autoApply: true,
        active: true,
        bannerText: "🎁 Add ₹60+ of Tea & Snacks for Instant ₹10 OFF!",
      };

  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText = isEdit
      ? `⚙️ Edit Campaign: ${c.title}`
      : `➕ Create New Storefront Campaign`;
  }

  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="display:flex; flex-direction:column; gap:10px;" id="camp-form-root" data-idx="${idx}">
        <div class="form-grid-2">
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Campaign Title *</label>
            <input type="text" id="camp-title-inp" value="${c.title || ""}" placeholder="e.g. Rainy Evening Combo Offer" />
          </div>
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Campaign Type</label>
            <select id="camp-type-inp">
              <option value="milestone" ${c.type === "milestone" ? "selected" : ""}>🍲 Cart Milestone (Boost Order Size)</option>
              <option value="earlybird" ${c.type === "earlybird" ? "selected" : ""}>⏰ Early-Bird Slot Perk</option>
              <option value="coupon" ${c.type === "coupon" ? "selected" : ""}>🎟️ Special Promo Code</option>
            </select>
          </div>
        </div>

        <div class="form-grid-2">
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Minimum Cart Order (₹) *</label>
            <input type="number" id="camp-min-inp" value="${c.minOrder ?? 60}" min="0" />
          </div>
          <div>
            <label style="font-size:11px; color:#34d399; font-weight:bold;">Instant Discount Amount (₹) *</label>
            <input type="number" id="camp-disc-inp" value="${c.discountAmt ?? 10}" min="0" />
          </div>
        </div>

        <div class="form-grid-2">
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Promo Code Tag</label>
            <input type="text" id="camp-code-inp" value="${c.code || "TASTEA10"}" style="text-transform:uppercase;" />
          </div>
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Checkout Behavior</label>
            <select id="camp-auto-inp">
              <option value="true" ${c.autoApply !== false ? "selected" : ""}>⚡ Auto-Apply at Checkout (Zero Friction)</option>
              <option value="false" ${c.autoApply === false ? "selected" : ""}>🎟️ Customer Enters Code Manually</option>
            </select>
          </div>
        </div>

        <div>
          <label style="font-size:11px; color:var(--accent); font-weight:bold;">📢 Live Storefront Progress Banner Text *</label>
          <input type="text" id="camp-banner-inp" value="${c.bannerText || ""}" placeholder="e.g. 🎁 Order ₹60+ to unlock Flat ₹10 OFF!" />
        </div>

        <label style="display:flex; align-items:center; gap:8px; font-size:12px; font-weight:800; color:#34d399; background:var(--bg-main); padding:10px 12px; border-radius:8px; border:1px solid var(--border); cursor:pointer;">
          <input type="checkbox" id="camp-freedel-inp" ${c.freeDelivery ? "checked" : ""} style="width:auto; margin:0; accent-color:#10b981;" />
          🚚 Also Unlock ₹0 FREE Delivery when Minimum Cart is reached
        </label>

        <button type="button" class="btn" style="background:#34d399; color:#060913; font-weight:900; padding:12px; width:100%; margin-top:6px;" onclick="saveCampaignModalRecord()">
          ✅ Save & Publish Campaign to Storefront 🚀
        </button>
      </div>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";
};

window.saveCampaignModalRecord = async function () {
  const root = document.getElementById("camp-form-root");
  if (!root) return;
  const idx = Number(root.getAttribute("data-idx"));

  const title = document.getElementById("camp-title-inp")?.value.trim();
  const type = document.getElementById("camp-type-inp")?.value || "milestone";
  const minOrder = Number(document.getElementById("camp-min-inp")?.value || 0);
  const discountAmt = Number(
    document.getElementById("camp-disc-inp")?.value || 0,
  );
  const code = (document.getElementById("camp-code-inp")?.value || "TASTEA10")
    .trim()
    .toUpperCase();
  const autoApply = document.getElementById("camp-auto-inp")?.value === "true";
  const bannerText = document.getElementById("camp-banner-inp")?.value.trim();
  const freeDelivery =
    document.getElementById("camp-freedel-inp")?.checked === true;

  if (!title) return showToast("Please enter a Campaign Title!", "danger");

  const payload = {
    id:
      idx >= 0 && window.storefrontCampaigns[idx]
        ? window.storefrontCampaigns[idx].id
        : "camp_" + Date.now(),
    title,
    type,
    minOrder,
    discountAmt,
    code,
    autoApply,
    bannerText:
      bannerText || `🎁 Order ₹${minOrder}+ to get ₹${discountAmt} OFF!`,
    freeDelivery,
    active: true,
    updatedAt: new Date().toISOString(),
  };

  if (idx >= 0 && window.storefrontCampaigns[idx]) {
    window.storefrontCampaigns[idx] = payload;
  } else {
    window.storefrontCampaigns.unshift(payload);
  }

  await syncCampaignsToFirestore();
  closeDetailModal();
  renderCampaignsAdminUI();
  showToast("Campaign saved & live on Storefront! 🎯");
};

window.toggleCampaignActive = async function (idx) {
  const c = window.storefrontCampaigns[idx];
  if (!c) return;
  c.active = !c.active;
  await syncCampaignsToFirestore();
  renderCampaignsAdminUI();
  showToast(`${c.title}: ${c.active ? "🟢 LIVE Now!" : "⏸️ Paused"}`);
};

window.deleteCampaignItem = async function (idx) {
  if (!confirm("Delete this campaign?")) return;
  window.storefrontCampaigns.splice(idx, 1);
  await syncCampaignsToFirestore();
  renderCampaignsAdminUI();
  showToast("Campaign deleted!");
};

async function syncCampaignsToFirestore() {
  try {
    await db.collection("settings").doc("storefront_campaigns_v1").set({
      campaigns: window.storefrontCampaigns,
      updated_at: new Date().toISOString(),
    });
  } catch (e) {
    console.error("Failed syncing campaigns:", e);
  }
}

window.launchInactiveUsersWinBackCampaign = function () {
  openCrmBroadcastModal("all");
  setTimeout(() => {
    const activeCamp =
      (window.storefrontCampaigns || []).find((c) => c.active !== false) ||
      window.storefrontCampaigns[0];
    const code = activeCamp?.code || "TASTEA10";
    const disc = activeCamp?.discountAmt || 10;
    const minOrd = activeCamp?.minOrder || 60;
    const txtArea = document.getElementById("broadcast-msg-text");
    if (txtArea) {
      txtArea.value =
        `*TASTEA F&B — சிறப்பு சலுகை* ☕\n` +
        `────────────────────\n` +
        `வணக்கம் *{customerName}*,\n` +
        `*{buildingName}* அலுவலகத்திற்கு மீண்டும் சேவை செய்ய ஆவலாக உள்ளோம்!\n\n` +
        `• சலுகை : *₹${disc} தள்ளுபடி* (₹${minOrd} மற்றும் அதற்கு மேற்பட்ட ஆர்டர்களுக்கு)\n` +
        `• குறியீடு : *${code}*\n` +
        `────────────────────\n` +
        `👉 ஆர்டர் செய்ய: www.tasteasnacks.in`;
    }
    showToast("Loaded Win-Back Offer Template! Tap 'Build Queue' to send.");
  }, 150);
};

// ================= 8. SOCIAL & BANNER AUTO IMAGE -> URL GENERATOR =================
function tasteaSocialCompressImage(file, maxDim = 640, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("File read failed"));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image"));
      img.onload = () => {
        let w = img.width || maxDim;
        let h = img.height || maxDim;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        canvas.toBlob(
          (blob) => {
            resolve({ blob, dataUrl });
          },
          "image/jpeg",
          quality,
        );
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function tasteaSocialUploadCloud(
  blobOrFile,
  folderName = "social_uploads",
  timeoutMs = 12000,
  origName = "banner.jpg",
) {
  return new Promise((resolve) => {
    if (
      !blobOrFile ||
      typeof firebase === "undefined" ||
      typeof firebase.storage !== "function"
    ) {
      resolve("");
      return;
    }

    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve("");
      }
    }, timeoutMs);

    (async () => {
      try {
        if (
          typeof firebase.auth === "function" &&
          !firebase.auth().currentUser
        ) {
          await firebase.auth().signInAnonymously();
        }
        const baseClean = String(origName || "banner")
          .replace(/\.[^.]+$/, "")
          .replace(/[^a-zA-Z0-9_-]/g, "_");
        const safeName = `${Date.now()}_${baseClean}.jpg`;
        const ref = firebase.storage().ref().child(`${folderName}/${safeName}`);
        const snap = await ref.put(blobOrFile, {
          contentType: "image/jpeg",
        });
        const url = await snap.ref.getDownloadURL();
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(url || "");
        }
      } catch (e) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve("");
        }
      }
    })();
  });
}

function updateSocialImagePreview(inputId, urlVal) {
  const prev = document.getElementById(`social-img-preview-${inputId}`);
  if (!prev) return;
  if (urlVal && !String(urlVal).startsWith("blob:")) {
    prev.src = urlVal;
    prev.style.display = "block";
  } else {
    prev.style.display = "none";
  }
}

window.pickAndCreateSocialImageUrl = function (
  targetInputId,
  folderName = "social_uploads",
) {
  const existing = document.getElementById("tastea-social-file-picker");
  if (existing) existing.remove();

  const picker = document.createElement("input");
  picker.type = "file";
  picker.id = "tastea-social-file-picker";
  picker.accept = "image/*";
  picker.style.display = "none";

  picker.addEventListener("change", async function () {
    const file = picker.files && picker.files[0];
    if (!file) {
      picker.value = "";
      return;
    }

    const inp = document.getElementById(targetInputId);
    const btn = document.getElementById(`btn-social-url-${targetInputId}`);
    if (btn) {
      btn.disabled = true;
      btn.innerText = "⏳ Creating...";
    }

    try {
      const compressed = await tasteaSocialCompressImage(file, 640, 0.72);
      const cloudUrl = await tasteaSocialUploadCloud(
        compressed.blob || file,
        folderName,
        12000,
        file.name,
      );
      const finalUrl = cloudUrl || compressed.dataUrl;

      if (inp && finalUrl) {
        inp.value = finalUrl;
        inp.dispatchEvent(new Event("input", { bubbles: true }));
        inp.dispatchEvent(new Event("change", { bubbles: true }));
        updateSocialImagePreview(targetInputId, finalUrl);
      }

      if (typeof showToast === "function") {
        showToast(
          cloudUrl
            ? "✅ Cloud URL created!"
            : "✅ Image URL created! Ready to publish.",
        );
      }
    } catch (err) {
      console.error("Social image URL error:", err);
      if (typeof showToast === "function") {
        showToast(
          "URL உருவாக்க முடியவில்லை. வேறு படம் முயற்சிக்கவும்.",
          "danger",
        );
      }
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerText = "Create URL";
      }
      picker.value = "";
      picker.remove();
    }
  });

  document.body.appendChild(picker);
  picker.click();
};
function attachSocialAutoUrlHelper(inputEl, folderName = "social_uploads") {
  if (!inputEl || !inputEl.id) return;
  const btnId = `btn-social-url-${inputEl.id}`;
  if (document.getElementById(btnId)) {
    updateSocialImagePreview(inputEl.id, inputEl.value.trim());
    return;
  }

  const parent = inputEl.parentElement;
  if (!parent) return;

  const wrap = document.createElement("div");
  wrap.style.cssText = "display:flex; gap:6px; align-items:center; width:100%;";
  parent.insertBefore(wrap, inputEl);

  const prev = document.createElement("img");
  prev.id = `social-img-preview-${inputEl.id}`;
  prev.alt = "Preview";
  prev.style.cssText =
    "width:40px; height:40px; object-fit:cover; border-radius:8px; border:1.5px solid #10b981; display:none; flex-shrink:0;";
  wrap.appendChild(prev);

  inputEl.style.flex = "1";
  wrap.appendChild(inputEl);

  inputEl.addEventListener("input", () => {
    updateSocialImagePreview(inputEl.id, inputEl.value.trim());
  });

  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = btnId;
  btn.className = "btn";
  btn.style.cssText =
    "padding:9px 11px; font-size:11px; font-weight:900; background:#38bdf8; color:#060913; white-space:nowrap; flex-shrink:0;";
  btn.innerText = "Create URL";
  btn.onclick = () =>
    window.pickAndCreateSocialImageUrl(inputEl.id, folderName);
  wrap.appendChild(btn);

  updateSocialImagePreview(inputEl.id, inputEl.value.trim());
}

function initAllSocialImageUrlButtons() {
  attachSocialAutoUrlHelper(
    document.getElementById("social-post-img"),
    "social_uploads",
  );
  attachSocialAutoUrlHelper(
    document.getElementById("unique-banner-img-input"),
    "banner_uploads",
  );
}

window.addEventListener("DOMContentLoaded", () => {
  setTimeout(initAdminCampaignsModule, 400);
  setTimeout(initAllSocialImageUrlButtons, 500);
});
setTimeout(initAdminCampaignsModule, 400);
setTimeout(initAllSocialImageUrlButtons, 1200);
