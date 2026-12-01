// 1. FIREBASE INITIALIZATION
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
  .then(() => console.log("Authenticated with Firebase."))
  .catch((err) => console.error("Auth error:", err));

// 2. GLOBAL STATE & CONSTANTS
const ADMIN_WHATSAPP_NUMBER = "918754991879";

let allProductsCache = [];
let dbOfferPricesMap = {};
let buildingOfferPrices = {};
let activeMainView = "hot-menu";
let activeCategory = "snacks";
let activeSubCategory = "all";
let activeBatchFilter = "morning";
let cart = {};
let currentUserRecord = null;
let currentBuildingDeliveryCharges = 0;
let isCurrentBuildingSubEnabled = false;
let isBuildingApprovedAndPriced = true;
let activeOtpCode = "";
let html5QrLiveInstance = null;
let selectedCheckoutPaymentMode = "Pay Now";
let checkoutSelectedBatchKey = "morning";
let selectedCheckoutSlotPill = "";
let unsubscribeLedgerOrders = null;
let unsubscribeLedgerCustomer = null;
let deferredPwaPrompt = null;
let pwaReminderTimer = null;

let batchCutoffsConfig = {
  morBuffer: 30,
  eveBuffer: 30,
  kitchenManualClosed: false,
  kitchenOpenMins: 9 * 60,
  kitchenCloseMins: 21 * 60,
  morIntervals: [
    "09:00 - 09:30 AM",
    "09:30 - 10:00 AM",
    "10:00 - 10:30 AM",
    "10:30 - 11:00 AM",
    "11:00 - 11:30 AM",
    "11:30 - 12:00 PM",
  ],
  eveIntervals: [
    "03:00 - 03:30 PM",
    "03:30 - 04:00 PM",
    "04:00 - 04:30 PM",
    "04:30 - 05:00 PM",
    "05:00 - 05:30 PM",
    "05:30 - 06:00 PM",
    "06:00 - 06:30 PM",
    "06:30 - 07:00 PM",
    "07:00 - 07:30 PM",
    "07:30 - 08:00 PM",
    "08:00 - 08:30 PM",
    "08:30 - 09:00 PM",
  ],
};

let buildingBatches = [];

// 3. PERMANENT QR BUILDING LOCK & URL PARSER
function isRealBuildingName(name) {
  if (!name) return false;
  const upper = String(name).trim().toUpperCase();
  return (
    upper !== "" &&
    upper !== "OFFICE" &&
    upper !== "MAIN OFFICE" &&
    upper !== "NOT SCANNED" &&
    upper !== "SCAN QR STANDEE" &&
    upper !== "TAP TO SCAN OFFICE QR" &&
    upper !== "GUEST"
  );
}

function extractCleanBuildingName(raw) {
  if (!raw) return "";
  let text = String(raw).trim();
  if (
    text.includes("http://") ||
    text.includes("https://") ||
    text.includes("?")
  ) {
    try {
      const urlObj = new URL(
        text.startsWith("http") ? text : "https://tasteasnacks.in/" + text,
      );
      const bParam =
        urlObj.searchParams.get("building") ||
        urlObj.searchParams.get("BUILDING") ||
        urlObj.searchParams.get("bldg");
      if (bParam) text = decodeURIComponent(bParam);
    } catch (e) {
      const match = text.match(/[?&](?:building|bldg)=([^&]+)/i);
      if (match && match[1]) text = decodeURIComponent(match[1]);
    }
  }
  return text.split("|")[0].trim().toUpperCase();
}

(function parseUrlQrParamsOnLoad() {
  const params = new URLSearchParams(window.location.search);
  const rawBldg =
    params.get("building") ||
    params.get("BUILDING") ||
    params.get("bldg") ||
    params.get("b");
  const rawFloor =
    params.get("floor") || params.get("tag") || params.get("desk") || "";
  const rawBldgId = params.get("bldgId") || "";
  const hasSharedItem = Boolean(
    params.get("item") ||
    params.get("product") ||
    params.get("id") ||
    params.get("p"),
  );

  if (rawBldg) {
    const cleanBldg = extractCleanBuildingName(rawBldg);
    const cleanFloor = decodeURIComponent(rawFloor).trim();
    if (isRealBuildingName(cleanBldg)) {
      localStorage.setItem("tastea_building", cleanBldg);
      localStorage.setItem("tastea_building_raw", cleanBldg);
      localStorage.setItem("tastea_qr_permanent_lock", cleanBldg);
      localStorage.setItem("tastea_qr_scanned_lock", "true");
      if (cleanFloor) {
        localStorage.setItem("tastea_user_desk", cleanFloor);
        localStorage.setItem("tastea_floor", cleanFloor);
      }
      if (rawBldgId) {
        localStorage.setItem("tastea_bldg_id", rawBldgId.trim());
      }
      if (!hasSharedItem) {
        window.history.replaceState(
          {},
          document.title,
          window.location.pathname,
        );
      }
    }
  }
})();

let currentBuilding = extractCleanBuildingName(
  localStorage.getItem("tastea_qr_permanent_lock") ||
    localStorage.getItem("tastea_building") ||
    "",
);
if (!isRealBuildingName(currentBuilding)) {
  currentBuilding = "";
  localStorage.removeItem("tastea_building");
} else {
  localStorage.setItem("tastea_building", currentBuilding);
}

window.TasteaApp = {
  get cart() {
    return cart;
  },
  get allProductsCache() {
    return allProductsCache;
  },
  get currentBuilding() {
    return currentBuilding;
  },
  get currentUserRecord() {
    return currentUserRecord;
  },
};

