// ============================================================================
// PRIORITY 2: LIVE ORDERS TABLE, BATCH ENGINE & KITCHEN COMMAND CENTER
// ============================================================================

let activeLiveOrderStageFilter = "ALL";

function getTodayDateKey() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function isOrderToday(ord) {
  if (!ord) return false;
  const todayKey = getTodayDateKey();
  if (ord.order_date_key === todayKey) return true;
  const rawDate = ord.created_at || ord.date || ord.timestamp;
  if (!rawDate) return false;
  const parsed = new Date(rawDate);
  if (!isNaN(parsed.getTime())) {
    const yyyy = parsed.getFullYear();
    const mm = String(parsed.getMonth() + 1).padStart(2, "0");
    const dd = String(parsed.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}` === todayKey;
  }
  const gbToday = new Date().toLocaleDateString("en-GB").replace(/\//g, "-");
  return (
    String(rawDate).includes(gbToday) || String(rawDate).includes(todayKey)
  );
}

function getBatchFromDeliveryTime(deliveryTimeStr) {
  if (!deliveryTimeStr) {
    return { name: "Evening Batch", colorClass: "text-orange-400" };
  }

  const str = String(deliveryTimeStr).trim().toUpperCase();
  const match = str.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/);
  if (!match) {
    return { name: "Evening Batch", colorClass: "text-orange-400" };
  }

  let hour = parseInt(match[1], 10);
  const period = match[3];

  if (period === "PM" && hour < 12) hour += 12;
  else if (period === "AM" && hour === 12) hour = 0;

  if (hour >= 3 && hour < 6) {
    return { name: "Early Morning Batch", colorClass: "text-cyan-400" };
  } else if (hour >= 6 && hour < 12) {
    return { name: "Morning Batch", colorClass: "text-amber-400" };
  } else if (hour >= 12 && hour < 16) {
    return { name: "Noon Batch", colorClass: "text-yellow-400" };
  } else if (hour >= 16 && hour < 19) {
    return { name: "Evening Batch", colorClass: "text-orange-400" };
  } else if (hour >= 19 && hour < 23) {
    return { name: "Night Batch", colorClass: "text-indigo-400" };
  } else {
    return { name: "Night Batch", colorClass: "text-purple-400" };
  }
}

function getProTargetBatch() {
  const now = new Date();
  const currentMins = now.getHours() * 60 + now.getMinutes();

  if (currentMins <= 570) return "Noon Batch";
  if (currentMins <= 780) return "Evening Batch";
  if (currentMins <= 1020) return "Night Batch";
  return "Morning Batch (Tomorrow)";
}

// ================= FIRESTORE ORDER SYNC & DELETION =================
async function pushOrderToFirestore(orderObj) {
  try {
    const docId = String(orderObj.id);
    if (
      typeof db !== "undefined" &&
      db &&
      typeof db.collection === "function"
    ) {
      await db
        .collection("orders_rows")
        .doc(docId)
        .set(orderObj, { merge: true });
      return true;
    }
  } catch (err) {
    console.warn("Firestore orders_rows sync notice:", err);
  }
  return false;
}

window.deleteOrderFromDatabase = async function (orderId) {
  if (!confirm("Delete this order from Live Orders and Firestore?")) return;
  const docId = String(orderId);
  if (
    typeof firebaseOrdersCache !== "undefined" &&
    Array.isArray(firebaseOrdersCache)
  ) {
    firebaseOrdersCache = firebaseOrdersCache.filter(
      (o) => String(o.id) !== docId,
    );
    window.firebaseOrdersCache = firebaseOrdersCache;
  }
  try {
    if (typeof db !== "undefined" && db) {
      await db.collection("orders_rows").doc(docId).delete();
    }
  } catch (err) {
    console.warn("Delete error:", err);
  }
  if (typeof showToast === "function") {
    showToast("Order deleted successfully!", "success");
  }
  renderUnifiedAdminSystem();
};

async function loadOrdersForHistory() {
  try {
    const snap = await db.collection("orders_rows").get();
    firebaseOrdersCache = [];
    snap.forEach((doc) =>
      firebaseOrdersCache.push({ id: doc.id, ...doc.data() }),
    );
    window.firebaseOrdersCache = firebaseOrdersCache;

    if (typeof syncDatabaseSubscriptionsToOrdersRows === "function") {
      await syncDatabaseSubscriptionsToOrdersRows();
    }
    if (typeof renderMasterLedger === "function") renderMasterLedger();
    if (typeof renderFinanceInvoices === "function") renderFinanceInvoices();
    if (typeof renderDashboards === "function") renderDashboards();
    renderLiveOrdersTable();
    if (typeof renderActiveDeliveries === "function") renderActiveDeliveries();
    renderKitchenHub();
  } catch (e) {
    console.error(e);
  }
}

// ================= FULL 4-STAGE KITCHEN & DISPATCH PIPELINE =================
async function renderKitchenHub() {
  const kitchenContainer =
    document.querySelector("#panel-kitchen .kitchen-grid") ||
    document.querySelector("#panel-kitchen");
  if (!kitchenContainer) return;

  // Ensure daily subscription orders exist in orders_rows cache first
  if (typeof syncDatabaseSubscriptionsToOrdersRows === "function") {
    await syncDatabaseSubscriptionsToOrdersRows();
  }

  const batchTimeline = [
    "Morning Batch",
    "Noon Batch",
    "Evening Batch",
    "Night Batch",
  ];

  // Collect all of today's orders (including auto-generated SUB_ orders) without duplicates
  const todaysOrders = [];
  const seenIds = new Set();
  getSharedOrdersCache().forEach((o) => {
    if (!o || !isOrderToday(o)) return;
    const idStr = String(o.id || "");
    if (idStr && seenIds.has(idStr)) return;
    if (idStr) seenIds.add(idStr);
    todaysOrders.push(o);
  });

  let html =
    '<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 16px; width: 100%; grid-column: 1 / -1;">';

  batchTimeline.forEach((batchTitle) => {
    const batchOrders = todaysOrders.filter((ord) => {
      const assignedBatch =
        ord.batch_name || getBatchFromDeliveryTime(ord.deliveryTime).name;
      return assignedBatch
        .toLowerCase()
        .includes(batchTitle.split(" ")[0].toLowerCase());
    });

    let prepCount = 0;
    let readyCount = 0;
    let dispatchedCount = 0;
    let deliveredCount = 0;

    let activeItemsTotals = {};
    let orderRowsHtml = "";

    batchOrders.forEach((ord) => {
      const stage = String(ord.kitchen_status || "PREPARATION").toUpperCase();
      if (stage === "PREPARATION") prepCount++;
      else if (stage === "PREPARED") readyCount++;
      else if (stage === "DISPATCHED") dispatchedCount++;
      else if (stage === "DELIVERED") deliveredCount++;

      const custLabel = ord.guestName || ord.customer_name || "Customer";
      const bldgLabel = ord.buildingName || ord.building_name || "";
      const isSub =
        String(ord.order_source || "").toUpperCase() === "SUBSCRIPTION" ||
        String(ord.id || "").startsWith("SUB_");

      // Aggregate item quantities for orders not yet delivered
      if (stage !== "DELIVERED") {
        if (Array.isArray(ord.items_json)) {
          ord.items_json.forEach((item) => {
            const label = isSub
              ? `${item.name} (${bldgLabel || custLabel})`
              : `${item.name}`;
            activeItemsTotals[label] =
              (activeItemsTotals[label] || 0) + Number(item.qty || 1);
          });
        }
      }

      // Individual order stage quick-action button inside Kitchen Card
      let stageActionBtn = "";
      if (stage === "PREPARATION") {
        stageActionBtn = `<button class="btn" style="padding:3px 8px; font-size:10px; background:#f59e0b; color:#060913;" onclick="cycleOrderKitchenStatus('${ord.id}', 'PREPARED')">🔥 Mark Ready</button>`;
      } else if (stage === "PREPARED") {
        stageActionBtn = `<button class="btn" style="padding:3px 8px; font-size:10px; background:#38bdf8; color:#060913;" onclick="cycleOrderKitchenStatus('${ord.id}', 'DISPATCHED')">🚚 Dispatch</button>`;
      } else if (stage === "DISPATCHED") {
        stageActionBtn = `<button class="btn" style="padding:3px 8px; font-size:10px; background:#34d399; color:#060913;" onclick="cycleOrderKitchenStatus('${ord.id}', 'DELIVERED')">📦 Delivered</button>`;
      } else {
        stageActionBtn = `<span class="pill active" style="font-size:9px;">✓ Delivered</span>`;
      }

      const itemsSummary = Array.isArray(ord.items_json)
        ? ord.items_json.map((i) => `${i.name} ×${i.qty}`).join(", ")
        : "Order";

      orderRowsHtml += `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:7px 8px; margin-top:6px; background:var(--bg-main); border-radius:8px; border:1px solid var(--border); font-size:11.5px;">
          <div style="min-width:0; flex:1;">
            <div style="font-weight:700; color:var(--text-main); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
              ${isSub ? "🔄" : "🛍️"} ${bldgLabel || custLabel}
            </div>
            <div style="font-size:10.5px; color:var(--text-muted); white-space:normal;">${itemsSummary}</div>
          </div>
          <div style="flex-shrink:0;">${stageActionBtn}</div>
        </div>
      `;
    });

    let itemsHtml = "";
    const itemKeys = Object.keys(activeItemsTotals);
    if (itemKeys.length > 0) {
      itemKeys.forEach((itemName) => {
        itemsHtml += `
          <div style="display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px dashed var(--border); font-size: 12px;">
            <span style="color: var(--text-main);">🍲 ${itemName}</span>
            <span style="font-weight: 900; color: #38bdf8;">${activeItemsTotals[itemName]} Units</span>
          </div>
        `;
      });
    } else if (
      batchOrders.length > 0 &&
      deliveredCount === batchOrders.length
    ) {
      itemsHtml = `<div style="text-align:center; color:#34d399; padding: 12px; font-size: 12px; font-weight:bold;">🎉 All ${deliveredCount} orders in this batch are Delivered!</div>`;
    } else {
      itemsHtml = `<div style="text-align:center; color: var(--text-muted); padding: 15px; font-size: 12px;">No active orders for this batch slot.</div>`;
    }

    // Batch-level bulk workflow buttons (Step 1: Ready -> Step 2: Dispatch -> Step 3: Delivered)
    let bulkBatchButtons = "";
    if (prepCount > 0) {
      bulkBatchButtons += `<button class="btn" style="padding: 5px 10px; font-size: 10.5px; background: #f59e0b; color: #060913;" onclick="advanceEntireBatchStage('${batchTitle}', 'PREPARED')">1️⃣ Mark All Ready (${prepCount})</button>`;
    }
    if (readyCount > 0) {
      bulkBatchButtons += `<button class="btn" style="padding: 5px 10px; font-size: 10.5px; background: #38bdf8; color: #060913;" onclick="advanceEntireBatchStage('${batchTitle}', 'DISPATCHED')">2️⃣ Dispatch Batch (${readyCount}) 🚚</button>`;
    }
    if (dispatchedCount > 0) {
      bulkBatchButtons += `<button class="btn" style="padding: 5px 10px; font-size: 10.5px; background: #34d399; color: #060913;" onclick="advanceEntireBatchStage('${batchTitle}', 'DELIVERED')">3️⃣ Mark All Delivered (${dispatchedCount}) ✓</button>`;
    }

    html += `
      <div style="background: var(--surface); border: 2px solid var(--border); border-radius: 16px; padding: 18px; display:flex; flex-direction:column; justify-content:space-between;">
        <div>
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap:wrap; gap:8px; margin-bottom: 10px; border-bottom: 1px solid var(--border); padding-bottom: 8px;">
            <h4 style="margin: 0; color: var(--accent); font-size: 14px;">🚀 ${batchTitle}</h4>
            <span class="pill active">${batchOrders.length} ${batchOrders.length === 1 ? "Order" : "Orders"}</span>
          </div>

          <!-- Stage Breakdown Pills -->
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px; font-size:10px;">
            <span style="background:rgba(245,158,11,0.15); color:#fbbf24; padding:3px 7px; border-radius:6px; font-weight:700;">🔥 Prep: ${prepCount}</span>
            <span style="background:rgba(56,189,248,0.15); color:#38bdf8; padding:3px 7px; border-radius:6px; font-weight:700;">✅ Ready: ${readyCount}</span>
            <span style="background:rgba(168,85,247,0.15); color:#c084fc; padding:3px 7px; border-radius:6px; font-weight:700;">🚚 Dispatched: ${dispatchedCount}</span>
            <span style="background:rgba(52,211,153,0.15); color:#34d399; padding:3px 7px; border-radius:6px; font-weight:700;">📦 Done: ${deliveredCount}</span>
          </div>

          <!-- Total Active Units to Cook/Pack -->
          <div style="margin-bottom:10px;">
            <div style="font-size:10.5px; font-weight:800; color:var(--text-muted); text-transform:uppercase; margin-bottom:4px;">Active Kitchen Production Count:</div>
            ${itemsHtml}
          </div>

          <!-- Individual Orders in this Batch -->
          ${batchOrders.length > 0 ? `<div style="margin-top:10px; max-height:190px; overflow-y:auto;">${orderRowsHtml}</div>` : ""}
        </div>

        <!-- Bulk Batch Progression Bar -->
        ${
          bulkBatchButtons
            ? `<div style="margin-top:12px; padding-top:10px; border-top:1px solid var(--border); display:flex; gap:6px; flex-wrap:wrap;">${bulkBatchButtons}</div>`
            : ""
        }
      </div>
    `;
  });

  html += "</div>";
  kitchenContainer.innerHTML = html;
}

const r3nP5oFahNL86vESFrkKjmuupsQa1mPzN7 = renderKitchenHub;

// Advance an entire batch to PREPARED -> DISPATCHED -> DELIVERED and save to Firestore
window.advanceEntireBatchStage = async function (batchTitle, targetStage) {
  const ordersList = getSharedOrdersCache();
  const keyWord = batchTitle.split(" ")[0].toLowerCase();
  let updatedCount = 0;

  for (const ord of ordersList) {
    if (!ord || !isOrderToday(ord)) continue;
    const assignedBatch =
      ord.batch_name || getBatchFromDeliveryTime(ord.deliveryTime).name;
    if (assignedBatch.toLowerCase().includes(keyWord)) {
      const currentStage = String(
        ord.kitchen_status || "PREPARATION",
      ).toUpperCase();
      if (
        (targetStage === "PREPARED" && currentStage === "PREPARATION") ||
        (targetStage === "DISPATCHED" &&
          (currentStage === "PREPARATION" || currentStage === "PREPARED")) ||
        (targetStage === "DELIVERED" && currentStage !== "DELIVERED")
      ) {
        ord.kitchen_status = targetStage;
        ord.kitchen_prepared = targetStage !== "PREPARATION";
        await pushOrderToFirestore(ord);
        updatedCount++;
      }
    }
  }

  const stageLabel =
    targetStage === "PREPARED"
      ? "Ready for Dispatch ✅"
      : targetStage === "DISPATCHED"
        ? "Out for Delivery 🚚"
        : "Delivered 📦";

  showToast(`${batchTitle}: ${updatedCount} order(s) marked as ${stageLabel}!`);
  await renderUnifiedAdminSystem();
  if (typeof renderActiveDeliveries === "function") renderActiveDeliveries();
};

function markBatchPrepared(batchTitle) {
  window.advanceEntireBatchStage(batchTitle, "PREPARED");
}

window.cycleOrderKitchenStatus = async function (orderId, nextStage) {
  const ordersList = getSharedOrdersCache();
  const ord = ordersList.find((o) => String(o.id) === String(orderId));
  if (!ord) return;
  ord.kitchen_status = nextStage;
  ord.kitchen_prepared = nextStage !== "PREPARATION";
  await pushOrderToFirestore(ord);
  showToast(`Order #${String(orderId).slice(-5)} moved to ${nextStage}!`);
  await renderUnifiedAdminSystem();
  if (typeof renderActiveDeliveries === "function") renderActiveDeliveries();
};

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

// ================= LIVE ORDERS TABLE & TOP METRICS =================
window.renderLiveOrdersTable = function () {
  const seenIds = new Set();
  const todaysOrders = [];
  getSharedOrdersCache().forEach((ord) => {
    if (!ord || !isOrderToday(ord)) return;
    const idStr = String(ord.id || "");
    if (idStr && seenIds.has(idStr)) return;
    if (idStr) seenIds.add(idStr);
    todaysOrders.push(ord);
  });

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
    const timeStr = ord.created_at
      ? new Date(ord.created_at).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })
      : "Today";
    const custName = ord.guestName || ord.customer_name || "Customer";
    const bldgName = ord.buildingName || ord.building_name || "Office";
    const deliveryTimeStr = ord.deliveryTime || ord.slotTime || "04:30 PM";
    const assignedBatchObj = getBatchFromDeliveryTime(deliveryTimeStr);
    const batchLabel = ord.batch_name || assignedBatchObj.name;

    const itemsStr = Array.isArray(ord.items_json)
      ? ord.items_json.map((i) => `${i.name} (x${i.qty})`).join(", ")
      : ord.items || "Items";

    const amt = Number(ord.total_amount || 0);
    const status = String(ord.payment_status || "Paid").toUpperCase();
    const rawPayMode = String(ord.payment_mode || "UPI").toUpperCase();
    const cleanPayLabel = rawPayMode.includes(status)
      ? rawPayMode
      : `${status} (${rawPayMode})`;

    const src = String(ord.order_source || "WALK-IN").toUpperCase();
    let sourceBadge =
      src === "POS"
        ? `<span class="pill" style="background:#38bdf820; color:#38bdf8; font-size:10px; padding:2px 6px; border-radius:6px; margin-left:6px;">POS</span>`
        : src === "SUBSCRIPTION" || String(ord.id || "").startsWith("SUB_")
          ? `<span class="pill" style="background:#a855f720; color:#c084fc; font-size:10px; padding:2px 6px; border-radius:6px; margin-left:6px;">🔄 SUBSCRIPTION</span>`
          : `<span class="pill" style="background:#f59e0b20; color:#fbbf24; font-size:10px; padding:2px 6px; border-radius:6px; margin-left:6px;">📅 SCHEDULED</span>`;

    const kStage = String(ord.kitchen_status || "PREPARATION").toUpperCase();
    let kitchenBadge = "";
    if (kStage === "PREPARATION") {
      kitchenBadge = `<button onclick="cycleOrderKitchenStatus('${ord.id}', 'PREPARED')" style="background:rgba(245, 158, 11, 0.15); color:#fbbf24; border:1px solid rgba(245, 158, 11, 0.4); font-size:11px; padding:5px 10px; border-radius:8px; cursor:pointer; font-weight:700;">🔥 1. IN PREP (Tap when Ready)</button>`;
    } else if (kStage === "PREPARED") {
      kitchenBadge = `<button onclick="cycleOrderKitchenStatus('${ord.id}', 'DISPATCHED')" style="background:rgba(59, 130, 246, 0.15); color:#60a5fa; border:1px solid rgba(59, 130, 246, 0.4); font-size:11px; padding:5px 10px; border-radius:8px; cursor:pointer; font-weight:700;">✅ 2. READY (Tap to Dispatch 🚚)</button>`;
    } else if (kStage === "DISPATCHED") {
      kitchenBadge = `<button onclick="cycleOrderKitchenStatus('${ord.id}', 'DELIVERED')" style="background:rgba(168, 85, 247, 0.15); color:#c084fc; border:1px solid rgba(168, 85, 247, 0.4); font-size:11px; padding:5px 10px; border-radius:8px; cursor:pointer; font-weight:700;">🚚 3. OUT FOR DELIVERY (Tap when Delivered)</button>`;
    } else {
      kitchenBadge = `<span style="background:rgba(34, 197, 94, 0.15); color:#4ade80; border:1px solid rgba(34, 197, 94, 0.3); font-size:11px; padding:5px 10px; border-radius:8px; font-weight:700; display:inline-block;">📦 4. DELIVERED ✓</span>`;
    }

    html += `
      <tr>
        <td>
          <div style="font-weight:700; color:#f8fafc;">${timeStr}</div>
          <span style="font-size:11px; font-weight:700; color:var(--accent);">${batchLabel}</span>
          <div style="font-size:10px; color:#94a3b8;">Slot: ${deliveryTimeStr}</div>
        </td>
        <td>
          <strong>${custName}</strong> ${sourceBadge}
          <br><span style="color:var(--text-muted); font-size:11px;">🏢 ${bldgName}</span>
        </td>
        <td style="font-size:12px; white-space:normal; min-width:220px;">
          <div style="font-weight:700; color:#f8fafc; margin-bottom:5px;">${itemsStr}</div>
          <div>${kitchenBadge}</div>
        </td>
        <td style="color:var(--accent); font-weight:bold; font-size:14px;">₹${amt.toLocaleString("en-IN")}</td>
        <td>
          <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <span class="pill" style="background:#f59e0b20; color:#fbbf24; padding:4px 8px; border-radius:6px; font-size:10px; font-weight:700;">
              ${cleanPayLabel}
            </span>
            <button onclick="openUniversalThermalBillModal('${ord.id}')" class="btn" style="background:#38bdf8; color:#060913; padding:4px 8px; font-size:10px; font-weight:bold;">🖨️ Bill</button>
            <button onclick="deleteOrderFromDatabase('${ord.id}')" title="Delete order" style="background:#ef444420; color:#f87171; border:1px solid #ef444440; padding:4px 7px; border-radius:6px; cursor:pointer; font-size:11px;">🗑️</button>
          </div>
        </td>
      </tr>
    `;
  });

  tbody.innerHTML =
    html ||
    `<tr><td colspan="5" style="text-align:center; padding:20px; color:var(--text-muted);">No orders in "${activeLiveOrderStageFilter}" stage for today (${getTodayDateKey()}).</td></tr>`;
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

  const parentGrid = document.querySelector("#panel-live .metrics-grid-full");
  if (parentGrid && !document.getElementById("tastea-top-metrics-extension")) {
    const extDiv = document.createElement("div");
    extDiv.id = "tastea-top-metrics-extension";
    extDiv.style.cssText = "display:contents;";
    extDiv.innerHTML = `
      <div id="metric-card-sub-req" class="metric-card" style="--accent: #c084fc;" onclick="navigateToAdminSection('Subscription', 'Request')">
        <span class="metric-title" style="color:#c084fc;">🔄 SUBSCRIPTION REQUESTS</span>
        <h3 id="count-sub-req" class="metric-value" style="color:#c084fc;">0</h3>
        <span style="font-size:10px; color:#94a3b8; margin-top:4px;">Click to view Requests</span>
      </div>
      <div id="metric-card-bldg-req" class="metric-card" style="--accent: #38bdf8;" onclick="navigateToAdminSection('Master', 'Building')">
        <span class="metric-title" style="color:#38bdf8;">🏢 BUILDING REG REQUESTS</span>
        <h3 id="count-bldg-req" class="metric-value" style="color:#38bdf8;">0</h3>
        <span style="font-size:10px; color:#94a3b8; margin-top:4px;">Click to approve Buildings</span>
      </div>
    `;
    parentGrid.appendChild(extDiv);
  }

  const subsList = typeof getSubs === "function" ? getSubs() : [];
  const subRequests = subsList.filter(
    (s) => String(s.status || "").toLowerCase() === "pending" || s.isRequest,
  ).length;
  const pendingBldgReqs = Array.isArray(window.buildingRequestsCache)
    ? window.buildingRequestsCache.length
    : 0;

  const subReqEl = document.getElementById("count-sub-req");
  if (subReqEl) subReqEl.textContent = subRequests;
  const bldgReqEl = document.getElementById("count-bldg-req");
  if (bldgReqEl) bldgReqEl.textContent = pendingBldgReqs;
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

