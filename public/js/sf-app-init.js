// 14. PWA INSTALLER ENGINE
function isRunningAsInstalledPwa() {
  const isStandaloneDisplay =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches ||
    window.navigator.standalone === true ||
    document.referrer.includes("android-app://");

  if (isStandaloneDisplay) {
    localStorage.setItem("tastea_pwa_installed_flag", "true");
    return true;
  }
  return localStorage.getItem("tastea_pwa_installed_flag") === "true";
}

function isIosDevice() {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

function markPwaAsInstalledAndStopPopup() {
  localStorage.setItem("tastea_pwa_installed_flag", "true");
  if (pwaReminderTimer) {
    clearTimeout(pwaReminderTimer);
    pwaReminderTimer = null;
  }
  document.getElementById("pwa-install-blocker-modal")?.classList.add("hidden");
}

async function evaluateAndShowPwaPopup() {
  const modal = document.getElementById("pwa-install-blocker-modal");
  if (!modal) return;

  if (isRunningAsInstalledPwa()) {
    markPwaAsInstalledAndStopPopup();
    return;
  }

  if ("getInstalledRelatedApps" in navigator) {
    try {
      const relatedApps = await navigator.getInstalledRelatedApps();
      if (relatedApps && relatedApps.length > 0) {
        markPwaAsInstalledAndStopPopup();
        return;
      }
    } catch (e) {}
  }

  const androidBox = document.getElementById("pwa-android-install-box");
  const manualBox = document.getElementById("pwa-manual-instructions-box");
  const iosSteps = document.getElementById("pwa-ios-steps");
  const chromeSteps = document.getElementById("pwa-chrome-steps");

  if (isIosDevice()) {
    androidBox?.classList.add("hidden");
    manualBox?.classList.remove("hidden");
    iosSteps?.classList.remove("hidden");
    chromeSteps?.classList.add("hidden");
  } else {
    androidBox?.classList.remove("hidden");
    manualBox?.classList.add("hidden");
  }

  modal.classList.remove("hidden");
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPwaPrompt = e;
  if (!isRunningAsInstalledPwa()) evaluateAndShowPwaPopup();
});

async function triggerPwaInstallNow() {
  if (deferredPwaPrompt) {
    try {
      deferredPwaPrompt.prompt();
      const { outcome } = await deferredPwaPrompt.userChoice;
      if (outcome === "accepted") {
        deferredPwaPrompt = null;
        markPwaAsInstalledAndStopPopup();
        showToast("🎉 Tastea App Installed Successfully!");
      }
    } catch (err) {}
  } else {
    const manualBox = document.getElementById("pwa-manual-instructions-box");
    const iosSteps = document.getElementById("pwa-ios-steps");
    const chromeSteps = document.getElementById("pwa-chrome-steps");
    manualBox?.classList.remove("hidden");
    if (isIosDevice()) {
      iosSteps?.classList.remove("hidden");
      chromeSteps?.classList.add("hidden");
    } else {
      chromeSteps?.classList.remove("hidden");
      iosSteps?.classList.add("hidden");
    }
    localStorage.setItem("tastea_pwa_installed_flag", "true");
    if (pwaReminderTimer) clearTimeout(pwaReminderTimer);
  }
}

function snoozePwaPopupBriefly() {
  document.getElementById("pwa-install-blocker-modal")?.classList.add("hidden");
  if (pwaReminderTimer) clearTimeout(pwaReminderTimer);
  if (!isRunningAsInstalledPwa()) {
    pwaReminderTimer = setTimeout(() => {
      if (!isRunningAsInstalledPwa()) evaluateAndShowPwaPopup();
    }, 60000);
  }
}

window.addEventListener("appinstalled", () => {
  deferredPwaPrompt = null;
  markPwaAsInstalledAndStopPopup();
  showToast("🚀 App Installed! Open Tastea from your Home Screen.");
});

// 15. AUTO-SCROLL TIMERS & SINGLE UNIFIED DOMContentLoaded STARTUP
setInterval(() => {
  const container = document.getElementById("tastea-banner-scroll");
  if (!container || container.children.length <= 1) return;
  const scrollAmount = container.clientWidth * 0.88;
  if (
    container.scrollLeft + container.clientWidth >=
    container.scrollWidth - 15
  ) {
    container.scrollTo({ left: 0, behavior: "smooth" });
  } else {
    container.scrollBy({ left: scrollAmount, behavior: "smooth" });
  }
}, 3200);

setInterval(() => {
  refreshBatchSelectorVisuals();
}, 15000);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