function showToast(message, type = "success") {
  const oldModal = document.getElementById("tasteaSimpleAlertModal");
  if (oldModal) oldModal.remove();
  document.getElementById("center-alert-modal")?.classList.add("hidden");

  let cleanMsg = String(message || "");
  const lower = cleanMsg.toLowerCase();
  const isError =
    type === "danger" ||
    type === "error" ||
    lower.includes("error") ||
    lower.includes("fail") ||
    lower.includes("invalid") ||
    lower.includes("cannot") ||
    lower.includes("please");

  let iconHtml = isError
    ? `<i class="fa-solid fa-triangle-exclamation"></i>`
    : `<i class="fa-solid fa-check"></i>`;
  let accentColor = isError ? "#db2777" : "#581c87";
  let iconBg = isError ? "#fdf2f8" : "#f3e8ff";
  let iconColor = isError ? "#db2777" : "#059669";

  if (isError) {
    if (
      lower.includes("slot") ||
      lower.includes("time") ||
      lower.includes("நேரம்")
    ) {
      cleanMsg = "டெலிவரி நேரத்தைத் தேர்வு செய்யவும்\n(Select Delivery Time)";
      iconHtml = `<i class="fa-solid fa-clock"></i>`;
      accentColor = "#581c87";
      iconBg = "#f3e8ff";
      iconColor = "#581c87";
    } else if (
      lower.includes("qr") ||
      lower.includes("building") ||
      lower.includes("scan")
    ) {
      cleanMsg = "உங்கள் ஆபீஸ் QR கோடை ஸ்கேன் செய்யவும்\n(Scan Office QR)";
      iconHtml = `<i class="fa-solid fa-qrcode"></i>`;
    } else if (
      lower.includes("closed") ||
      lower.includes("cutoff") ||
      lower.includes("முடிந்தது")
    ) {
      cleanMsg = "கிச்சன் மூடப்பட்டுள்ளது\n(Kitchen Closed)";
      iconHtml = `<i class="fa-solid fa-lock"></i>`;
    } else if (
      lower.includes("cart is empty") ||
      lower.includes("empty") ||
      lower.includes("பொருள்")
    ) {
      cleanMsg =
        "முதலில் உணவுப் பொருட்களைத் தேர்வு செய்யவும்\n(Select Items First)";
      iconHtml = `<i class="fa-solid fa-cart-shopping"></i>`;
      accentColor = "#581c87";
      iconBg = "#f3e8ff";
      iconColor = "#581c87";
    } else if (
      lower.includes("login") ||
      lower.includes("phone") ||
      lower.includes("mobile") ||
      lower.includes("whatsapp")
    ) {
      cleanMsg = "உங்கள் மொபைல் எண்ணை பதிவு செய்யவும்\n(Verify Mobile Number)";
      iconHtml = `<i class="fa-solid fa-mobile-screen-button"></i>`;
      accentColor = "#581c87";
      iconBg = "#f3e8ff";
      iconColor = "#581c87";
    }
  } else {
    if (lower.includes("building permanently locked")) {
      cleanMsg = `ஆபீஸ் பில்டிங் இணைக்கப்பட்டது\n(${currentBuilding})`;
    } else if (
      lower.includes("phone verified") ||
      lower.includes("account verified")
    ) {
      cleanMsg = "மொபைல் எண் சரிபார்க்கப்பட்டது\n(Mobile Verified)";
    }
  }

  const overlay = document.createElement("div");
  overlay.id = "tasteaSimpleAlertModal";
  overlay.style.cssText =
    "position:fixed;inset:0;background:rgba(15,23,42,0.68);z-index:999999;display:flex;align-items:center;justify-content:center;padding:20px;backdrop-filter:blur(6px);";

  overlay.innerHTML = `
        <div style="background:#ffffff;border:1.5px solid ${accentColor};border-radius:24px;max-width:320px;width:100%;padding:22px 20px;text-align:center;box-shadow:0 20px 45px rgba(15,23,42,0.22);">
          <div style="width:54px;height:54px;border-radius:999px;background:${iconBg};color:${iconColor};display:flex;align-items:center;justify-content:center;font-size:24px;margin:0 auto 14px auto;">
            ${iconHtml}
          </div>
          <div style="color:#111827;font-size:14.5px;font-weight:800;line-height:1.45;margin-bottom:18px;white-space:pre-line;">${cleanMsg}</div>
          <button id="tasteaAlertOkBtn" style="width:100%;padding:12px;background:linear-gradient(135deg,#581c87 0%,#7e22ce 100%);color:#ffffff;font-weight:900;font-size:13.5px;border:none;border-radius:14px;cursor:pointer;letter-spacing:0.4px;">
            OK
          </button>
        </div>
      `;

  document.body.appendChild(overlay);
  document.getElementById("tasteaAlertOkBtn").onclick = () => overlay.remove();
}
window.showToast = showToast;
window.closeCenterAlertModal = function () {
  document.getElementById("center-alert-modal")?.classList.add("hidden");
  document.getElementById("tasteaSimpleAlertModal")?.remove();
};