// ================= UNIVERSAL THERMAL BILL GENERATOR =================
window.openUniversalThermalBillModal = function (orderId) {
  const allOrders = getSharedOrdersCache();
  let orderObj = allOrders.find((o) => String(o.id) === String(orderId));

  if (!orderObj && typeof getSubs === "function") {
    const subMatch = getSubs().find((s) => String(s.id) === String(orderId));
    if (subMatch) {
      orderObj = {
        id: subMatch.id,
        guestName: subMatch.name,
        buildingName: subMatch.name,
        phone: subMatch.phone,
        batch_name: "Corporate Subscription",
        items_json: [
          {
            name: subMatch.planName || "Subscription Plan",
            qty: subMatch.quantity || 1,
            price: subMatch.unitPrice || 12,
          },
        ],
        total_amount: subMatch.price || 0,
        payment_status: subMatch.status || "Active",
        payment_mode: subMatch.period || "Recurring",
      };
    }
  }

  if (!orderObj) {
    if (typeof showToast === "function")
      showToast("Order details not found!", "danger");
    return;
  }

  const billNo =
    orderObj.bill_no ||
    "#" +
      String(orderObj.id || Date.now())
        .slice(-6)
        .toUpperCase();
  const dateFormatted = orderObj.created_at
    ? new Date(orderObj.created_at).toLocaleString("en-IN")
    : new Date().toLocaleString("en-IN");
  const custName =
    orderObj.guestName || orderObj.customer_name || orderObj.name || "Customer";
  const bldgName = orderObj.buildingName || orderObj.building_name || "Office";
  const batchName = orderObj.batch_name || "General Batch";
  const payMode = orderObj.payment_mode || orderObj.payment_status || "UPI";
  const totalAmount = Number(orderObj.total_amount || 0);

  const itemsArr =
    Array.isArray(orderObj.items_json) && orderObj.items_json.length > 0
      ? orderObj.items_json
      : [{ name: "Standard Order", qty: 1, price: totalAmount }];

  let itemsRowsHtml = itemsArr
    .map(
      (i) => `
      <tr>
        <td style="padding:4px 0; color:#000; border-bottom:1px dashed #ccc; font-family:monospace; font-size:12px;">${i.name || "Item"}</td>
        <td style="padding:4px 0; color:#000; border-bottom:1px dashed #ccc; font-family:monospace; font-size:12px; text-align:center;">${i.qty || 1}</td>
        <td style="padding:4px 0; color:#000; border-bottom:1px dashed #ccc; font-family:monospace; font-size:12px; text-align:right;">₹${Number(i.qty || 1) * Number(i.price || 0)}</td>
      </tr>`,
    )
    .join("");

  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText =
      `🖨️ Universal Thermal Bill Receipt (${billNo})`;
  }

  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div id="universal-thermal-printable" style="background:#fff; color:#000; width:300px; margin:0 auto; padding:16px; border-radius:8px; font-family:'Courier New', monospace; box-shadow:0 4px 20px rgba(0,0,0,0.5);">
        <div style="text-align:center; border-bottom:2px dashed #000; padding-bottom:8px; margin-bottom:8px;">
          <div style="font-size:16px; font-weight:900;">TASTEA F&B HUB</div>
          <div style="font-size:11px;">Channel: ${orderObj.order_source || "Scheduled / Sub"}</div>
        </div>
        <div style="font-size:11.5px; line-height:1.4; border-bottom:1px dashed #000; padding-bottom:6px; margin-bottom:6px;">
          <div><strong>Bill No:</strong> ${billNo}</div>
          <div><strong>Date:</strong> ${dateFormatted}</div>
          <div><strong>Customer:</strong> ${custName}</div>
          <div><strong>Building:</strong> ${bldgName}</div>
          <div><strong>Batch:</strong> ${batchName}</div>
          <div><strong>Payment:</strong> ${payMode}</div>
        </div>
        <table style="width:100%; border-collapse:collapse; background:#fff; margin-bottom:8px;">
          <thead>
            <tr style="border-bottom:1.5px solid #000;">
              <th style="background:#fff; color:#000; padding:4px 0; font-size:11px;">ITEM</th>
              <th style="background:#fff; color:#000; padding:4px 0; font-size:11px; text-align:center;">QTY</th>
              <th style="background:#fff; color:#000; padding:4px 0; font-size:11px; text-align:right;">AMT</th>
            </tr>
          </thead>
          <tbody>${itemsRowsHtml}</tbody>
        </table>
        <div style="display:flex; justify-content:space-between; font-size:14px; font-weight:900; border-top:2px dashed #000; border-bottom:2px dashed #000; padding:6px 0; margin:6px 0;">
          <span>GRAND TOTAL</span>
          <span>₹${totalAmount}</span>
        </div>
      </div>
      <div style="display:flex; gap:8px; margin-top:16px; flex-wrap:wrap;">
        <button class="btn" style="flex:1; background:#38bdf8; color:#060913; padding:11px;" onclick="printUniversalThermalWindow()">🖨️ Print Receipt</button>
        <button class="btn" style="flex:1; background:#10b981; color:#060913; padding:11px; font-weight:bold;" onclick="sendUniversalThermalWhatsApp('${encodeURIComponent(JSON.stringify(orderObj))}')">💬 WhatsApp Bill</button>
        <button class="btn" style="background:#334155; color:#fff; padding:11px;" onclick="closeDetailModal()">Close</button>
      </div>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";
};

