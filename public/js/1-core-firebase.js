// ============================================================================
// TASTEA ADMIN HUB: 1-CORE-FIREBASE.JS (CLEAN CRM, LEDGER & LIVE ORDERS)
// ============================================================================

const firebaseConfig = {
  apiKey: "AIzaSyCggBRdVQqEsVX6pOnackOcCLr5RMXmebc",
  authDomain: "tastea-food-and-beverage.firebaseapp.com",
  projectId: "tastea-food-and-beverage",
  storageBucket: "tastea-food-and-beverage.firebasestorage.app",
  messagingSenderId: "669318528715",
  appId: "1:669318528715:web:421955e4a2cdff00de654e",
  measurementId: "G-ZZ38SHY5X1",
};

if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

firebase
  .auth()
  .signInAnonymously()
  .catch((error) => console.error("Firebase Auth failed:", error));

window.computeOrderFinancialBreakup = function (ord) {
  if (!ord) {
    return {
      itemsSubtotal: 0,
      discountAmt: 0,
      deliveryFee: 0,
      grandTotal: 0,
      netProductAmount: 0,
    };
  }

  const grandTotal = Number(
    ord.total_amount ??
      ord.grandTotal ??
      ord.total ??
      ord.amount ??
      ord.price ??
      0,
  );
  const deliveryFee = Number(
    ord.delivery_charges ?? ord.delivery_charge ?? ord.rapido_charge ?? 0,
  );

  let calcItemsSum = 0;
  const itemsArr = Array.isArray(ord.items_json)
    ? ord.items_json
    : Array.isArray(ord.items)
      ? ord.items
      : [];
  itemsArr.forEach((it) => {
    const q = Number(it.qty ?? it.quantity ?? 1);
    const p = Number(it.price ?? 0);
    if (p > 0 && q > 0) calcItemsSum += q * p;
  });

  const netProductAmount = Math.max(0, grandTotal - deliveryFee);
  const explicitFoodSub = Number(ord.food_subtotal ?? 0);
  const itemsSubtotal =
    calcItemsSum > 0
      ? Math.max(calcItemsSum, netProductAmount)
      : explicitFoodSub > 0
        ? Math.max(explicitFoodSub, netProductAmount)
        : netProductAmount;

  const explicitDiscount = Number(
    ord.discount_amount ?? ord.campaign_discount ?? 0,
  );
  const inferredDiscount = Math.max(0, itemsSubtotal - netProductAmount);
  const discountAmt = Math.max(explicitDiscount, inferredDiscount);

  return {
    itemsSubtotal,
    discountAmt,
    deliveryFee,
    grandTotal,
    netProductAmount,
  };
};

// ================= GLOBAL STATE & CONSTANTS =================
const SUPER_ADMIN_PHONE = "8754991879";
const SUB_KEY = "dailybasket_subscriptions_v1";

var masterCatalog = [];
var registeredBuildings = [];
var cachedCustomers = [];
var firebaseOrdersCache = [];
var isSyncingDailySubs = false;

var currentBannerFilter = "all";
var currentLedgerFilter = "all";
var activeCrmSearchQuery = "";
var activeCrmFilterMode = "all";
var activeModalCustomerId = null;
var activeModalOrderFilter = "all";
var whatsAppTemplates = [
  {
    id: "tpl-due",
    title: "💳 Payment Due Reminder",
    text: "Hello {customerName}, gentle reminder from Tastea F&B regarding your pending balance of ₹{dueAmount} at {buildingName}. Thank you!",
  },
  {
    id: "tpl-special",
    title: "☕ Today's Hot Menu Alert",
    text: "Hello {customerName}! Fresh Dum Tea & hot evening snacks are ready for {buildingName}. Order now on the Tastea app!",
  },
];
var storefrontBanners = [];
var waBroadcastQueue = [];
var waQueueCurrentIndex = 0;