// 5. SINGLE KITCHEN TIMING & UNIFIED SLOTS ENGINE
function parseSlotEndMinutes(slotLabel) {
  if (!slotLabel) return 1260;
  const m = String(slotLabel)
    .trim()
    .toUpperCase()
    .match(/-\s*(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!m) return 1260;
  let hr = parseInt(m[1], 10);
  const min = parseInt(m[2], 10) || 0;
  const period = m[3].toUpperCase();
  if (period === "PM" && hr < 12) hr += 12;
  if (period === "AM" && hr === 12) hr = 0;
  return hr * 60 + min;
}

function parseHhmmToMinutes(timeStr, fallbackMins) {
  const clean = String(timeStr || "").trim();
  const m24 = /^(\d{1,2}):(\d{2})$/.exec(clean);
  if (m24) {
    return Number(m24[1]) * 60 + Number(m24[2]);
  }
  const m12 = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(clean);
  if (m12) {
    let hr = parseInt(m12[1], 10);
    const min = parseInt(m12[2], 10) || 0;
    const mer = m12[3].toUpperCase();
    if (mer === "PM" && hr < 12) hr += 12;
    if (mer === "AM" && hr === 12) hr = 0;
    return hr * 60 + min;
  }
  return fallbackMins;
}

function applyKitchenTimingData(t) {
  if (!t || typeof t !== "object") return;
  const statusLower = String(t.manual_status ?? t.status ?? "open")
    .toLowerCase()
    .trim();
  batchCutoffsConfig.kitchenManualClosed = statusLower === "closed";
  batchCutoffsConfig.forceOpenOverride =
    t.force_open_override === true || statusLower === "open";

  const openStr = t.open_time || t.openTime;
  const closeStr = t.close_time || t.closeTime;
  if (openStr) {
    batchCutoffsConfig.kitchenOpenMins = parseHhmmToMinutes(openStr, 9 * 60);
  }
  if (closeStr) {
    batchCutoffsConfig.kitchenCloseMins = parseHhmmToMinutes(closeStr, 21 * 60);
  }

  const bufVal = t.buffer_mins ?? t.bufferMinutes;
  if (bufVal !== undefined && bufVal !== "") {
    const numBuf = Number(bufVal);
    batchCutoffsConfig.morBuffer = numBuf;
    batchCutoffsConfig.eveBuffer = numBuf;
  }

  if (Array.isArray(t.morning_slots) && t.morning_slots.length > 0) {
    batchCutoffsConfig.morIntervals = t.morning_slots.map((s) =>
      String(s).trim(),
    );
  }
  if (Array.isArray(t.evening_slots) && t.evening_slots.length > 0) {
    batchCutoffsConfig.eveIntervals = t.evening_slots.map((s) =>
      String(s).trim(),
    );
  }
}

function parseSlotStartMinutes(slotLabel) {
  if (!slotLabel) return 0;
  const m = String(slotLabel)
    .trim()
    .toUpperCase()
    .match(/(\d{1,2}):(\d{2})\s*(AM|PM)?\s*-/i);
  if (!m) return 0;
  let hr = parseInt(m[1], 10);
  const min = parseInt(m[2], 10) || 0;
  const period = (m[3] || "").toUpperCase();

  if (period === "PM" && hr < 12) hr += 12;
  if (period === "AM" && hr === 12) hr = 0;
  if (!period && hr >= 1 && hr <= 7) hr += 12;
  return hr * 60 + min;
}

function getOpenSlotsForBatch(batchKey) {
  if (batchCutoffsConfig.kitchenManualClosed === true) {
    return { allSlots: [], openSlots: [] };
  }

  const now = new Date();
  const istDate = new Date(
    now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }),
  );
  const currentMins = istDate.getHours() * 60 + istDate.getMinutes();

  const closeMin = Number(
    batchCutoffsConfig.kitchenCloseMins !== undefined
      ? batchCutoffsConfig.kitchenCloseMins
      : 21 * 60,
  );

  if (currentMins >= closeMin && !batchCutoffsConfig.forceOpenOverride) {
    return { allSlots: [], openSlots: [] };
  }

  const morList = Array.isArray(batchCutoffsConfig.morIntervals)
    ? batchCutoffsConfig.morIntervals
    : [];
  const eveList = Array.isArray(batchCutoffsConfig.eveIntervals)
    ? batchCutoffsConfig.eveIntervals
    : [];
  const combinedRaw = [...new Set([...morList, ...eveList])];

  const bufferMins = Math.max(
    0,
    Number(batchCutoffsConfig.morBuffer ?? batchCutoffsConfig.eveBuffer ?? 60),
  );
  const earliestAllowedStartMin = currentMins + bufferMins;

  // 1. பஃபர் நேரத்திற்குப் பிறகு வரும் அனைத்து ஸ்லாட்களையும் எடுக்கும் (3-hr cap நீக்கப்பட்டது)
  let allSlots = combinedRaw
    .map((label) => {
      const cleanLabel = String(label).trim();
      const startMin = parseSlotStartMinutes(cleanLabel);
      const endMin = parseSlotEndMinutes(cleanLabel);
      const isSlotValidForTime =
        startMin >= earliestAllowedStartMin &&
        currentMins + bufferMins <= endMin;

      return {
        label: cleanLabel,
        startMin,
        endMin,
        isOpen: isSlotValidForTime,
      };
    })
    .sort((a, b) => a.startMin - b.startMin);

  let openSlots = allSlots.filter((s) => s.isOpen).map((s) => s.label);

  // 2. அட்மின் OPEN வைத்திருந்து, இரவு நேரம் என்பதால் ஸ்லாட் காலியாக இருந்தால் பஃபர் நேரத்தில் 6 ஸ்லாட் உருவாக்கும்
  if (openSlots.length === 0 && batchCutoffsConfig.forceOpenOverride) {
    const roundedStart = Math.ceil(earliestAllowedStartMin / 30) * 30;
    const fmt12 = (m) => {
      const h24 = Math.floor(m / 60) % 24;
      const mn = m % 60;
      const mer = h24 >= 12 ? "PM" : "AM";
      const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
      return `${String(h12).padStart(2, "0")}:${String(mn).padStart(2, "0")} ${mer}`;
    };

    allSlots = [];
    for (let i = 0; i < 6; i++) {
      const sMin = roundedStart + i * 30;
      const eMin = sMin + 30;
      const lbl = `${fmt12(sMin)} - ${fmt12(eMin)}`;
      allSlots.push({ label: lbl, startMin: sMin, endMin: eMin, isOpen: true });
    }
    openSlots = allSlots.map((s) => s.label);
  }

  return {
    allSlots,
    openSlots,
  };
}
function evaluateLiveBatchStates() {
  const unified = getOpenSlotsForBatch("all");
  const isOpen = unified.openSlots.length > 0;
  return {
    states: {
      morning: isOpen ? "open" : "closed",
      evening: isOpen ? "open" : "closed",
    },
    nextOpenKey: "morning",
  };
}

