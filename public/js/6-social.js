// ============================================================================
// PRIORITY 6: SOCIAL MEDIA HUB, WHATSAPP CRM, BANNERS & LANDING ASSETS
// ============================================================================

// (Note: waBroadcastQueue, whatsAppTemplates, storefrontBanners are already declared in 1-core-firebase_test.js)
currentBannerFilter = "carousel"; // Fixed default to match HTML button

// ================= WHATSAPP QUEUE & CRM =================
function openCrmBroadcastModal(mode, targetId = null) {
  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText =
      `💬 Direct WhatsApp Push Queue (Sender: +91 ${SUPER_ADMIN_PHONE})`;
  }
  const defaultText =
    whatsAppTemplates.find((t) => t.id === "paymentReminder")?.text ||
    "Hello {customerName}, greetings from Tastea F&B (+91 8754991879)! Your current outstanding due at {buildingName} is ₹{dueAmount}.";

  let targetOptionsHtml = `<div style="margin-bottom:10px;"><label style="font-size:11px; color:var(--text-muted); display:block; margin-bottom:4px;">Select Target Recipients:</label>`;
  if (mode === "all") {
    targetOptionsHtml += `<select id="broadcast-target" style="padding:9px;">
      <option value="all">🌐 All Customers (${cachedCustomers.length} Users)</option>
      <option value="pending_only">⏳ Pending Due Customers Only (${cachedCustomers.filter((c) => Number(c.outstanding || 0) > 0).length} Users)</option>`;
    const buildings = [
      ...new Set(cachedCustomers.map((c) => c.building_name).filter(Boolean)),
    ];
    buildings.forEach((b) => {
      targetOptionsHtml += `<option value="bldg_${b}">🏢 Building: ${b}</option>`;
    });
    targetOptionsHtml += `</select>`;
  } else {
    const targetCust = cachedCustomers.find((c) => c.id === targetId);
    targetOptionsHtml += `<input type="text" value="👤 Individual: ${targetCust ? targetCust.customer_name + " (" + targetCust.phone + ")" : "Customer"}" disabled /><input type="hidden" id="broadcast-target" value="ind_${targetId}" />`;
  }
  targetOptionsHtml += `</div>`;

  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="background:rgba(16,185,129,0.12); border:1px solid #10b981; padding:10px 12px; border-radius:10px; margin-bottom:12px; font-size:11.5px; color:#34d399;">
        📱 <strong>Direct WhatsApp Mode Active:</strong> Messages are pushed directly from your WhatsApp Business number <strong>+91 ${SUPER_ADMIN_PHONE}</strong> one-by-one.
      </div>
      ${targetOptionsHtml}
      <div style="margin-bottom:12px;">
        <label style="font-size:11px; color:var(--accent); font-weight:bold; display:block; margin-bottom:4px;">
          Message Template (Tags: {customerName}, {buildingName}, {dueAmount}):
        </label>
        <textarea id="broadcast-msg-text" rows="4">${defaultText}</textarea>
      </div>
      <button class="btn" style="width:100%; padding:11px; background:#10b981; color:#060913; font-weight:900;" onclick="prepareWhatsAppPushQueue()">
        🚀 Build Queue & Start Sending via +91 ${SUPER_ADMIN_PHONE}
      </button>
      <div id="wa-queue-runner-box" style="margin-top:14px;"></div>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";
}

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
    .filter((c) => cleanPhone10(c.phone).length === 10)
    .map((c) => {
      const personalized = rawTemplate
        .replace(/\{customerName\}/g, c.customer_name || "Customer")
        .replace(/\{buildingName\}/g, c.building_name || "Office")
        .replace(/\{dueAmount\}/g, String(c.outstanding || 0));
      return {
        id: c.id,
        name: c.customer_name || "Customer",
        building: c.building_name || "Office",
        phone: "91" + cleanPhone10(c.phone),
        displayPhone: cleanPhone10(c.phone),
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

  const waUrl = `https://wa.me/${item.phone}?text=${encodeURIComponent(item.message)}`;
  window.open(waUrl, "_blank");

  item.sent = true;
  if (idx === waQueueCurrentIndex) {
    const nextUnsent = waBroadcastQueue.findIndex((q, i) => i > idx && !q.sent);
    waQueueCurrentIndex =
      nextUnsent !== -1 ? nextUnsent : waBroadcastQueue.length;
  }
  showToast(
    `Opened WhatsApp for ${item.name} (${idx + 1}/${waBroadcastQueue.length})`,
  );
  renderWhatsAppQueueRunnerUI();
}

function renderWhatsAppTemplatesUI() {
  let container = document.getElementById("whatsapp-templates-container");
  if (!container) return;
  let html = "";
  whatsAppTemplates.forEach((t, index) => {
    html += `
      <div style="background:var(--bg-main); padding:14px; border-radius:12px; border:1px solid var(--border);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <input type="text" id="tpl-title-${index}" value="${t.title}" style="font-weight:bold; color:var(--accent); width:70%;" />
          <button class="btn btn-danger" style="padding:4px 8px; font-size:10px;" onclick="deleteWhatsAppTemplate(${index})">🗑️ Delete Template</button>
        </div>
        <textarea id="tpl-text-${index}" rows="3" style="margin-top:4px;">${t.text}</textarea>
      </div>
    `;
  });
  container.innerHTML = html;
}

function openNewTemplateModal() {
  whatsAppTemplates.push({
    id: "custom-" + Date.now(),
    title: "✨ New Custom Template",
    text: "Hello {customerName}, message regarding your office refreshments at {buildingName}.",
  });
  renderWhatsAppTemplatesUI();
  showToast("New template added! Edit and save.");
}

function deleteWhatsAppTemplate(index) {
  if (!confirm("Delete this template?")) return;
  whatsAppTemplates.splice(index, 1);
  renderWhatsAppTemplatesUI();
  showToast("Template deleted successfully!");
}

async function saveWhatsAppTemplates() {
  whatsAppTemplates.forEach((t, index) => {
    const titleEl = document.getElementById(`tpl-title-${index}`);
    const textEl = document.getElementById(`tpl-text-${index}`);
    if (titleEl) t.title = titleEl.value.trim();
    if (textEl) t.text = textEl.value.trim();
  });
  try {
    await db.collection("settings_rows").doc("whatsapp_templates_v2").set({
      templates: whatsAppTemplates,
      updated_at: new Date().toISOString(),
    });
    showToast("WhatsApp templates saved successfully!");
  } catch (e) {
    showToast("Failed to save templates.", "danger");
  }
}

// ================= STOREFRONT BANNERS & 3-GRID SPOTLIGHT MANAGER =================
function setBannerFilter(filterType, btn) {
  currentBannerFilter = filterType;
  btn.parentElement
    .querySelectorAll(".filter-btn")
    .forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  renderBannersAdminUI();
}

window.autoFillBannerFromProduct = function (index, prodId) {
  if (!prodId) return;
  const prod = masterCatalog.find((p) => String(p.id) === String(prodId));
  if (!prod) return;

  const titleEl = document.getElementById(`banner-title-${index}`);
  const subEl = document.getElementById(`banner-sub-${index}`);
  const imgEl = document.getElementById(`banner-img-${index}`);
  const catEl = document.getElementById(`banner-cat-${index}`);
  const dietEl = document.getElementById(`banner-diet-${index}`);
  const actionEl = document.getElementById(`banner-action-${index}`);

  if (titleEl) titleEl.value = prod.name || "";
  if (subEl) subEl.value = `₹${prod.price || 15}`;
  if (imgEl && prod.image) imgEl.value = prod.image;
  if (catEl)
    catEl.value = (prod.type || prod.category || "snacks").toLowerCase();
  if (dietEl) dietEl.value = (prod.dietary || "veg").toLowerCase();
  if (actionEl) actionEl.value = "product";
  showToast(`Auto-filled banner #${index + 1} from "${prod.name}"!`);
};

function renderBannersAdminUI() {
  let container = document.getElementById("admin-banners-list-container");
  if (!container) return;
  let html = "";

  storefrontBanners.forEach((b, index) => {
    if (b.type !== currentBannerFilter) return;

    const currentProdId = b.productId || b.target || "";
    const prodOptions =
      `<option value="">-- Select a Catalog Product to Jump To --</option>` +
      masterCatalog
        .map(
          (p) =>
            `<option value="${p.id}" ${String(currentProdId) === String(p.id) || String(currentProdId).toLowerCase() === String(p.name || "").toLowerCase() ? "selected" : ""}>🍲 ${p.name} (₹${p.price} · ${(p.type || p.category || "snacks").toUpperCase()})</option>`,
        )
        .join("");

    html += `
      <div style="background:var(--bg-main); padding:14px; border-radius:12px; border:1px solid var(--border);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <span style="font-weight:bold; color:var(--accent); font-size:12px;">Banner Type: ${b.type.toUpperCase()} (#${index + 1})</span>
          <button class="btn btn-danger" style="padding:4px 8px; font-size:10px;" onclick="deleteStorefrontBanner(${index})">🗑️ Delete</button>
        </div>

        <!-- Direct Product Linker for 3-Grid Spotlight & Header Banners -->
        <div style="margin-bottom:8px; background:var(--surface-hover); padding:8px 10px; border-radius:8px; border:1px dashed var(--accent);">
          <label style="font-size:10.5px; color:var(--accent); font-weight:bold; display:block; margin-bottom:4px;">
            🎯 Assign Catalog Product (Clicking Banner/3-Grid Tile Jumps & Highlights This Item):
          </label>
          <select id="banner-prod-${index}" onchange="autoFillBannerFromProduct(${index}, this.value)" style="padding:8px;">
            ${prodOptions}
          </select>
        </div>

        <div class="form-grid-2" style="margin-bottom:8px;">
          <input type="text" id="banner-title-${index}" value="${b.title || ""}" placeholder="Banner / Item Title" />
          <input type="text" id="banner-sub-${index}" value="${b.sub || ""}" placeholder="Subtitle / Price Tag (e.g. ₹15 Offer)" />
        </div>
        <div class="form-grid-2" style="margin-bottom:8px;">
          <input type="text" id="banner-img-${index}" value="${b.image || ""}" placeholder="Image URL (poster or product photo)" />
          <input type="text" id="banner-url-${index}" value="${b.url || ""}" placeholder="Optional External URL or Custom Target" />
        </div>
        <div class="form-grid-2" style="margin-bottom:8px;">
          <div>
            <label style="font-size:10px; color:var(--text-muted); display:block; margin-bottom:3px;">Click Action / Redirect Mode:</label>
            <select id="banner-action-${index}" style="padding:8px;">
              <option value="product" ${b.action === "product" || b.type === "grid" ? "selected" : ""}>🎯 Jump to Assigned Product (Spotlight)</option>
              <option value="explore" ${b.action === "explore" ? "selected" : ""}>🔍 Explore Category</option>
              <option value="weekly" ${b.action === "weekly" || b.action === "order" ? "selected" : ""}>📅 Open Weekly Pass Page</option>
              <option value="corporate" ${b.action === "corporate" ? "selected" : ""}>📦 Open Corporate Subscription Page</option>
              <option value="enquiry" ${b.action === "enquiry" ? "selected" : ""}>💬 Enquire on WhatsApp</option>
              <option value="scan" ${b.action === "scan" ? "selected" : ""}>📷 Open Office QR Scanner</option>
              <option value="beverages" ${b.action === "beverages" ? "selected" : ""}>☕ Redirect to Beverages</option>
              <option value="snacks" ${b.action === "snacks" ? "selected" : ""}>🍿 Redirect to Snacks</option>
            </select>
          </div>
          <div>
            <label style="font-size:10px; color:var(--text-muted); display:block; margin-bottom:3px;">Target Category & Dietary Filter:</label>
            <div style="display:flex; gap:6px;">
              <select id="banner-cat-${index}" style="padding:8px; flex:1;">
                <option value="snacks" ${(b.category || "snacks") === "snacks" ? "selected" : ""}>🍿 Snacks</option>
                <option value="beverages" ${b.category === "beverages" ? "selected" : ""}>☕ Beverages</option>
                <option value="food" ${b.category === "food" ? "selected" : ""}>🍲 Food</option>
              </select>
              <select id="banner-diet-${index}" style="padding:8px; flex:1;">
                <option value="veg" ${(b.dietary || "veg") === "veg" ? "selected" : ""}>🌱 Veg</option>
                <option value="nonveg" ${b.dietary === "nonveg" ? "selected" : ""}>🍗 Non-Veg</option>
              </select>
            </div>
          </div>
        </div>
      </div>
    `;
  });
  container.innerHTML =
    html ||
    `<div style="text-align:center; color:var(--text-muted); padding:20px;">No banners found for ${currentBannerFilter.toUpperCase()}. Click '➕ Add Banner' above.</div>`;
}

function openNewBannerModal() {
  storefrontBanners.push({
    id: "b-" + Date.now(),
    type: currentBannerFilter,
    title:
      currentBannerFilter === "grid"
        ? "Spotlight Delicacy"
        : "New Special Banner",
    sub:
      currentBannerFilter === "grid"
        ? "₹15 Offer"
        : "Freshly prepared for your desk",
    image: "",
    action: currentBannerFilter === "grid" ? "product" : "explore",
    productId: "",
    category: "snacks",
    dietary: "veg",
    icon: "✨",
    url: "",
  });
  renderBannersAdminUI();
  showToast(
    `New ${currentBannerFilter} banner added! Select a product & save.`,
  );
}

function deleteStorefrontBanner(index) {
  if (!confirm("Delete this banner?")) return;
  storefrontBanners.splice(index, 1);
  renderBannersAdminUI();
  showToast("Banner deleted successfully!");
}

async function saveAllBannersConfig() {
  storefrontBanners.forEach((b, index) => {
    const titleEl = document.getElementById(`banner-title-${index}`);
    const subEl = document.getElementById(`banner-sub-${index}`);
    const imgEl = document.getElementById(`banner-img-${index}`);
    const urlEl = document.getElementById(`banner-url-${index}`);
    const actionEl = document.getElementById(`banner-action-${index}`);
    const prodEl = document.getElementById(`banner-prod-${index}`);
    const catEl = document.getElementById(`banner-cat-${index}`);
    const dietEl = document.getElementById(`banner-diet-${index}`);

    if (titleEl) b.title = titleEl.value.trim();
    if (subEl) b.sub = subEl.value.trim();
    if (imgEl) b.image = imgEl.value.trim();
    if (urlEl) b.url = urlEl.value.trim();
    if (actionEl) b.action = actionEl.value;
    if (prodEl) {
      b.productId = prodEl.value;
      b.target = prodEl.value || b.url || b.title;
    }
    if (catEl) b.category = catEl.value;
    if (dietEl) b.dietary = dietEl.value;
  });

  try {
    await db.collection("settings").doc("storefront_banners_v2").set({
      banners: storefrontBanners,
      updated_at: new Date().toISOString(),
    });
    showToast("All storefront banners & 3-grid spotlights published! 🚀");
  } catch (e) {
    showToast("Failed to publish banners.", "danger");
  }
}

async function publishSocialPostToAllPages() {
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

  let targets = [];
  if (fb) targets.push("Facebook");
  if (insta) targets.push("Instagram");
  if (x) targets.push("X (Twitter)");
  if (linkedin) targets.push("LinkedIn");

  try {
    await db.collection("social_posts_rows").add({
      text,
      img,
      targets,
      created_at: new Date().toISOString(),
    });
    showToast(`Post successfully pushed to: ${targets.join(", ")}! 🚀`);
    document.getElementById("social-post-text").value = "";
    document.getElementById("social-post-img").value = "";
  } catch (e) {
    showToast("Failed to broadcast post.", "danger");
  }
}

// ================= CENTRALIZED LANDING & BRANDING ASSETS CONFIG =================
const DEFAULT_LANDING_ASSETS = {
  logo: "images/logo.png",
  divineIcon: "images/floting_icon.png",
  heroBanner: "images/model.jpg",
  landingImages: {
    item8: "images/8.jpg",
    item9: "images/9.jpg",
    item10: "images/10.jpg",
    item11: "images/11.jpg",
    item12: "images/12.jpg",
    item13: "images/13.jpg",
    staff1: "images/40882.jpg",
    staff2: "images/40883.jpg",
    staff3: "images/40884.jpg",
  },
};

let activeLandingAssets = { ...DEFAULT_LANDING_ASSETS };

async function loadLandingAssets() {
  try {
    if (typeof db !== "undefined" && db) {
      const doc = await db
        .collection("settings_rows")
        .doc("landing_assets_v1")
        .get();
      if (doc.exists && doc.data().assets) {
        activeLandingAssets = {
          ...DEFAULT_LANDING_ASSETS,
          ...doc.data().assets,
        };
      }
    }
  } catch (e) {
    console.warn("Using local fallback branding assets:", e);
  }
  applyLandingAssetsToDOM();
}

function applyLandingAssetsToDOM() {
  document.querySelectorAll("[data-asset-img]").forEach((el) => {
    const key = el.getAttribute("data-asset-img");
    const url = getAssetUrl(key);
    if (url) {
      if (el.tagName === "IMG") el.src = url;
      else el.style.backgroundImage = `url('${url}')`;
    }
  });
}

function getAssetUrl(key) {
  if (key.includes(".")) {
    const parts = key.split(".");
    let val = activeLandingAssets;
    for (const p of parts) {
      val = val ? val[p] : null;
    }
    return val || DEFAULT_LANDING_ASSETS[parts[0]] || "";
  }
  return activeLandingAssets[key] || DEFAULT_LANDING_ASSETS[key] || "";
}

// ================= DOM LISTENERS =================

// Social Tab listeners (Now includes landing)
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
    // New Landing Tab logic added here
    document
      .getElementById("socialsub-landing")
      ?.classList.toggle("hidden", b.dataset.tab !== "landing");

    if (b.dataset.tab === "banners") renderBannersAdminUI();
  });
});

// Initialization
window.addEventListener("DOMContentLoaded", () => {
  loadLandingAssets();
});

if (typeof db !== "undefined" && db) {
  db.collection("settings_rows")
    .doc("whatsapp_templates_v2")
    .get()
    .then((doc) => {
      if (doc.exists && doc.data().templates) {
        whatsAppTemplates = doc.data().templates;
        renderWhatsAppTemplatesUI();
      }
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
