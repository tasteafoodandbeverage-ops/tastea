// ============================================================================
// PRIORITY 2: LIVE ORDERS & UNIFIED CLOUD KITCHEN COMMAND CENTER (09:00 AM - 07:00 PM)
// ============================================================================
window.activeLiveOrderStageFilter = window.activeLiveOrderStageFilter || "ALL";
var activeLiveOrderStageFilter = window.activeLiveOrderStageFilter;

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

// ============================================================================
// 1. LOAD ORDERS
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

  return list;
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
    if (typeof renderKitchenHub === "function") renderKitchenHub();
    showToast("Order deleted!");
  } catch (e) {
    showToast("Failed to delete order.", "danger");
  }
};

// ============================================================================
// 2. SLOT TIMING, 30-MIN DISPATCH LEAD & URGENCY CALCULATOR
// ============================================================================
function parseSlotTimingDetails(slotStr) {
  const clean = String(slotStr || "10:00 - 10:30 AM")
    .trim()
    .toUpperCase();
  const periodMatch = clean.match(/(AM|PM)/i);
  const fallbackPeriod = periodMatch ? periodMatch[1].toUpperCase() : "AM";

  const startMatch = clean.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!startMatch) {
    return {
      slotLabel: clean,
      startMins: 600,
      dispatchMins: 570,
      dispatchTimeStr: "09:30 AM",
    };
  }

  let hr = parseInt(startMatch[1], 10);
  const min = parseInt(startMatch[2], 10) || 0;
  let mer = startMatch[3] ? startMatch[3].toUpperCase() : fallbackPeriod;

  if (!startMatch[3] && fallbackPeriod === "PM" && hr >= 9 && hr <= 11) {
    mer = "AM";
  }

  if (mer === "PM" && hr < 12) hr += 12;
  if (mer === "AM" && hr === 12) hr = 0;

  const startMins = hr * 60 + min;
  const dispatchMins = Math.max(0, startMins - 30);

  const formatMins = (m) => {
    let h = Math.floor(m / 60);
    const mn = m % 60;
    const p = h >= 12 ? "PM" : "AM";
    if (h > 12) h -= 12;
    if (h === 0) h = 12;
    return `${String(h).padStart(2, "0")}:${String(mn).padStart(2, "0")} ${p}`;
  };

  return {
    slotLabel: clean,
    startMins,
    dispatchMins,
    dispatchTimeStr: formatMins(dispatchMins),
  };
}

function getSlotDispatchUrgency(dispatchMins, allSlotOrdersDelivered) {
  if (allSlotOrdersDelivered) {
    return {
      badgeText: "📦 ALL DELIVERED ✓",
      bg: "rgba(34, 197, 94, 0.15)",
      border: "#22c55e",
      color: "#4ade80",
    };
  }

  const now = new Date();
  const currentMins = now.getHours() * 60 + now.getMinutes();
  const diff = dispatchMins - currentMins;

  if (diff < 0) {
    return {
      badgeText: `🔴 DISPATCH OVERDUE (${Math.abs(diff)}m ago)`,
      bg: "rgba(239, 68, 68, 0.22)",
      border: "#f87171",
      color: "#fca5a5",
    };
  } else if (diff <= 20) {
    return {
      badgeText: `🚨 DISPATCH IN ${diff} MINS!`,
      bg: "rgba(245, 158, 11, 0.25)",
      border: "#fbbf24",
      color: "#fde047",
    };
  } else if (diff <= 50) {
    return {
      badgeText: `🟡 PREP NOW (Dispatch in ${diff}m)`,
      bg: "rgba(56, 189, 248, 0.18)",
      border: "#38bdf8",
      color: "#7dd3fc",
    };
  } else {
    const hrs = Math.floor(diff / 60);
    const mins = diff % 60;
    return {
      badgeText: `🟢 Dispatch in ${hrs > 0 ? hrs + "h " : ""}${mins}m`,
      bg: "rgba(16, 185, 129, 0.14)",
      border: "#10b981",
      color: "#34d399",
    };
  }
}