async function loadBatchCutoffsFromFirestore() {
  try {
    const [timingDoc, cutoffDoc] = await Promise.all([
      db.collection("settings").doc("kitchen_timing").get(),
      db.collection("settings").doc("batch_cutoffs").get(),
    ]);

    if (cutoffDoc.exists) {
      const d = cutoffDoc.data() || {};
      if (d.morBuffer || d.morCutoff) {
        batchCutoffsConfig.morBuffer = Number(d.morBuffer || d.morCutoff);
      }
      if (d.eveBuffer || d.eveCutoff) {
        batchCutoffsConfig.eveBuffer = Number(d.eveBuffer || d.eveCutoff);
      }
      if (d.morIntervals) {
        batchCutoffsConfig.morIntervals = String(d.morIntervals)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      }
      if (d.eveIntervals) {
        batchCutoffsConfig.eveIntervals = String(d.eveIntervals)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      }
      if (d.kitchenManualClosed !== undefined) {
        batchCutoffsConfig.kitchenManualClosed = Boolean(d.kitchenManualClosed);
      }
      if (d.kitchenOpenMins !== undefined) {
        batchCutoffsConfig.kitchenOpenMins = Number(d.kitchenOpenMins);
      }
      if (d.kitchenCloseMins !== undefined) {
        batchCutoffsConfig.kitchenCloseMins = Number(d.kitchenCloseMins);
      }
    }

    if (timingDoc.exists) {
      applyKitchenTimingData(timingDoc.data());
    }

    // Live sync whenever Admin changes Kitchen Timing or Open/Closed toggle
    db.collection("settings")
      .doc("kitchen_timing")
      .onSnapshot((doc) => {
        if (!doc.exists) return;
        applyKitchenTimingData(doc.data());
      });
  } catch (e) {
    console.warn("Using default batch cutoff settings:", e);
  }
}

function applyDefaultActiveBatchOnLoad() {
  activeBatchFilter = "all";
  refreshBatchSelectorVisuals();
}

function refreshBatchSelectorVisuals() {
  const indicatorEl = document.getElementById("live-active-batch-indicator");
  const outerShell = indicatorEl?.closest(".batch-timeline-shell");
  if (outerShell) outerShell.style.display = "none";
}

function switchBatchFilter(batchKey) {
  activeBatchFilter = "all";
  refreshBatchSelectorVisuals();
  renderStorefrontSections();
}