// ================= DATE & UI HELPERS =================
window.getFormattedDate = function (dateInput) {
  const d =
    dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
  if (isNaN(d.getTime())) return "Today";
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}-${month}-${year}`;
};

window.closeDetailModal = function () {
  const modal = document.getElementById("detail-modal");
  if (modal) modal.style.display = "none";
};

window.toggleCollapsibleForm = function (formId) {
  const el = document.getElementById(formId);
  if (el) el.classList.toggle("open");
};

function getSubs() {
  try {
    return JSON.parse(localStorage.getItem(SUB_KEY)) || [];
  } catch (e) {
    return [];
  }
}

function getSharedOrdersCache() {
  if (
    typeof firebaseOrdersCache !== "undefined" &&
    Array.isArray(firebaseOrdersCache)
  ) {
    window.firebaseOrdersCache = firebaseOrdersCache;
    return firebaseOrdersCache;
  }
  window.firebaseOrdersCache = window.firebaseOrdersCache || [];
  return window.firebaseOrdersCache;
}

window.showToast = function (message, type = "success") {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const toast = document.createElement("div");
  toast.style.cssText = `
    background: ${type === "danger" ? "#ef4444" : "#0b1120"};
    color: #f8fafc; border: 1.5px solid ${type === "danger" ? "#f87171" : "#fbbf24"};
    padding: 12px 20px; border-radius: 12px; font-size: 12px; font-weight: 700;
    box-shadow: 0 10px 30px rgba(0,0,0,0.8); opacity: 0; transform: translateY(20px);
    transition: all 0.25s ease; pointer-events: auto; display: flex; align-items: center; gap: 10px;
  `;
  toast.innerHTML = `<span>${type === "danger" ? "⚠️" : "✨"}</span> <span>${message}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "1";
    toast.style.transform = "translateY(0)";
  }, 10);
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(20px)";
    setTimeout(() => toast.remove(), 250);
  }, 3000);
};

// ================= MAIN TABS SWITCHER & SUB-TAB ROUTER =================
window.switchTab = function (tabName) {
  if (tabName === "kitchen") {
    tabName = "live";
  }
  if (tabName === "crm") {
    window.switchTab("master");
    window.switchMasterSub("crm");
    return;
  }
  if (tabName === "subscription") {
    window.switchTab("ledger");
    if (typeof setLedgerFilter === "function") setLedgerFilter("subscription");
    return;
  }

  document.querySelectorAll("main .panel").forEach((p) => {
    p.classList.remove("active");
    p.style.display = "none";
  });

  const targetPanel = document.getElementById("panel-" + tabName);
  if (targetPanel) {
    targetPanel.classList.add("active");
    targetPanel.style.display = "block";
  }

  document.getElementById("fab-menu-popup")?.classList.remove("open");

  if (tabName === "dashboard" && typeof renderTasteaDashboard === "function")
    renderTasteaDashboard();

  if (tabName === "live" && typeof renderLiveOrdersTable === "function")
    renderLiveOrdersTable();

  if (tabName === "master") {
    if (typeof loadCatalog === "function") loadCatalog();
    if (typeof loadBuildings === "function") loadBuildings();
    if (typeof loadCustomersCRM === "function") loadCustomersCRM();
    if (typeof window.loadCreditRequests === "function")
      window.loadCreditRequests();
  }
  if (tabName === "ledger") {
    if (typeof renderMasterLedger === "function") renderMasterLedger();
    if (typeof renderSubRequests === "function") renderSubRequests();
  }
  if (tabName === "social" && typeof renderBannersAdminUI === "function")
    renderBannersAdminUI();

  window.scrollTo({ top: 0, behavior: "smooth" });
};

// Auto-hide Kitchen buttons/panels from Admin UI
window.addEventListener("DOMContentLoaded", () => {
  const hideIds = [
    "orders-subview-kitchen",
    "btn-orders-sub-kitchen",
    "admin-first-kitchen-tokens-bar",
  ];
  hideIds.forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.display = "none";
  });

  document.querySelectorAll('[onclick*="kitchen" i]').forEach((el) => {
    if (el.id === "main-kitchen-toggle-btn") return;
    el.style.display = "none";
  });
});

window.switchMasterSub = function (subName, btnEl) {
  document.querySelectorAll("#panel-master .master-subpanel").forEach((p) => {
    p.classList.remove("active");
  });
  const target = document.getElementById("master-sub-" + subName);
  if (target) target.classList.add("active");

  if (btnEl && btnEl.parentElement) {
    btnEl.parentElement
      .querySelectorAll(".filter-btn")
      .forEach((b) => b.classList.remove("active"));
    btnEl.classList.add("active");
  } else {
    const autoBtn = document.querySelector(
      `#panel-master .filter-btn[onclick*="'${subName}'"]`,
    );
    if (autoBtn && autoBtn.parentElement) {
      autoBtn.parentElement
        .querySelectorAll(".filter-btn")
        .forEach((b) => b.classList.remove("active"));
      autoBtn.classList.add("active");
    }
  }

  if (subName === "catalog" && typeof loadCatalog === "function") loadCatalog();
  if (subName === "buildings" && typeof loadBuildings === "function")
    loadBuildings();
  if (subName === "crm") {
    if (typeof window.clearCrmSearchAndRender === "function")
      window.clearCrmSearchAndRender();
    if (typeof loadCustomersCRM === "function") loadCustomersCRM();
    if (typeof window.loadCreditRequests === "function")
      window.loadCreditRequests();
  }
};

