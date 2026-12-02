// ============================================================================
// TASTEA ADMIN HUB: 2-LIVE-KITCHEN.JS (CLEAN LIVE ORDERS & CHEF WHATSAPP)
// ============================================================================
window.activeLiveOrderStageFilter = window.activeLiveOrderStageFilter || "ALL";
var activeLiveOrderStageFilter = window.activeLiveOrderStageFilter;

const CHEF_WHATSAPP_NUMBERS = [
  { label: "Chef 1 (9629511751)", phone: "9629511751" },
  { label: "Chef 2 (8754991879)", phone: "8754991879" },
];

function getTodayDateKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
window.getTodayDateKey = getTodayDateKey;

function isOrderToday(ord) {
  if (!ord) return false;
  const todayStr = getTodayDateKey();
  if (ord.delivery_date) {
    return String(ord.delivery_date).trim() === todayStr;
  }
  const createdStr = String(ord.created_at || ord.date || "");
  if (createdStr.startsWith(todayStr)) return true;
  const d = new Date(createdStr);
  if (!isNaN(d.getTime())) {
    const dStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return dStr === todayStr;
  }
  return true;
}
window.isOrderToday = isOrderToday;

// Disabled Kitchen Hub stub (keeps legacy references error-free)
async function renderKitchenHub() {
  return;
}
window.renderKitchenHub = renderKitchenHub;

// ============================================================================
// 1. LOAD ORDERS & FIRESTORE ACTIONS
// ============================================================================
async function loadOrdersForHistory() {
  try {
    const snap = await db.collection("orders_rows").get();

    firebaseOrdersCache = [];
    snap.forEach((doc) =>
      firebaseOrdersCache.push({
        id: doc.id,
        _collection: "orders_rows",
        ...doc.data(),
      }),
    );
    firebaseOrdersCache.sort(
      (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0),
    );
    window.firebaseOrdersCache = firebaseOrdersCache;

    if (typeof window.renderLiveOrdersTable === "function")
      window.renderLiveOrdersTable();
    if (typeof window.loadCustomersCRM === "function")
      window.loadCustomersCRM();
    if (typeof window.renderDashboards === "function")
      window.renderDashboards();
  } catch (e) {
    console.error("Error loading orders:", e);
  }
}
window.loadOrdersForHistory = loadOrdersForHistory;

function getCombinedTodaysOrders() {
  const seenIds = new Set();
  const list = [];

  (window.firebaseOrdersCache || []).forEach((o) => {
    if (!o || !isOrderToday(o)) return;
    const idStr = String(o.id || "");
    if (idStr && seenIds.has(idStr)) return;
    if (idStr) seenIds.add(idStr);
    list.push({ ...o, _collection: o._collection || "orders_rows" });
  });

  const isSub = (o) =>
    String(o.order_source || "").toUpperCase() === "SUBSCRIPTION" ||
    String(o.id || "").startsWith("SUB_");

  // Assign stable daily token numbers: subscriptions first (#1, #2), then regular orders chronologically (#3, #4...)
  list.sort((a, b) => {
    const subA = isSub(a) ? 0 : 1;
    const subB = isSub(b) ? 0 : 1;
    if (subA !== subB) return subA - subB;
    return new Date(a.created_at || 0) - new Date(b.created_at || 0);
  });

  list.forEach((ord, idx) => {
    ord._tokenNo = idx + 1;
  });

  // Return latest token on top (#4, #3, #2, #1)
  return list.reverse();
}
async function pushOrderToFirestore(ord) {
  if (!ord || !ord.id) return;
  const colName = ord._collection || "orders_rows";
  try {
    const payload = {
      kitchen_status: ord.kitchen_status || "PREPARATION",
      kitchen_prepared: ord.kitchen_prepared || false,
    };
    if (ord.tracking_url !== undefined) {
      payload.tracking_url = ord.tracking_url;
    }
    await db
      .collection(colName)
      .doc(String(ord.id))
      .set(payload, { merge: true });
  } catch (e) {
    console.error("Error updating order stage:", e);
  }
}
window.pushOrderToFirestore = pushOrderToFirestore;

