// Custom Availability / Friendly "Sold Out" Replacement Helper
window.getItemAvailabilityInfo = function (item) {
  const isUnavailable =
    item?.soldOut === true ||
    item?.isSoldOut === true ||
    item?.inStock === false;

  if (!isUnavailable) {
    return { isUnavailable: false, label: "", tone: "open" };
  }

  const customLabel = String(
    item?.soldOutLabel ||
      item?.unavailableLabel ||
      item?.statusLabel ||
      item?.availableFrom ||
      "",
  ).trim();

  if (customLabel) {
    return { isUnavailable: true, label: customLabel, tone: "scheduled" };
  }

  return {
    isUnavailable: true,
    label: "Next Batch Soon",
    tone: "scheduled",
  };
};

// 7. CATALOG, SUBCATEGORIES & CART ENGINE
function getItemDatabaseOfferPrice(item) {
  if (!item) return null;
  const offerMap =
    isRealBuildingName(currentBuilding) &&
    Object.keys(buildingOfferPrices).length > 0
      ? buildingOfferPrices
      : dbOfferPricesMap;
  if (offerMap && offerMap[item.id] !== undefined) {
    const mappedPrice = Number(offerMap[item.id]);
    if (mappedPrice > 0) return mappedPrice;
  }
  const itemOfferField = Number(
    item.offerPrice ?? item.offer_price ?? item.discount_price ?? 0,
  );
  return itemOfferField > 0 ? itemOfferField : null;
}

function getItemSubCategory(item) {
  return String(
    item.subCategory ||
      item.sub_category ||
      item.subcategory ||
      item.subType ||
      "",
  ).trim();
}

function isItemComboProduct(item) {
  const cat = String(item.category || item.type || "")
    .toLowerCase()
    .trim();
  const sub = getItemSubCategory(item).toLowerCase();
  const name = String(item.name || item.item_name || "").toLowerCase();
  return (
    item.isCombo === true ||
    cat === "combos" ||
    cat === "combo" ||
    sub.includes("combo") ||
    name.includes("combo") ||
    name.includes("platter")
  );
}

function normalizeSlotLabel(slotStr) {
  if (!slotStr) return "";
  const s = String(slotStr)
    .replace(/•\s*🎁\s*FREE DELIVERY/gi, "")
    .replace(/•\s*FREE/gi, "")
    .trim()
    .toUpperCase();
  const m = s.match(
    /(\d{1,2}:\d{2})\s*(?:AM|PM)?\s*-\s*(\d{1,2}:\d{2})\s*(AM|PM)/i,
  );
  return m ? `${m[1]} - ${m[2]} ${m[3].toUpperCase()}` : s;
}

async function loadDatabaseOfferPriceList() {
  try {
    const snap = await db.collection("buildings_rows").get();
    let matchedBuildingData = null;
    const cleanedCurrent = extractCleanBuildingName(currentBuilding);

    if (cleanedCurrent && cleanedCurrent !== currentBuilding) {
      currentBuilding = cleanedCurrent;
      localStorage.setItem("tastea_building", cleanedCurrent);
    }

    snap.forEach((doc) => {
      const bData = doc.data();
      const bName = (
        bData.name ||
        bData.buildingName ||
        bData.building_name ||
        ""
      )
        .trim()
        .toUpperCase();
      if (cleanedCurrent && bName && cleanedCurrent === bName) {
        matchedBuildingData = bData;
      }
    });
    if (matchedBuildingData) {
      isBuildingApprovedAndPriced =
        String(matchedBuildingData.status || "Approved").toLowerCase() !==
        "pending";
      isCurrentBuildingSubEnabled =
        matchedBuildingData.isSubBuilding === true ||
        matchedBuildingData.subscriptionEnabled === true ||
        matchedBuildingData.isSubscribedBuilding === true;
      localStorage.setItem(
        "tastea_bldg_sub_enabled",
        isCurrentBuildingSubEnabled ? "true" : "false",
      );

      const savedArea = [
        matchedBuildingData.area || matchedBuildingData.location || "",
        matchedBuildingData.pincode || "",
      ]
        .filter(Boolean)
        .join(", ");
      window.currentBuildingRegisteredArea = savedArea;
      localStorage.setItem("tastea_bldg_area", savedArea);

      currentBuildingDeliveryCharges = Number(
        matchedBuildingData.deliveryCharge ??
          matchedBuildingData.delivery_charge ??
          matchedBuildingData.deliveryCharges ??
          0,
      );
      localStorage.setItem("tastea_charge", currentBuildingDeliveryCharges);

      if (
        Array.isArray(matchedBuildingData.batches) &&
        matchedBuildingData.batches.length > 0
      ) {
        buildingBatches = matchedBuildingData.batches;
      }

      const freeSlots = (
        Array.isArray(matchedBuildingData.batches)
          ? matchedBuildingData.batches
          : []
      )
        .filter(
          (bt) => bt && (bt.isSubBatch === true || bt.isFreeSubBatch === true),
        )
        .map((bt) =>
          normalizeSlotLabel(
            bt.slot || bt.deliveryInterval || bt.deliveryTime || bt.time || "",
          ),
        )
        .filter(Boolean);

      window.currentBuildingFreeSlots = freeSlots;
      localStorage.setItem("tastea_bldg_free_slots", JSON.stringify(freeSlots));

      if (typeof updateCartUI === "function") updateCartUI();
    }
  } catch (err) {
    console.error("Error loading building price list:", err);
  }
}