window.addEventListener("DOMContentLoaded", async () => {
  switchMainAppView("hot-menu");
  updateHeaderBuildingDisplay(currentBuilding);

  await Promise.all([
    loadBatchCutoffsFromFirestore(),
    loadDatabaseOfferPriceList(),
    loadStorefrontCatalogs(),
    loadDynamicBannersFromAdmin(),
  ]);

  applyDefaultActiveBatchOnLoad();
  renderStorefrontSections();

  const savedPhone = localStorage.getItem("tastea_user_phone");
  if (savedPhone) {
    await syncUserAccountData(savedPhone, false);
    updateHeaderBuildingDisplay(currentBuilding);
  }

  setTimeout(() => {
    if (!isRunningAsInstalledPwa()) evaluateAndShowPwaPopup();
  }, 2000);
});

function handleModalFileUpload(inputEl, statusContainerId) {
  const statusBox = document.getElementById(statusContainerId);
  if (!statusBox) return;

  if (inputEl.files && inputEl.files.length > 0) {
    const fileName =
      inputEl.files.length === 1
        ? inputEl.files[0].name
        : `${inputEl.files.length} files selected`;

    const textSpan = statusBox.querySelector(".file-name-txt");
    if (textSpan) textSpan.innerText = `Uploaded: ${fileName}`;

    statusBox.classList.remove("hidden");
  } else {
    statusBox.classList.add("hidden");
  }
}

// ============================================================================
// TASTEA LIVE CAMPAIGN & AUTO-MILESTONE DISCOUNT ENGINE (STOREFRONT)
// ============================================================================
window.activeStorefrontCampaign = null;

function startLiveCampaignWatcher() {
  if (typeof db === "undefined" || !db.collection) {
    setTimeout(startLiveCampaignWatcher, 1000);
    return;
  }
  db.collection("settings")
    .doc("storefront_campaigns_v1")
    .onSnapshot((doc) => {
      if (doc.exists && Array.isArray(doc.data().campaigns)) {
        const liveCamp = doc.data().campaigns.find((c) => c.active !== false);
        window.activeStorefrontCampaign = liveCamp || null;
      } else {
        window.activeStorefrontCampaign = null;
      }
      renderLiveCampaignStrip();
      if (typeof updateCheckoutSummaryView === "function") {
        updateCheckoutSummaryView();
      }
    });
}

function getActiveCampaignDiscount(itemsSubtotal) {
  const camp = window.activeStorefrontCampaign;
  if (!camp || camp.active === false) {
    return { discount: 0, freeDelivery: false, camp: null, remaining: 0 };
  }
  const minOrd = Number(camp.minOrder || 0);
  const discAmt = Number(camp.discountAmt || 0);
  if (itemsSubtotal >= minOrd && itemsSubtotal > 0) {
    return {
      discount: discAmt,
      freeDelivery: camp.freeDelivery === true,
      camp,
      remaining: 0,
    };
  }
  return {
    discount: 0,
    freeDelivery: false,
    camp,
    remaining: Math.max(0, minOrd - itemsSubtotal),
  };
}

function renderLiveCampaignStrip() {
  let strip = document.getElementById("tastea-live-campaign-strip");
  const camp = window.activeStorefrontCampaign;

  if (!camp || camp.active === false) {
    if (strip) strip.classList.add("hidden");
    return;
  }

  if (!strip) {
    strip = document.createElement("div");
    strip.id = "tastea-live-campaign-strip";
    strip.className = "max-w-md mx-auto px-3 pt-2";
    const headerCard = document.getElementById("header-qr-pass-card");
    if (headerCard && headerCard.parentElement) {
      headerCard.parentElement.appendChild(strip);
    }
  }

  let subtotal = 0;
  Object.values(cart || {}).forEach((i) => {
    subtotal += Number(i.price || 0) * Number(i.qty || 0);
  });

  const { discount, remaining } = getActiveCampaignDiscount(subtotal);
  const minOrd = Number(camp.minOrder || 60);
  const pct = Math.min(100, Math.round((subtotal / (minOrd || 1)) * 100));

  const statusMsg =
    discount > 0
      ? `🎉 <strong>Unlocked!</strong> Flat ₹${discount} OFF applied to your order!`
      : subtotal > 0
        ? `🔥 Add <strong>₹${remaining} more</strong> to unlock <strong>₹${camp.discountAmt} OFF</strong>!`
        : `🎯 <strong>${camp.bannerText || camp.title}</strong>`;

  strip.classList.remove("hidden");
  strip.innerHTML = `
          <div style="background:linear-gradient(135deg,#faf5ff 0%,#fdf2f8 100%);border:1.5px solid rgba(88,28,135,0.25);" class="p-2.5 rounded-2xl shadow-sm space-y-1.5">
            <div class="flex items-center justify-between gap-2 text-[11px]" style="color:#3b0764;">
              <span class="truncate font-semibold">${statusMsg}</span>
              <span style="background:#581c87;color:#ffffff;" class="px-2 py-0.5 rounded-lg font-black text-[9.5px] uppercase flex-shrink-0">
                ${camp.code || "OFFER"}
              </span>
            </div>
            <div class="w-full h-1.5 rounded-full overflow-hidden" style="background:#e2e8f0;">
              <div class="h-full transition-all duration-300" style="width:${pct}%;background:linear-gradient(90deg,#581c87 0%,#ec4899 100%);"></div>
            </div>
          </div>
        `;
}