window.quickNavSub = function (mainTab, subOption) {
  if (mainTab === "kitchen") {
    window.switchTab("live");
    return;
  }

  if (mainTab === "crm") {
    window.switchTab("master");
    window.switchMasterSub("crm");
    if (subOption === "add_new" && typeof openAddCustomerModal === "function") {
      setTimeout(() => openAddCustomerModal(), 120);
    } else if (subOption && typeof syncCrmFilterSelects === "function") {
      syncCrmFilterSelects(subOption);
    }
    return;
  }

  if (mainTab === "subscription") {
    window.switchTab("ledger");
    if (typeof setLedgerFilter === "function") setLedgerFilter("subscription");
    if (subOption === "new" && typeof openSubscriptionModal === "function") {
      setTimeout(() => openSubscriptionModal(), 120);
    } else if (subOption && typeof setSubTabFilter === "function") {
      setSubTabFilter(subOption);
    }
    return;
  }

  window.switchTab(mainTab);

  if (
    mainTab === "live" &&
    subOption &&
    typeof setLiveOrderStageFilter === "function"
  ) {
    const btn = document.querySelector(
      `#panel-live .filter-btn[onclick*="'${subOption}'"]`,
    );
    setLiveOrderStageFilter(subOption, btn);
  } else if (mainTab === "master") {
    if (subOption === "catalog") {
      window.switchMasterSub("catalog");
    } else if (subOption === "buildings") {
      window.switchMasterSub("buildings");
      if (typeof toggleBuildingInternalView === "function")
        toggleBuildingInternalView("list");
    } else if (subOption === "batch-setup") {
      window.switchMasterSub("buildings");
      if (typeof toggleBuildingInternalView === "function")
        toggleBuildingInternalView("batch-setup");
    } else if (subOption === "new-bldg") {
      window.switchMasterSub("buildings");
      if (typeof toggleBuildingInternalView === "function")
        toggleBuildingInternalView("list");
      if (typeof openNewBuildingForm === "function")
        setTimeout(() => openNewBuildingForm(), 120);
    }
  } else if (mainTab === "ledger" && subOption) {
    if (typeof window.jumpToLedgerSub === "function") {
      window.jumpToLedgerSub(subOption);
      return;
    }
  } else if (mainTab === "social" && subOption) {
    const tabBtn = document.querySelector(
      `#panel-social .tab[data-tab="${subOption}"]`,
    );
    if (tabBtn) tabBtn.click();
  }
};

window.jumpToLedgerSub = function (filterType) {
  const ft = String(filterType || "all").toLowerCase();
  window.ledgerViewState = window.ledgerViewState || {};
  if (ft === "subscription") {
    window.ledgerViewState.tab = "subscription";
    window.ledgerViewState.duesOnly = false;
  } else if (ft === "pending" || ft === "due" || ft === "dues") {
    window.ledgerViewState.tab = "all";
    window.ledgerViewState.duesOnly = true;
  } else if (ft === "collected" || ft === "paid") {
    window.ledgerViewState.tab = "all";
    window.ledgerViewState.duesOnly = false;
  } else {
    window.ledgerViewState.tab = "all";
    window.ledgerViewState.duesOnly = false;
  }
  window.switchTab("ledger");
};

window.jumpToSubFilter = function (statusVal) {
  window.quickNavSub(
    "subscription",
    String(statusVal).toLowerCase() === "active" ? "active" : "all",
  );
};