async function loadStorefrontCatalogs() {
  const MENU_CACHE_KEY = "tastea_sf_menu_cache_v1";

  const applyCatalogArray = (itemsList) => {
    allProductsCache = itemsList;
    dbOfferPricesMap = {};
    itemsList.forEach((val) => {
      const itemOffer = Number(
        val.offerPrice ?? val.offer_price ?? val.discount_price ?? 0,
      );
      if (itemOffer > 0) dbOfferPricesMap[val.id] = itemOffer;
    });
    try {
      renderStorefrontSections();
    } catch (err) {
      console.error("renderStorefrontSections error:", err);
    }

    // Deep-link redirect for shared Building + Product links from WhatsApp
    if (!window.__tasteaSharedItemHandled && itemsList.length > 0) {
      const params = new URLSearchParams(window.location.search);
      const sharedBldgRaw =
        params.get("bldg") || params.get("building") || params.get("office");
      const sharedItem =
        params.get("item") ||
        params.get("product") ||
        params.get("id") ||
        params.get("p");

      if (sharedBldgRaw && typeof extractCleanBuildingName === "function") {
        const cleanBldg = extractCleanBuildingName(sharedBldgRaw);
        if (
          typeof isRealBuildingName === "function" &&
          isRealBuildingName(cleanBldg)
        ) {
          currentBuilding = cleanBldg;
          localStorage.setItem("tastea_building", cleanBldg);
          localStorage.setItem("tastea_building_raw", cleanBldg);
          if (typeof loadDatabaseOfferPriceList === "function") {
            loadDatabaseOfferPriceList();
          }
          if (typeof updateHeaderBuildingDisplay === "function") {
            updateHeaderBuildingDisplay(cleanBldg);
          }
        }
      }

      if (sharedItem) {
        const cleanQuery = String(sharedItem).trim().toLowerCase();
        const found = itemsList.some((p) => {
          const pId = String(p.id || "").toLowerCase();
          const pName = String(p.name || p.item_name || "")
            .trim()
            .toLowerCase();
          return (
            pId === cleanQuery ||
            pName === cleanQuery ||
            pName.includes(cleanQuery)
          );
        });

        if (found) {
          window.__tasteaSharedItemHandled = true;
          setTimeout(() => {
            jumpToCatalogProduct(sharedItem);
          }, 250);
        }
      }
    }
  };

  try {
    const cachedRaw = localStorage.getItem(MENU_CACHE_KEY);
    if (cachedRaw) {
      const parsedMenu = JSON.parse(cachedRaw);
      if (Array.isArray(parsedMenu) && parsedMenu.length > 0) {
        applyCatalogArray(parsedMenu);
      }
    }
  } catch (e) {}

  try {
    const snap = await db.collection("menu_items_rows").get();
    const freshMenu = [];
    snap.forEach((doc) => {
      freshMenu.push({ id: doc.id, ...doc.data() });
    });

    applyCatalogArray(freshMenu);

    try {
      const lightweightCopy = freshMenu.map((item) => {
        const copy = { ...item };
        if (String(copy.image || "").startsWith("data:")) copy.image = "";
        if (String(copy.image_url || "").startsWith("data:"))
          copy.image_url = "";
        return copy;
      });
      localStorage.setItem(MENU_CACHE_KEY, JSON.stringify(lightweightCopy));
    } catch (storageErr) {}
  } catch (e) {
    console.error("Firebase menu fetch error:", e);
    if (!Array.isArray(allProductsCache) || allProductsCache.length === 0) {
      const grid = document.getElementById("storefront-menu-grid");
      if (grid) {
        grid.innerHTML = `<div class="glass-card p-6 rounded-3xl text-center text-xs col-span-full" style="color:#db2777;">Menu fetch error: ${e.message}</div>`;
      }
    }
  }
}

function isItemDailyAssigned(item) {
  if (!item) return false;
  const assignStr = String(
    item.assignType ||
      item.assignment ||
      item.schedule ||
      item.menuType ||
      item.availability ||
      item.dayType ||
      "",
  )
    .toLowerCase()
    .trim();
  if (
    item.activeDaily === true ||
    item.is_daily === true ||
    item.daily === true ||
    item.isDailyItem === true ||
    item.alwaysAvailable === true ||
    item.readyToDeliver === true ||
    assignStr === "daily" ||
    assignStr === "all" ||
    assignStr === "everyday" ||
    assignStr.includes("daily")
  ) {
    return true;
  }
  return (
    Array.isArray(item.assignedDays) &&
    item.assignedDays.map((d) => String(d).toLowerCase()).includes("daily")
  );
}