window.deleteOrderFromDatabase = async function (
  orderId,
  colName = "orders_rows",
) {
  if (!confirm("Delete this order permanently?")) return;
  try {
    await db.collection(colName).doc(String(orderId)).delete();
    firebaseOrdersCache = (firebaseOrdersCache || []).filter(
      (o) => String(o.id) !== String(orderId),
    );
    window.firebaseOrdersCache = firebaseOrdersCache;
    window.renderLiveOrdersTable();
    showToast("Order deleted!");
  } catch (e) {
    showToast("Failed to delete order.", "danger");
  }
};

window.cycleOrderKitchenStatus = async function (orderId, nextStage) {
  const ord = (window.firebaseOrdersCache || []).find(
    (o) => String(o.id) === String(orderId),
  );
  if (!ord) return;

  if (nextStage === "DISPATCHED") {
    const link = prompt(
      "🛵 Paste Rapido Tracking Link (Optional — leave blank if none):",
      ord.tracking_url || "",
    );
    if (link === null) return;
    ord.tracking_url = link.trim();
  }

  ord.kitchen_status = nextStage;
  ord.kitchen_prepared = nextStage !== "PREPARATION";
  await pushOrderToFirestore(ord);
  showToast(`Order #${String(orderId).slice(-5)} moved to ${nextStage}!`);
  await renderUnifiedAdminSystem();
};

// ============================================================================
// 2. LIVE ORDERS MANIFEST TABLE & CHEF WHATSAPP JOB ORDER
// ============================================================================
window.setLiveOrderStageFilter = function (stage, btn) {
  activeLiveOrderStageFilter = stage;
  if (btn && btn.parentElement) {
    btn.parentElement
      .querySelectorAll(".filter-btn")
      .forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
  }
  renderLiveOrdersTable();
};

function formatShortOrderItemChip(item) {
  const raw = String(item.name || item.title || "Item").trim();
  const lower = raw.toLowerCase();
  const qty = Number(item.qty || item.quantity || 1);

  if (lower.includes("pulses") || lower.includes("sundal")) {
    return `🫘 ${qty} Pulses`;
  }
  if (
    lower.includes("tea") &&
    (lower.includes("morning") ||
      lower.includes("evening") ||
      lower.includes("pass") ||
      lower.includes("snacks"))
  ) {
    return `☕ ${qty} Tea`;
  }
  if (lower.includes("coffee")) {
    return `☕ ${qty} Coffee`;
  }
  return `🍲 ${qty} × ${raw}`;
}

window.copyOrderForRapido = function (orderId) {
  const ord = (window.firebaseOrdersCache || []).find(
    (o) => String(o.id) === String(orderId),
  );
  if (!ord) return;

  const name = ord.guestName || ord.customer_name || "Customer";
  const phone = ord.phone || ord.customer_phone || "N/A";
  const bldg = ord.buildingName || ord.building_name || "Office";
  const floor = ord.floorBlock ? `, ${ord.floorBlock}` : "";
  const slot =
    ord.deliveryTime || ord.delivery_time_interval || ord.slotTime || "";

  const text = `Drop: ${bldg}${floor}\nReceiver: ${name} (${phone})\nSlot: ${slot}`;
  navigator.clipboard.writeText(text).then(() => {
    if (typeof showToast === "function")
      showToast("📋 Copied! Paste in Rapido app.");
  });
};