function getBatchFromDeliveryTime(deliveryTimeStr) {
  const { startMins } = parseSlotTimingDetails(deliveryTimeStr);
  if (startMins < 840) {
    return {
      key: "morning",
      name: "Live Kitchen (09:00 AM - 07:00 PM)",
      colorClass: "text-amber-400",
    };
  }
  return {
    key: "evening",
    name: "Live Kitchen (09:00 AM - 07:00 PM)",
    colorClass: "text-orange-400",
  };
}

// ============================================================================
// 3. UNIFIED CONTINUOUS KITCHEN TOKEN DISPLAY SYSTEM (09:00 AM - 07:00 PM)
// ============================================================================
function getShortKitchenItemName(rawName) {
  const clean = String(rawName || "Item").trim();
  const lower = clean.toLowerCase();
  if (lower.includes("pulses") || lower.includes("sundal")) return "🫘 Pulses";
  if (
    lower.includes("tea") &&
    (lower.includes("morning") ||
      lower.includes("evening") ||
      lower.includes("pass") ||
      lower.includes("snacks"))
  ) {
    return "☕ Tea";
  }
  if (lower.includes("coffee")) return "☕ Coffee";
  return clean;
}

async function renderKitchenHub() {
  const kitchenContainer =
    document.querySelector("#orders-subview-kitchen .kitchen-grid") ||
    document.querySelector("#panel-live .kitchen-grid");
  if (!kitchenContainer) return;

  if (typeof syncDatabaseSubscriptionsToOrdersRows === "function") {
    await syncDatabaseSubscriptionsToOrdersRows();
  }

  const todaysOrders = getCombinedTodaysOrders();
  const accent = "#f59e0b";

  const itemStatsMap = {};
  let pendingOrdersCount = 0;
  let readyOrdersCount = 0;
  let dispatchedOrdersCount = 0;
  const slotsMap = {};

  todaysOrders.forEach((ord) => {
    const stage = String(ord.kitchen_status || "PREPARATION").toUpperCase();
    if (stage === "PREPARATION") pendingOrdersCount++;
    else if (stage === "PREPARED") readyOrdersCount++;
    else dispatchedOrdersCount++;

    const itemsArr = Array.isArray(ord.items_json)
      ? ord.items_json
      : Array.isArray(ord.items)
        ? ord.items
        : [];

    if (stage !== "DELIVERED") {
      itemsArr.forEach((it) => {
        const name = getShortKitchenItemName(it.name || it.title || "Item");
        const qty = Number(it.qty || it.quantity || 1);
        if (!itemStatsMap[name]) {
          itemStatsMap[name] = { total: 0, toPrep: 0, ready: 0 };
        }
        itemStatsMap[name].total += qty;
        if (stage === "PREPARATION") itemStatsMap[name].toPrep += qty;
        else itemStatsMap[name].ready += qty;
      });
    }

    const rawSlot = ord.deliveryTime || ord.slotTime || "10:00 - 10:30 AM";
    const slotInfo = parseSlotTimingDetails(rawSlot);
    const sKey = slotInfo.slotLabel;

    if (!slotsMap[sKey]) {
      slotsMap[sKey] = { ...slotInfo, orders: [] };
    }
    slotsMap[sKey].orders.push(ord);
  });

  const itemNames = Object.keys(itemStatsMap);
  const productionSummaryHtml =
    itemNames.length > 0
      ? `<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(130px, 1fr)); gap:8px;">
          ${itemNames
            .map((name) => {
              const st = itemStatsMap[name];
              const allCooked = st.toPrep === 0;
              return `
                <div style="background:var(--bg-main); border:1.5px solid ${allCooked ? "#10b981" : accent}; border-radius:12px; padding:10px; display:flex; justify-content:space-between; align-items:center;">
                  <div>
                    <div style="font-size:13px; font-weight:900; color:#f8fafc;">${name}</div>
                    <div style="font-size:10px; color:${allCooked ? "#34d399" : "#fbbf24"}; font-weight:800; margin-top:2px;">
                      ${allCooked ? "✅ Ready" : `🔥 Cook: ${st.toPrep}`}
                    </div>
                  </div>
                  <strong style="font-size:20px; font-weight:900; color:${allCooked ? "#34d399" : accent};">×${st.total}</strong>
                </div>`;
            })
            .join("")}
        </div>`
      : `<div style="text-align:center; color:#34d399; padding:10px; background:rgba(16,185,129,0.08); border-radius:10px; font-size:12px; font-weight:800;">
          ✅ All active items prepared
        </div>`;

  const sortedSlots = Object.values(slotsMap).sort(
    (a, b) => a.startMins - b.startMins,
  );

  const slotsTimelineHtml =
    sortedSlots.length > 0
      ? sortedSlots
          .map((slotGroup) => {
            const allDelivered = slotGroup.orders.every(
              (o) =>
                String(o.kitchen_status || "").toUpperCase() === "DELIVERED",
            );
            const hasPrepPending = slotGroup.orders.some(
              (o) =>
                String(o.kitchen_status || "PREPARATION").toUpperCase() ===
                "PREPARATION",
            );
            const urgency = getSlotDispatchUrgency(
              slotGroup.dispatchMins,
              allDelivered,
            );
            const safeSlotArg = slotGroup.slotLabel.replace(/'/g, "\\'");

            const slotItemTotals = {};
            slotGroup.orders.forEach((ord) => {
              const itemsArr = Array.isArray(ord.items_json)
                ? ord.items_json
                : Array.isArray(ord.items)
                  ? ord.items
                  : [];
              itemsArr.forEach((i) => {
                const nm = getShortKitchenItemName(i.name || i.title || "Item");
                const q = Number(i.qty || i.quantity || 1);
                slotItemTotals[nm] = (slotItemTotals[nm] || 0) + q;
              });
            });

            const slotItemsBadges = Object.entries(slotItemTotals)
              .map(
                ([nm, count]) => `
                  <span style="display:inline-flex; align-items:center; gap:6px; background:var(--bg-main); border:1px solid var(--border); padding:6px 11px; border-radius:9px; font-size:13px; font-weight:900; color:#f8fafc;">
                    ${nm} <strong style="color:${accent};">×${count}</strong>
                  </span>`,
              )
              .join("");

            return `
              <div style="background:var(--surface-hover); border:1.5px solid ${urgency.border}; border-radius:12px; padding:12px; margin-bottom:10px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                  <div>
                    <strong style="font-size:15px; color:#f8fafc; font-weight:900;">⏰ ${slotGroup.slotLabel}</strong>
                    <span style="font-size:11px; color:#fbbf24; font-weight:800; margin-left:8px;">🚀 ${slotGroup.dispatchTimeStr}</span>
                  </div>
                  <div style="display:flex; align-items:center; gap:8px;">
                    ${
                      hasPrepPending
                        ? `<button type="button" class="btn" style="background:#10b981; color:#060913; padding:6px 12px; font-size:11px; font-weight:900;" onclick="advanceSlotKitchenStage('all', '${safeSlotArg}', 'PREPARED')">✅ Mark Ready</button>`
                        : `<span style="background:${urgency.bg}; color:${urgency.color}; border:1px solid ${urgency.border}; padding:4px 10px; border-radius:999px; font-size:10.5px; font-weight:900;">${urgency.badgeText}</span>`
                    }
                  </div>
                </div>
                <div style="display:flex; flex-wrap:wrap; gap:8px;">${slotItemsBadges}</div>
              </div>`;
          })
          .join("")
      : `<div style="text-align:center; color:var(--text-muted); padding:16px; font-size:12px;">No slots scheduled for today.</div>`;

  kitchenContainer.innerHTML = `
    <div style="grid-column: 1 / -1; width: 100%; background: var(--surface); border: 1.5px solid var(--border); border-radius: 16px; overflow: hidden;">
      <div style="padding: 12px 14px; border-bottom: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <span class="pill" style="background:rgba(245,158,11,0.2); color:#fbbf24; font-size:11px;">🔥 Prep: ${pendingOrdersCount}</span>
          <span class="pill" style="background:rgba(56,189,248,0.2); color:#38bdf8; font-size:11px;">✅ Ready: ${readyOrdersCount}</span>
          <span class="pill active" style="font-size:11px;">🚚 Done: ${dispatchedOrdersCount}</span>
        </div>
        <div style="display:flex; gap:6px;">
          <button type="button" class="btn" style="background:#f59e0b; color:#060913; padding:7px 12px; font-size:11px; font-weight:900;" onclick="dispatchKitchenWorkOrder('all')">🖨️ KOT</button>
          <button type="button" class="btn" style="background:#10b981; color:#060913; padding:7px 12px; font-size:11px; font-weight:900;" onclick="advanceEntireBatchStage('all', 'PREPARED')">✅ All Ready</button>
        </div>
      </div>

      <div style="padding: 12px 14px; border-bottom: 1px solid var(--border);">
        ${productionSummaryHtml}
      </div>

      <div style="padding: 12px 14px;">
        ${slotsTimelineHtml}
      </div>
    </div>
  `;
}
window.renderKitchenHub = renderKitchenHub;

// ============================================================================
// 4. ACTUAL ITEMIZED KITCHEN WORK ORDER (KOT) PRINT & WHATSAPP DISPATCHER
// ============================================================================
window.dispatchKitchenWorkOrder = function () {
  const batchTitle = "LIVE KITCHEN (09:00 AM - 07:00 PM)";

  const todaysOrders = getCombinedTodaysOrders().filter(
    (ord) => String(ord.kitchen_status || "").toUpperCase() !== "DELIVERED",
  );

  const itemTotals = {};
  const slotLines = [];

  todaysOrders.forEach((ord) => {
    const itemsArr = Array.isArray(ord.items_json)
      ? ord.items_json
      : Array.isArray(ord.items)
        ? ord.items
        : [];
    const itemSummary = itemsArr
      .map((i) => {
        const nm = String(i.name || i.title || "Item").trim();
        const q = Number(i.qty || i.quantity || 1);
        itemTotals[nm] = (itemTotals[nm] || 0) + q;
        return `${nm} x${q}`;
      })
      .join(", ");

    const slotInfo = parseSlotTimingDetails(ord.deliveryTime || ord.slotTime);

    slotLines.push({
      startMins: slotInfo.startMins,
      dispatchTime: slotInfo.dispatchTimeStr,
      slotLabel: slotInfo.slotLabel,
      items: itemSummary,
    });
  });

  slotLines.sort((a, b) => a.startMins - b.startMins);

  const itemsPrintRows =
    Object.entries(itemTotals)
      .map(
        ([nm, count]) =>
          `<div style="display:flex; justify-content:space-between; font-weight:bold; margin:3px 0;"><span>${nm}</span><span>x ${count}</span></div>`,
      )
      .join("") || "<div>No pending items to prepare.</div>";

  const slotPrintRows =
    slotLines
      .map(
        (s) =>
          `<div style="margin:5px 0; border-bottom:1px dotted #555; padding-bottom:4px;">
            <div><strong>[Dispatch ${s.dispatchTime}]</strong> (${s.slotLabel})</div>
            <div>🍲 ${s.items}</div>
          </div>`,
      )
      .join("") || "<div>No active time slots.</div>";

  const printWindow = window.open("", "_blank", "width=360,height=700");
  if (printWindow) {
    printWindow.document.write(`
      <html>
        <head>
          <style>
            body { font-family: 'Courier New', monospace; font-size: 11.5px; width: 280px; margin: 0; padding: 6px; color: #000; line-height: 1.35; }
            .center { text-align: center; }
            .line { border-bottom: 1px dashed #000; margin: 6px 0; }
          </style>
        </head>
        <body>
          <div class="center"><strong>TASTEA KITCHEN WORK ORDER (KOT)</strong></div>
          <div class="center">${batchTitle}</div>
          <div>Date: ${new Date().toLocaleDateString("en-IN")}</div>
          <div class="line"></div>
          <div><strong>1. TOTAL ITEMS TO PREPARE:</strong></div>
          ${itemsPrintRows}
          <div class="line"></div>
          <div><strong>2. SLOT-WISE CONTAINER TOKENS:</strong></div>
          ${slotPrintRows}
          <div class="line"></div>
          <div class="center">Prepared for Tastea Kitchen</div>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 400);
  }

  const waItemsText =
    Object.entries(itemTotals)
      .map(([nm, count]) => `• *${nm}:* ${count}`)
      .join("\n") || "• None";

  const waSlotsText =
    slotLines
      .map(
        (s) =>
          `🚀 *Dispatch ${s.dispatchTime}* (${s.slotLabel})\n🍲 ${s.items}`,
      )
      .join("\n\n") || "No pending time slots";

  const whatsappMessage =
    `*🔥 TASTEA KITCHEN WORK ORDER (KOT)*\n` +
    `📅 ${new Date().toLocaleDateString("en-IN")} | *${batchTitle}*\n` +
    `--------------------------------\n` +
    `*🍲 1. TOTAL ITEMS TO PREPARE:*\n${waItemsText}\n` +
    `--------------------------------\n` +
    `*📦 2. SLOT-WISE CONTAINER TOKENS:*\n${waSlotsText}`;

  window.open(
    `https://api.whatsapp.com/send?text=${encodeURIComponent(whatsappMessage)}`,
    "_blank",
  );
};

window.advanceSlotKitchenStage = async function (
  batchKey,
  slotLabel,
  targetStage,
) {
  const todaysOrders = getCombinedTodaysOrders();
  let updatedCount = 0;

  for (const ord of todaysOrders) {
    const info = parseSlotTimingDetails(ord.deliveryTime || ord.slotTime);
    if (info.slotLabel === slotLabel) {
      ord.kitchen_status = targetStage;
      ord.kitchen_prepared = targetStage !== "PREPARATION";
      await pushOrderToFirestore(ord);

      const memOrd = (window.firebaseOrdersCache || []).find(
        (o) => String(o.id) === String(ord.id),
      );
      if (memOrd) memOrd.kitchen_status = targetStage;
      updatedCount++;
    }
  }

  showToast(
    `Slot ${slotLabel}: ${updatedCount} order(s) marked ${targetStage}! ✅`,
  );
  await renderUnifiedAdminSystem();
};

window.advanceEntireBatchStage = async function (batchTitle, targetStage) {
  const todaysOrders = getCombinedTodaysOrders();
  let updatedCount = 0;

  for (const ord of todaysOrders) {
    const currentStage = String(
      ord.kitchen_status || "PREPARATION",
    ).toUpperCase();
    if (currentStage !== "DELIVERED") {
      ord.kitchen_status = targetStage;
      ord.kitchen_prepared = targetStage !== "PREPARATION";
      await pushOrderToFirestore(ord);

      const memOrd = (window.firebaseOrdersCache || []).find(
        (o) => String(o.id) === String(ord.id),
      );
      if (memOrd) memOrd.kitchen_status = targetStage;
      updatedCount++;
    }
  }
  showToast(
    `All ${updatedCount} active kitchen order(s) marked ${targetStage}! ✅`,
  );
  await renderUnifiedAdminSystem();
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
// 5. LIVE ORDERS MANIFEST TABLE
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

function formatShortKitchenChip(item) {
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
            `<span style="display:inline-block; background:rgba(245,158,11,0.14); border:1px solid rgba(245,158,11,0.4); color:#fde68a; padding:4px 9px; border-radius:8px; font-size:12px; font-weight:900; margin:2px 4px 2px 0;">${formatShortKitchenChip(i)}</span>`,
        )
        .join("") || `<span style="color:#94a3b8;">Items</span>`;

    const src = String(ord.order_source || "SCHEDULED").toUpperCase();
    const sourceBadge =
      src === "SUBSCRIPTION" || String(ord.id || "").startsWith("SUB_")
        ? `<span class="pill" style="background:#a855f720; color:#c084fc; font-size:9.5px; padding:2px 6px;">🔄 SUB</span>`
        : `<span class="pill" style="background:#f59e0b20; color:#fbbf24; font-size:9.5px; padding:2px 6px;">📅 TODAY</span>`;

    const kStage = String(ord.kitchen_status || "PREPARATION").toUpperCase();
    let kitchenBadge = "";
    if (kStage === "PREPARATION") {
      kitchenBadge = `<button onclick="cycleOrderKitchenStatus('${ord.id}', 'PREPARED')" style="background:rgba(245, 158, 11, 0.18); color:#fbbf24; border:1.5px solid #f59e0b; font-size:11px; padding:7px 12px; border-radius:9px; cursor:pointer; font-weight:900;">🔥 1. IN PREP</button>`;
    } else if (kStage === "PREPARED") {
      kitchenBadge = `<button onclick="cycleOrderKitchenStatus('${ord.id}', 'DISPATCHED')" style="background:rgba(59, 130, 246, 0.18); color:#60a5fa; border:1.5px solid #3b82f6; font-size:11px; padding:7px 12px; border-radius:9px; cursor:pointer; font-weight:900;">✅ 2. READY</button>`;
    } else if (kStage === "DISPATCHED") {
      kitchenBadge = `<button onclick="cycleOrderKitchenStatus('${ord.id}', 'DELIVERED')" style="background:rgba(168, 85, 247, 0.18); color:#c084fc; border:1.5px solid #a855f7; font-size:11px; padding:7px 12px; border-radius:9px; cursor:pointer; font-weight:900;">🚚 3. DISPATCHED</button>`;
    } else {
      kitchenBadge = `<span style="background:rgba(34, 197, 94, 0.15); color:#4ade80; border:1px solid rgba(34, 197, 94, 0.3); font-size:11px; padding:7px 12px; border-radius:9px; font-weight:900; display:inline-block;">📦 DELIVERED ✓</span>`;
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
            ${kitchenBadge}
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
  if (typeof syncDatabaseSubscriptionsToOrdersRows === "function") {
    await syncDatabaseSubscriptionsToOrdersRows();
  }
  if (typeof window.renderLiveOrdersTable === "function") {
    window.renderLiveOrdersTable();
  }
  if (typeof renderKitchenHub === "function") {
    await renderKitchenHub();
  }
  if (typeof renderDashboards === "function") {
    renderDashboards();
  }
  if (typeof renderMasterLedger === "function") {
    renderMasterLedger();
  }
}
window.renderUnifiedAdminSystem = renderUnifiedAdminSystem;

setInterval(() => {
  const kitchenBox = document.getElementById("orders-subview-kitchen");
  if (kitchenBox && kitchenBox.style.display !== "none") {
    renderKitchenHub();
  }
}, 60000);

// ============================================================================
// REAL-TIME FIRESTORE LISTENER & AUTOMATIC BACKGROUND AUDIO ALERT ENGINE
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

    // 1. Order-ஐ Paid என மாற்றுகிறது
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

    // 2. Customer Due-லிருந்து இந்தத் தொகையைக் கழிக்கிறது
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
const CHEF_WHATSAPP_NUMBERS = [
  { label: "Chef 1 (9629511751)", phone: "9629511751" },
  { label: "Chef 2 (8754991879)", phone: "8754991879" },
];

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
    `*🔥 TASTEA KITCHEN JOB ORDER*\n` +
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