function isItemTodayAssigned(item) {
  if (!item) return false;
  const assignStr = String(
    item.assignType ||
      item.assignment ||
      item.schedule ||
      item.menuType ||
      item.availability ||
      item.dayType ||
      "",
  )
    .toLowerCase()
    .trim();
  if (
    item.activeToday === true ||
    item.is_todays_special === true ||
    item.today === true ||
    assignStr === "today" ||
    assignStr.includes("today")
  ) {
    return true;
  }
  return (
    Array.isArray(item.assignedDays) &&
    item.assignedDays.map((d) => String(d).toLowerCase()).includes("today")
  );
}

window.tasteaCatImageIndexMap = window.tasteaCatImageIndexMap || {};

function getCategoryImagesPool(catKey) {
  const normKey = String(catKey || "")
    .toLowerCase()
    .trim();
  const list = (allProductsCache || []).filter((i) => {
    if (i.isDisabled || i.disabled || i.isPaused || i.paused) return false;
    const c = String(i.category || i.type || "")
      .toLowerCase()
      .trim();
    const img = String(i.image || i.image_url || "").trim();
    if (!img || img.includes("flaticon")) return false;
    if (normKey === "combos") return isItemComboProduct(i);
    if (normKey === "beverages" || normKey === "drinks") {
      return c === "beverages" || c === "drinks" || c === "cool drinks";
    }
    return c === normKey;
  });
  const seen = new Set();
  const uniqueUrls = [];
  list.forEach((item) => {
    const u = String(item.image || item.image_url || "").trim();
    if (u && !seen.has(u)) {
      seen.add(u);
      uniqueUrls.push(u);
    }
  });
  return uniqueUrls;
}

function getCategorySampleImage(catKey, fallbackUrl) {
  const pool = getCategoryImagesPool(catKey);
  if (pool.length === 0) return fallbackUrl;
  const idx = Number(window.tasteaCatImageIndexMap[catKey] || 0) % pool.length;
  return pool[idx] || fallbackUrl;
}

function runCategoryImageFadeCycle() {
  const catKeys = ["combos", "snacks", "beverages", "food"];
  catKeys.forEach((key) => {
    const pool = getCategoryImagesPool(key);
    if (pool.length <= 1) return;
    const curIdx = Number(window.tasteaCatImageIndexMap[key] || 0);
    const nextIdx = (curIdx + 1) % pool.length;
    window.tasteaCatImageIndexMap[key] = nextIdx;
    const nextUrl = pool[nextIdx];

    const btn = document.getElementById(`cat-btn-${key}`);
    const imgEl = btn ? btn.querySelector("img") : null;
    if (!imgEl || !nextUrl) return;
    imgEl.style.transition = "opacity 0.4s ease-in-out";
    imgEl.style.opacity = "0.12";
    setTimeout(() => {
      imgEl.src = nextUrl;
      imgEl.style.opacity = "1";
    }, 380);
  });
}

if (!window.__tasteaCatFadeTimerStarted) {
  window.__tasteaCatFadeTimerStarted = true;
  setInterval(runCategoryImageFadeCycle, 3600);
}

window.hasUserClickedMainCategory = false;

function applyStickyCategoryBehavior() {
  const topHeader = document.getElementById("main-office-pass-header");
  if (topHeader) {
    topHeader.classList.remove("sticky", "top-0");
    topHeader.classList.add("relative");
  }

  let syncStyle = document.getElementById("tastea-cat-grid-sync");
  if (!syncStyle) {
    syncStyle = document.createElement("style");
    syncStyle.id = "tastea-cat-grid-sync";
    document.head.appendChild(syncStyle);
  }
  syncStyle.textContent = `
    #view-hot-menu #visual-main-category-bar {
      display: grid !important;
      grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
      gap: 8px !important;
      width: 100% !important;
      max-width: 100% !important;
      box-sizing: border-box !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow-x: visible !important;
    }
    #view-hot-menu #visual-main-category-bar > button {
      width: 100% !important;
      min-width: 0 !important;
      margin: 0 !important;
      box-sizing: border-box !important;
    }
  `;

  const bar = document.getElementById("visual-main-category-bar");
  if (!bar || !bar.parentElement) return;

  bar.parentElement.className = "sticky top-0 z-30 transition-all duration-200";
  bar.parentElement.style.setProperty("position", "sticky", "important");
  bar.parentElement.style.setProperty("top", "0", "important");
  bar.parentElement.style.setProperty("z-index", "40", "important");
  bar.parentElement.style.setProperty("background", "#f8fafc", "important");
  bar.parentElement.style.setProperty("box-sizing", "border-box", "important");
  bar.parentElement.style.setProperty(
    "width",
    "calc(100% + 32px)",
    "important",
  );
  bar.parentElement.style.setProperty("padding", "8px 16px", "important");
  bar.parentElement.style.setProperty(
    "margin",
    "0 -16px 8px -16px",
    "important",
  );
  bar.parentElement.style.setProperty(
    "border-bottom",
    "1px solid #e2e8f0",
    "important",
  );
  bar.parentElement.style.setProperty(
    "box-shadow",
    "0 4px 12px rgba(15, 23, 42, 0.05)",
    "important",
  );
  bar.parentElement.style.setProperty("display", "flex", "important");
  bar.parentElement.style.setProperty("flex-direction", "column", "important");
  bar.parentElement.style.setProperty("gap", "8px", "important");
}