const _origUpdateCartFloatingBar =
  typeof updateCartUI === "function" ? updateCartUI : null;
if (_origUpdateCartFloatingBar) {
  updateCartUI = function () {
    _origUpdateCartFloatingBar();
    renderLiveCampaignStrip();
  };
}

const _or3t24NpUrJMNunMMASmhAM953bFGeLXzN7 = updateCheckoutSummaryView;
updateCheckoutSummaryView = function () {
  _or3t24NpUrJMNunMMASmhAM953bFGeLXzN7();
  renderLiveCampaignStrip();

  let subtotal = 0;
  Object.values(cart || {}).forEach((i) => {
    subtotal += Number(i.price || 0) * Number(i.qty || 0);
  });

  const { discount, freeDelivery, camp } = getActiveCampaignDiscount(subtotal);
  if (discount <= 0 && !freeDelivery) return;

  const selectedInterval = selectedCheckoutSlotPill || "09:00 - 09:30 AM";
  const baseDeliveryFee = getEffectiveSlotDeliveryCharge(
    checkoutSelectedBatchKey,
    selectedInterval,
  );
  const deliveryFee = freeDelivery ? 0 : baseDeliveryFee;
  const grandTotal = Math.max(0, subtotal + deliveryFee - discount);
  const dueAmount = Number(currentUserRecord?.outstanding || 0);

  const breakupBox = document.getElementById("checkout-breakup-details");
  if (breakupBox) {
    breakupBox.innerHTML = `
      <div class="flex justify-between text-xs">
        <span class="text-slate-500">Items Subtotal</span>
        <span class="font-bold text-[#111827]">₹${subtotal}</span>
      </div>
      <div class="flex justify-between text-xs font-black" style="color:#059669;">
        <span>🎯 Campaign (${camp.code || "OFFER"})</span>
        <span>- ₹${discount}</span>
      </div>
      <div class="flex justify-between text-xs">
        <span class="text-slate-500">Delivery Charge</span>
        <span style="color:${deliveryFee === 0 ? "#059669" : "#581c87"};" class="font-black">
          ${deliveryFee === 0 ? "₹0 (FREE)" : "₹" + deliveryFee}
        </span>
      </div>
      <div class="flex justify-between font-black pt-1.5 border-t border-slate-200 text-sm" style="color:#581c87;">
        <span>Order Total</span>
        <span class="text-base">₹${grandTotal}</span>
      </div>
      ${
        dueAmount > 0
          ? `<div class="flex justify-between font-bold pt-1 text-xs" style="color:#db2777;">
               <span>+ Previous Pending Dues</span>
               <span>₹${dueAmount}</span>
             </div>
             <div class="flex justify-between font-black pt-1.5 border-t border-slate-200 text-sm" style="color:#059669;">
               <span>Total Payable (Now)</span>
               <span class="text-base">₹${grandTotal + dueAmount}</span>
             </div>`
          : ""
      }
    `;
  }
};
window.addEventListener("DOMContentLoaded", startLiveCampaignWatcher);
setTimeout(startLiveCampaignWatcher, 800);

// ============================================================================
// TASTEA PRO UI: CIRCULAR SUB-CATEGORY IMAGE BAR (HOME TAB)
// ============================================================================
window.activeHomeSubCategory = "ALL";

function getSubCategoriesWithImages(itemsList, mainCatFilter = "ALL") {
  const subMap = new Map();
  const normMain = String(mainCatFilter || "ALL")
    .toLowerCase()
    .trim();

  (itemsList || []).forEach((p) => {
    if (
      p.isPaused ||
      p.paused ||
      p.isDisabled ||
      p.disabled ||
      String(p.status || "").toLowerCase() === "paused"
    )
      return;

    const rawCat = String(p.type || p.category || "snacks")
      .toLowerCase()
      .trim();
    const pCat =
      rawCat === "drinks" || rawCat === "cool drinks" ? "beverages" : rawCat;
    const isCombo = p.isCombo === true || pCat === "combos";

    if (normMain !== "all") {
      if (normMain === "combos" && !isCombo) return;
      else if (
        (normMain === "drinks" || normMain === "beverages") &&
        pCat !== "beverages"
      )
        return;
      else if (
        normMain !== "combos" &&
        normMain !== "drinks" &&
        normMain !== "beverages" &&
        pCat !== normMain
      )
        return;
    }

    const rawSub = String(
      p.subCategory || p.sub_category || p.subcategory || "",
    ).trim();
    if (!rawSub) return;

    const key = rawSub.toLowerCase();
    const imgUrl =
      p.image ||
      p.image_url ||
      "https://cdn-icons-png.flaticon.com/512/3076/3076137.png";

    if (!subMap.has(key)) {
      subMap.set(key, { key, label: rawSub, image: imgUrl, count: 1 });
    } else {
      const existing = subMap.get(key);
      existing.count++;
      if (existing.image.includes("flaticon") && !imgUrl.includes("flaticon")) {
        existing.image = imgUrl;
      }
    }
  });

  return Array.from(subMap.values());
}

