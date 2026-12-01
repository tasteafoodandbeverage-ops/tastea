// ============================================================================
// TASTEA ADMIN HUB: 1-CORE-FIREBASE.JS (5 MAIN TABS + DRAGGABLE VEL ICON)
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

// ================= 5 MAIN TABS SWITCHER & SUB-TAB ROUTER =================
window.switchTab = function (tabName) {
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
  if (tabName === "kitchen") {
    window.switchTab("live");
    if (typeof window.switchOrdersSubTab === "function")
      window.switchOrdersSubTab("kitchen");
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

  if (tabName === "dashboard" && typeof renderGrowthDashboard === "function")
    renderGrowthDashboard();
  if (tabName === "live" && typeof renderLiveOrdersTable === "function")
    renderLiveOrdersTable();
  if (tabName === "kitchen" && typeof renderKitchenHub === "function")
    renderKitchenHub();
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
  } else if (
    mainTab === "dashboard" &&
    subOption &&
    typeof setDashboardSubTab === "function"
  ) {
    const btn = document.querySelector(
      `#dash-subtabs-bar .filter-btn[data-dsub="${subOption}"]`,
    );
    setDashboardSubTab(subOption, btn);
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

// ================= 3-ID PROOF CREDIT LIMIT REQUESTS (INSIDE MASTER -> CRM) =================
window.creditRequestsCache = [];

window.loadCreditRequests = async function () {
  try {
    const snap = await db.collection("credit_limit_requests_rows").get();
    window.creditRequestsCache = [];
    snap.forEach((doc) => {
      window.creditRequestsCache.push({ id: doc.id, ...doc.data() });
    });
    renderCreditRequestsBannerInCRM();
  } catch (e) {
    console.warn("Credit requests load notice:", e);
  }
};

function renderCreditRequestsBannerInCRM() {
  const crmHost =
    document.getElementById("panel-crm-inner") ||
    document.getElementById("master-sub-crm");
  if (!crmHost) return;

  let box = document.getElementById("admin-credit-requests-box");
  if (!box) {
    box = document.createElement("div");
    box.id = "admin-credit-requests-box";
    box.style.marginBottom = "16px";
    crmHost.prepend(box);
  }

  const pendingReqs = (window.creditRequestsCache || []).filter(
    (r) => String(r.status || "").toLowerCase() !== "approved",
  );

  if (pendingReqs.length === 0) {
    box.innerHTML = "";
    return;
  }

  box.innerHTML = `
    <div style="background:rgba(245,158,11,0.12); border:2px solid var(--accent); padding:14px; border-radius:14px;">
      <h4 style="margin:0 0 10px 0; color:var(--accent); font-size:13.5px; display:flex; justify-content:space-between; align-items:center;">
        <span>💳 Pending Credit Limit Requests (${pendingReqs.length})</span>
        <span class="pill active">3 ID Proofs Verified</span>
      </h4>
      <div style="display:flex; flex-direction:column; gap:10px;">
        ${pendingReqs
          .map((r) => {
            const compId = r.company_id_filename || "Uploaded ✓";
            const govFront =
              r.gov_id_front_filename || r.gov_id_filename || "Uploaded ✓";
            const govBack = r.gov_id_back_filename || "Uploaded ✓";
            const bldg = r.building_name || r.company_details || "Office";
            const safeName = (r.customer_name || "Customer").replace(
              /'/g,
              "\\'",
            );
            const safeBldg = bldg.replace(/'/g, "\\'");

            return `
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; background:var(--bg-main); padding:12px 14px; border-radius:12px; border:1px solid var(--border);">
                <div>
                  <div style="font-size:13.5px;">
                    <strong>👤 ${r.customer_name || "Customer"}</strong>
                    <a href="tel:+91${r.phone || ""}" style="color:#38bdf8; font-weight:800; font-size:12px; margin-left:6px;">📞 +91 ${r.phone || "N/A"}</a>
                  </div>
                  <div style="font-size:11.5px; color:var(--accent); font-weight:800; margin-top:3px;">
                    🏢 Locked Office: ${bldg} | Requested: ₹${r.requested_limit || 5000}
                  </div>
                  <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:6px;">
                    <span style="background:rgba(16,185,129,0.15); color:#34d399; border:1px solid rgba(16,185,129,0.35); padding:2px 7px; border-radius:6px; font-size:10px; font-weight:800;">🪪 Office ID: ${compId}</span>
                    <span style="background:rgba(56,189,248,0.15); color:#38bdf8; border:1px solid rgba(56,189,248,0.35); padding:2px 7px; border-radius:6px; font-size:10px; font-weight:800;">🪪 Gov Front: ${govFront}</span>
                    <span style="background:rgba(168,85,247,0.15); color:#c084fc; border:1px solid rgba(168,85,247,0.35); padding:2px 7px; border-radius:6px; font-size:10px; font-weight:800;">🪪 Gov Back: ${govBack}</span>
                  </div>
                </div>
                <div style="display:flex; gap:6px; width:100%; max-width:240px;">
                  <button type="button" class="btn" style="flex:1; background:#34d399; color:#060913; padding:8px 12px; font-size:11.5px; font-weight:900;" onclick="approveCreditRequest('${r.id}', '${r.phone || ""}', '${safeName}', '${safeBldg}', ${Number(r.requested_limit || 2000)})">
                    ✅ Approve Limit
                  </button>
                  <button type="button" class="btn btn-danger" style="padding:8px 12px; font-size:11.5px;" onclick="rejectCreditRequest('${r.id}')">✕</button>
                </div>
              </div>`;
          })
          .join("")}
      </div>
    </div>
  `;
}

window.approveCreditRequest = async function (
  reqId,
  phone,
  custName,
  bldgName,
  defaultLimit,
) {
  const limitStr = prompt(
    `Enter approved weekly credit limit (₹) for ${custName} (${phone}) at ${bldgName}:`,
    defaultLimit || 2000,
  );
  if (limitStr === null) return;
  const approvedLimit = Number(limitStr);
  if (isNaN(approvedLimit) || approvedLimit <= 0) {
    return window.showToast("Please enter a valid credit limit!", "danger");
  }

  const now = new Date();
  const daysUntilSat = (6 - now.getDay() + 7) % 7 || 7;
  const nextSat = new Date(now);
  nextSat.setDate(now.getDate() + daysUntilSat);
  const defaultBillingDate = nextSat.toISOString().slice(0, 10);

  const billingDateStr = prompt(
    `Billing / Due Date (Saturday) for ${custName} (YYYY-MM-DD):`,
    defaultBillingDate,
  );
  if (billingDateStr === null) return;

  try {
    const cleanPh = String(phone || "")
      .replace(/\D/g, "")
      .slice(-10);
    if (cleanPh.length === 10) {
      await db
        .collection("customers_rows")
        .doc(cleanPh)
        .set(
          {
            customer_name: custName,
            phone: cleanPh,
            building_name: bldgName,
            credit_limit: approvedLimit,
            credit_billing_day: "Saturday",
            next_billing_date: billingDateStr.trim() || defaultBillingDate,
            updated_at: new Date().toISOString(),
          },
          { merge: true },
        );
    }
    await db.collection("credit_limit_requests_rows").doc(reqId).delete();
    window.showToast(
      `Approved ₹${approvedLimit} Limit (Billing: ${billingDateStr || defaultBillingDate})! 🎉`,
    );
    await window.loadCreditRequests();
    if (typeof loadCustomersCRM === "function") await loadCustomersCRM();
  } catch (e) {
    window.showToast("Failed to approve credit request.", "danger");
  }
};

window.rejectCreditRequest = async function (reqId) {
  if (!confirm("Delete this credit limit request?")) return;
  try {
    await db.collection("credit_limit_requests_rows").doc(reqId).delete();
    await window.loadCreditRequests();
    window.showToast("Credit request removed.");
  } catch (e) {}
};

// ================= AUTOMATED WEEKLY SUBSCRIPTION SYNC =================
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
  if (isSyncingDailySubs) return;
  isSyncingDailySubs = true;

  try {
    const subSnap = await db.collection("subscriptions_rows").get();
    const subMap = new Map();
    subSnap.forEach((docSnap) => {
      subMap.set(docSnap.id, { id: docSnap.id, ...docSnap.data() });
    });

    if (subMap.size === 0) {
      isSyncingDailySubs = false;
      return;
    }

    const weekDates = getCurrentWeekDatesUpToToday();
    if (weekDates.length === 0) {
      isSyncingDailySubs = false;
      return;
    }

    const existingOrdersSnap = await db.collection("orders_rows").get();
    const existingKeys = new Set();
    const batch = db.batch();
    let batchOpsCount = 0;

    existingOrdersSnap.forEach((docSnap) => {
      const d = docSnap.data();
      existingKeys.add(docSnap.id);
      if (d.date && d.subId && d.deliveryBatch) {
        existingKeys.add(
          `SUB_${d.date}_${d.subId}_${String(d.deliveryBatch).toUpperCase()}`,
        );
      }
    });

    const todayKey = formatLocalDateKey(new Date());

    subMap.forEach((sub) => {
      const st = String(sub.status || "Active").toLowerCase();
      if (st !== "active" && st !== "approved") return;

      const subId = String(sub.id);
      const morningQty = Number(
        sub.morningQty ?? sub.morning_cups ?? sub.morning ?? 0,
      );
      const eveningQty = Number(
        sub.eveningQty ?? sub.evening_cups ?? sub.evening ?? 0,
      );
      const morningActive = sub.morningActive !== false && morningQty > 0;
      const eveningActive = sub.eveningActive !== false && eveningQty > 0;

      const unitPrice = Number(sub.unitPrice || sub.ratePerCup || 12);
      const planName = sub.planName || sub.plan || "Corporate Tea Pass";
      const buildingName =
        sub.buildingName || sub.building_name || sub.name || "Office";
      const customerName = sub.name || sub.customerName || buildingName;
      const phone = sub.phone || sub.contact || SUPER_ADMIN_PHONE;
      const mornSlot =
        sub.morningDeliveryTime || sub.morningTime || "10:30 - 11:00 AM";
      const eveSlot =
        sub.eveningDeliveryTime || sub.eveningTime || "04:00 - 04:30 PM";

      const opDays =
        Array.isArray(sub.operatingDays) && sub.operatingDays.length > 0
          ? sub.operatingDays
          : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      const pausedDays = Array.isArray(sub.pausedDays) ? sub.pausedDays : [];
      const pausedDates = Array.isArray(sub.pausedDates) ? sub.pausedDates : [];

      weekDates.forEach(({ dateKey, dayName, mmdd }) => {
        if (sub.startDate && sub.startDate > dateKey) return;
        if (!opDays.includes(dayName)) return;
        if (pausedDays.includes(dayName) || pausedDates.includes(dateKey))
          return;

        const isPastDate = dateKey < todayKey;
        const defaultKitchenStage = isPastDate ? "DELIVERED" : "PREPARATION";

        const morDocId = `SUB_${dateKey}_${subId}_MORNING`;
        if (morningActive && !existingKeys.has(morDocId)) {
          batch.set(db.collection("orders_rows").doc(morDocId), {
            id: morDocId,
            bill_no: `#SUB-M-${mmdd}`,
            subId: subId,
            guestName: customerName,
            customer_name: customerName,
            phone: phone,
            buildingName: buildingName,
            building_name: buildingName,
            batch_name: "Morning Batch (9:00 AM - 12:00 PM)",
            deliveryBatch: "Morning",
            deliveryTime: mornSlot,
            slotTime: mornSlot,
            items_json: [
              {
                name: `${planName} (Morning Tea)`,
                qty: morningQty,
                price: unitPrice,
                category: "beverages",
              },
            ],
            total_amount: morningQty * unitPrice,
            payment_mode: "Subscription Pass",
            payment_status: "Pending",
            order_source: "SUBSCRIPTION",
            kitchen_status: defaultKitchenStage,
            date: dateKey,
            created_at: `${dateKey}T09:00:00.000Z`,
          });
          existingKeys.add(morDocId);
          batchOpsCount++;
        }

        const eveDocId = `SUB_${dateKey}_${subId}_EVENING`;
        if (eveningActive && !existingKeys.has(eveDocId)) {
          const eveItems = [
            {
              name: `${planName} (Evening Tea)`,
              qty: eveningQty,
              price: unitPrice,
              category: "beverages",
            },
          ];
          if (morningActive && morningQty >= 7 && eveningQty >= 7) {
            eveItems.push({
              name: "Complimentary Boiled Pulses (FREE)",
              qty: eveningQty,
              price: 0,
              category: "snacks",
            });
          }
          batch.set(db.collection("orders_rows").doc(eveDocId), {
            id: eveDocId,
            bill_no: `#SUB-E-${mmdd}`,
            subId: subId,
            guestName: customerName,
            customer_name: customerName,
            phone: phone,
            buildingName: buildingName,
            building_name: buildingName,
            batch_name: "Evening Batch (3:00 PM - 6:00 PM)",
            deliveryBatch: "Evening",
            deliveryTime: eveSlot,
            slotTime: eveSlot,
            items_json: eveItems,
            total_amount: eveningQty * unitPrice,
            payment_mode: "Subscription Pass",
            payment_status: "Pending",
            order_source: "SUBSCRIPTION",
            kitchen_status: defaultKitchenStage,
            date: dateKey,
            created_at: `${dateKey}T15:00:00.000Z`,
          });
          existingKeys.add(eveDocId);
          batchOpsCount++;
        }
      });
    });

    if (batchOpsCount > 0) {
      await batch.commit();
      window.showToast(
        `Synced ${batchOpsCount} recurring subscription order(s)! ✅`,
      );
    }
    if (typeof loadOrdersForHistory === "function")
      await loadOrdersForHistory();
  } catch (err) {
    console.error("Error syncing weekly subscriptions:", err);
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
    if (typeof window.syncActiveSubscriptionsToLiveOrders === "function")
      await window.syncActiveSubscriptionsToLiveOrders();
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
    if (typeof renderKitchenHub === "function") await renderKitchenHub();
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
// SINGLE MAIN KITCHEN OPEN / CLOSED TOGGLE (TRUE BOSS OVERRIDE - ANY TIME)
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
          ? "🔴 Kitchen set to CLOSED"
          : "🟢 Kitchen set to OPEN (Live Now!)",
      );
    }
  } catch (e) {
    console.warn("Kitchen toggle save notice:", e);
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