function buildUniformCategoryBarHtml(mode, activeKey, showSelectionHighlight) {
  const items = [
    {
      key: "combos",
      label: "Combos",
      img: getCategorySampleImage(
        "combos",
        "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=300&q=80",
      ),
    },
    {
      key: "snacks",
      label: "Snacks",
      img: getCategorySampleImage(
        "snacks",
        "https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=300&q=80",
      ),
    },
    {
      key: "beverages",
      label: "Beverages",
      img: getCategorySampleImage(
        "beverages",
        "https://images.unsplash.com/photo-1544787219-7f47ccb76574?auto=format&fit=crop&w=300&q=80",
      ),
    },
    {
      key: "food",
      label: "Food",
      img: getCategorySampleImage(
        "food",
        "https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=300&q=80",
      ),
    },
  ];

  return items
    .map((c) => {
      const isSelected = showSelectionHighlight && activeKey === c.key;
      return `
        <button
          type="button"
          id="cat-btn-${c.key}"
          onclick="switchMenuCategory('${c.key}')"
          style="min-width:0; width:100%; overflow:hidden; border-radius:14px; padding:4px; display:flex; flex-direction:column; align-items:center; justify-content:space-between; cursor:pointer; transition:all 0.2s ease; ${
            isSelected
              ? "background:#f3e8ff; border:2px solid #581c87; box-shadow:0 4px 10px rgba(88,28,135,0.18);"
              : "background:#ffffff; border:1px solid #e2e8f0;"
          }"
        >
          <div style="width:100%; height:44px; border-radius:10px; overflow:hidden; background:#f1f5f9; margin-bottom:3px;">
            <img
              src="${c.img}"
              alt="${c.label}"
              loading="lazy"
              style="width:100%; height:100%; object-fit:cover; display:block; opacity:1; transition:opacity 0.4s ease-in-out;"
              onerror="this.src='https://cdn-icons-png.flaticon.com/512/3076/3076137.png'"
            />
          </div>
          <span style="width:100%; text-align:center; font-size:9px; font-weight:900; text-transform:uppercase; letter-spacing:0.1px; line-height:1.1; color:${isSelected ? "#581c87" : "#111827"}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${c.label}</span>
        </button>
      `;
    })
    .join("");
}

function renderVisualCategoryCapsuleBar() {
  const snacksBtn = document.getElementById("cat-btn-snacks");
  const parentGrid =
    document.getElementById("visual-main-category-bar") ||
    snacksBtn?.parentElement;
  if (!parentGrid) return;

  parentGrid.id = "visual-main-category-bar";
  parentGrid.className = "w-full pt-1";
  parentGrid.style.cssText =
    "display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:8px; width:100%; overflow-x:visible;";

  parentGrid.innerHTML = buildUniformCategoryBarHtml(
    "home",
    activeCategory,
    Boolean(window.hasUserClickedMainCategory),
  );

  applyStickyCategoryBehavior();
}

function switchMenuCategory(cat) {
  activeCategory = cat;
  activeSubCategory = "all";
  window.activeHomeSubCategory = "ALL";
  window.hasUserClickedMainCategory = true;
  renderStorefrontSections();

  setTimeout(() => {
    const mainCatBar = document.getElementById("visual-main-category-bar");
    const targetHeader =
      document.getElementById(`cat-section-header-${cat}`) ||
      document.getElementById("special-section-title");
    if (targetHeader) {
      const stickyHeight = mainCatBar?.parentElement
        ? mainCatBar.parentElement.offsetHeight + 10
        : 140;
      const y =
        targetHeader.getBoundingClientRect().top +
        window.pageYOffset -
        stickyHeight;
      window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
    }
  }, 80);
}

function switchHotSubCategory(subCat) {
  activeSubCategory = subCat;
  window.activeHomeSubCategory = subCat === "all" ? "ALL" : subCat;
  renderStorefrontSections();
}

// ================= MANDATORY / OPTIONAL ADD-ON ENGINE =================
window.getMissingMandatoryAddonForCart = function () {
  for (const cartId of Object.keys(cart || {})) {
    if (!cart[cartId] || cart[cartId].qty <= 0) continue;
    const prod = (allProductsCache || []).find(
      (p) => String(p.id) === String(cartId),
    );
    if (
      prod &&
      prod.addonRequired === true &&
      Array.isArray(prod.addonItemIds) &&
      prod.addonItemIds.length > 0
    ) {
      const hasAddonInCart = prod.addonItemIds.some(
        (aid) => cart[aid] && Number(cart[aid].qty || 0) > 0,
      );
      if (!hasAddonInCart) {
        return { parentProd: prod, addonIds: prod.addonItemIds };
      }
    }
  }
  return null;
};