function buildCircularSubCatHtml(subList, activeSubKey, clickHandlerName) {
  if (!subList || subList.length === 0) return "";

  const isAllSelected = String(activeSubKey || "ALL").toUpperCase() === "ALL";
  let html = `
          <div style="display:flex;align-items:center;gap:10px;overflow-x:auto;padding:2px 2px;scrollbar-width:none;">
            <button
              type="button"
              onclick="${clickHandlerName}('ALL')"
              style="display:flex;flex-direction:column;align-items:center;gap:5px;flex-shrink:0;background:transparent;border:none;cursor:pointer;"
            >
              <div style="width:52px;height:52px;border-radius:999px;display:flex;align-items:center;justify-content:center;${
                isAllSelected
                  ? "background:#581c87;color:#ffffff;border:2px solid #ec4899;box-shadow:0 4px 10px rgba(88,28,135,0.28);"
                  : "background:#ffffff;color:#581c87;border:1.5px solid #e2e8f0;"
              }">
                <i class="fa-solid fa-border-all" style="font-size:17px;"></i>
              </div>
              <span style="font-size:10px;font-weight:900;color:${isAllSelected ? "#581c87" : "#64748b"};">All</span>
            </button>
        `;

  subList.forEach((sub) => {
    const isSelected = String(activeSubKey || "").toLowerCase() === sub.key;
    const safeKey = sub.key.replace(/'/g, "\\'");
    html += `
            <button
              type="button"
              onclick="${clickHandlerName}('${safeKey}')"
              style="display:flex;flex-direction:column;align-items:center;gap:5px;flex-shrink:0;background:transparent;border:none;cursor:pointer;"
            >
              <div style="width:52px;height:52px;border-radius:999px;padding:2px;overflow:hidden;${
                isSelected
                  ? "background:#ec4899;border:2px solid #581c87;box-shadow:0 4px 10px rgba(88,28,135,0.28);"
                  : "background:#ffffff;border:1.5px solid #e2e8f0;"
              }">
                <img
                  src="${sub.image}"
                  alt="${sub.label}"
                  loading="lazy"
                  style="width:100%;height:100%;object-fit:cover;border-radius:999px;display:block;"
                  onerror="this.src='https://cdn-icons-png.flaticon.com/512/3076/3076137.png'"
                />
              </div>
              <span style="font-size:10px;font-weight:${isSelected ? "900" : "700"};color:${isSelected ? "#581c87" : "#64748b"};max-width:64px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-transform:capitalize;">${sub.label}</span>
            </button>
          `;
  });

  html += `</div>`;
  return html;
}

window.selectHomeSubCategoryCircle = function (subKey) {
  window.activeHomeSubCategory = subKey || "ALL";
  if (typeof renderStorefrontSections === "function")
    renderStorefrontSections();
  renderHomeSubCategoryCircles();
};

function renderHomeSubCategoryCircles() {
  const mainCatBar = document.getElementById("visual-main-category-bar");
  const menuGrid = document.getElementById("storefront-menu-grid");
  if (!menuGrid || !menuGrid.parentElement) return;

  let container = document.getElementById("home-circular-subcat-bar");
  if (!container) {
    container = document.createElement("div");
    container.id = "home-circular-subcat-bar";
  }

  if (mainCatBar && mainCatBar.parentElement) {
    if (container.parentElement !== mainCatBar.parentElement) {
      mainCatBar.parentElement.appendChild(container);
    }
  } else if (!container.parentElement) {
    menuGrid.parentElement.insertBefore(container, menuGrid);
  }

  const currentCat =
    typeof activeCategory !== "undefined" && activeCategory !== "all"
      ? activeCategory
      : "snacks";
  const subList = getSubCategoriesWithImages(allProductsCache, currentCat);

  if (subList.length === 0) {
    container.style.display = "none";
    container.innerHTML = "";
    return;
  }

  container.style.display = "block";
  container.className = "pt-0.5 pb-0";
  container.innerHTML = buildCircularSubCatHtml(
    subList,
    window.activeHomeSubCategory,
    "selectHomeSubCategoryCircle",
  );
}

function enfor3t24NpUrJMNunMMASmhAM953bFGeLXzN7() {
  const bar = document.getElementById("visual-main-category-bar");
  if (!bar) return;
  bar.style.setProperty("display", "grid", "important");
  bar.style.setProperty(
    "grid-template-columns",
    "repeat(4, minmax(0, 1fr))",
    "important",
  );
  bar.style.setProperty("gap", "8px", "important");
  bar.style.setProperty("width", "100%", "important");
  bar.style.setProperty("overflow-x", "visible", "important");
}

const _origRenderStorefrontForCircles =
  typeof renderStorefrontSections === "function"
    ? renderStorefrontSections
    : null;
if (_origRenderStorefrontForCircles) {
  renderStorefrontSections = function (...args) {
    _origRenderStorefrontForCircles.apply(this, args);
    renderHomeSubCategoryCircles();
    enfor3t24NpUrJMNunMMASmhAM953bFGeLXzN7();
  };
}

const _origSwitchMenuCatForCircles =
  typeof switchMenuCategory === "function" ? switchMenuCategory : null;
if (_origSwitchMenuCatForCircles) {
  switchMenuCategory = function (cat, ...rest) {
    window.activeHomeSubCategory = "ALL";
    _origSwitchMenuCatForCircles.call(this, cat, ...rest);
    renderHomeSubCategoryCircles();
    enfor3t24NpUrJMNunMMASmhAM953bFGeLXzN7();
  };
}

setTimeout(() => {
  renderHomeSubCategoryCircles();
  enfor3t24NpUrJMNunMMASmhAM953bFGeLXzN7();
}, 900);

// ============================================================================
// LIVE ORDER TRACKER (REAL-TIME FROM ADMIN KITCHEN STAGES + RAPIDO LINK)
// ============================================================================
let unsubscribeLiveOrderTracker = null;

function startLiveOrderTracker() {
  const trackerEl = document.getElementById("live-order-tracker-card");
  const rawPhone = localStorage.getItem("tastea_user_phone");
  if (!trackerEl || !rawPhone || typeof db === "undefined") return;

  const cleanPhone = normalizePhone(rawPhone);
  if (cleanPhone.length !== 10) return;

  if (typeof unsubscribeLiveOrderTracker === "function") {
    unsubscribeLiveOrderTracker();
  }

  const todayPrefix = new Date().toISOString().slice(0, 10);

  unsubscribeLiveOrderTracker = db
    .collection("orders_rows")
    .where("phone", "==", cleanPhone)
    .onSnapshot((snap) => {
      const todaysActive = [];
      snap.forEach((doc) => {
        const d = doc.data();
        const created = String(d.created_at || "");
        if (created.startsWith(todayPrefix)) {
          todaysActive.push({ id: doc.id, ...d });
        }
      });

      if (todaysActive.length === 0) {
        trackerEl.classList.add("hidden");
        trackerEl.innerHTML = "";
        return;
      }

      todaysActive.sort(
        (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0),
      );
      const ord = todaysActive[0];
      const stage = String(ord.kitchen_status || "PREPARATION").toUpperCase();
      const slot = ord.deliveryTime || ord.slotTime || "";
      const trackUrl = String(ord.tracking_url || "").trim();

      const stages = {
        PREPARATION: {
          pct: "25%",
          icon: "🔥",
          title: "Preparing in Kitchen",
          sub: `Freshly cooking for ${slot}`,
          color: "#db2777",
        },
        PREPARED: {
          pct: "55%",
          icon: "✅",
          title: "Packed & Ready",
          sub: "Waiting for delivery partner pickup...",
          color: "#581c87",
        },
        DISPATCHED: {
          pct: "85%",
          icon: "🛵",
          title: "Out for Delivery!",
          sub: "Your order is on the way to your office",
          color: "#7e22ce",
        },
        DELIVERED: {
          pct: "100%",
          icon: "🎉",
          title: "Order Delivered!",
          sub: "Enjoy your Tastea snacks & drinks",
          color: "#059669",
        },
      };

      const info = stages[stage] || stages.PREPARATION;

      trackerEl.classList.remove("hidden");
      trackerEl.innerHTML = `
        <div style="background:#ffffff; border:2px solid ${info.color}; border-radius:20px; padding:12px 14px; box-shadow:0 8px 20px rgba(88,28,135,0.12);">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <div style="min-width:0;">
              <span style="font-size:9.5px; font-weight:900; text-transform:uppercase; color:${info.color}; letter-spacing:0.5px;">
                ${info.icon} LIVE ORDER STATUS
              </span>
              <h4 style="margin:2px 0 0 0; font-size:13.5px; font-weight:900; color:#111827;">${info.title}</h4>
              <p style="margin:2px 0 0 0; font-size:10.5px; font-weight:700; color:#64748b;">${info.sub}</p>
            </div>
            ${
              stage === "DISPATCHED" && trackUrl
                ? `<a href="${trackUrl}" target="_blank" style="background:#581c87; color:#ffffff; border:none; padding:8px 12px; border-radius:12px; font-size:10.5px; font-weight:900; text-decoration:none; white-space:nowrap; flex-shrink:0;">📍 Track Live</a>`
                : stage === "DELIVERED"
                  ? `<button type="button" onclick="document.getElementById('live-order-tracker-card').classList.add('hidden')" style="background:#faf5ff; color:#581c87; border:1px solid rgba(88,28,135,0.2); padding:6px 10px; border-radius:10px; font-size:10px; font-weight:900; cursor:pointer;">✕</button>`
                  : `<span style="background:#faf5ff; color:#581c87; border:1px solid rgba(88,28,135,0.2); padding:4px 9px; border-radius:999px; font-size:9.5px; font-weight:900; white-space:nowrap;">${slot}</span>`
            }
          </div>
          <div style="width:100%; height:6px; background:#e2e8f0; border-radius:999px; overflow:hidden; margin-top:10px;">
            <div style="width:${info.pct}; height:100%; background:${info.color}; transition:width 0.4s ease;"></div>
          </div>
        </div>
      `;
    });
}

window.addEventListener("DOMContentLoaded", () => {
  setTimeout(startLiveOrderTracker, 1000);
});

// ============================================================================
// TASTEA STOREFRONT: DELIVERY CONFIRMATION POPUP & TRUST BADGE
// ============================================================================
window.tasteaActiveBuildingDoc = null;

function computeGeoDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function showGeoFenceMismatchOverlay(
  bldgName,
  distanceMeters,
  maxRadius = 100,
  isGpsOff = false,
) {
  let guard = document.getElementById("tastea-geofence-guard-overlay");
  if (!guard) {
    guard = document.createElement("div");
    guard.id = "tastea-geofence-guard-overlay";
    guard.style.cssText =
      "position:fixed; inset:0; background:rgba(9,13,22,0.94); z-index:999999; display:flex; align-items:center; justify-content:center; padding:20px; backdrop-filter:blur(8px);";
    document.body.appendChild(guard);
  }

  const distText = isGpsOff
    ? `உங்கள் போனில் <strong>Location (GPS) ஆஃப்</strong> செய்யப்பட்டுள்ளது. நீங்கள் <strong>${bldgName}</strong> கட்டிடத்தில் இருக்கிறீர்கள் என்பதை உறுதிப்படுத்த Location-ஐ ஆன் செய்யவும்.`
    : typeof distanceMeters === "number"
      ? `நீங்கள் தற்போது <strong style="color:#581c87;">${bldgName}</strong> கட்டிடத்திலிருந்து சுமார் <strong>${distanceMeters} மீட்டர்</strong> தொலைவில் இருக்கிறீர்கள் (${maxRadius} மீட்டருக்குள் இருந்தால் மட்டுமே ஆர்டர் செய்ய முடியும்).`
      : `உங்கள் தற்போதைய இருப்பிடத்தை (Location) உறுதிப்படுத்த முடியவில்லை.`;

  guard.classList.remove("hidden");
  guard.style.display = "flex";
  guard.innerHTML = `
    <div style="background:#ffffff; border:2.5px solid #db2777; border-radius:28px; max-width:350px; width:100%; padding:24px 20px; text-align:center; box-shadow:0 24px 50px rgba(0,0,0,0.5);">
      <div style="width:62px; height:62px; border-radius:20px; background:#fdf2f8; color:#db2777; border:1.5px solid #fbcfe8; display:flex; align-items:center; justify-content:center; font-size:30px; margin:0 auto 14px auto;">
        🚫📍
      </div>
      <span style="display:inline-block; background:#fdf2f8; color:#db2777; border:1px solid #f9a8d4; font-size:10px; font-weight:900; text-transform:uppercase; padding:4px 12px; border-radius:999px; letter-spacing:0.5px;">
        ${isGpsOff ? "GPS Location Required" : `Outside ${maxRadius}m Building Zone`}
      </span>
      <h3 style="margin:12px 0 8px 0; font-size:17px; font-weight:900; color:#111827;">
        ${isGpsOff ? "Location-ஐ ஆன் செய்யவும்" : "நீங்கள் இந்த பில்டிங்கில் இல்லை!"}
      </h3>
      <p style="margin:0 0 14px 0; font-size:12.5px; color:#334155; line-height:1.55;">
        ${distText}
      </p>
      <button type="button" onclick="retryGeoFenceAndOpenCheckout()" class="berry-primary-btn w-full py-3.5 rounded-2xl font-black text-xs uppercase tracking-wider cursor-pointer mb-2.5">
        🔄 மீண்டும் Location சரிபார்க்க (Retry)
      </button>
      <button type="button" onclick="hideGeoFenceMismatchOverlay()" style="background:transparent; border:none; color:#64748b; font-size:11.5px; font-weight:800; text-decoration:underline; cursor:pointer;">
        மெனுவிற்குத் திரும்பவும்
      </button>
    </div>
  `;
}

window.hideGeoFenceMismatchOverlay = function () {
  const guard = document.getElementById("tastea-geofence-guard-overlay");
  if (guard) {
    guard.classList.add("hidden");
    guard.style.display = "none";
  }
};

window.retryGeoFenceAndOpenCheckout = async function () {
  const ok = await window.verifyBuildingGeoFenceOnCheckout(true);
  if (ok && typeof window.__tasteaBaseOpenCheckoutModal === "function") {
    await window.__tasteaBaseOpenCheckoutModal();
  }
};

function showBigDeliveryConfirmPopup(bldgName, areaText) {
  return new Promise((resolve) => {
    let modal = document.getElementById("tastea-delivery-confirm-popup");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "tastea-delivery-confirm-popup";
      modal.style.cssText =
        "position:fixed; inset:0; background:rgba(9,13,22,0.88); z-index:999998; display:flex; align-items:center; justify-content:center; padding:18px; backdrop-filter:blur(6px);";
      document.body.appendChild(modal);
    }

    modal.classList.remove("hidden");
    modal.style.display = "flex";
    modal.innerHTML = `
      <div style="background:#ffffff; border:2.5px solid #581c87; border-radius:28px; max-width:350px; width:100%; padding:24px 20px; text-align:center; box-shadow:0 24px 50px rgba(88,28,135,0.35);">
        <div style="width:58px; height:58px; border-radius:20px; background:linear-gradient(135deg,#581c87,#db2777); color:#ffffff; display:flex; align-items:center; justify-content:center; font-size:26px; margin:0 auto 12px auto; box-shadow:0 8px 20px rgba(88,28,135,0.3);">
          📍
        </div>
        <span style="display:inline-block; background:#faf5ff; color:#581c87; border:1px solid #d8b4fe; font-size:10px; font-weight:900; text-transform:uppercase; padding:3px 10px; border-radius:999px;">
          டெலிவரி இடம் சரிபார்ப்பு
        </span>
        <h3 style="margin:10px 0 4px 0; font-size:14px; font-weight:800; color:#475569;">
          உங்கள் ஆர்டர் டெலிவரி ஆகும் இடம்:
        </h3>
        <div style="background:linear-gradient(135deg,#faf5ff 0%,#fdf2f8 100%); border:2px dashed #581c87; border-radius:16px; padding:14px 12px; margin:10px 0 14px 0;">
          <div style="font-size:18px; font-weight:900; color:#111827; line-height:1.25;">
            🏢 ${bldgName}
          </div>
          ${
            areaText
              ? `<div style="font-size:12px; font-weight:800; color:#db2777; margin-top:4px;">${areaText}</div>`
              : ""
          }
          <div style="font-size:10.5px; font-weight:700; color:#059669; margin-top:6px;">
            (இந்த அலுவலகத்திற்கு மட்டுமே டெலிவரி வரும்)
          </div>
        </div>
        <button type="button" id="confirm-bldg-spot-yes" class="berry-emerald-btn w-full py-3.5 rounded-2xl font-black text-xs uppercase tracking-wider cursor-pointer mb-2.5 shadow-md">
          ✅ ஆம், இந்த இடத்திற்கு அனுப்புங்கள்
        </button>
        <button type="button" id="confirm-bldg-spot-no" style="width:100%; padding:10px; background:#f1f5f9; color:#475569; border:1px solid #cbd5e1; border-radius:14px; font-size:11.5px; font-weight:800; cursor:pointer;">
          ✕ வேண்டாம், ரத்து செய்
        </button>
      </div>
    `;

    document.getElementById("confirm-bldg-spot-yes").onclick = () => {
      modal.style.display = "none";
      resolve(true);
    };
    document.getElementById("confirm-bldg-spot-no").onclick = () => {
      modal.style.display = "none";
      resolve(false);
    };
  });
}