// 6. 2-TAB NAVIGATION & HEADER DISPLAY (HOME + ACCOUNT)
async function switchMainAppView(viewName) {
  const targetView = viewName === "account" ? "account" : "hot-menu";
  activeMainView = targetView;

  ["hot-menu", "account"].forEach((v) => {
    const sectionEl = document.getElementById(`view-${v}`);
    const tabBtn = document.getElementById(`nav-tab-${v}`);
    if (sectionEl) {
      const isMatch = v === targetView;
      sectionEl.classList.toggle("hidden", !isMatch);
      sectionEl.style.display = isMatch ? "block" : "none";
    }
    if (tabBtn) {
      tabBtn.className =
        v === targetView ? "footer-nav-btn footer-active" : "footer-nav-btn";
    }
  });

  const mainHeaderEl = document.getElementById("main-office-pass-header");
  if (mainHeaderEl) {
    mainHeaderEl.classList.toggle("hidden", targetView !== "hot-menu");
  }

  if (targetView === "hot-menu") {
    refreshBatchSelectorVisuals();
    updateCartUI();
  } else if (targetView === "account") {
    await loadCustomerAccountAndLedger();
    document.getElementById("floating-cart-bar")?.classList.add("hidden");
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function updateHeaderCutoffTimerBadge() {
  const cardEl = document.getElementById("header-qr-pass-card");
  if (!cardEl) return;

  let badge = document.getElementById("header-batch-timer-badge");
  if (!badge) {
    badge = document.createElement("span");
    badge.id = "header-batch-timer-badge";
    cardEl.appendChild(badge);
  }

  const hasBuilding = isRealBuildingName(currentBuilding);
  if (!hasBuilding) {
    badge.classList.add("hidden");
    return;
  }

  badge.classList.remove("hidden");
  badge.className =
    "px-2.5 py-1 rounded-full flex-shrink-0 flex items-center gap-1";
  badge.style.cssText =
    "background:linear-gradient(135deg, #f3e8ff, #fdf2f8); color:#581c87; border:1px solid #d8b4fe; font-size:9.5px; font-weight:900; letter-spacing:0.3px;";
  badge.innerHTML = `<i class="fa-solid fa-crown" style="color:#db2777;"></i><span>VIP Office</span>`;
}

function getCleanCategoryHeadingHtml(catKey) {
  const key = String(catKey || "")
    .toLowerCase()
    .trim();
  if (key === "combos" || key === "combo") {
    return `<i class="fa-solid fa-gift"></i><span>TODAY'S COMBOS</span>`;
  }
  if (key === "beverages" || key === "drinks") {
    return `<i class="fa-solid fa-mug-hot"></i><span>BEVERAGES</span>`;
  }
  if (key === "food") {
    return `<i class="fa-solid fa-utensils"></i><span>FOOD</span>`;
  }
  return `<i class="fa-solid fa-cookie-bite"></i><span>SNACKS</span>`;
}

function updateHeaderBuildingDisplay(cleanName) {
  const titleEl = document.getElementById("current-building-label");
  const subEl = document.getElementById("header-Ledger-badge");
  const cardEl = document.getElementById("header-qr-pass-card");
  const iconBox = document.getElementById("header-qr-icon-box");

  const savedPhone = String(localStorage.getItem("tastea_user_phone") || "")
    .replace(/\D/g, "")
    .slice(-10);
  const isLoggedIn = savedPhone.length === 10;
  const storedUserName = isLoggedIn
    ? localStorage.getItem("tastea_user_name") || "Member"
    : "Guest User";
  const hasBuilding = isRealBuildingName(cleanName);

  const hr = new Date().getHours();
  const greetIcon = hr < 12 ? "☀️" : hr < 17 ? "🌤️" : "🌇";
  if (titleEl) titleEl.innerText = `${greetIcon} ${storedUserName}`;

  if (cardEl) {
    let loginBtn = cardEl.querySelector(
      "button[onclick*='openLoginOrQrAccessModal']",
    );
    if (!loginBtn) {
      loginBtn = document.createElement("button");
      loginBtn.type = "button";
      loginBtn.setAttribute("onclick", "openLoginOrQrAccessModal()");
      loginBtn.className =
        "berry-primary-btn px-3 py-2 rounded-xl font-black text-[10px] uppercase tracking-wider cursor-pointer transition inline-flex items-center gap-1.5 flex-shrink-0";
      loginBtn.innerHTML = `<i class="fa-solid fa-right-to-bracket text-xs"></i><span>Login</span>`;
      cardEl.appendChild(loginBtn);
    }
    loginBtn.style.display = isLoggedIn ? "none" : "inline-flex";
  }

  if (hasBuilding) {
    if (subEl) {
      subEl.innerText = `${cleanName}`;
      subEl.className =
        "text-[10.5px] bldg-locked-chai-text font-extrabold truncate mt-0.5";
    }
    if (cardEl) {
      cardEl.className =
        "w-full flex items-center justify-between gap-2 p-3 rounded-2xl bldg-locked-chai-badge shadow-sm";
    }
    if (iconBox) {
      iconBox.innerHTML = `<i class="fa-solid fa-building text-sm"></i>`;
      iconBox.className =
        "w-9 h-9 rounded-xl bldg-locked-chai-icon flex items-center justify-center font-black text-base flex-shrink-0 shadow-sm";
    }
  } else {
    if (subEl) {
      subEl.innerText = isLoggedIn
        ? "Office / Room Not Linked"
        : "Tap Building Link or Scan Room QR";
      subEl.className = "text-[10.5px] font-bold truncate mt-0.5";
      subEl.style.color = "#64748b";
    }
    if (cardEl) {
      cardEl.className =
        "w-full flex items-center justify-between gap-2 p-3 rounded-2xl shadow-sm";
      cardEl.style.cssText = "background:#ffffff; border:1.5px solid #e2e8f0;";
    }
    if (iconBox) {
      iconBox.innerHTML = `<i class="fa-solid fa-user text-sm"></i>`;
      iconBox.className =
        "w-9 h-9 rounded-xl flex items-center justify-center font-black text-base flex-shrink-0 shadow-sm";
    }
  }

  if (typeof updateHeaderCutoffTimerBadge === "function") {
    updateHeaderCutoffTimerBadge();
  }
}

window.storefrontGridBanners = window.storefrontGridBanners || {
  grid_top: [],
  grid_mid: [],
  grid_bottom: [],
};

function escBannerAttr(str) {
  return String(str || "")
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/"/g, "&quot;")
    .replace(/\n/g, " ");
}

function quickOrderFromBannerOrGrid(
  productQuery,
  fallbackTitle = "",
  fallbackCat = "snacks",
) {
  jumpToCatalogProduct(productQuery || fallbackTitle, fallbackCat);
}

function buildCategoryThreeGridHtml(slotKey, catKey, catItems) {
  const adminCards = (window.storefrontGridBanners?.[slotKey] || []).filter(
    (b) => b && b.active !== false,
  );

  let cards = [];
  if (adminCards.length > 0) {
    cards = adminCards.map((b) => {
      const lookup = String(b.productId || b.target || b.title || "")
        .trim()
        .toLowerCase();
      const matchedProd = (allProductsCache || []).find((p) => {
        const pId = String(p.id || "").toLowerCase();
        const pName = String(p.name || p.item_name || "")
          .trim()
          .toLowerCase();
        return lookup && (pId === lookup || pName === lookup);
      });
      const act = String(b.action || "product")
        .toLowerCase()
        .trim();
      const isDirectOrder = act === "product";
      return {
        title: b.title || matchedProd?.name || "Special Pick",
        sub:
          b.sub ||
          (matchedProd
            ? `₹${getItemDatabaseOfferPrice(matchedProd) || matchedProd.price || 20}`
            : ""),
        image:
          b.image ||
          matchedProd?.image ||
          matchedProd?.image_url ||
          "https://cdn-icons-png.flaticon.com/512/3076/3076137.png",
        action: act,
        isDirectOrder,
        target:
          act === "external"
            ? b.url || b.target || ""
            : b.productId || b.target || b.url || b.title || "",
        category: b.category || matchedProd?.category || catKey || "snacks",
        buttonText: b.buttonText || (isDirectOrder ? "Order Now" : "Explore"),
        whatsappMsg: b.whatsappMsg || "",
      };
    });
  } else {
    cards = (catItems || []).slice(0, 3).map((item) => ({
      title: item.name || item.item_name || "Special",
      sub: `₹${getItemDatabaseOfferPrice(item) || item.price || 20}`,
      image:
        item.image ||
        item.image_url ||
        "https://cdn-icons-png.flaticon.com/512/3076/3076137.png",
      action: "product",
      isDirectOrder: true,
      target: item.id,
      category: catKey || "snacks",
      buttonText: "Order Now",
      whatsappMsg: "",
    }));
  }

  if (cards.length === 0) return "";

  const isSwipeMode = cards.length >= 4;
  const fixedGridCols =
    cards.length === 1
      ? "grid-cols-1"
      : cards.length === 2
        ? "grid-cols-2"
        : "grid-cols-3";

  const wrapperClass = isSwipeMode
    ? "tastea-banner-scroll !gap-2.5 !px-0.5 !py-1"
    : `grid ${fixedGridCols} gap-2.5`;

  const sectionMeta = {
    grid_top: { icon: "fa-fire", label: "Spotlight Picks" },
    grid_mid: { icon: "fa-bolt", label: "Featured Highlights" },
    grid_bottom: { icon: "fa-compass", label: "Quick Explore" },
  }[slotKey] || { icon: "fa-star", label: "Featured" };

  const tilesHtml = cards
    .map((c) => {
      const onBtnTap = c.isDirectOrder
        ? `quickOrderFromBannerOrGrid('${escBannerAttr(c.target)}', '${escBannerAttr(c.title)}', '${escBannerAttr(c.category)}')`
        : `executeSmartBannerRedirect('${escBannerAttr(c.action)}', '${escBannerAttr(c.target)}', '${escBannerAttr(c.title)}', '${escBannerAttr(c.category)}', '${escBannerAttr(c.whatsappMsg)}')`;

      const btnStyleClass = c.isDirectOrder
        ? "grid-distinct-order-btn"
        : "grid-distinct-explore-btn";

      if (slotKey === "grid_top") {
        const swipeStyle = isSwipeMode
          ? "flex:0 0 46%; min-width:146px; scroll-snap-align:start;"
          : "";
        return `
                <div onclick="${onBtnTap}" style="${swipeStyle} border:1px solid #e2e8f0; background:#ffffff;" class="relative h-40 rounded-2xl overflow-hidden cursor-pointer shadow-sm">
                  <img src="${c.image}" alt="${escBannerAttr(c.title)}" loading="lazy" class="w-full h-full object-cover" onerror="this.src='https://cdn-icons-png.flaticon.com/512/3076/3076137.png'" />
                  ${c.sub ? `<span class="absolute top-2 left-2 bg-black/55 backdrop-blur-sm text-white border border-white/40 font-black px-2 py-0.5 rounded-full text-[9px]">${c.sub}</span>` : ""}
                  <div class="top-grid-soft-bottom">
                    <h4 class="text-[10.5px] font-black leading-tight truncate">${c.title}</h4>
                    <span class="top-grid-glass-cta">${c.buttonText}</span>
                  </div>
                </div>`;
      }

      if (slotKey === "grid_mid") {
        const swipeStyle = isSwipeMode
          ? "flex:0 0 42%; min-width:136px; scroll-snap-align:start;"
          : "";
        return `
                <div style="${swipeStyle} background:#ffffff; border:1px solid #e2e8f0;" class="rounded-2xl overflow-hidden flex flex-col justify-between shadow-sm">
                  <div onclick="${onBtnTap}" style="background:#f1f5f9;" class="relative w-full h-24 overflow-hidden cursor-pointer">
                    <img src="${c.image}" alt="${escBannerAttr(c.title)}" loading="lazy" class="w-full h-full object-cover" onerror="this.src='https://cdn-icons-png.flaticon.com/512/3076/3076137.png'" />
                    ${c.sub ? `<span style="background:#581c87; color:#ffffff;" class="absolute top-1.5 right-1.5 font-black px-2 py-0.5 rounded-full text-[9.5px] shadow">${c.sub}</span>` : ""}
                  </div>
                  <div class="p-2 flex flex-col items-center gap-1.5">
                    <h4 style="color:#111827;" class="text-[10.5px] font-black text-center leading-tight line-clamp-1 w-full">${c.title}</h4>
                    <button type="button" onclick="${onBtnTap}" class="${btnStyleClass}">
                      <i class="fa-solid ${c.isDirectOrder ? "fa-cart-plus" : "fa-arrow-right"} text-[9px]"></i>
                      <span>${c.buttonText}</span>
                    </button>
                  </div>
                </div>`;
      }

      const swipeStyle = isSwipeMode
        ? "flex:0 0 46%; min-width:146px; scroll-snap-align:start;"
        : "";
      return `
              <div style="${swipeStyle} background:#ffffff; border:1px solid #e2e8f0;" class="rounded-2xl overflow-hidden flex flex-col justify-between shadow-sm">
                <div onclick="${onBtnTap}" style="background:#f1f5f9;" class="relative h-20 w-full overflow-hidden cursor-pointer">
                  <img src="${c.image}" alt="${escBannerAttr(c.title)}" loading="lazy" class="w-full h-full object-cover" onerror="this.src='https://cdn-icons-png.flaticon.com/512/3076/3076137.png'" />
                  ${c.sub ? `<span style="background:#581c87; color:#ffffff;" class="absolute top-1.5 right-1.5 font-black px-2 py-0.5 rounded-md text-[9px] shadow">${c.sub}</span>` : ""}
                </div>
                <div class="p-2 space-y-1.5">
                  <h4 style="color:#111827;" class="text-[10.5px] font-black text-center truncate">${c.title}</h4>
                  <button type="button" onclick="${onBtnTap}" class="${btnStyleClass}">
                    <i class="fa-solid ${c.isDirectOrder ? "fa-cart-plus" : "fa-arrow-right"} text-[9px]"></i>
                    <span>${c.buttonText}</span>
                  </button>
                </div>
              </div>`;
    })
    .join("");

  const headerBarHtml =
    slotKey === "grid_bottom"
      ? ""
      : `
            <div class="flex justify-between items-center px-1">
              <span class="chai-grid-subtle-title">
                <i class="fa-solid ${sectionMeta.icon}" style="color:#db2777;"></i>
                <span>${sectionMeta.label}</span>
              </span>
              ${isSwipeMode ? `<span class="text-[9.5px] font-extrabold" style="color:#581c87;">Swipe ⇄</span>` : ""}
            </div>`;

  return `
          <div class="col-span-full pt-2 pb-3 space-y-2">
            ${headerBarHtml}
            <div class="${wrapperClass}">${tilesHtml}</div>
          </div>
        `;
}

function renderStorefrontSections() {
  const specialContainer = document.getElementById("storefront-menu-grid");
  if (!specialContainer) return;

  renderVisualCategoryCapsuleBar();

  const textSubBar = document.getElementById("hot-subcategory-bar");
  if (textSubBar) textSubBar.classList.add("hidden");

  const oldBottomSpotlight = document
    .getElementById("vertical-banners-container")
    ?.closest("section");
  if (oldBottomSpotlight) oldBottomSpotlight.style.display = "none";

  specialContainer.className = "grid grid-cols-2 gap-3";

  const sectionTitleEl = document.getElementById("special-section-title");
  if (sectionTitleEl) {
    sectionTitleEl.innerHTML = `<i class="fa-solid fa-fire" style="color:#db2777;"></i> <span style="color:#3b0764;">TODAY'S LIVE MENU</span>`;
  }

  const dayKeys = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const nowIst = new Date(
    new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }),
  );
  const todayDayKey = dayKeys[nowIst.getDay()];

  const allLiveItems = allProductsCache.filter((i) => {
    if (
      i.isDisabled === true ||
      i.disabled === true ||
      i.isPaused === true ||
      i.paused === true ||
      String(i.status || "").toLowerCase() === "paused"
    ) {
      return false;
    }

    if (Array.isArray(i.activeDays) && i.activeDays.length > 0) {
      const lowerDays = i.activeDays.map((d) => String(d).toLowerCase().trim());
      return lowerDays.includes(todayDayKey) || i.activeToday === true;
    }
    if (i.daySchedule && typeof i.daySchedule === "object") {
      return i.daySchedule[todayDayKey] === true || i.activeToday === true;
    }
    const isComboItem =
      i.isCombo === true ||
      String(i.category || i.type || "")
        .toLowerCase()
        .trim() === "combos" ||
      String(i.category || i.type || "")
        .toLowerCase()
        .trim() === "combo";

    return (
      isComboItem ||
      isItemTodayAssigned(i) ||
      i.active_today === true ||
      i.is_today === true ||
      isItemDailyAssigned(i) ||
      i.isDailyItem === true
    );
  });

  const selectedRoundSub = String(
    window.activeHomeSubCategory || "ALL",
  ).toLowerCase();

  const subFilteredItems =
    selectedRoundSub === "all"
      ? allLiveItems
      : allLiveItems.filter((i) => {
          const c = String(i.category || i.type || "snacks")
            .toLowerCase()
            .trim();
          const normCat =
            c === "drinks" || c === "cool drinks" ? "beverages" : c;
          if (normCat === activeCategory) {
            return getItemSubCategory(i).toLowerCase() === selectedRoundSub;
          }
          return true;
        });

  if (subFilteredItems.length === 0) {
    specialContainer.innerHTML = `<div class="glass-card p-6 rounded-3xl text-center text-slate-400 text-xs col-span-full">No live items found for today.</div>`;
    return;
  }

  const categoryGroups = [
    { key: "combos" },
    { key: "snacks" },
    { key: "beverages" },
    { key: "food" },
  ];

  const orderedGroups = [...categoryGroups].sort((a, b) => {
    if (a.key === activeCategory) return -1;
    if (b.key === activeCategory) return 1;
    return 0;
  });

  const buildItemCardHtml = (item) => {
    const rawName = item.name || item.item_name || "Item";
    const safeName = rawName.replace(/'/g, "\\'").replace(/"/g, "&quot;");
    const rawBase = Number(item.price || item.unit_price || 30);
    const dbOffer = getItemDatabaseOfferPrice(item);
    const offerPrice =
      dbOffer !== null && dbOffer > 0 ? Number(dbOffer) : rawBase;
    const savedPerUnit = Math.max(0, rawBase - offerPrice);
    const minQ = Number(item.minQty || item.min_qty || 1);

    const availInfo =
      typeof window.getItemAvailabilityInfo === "function"
        ? window.getItemAvailabilityInfo(item)
        : {
            isUnavailable:
              item.soldOut === true ||
              item.isSoldOut === true ||
              item.inStock === false,
            label: "Next Batch Soon",
          };
    const isSoldOut = availInfo.isUnavailable;
    const friendlyStatusLabel = availInfo.label || "Next Batch Soon";

    const itemImage =
      item.image ||
      item.image_url ||
      "https://cdn-icons-png.flaticon.com/512/3076/3076137.png";
    const qtyInCart = cart[item.id] ? cart[item.id].qty : 0;

    const isNonVeg = String(item.dietary || "veg").toLowerCase() === "nonveg";
    const dietBadgeHtml = isNonVeg
      ? `<div class="bento-diet-badge"><div class="diet-square-icon diet-square-nonveg"><span class="diet-circle-dot diet-dot-nonveg"></span></div></div>`
      : `<div class="bento-diet-badge"><div class="diet-square-icon diet-square-veg"><span class="diet-circle-dot diet-dot-veg"></span></div></div>`;

    const imageDiscountBadge =
      !isSoldOut && savedPerUnit > 0
        ? `<span class="savings-badge-top">Save ₹${savedPerUnit}</span>`
        : "";

    const priceDisplayHtml =
      offerPrice < rawBase
        ? `<div class="flex flex-col leading-tight">
                   <span style="color:#94a3b8;" class="line-through text-[10px] font-bold">₹${rawBase}</span>
                   <span style="color:#111827;" class="text-xs sm:text-sm font-black">₹${offerPrice}</span>
                 </div>`
        : `<span style="color:#111827;" class="text-xs sm:text-sm font-black">₹${offerPrice}</span>`;

    let actionButtonHtml = "";
    if (isSoldOut) {
      actionButtonHtml = `<span style="background:#fdf2f8; color:#be185d; border:1px solid #fbcfe8;" class="px-2 py-1 font-extrabold text-[8.5px] rounded-lg whitespace-nowrap">${friendlyStatusLabel}</span>`;
    } else if (qtyInCart === 0) {
      actionButtonHtml = `
              <button
                type="button"
                onclick="changeItemQty('${item.id}', '${safeName}', ${offerPrice}, ${minQ}, ${minQ})"
                class="ref-add-circle-btn"
                title="Add to Cart"
              >+</button>`;
    } else {
      actionButtonHtml = `
              <div class="ref-qty-pill-box">
                <button type="button" onclick="changeItemQty('${item.id}', '${safeName}', ${offerPrice}, -1, ${minQ})" class="ref-qty-minus-btn">−</button>
                <input type="number" min="${minQ}" value="${qtyInCart}" onchange="onDirectQuantityTyped('${item.id}', '${safeName}', ${offerPrice}, ${minQ}, this.value)" style="color:#581c87;" class="w-8 bg-transparent text-center text-xs font-black outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
                <button type="button" onclick="changeItemQty('${item.id}', '${safeName}', ${offerPrice}, 1, ${minQ})" class="ref-qty-plus-btn">+</button>
              </div>`;
    }

    return `
            <div id="prod-card-${item.id}" class="bento-prod-card flex flex-col justify-between p-3 ${isSoldOut ? "opacity-80" : ""}">
              <div>
                <div class="bento-img-wrap rounded-xl overflow-hidden mb-2">
                  <img src="${itemImage}" alt="${rawName}" loading="lazy" class="w-full h-24 object-cover" onerror="this.src='https://cdn-icons-png.flaticon.com/512/3076/3076137.png'" />
                  ${dietBadgeHtml}
                  ${
                    isSoldOut
                      ? `<span style="position:absolute; bottom:6px; left:6px; right:6px; text-align:center; background:rgba(88,28,135,0.88); color:#ffffff; font-size:9px; font-weight:900; padding:3px 6px; border-radius:8px; backdrop-filter:blur(4px);">${friendlyStatusLabel}</span>`
                      : imageDiscountBadge
                  }
                </div>
                <h4 style="color:#111827;" class="text-xs font-extrabold truncate">${rawName}</h4>
              </div>
              <div style="border-top:1px solid #f1f5f9;" class="flex items-center justify-between gap-2 pt-2 mt-1.5">
                ${priceDisplayHtml}
                ${actionButtonHtml}
              </div>
            </div>`;
  };

  let combinedSectionsHtml = "";
  orderedGroups.forEach((grp, idx) => {
    const grpItems = subFilteredItems.filter((i) => {
      const c = String(i.category || i.type || "snacks")
        .toLowerCase()
        .trim();
      if (grp.key === "combos") {
        return (
          i.isCombo === true ||
          c === "combos" ||
          c === "combo" ||
          String(i.subCategory || i.sub_category || "")
            .toLowerCase()
            .includes("combo")
        );
      }
      if (i.isCombo === true || c === "combos" || c === "combo") {
        return false;
      }
      if (grp.key === "beverages") {
        return c === "beverages" || c === "drinks" || c === "cool drinks";
      }
      return c === grp.key;
    });

    if (grpItems.length > 0) {
      grpItems.sort((a, b) => {
        const aSold =
          a.soldOut === true || a.isSoldOut === true || a.inStock === false
            ? 1
            : 0;
        const bSold =
          b.soldOut === true || b.isSoldOut === true || b.inStock === false
            ? 1
            : 0;
        if (aSold !== bSold) return aSold - bSold;

        const aOffer = getItemDatabaseOfferPrice(a);
        const aPrice =
          aOffer !== null && aOffer > 0
            ? Number(aOffer)
            : Number(a.price || a.unit_price || 0);
        const bOffer = getItemDatabaseOfferPrice(b);
        const bPrice =
          bOffer !== null && bOffer > 0
            ? Number(bOffer)
            : Number(b.price || b.unit_price || 0);
        return aPrice - bPrice;
      });

      const headingContent = getCleanCategoryHeadingHtml(grp.key);
      const sectionHeaderHtml =
        idx === 0
          ? `<div id="cat-section-header-${grp.key}" class="col-span-full hidden"></div>`
          : `<div id="cat-section-header-${grp.key}" class="col-span-full scroll-mt-24">
                     <div class="chai-cat-divider-wrap">
                       <span class="chai-cat-divider-line"></span>
                       <span class="chai-cat-divider-pill">${headingContent}</span>
                       <span class="chai-cat-divider-line"></span>
                     </div>
                   </div>`;
      const slotKeys = ["grid_top", "grid_mid", "grid_bottom"];
      const currentSlotKey = slotKeys[idx] || "grid_bottom";
      const threeGridAfterCategoryHtml = buildCategoryThreeGridHtml(
        currentSlotKey,
        grp.key,
        grpItems,
      );
      combinedSectionsHtml += `
              ${sectionHeaderHtml}
              ${grpItems.map(buildItemCardHtml).join("")}
              ${threeGridAfterCategoryHtml}
            `;
    }
  });

  specialContainer.innerHTML = combinedSectionsHtml;
}