window.closeItemAddonPickerModal = function () {
  const modal = document.getElementById("tastea-addon-picker-modal");
  if (modal) modal.remove();
  if (typeof window.setGlobalModalScrollLock === "function") {
    window.setGlobalModalScrollLock(false);
  }
};

window.confirmAddonSelectionAndAdd = function (parentId, parentQty, addonId) {
  const parentProd = (allProductsCache || []).find(
    (p) => String(p.id) === String(parentId),
  );
  const addonProd = (allProductsCache || []).find(
    (p) => String(p.id) === String(addonId),
  );

  if (parentProd && parentQty > 0 && !cart[parentId]) {
    const pOffer = getItemDatabaseOfferPrice(parentProd);
    const pPrice =
      pOffer !== null && pOffer > 0
        ? Number(pOffer)
        : Number(parentProd.price || parentProd.unit_price || 0);
    cart[parentId] = {
      id: parentProd.id,
      name: parentProd.name || parentProd.item_name || "Item",
      price: pPrice,
      qty: parentQty,
    };
  }

  if (addonProd) {
    const aOffer = getItemDatabaseOfferPrice(addonProd);
    const aPrice =
      aOffer !== null && aOffer > 0
        ? Number(aOffer)
        : Number(addonProd.price || addonProd.unit_price || 0);
    const aMin = Number(addonProd.minQty || addonProd.min_qty || 1);
    if (!cart[addonId]) {
      cart[addonId] = {
        id: addonProd.id,
        name: addonProd.name || addonProd.item_name || "Add-on",
        price: aPrice,
        qty: Math.max(1, aMin),
      };
    } else {
      cart[addonId].qty += 1;
    }
  }

  window.closeItemAddonPickerModal();
  updateCartUI();
  renderStorefrontSections();
  showToast("Added to cart!");
};

window.skipOptionalAddonAndAddParent = function (parentId, parentQty) {
  const parentProd = (allProductsCache || []).find(
    (p) => String(p.id) === String(parentId),
  );
  if (parentProd && parentQty > 0 && !cart[parentId]) {
    const pOffer = getItemDatabaseOfferPrice(parentProd);
    const pPrice =
      pOffer !== null && pOffer > 0
        ? Number(pOffer)
        : Number(parentProd.price || parentProd.unit_price || 0);
    cart[parentId] = {
      id: parentProd.id,
      name: parentProd.name || parentProd.item_name || "Item",
      price: pPrice,
      qty: parentQty,
    };
  }
  window.closeItemAddonPickerModal();
  updateCartUI();
  renderStorefrontSections();
};

window.openItemAddonPickerModal = function (parentProd, pendingParentQty = 0) {
  if (!parentProd) return;
  window.closeItemAddonPickerModal();

  const isRequired = parentProd.addonRequired === true;
  const addonIds = Array.isArray(parentProd.addonItemIds)
    ? parentProd.addonItemIds
    : [];

  const availableAddons = (allProductsCache || []).filter(
    (p) =>
      addonIds.includes(String(p.id)) &&
      p.isDisabled !== true &&
      p.disabled !== true &&
      p.soldOut !== true &&
      p.isSoldOut !== true &&
      p.inStock !== false,
  );

  if (availableAddons.length === 0) {
    if (isRequired) {
      showToast(
        `Required add-on for ${parentProd.name} is currently out of stock.`,
        "danger",
      );
      return;
    }
    if (pendingParentQty > 0) {
      window.skipOptionalAddonAndAddParent(parentProd.id, pendingParentQty);
    }
    return;
  }

  const rowsHtml = availableAddons
    .map((a) => {
      const aOffer = getItemDatabaseOfferPrice(a);
      const aPrice =
        aOffer !== null && aOffer > 0
          ? Number(aOffer)
          : Number(a.price || a.unit_price || 0);
      const imgUrl =
        a.image ||
        a.image_url ||
        "https://cdn-icons-png.flaticon.com/512/3076/3076137.png";

      return `
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; background:#ffffff; border:1.5px solid #e2e8f0; border-radius:14px; padding:10px 12px;">
          <div style="display:flex; align-items:center; gap:10px; min-width:0; flex:1;">
            <img src="${imgUrl}" alt="${a.name}" style="width:44px; height:44px; border-radius:10px; object-fit:cover; flex-shrink:0;" onerror="this.src='https://cdn-icons-png.flaticon.com/512/3076/3076137.png'" />
            <div style="min-width:0;">
              <p style="margin:0; font-size:13px; font-weight:800; color:#111827; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${a.name}</p>
              <span style="font-size:12px; font-weight:900; color:#581c87;">₹${aPrice}</span>
            </div>
          </div>
          <button
            type="button"
            onclick="confirmAddonSelectionAndAdd('${parentProd.id}', ${pendingParentQty}, '${a.id}')"
            style="background:#581c87; color:#ffffff; border:none; border-radius:10px; padding:8px 14px; font-size:11.5px; font-weight:900; cursor:pointer; flex-shrink:0;"
          >
            + Add
          </button>
        </div>`;
    })
    .join("");

  const modal = document.createElement("div");
  modal.id = "tastea-addon-picker-modal";
  modal.style.cssText =
    "position:fixed; inset:0; background:rgba(15,23,42,0.72); z-index:99999; display:flex; align-items:flex-end; justify-content:center; padding:0;";
  modal.innerHTML = `
    <div style="background:#f8fafc; width:100%; max-width:480px; max-height:82vh; overflow-y:auto; border-radius:24px 24px 0 0; padding:18px 16px 24px 16px; box-shadow:0 -12px 32px rgba(0,0,0,0.35);">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; margin-bottom:12px;">
        <div>
          <span style="display:inline-block; font-size:10px; font-weight:900; text-transform:uppercase; padding:3px 9px; border-radius:999px; margin-bottom:5px; ${
            isRequired
              ? "background:#fdf2f8; color:#db2777; border:1px solid #fbcfe8;"
              : "background:#faf5ff; color:#581c87; border:1px solid #e9d5ff;"
          }">
            ${isRequired ? "Required Add-on" : "Recommended Add-on"}
          </span>
          <h3 style="margin:0; font-size:15px; font-weight:900; color:#111827;">
            Select add-on for ${parentProd.name}
          </h3>
        </div>
        <button type="button" onclick="closeItemAddonPickerModal()" style="width:30px; height:30px; border-radius:999px; border:1px solid #cbd5e1; background:#ffffff; color:#475569; font-weight:900; cursor:pointer;">✕</button>
      </div>

      <div style="display:flex; flex-direction:column; gap:8px; margin-bottom:12px;">
        ${rowsHtml}
      </div>

      ${
        !isRequired && pendingParentQty > 0
          ? `<button type="button" onclick="skipOptionalAddonAndAddParent('${parentProd.id}', ${pendingParentQty})" style="width:100%; padding:11px; border-radius:12px; border:1.5px solid #cbd5e1; background:#ffffff; color:#475569; font-size:12px; font-weight:800; cursor:pointer;">
               Skip & Add ${parentProd.name} Only
             </button>`
          : ""
      }
    </div>
  `;

  document.body.appendChild(modal);
  if (typeof window.setGlobalModalScrollLock === "function") {
    window.setGlobalModalScrollLock(true);
  }
};

