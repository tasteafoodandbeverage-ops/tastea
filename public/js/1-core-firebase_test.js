// ============================================================================
// PRIORITY 1: CORE FIREBASE INIT, GLOBAL STATE, NAVIGATION & BOOTSTRAPPER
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
  .then(() => {
    console.log("Authenticated successfully with Firebase.");
  })
  .catch((error) => {
    console.error("Authentication failed:", error);
  });

// ================= GLOBAL STATE & CONSTANTS =================
const SUPER_ADMIN_PHONE = "8754991879";
const SUB_KEY = "dailybasket_subscriptions_v1";
const PLAN_KEY = "dailybasket_plans_v1";
const STAFF_ROLES_KEY = "tastea_staff_roles_v1";
const defaultPlans = [];

let masterCatalog = [];
let registeredBuildings = [];
let cachedCustomers = [];
let firebaseOrdersCache = [];
let currentBannerFilter = "carousel";
let staffRolesList = [];
let auditLogsList = [];

// POS State Variables
let posCart = [];
let posSavedHeader = null;
let posCategoryFilter = "all";
let posDietaryFilter = "all";
let posGeneratedOtp = null;

// Social & Subscription State Variables
let whatsAppTemplates = [];
let storefrontBanners = [];
let activePausedDatesList = [];
let activeDaySnacksList = [];
let customMeasurementUnits = [];

// CRM & Ledger Filter State Variables
let currentLedgerFilter = "all";
let activeCrmSearchQuery = "";
let activeCrmFilterMode = "all";
let activeModalCustomerId = null;
let activeModalOrderFilter = "all";
let waBroadcastQueue = [];
let waQueueCurrentIndex = 0;
let isSyncingDailySubs = false;

// ================= SHARED STORAGE HELPERS =================
function getPlans() {
  try {
    let x = JSON.parse(localStorage.getItem(PLAN_KEY));
    return Array.isArray(x) ? x : defaultPlans;
  } catch (e) {
    return defaultPlans;
  }
}

function savePlans(x) {
  localStorage.setItem(PLAN_KEY, JSON.stringify(x));
  db.collection("settings")
    .doc("subscription_plans_v1")
    .set({
      plans: x,
      updated_at: new Date().toISOString(),
    })
    .catch(() => {});
}

function getSubs() {
  try {
    return JSON.parse(localStorage.getItem(SUB_KEY)) || [];
  } catch (e) {
    return [];
  }
}