// ============================================================================
// STOREFRONT MINIMUM CART REQUIREMENT ENGINE (READS settings/min_cart_rules)
// ============================================================================
window.tasteaMinCartRulesCache = window.tasteaMinCartRulesCache || {
  subscribed: 0,
  nonSubscribed: 100,
};

function startLiveMinCartRulesWatcher() {
  if (typeof db === "undefined" || !db.collection) {
    setTimeout(startLiveMinCartRulesWatcher, 800);
    return;
  }
  db.collection("settings")
    .doc("min_cart_rules")
    .onSnapshot((doc) => {
      if (!doc.exists) return;
      const d = doc.data() || {};
      window.tasteaMinCartRulesCache = {
        subscribed: Number(d.subscribed ?? 0),
        nonSubscribed: Number(d.nonSubscribed ?? 100),
      };
      if (typeof updateCartUI === "function") updateCartUI();
    });
}

window.getActiveMinCartRequirement = function () {
  const rules = window.tasteaMinCartRulesCache || {
    subscribed: 0,
    nonSubscribed: 100,
  };
  const isSub =
    (typeof isCurrentBuildingSubEnabled !== "undefined" &&
      isCurrentBuildingSubEnabled === true) ||
    localStorage.getItem("tastea_bldg_sub_enabled") === "true";

  return Math.max(
    0,
    Number(isSub ? (rules.subscribed ?? 0) : (rules.nonSubscribed ?? 100)),
  );
};

window.addEventListener("DOMContentLoaded", () => {
  setTimeout(startLiveMinCartRulesWatcher, 400);
});
setTimeout(startLiveMinCartRulesWatcher, 900);