window.changeItemQty = function (id, name, price, delta, minQ = 1) {
  const { states, nextOpenKey } = evaluateLiveBatchStates();

  if (states[activeBatchFilter] === "closed" && delta > 0) {
    if (states[nextOpenKey] === "open") {
      activeBatchFilter = nextOpenKey;
      refreshBatchSelectorVisuals();
    } else {
      showToast("Kitchen closed today.", "danger");
      return;
    }
  }

  const hasScannedBuilding =
    isRealBuildingName(currentBuilding) && isBuildingApprovedAndPriced;
  if (!hasScannedBuilding) {
    showToast("Scan Office QR to order.", "danger");
    openQrModal("scan");
    return;
  }

  if (delta > 0 && !cart[id]) {
    const prodObj = (allProductsCache || []).find(
      (p) => String(p.id) === String(id),
    );
    if (
      prodObj &&
      Array.isArray(prodObj.addonItemIds) &&
      prodObj.addonItemIds.length > 0
    ) {
      const alreadyHasAddon = prodObj.addonItemIds.some(
        (aid) => cart[aid] && Number(cart[aid].qty || 0) > 0,
      );
      if (!alreadyHasAddon) {
        window.openItemAddonPickerModal(prodObj, Math.max(minQ, delta));
        return;
      }
    }
  }
  if (!cart[id]) {
    if (delta > 0) cart[id] = { id, name, price, qty: Math.max(minQ, delta) };
  } else {
    cart[id].qty += delta;
    if (cart[id].qty < minQ) delete cart[id];
  }
  updateCartUI();
  renderStorefrontSections();
};

window.onDirectQuantityTyped = function (id, name, price, minQ, typedValue) {
  let parsedQty = parseInt(typedValue, 10);
  if (isNaN(parsedQty) || parsedQty < minQ) {
    showToast(`Min qty is ${minQ}`, "danger");
    parsedQty = minQ;
  }
  cart[id] = { id, name, price, qty: parsedQty };
  updateCartUI();
  renderStorefrontSections();
};