window.verifyBuildingGeoFenceOnCheckout = async function () {
  if (typeof window.hideGeoFenceMismatchOverlay === "function") {
    window.hideGeoFenceMismatchOverlay();
  }
  return true;
};

function syncCheckoutDeliveryTrustBadge() {
  const bldgNameEl = document.getElementById("checkout-trust-bldg-name");
  const bldgSubEl = document.getElementById("checkout-trust-bldg-sub");
  if (!bldgNameEl) return;

  const savedFloor =
    localStorage.getItem("tastea_floor") ||
    localStorage.getItem("tastea_user_desk") ||
    "";
  const savedArea =
    window.currentBuildingRegisteredArea ||
    localStorage.getItem("tastea_bldg_area") ||
    "";

  bldgNameEl.innerText = savedFloor
    ? `${currentBuilding} (${savedFloor})`
    : currentBuilding || "Office Building";

  if (bldgSubEl) {
    bldgSubEl.innerText = savedArea
      ? `📍 ${savedArea} • நேரடியாக டெலிவரி செய்யப்படும் ✓`
      : `நேரடியாக உங்கள் அலுவலகத்திற்கு டெலிவரி செய்யப்படும் ✓`;
  }
}

// ============================================================================
// UNIFIED HEADER "LOGIN" MODAL: PHONE NUMBER OR QR SCAN / UPLOAD
// ============================================================================
window.openLoginOrQrAccessModal = function () {
  const existing = document.getElementById("tastea-unified-login-modal");
  if (existing) existing.remove();

  const savedPhone = String(localStorage.getItem("tastea_user_phone") || "")
    .replace(/\D/g, "")
    .slice(-10);

  const modal = document.createElement("div");
  modal.id = "tastea-unified-login-modal";
  modal.style.cssText =
    "position:fixed; inset:0; background:rgba(15,23,42,0.75); z-index:99999; display:flex; align-items:center; justify-content:center; padding:16px; backdrop-filter:blur(6px);";

  modal.innerHTML = `
    <div style="background:#ffffff; border:2px solid #581c87; border-radius:26px; max-width:360px; width:100%; padding:20px; box-shadow:0 20px 45px rgba(0,0,0,0.35);">
      <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:10px; margin-bottom:14px;">
        <h3 style="margin:0; font-size:14px; font-weight:900; color:#581c87;">
          உள்ள போக லாகின் பண்ணுங்க
        </h3>
        <button type="button" onclick="document.getElementById('tastea-unified-login-modal').remove()" style="width:30px; height:30px; border-radius:10px; border:1px solid #cbd5e1; background:#f8fafc; color:#111827; font-weight:900; cursor:pointer;">✕</button>
      </div>

      <div style="margin-bottom:14px;">
        <label style="display:block; font-size:11px; font-weight:800; color:#334155; margin-bottom:6px;">
          உங்க போன் நம்பர்
        </label>
        <div style="display:flex; gap:8px;">
          <input
            type="tel"
            id="quick-header-login-phone"
            maxlength="10"
            value="${savedPhone}"
            placeholder="10 இலக்க போன் நம்பர்"
            style="flex:1; padding:11px 12px; border-radius:14px; border:1.5px solid #cbd5e1; font-size:13px; font-weight:800; color:#111827; outline:none;"
          />
          <button
            type="button"
            onclick="submitQuickHeaderPhoneLogin()"
            class="berry-primary-btn"
            style="padding:11px 16px; border-radius:14px; font-size:12px; font-weight:900; cursor:pointer; border:none;"
          >
            உள்ள போ
          </button>
        </div>
      </div>

      <div style="border-top:1px dashed #cbd5e1; padding-top:14px; display:flex; flex-direction:column; gap:8px;">
        <span style="font-size:10.5px; font-weight:800; color:#64748b; text-align:center;">
          இல்லன்னா QR கோடு வழியா வாங்க
        </span>
        <button
          type="button"
          onclick="document.getElementById('tastea-unified-login-modal').remove(); if (typeof openQrModal === 'function') openQrModal('scan');"
          class="berry-emerald-btn"
          style="width:100%; padding:12px; border-radius:14px; font-size:12px; font-weight:900; cursor:pointer; border:none;"
        >
          QR ஸ்கேன் / போட்டோ அப்லோட்
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
  setTimeout(
    () => document.getElementById("quick-header-login-phone")?.focus(),
    50,
  );
};

window.submitQuickHeaderPhoneLogin = async function () {
  const rawPh =
    document.getElementById("quick-header-login-phone")?.value || "";
  const cleanPh = String(rawPh).replace(/\D/g, "").slice(-10);
  if (cleanPh.length !== 10) {
    if (typeof showToast === "function")
      showToast("Enter valid 10-digit number.", "danger");
    return;
  }

  localStorage.setItem("tastea_user_phone", cleanPh);
  document.getElementById("tastea-unified-login-modal")?.remove();

  if (typeof syncUserAccountData === "function") {
    await syncUserAccountData(cleanPh, true);
  }
  if (typeof updateHeaderBuildingDisplay === "function") {
    updateHeaderBuildingDisplay(currentBuilding);
  }
  if (typeof renderStorefrontSections === "function") {
    renderStorefrontSections();
  }
  if (typeof showToast === "function") {
    showToast("Logged in!");
  }
};