window.sendOrderToChefWhatsApp = function (orderId, chefPhone) {
  const ord = (window.firebaseOrdersCache || []).find(
    (o) => String(o.id) === String(orderId),
  );
  if (!ord) return;

  const cleanChef = String(chefPhone || "")
    .replace(/\D/g, "")
    .slice(-10);
  if (cleanChef.length !== 10) return;

  const bldgName = ord.buildingName || ord.building_name || "Office";
  const floorTxt = ord.floorBlock ? ` (${ord.floorBlock})` : "";
  const slotStr =
    ord.deliveryTime ||
    ord.delivery_time_interval ||
    ord.slotTime ||
    "Standard";
  const custName = ord.guestName || ord.customer_name || "Customer";
  const custPhone = String(ord.phone || ord.customer_phone || "")
    .replace(/\D/g, "")
    .slice(-10);

  const itemsArr = Array.isArray(ord.items_json)
    ? ord.items_json
    : Array.isArray(ord.items)
      ? ord.items
      : [];
  const itemsText =
    itemsArr
      .map(
        (i) =>
          `• *${i.name || i.title || "Item"}* × ${i.qty || i.quantity || 1}`,
      )
      .join("\n") || "• Standard Order";

  const msg =
    `*🔥 TASTEA JOB ORDER*\n` +
    `--------------------------------\n` +
    `⏰ *Delivery Slot:* ${slotStr}\n` +
    `🏢 *Building:* ${bldgName}${floorTxt}\n` +
    `👤 *Customer:* ${custName}${custPhone ? ` (${custPhone})` : ""}\n` +
    `--------------------------------\n` +
    `*🍲 ITEMS TO PREPARE:*\n${itemsText}\n` +
    `--------------------------------\n` +
    `ID: #${String(ord.id).slice(-5).toUpperCase()}`;

  window.open(
    `https://api.whatsapp.com/send?phone=91${cleanChef}&text=${encodeURIComponent(msg)}`,
    "_blank",
  );
};