function updateCartUI() {
  let totalQty = 0;
  let subtotalOfferPrice = 0;
  let subtotalBasePrice = 0;

  Object.values(cart).forEach((i) => {
    totalQty += i.qty;
    subtotalOfferPrice += i.price * i.qty;
    const matchedProd = allProductsCache.find((p) => p.id === i.id);
    const trueBase = matchedProd
      ? Number(matchedProd.price || matchedProd.unit_price || i.price + 20)
      : i.price + 20;
    subtotalBasePrice += trueBase * i.qty;
  });

  const countEl = document.getElementById("cart-item-count");
  if (countEl) countEl.innerText = totalQty;

  const totalEl = document.getElementById("cart-total-price");
  if (totalEl) totalEl.innerText = "₹" + subtotalOfferPrice;

  const baseTotalEl = document.getElementById("cart-base-total-price");
  if (baseTotalEl) {
    if (subtotalBasePrice > subtotalOfferPrice) {
      baseTotalEl.innerText = `₹${subtotalBasePrice}`;
      baseTotalEl.classList.remove("hidden");
    } else {
      baseTotalEl.classList.add("hidden");
    }
  }

  const isVisible = totalQty > 0 && activeMainView === "hot-menu";
  const hotView = document.getElementById("view-hot-menu");
  if (hotView) {
    hotView.style.paddingBottom = isVisible ? "190px" : "96px";
  }

  const floatingBar = document.getElementById("floating-cart-bar");
  if (floatingBar) {
    const wasHidden = floatingBar.classList.contains("hidden");
    floatingBar.classList.toggle("hidden", !isVisible);

    if (wasHidden && isVisible) {
      setTimeout(() => {
        window.scrollBy({ top: 110, behavior: "smooth" });
      }, 50);
    }
    const innerCard = floatingBar.firstElementChild;
    if (!innerCard) return;

    const minReq =
      typeof window.getActiveMinCartRequirement === "function"
        ? window.getActiveMinCartRequirement("regular")
        : 0;
    const shortage = Math.max(0, minReq - subtotalOfferPrice);

    let minNoteEl = document.getElementById("floating-cart-min-note");
    if (!minNoteEl) {
      minNoteEl = document.createElement("div");
      minNoteEl.id = "floating-cart-min-note";
      innerCard.insertBefore(minNoteEl, innerCard.firstChild);
    }

    const checkoutBtn = innerCard.querySelector("button");
    if (totalQty > 0 && minReq > 0 && shortage > 0) {
      const pct = Math.min(
        100,
        Math.max(8, Math.round((subtotalOfferPrice / minReq) * 100)),
      );
      minNoteEl.style.cssText =
        "grid-column: 1 / -1; width: 100%; background: #faf5ff; color: #3b0764; border: 1px solid #d8b4fe; border-radius: 12px; padding: 7px 10px; margin-bottom: 2px;";
      minNoteEl.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:11px; font-weight:800; margin-bottom:5px;">
          <span style="color:#581c87;">Add ₹${shortage} more to checkout</span>
          <span style="color:#db2777; font-size:10px; background:#fdf2f8; border:1px solid #fbcfe8; padding:2px 7px; border-radius:999px;">Min ₹${minReq}</span>
        </div>
        <div style="width:100%; height:5px; background:#e9d5ff; border-radius:999px; overflow:hidden;">
          <div style="width:${pct}%; height:100%; background:linear-gradient(90deg,#581c87,#ec4899); border-radius:999px; transition:width 0.25s ease;"></div>
        </div>
      `;
      minNoteEl.classList.remove("hidden");
      if (checkoutBtn) {
        checkoutBtn.style.background = "#e2e8f0";
        checkoutBtn.style.color = "#64748b";
        checkoutBtn.style.boxShadow = "none";
      }
    } else {
      minNoteEl.classList.add("hidden");
      if (checkoutBtn) {
        checkoutBtn.style.background = "";
        checkoutBtn.style.color = "";
        checkoutBtn.style.boxShadow = "";
      }
    }
  }
}

window.setGlobalModalScrollLock = function (lock) {
  document.body.style.overflow = lock ? "hidden" : "";
};

function closeSavingsBottomPopup() {
  const popupEl = document.getElementById("savings-bottom-popup");
  if (!popupEl) return;
  popupEl.classList.remove("popup-visible");
  popupEl.classList.add("popup-hidden");
}

// 8. BANNERS & SMART REDIRECTS
function jumpToCatalogProduct(productQuery, optionalCategory = "") {
  if (!productQuery && !optionalCategory) return;
  const cleanQuery = String(productQuery || "")
    .trim()
    .toLowerCase();
  const matchedItem = allProductsCache.find((p) => {
    const pId = String(p.id || "").toLowerCase();
    const pName = String(p.name || p.item_name || "")
      .trim()
      .toLowerCase();
    return (
      cleanQuery &&
      (pId === cleanQuery || pName === cleanQuery || pName.includes(cleanQuery))
    );
  });
  switchMainAppView("hot-menu");
  if (matchedItem) {
    const targetCat = String(
      matchedItem.category || matchedItem.type || optionalCategory || "snacks",
    )
      .toLowerCase()
      .trim();
    if (["snacks", "beverages", "food", "combos"].includes(targetCat)) {
      switchMenuCategory(targetCat);
    }
    setTimeout(() => {
      const cardEl = document.getElementById(`prod-card-${matchedItem.id}`);
      if (cardEl) {
        cardEl.scrollIntoView({ behavior: "smooth", block: "center" });
        cardEl.classList.add("highlight-target-item");
        setTimeout(
          () => cardEl.classList.remove("highlight-target-item"),
          3500,
        );
      }
    }, 150);
  }
}

function executeSmartBannerRedirect(
  action,
  target,
  title = "",
  category = "",
  customWaMsg = "",
) {
  const cleanAct = String(action || "")
    .toLowerCase()
    .trim();
  const cleanTarget = String(target || "").trim();
  const combined = `${cleanAct} ${cleanTarget} ${title}`.toLowerCase();

  if (cleanAct === "external" || cleanTarget.startsWith("http")) {
    if (cleanTarget) window.open(cleanTarget, "_blank");
    return;
  }
  if (
    cleanAct === "whatsapp" ||
    cleanAct === "enquiry" ||
    combined.includes("whatsapp")
  ) {
    const msg =
      customWaMsg ||
      `Hello Tastea, I would like to enquire about ${title || "office deliveries"}.`;
    window.open(
      `https://wa.me/${ADMIN_WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`,
      "_blank",
    );
    return;
  }
  if (cleanAct === "category" || cleanAct === "explore") {
    switchMainAppView("hot-menu");
    if (
      category &&
      ["snacks", "beverages", "food", "combos"].includes(category.toLowerCase())
    ) {
      switchMenuCategory(category.toLowerCase());
    }
    return;
  }
  jumpToCatalogProduct(cleanTarget || title, category);
}