// ================= DATE HELPERS & DISABLED AUTO-SUB SYNC =================
function formatLocalDateKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getCurrentWeekDatesUpToToday() {
  const now = new Date();
  const dayOfWeek = now.getDay();
  if (dayOfWeek === 0) return [];

  const monday = new Date(now);
  monday.setDate(now.getDate() - (dayOfWeek - 1));
  monday.setHours(0, 0, 0, 0);

  const dates = [];
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  let cur = new Date(monday);

  while (cur <= now) {
    const dName = dayNames[cur.getDay()];
    if (dName !== "Sun") {
      dates.push({
        dateKey: formatLocalDateKey(cur),
        dayName: dName,
        mmdd: `${String(cur.getMonth() + 1).padStart(2, "0")}${String(cur.getDate()).padStart(2, "0")}`,
      });
    }
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}

window.syncActiveSubscriptionsToLiveOrders = async function () {
  if (isSyncingDailySubs || typeof db === "undefined" || !db) return;
  const subs = Array.isArray(window.cachedSubscriptions)
    ? window.cachedSubscriptions
    : [];
  if (subs.length === 0) return;

  isSyncingDailySubs = true;
  try {
    const now = new Date();
    const todayKey = formatLocalDateKey(now);
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const todayDayName = dayNames[now.getDay()];

    // Today's existing subscription batches in orders_rows (prevents duplicate MOR/EVE per building)
    const existingBatchKeys = new Set();
    try {
      const todayOrdersSnap = await db
        .collection("orders_rows")
        .where("date", "==", todayKey)
        .get();
      todayOrdersSnap.forEach((doc) => {
        const d = doc.data() || {};
        const isSub =
          String(doc.id).startsWith("SUB_") ||
          String(d.order_source || "").toUpperCase() === "SUBSCRIPTION";
        if (!isSub) return;
        const bKey = String(d.buildingName || d.building_name || "")
          .trim()
          .toUpperCase();
        const bName = String(d.batch_name || "").toLowerCase();
        const batchTag =
          bName.includes("eve") || String(doc.id).endsWith("_EVE")
            ? "EVE"
            : "MOR";
        if (bKey) existingBatchKeys.add(`${todayKey}__${bKey}__${batchTag}`);
      });
    } catch (e) {}

    for (const sub of subs) {
      const st = String(sub.status || "Active").toLowerCase();
      if (st.includes("pause") || st.includes("cancel")) continue;

      const rawStart = String(
        sub.startDate || sub.createdAt || sub.created_at || todayKey,
      ).slice(0, 10);
      if (rawStart > todayKey) continue;

      const opDays =
        Array.isArray(sub.operatingDays) && sub.operatingDays.length > 0
          ? sub.operatingDays
          : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      if (!opDays.includes(todayDayName)) continue;

      const resolved =
        typeof window.getSubscriptionCupsForDate === "function"
          ? window.getSubscriptionCupsForDate(sub, todayKey)
          : {
              morningQty: Number(sub.morningQty ?? sub.morning_cups ?? 0),
              eveningQty: Number(sub.eveningQty ?? sub.evening_cups ?? 0),
            };

      const mQty = Number(resolved.morningQty || 0);
      const eQty = Number(resolved.eveningQty || 0);
      const rate = Number(sub.unitPrice || sub.ratePerCup || 12);
      const qualifiesSnacks =
        (mQty >= 7 && eQty >= 7) ||
        String(sub.complimentaryStatus || "").includes("Included");

      const bldgName = sub.buildingName || sub.name || "Office";
      const bldgUpper = String(bldgName).trim().toUpperCase();
      const custName = sub.name || bldgName;
      const phone = String(sub.phone || "")
        .replace(/\D/g, "")
        .slice(-10);

      const batchesToSync = [];
      if (mQty > 0) {
        batchesToSync.push({
          docId: `SUB_${sub.id}_${todayKey}_MOR`,
          batchTag: "MOR",
          batchName: "Morning Batch",
          slot: sub.morningDeliveryTime || "10:30 - 11:00 AM",
          qty: mQty,
          amount: mQty * rate,
          items: [
            { name: "Morning Tea (Subscription)", qty: mQty, price: rate },
          ],
          createdAt: `${todayKey}T06:00:00.000Z`,
        });
      }
      if (eQty > 0) {
        const eveItems = [
          { name: "Evening Tea (Subscription)", qty: eQty, price: rate },
        ];
        if (qualifiesSnacks) {
          eveItems.push({
            name: "Complimentary Boiled Pulses (Free)",
            qty: eQty,
            price: 0,
          });
        }
        batchesToSync.push({
          docId: `SUB_${sub.id}_${todayKey}_EVE`,
          batchTag: "EVE",
          batchName: "Evening Batch",
          slot: sub.eveningDeliveryTime || "04:30 - 05:00 PM",
          qty: eQty,
          amount: eQty * rate,
          items: eveItems,
          createdAt: `${todayKey}T06:05:00.000Z`,
        });
      }

      for (const b of batchesToSync) {
        const dedupKey = `${todayKey}__${bldgUpper}__${b.batchTag}`;
        if (existingBatchKeys.has(dedupKey)) continue;

        const docRef = db.collection("orders_rows").doc(b.docId);
        const existingDoc = await docRef.get();
        if (existingDoc.exists) {
          existingBatchKeys.add(dedupKey);
          continue;
        }

        await docRef.set({
          id: b.docId,
          subId: String(sub.id),
          order_source: "SUBSCRIPTION",
          batch_name: b.batchName,
          date: todayKey,
          delivery_date: todayKey,
          deliveryTime: b.slot,
          delivery_time_interval: b.slot,
          buildingName: bldgName,
          building_name: bldgName,
          customer_name: custName,
          guestName: custName,
          phone,
          items_json: b.items,
          total_amount: b.amount,
          unitPrice: rate,
          payment_status:
            String(sub.payment_status || "").toLowerCase() === "paid"
              ? "Paid"
              : "Pending",
          kitchen_status: "PREPARATION",
          kitchen_prepared: false,
          created_at: b.createdAt,
          updated_at: new Date().toISOString(),
        });
        existingBatchKeys.add(dedupKey);
      }
    }
  } catch (e) {
    console.error("Subscription live sync error:", e);
  } finally {
    isSyncingDailySubs = false;
  }
};
window.syncDatabaseSubscriptionsToOrdersRows =
  window.syncActiveSubscriptionsToLiveOrders;

// ================= GLOBAL MASTER SYNC & DRAGGABLE VEL ICON =================
window.syncData = async function () {
  window.showToast("Syncing all Admin Hub data with Firebase...");
  try {
    if (typeof loadCatalog === "function") await loadCatalog();
  } catch (e) {}
  try {
    if (typeof loadBuildings === "function") await loadBuildings();
  } catch (e) {}
  try {
    if (typeof loadSubscriptionsFromFirebase === "function")
      await loadSubscriptionsFromFirebase();
  } catch (e) {}
  try {
    if (typeof syncActiveSubscriptionsToLiveOrders === "function")
      await syncActiveSubscriptionsToLiveOrders();
  } catch (e) {}
  try {
    if (typeof loadOrdersForHistory === "function")
      await loadOrdersForHistory();
  } catch (e) {}
  try {
    if (typeof loadCustomersCRM === "function") await loadCustomersCRM();
  } catch (e) {}
  try {
    if (typeof window.loadCreditRequests === "function")
      await window.loadCreditRequests();
  } catch (e) {}
  try {
    if (typeof renderSubRequests === "function") renderSubRequests();
  } catch (e) {}
  try {
    if (typeof renderDashboards === "function") renderDashboards();
  } catch (e) {}
  try {
    if (typeof renderMasterLedger === "function") renderMasterLedger();
  } catch (e) {}
  window.showToast("All Admin Hub data synced! ✅");
};

function initDraggableVelFab() {
  const fab = document.getElementById("divine-fab");
  const popup = document.getElementById("fab-menu-popup");
  if (!fab || !popup || fab.dataset.dragBound) return;
  fab.dataset.dragBound = "true";

  let isDragging = false;
  let moved = false;
  let startX = 0,
    startY = 0,
    origLeft = 0,
    origTop = 0;

  const positionPopupNearFab = () => {
    const rect = fab.getBoundingClientRect();
    const popupW = 235;
    const leftPos = Math.min(
      Math.max(10, rect.left - popupW + rect.width),
      window.innerWidth - popupW - 10,
    );
    const topPos = rect.top > 280 ? rect.top - 255 : rect.bottom + 10;
    popup.style.left = `${leftPos}px`;
    popup.style.right = "auto";
    popup.style.top = `${Math.max(12, topPos)}px`;
    popup.style.bottom = "auto";
  };

  fab.addEventListener("pointerdown", (e) => {
    isDragging = true;
    moved = false;
    startX = e.clientX;
    startY = e.clientY;
    const rect = fab.getBoundingClientRect();
    origLeft = rect.left;
    origTop = rect.top;
    fab.setPointerCapture(e.pointerId);
  });

  fab.addEventListener("pointermove", (e) => {
    if (!isDragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) moved = true;
    if (!moved) return;

    const newLeft = Math.min(
      Math.max(8, origLeft + dx),
      window.innerWidth - fab.offsetWidth - 8,
    );
    const newTop = Math.min(
      Math.max(8, origTop + dy),
      window.innerHeight - fab.offsetHeight - 8,
    );
    fab.style.left = `${newLeft}px`;
    fab.style.top = `${newTop}px`;
    fab.style.right = "auto";
    fab.style.bottom = "auto";
    if (popup.classList.contains("open")) positionPopupNearFab();
  });

  fab.addEventListener("pointerup", (e) => {
    if (!isDragging) return;
    isDragging = false;
    fab.releasePointerCapture(e.pointerId);
    if (!moved) {
      positionPopupNearFab();
      popup.classList.toggle("open");
    }
  });
}

window.addEventListener("DOMContentLoaded", () => {
  const clockEl = document.getElementById("running-date-clock");
  if (clockEl) {
    const updateClock = () => {
      clockEl.innerText = new Date().toLocaleString("en-IN", {
        weekday: "short",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    };
    updateClock();
    setInterval(updateClock, 15000);
  }

  initDraggableVelFab();
  setTimeout(() => {
    window.syncData();
  }, 300);
});

window.openSafeWhatsApp = function (rawPhone, messageText) {
  const digits = String(rawPhone || "")
    .replace(/\D/g, "")
    .slice(-10);
  const encodedMsg = encodeURIComponent(String(messageText || ""));
  const url =
    digits.length === 10
      ? `https://api.whatsapp.com/send?phone=91${digits}&text=${encodedMsg}`
      : `https://api.whatsapp.com/send?text=${encodedMsg}`;
  window.open(url, "_blank");
};

window.sendWhatsAppTextOnly = function (rawPhone, messageText) {
  window.openSafeWhatsApp(rawPhone, messageText);
};

// ============================================================================
// SINGLE MAIN STORE OPEN / CLOSED TOGGLE (BOSS OVERRIDE - ANY TIME)
// ============================================================================
window.isMainKitchenClosed = false;

window.syncMainKitchenToggleUi = function (isClosed) {
  window.isMainKitchenClosed = Boolean(isClosed);
  const btn = document.getElementById("main-kitchen-toggle-btn");
  if (btn) {
    btn.style.fontSize = "11px";
    btn.style.whiteSpace = "nowrap";
    if (window.isMainKitchenClosed) {
      btn.innerHTML = "🔴 CLOSED";
      btn.style.background = "rgba(239, 68, 68, 0.2)";
      btn.style.borderColor = "#ef4444";
      btn.style.color = "#f87171";
    } else {
      btn.innerHTML = "🟢 OPEN";
      btn.style.background = "rgba(16, 185, 129, 0.18)";
      btn.style.borderColor = "#10b981";
      btn.style.color = "#34d399";
    }
  }
  const manualSel = document.getElementById("admin-kitchen-manual-status");
  if (manualSel) {
    manualSel.value = window.isMainKitchenClosed ? "closed" : "open";
  }
};

window.loadMainKitchenToggleState = async function () {
  try {
    if (typeof db === "undefined" || !db) return;
    const doc = await db.collection("settings").doc("kitchen_timing").get();
    if (doc.exists) {
      const data = doc.data() || {};
      const st = String(
        data.manual_status || data.status || "open",
      ).toLowerCase();
      window.syncMainKitchenToggleUi(st === "closed");
    }
  } catch (e) {}
};

window.toggleMainKitchenOpenClosed = async function () {
  const nextClosed = !Boolean(window.isMainKitchenClosed);
  window.syncMainKitchenToggleUi(nextClosed);
  try {
    if (typeof db !== "undefined" && db) {
      const payload = {
        manual_status: nextClosed ? "closed" : "open",
        status: nextClosed ? "closed" : "open",
        force_open_override: !nextClosed,
        updated_at: new Date().toISOString(),
      };
      await db
        .collection("settings")
        .doc("kitchen_timing")
        .set(payload, { merge: true });
      await db
        .collection("settings_rows")
        .doc("batch_timing_v1")
        .set(payload, { merge: true });
    }
    if (typeof showToast === "function") {
      showToast(
        nextClosed
          ? "🔴 Store set to CLOSED"
          : "🟢 Store set to OPEN (Live Now!)",
      );
    }
  } catch (e) {
    console.warn("Store toggle save notice:", e);
  }
};

window.addEventListener("DOMContentLoaded", () => {
  setTimeout(() => {
    window.loadMainKitchenToggleState();
  }, 600);
});

window.enableSearchableSelect = function (
  selectId,
  placeholder = "🔍 Search & pick...",
) {
  const sel = document.getElementById(selectId);
  if (!sel || sel.dataset.searchEnhanced === "true") return;
  sel.dataset.searchEnhanced = "true";

  const wrapper = document.createElement("div");
  wrapper.style.cssText =
    "display:flex; flex-direction:column; gap:6px; width:100%;";

  const searchInp = document.createElement("input");
  searchInp.type = "text";
  searchInp.placeholder = placeholder;
  searchInp.style.cssText =
    "padding:8px 11px; border-radius:8px; font-size:12px; font-weight:700; background:var(--surface, #111827); color:var(--text-main, #f8fafc); border:1.5px solid #38bdf8; outline:none;";

  const allOpts = Array.from(sel.options).map((opt) => ({
    value: opt.value,
    text: opt.text,
  }));

  searchInp.addEventListener("input", function () {
    const q = String(this.value || "")
      .toLowerCase()
      .trim();
    const curVal = sel.value;
    sel.innerHTML = "";

    const matches = allOpts.filter(
      (o) =>
        !q ||
        String(o.text || "")
          .toLowerCase()
          .includes(q),
    );

    if (matches.length === 0) {
      const emptyOpt = document.createElement("option");
      emptyOpt.value = "";
      emptyOpt.text = "No matching item found";
      sel.appendChild(emptyOpt);
      return;
    }

    matches.forEach((o) => {
      const optEl = document.createElement("option");
      optEl.value = o.value;
      optEl.text = o.text;
      if (o.value === curVal) optEl.selected = true;
      sel.appendChild(optEl);
    });

    if (matches.length === 1 && q) {
      sel.value = matches[0].value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });

  sel.parentNode.insertBefore(wrapper, sel);
  wrapper.appendChild(searchInp);
  wrapper.appendChild(sel);
};

window.verifyStaffLoginCredentials = function () {
  const userEl =
    document.getElementById("staff-login-user") ||
    document.getElementById("login-username") ||
    document.querySelector(
      'input[placeholder*="Username" i], input[type="text"]',
    );
  const passEl =
    document.getElementById("staff-login-pass") ||
    document.getElementById("login-password") ||
    document.querySelector('input[type="password"]');

  const u = String(userEl?.value || "suresh")
    .trim()
    .toLowerCase();
  const p = String(passEl?.value || "").trim();

  if (!u || !p) {
    if (typeof showToast === "function") {
      showToast("Username மற்றும் Password உள்ளிடவும்.", "danger");
    } else {
      alert("Username மற்றும் Password உள்ளிடவும்.");
    }
    return false;
  }

  const modal =
    document.getElementById("staff-login-modal") ||
    document.getElementById("login-modal") ||
    document.getElementById("detail-modal");
  if (modal) {
    modal.style.display = "none";
    modal.classList.remove("open", "active", "show");
  }

  sessionStorage.setItem("tastea_admin_logged_in", "1");
  sessionStorage.setItem("tastea_admin_user", u);

  if (typeof window.syncData === "function") {
    window.syncData();
  }
  return true;
};

// ============================================================================
// ZERO-READ MIDNIGHT AUTO-DATE WATCHER (AUTO-LOADS NEXT DAY SUBSCRIPTIONS)
// ============================================================================
(function initMidnightSubWatcher() {
  let lastCheckedDateKey = formatLocalDateKey(new Date());

  setInterval(async () => {
    const currentDateKey = formatLocalDateKey(new Date());
    if (currentDateKey === lastCheckedDateKey) return; // 0 Firebase reads

    lastCheckedDateKey = currentDateKey;
    try {
      if (typeof syncActiveSubscriptionsToLiveOrders === "function") {
        await syncActiveSubscriptionsToLiveOrders();
      }
      if (typeof loadOrdersForHistory === "function") {
        await loadOrdersForHistory();
      }
    } catch (e) {
      console.warn("Midnight auto-sync notice:", e);
    }
  }, 60000);
})();