window.printUniversalThermalWindow = function () {
  const content = document.getElementById(
    "universal-thermal-printable",
  )?.outerHTML;
  if (!content) return window.print();
  const win = window.open("", "_blank", "width=360,height=600");
  const htmlOpen = "<" + "html><" + "head><title>Thermal Receipt<" + "/title>";
  const styleBlock =
    "<style>@page { size: 80mm auto; margin: 0; } body { margin: 0; padding: 8px; background: #fff; color: #000; font-family: 'Courier New', monospace; }</style></head>";
  const bodyBlock =
    "<body onload='window.print(); window.close();'>" +
    content +
    "</body></html>";
  win.document.write(htmlOpen + styleBlock + bodyBlock);
  win.document.close();
};

window.sendUniversalThermalWhatsApp = function (encodedObj) {
  try {
    const ord = JSON.parse(decodeURIComponent(encodedObj));
    let cleanPhone = String(ord.phone || "").replace(/\D/g, "");
    if (cleanPhone.length === 10) cleanPhone = "91" + cleanPhone;
    if (!cleanPhone) {
      if (typeof showToast === "function")
        showToast("Customer phone number not available!", "danger");
      return;
    }

    const itemsArr = Array.isArray(ord.items_json)
      ? ord.items_json
      : [{ name: "Standard Order", qty: 1, price: ord.total_amount || 0 }];
    const itemsLines = itemsArr
      .map(
        (i) =>
          `• ${i.name} x${i.qty} = ₹${Number(i.qty || 1) * Number(i.price || 0)}`,
      )
      .join("\n");
    const billNo =
      ord.bill_no ||
      "#" +
        String(ord.id || "")
          .slice(-6)
          .toUpperCase();

    const message =
      `*☕ TASTEA F&B - ORDER BILL*\n` +
      `--------------------------------\n` +
      `*Bill No:* ${billNo}\n` +
      `*Customer:* ${ord.guestName || ord.customer_name || ord.name || "Customer"}\n` +
      `*Building:* ${ord.buildingName || ord.building_name || "Office"}\n` +
      `*Payment:* ${ord.payment_mode || ord.payment_status || "UPI"}\n` +
      `--------------------------------\n` +
      `*Items:*\n${itemsLines}\n` +
      `--------------------------------\n` +
      `*GRAND TOTAL: ₹${Number(ord.total_amount || 0)}*\n` +
      `--------------------------------\n` +
      `Thank you for ordering with Tastea! 🙏`;

    window.open(
      `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`,
      "_blank",
    );
    closeDetailModal();
  } catch (e) {
    console.error("WhatsApp dispatch error:", e);
  }
};