function saveSubs(x) {
  localStorage.setItem(SUB_KEY, JSON.stringify(x));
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

// ================= GLOBAL UI UTILITIES & CLOCK =================
function getFormattedDate(dateObj) {
  return dateObj.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function playHighVolumeAlertSound() {
  try {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();

    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(880, audioCtx.currentTime);
    gainNode.gain.setValueAtTime(1.0, audioCtx.currentTime);

    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    oscillator.start();
    oscillator.stop(audioCtx.currentTime + 0.6);
  } catch (e) {
    console.log("Audio alert failed:", e);
  }
}

function verifyTabPermission(tabName, actionType = "write") {
  return true;
}

setInterval(() => {
  const now = new Date();
  const options = {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  };
  const clockEl = document.getElementById("running-date-clock");
  if (clockEl) {
    clockEl.innerText = `📅 ${now.toLocaleDateString("en-IN", options)} | 🕒 ${now.toLocaleTimeString()}`;
  }
}, 1000);

function showToast(message, type = "success") {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const toast = document.createElement("div");
  toast.style.cssText = `
    background: ${type === "danger" ? "#ef4444" : "#0f172a"};
    color: #f8fafc; border: 1.5px solid ${type === "danger" ? "#f87171" : "#f59e0b"};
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
}

function toggleCollapsibleForm(formId) {
  document.getElementById(formId)?.classList.toggle("open");
}

function closeDetailModal() {
  const modal = document.getElementById("detail-modal");
  if (modal) modal.style.display = "none";
}

// ================= CORE NAVIGATION & SUB-TAB ROUTING =================
function switchTab(id) {
  const tabId = id === "dispatch" ? "pos" : id;

  document.querySelectorAll("section.panel").forEach((panel) => {
    panel.classList.remove("active");
    panel.style.display = "none";
  });

  const targetPanel = document.getElementById("panel-" + tabId);
  if (targetPanel) {
    targetPanel.classList.add("active");
    targetPanel.style.display = "block";

    const parentPanel = targetPanel.parentElement?.closest("section.panel");
    if (parentPanel && parentPanel !== targetPanel) {
      parentPanel.style.display = "block";
      Array.from(parentPanel.children).forEach((child) => {
        if (child !== targetPanel && !child.contains(targetPanel)) {
          child.style.display = "none";
        }
      });
    } else if (tabId === "pos") {
      Array.from(targetPanel.children).forEach((child) => {
        if (child.classList.contains("card")) child.style.display = "block";
      });
      const activeSub =
        targetPanel.querySelector(".pos-subpanel.active") ||
        document.getElementById("pos-sub-delivery");
      if (activeSub) activeSub.style.display = "block";
    }
  }

  if (tabId === "crm" && typeof applyCrmSearchAndFilters === "function") {
    applyCrmSearchAndFilters();
  }

  document.querySelectorAll("#fab-menu-popup .fab-menu-item").forEach((btn) => {
    btn.classList.remove("active");
  });
  const activeMenuBtn = document.getElementById("menu-" + tabId);
  if (activeMenuBtn) activeMenuBtn.classList.add("active");

  const fabMenu = document.getElementById("fab-menu-popup");
  if (fabMenu) fabMenu.classList.remove("open");
}

function switchMasterSub(subType, btn) {
  if (btn && btn.parentElement) {
    btn.parentElement
      .querySelectorAll(".filter-btn")
      .forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
  }
  document
    .querySelectorAll(".master-subpanel")
    .forEach((p) => p.classList.remove("active"));
  document.getElementById(`master-sub-${subType}`)?.classList.add("active");
}

function switchPosSub(subType, btn) {
  if (btn && btn.parentElement) {
    btn.parentElement
      .querySelectorAll(".filter-btn")
      .forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
  }

  document
    .querySelectorAll("#panel-pos .pos-subpanel, #panel-pos .dispatch-subpanel")
    .forEach((p) => {
      p.classList.remove("active");
      p.style.display = "none";
    });

  const target = document.getElementById(`pos-sub-${subType}`);
  if (target) {
    target.classList.add("active");
    target.style.display = "block";
  }

  if (subType === "order" && typeof renderPosOrderProducts === "function")
    renderPosOrderProducts();
  if (subType === "delivery" && typeof renderActiveDeliveries === "function")
    renderActiveDeliveries();
  if (subType === "finance" && typeof renderFinanceInvoices === "function")
    renderFinanceInvoices();
}

function switchDispatchSub(subType, btn) {
  switchPosSub(subType, btn);
}

function jumpToLedgerSub(filterType) {
  switchTab("ledger");
  const btn = document.querySelector(
    `#ledger-subtabs-bar .filter-btn[data-lsub="${filterType}"]`,
  );
  if (typeof setLedgerFilter === "function") {
    setLedgerFilter(filterType, btn);
  }
}

function jumpToSubFilter(statusVal) {
  switchTab("subscription");
  const reqTabBtn = document.querySelector(
    '#panel-subscription .tab[data-tab="requests"]',
  );
  if (reqTabBtn) reqTabBtn.click();
  const statusSelect = document.getElementById("sub-statusFilter");
  if (statusSelect) {
    statusSelect.value = statusVal;
    if (typeof renderSubRequests === "function") renderSubRequests();
  }
}

window.navigateToAdminSection = function (sectionName, subTabFilter) {
  const sec = String(sectionName || "").toUpperCase();
  const sub = String(subTabFilter || "").toUpperCase();

  if (sec.includes("SUBSCRIPTION")) {
    if (sub.includes("ACTIVE")) {
      jumpToSubFilter("Active");
    } else if (sub.includes("REQUEST") || sub.includes("PENDING")) {
      jumpToSubFilter("Pending");
    } else {
      switchTab("subscription");
    }
  } else if (sec.includes("MASTER") || sec.includes("BUILDING")) {
    switchTab("master");
    const bldgBtn = document.querySelectorAll("#panel-master .filter-btn")[1];
    if (bldgBtn) switchMasterSub("buildings", bldgBtn);
  } else if (sec.includes("LEDGER")) {
    switchTab("ledger");
    if (sub.includes("COLLECTED")) {
      jumpToLedgerSub("collected");
    } else if (sub.includes("PENDING")) {
      jumpToLedgerSub("pending");
    } else if (sub.includes("SUBSCRIPTION")) {
      jumpToLedgerSub("subscription");
    } else {
      jumpToLedgerSub("all");
    }
  }
};

// ================= DRAGGABLE FAB MENU =================
const fab = document.getElementById("divine-fab");
const menuPopup = document.getElementById("fab-menu-popup");
let isDrag = false,
  startX,
  startY,
  initX,
  initY,
  dist = 0;

function startDrag(e) {
  isDrag = true;
  dist = 0;
  const clientX = e.type === "touchstart" ? e.touches[0].clientX : e.clientX;
  const clientY = e.type === "touchstart" ? e.touches[0].clientY : e.clientY;
  startX = clientX;
  startY = clientY;
  const rect = fab.getBoundingClientRect();
  initX = rect.left;
  initY = rect.top;
  fab.style.bottom = "auto";
  fab.style.right = "auto";
  fab.style.left = initX + "px";
  fab.style.top = initY + "px";
  menuPopup?.classList.remove("open");
  document.addEventListener("mousemove", onDrag);
  document.addEventListener("mouseup", endDrag);
  document.addEventListener("touchmove", onDrag, { passive: false });
  document.addEventListener("touchend", endDrag);
}

function onDrag(e) {
  if (!isDrag) return;
  const clientX = e.type.includes("touch")
    ? e.touches[0]
      ? e.touches[0].clientX
      : startX
    : e.clientX;
  const clientY = e.type.includes("touch")
    ? e.touches[0]
      ? e.touches[0].clientY
      : startY
    : e.clientY;
  const dx = clientX - startX,
    dy = clientY - startY;
  dist += Math.abs(dx) + Math.abs(dy);
  let nx = Math.max(
    10,
    Math.min(initX + dx, window.innerWidth - fab.offsetWidth - 10),
  );
  let ny = Math.max(
    10,
    Math.min(initY + dy, window.innerHeight - fab.offsetHeight - 10),
  );
  fab.style.left = nx + "px";
  fab.style.top = ny + "px";
}

function endDrag() {
  if (!isDrag) return;
  isDrag = false;
  document.removeEventListener("mousemove", onDrag);
  document.removeEventListener("mouseup", endDrag);
  document.removeEventListener("touchmove", onDrag);
  document.removeEventListener("touchend", endDrag);
  const rect = fab.getBoundingClientRect();
  const screenWidth = window.innerWidth,
    screenHeight = window.innerHeight;
  const isLeft = rect.left + rect.width / 2 < screenWidth / 2;
  const targetX = isLeft ? 10 : screenWidth - rect.width - 10;
  const targetY = Math.max(
    10,
    Math.min(rect.top, screenHeight - rect.height - 10),
  );
  fab.style.left = targetX + "px";
  fab.style.top = targetY + "px";

  if (dist < 8) {
    const willOpen = !menuPopup?.classList.contains("open");
    if (willOpen) {
      menuPopup?.classList.add("open");
      const menuWidth = 250,
        menuHeight = menuPopup.offsetHeight || 300;
      let menuLeft = isLeft
        ? targetX + rect.width + 8
        : targetX - menuWidth - 8;
      if (menuLeft < 10) menuLeft = 10;
      if (menuLeft + menuWidth > screenWidth - 10)
        menuLeft = screenWidth - menuWidth - 10;
      let menuTop = targetY;
      if (targetY + menuHeight > screenHeight - 10)
        menuTop = screenHeight - menuHeight - 10;
      menuPopup.style.left = menuLeft + "px";
      menuPopup.style.top = Math.max(10, menuTop) + "px";
      menuPopup.style.bottom = "auto";
    } else {
      menuPopup?.classList.remove("open");
    }
  }
}

fab?.addEventListener("mousedown", startDrag);
fab?.addEventListener("touchstart", startDrag, { passive: true });

// ================= MASTER SYNC & INITIALIZATION =================
async function syncData() {
  showToast("Syncing live data with Firebase...");
  try {
    if (typeof loadCatalog === "function") await loadCatalog();
  } catch (e) {}
  try {
    if (typeof loadBuildings === "function") await loadBuildings();
  } catch (e) {}
  try {
    if (typeof loadOrdersForHistory === "function")
      await loadOrdersForHistory();
  } catch (e) {}
  try {
    if (typeof loadCustomersCRM === "function") await loadCustomersCRM();
  } catch (e) {}
  try {
    if (typeof renderSubRequests === "function") renderSubRequests();
  } catch (e) {}
  try {
    if (typeof renderDashboards === "function") renderDashboards();
  } catch (e) {}
  showToast("All hub data synced! ✅");
}

window.addEventListener("DOMContentLoaded", async () => {
  const startDateEl = document.getElementById("comp-sub-startdate");
  if (startDateEl) {
    startDateEl.value = new Date().toISOString().split("T")[0];
  }

  try {
    if (typeof loadCatalog === "function") await loadCatalog();
  } catch (e) {
    console.error("Catalog load error:", e);
  }

  try {
    if (typeof loadBuildings === "function") await loadBuildings();
  } catch (e) {
    console.error("Buildings load error:", e);
  }

  try {
    if (typeof loadOrdersForHistory === "function")
      await loadOrdersForHistory();
  } catch (e) {
    console.error("Orders load error:", e);
  }

  try {
    if (typeof loadCustomersCRM === "function") await loadCustomersCRM();
  } catch (e) {
    console.error("Customers load error:", e);
  }

  try {
    if (typeof r3nP5oFahNL86vESFrkKjmuupsQa1mPzN7 === "function") {
      r3nP5oFahNL86vESFrkKjmuupsQa1mPzN7();
    }
  } catch (e) {
    console.error("Kitchen render error:", e);
  }

  try {
    if (typeof loadSubscriptionsFromFirebase === "function")
      await loadSubscriptionsFromFirebase();
    if (typeof loadPlansFromFirebase === "function")
      await loadPlansFromFirebase();
    if (typeof loadMeasurementUnitsFromDB === "function")
      await loadMeasurementUnitsFromDB();
  } catch (e) {
    console.error("Firebase Sub/Plan sync error:", e);
  }

  try {
    if (typeof populateCompanyPlanDropdowns === "function")
      populateCompanyPlanDropdowns();
    if (typeof renderSubRequests === "function") renderSubRequests();
    if (typeof renderPlansList === "function") renderPlansList();
    if (typeof renderMasterLedger === "function") renderMasterLedger();
    if (typeof renderWhatsAppTemplatesUI === "function")
      renderWhatsAppTemplatesUI();
    if (typeof renderBannersAdminUI === "function") renderBannersAdminUI();
    if (typeof renderPosOrderProducts === "function") renderPosOrderProducts();
    if (typeof renderPosCrmTable === "function")
      renderPosCrmTable(cachedCustomers);
    if (typeof renderRolesAndCashHub === "function") renderRolesAndCashHub();
  } catch (e) {
    console.error("UI Render error:", e);
  }

  switchTab("live");

  if (typeof renderUnifiedAdminSystem === "function") {
    setTimeout(renderUnifiedAdminSystem, 900);
  }
});