async function loadDynamicBannersFromAdmin() {
  const BANNER_CACHE_KEY = "tastea_sf_banners_cache_v1";

  const renderBannerListsToDom = (rawBannersList) => {
    const carouselContainer = document.getElementById("tastea-banner-scroll");

    let carouselBanners = [];
    window.storefrontGridBanners = {
      grid_top: [],
      grid_mid: [],
      grid_bottom: [],
    };

    (rawBannersList || []).forEach((b) => {
      if (!b || b.active === false) return;
      const t = String(b.type || "carousel")
        .toLowerCase()
        .trim();
      if (t === "grid" || t === "grid_top")
        window.storefrontGridBanners.grid_top.push(b);
      else if (t === "grid_mid") window.storefrontGridBanners.grid_mid.push(b);
      else if (t === "grid_bottom")
        window.storefrontGridBanners.grid_bottom.push(b);
      else if (t === "carousel") carouselBanners.push(b);
    });

    const buildBannerSlideHtml = (b) => {
      const bgImageStyle = b.image
        ? `background-image: url('${b.image}'); background-size: cover; background-position: center;`
        : "background: linear-gradient(135deg, #581c87 0%, #db2777 100%);";
      const rawAction = String(b.action || "explore").toLowerCase();
      const isDirectOrder = rawAction === "product";
      const rawTarget = escBannerAttr(
        rawAction === "external"
          ? b.url || b.target || ""
          : b.target || b.productId || b.itemName || b.url || "",
      );
      const rawTitle = escBannerAttr(b.title || "");
      const rawWaMsg = escBannerAttr(b.whatsappMsg || "");
      const buttonText =
        b.buttonText || (isDirectOrder ? "Order Now" : "Explore");
      const hasTitle = Boolean(String(b.title || "").trim());

      const onBannerTap = isDirectOrder
        ? `quickOrderFromBannerOrGrid('${rawTarget}', '${rawTitle}', '${escBannerAttr(b.category || "")}')`
        : `executeSmartBannerRedirect('${escBannerAttr(rawAction)}', '${rawTarget}', '${rawTitle}', '${escBannerAttr(b.category || "")}', '${rawWaMsg}')`;

      return `
              <div onclick="${onBannerTap}" class="tastea-banner" style="${bgImageStyle}">
                <div class="tastea-banner-transparent-bar ${hasTitle ? "" : "no-title"}">
                  ${hasTitle ? `<h2 class="text-xs font-black flex-1 min-w-0">${b.title}</h2>` : ""}
                  <button type="button" class="tastea-banner-glass-btn">${buttonText}</button>
                </div>
              </div>`;
    };

    if (carouselContainer) {
      carouselContainer.innerHTML =
        carouselBanners.map(buildBannerSlideHtml).join("") ||
        `<div class="glass-card p-6 rounded-3xl text-center text-xs w-full">No banners configured.</div>`;
    }

    if (
      typeof renderStorefrontSections === "function" &&
      allProductsCache.length > 0
    ) {
      renderStorefrontSections();
    }
  };

  try {
    const cachedBannersRaw = localStorage.getItem(BANNER_CACHE_KEY);
    if (cachedBannersRaw) {
      const parsedBanners = JSON.parse(cachedBannersRaw);
      if (Array.isArray(parsedBanners) && parsedBanners.length > 0) {
        renderBannerListsToDom(parsedBanners);
      }
    }
  } catch (e) {}

  try {
    const docRef = await db
      .collection("settings")
      .doc("storefront_banners_v2")
      .get();

    if (docRef.exists && Array.isArray(docRef.data().banners)) {
      const freshBanners = docRef.data().banners;
      renderBannerListsToDom(freshBanners);
      try {
        const lightBanners = freshBanners.map((b) => {
          const copy = { ...b };
          if (String(copy.image || "").startsWith("data:")) copy.image = "";
          return copy;
        });
        localStorage.setItem(BANNER_CACHE_KEY, JSON.stringify(lightBanners));
      } catch (storageErr) {}
    }
  } catch (e) {
    console.error("Error loading banners:", e);
  }
}