window.openLiveOrderDetailModal = function (orderId) {
  const ord = (window.firebaseOrdersCache || []).find(
    (o) => String(o.id) === String(orderId),
  );
  if (!ord) return;

  const modal = document.getElementById("detail-modal");
  const titleEl = document.getElementById("modal-title");
  const bodyEl = document.getElementById("modal-body");
  if (!modal || !titleEl || !bodyEl) return;

  const cleanPh = String(
    ord.phone || ord.customer_phone || ord.mobile || ord.userPhone || "",
  )
    .replace(/\D/g, "")
    .slice(-10);
  const matchedCust = (window.cachedCustomers || []).find(
    (c) =>
      String(c.phone || c.mobile || "")
        .replace(/\D/g, "")
        .slice(-10) === cleanPh && cleanPh.length === 10,
  );
  const custName =
    (matchedCust &&
      (matchedCust.customer_name ||
        matchedCust.name ||
        matchedCust.fullName)) ||
    ord.guestName ||
    ord.customer_name ||
    "Customer";
  const phone = ord.phone || ord.customer_phone || cleanPh || "";
  const bldgName = ord.buildingName || ord.building_name || "Office";
  const floorTxt = ord.floorBlock ? ` (${ord.floorBlock})` : "";
  const slotStr =
    ord.deliveryTime ||
    ord.delivery_time_interval ||
    ord.slotTime ||
    "10:00 - 10:30 AM";
  const deliveryDate = ord.delivery_date || getTodayDateKey();
  const bookedStr = ord.created_at
    ? new Date(ord.created_at).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Today";

  const itemsArr = Array.isArray(ord.items_json)
    ? ord.items_json
    : Array.isArray(ord.items)
      ? ord.items
      : [];
  const itemsHtml =
    itemsArr
      .map(
        (i) =>
          `<div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px dashed rgba(148,163,184,0.2);">
          <span>${i.name || i.title} <strong>×${i.qty || i.quantity || 1}</strong></span>
          <strong style="color:#fbbf24;">₹${Number(i.price || 0) * Number(i.qty || i.quantity || 1)}</strong>
        </div>`,
      )
      .join("") || "<div>No items listed</div>";

  const amt = Number(ord.total_amount || 0);
  const delFee = Number(ord.delivery_charges || ord.delivery_charge || 0);
  const payStatus = String(ord.payment_status || "Pending").toUpperCase();
  const payMode = String(ord.payment_mode || "UPI").toUpperCase();
  const colName = ord._collection || "orders_rows";

  const chefBtnsHtml = CHEF_WHATSAPP_NUMBERS.map(
    (ch) =>
      `<button type="button" class="btn" style="flex:1; background:#10b981; color:#060913; font-weight:900; font-size:11.5px;" onclick="sendOrderToChefWhatsApp('${ord.id}', '${ch.phone}')">👨‍🍳 ${ch.label}</button>`,
  ).join("");

  titleEl.innerText = `📋 Job Order (#${String(ord.id).slice(-5).toUpperCase()})`;
  bodyEl.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:12px;">
      <div style="background:rgba(16,185,129,0.1); border:1.5px solid #10b981; padding:10px; border-radius:12px;">
        <div style="font-size:10.5px; color:#34d399; font-weight:900; margin-bottom:6px; text-transform:uppercase;">👨‍🍳 Send Job Order to Chef (WhatsApp)</div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">${chefBtnsHtml}</div>
      </div>

      <div style="background:var(--bg-main); padding:12px; border-radius:12px; border:1px solid var(--border); display:grid; grid-template-columns:1fr 1fr; gap:8px;">
        <div><span style="font-size:10px; color:var(--text-muted); display:block;">🏢 BUILDING</span><strong style="color:#fbbf24;">${bldgName}${floorTxt}</strong></div>
        <div><span style="font-size:10px; color:var(--text-muted); display:block;">👤 CUSTOMER</span><strong>${custName}</strong>${cleanPh ? `<div style="font-size:11px; color:#38bdf8;">📞 ${cleanPh}</div>` : ""}</div>
        <div><span style="font-size:10px; color:var(--text-muted); display:block;">⏰ DELIVERY SLOT</span><strong>${deliveryDate} • ${slotStr}</strong></div>
        <div><span style="font-size:10px; color:var(--text-muted); display:block;">🕒 BOOKED AT</span><strong>${bookedStr}</strong></div>
        <div><span style="font-size:10px; color:var(--text-muted); display:block;">💳 PAYMENT</span><strong style="color:#34d399;">${payStatus} (${payMode})</strong></div>
        <div><span style="font-size:10px; color:var(--text-muted); display:block;">💰 TOTAL</span><strong style="color:#fbbf24; font-size:15px;">₹${amt.toLocaleString("en-IN")}</strong> <span style="font-size:10px; color:var(--text-muted);">(Del: ₹${delFee})</span></div>
      </div>

      ${
        phone
          ? `<div style="display:flex; gap:8px;">
              <a href="tel:${phone}" class="btn" style="flex:1; text-align:center; text-decoration:none; background:#38bdf8; color:#060913;">📞 Call ${phone}</a>
              <a href="https://wa.me/91${String(phone).replace(/\D/g, "").slice(-10)}" target="_blank" class="btn" style="flex:1; text-align:center; text-decoration:none; background:#22c55e; color:#060913;">💬 Customer WA</a>
            </div>`
          : ""
      }

      <button type="button" class="btn" style="width:100%; background:#f59e0b; color:#060913; font-weight:900;" onclick="copyOrderForRapido('${ord.id}')">📋 Copy Drop Details for Rapido</button>

      <div style="background:var(--bg-main); padding:12px; border-radius:12px; border:1px solid var(--border);">
        <div style="font-size:10.5px; color:var(--text-muted); font-weight:800; margin-bottom:6px; text-transform:uppercase;">🍲 Full Item Breakdown</div>
        ${itemsHtml}
      </div>

      <div style="display:flex; gap:8px; padding-top:6px;">
        <button type="button" class="btn" style="flex:1; background:#38bdf8; color:#060913;" onclick="closeDetailModal(); openUniversalThermalBillModal('${ord.id}')">🖨️ Print Bill</button>
        <button type="button" class="btn btn-danger" style="flex:1;" onclick="closeDetailModal(); deleteOrderFromDatabase('${ord.id}', '${colName}')">🗑️ Delete Order</button>
      </div>
    </div>
  `;

  modal.style.display = "flex";
};

window.renderLiveOrdersTable = function () {
  const todaysOrders = getCombinedTodaysOrders();
  updateTopLiveMetrics(todaysOrders);

  const tbody = document.getElementById("orders-tbody");
  if (!tbody) return;

  const filteredOrders = todaysOrders.filter((ord) => {
    if (activeLiveOrderStageFilter === "ALL") return true;
    const kStage = String(ord.kitchen_status || "PREPARATION").toUpperCase();
    return kStage === activeLiveOrderStageFilter;
  });

  let html = "";
  filteredOrders.forEach((ord) => {
    const bldgName = ord.buildingName || ord.building_name || "Office";
    const floorTxt = ord.floorBlock ? ` (${ord.floorBlock})` : "";
    const cleanPh = String(
      ord.phone || ord.customer_phone || ord.mobile || ord.userPhone || "",
    )
      .replace(/\D/g, "")
      .slice(-10);
    const matchedCust = (window.cachedCustomers || []).find(
      (c) =>
        String(c.phone || c.mobile || "")
          .replace(/\D/g, "")
          .slice(-10) === cleanPh && cleanPh.length === 10,
    );
    const regUserName =
      (matchedCust &&
        (matchedCust.customer_name ||
          matchedCust.name ||
          matchedCust.fullName)) ||
      ord.guestName ||
      ord.customer_name ||
      ord.customerName ||
      "";
    const userBadgeHtml = regUserName
      ? `<div style="font-size:12px; color:#38bdf8; font-weight:700; margin-top:3px;">👤 ${regUserName}${cleanPh ? ` <span style="color:var(--text-muted); font-weight:600;">(${cleanPh})</span>` : ""}</div>`
      : cleanPh
        ? `<div style="font-size:11.5px; color:var(--text-muted); margin-top:3px;">📞 ${cleanPh}</div>`
        : "";

    const deliveryTimeStr =
      ord.deliveryTime ||
      ord.delivery_time_interval ||
      ord.slotTime ||
      "10:00 - 10:30 AM";
    const amt = Number(ord.total_amount || 0);

    const payStatusRaw = String(ord.payment_status || "Pending").toLowerCase();
    const isOrderPaid =
      payStatusRaw === "paid" ||
      payStatusRaw === "settled" ||
      payStatusRaw === "completed";
    const payModeTxt = String(ord.payment_mode || "UPI");
    const payBadgeHtml = isOrderPaid
      ? `<div style="margin-top:4px;"><span style="background:rgba(16,185,129,0.2); color:#34d399; border:1px solid #10b981; padding:2px 7px; border-radius:6px; font-size:10px; font-weight:900;">✅ PAID (${payModeTxt})</span></div>`
      : `<div style="margin-top:4px; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
           <span style="background:rgba(248,113,113,0.2); color:#f87171; border:1px solid #ef4444; padding:2px 7px; border-radius:6px; font-size:10px; font-weight:900;">⏳ ${payModeTxt.toUpperCase()} (DUE)</span>
           <button type="button" onclick="markOrderPaidFromLiveTable('${ord.id}')" style="background:#10b981; color:#060913; border:none; padding:3px 8px; border-radius:6px; font-size:10px; font-weight:900; cursor:pointer;">✅ Mark Paid</button>
         </div>`;

    const itemsArr = Array.isArray(ord.items_json)
      ? ord.items_json
      : Array.isArray(ord.items)
        ? ord.items
        : [];
    const chipsHtml =
      itemsArr
        .map(
          (i) =>
            `<span style="display:inline-block; background:rgba(245,158,11,0.14); border:1px solid rgba(245,158,11,0.4); color:#fde68a; padding:4px 9px; border-radius:8px; font-size:12px; font-weight:900; margin:2px 4px 2px 0;">${formatShortOrderItemChip(i)}</span>`,
        )
        .join("") || `<span style="color:#94a3b8;">Items</span>`;

    const src = String(ord.order_source || "SCHEDULED").toUpperCase();
    const sourceBadge =
      src === "SUBSCRIPTION" || String(ord.id || "").startsWith("SUB_")
        ? `<span class="pill" style="background:#a855f720; color:#c084fc; font-size:9.5px; padding:2px 6px;">🔄 SUB</span>`
        : `<span class="pill" style="background:#f59e0b20; color:#fbbf24; font-size:9.5px; padding:2px 6px;">📅 TODAY</span>`;

    const kStage = String(ord.kitchen_status || "PREPARATION").toUpperCase();
    let stageBadge = "";
    if (kStage === "PREPARATION") {
      stageBadge = `<button onclick="cycleOrderKitchenStatus('${ord.id}', 'PREPARED')" style="background:rgba(245, 158, 11, 0.18); color:#fbbf24; border:1.5px solid #f59e0b; font-size:11px; padding:7px 12px; border-radius:9px; cursor:pointer; font-weight:900;">🔥 1. IN PREP</button>`;
    } else if (kStage === "PREPARED") {
      stageBadge = `<button onclick="cycleOrderKitchenStatus('${ord.id}', 'DISPATCHED')" style="background:rgba(59, 130, 246, 0.18); color:#60a5fa; border:1.5px solid #3b82f6; font-size:11px; padding:7px 12px; border-radius:9px; cursor:pointer; font-weight:900;">✅ 2. READY</button>`;
    } else if (kStage === "DISPATCHED") {
      stageBadge = `<button onclick="cycleOrderKitchenStatus('${ord.id}', 'DELIVERED')" style="background:rgba(168, 85, 247, 0.18); color:#c084fc; border:1.5px solid #a855f7; font-size:11px; padding:7px 12px; border-radius:9px; cursor:pointer; font-weight:900;">🚚 3. DISPATCHED</button>`;
    } else {
      stageBadge = `<span style="background:rgba(34, 197, 94, 0.15); color:#4ade80; border:1px solid rgba(34, 197, 94, 0.3); font-size:11px; padding:7px 12px; border-radius:9px; font-weight:900; display:inline-block;">📦 DELIVERED ✓</span>`;
    }

    html += `
      <tr>
        <td>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <strong style="color:var(--accent); font-size:13px;">⏰ ${deliveryTimeStr}</strong>
            <div>${sourceBadge}</div>
          </div>
        </td>
        <td>
          <strong style="color:#f8fafc; font-size:13.5px;">🏢 ${bldgName}${floorTxt}</strong>
          ${userBadgeHtml}
        </td>
        <td style="white-space:normal;">
          <div style="margin-bottom:6px;">${chipsHtml}</div>
        </td>
        <td>
          <strong style="color:var(--accent); font-weight:900; font-size:15px;">₹${amt.toLocaleString("en-IN")}</strong>
          ${payBadgeHtml}
        </td>
        <td>
          <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            ${stageBadge}
            <button type="button" onclick="openLiveOrderDetailModal('${ord.id}')" class="btn" style="background:var(--surface-hover); color:#f8fafc; border:1px solid var(--border); padding:7px 11px; font-size:11px; font-weight:800;">👁️ View</button>
            <button type="button" onclick="openUniversalThermalBillModal('${ord.id}')" class="btn" style="background:#38bdf8; color:#060913; padding:7px 11px; font-size:11px; font-weight:900;">🖨️ Bill</button>
          </div>
        </td>
      </tr>
    `;
  });

  tbody.innerHTML =
    html ||
    `<tr><td colspan="5" style="text-align:center; padding:20px; color:var(--text-muted);">No orders in "${activeLiveOrderStageFilter}" stage for today.</td></tr>`;
};

function updateTopLiveMetrics(todaysOrders) {
  let todayRev = 0;
  todaysOrders.forEach((o) => {
    todayRev += Number(o.total_amount || 0);
  });
  const todayOrdersCount = todaysOrders.length;
  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.innerText = val;
  };
  setTxt("stat-today-rev", "₹" + todayRev.toLocaleString("en-IN"));
  setTxt("stat-today-orders", todayOrdersCount);
}

async function renderUnifiedAdminSystem() {
  if (typeof window.renderLiveOrdersTable === "function") {
    window.renderLiveOrdersTable();
  }
  if (typeof renderDashboards === "function") {
    renderDashboards();
  }
  if (typeof renderMasterLedger === "function") {
    renderMasterLedger();
  }
}
window.renderUnifiedAdminSystem = renderUnifiedAdminSystem;

// ============================================================================
// 3. REAL-TIME FIRESTORE LISTENER & AUDIO / NTFY / FCM ALERTS
// ============================================================================
window.tasteaSharedAudioCtx = null;

function ensureAudioContextReady() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!window.tasteaSharedAudioCtx) {
      window.tasteaSharedAudioCtx = new AudioCtx();
    }
    if (window.tasteaSharedAudioCtx.state === "suspended") {
      window.tasteaSharedAudioCtx.resume().catch(() => {});
    }
    return window.tasteaSharedAudioCtx;
  } catch (e) {
    return null;
  }
}

["touchstart", "click", "keydown"].forEach((evtName) => {
  document.addEventListener(
    evtName,
    function autoUnlockHandler() {
      ensureAudioContextReady();
    },
    { passive: true },
  );
});

window.unlockKitchenAudio = function () {
  ensureAudioContextReady();
  const banner = document.getElementById("kitchen-audio-banner");
  if (banner) banner.remove();
};

window.tasteaOrderRingtoneUrl = window.tasteaOrderRingtoneUrl || "";

function playKitchenAlertChime() {
  try {
    if (window.tasteaOrderRingtoneUrl) {
      const audio = new Audio(window.tasteaOrderRingtoneUrl);
      audio.play().catch(() => {});
    }

    const ctx = ensureAudioContextReady();
    if (!ctx) return;
    const now = ctx.currentTime;

    const playSingleRingPattern = (offsetSec) => {
      const notes = [
        { freq: 987.77, start: 0.0, dur: 0.14 },
        { freq: 1318.51, start: 0.15, dur: 0.14 },
        { freq: 1567.98, start: 0.3, dur: 0.28 },
      ];
      notes.forEach((n) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(n.freq, now + offsetSec + n.start);
        gain.gain.setValueAtTime(0.001, now + offsetSec + n.start);
        gain.gain.linearRampToValueAtTime(
          0.32,
          now + offsetSec + n.start + 0.02,
        );
        gain.gain.exponentialRampToValueAtTime(
          0.001,
          now + offsetSec + n.start + n.dur,
        );
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offsetSec + n.start);
        osc.stop(now + offsetSec + n.start + n.dur + 0.02);
      });
    };

    playSingleRingPattern(0);
    playSingleRingPattern(1.1);
    playSingleRingPattern(2.2);

    if (navigator.vibrate) {
      navigator.vibrate([250, 150, 250, 150, 350]);
    }
  } catch (e) {
    console.warn("Ringtone alert notice:", e);
  }
}

function resolveNtfyUserName(ord = {}) {
  const cleanPh = String(
    ord.phone || ord.customer_phone || ord.mobile || ord.userPhone || "",
  )
    .replace(/\D/g, "")
    .slice(-10);
  const matchedCust = (window.cachedCustomers || []).find(
    (c) =>
      String(c.phone || c.mobile || "")
        .replace(/\D/g, "")
        .slice(-10) === cleanPh && cleanPh.length === 10,
  );
  return (
    (matchedCust &&
      (matchedCust.customer_name ||
        matchedCust.name ||
        matchedCust.fullName)) ||
    ord.customer_name ||
    ord.guestName ||
    ord.customerName ||
    ord.name ||
    "Customer"
  );
}

let isInitialOrdersSnapshot = true;
if (typeof db !== "undefined" && db.collection) {
  db.collection("orders_rows").onSnapshot((snapshot) => {
    let newestOrder = null;
    snapshot.docChanges().forEach((change) => {
      if (change.type === "added") {
        const d = change.doc.data() || {};
        const isAutoSub =
          String(change.doc.id || "").startsWith("SUB_") ||
          String(d.order_source || "").toUpperCase() === "SUBSCRIPTION";
        if (!isAutoSub) newestOrder = { id: change.doc.id, ...d };
      }
    });

    if (!isInitialOrdersSnapshot && newestOrder) {
      playKitchenAlertChime();
      const userNameOnly = resolveNtfyUserName(newestOrder);
      if (typeof window.sendTasteaOrderNtfy === "function") {
        window.sendTasteaOrderNtfy(userNameOnly, userNameOnly, "high");
      }
      if (typeof showToast === "function") {
        showToast("🔔 புது ஆர்டர் வந்துள்ளது! (New Order Received)");
      }
    }
    isInitialOrdersSnapshot = false;

    if (typeof window.loadOrdersForHistory === "function") {
      window.loadOrdersForHistory().catch(() => {});
    }
  });
}

if (typeof firebase !== "undefined" && firebase.messaging) {
  const fcmMessaging = firebase.messaging();
  fcmMessaging.onMessage((payload) => {
    const title =
      payload.notification?.title ||
      payload.data?.title ||
      "🔔 Tastea: புது ஆர்டர் வந்துள்ளது!";
    const body =
      payload.notification?.body ||
      payload.data?.body ||
      "புது ஆர்டர் வந்துள்ளது. Live Orders-ஐ செக் செய்யவும்!";

    if (typeof playKitchenAlertChime === "function") {
      playKitchenAlertChime();
    }
    if (typeof showToast === "function") {
      showToast(`${title} - ${body}`);
    }
    if (
      "Notification" in window &&
      Notification.permission === "granted" &&
      navigator.serviceWorker
    ) {
      navigator.serviceWorker.ready.then((reg) => {
        reg.showNotification(title, {
          body,
          icon: "/images/logo.png",
          badge: "/images/logo.png",
          tag: "tastea-new-order",
          renotify: true,
        });
      });
    }
  });
}

// ============================================================================
// 4. MARK PAID FROM LIVE ORDERS TABLE
// ============================================================================
window.markOrderPaidFromLiveTable = async function (orderId) {
  const ord = (window.firebaseOrdersCache || []).find(
    (o) => String(o.id) === String(orderId),
  );
  if (!ord) return;

  const amt = Number(ord.total_amount || 0);
  const bldg = ord.buildingName || ord.building_name || "Office";
  if (!confirm(`Confirm Razorpay payment received for ${bldg} (₹${amt})?`)) {
    return;
  }

  try {
    const colName = ord._collection || "orders_rows";
    const nowIso = new Date().toISOString();

    await db
      .collection(colName)
      .doc(String(ord.id))
      .set(
        {
          payment_status: "paid",
          payment_mode: ord.payment_mode || "Online (Razorpay)",
          payment_settled: true,
          settled_at: nowIso,
        },
        { merge: true },
      );

    ord.payment_status = "paid";

    const cleanPh = String(ord.phone || ord.customer_phone || "")
      .replace(/\D/g, "")
      .slice(-10);
    if (cleanPh.length === 10) {
      const custRef = db.collection("customers_rows").doc(cleanPh);
      const custSnap = await custRef.get();
      if (custSnap.exists) {
        const curDue = Number(custSnap.data()?.outstanding || 0);
        const nextDue = Math.max(0, curDue - amt);
        await custRef.set(
          {
            outstanding: nextDue,
            last_due_cleared_at: nowIso,
            updated_at: nowIso,
          },
          { merge: true },
        );
      }
    }

    if (typeof showToast === "function") {
      showToast(`✅ ${bldg} (₹${amt}) Paid என அப்டேட் ஆனது!`);
    }
    await window.loadOrdersForHistory();
  } catch (e) {
    console.error("Mark paid error:", e);
    if (typeof showToast === "function") {
      showToast("Failed to mark order paid.", "danger");
    }
  }
};
