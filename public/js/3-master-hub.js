// ============================================================================
// PRIORITY 3: MASTER CATALOG (1-TAP MOBILE SHOW/HIDE & IN-STOCK/SOLD-OUT) + BUILDINGS & QR
// ============================================================================

const CATALOG_WEEK_DAYS = [
  { key: "mon", label: "Mon", short: "Mo" },
  { key: "tue", label: "Tue", short: "Tu" },
  { key: "wed", label: "Wed", short: "We" },
  { key: "thu", label: "Thu", short: "Th" },
  { key: "fri", label: "Fri", short: "Fr" },
  { key: "sat", label: "Sat", short: "Sa" },
  { key: "sun", label: "Sun", short: "Su" },
];

const ALL_7_DAYS_KEYS = CATALOG_WEEK_DAYS.map((d) => d.key);
const ALL_7_DAYS_SCHEDULE = {
  mon: true,
  tue: true,
  wed: true,
  thu: true,
  fri: true,
  sat: true,
  sun: true,
};

let catalogSearchTimer = null;
window.debouncedCatalogSearch = function () {
  clearTimeout(catalogSearchTimer);
  catalogSearchTimer = setTimeout(() => {
    renderFilteredCatalogTable();
  }, 140);
};

function getTodayAndTomorrowDayKeys() {
  const dayMap = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const now = new Date();
  const todayKey = dayMap[now.getDay()];
  const tomKey = dayMap[(now.getDay() + 1) % 7];
  return { todayKey, tomKey };
}

function isProductPaused(p) {
  return (
    p.isPaused === true ||
    p.paused === true ||
    p.isDisabled === true ||
    p.disabled === true ||
    String(p.status || "").toLowerCase() === "paused"
  );
}

function isProductShownOnStorefront(p) {
  if (!p) return false;
  if (isProductPaused(p)) return false;
  if (p.activeToday === false && p.isDailyItem === false) return false;
  return true;
}

function isProductSoldOut(p) {
  return p.soldOut === true || p.isSoldOut === true || p.inStock === false;
}

window.tasteaSoldOutPresets = window.tasteaSoldOutPresets || [
  "Opens at 6:00 PM",
  "Available at 4:00 PM",
  "Next Batch Soon",
  "Coming Soon",
  "Opens at 9:00 AM",
];
window.tasteaSoldOutPresetsLoaded = window.tasteaSoldOutPresetsLoaded || false;

function getSavedSoldOutPresetsList() {
  try {
    const raw = localStorage.getItem("tastea_soldout_presets_v1");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        window.tasteaSoldOutPresets = parsed
          .map((s) => String(s || "").trim())
          .filter(Boolean)
          .slice(0, 6);
      }
    }
  } catch (e) {}

  if (!window.tasteaSoldOutPresetsLoaded && typeof db !== "undefined" && db) {
    window.tasteaSoldOutPresetsLoaded = true;
    db.collection("settings")
      .doc("soldout_presets")
      .get()
      .then((doc) => {
        if (doc.exists && Array.isArray(doc.data()?.labels)) {
          const cleanList = doc
            .data()
            .labels.map((s) => String(s || "").trim())
            .filter(Boolean)
            .slice(0, 6);
          if (cleanList.length > 0) {
            window.tasteaSoldOutPresets = cleanList;
            try {
              localStorage.setItem(
                "tastea_soldout_presets_v1",
                JSON.stringify(cleanList),
              );
            } catch (err) {}
            document
              .querySelectorAll("[data-soldout-preset-host]")
              .forEach((host) => {
                const pfx = host.getAttribute("data-prefix") || "new";
                const curInp = document.getElementById(
                  `${pfx}-prod-soldout-label`,
                );
                renderSoldOutPresetChips(pfx, curInp?.value || "");
              });
          }
        }
      })
      .catch(() => {});
  }

  return window.tasteaSoldOutPresets.slice(0, 6);
}

function persistSoldOutPresetsList(nextList) {
  const cleanList = (nextList || [])
    .map((s) => String(s || "").trim())
    .filter(Boolean)
    .slice(0, 6);
  window.tasteaSoldOutPresets = cleanList;
  try {
    localStorage.setItem(
      "tastea_soldout_presets_v1",
      JSON.stringify(cleanList),
    );
  } catch (e) {}
  if (typeof db !== "undefined" && db) {
    db.collection("settings")
      .doc("soldout_presets")
      .set(
        { labels: cleanList, updated_at: new Date().toISOString() },
        { merge: true },
      )
      .catch(() => {});
  }
}

function renderSoldOutPresetChips(prefix, currentValue = "") {
  const host = document.getElementById(`${prefix}-soldout-chips-box`);
  if (!host) return;
  const presets = getSavedSoldOutPresetsList();
  const activeVal = String(currentValue || "")
    .trim()
    .toLowerCase();

  host.innerHTML = presets
    .map((label, idx) => {
      const safeAttr = label.replace(/"/g, "&quot;").replace(/'/g, "\\'");
      const isSelected = activeVal && activeVal === label.toLowerCase();
      return `
        <span style="display:inline-flex; align-items:center; gap:6px; padding:5px 8px 5px 10px; border-radius:999px; font-size:11px; font-weight:800; background:${isSelected ? "rgba(236,72,153,0.22)" : "var(--surface)"}; color:${isSelected ? "#f9a8d4" : "var(--text-main)"}; border:1.5px solid ${isSelected ? "#ec4899" : "var(--border)"};">
          <button
            type="button"
            onclick="window.selectSoldOutPresetText('${prefix}', '${safeAttr}')"
            style="background:transparent; border:none; color:inherit; font-weight:800; font-size:11px; cursor:pointer; padding:0;"
          >
            ${label}
          </button>
          <button
            type="button"
            title="Delete word"
            onclick="window.deleteSoldOutPresetText('${prefix}', ${idx})"
            style="width:18px; height:18px; border-radius:999px; border:none; background:rgba(239,68,68,0.2); color:#f87171; font-weight:900; font-size:10px; line-height:1; cursor:pointer; display:inline-flex; align-items:center; justify-content:center;"
          >
            ✕
          </button>
        </span>
      `;
    })
    .join("");
}

window.selectSoldOutPresetText = function (prefix, val) {
  const inp = document.getElementById(`${prefix}-prod-soldout-label`);
  if (inp) {
    inp.value = val;
    inp.dispatchEvent(new Event("input", { bubbles: true }));
  }
  renderSoldOutPresetChips(prefix, val);
};

window.deleteSoldOutPresetText = function (prefix, indexToRemove) {
  const list = [...getSavedSoldOutPresetsList()];
  list.splice(indexToRemove, 1);
  persistSoldOutPresetsList(list);
  const curVal =
    document.getElementById(`${prefix}-prod-soldout-label`)?.value || "";
  renderSoldOutPresetChips(prefix, curVal);
};

window.addNewSoldOutPresetText = function (prefix) {
  const addInp = document.getElementById(`${prefix}-soldout-add-input`);
  const mainInp = document.getElementById(`${prefix}-prod-soldout-label`);
  const newWord = String(addInp?.value || "").trim();
  if (!newWord) return;

  const list = [...getSavedSoldOutPresetsList()];
  const existsIdx = list.findIndex(
    (x) => x.toLowerCase() === newWord.toLowerCase(),
  );
  if (existsIdx === -1) {
    if (list.length >= 6) list.shift();
    list.push(newWord);
    persistSoldOutPresetsList(list);
  }

  if (mainInp) mainInp.value = newWord;
  if (addInp) addInp.value = "";
  renderSoldOutPresetChips(prefix, newWord);
};

window.buildMobileShowHideAndStockWidgetHtml = function (
  prefix,
  isShown = true,
  isSoldOut = false,
  soldOutLabel = "",
) {
  const safeLabel = String(soldOutLabel || "").replace(/"/g, "&quot;");
  setTimeout(() => renderSoldOutPresetChips(prefix, soldOutLabel), 20);

  return `
    <div style="margin:12px 0; padding:12px; border-radius:12px; background:var(--bg-main); border:1.5px solid var(--border); display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:12px;">
      <div>
        <label style="font-size:11px; color:var(--accent); font-weight:800; display:block; margin-bottom:5px;">
          👁️ 1. Storefront Visibility (Show / Hide):
        </label>
        <select id="${prefix}-prod-paused" style="width:100%; padding:10px 12px; border-radius:8px; font-weight:900; font-size:12.5px; background:var(--surface); color:var(--text-main); border:1.5px solid #10b981;">
          <option value="false" ${isShown ? "selected" : ""}>👁️ SHOW on User Page (Live)</option>
          <option value="true" ${!isShown ? "selected" : ""}>🙈 HIDE from User Page</option>
        </select>
      </div>
      <div>
        <label style="font-size:11px; color:#38bdf8; font-weight:800; display:block; margin-bottom:5px;">
          📦 2. Stock Availability (In Stock / Unavailable):
        </label>
        <select id="${prefix}-prod-soldout" style="width:100%; padding:10px 12px; border-radius:8px; font-weight:900; font-size:12.5px; background:var(--surface); color:var(--text-main); border:1.5px solid #38bdf8;">
          <option value="false" ${!isSoldOut ? "selected" : ""}>🟢 IN STOCK (Ready to Order)</option>
          <option value="true" ${isSoldOut ? "selected" : ""}>⏰ UNAVAILABLE (Show Status Text)</option>
        </select>
      </div>
      <div data-soldout-preset-host="true" data-prefix="${prefix}" style="grid-column: 1 / -1; background:var(--surface); border:1.5px solid rgba(236,72,153,0.45); border-radius:10px; padding:10px;">
        <label style="font-size:11px; color:#f472b6; font-weight:800; display:block; margin-bottom:6px;">
          🏷️ 3. Status Label (Tap word to select • ✕ to delete • Max 6 short words):
        </label>
        <input
          type="text"
          id="${prefix}-prod-soldout-label"
          value="${safeLabel}"
          oninput="renderSoldOutPresetChips('${prefix}', this.value)"
          placeholder="Selected status text (e.g. Opens at 6:00 PM)"
          style="width:100%; padding:8px 11px; border-radius:8px; font-weight:800; font-size:12px; background:var(--bg-main); color:var(--text-main); border:1px solid var(--border); margin-bottom:8px;"
        />
        <div id="${prefix}-soldout-chips-box" style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:8px;"></div>
        <div style="display:flex; gap:6px; align-items:center;">
          <input
            type="text"
            id="${prefix}-soldout-add-input"
            placeholder="Add short word (e.g. Opens at 5 PM)"
            onkeydown="if(event.key==='Enter'){ event.preventDefault(); window.addNewSoldOutPresetText('${prefix}'); }"
            style="flex:1; padding:7px 10px; border-radius:8px; font-size:11.5px; font-weight:700; background:var(--bg-main); color:var(--text-main); border:1px solid var(--border);"
          />
          <button
            type="button"
            onclick="window.addNewSoldOutPresetText('${prefix}')"
            style="padding:7px 12px; border-radius:8px; border:none; background:#ec4899; color:#ffffff; font-size:11.5px; font-weight:900; cursor:pointer; white-space:nowrap;"
          >
            + Add Text
          </button>
        </div>
      </div>
    </div>
  `;
};

function ensureAddCatalogDayAndPauseUI() {
  const catalogForm = document.getElementById("catalog-form");
  if (!catalogForm) return;

  if (!document.getElementById("catalog-form-top-close-bar")) {
    const topBar = document.createElement("div");
    topBar.id = "catalog-form-top-close-bar";
    topBar.style.cssText =
      "display:flex; justify-content:space-between; align-items:center; padding-bottom:10px; margin-bottom:12px; border-bottom:1px solid var(--border);";
    topBar.innerHTML = `
      <strong style="color:var(--accent); font-size:14px;">➕ Add New Catalog Product</strong>
      <button type="button" class="btn btn-danger" style="padding:5px 12px; font-size:11.5px; font-weight:900;" onclick="toggleCollapsibleForm('catalog-form')">
        ✕ Close Form
      </button>
    `;
    catalogForm.prepend(topBar);
  }

  const oldBatchSel = document.getElementById("new-prod-batch");
  if (oldBatchSel && oldBatchSel.parentElement) {
    oldBatchSel.parentElement.style.display = "none";
  }
  const oldDaySel =
    document.getElementById("new-prod-routine") ||
    document.getElementById("new-prod-day");
  if (oldDaySel && oldDaySel.parentElement) {
    oldDaySel.parentElement.style.display = "none";
  }

  if (!document.getElementById("new-prod-day-pause-container")) {
    const wrapper = document.createElement("div");
    wrapper.id = "new-prod-day-pause-container";
    wrapper.innerHTML = buildMobileShowHideAndStockWidgetHtml(
      "new",
      true,
      false,
    );

    const submitBtn = catalogForm.querySelector(
      'button[onclick*="addNewProduct"]',
    );
    if (submitBtn && submitBtn.parentElement) {
      submitBtn.parentElement.insertBefore(wrapper, submitBtn);

      const btnRow = document.createElement("div");
      btnRow.style.cssText =
        "display:flex; gap:10px; width:100%; margin-top:6px;";
      submitBtn.parentElement.insertBefore(btnRow, submitBtn);
      submitBtn.style.flex = "2";
      btnRow.appendChild(submitBtn);

      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "btn btn-danger";
      cancelBtn.style.cssText =
        "flex:1; padding:12px; font-size:13px; font-weight:900;";
      cancelBtn.innerHTML = "✕ Close / Cancel";
      cancelBtn.onclick = () => toggleCollapsibleForm("catalog-form");
      btnRow.appendChild(cancelBtn);
    } else {
      catalogForm.appendChild(wrapper);
    }
  }

  const oldBulkBar = document.getElementById("catalog-quick-bulk-bar");
  if (oldBulkBar) oldBulkBar.remove();

  const tbody = document.getElementById("catalog-table-body");
  const thead = tbody?.parentElement?.querySelector("thead");
  if (thead) {
    thead.innerHTML = `
      <tr>
        <th>ITEM & PRICE (BASE / OFFER)</th>
        <th>MIN ORDER QTY</th>
        <th>VISIBILITY & STOCK (1-TAP MOBILE)</th>
        <th>EDIT / DELETE</th>
      </tr>
    `;
  }
}

let isCatalogFetching = false;
async function loadCatalog(forceRefresh = false) {
  if (isCatalogFetching) return;
  try {
    ensureAddCatalogDayAndPauseUI();
    if (
      !forceRefresh &&
      Array.isArray(masterCatalog) &&
      masterCatalog.length > 0
    ) {
      renderFilteredCatalogTable();
      return;
    }
    isCatalogFetching = true;
    const snap = await db.collection("menu_items_rows").get();
    masterCatalog = [];
    snap.forEach((doc) => masterCatalog.push({ id: doc.id, ...doc.data() }));
    masterCatalog.reverse();
    renderFilteredCatalogTable();
  } catch (e) {
    console.error("Error loading catalog:", e);
  } finally {
    isCatalogFetching = false;
  }
}
window.loadCatalog = loadCatalog;

let selectedCatalogCategories = new Set();
let selectedCatalogDietaries = new Set();
let selectedCatalogStatuses = new Set();
let selectedCatalogBatches = new Set();
let lastFilteredCatalogItems = [];

window.toggleCatalogMultiFilter = function (group, val, btnEl) {
  let targetSet =
    group === "cat"
      ? selectedCatalogCategories
      : group === "diet"
        ? selectedCatalogDietaries
        : group === "batch"
          ? selectedCatalogBatches
          : selectedCatalogStatuses;

  if (targetSet.has(val)) {
    targetSet.delete(val);
    btnEl?.classList.remove("active");
  } else {
    targetSet.add(val);
    btnEl?.classList.add("active");
  }
  renderFilteredCatalogTable();
};

window.resetCatalogMultiFilters = function () {
  selectedCatalogCategories.clear();
  selectedCatalogDietaries.clear();
  selectedCatalogStatuses.clear();
  selectedCatalogBatches.clear();

  const searchInput = document.getElementById("catalog-search");
  if (searchInput) searchInput.value = "";

  document
    .querySelectorAll(
      ".cat-multi-pill, .diet-multi-pill, .status-multi-pill, .batch-multi-pill",
    )
    .forEach((btn) => btn.classList.remove("active"));

  renderFilteredCatalogTable();
};

function renderFilteredCatalogTable() {
  const tbody = document.getElementById("catalog-table-body");
  if (!tbody) return;

  const searchQuery =
    document.getElementById("catalog-search")?.value.toLowerCase().trim() || "";

  const filtered = masterCatalog.filter((p) => {
    const name = (p.name || "").toLowerCase();
    const subC = (p.subCategory || p.sub_category || "").toLowerCase();
    if (
      searchQuery &&
      !name.includes(searchQuery) &&
      !subC.includes(searchQuery)
    )
      return false;

    const pCat = (p.type || p.category || "snacks").toLowerCase();
    const isCombo = p.isCombo === true || pCat === "combos";
    if (selectedCatalogCategories.size > 0) {
      let catMatch = selectedCatalogCategories.has(pCat);
      if (selectedCatalogCategories.has("combos") && isCombo) catMatch = true;
      if (!catMatch) return false;
    }

    const pDietary = (p.dietary || "veg").toLowerCase();
    if (
      selectedCatalogDietaries.size > 0 &&
      !selectedCatalogDietaries.has(pDietary)
    ) {
      return false;
    }

    if (selectedCatalogStatuses.size > 0) {
      const isShown = isProductShownOnStorefront(p);
      const isSoldOut = isProductSoldOut(p);

      let matchStatus = false;
      if (
        (selectedCatalogStatuses.has("shown") ||
          selectedCatalogStatuses.has("today") ||
          selectedCatalogStatuses.has("daily")) &&
        isShown
      )
        matchStatus = true;
      if (selectedCatalogStatuses.has("hidden") && !isShown) matchStatus = true;
      if (selectedCatalogStatuses.has("instock") && !isSoldOut)
        matchStatus = true;
      if (selectedCatalogStatuses.has("soldout") && isSoldOut)
        matchStatus = true;
      if (!matchStatus) return false;
    }
    return true;
  });

  lastFilteredCatalogItems = filtered;

  filtered.sort((a, b) => {
    const aShown = isProductShownOnStorefront(a) ? 1 : 0;
    const bShown = isProductShownOnStorefront(b) ? 1 : 0;
    if (aShown !== bShown) return bShown - aShown;

    const aInStock = !isProductSoldOut(a) ? 1 : 0;
    const bInStock = !isProductSoldOut(b) ? 1 : 0;
    if (aInStock !== bInStock) return bInStock - aInStock;

    return 0;
  });

  const rowsHtml = new Array(filtered.length);
  for (let i = 0; i < filtered.length; i++) {
    const p = filtered[i];
    const pCat = (p.type || p.category || "snacks").toLowerCase();
    const subCatTxt = p.subCategory || p.sub_category || "";
    const pDietary = (p.dietary || "veg").toLowerCase();
    const isShown = isProductShownOnStorefront(p);
    const soldOut = isProductSoldOut(p);
    const img =
      p.image ||
      p.image_url ||
      "https://cdn-icons-png.flaticon.com/512/3076/3076137.png";
    const baseP = Number(p.price || 0);
    const offerP = Number(p.offerPrice || p.discount_price || baseP);
    const minQ = Number(p.minQty || p.min_qty || 1);

    const dietaryBadge =
      pDietary === "nonveg"
        ? '<span style="color:#f87171; font-weight:800; font-size:10.5px;">🍗 Non-Veg</span>'
        : '<span style="color:#34d399; font-weight:800; font-size:10.5px;">🌱 Veg</span>';

    const hiddenBadge = !isShown
      ? ' <span style="background:rgba(248,113,113,0.2); color:#f87171; font-size:9.5px; padding:2px 6px; border-radius:4px; font-weight:900;">🙈 HIDDEN</span>'
      : ' <span style="background:rgba(16,185,129,0.2); color:#34d399; font-size:9.5px; padding:2px 6px; border-radius:4px; font-weight:900;">👁️ LIVE</span>';

    const soldOutBadge = soldOut
      ? ' <span style="background:#ef4444; color:#fff; font-size:9.5px; padding:2px 6px; border-radius:4px; font-weight:900;">🚫 SOLD OUT</span>'
      : "";

    const comboBadge =
      p.isCombo === true || pCat === "combos"
        ? ' <span style="background:rgba(217,70,239,0.2); color:#f0abfc; font-size:9.5px; padding:2px 6px; border-radius:4px; font-weight:900;">🎁 COMBO</span>'
        : "";

    const priceCellHtml =
      baseP > offerP
        ? `<span style="color:var(--text-muted); text-decoration:line-through; font-size:12px; margin-right:6px;">₹${baseP}</span><strong style="color:var(--accent); font-size:14.5px;">₹${offerP}</strong>`
        : `<strong style="color:var(--accent); font-size:14.5px;">₹${offerP}</strong>`;

    rowsHtml[i] = `
      <tr style="${!isShown ? "opacity:0.68;" : ""}">
        <td style="padding:8px 10px;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:10px;">
            <div style="display:flex; align-items:center; gap:10px;">
              <img src="${img}" loading="lazy" style="width:46px; height:46px; object-fit:cover; border-radius:12px; border:1.5px solid var(--border); flex-shrink:0;" onerror="this.src='https://cdn-icons-png.flaticon.com/512/3076/3076137.png'">
              <div>
                <div style="font-weight:900; color:var(--text-main); font-size:13.5px; line-height:1.25;">${p.name}${comboBadge}${hiddenBadge}${soldOutBadge}</div>
                <div style="margin-top:3px; font-size:10.5px; color:var(--text-muted); font-weight:700;">
                  ${pCat.toUpperCase()}${subCatTxt ? ` • <span style="color:#38bdf8;">${subCatTxt}</span>` : ""} &bull; ${dietaryBadge}
                </div>
              </div>
            </div>
            <div>${priceCellHtml}</div>
          </div>
        </td>
        <td style="padding:6px 10px; font-size:11.5px;">
          <span style="background:rgba(56,189,248,0.12); color:#38bdf8; border:1px solid rgba(56,189,248,0.3); padding:3px 8px; border-radius:6px; font-weight:800; font-size:11px;">🛍️ Min Qty: ${minQ}</span>
        </td>
        <td style="padding:8px 10px;">
          <div style="display:grid; grid-template-columns: 1fr 1fr; gap:8px; width:100%;">
            <button
              type="button"
              class="btn"
              style="padding:10px 12px; font-size:12px; font-weight:900; border-radius:10px; background:${isShown ? "rgba(16,185,129,0.2)" : "rgba(248,113,113,0.18)"}; color:${isShown ? "#34d399" : "#f87171"}; border:1.5px solid ${isShown ? "#10b981" : "#ef4444"};"
              onclick="toggleCatalogShowHide('${p.id}', ${isShown})"
            >
              ${isShown ? "👁️ Shown (Tap to Hide)" : "🙈 Hidden (Tap to Show)"}
            </button>
            <button
              type="button"
              class="btn"
              style="padding:10px 12px; font-size:12px; font-weight:900; border-radius:10px; background:${soldOut ? "rgba(239,68,68,0.22)" : "rgba(56,189,248,0.18)"}; color:${soldOut ? "#f87171" : "#38bdf8"}; border:1.5px solid ${soldOut ? "#ef4444" : "#38bdf8"};"
              onclick="toggleCatalogSoldOut('${p.id}', ${soldOut})"
            >
              ${soldOut ? "🚫 Sold Out" : "🟢 In Stock"}
            </button>
          </div>
        </td>
        <td style="padding:8px 10px;">
          <div style="display:grid; grid-template-columns: 1fr 1fr auto; gap:6px; width:100%;">
            <button type="button" class="btn" style="padding:9px 10px; font-size:11.5px; background:#10b981; color:#060913; font-weight:900;" onclick="openCatalogProductWhatsAppShareModal('${p.id}')">
              💬 Share
            </button>
            <button type="button" class="btn" style="padding:9px 10px; font-size:11.5px; background:#f59e0b; color:#060913; font-weight:900;" onclick="openEditProductModal('${p.id}')">
              ⚙️ Edit
            </button>
            <button type="button" class="btn btn-danger" style="padding:9px 10px; font-size:11.5px;" onclick="deleteCatalogItem('${p.id}')" title="Delete Product">
              🗑️
            </button>
          </div>
        </td>
      </tr>`;
  }

  tbody.innerHTML = rowsHtml.join("");
}

window.toggleCatalogShowHide = async function (docId, currentlyShown) {
  const p = masterCatalog.find((item) => item.id === docId);
  if (!p) return;

  const nextShow = !currentlyShown;
  const payload = {
    isPaused: !nextShow,
    paused: !nextShow,
    isDisabled: !nextShow,
    disabled: !nextShow,
    status: nextShow ? "Active" : "Paused",
    activeToday: nextShow,
    isDailyItem: nextShow,
    activeDays: nextShow ? ALL_7_DAYS_KEYS : [],
    daySchedule: nextShow
      ? ALL_7_DAYS_SCHEDULE
      : {
          mon: false,
          tue: false,
          wed: false,
          thu: false,
          fri: false,
          sat: false,
          sun: false,
        },
    batch: "both",
    activeBatches: ["morning", "evening"],
    morningBatch: true,
    eveningBatch: true,
  };

  Object.assign(p, payload);
  renderFilteredCatalogTable();

  try {
    await db.collection("menu_items_rows").doc(docId).update(payload);
    showToast(
      `${p.name}: ${nextShow ? "👁️ SHOWN on Storefront!" : "🙈 HIDDEN from Storefront!"}`,
    );
  } catch (e) {
    showToast("Failed to update product visibility.", "danger");
    loadCatalog(true);
  }
};

window.toggleCatalogSoldOut = async function (docId, currentlySoldOut) {
  const p = masterCatalog.find((item) => item.id === docId);
  if (!p) return;

  const nextSoldOut = !currentlySoldOut;
  const payload = {
    soldOut: nextSoldOut,
    isSoldOut: nextSoldOut,
    inStock: !nextSoldOut,
  };

  Object.assign(p, payload);
  renderFilteredCatalogTable();

  try {
    await db.collection("menu_items_rows").doc(docId).update(payload);
    showToast(
      `${p.name}: ${nextSoldOut ? "🚫 Marked SOLD OUT" : "🟢 Back IN STOCK!"}`,
    );
  } catch (e) {
    showToast("Failed to update stock status.", "danger");
    loadCatalog(true);
  }
};

window.bulkSetFilteredCatalogToday = async function (showOnStorefront = true) {
  if (!lastFilteredCatalogItems || lastFilteredCatalogItems.length === 0)
    return;
  const batch = db.batch();
  let count = 0;

  lastFilteredCatalogItems.forEach((p) => {
    const payload = {
      isPaused: !showOnStorefront,
      paused: !showOnStorefront,
      isDisabled: !showOnStorefront,
      disabled: !showOnStorefront,
      status: showOnStorefront ? "Active" : "Paused",
      activeToday: showOnStorefront,
      isDailyItem: showOnStorefront,
      activeDays: showOnStorefront ? ALL_7_DAYS_KEYS : [],
      daySchedule: showOnStorefront
        ? ALL_7_DAYS_SCHEDULE
        : {
            mon: false,
            tue: false,
            wed: false,
            thu: false,
            fri: false,
            sat: false,
            sun: false,
          },
      batch: "both",
      activeBatches: ["morning", "evening"],
      morningBatch: true,
      eveningBatch: true,
    };
    Object.assign(p, payload);
    batch.update(db.collection("menu_items_rows").doc(p.id), payload);
    count++;
  });

  renderFilteredCatalogTable();
  try {
    await batch.commit();
    showToast(
      showOnStorefront
        ? `👁️ Shown ${count} item(s) on Storefront! ✅`
        : `🙈 Hidden ${count} item(s) from Storefront!`,
    );
  } catch (e) {
    showToast("Bulk update failed.", "danger");
  }
};

window.bulkResetAllSoldOutItems = async function () {
  const soldOutItems = masterCatalog.filter((p) => isProductSoldOut(p));
  if (soldOutItems.length === 0) {
    return showToast("All items are already In Stock! 🟢");
  }

  const batch = db.batch();
  soldOutItems.forEach((p) => {
    const payload = { soldOut: false, isSoldOut: false, inStock: true };
    Object.assign(p, payload);
    batch.update(db.collection("menu_items_rows").doc(p.id), payload);
  });

  renderFilteredCatalogTable();
  try {
    await batch.commit();
    showToast(`🟢 Reset ${soldOutItems.length} item(s) back to In-Stock!`);
  } catch (e) {
    showToast("Failed to reset stock.", "danger");
  }
};

window.addNewProduct = async function () {
  ensureAddCatalogDayAndPauseUI();
  const name = document.getElementById("new-prod-name")?.value.trim();
  const price = Number(document.getElementById("new-prod-price")?.value) || 0;
  const discountPrice =
    Number(document.getElementById("new-prod-discount")?.value) || 0;
  const minQty = Number(document.getElementById("new-prod-minqty")?.value) || 1;
  const type = document.getElementById("new-prod-category")?.value || "snacks";
  const subCategory =
    document.getElementById("new-prod-subcategory")?.value.trim() || "";
  const isCombo =
    document.getElementById("new-prod-iscombo")?.checked === true ||
    type === "combos";
  const dietary = document.getElementById("new-prod-dietary")?.value || "veg";
  const image = document.getElementById("new-prod-img")?.value.trim() || "";
  const isPaused = document.getElementById("new-prod-paused")?.value === "true";
  const isSoldOut =
    document.getElementById("new-prod-soldout")?.value === "true";
  const soldOutLabel =
    document.getElementById("new-prod-soldout-label")?.value.trim() || "";

  if (!name || !price) {
    showToast("Name and base price are mandatory!", "danger");
    return;
  }

  const newDocData = {
    name,
    price,
    offerPrice: discountPrice > 0 ? discountPrice : price,
    discount_price: discountPrice,
    minQty: minQty,
    min_qty: minQty,
    type,
    category: type,
    subCategory,
    sub_category: subCategory,
    isCombo,
    dietary,
    batch: "both",
    batches: ["morning", "evening"],
    activeBatches: ["morning", "evening"],
    morningBatch: true,
    eveningBatch: true,
    image,
    activeDays: !isPaused ? ALL_7_DAYS_KEYS : [],
    daySchedule: !isPaused ? ALL_7_DAYS_SCHEDULE : {},
    isDailyItem: !isPaused,
    isPaused,
    paused: isPaused,
    soldOut: isSoldOut,
    isSoldOut: isSoldOut,
    inStock: !isSoldOut,
    soldOutLabel,
    status: isPaused ? "Paused" : "Active",
    activeToday: !isPaused,
    activeTomorrow: !isPaused,
    created_at: new Date().toISOString(),
  };

  try {
    const docRef = await db.collection("menu_items_rows").add(newDocData);
    masterCatalog.unshift({ id: docRef.id, ...newDocData });
    renderFilteredCatalogTable();
    showToast("Product added to catalog! 🎉");
    toggleCollapsibleForm("catalog-form");
    document.getElementById("new-prod-name").value = "";
    document.getElementById("new-prod-price").value = "";
    if (document.getElementById("new-prod-discount"))
      document.getElementById("new-prod-discount").value = "";
    if (document.getElementById("new-prod-subcategory"))
      document.getElementById("new-prod-subcategory").value = "";
    if (document.getElementById("new-prod-iscombo"))
      document.getElementById("new-prod-iscombo").checked = false;
    if (document.getElementById("new-prod-minqty"))
      document.getElementById("new-prod-minqty").value = "1";
    if (document.getElementById("new-prod-img"))
      document.getElementById("new-prod-img").value = "";
    if (document.getElementById("new-prod-paused"))
      document.getElementById("new-prod-paused").value = "false";
    if (document.getElementById("new-prod-soldout"))
      document.getElementById("new-prod-soldout").value = "false";
    if (document.getElementById("new-prod-soldout-label"))
      document.getElementById("new-prod-soldout-label").value = "";
  } catch (e) {
    showToast("Failed to add product.", "danger");
  }
};

// ============================================================================
// STEP 4A: INLINE "+ ADD NEW CATEGORY" IN CATALOG DROPDOWNS (FIRESTORE SYNC)
// ============================================================================
window.tasteaCustomCategories = window.tasteaCustomCategories || [];

function appendAddNewCategoryOptionToSelect(selectEl, selectedVal = "") {
  if (!selectEl) return;

  const baseOptions = [
    { value: "snacks", label: "🍿 Snacks" },
    { value: "beverages", label: "☕ Beverages" },
    { value: "food", label: "🍲 Food" },
    { value: "combos", label: "🎁 Combos" },
  ];

  const seen = new Set(baseOptions.map((o) => o.value.toLowerCase()));
  const extraOptions = [];

  (window.tasteaCustomCategories || []).forEach((c) => {
    const cleanVal = String(c || "").trim();
    const lowVal = cleanVal.toLowerCase();
    if (cleanVal && !seen.has(lowVal)) {
      seen.add(lowVal);
      extraOptions.push({ value: cleanVal, label: `🏷️ ${cleanVal}` });
    }
  });

  (masterCatalog || []).forEach((p) => {
    const rawCat = String(p.category || p.type || "").trim();
    const lowCat = rawCat.toLowerCase();
    if (rawCat && !seen.has(lowCat)) {
      seen.add(lowCat);
      extraOptions.push({ value: rawCat, label: `🏷️ ${rawCat}` });
    }
  });

  const allOpts = [...baseOptions, ...extraOptions];
  selectEl.innerHTML =
    allOpts
      .map(
        (o) =>
          `<option value="${o.value}" ${String(selectedVal).toLowerCase() === o.value.toLowerCase() ? "selected" : ""}>${o.label}</option>`,
      )
      .join("") +
    `<option value="__ADD_NEW_CAT__" style="font-weight:900; color:#34d399;">➕ Add New Category...</option>`;
}

async function handleInlineAddNewCategory(selectEl, previousValue = "snacks") {
  const inputName = prompt(
    "Enter New Category Name (e.g. Sweets, Juice, Tea):",
  );
  if (!inputName) {
    selectEl.value = previousValue || "snacks";
    return;
  }

  const cleanCat = inputName.trim();
  if (!cleanCat) {
    selectEl.value = previousValue || "snacks";
    return;
  }

  const existing = (window.tasteaCustomCategories || []).find(
    (c) => String(c).toLowerCase() === cleanCat.toLowerCase(),
  );
  const finalValue = existing || cleanCat;

  if (!existing) {
    window.tasteaCustomCategories.push(cleanCat);
    try {
      if (typeof db !== "undefined" && db) {
        await db.collection("settings").doc("menu_categories").set(
          {
            categories: window.tasteaCustomCategories,
            updated_at: new Date().toISOString(),
          },
          { merge: true },
        );
      }
    } catch (e) {
      console.warn("Could not persist new category to Firestore:", e);
    }
  }

  refreshAllCatalogCategoryDropdowns(finalValue);
  selectEl.value = finalValue;
  if (typeof showToast === "function") {
    showToast(`✅ Category "${finalValue}" added & selected!`);
  }
}

function refreshAllCatalogCategoryDropdowns(preferredVal = "") {
  const newCatSel = document.getElementById("new-prod-category");
  if (newCatSel) {
    const cur = preferredVal || newCatSel.value || "snacks";
    appendAddNewCategoryOptionToSelect(newCatSel, cur);
    newCatSel.dataset.prevVal = newCatSel.value;
    if (!newCatSel.dataset.addNewBound) {
      newCatSel.dataset.addNewBound = "true";
      newCatSel.addEventListener("change", async function () {
        if (this.value === "__ADD_NEW_CAT__") {
          await handleInlineAddNewCategory(
            this,
            this.dataset.prevVal || "snacks",
          );
        } else {
          this.dataset.prevVal = this.value;
        }
      });
    }
  }

  const editCatSel = document.getElementById("edit-prod-category");
  if (editCatSel) {
    const curEdit = preferredVal || editCatSel.value || "snacks";
    appendAddNewCategoryOptionToSelect(editCatSel, curEdit);
    editCatSel.dataset.prevVal = editCatSel.value;
    if (!editCatSel.dataset.addNewBound) {
      editCatSel.dataset.addNewBound = "true";
      editCatSel.addEventListener("change", async function () {
        if (this.value === "__ADD_NEW_CAT__") {
          await handleInlineAddNewCategory(
            this,
            this.dataset.prevVal || "snacks",
          );
        } else {
          this.dataset.prevVal = this.value;
        }
      });
    }
  }
}

async function loadSavedMenuCategoriesFromFirestore() {
  try {
    if (typeof db !== "undefined" && db) {
      const doc = await db.collection("settings").doc("menu_categories").get();
      if (doc.exists && Array.isArray(doc.data().categories)) {
        window.tasteaCustomCategories = doc.data().categories.filter(Boolean);
      }
    }
  } catch (e) {
    console.warn("Category list load fallback:", e);
  }
  refreshAllCatalogCategoryDropdowns();
}

// ============================================================================
// STEP 4B: LIVE KITCHEN ITEM TOKENS BAR ON ADMIN FIRST VIEW (#panel-live)
// ============================================================================
function formatClassicKitchenTokenLabel(rawName) {
  let label = String(rawName || "").trim();
  if (!label) return "";

  const low = label.toLowerCase();

  const parenMatch = label.match(/\(([^)]+)\)\s*$/);
  if (parenMatch && parenMatch[1]) {
    const inner = parenMatch[1].trim().toLowerCase();
    if (inner.includes("morning") && inner.includes("tea")) return "AM Tea";
    if (inner.includes("evening") && inner.includes("tea")) return "PM Tea";
    if (inner.includes("morning")) return `AM ${parenMatch[1].trim()}`;
    if (inner.includes("evening")) return `PM ${parenMatch[1].trim()}`;
    return parenMatch[1].trim();
  }

  label = label
    .replace(/morning\s*&\s*evening\s*tea\s*\+\s*free\s*boiled\s*snacks/gi, "")
    .replace(/complimentary\s*boiled\s*pulses\s*\(free\)/gi, "Free Pulses")
    .replace(/complimentary\s*boiled\s*pulses/gi, "Free Pulses")
    .replace(/boiled\s*pulses/gi, "Pulses")
    .replace(/^[\s\-–—:+]+|[\s\-–—:+]+$/g, "")
    .trim();

  if (!label) {
    if (low.includes("evening")) return "PM Tea";
    if (low.includes("morning")) return "AM Tea";
    return "Tea";
  }

  if (label.length > 22) {
    label = label.slice(0, 20).trim() + "…";
  }

  return label;
}

function computeTodayKitchenItemTokens() {
  const tokenMap = new Map();
  const now = new Date();

  const orders = Array.isArray(window.firebaseOrdersCache)
    ? window.firebaseOrdersCache
    : [];

  orders.forEach((ord) => {
    const kStage = String(ord.kitchen_status || ord.status || "").toUpperCase();
    if (kStage.includes("CANCEL") || kStage === "DELIVERED") return;

    const isToday =
      typeof window.isOrderToday === "function"
        ? window.isOrderToday(ord)
        : false;
    if (!isToday) return;

    const isSubOrd =
      String(ord.id || "").startsWith("SUB_") ||
      String(ord.order_source || "").toUpperCase() === "SUBSCRIPTION";
    if (isSubOrd && now.getDay() === 0) return;

    const itemsArr = Array.isArray(ord.items_json)
      ? ord.items_json
      : Array.isArray(ord.items)
        ? ord.items
        : [];

    itemsArr.forEach((it) => {
      const rawItemName = String(it.name || it.item_name || "").trim();
      const qty = Number(it.qty || it.quantity || 1) || 1;
      if (!rawItemName) return;

      const cleanName = formatClassicKitchenTokenLabel(rawItemName);
      if (!cleanName) return;

      const key = cleanName.toLowerCase();
      const prev = tokenMap.get(key) || { name: cleanName, qty: 0 };
      prev.qty += qty;
      tokenMap.set(key, prev);
    });
  });

  return Array.from(tokenMap.values()).sort((a, b) => b.qty - a.qty);
}

function r3nP5oFahNL86vESFrkKjmuupsQa1mPzN7() {
  const oldBar = document.getElementById("admin-first-kitchen-tokens-bar");
  if (oldBar) oldBar.remove();
}

window.addEventListener("DOMContentLoaded", () => {
  setTimeout(() => {
    loadSavedMenuCategoriesFromFirestore();
    r3nP5oFahNL86vESFrkKjmuupsQa1mPzN7();
  }, 500);
});
setTimeout(() => {
  loadSavedMenuCategoriesFromFirestore();
  r3nP5oFahNL86vESFrkKjmuupsQa1mPzN7();
}, 1200);
function buildProductAddonsConfigWidgetHtml(
  currentDocId,
  selectedAddonIds = [],
  isRequired = false,
) {
  const selSet = new Set((selectedAddonIds || []).map((id) => String(id)));
  const candidates = (masterCatalog || []).filter(
    (item) => String(item.id) !== String(currentDocId),
  );

  const rowsHtml = candidates.length
    ? candidates
        .map((item) => {
          const isChecked = selSet.has(String(item.id));
          const price = Number(
            item.offerPrice || item.discount_price || item.price || 0,
          );
          return `
            <label
              class="edit-addon-pick-row"
              data-name="${String(item.name || "").toLowerCase()}"
              style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:7px 9px; border-bottom:1px solid var(--border); cursor:pointer; font-size:12px;"
            >
              <span style="display:flex; align-items:center; gap:8px;">
                <input
                  type="checkbox"
                  class="edit-addon-item-cb"
                  value="${item.id}"
                  ${isChecked ? "checked" : ""}
                  style="width:auto; margin:0; accent-color:#f59e0b;"
                />
                <strong>${item.name || "Item"}</strong>
              </span>
              <span style="color:var(--accent); font-weight:800; font-size:11px;">₹${price}</span>
            </label>
          `;
        })
        .join("")
    : `<div style="padding:10px; font-size:11.5px; color:var(--text-muted);">No other catalog items available.</div>`;

  return `
    <div style="margin:12px 0; padding:12px; border-radius:12px; background:var(--bg-main); border:1.5px solid rgba(245,158,11,0.45);">
      <label style="font-size:11.5px; color:var(--accent); font-weight:900; display:block; margin-bottom:6px;">
        ➕ 3. Assign Add-on Items (Optional / Mandatory):
      </label>
      <input
        type="text"
        placeholder="Search add-on item (e.g. Gravy, Kurma)..."
        oninput="filterEditAddonPickerItems(this.value)"
        style="margin-bottom:8px; padding:8px 10px; font-size:12px;"
      />
      <div style="max-height:150px; overflow-y:auto; background:var(--surface); border:1px solid var(--border); border-radius:8px; margin-bottom:10px;">
        ${rowsHtml}
      </div>
      <label style="display:flex; align-items:center; gap:8px; font-size:12px; font-weight:800; color:#f87171; background:rgba(248,113,113,0.1); border:1px solid rgba(248,113,113,0.35); padding:9px 10px; border-radius:8px; cursor:pointer;">
        <input
          type="checkbox"
          id="edit-prod-addon-required"
          ${isRequired ? "checked" : ""}
          style="width:auto; margin:0; accent-color:#ef4444;"
        />
        🔒 Mandatory Add-on (Block checkout unless at least 1 selected add-on is in cart)
      </label>
    </div>
  `;
}

window.filterEditAddonPickerItems = function (query) {
  const q = String(query || "")
    .toLowerCase()
    .trim();
  document.querySelectorAll(".edit-addon-pick-row").forEach((row) => {
    const nm = row.getAttribute("data-name") || "";
    row.style.display = !q || nm.includes(q) ? "flex" : "none";
  });
};

window.openEditProductModal = function (docId) {
  const p = masterCatalog.find((item) => item.id === docId);
  if (!p) return;

  const isShown = isProductShownOnStorefront(p);
  const soldOut = isProductSoldOut(p);
  const curType = (p.type || p.category || "snacks").toLowerCase();
  const curSubCat = p.subCategory || p.sub_category || "";

  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText =
      `⚙️ Edit Product: ${p.name}`;
  }
  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="margin-bottom:10px;"><label style="font-size:11px; color:var(--text-muted);">Product Name *:</label><input type="text" id="edit-prod-name" value="${p.name || ""}" required /></div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:10px;">
        <div><label style="font-size:11px; color:var(--text-muted);">Base Price (₹) *:</label><input type="number" id="edit-prod-price" value="${p.price || 0}" required /></div>
        <div><label style="font-size:11px; color:var(--text-muted);">Offer / Discount Price (₹):</label><input type="number" id="edit-prod-discount" value="${p.offerPrice || p.discount_price || p.price || 0}" /></div>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:10px;">
        <div><label style="font-size:11px; color:var(--text-muted);">Min Qty (default 1):</label><input type="number" id="edit-prod-minqty" value="${p.minQty || p.min_qty || 1}" min="1" /></div>
        <div>
          <label style="font-size:11px; color:var(--text-muted);">Dietary Type:</label>
          <select id="edit-prod-dietary">
            <option value="veg" ${(p.dietary || "veg") === "veg" ? "selected" : ""}>🌱 Veg</option>
            <option value="nonveg" ${p.dietary === "nonveg" ? "selected" : ""}>🍗 Non-Veg</option>
          </select>
        </div>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:10px;">
        <div>
          <label style="font-size:11px; color:var(--text-muted);">Category:</label>
          <select id="edit-prod-category">
            <option value="snacks" ${curType === "snacks" ? "selected" : ""}>🍿 Snacks</option>
            <option value="beverages" ${curType === "beverages" ? "selected" : ""}>☕ Beverages</option>
            <option value="food" ${curType === "food" ? "selected" : ""}>🍲 Food</option>
            <option value="combos" ${curType === "combos" ? "selected" : ""}>🎁 Combos</option>
          </select>
        </div>
        <div>
          <label style="font-size:11px; color:var(--text-muted);">Sub-Category:</label>
          <input type="text" id="edit-prod-subcategory" value="${curSubCat}" placeholder="e.g. Samosa, Puffs, Hot Tea" />
        </div>
      </div>
      <div style="margin-bottom:10px;"><label style="font-size:11px; color:var(--text-muted);">Image URL:</label><input type="text" id="edit-prod-img" value="${p.image || ""}" /></div>
      ${buildProductAddonsConfigWidgetHtml(p.id, p.addonItemIds || [], p.addonRequired === true)}
      ${buildMobileShowHideAndStockWidgetHtml("edit", isShown, soldOut, p.soldOutLabel || "")}

      <button type="button" class="btn" style="width:100%; padding:12px; background:#34d399; color:#060913; font-weight:900;" onclick="saveEditedProduct('${p.id}')">✅ Save Changes 🚀</button>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";
  setTimeout(() => {
    refreshAllCatalogCategoryDropdowns(curType);
    initCatalogImageUrlButtons();
  }, 35);
};

window.saveEditedProduct = async function (docId) {
  const name = document.getElementById("edit-prod-name")?.value.trim();
  const price = Number(document.getElementById("edit-prod-price")?.value) || 0;
  const discountPrice =
    Number(document.getElementById("edit-prod-discount")?.value) || 0;
  const minQty =
    Number(document.getElementById("edit-prod-minqty")?.value) || 1;
  const type = document.getElementById("edit-prod-category")?.value || "snacks";
  const subCategory =
    document.getElementById("edit-prod-subcategory")?.value.trim() || "";
  const existingProd = masterCatalog.find((item) => item.id === docId);
  const lowType = String(type || "")
    .toLowerCase()
    .trim();
  const lowSub = String(subCategory || "")
    .toLowerCase()
    .trim();
  const isCombo =
    lowType === "combos" ||
    lowType === "combo" ||
    lowSub.includes("combo") ||
    existingProd?.isCombo === true;
  const dietary = document.getElementById("edit-prod-dietary")?.value || "veg";
  const image = document.getElementById("edit-prod-img")?.value.trim() || "";
  const isPaused =
    document.getElementById("edit-prod-paused")?.value === "true";
  const isSoldOut =
    document.getElementById("edit-prod-soldout")?.value === "true";
  const soldOutLabel =
    document.getElementById("edit-prod-soldout-label")?.value.trim() || "";

  if (!name || !price) {
    showToast("Name and base price are mandatory!", "danger");
    return;
  }
  const addonItemIds = Array.from(
    document.querySelectorAll(".edit-addon-item-cb:checked"),
  ).map((cb) => String(cb.value));
  const addonRequired =
    document.getElementById("edit-prod-addon-required")?.checked === true &&
    addonItemIds.length > 0;
  const updatedFields = {
    name,
    price,
    offerPrice: discountPrice > 0 ? discountPrice : price,
    discount_price: discountPrice,
    minQty: minQty,
    min_qty: minQty,
    type,
    category: type,
    subCategory,
    sub_category: subCategory,
    isCombo,
    dietary,
    batch: "both",
    batches: ["morning", "evening"],
    activeBatches: ["morning", "evening"],
    morningBatch: true,
    eveningBatch: true,
    image,
    activeDays: !isPaused ? ALL_7_DAYS_KEYS : [],
    daySchedule: !isPaused ? ALL_7_DAYS_SCHEDULE : {},
    isDailyItem: !isPaused,
    isPaused,
    paused: isPaused,
    isDisabled: isPaused,
    disabled: isPaused,
    soldOut: isSoldOut,
    isSoldOut: isSoldOut,
    inStock: !isSoldOut,
    soldOutLabel,
    status: isPaused ? "Paused" : "Active",
    activeToday: !isPaused,
    activeTomorrow: !isPaused,
    addonItemIds,
    addonRequired,
  };

  const p = masterCatalog.find((item) => item.id === docId);
  if (p) Object.assign(p, updatedFields);
  closeDetailModal();
  renderFilteredCatalogTable();

  try {
    await db.collection("menu_items_rows").doc(docId).update(updatedFields);
    showToast("Product updated successfully! ✅");
  } catch (e) {
    showToast("Failed to update product.", "danger");
    loadCatalog(true);
  }
};

window.deleteCatalogItem = async function (docId) {
  if (!confirm("Delete product permanently?")) return;
  masterCatalog = masterCatalog.filter((item) => item.id !== docId);
  renderFilteredCatalogTable();
  try {
    await db.collection("menu_items_rows").doc(docId).delete();
    showToast("Product deleted successfully!");
  } catch (e) {
    showToast("Failed to delete product.", "danger");
    loadCatalog(true);
  }
};

// ============================================================================
// 2. BUILDINGS & DELIVERY BATCHES + 1-STEP INSTANT QR STANDEE GENERATOR
// ============================================================================
const GLOBAL_BATCH_CONFIG = {
  morning: {
    label: "☀️ Morning Batch (9 AM – 12 PM)",
    slots: [
      { slot: "09:00 - 09:30 AM" },
      { slot: "09:30 - 10:00 AM" },
      { slot: "10:00 - 10:30 AM" },
      { slot: "10:30 - 11:00 AM" },
      { slot: "11:00 - 11:30 AM" },
      { slot: "11:30 - 12:00 PM" },
    ],
  },
  evening: {
    label: "🌇 Evening Batch (3 PM – 6 PM)",
    slots: [
      { slot: "03:00 - 03:30 PM" },
      { slot: "03:30 - 04:00 PM" },
      { slot: "04:00 - 04:30 PM" },
      { slot: "04:30 - 05:00 PM" },
      { slot: "05:00 - 05:30 PM" },
      { slot: "05:30 - 06:00 PM" },
    ],
  },
};

function normalizeSlotFormat(slotStr) {
  if (!slotStr) return "10:00 - 10:30 AM";
  const s = String(slotStr).trim().toUpperCase();
  const m = s.match(
    /(\d{1,2}:\d{2})\s*(?:AM|PM)?\s*-\s*(\d{1,2}:\d{2})\s*(AM|PM)/i,
  );
  if (m) return `${m[1]} - ${m[2]} ${m[3].toUpperCase()}`;
  return s;
}

function buildSlotOptionsHtml(batchType, selectedSlot) {
  const key = String(batchType || "morning")
    .toLowerCase()
    .includes("eve")
    ? "evening"
    : "morning";
  const cleanSelected = normalizeSlotFormat(selectedSlot);
  const slots = GLOBAL_BATCH_CONFIG[key].slots;
  let found = false;
  let html = slots
    .map((s) => {
      const isSel = s.slot === cleanSelected;
      if (isSel) found = true;
      return `<option value="${s.slot}" ${isSel ? "selected" : ""}>⏰ ${s.slot}</option>`;
    })
    .join("");

  if (cleanSelected && !found) {
    html =
      `<option value="${cleanSelected}" selected>⏰ ${cleanSelected}</option>` +
      html;
  }
  return html;
}

window.onBuildingBatchTypeChange = function (selectEl) {
  const row = selectEl.closest(".bldg-batch-row");
  if (!row) return;
  const typeVal = selectEl.value;
  const slotSelect = row.querySelector(".batch-row-slot");
  if (slotSelect) {
    const defaultSlot =
      typeVal === "evening" ? "04:00 - 04:30 PM" : "10:00 - 10:30 AM";
    slotSelect.innerHTML = buildSlotOptionsHtml(typeVal, defaultSlot);
  }
};

window.toggleSubBatchHelpText = function () {
  const isSub = document.getElementById("bldg-sub-enabled")?.value === "true";
  const hintEl = document.getElementById("bldg-sub-rule-hint");
  const batchesList = document.getElementById("building-batches-list");
  const batchesWrapper = batchesList?.parentElement;

  if (hintEl) {
    if (isSub) {
      hintEl.innerHTML =
        "✅ <strong>Subscribed Building (Direct Staff Flask Route):</strong> Select the fixed 30-min slot(s) below where your staff delivers tea flasks (<strong>₹0 Free Delivery</strong>).";
      hintEl.style.color = "#34d399";
    } else {
      hintEl.innerHTML =
        "🛵 <strong>Non-Subscribed Building (Rapido / Porter Only):</strong> All Morning & Evening 30-min intervals are open and charge the building delivery fee.";
      hintEl.style.color = "#38bdf8";
    }
  }

  if (batchesWrapper) {
    batchesWrapper.style.display = isSub ? "block" : "none";
  }

  if (isSub && batchesList && batchesList.children.length === 0) {
    addBuildingBatchRow({
      batchType: "morning",
      slot: "10:00 - 10:30 AM",
      isFreeSubBatch: true,
    });
    addBuildingBatchRow({
      batchType: "evening",
      slot: "04:00 - 04:30 PM",
      isFreeSubBatch: true,
    });
  }
};

window.addBuildingBatchRow = function (batchData = null) {
  const list = document.getElementById("building-batches-list");
  if (!list) return;

  const rawType = String(
    batchData?.batchType || batchData?.key || batchData?.period || "morning",
  ).toLowerCase();
  const bType = rawType.includes("eve") ? "evening" : "morning";
  const defaultSlot =
    bType === "evening" ? "04:00 - 04:30 PM" : "10:00 - 10:30 AM";
  const bSlot = normalizeSlotFormat(
    batchData?.slot ||
      batchData?.deliveryInterval ||
      batchData?.deliveryTime ||
      batchData?.time ||
      defaultSlot,
  );
  const bIsFreeSub =
    batchData?.isFreeSubBatch !== false && batchData?.isSubBatch !== false;

  const row = document.createElement("div");
  row.className = "bldg-batch-row";
  row.style.cssText =
    "display:grid; grid-template-columns:1fr 1.2fr 1.2fr auto; gap:8px; align-items:center; background:var(--surface); padding:8px 10px; border-radius:8px; border:1px solid var(--border);";

  row.innerHTML = `
    <select class="batch-row-type" onchange="onBuildingBatchTypeChange(this)" style="padding:7px 8px; font-size:11.5px; font-weight:700;">
      <option value="morning" ${bType === "morning" ? "selected" : ""}>☀️ Morning</option>
      <option value="evening" ${bType === "evening" ? "selected" : ""}>🌇 Evening</option>
    </select>
    <select class="batch-row-slot" style="padding:7px 8px; font-size:11.5px; font-weight:700;">
      ${buildSlotOptionsHtml(bType, bSlot)}
    </select>
    <select class="batch-row-submode" style="padding:7px 8px; font-size:11px; font-weight:700;">
      <option value="true" ${bIsFreeSub ? "selected" : ""}>🎁 Free Staff Slot (₹0)</option>
      <option value="false" ${!bIsFreeSub ? "selected" : ""}>🛵 Paid Slot</option>
    </select>
    <button type="button" class="btn btn-danger" style="padding:6px 9px; font-size:11px;" onclick="this.parentElement.remove()">✕</button>
  `;
  list.appendChild(row);
};

function ensureSaveAndOpenQrButtonInForm() {
  const bldgForm = document.getElementById("building-form");
  if (!bldgForm || document.getElementById("save-and-open-qr-btn")) return;

  const saveBtn = bldgForm.querySelector(
    'button[onclick*="saveBuildingRecord"]',
  );
  if (saveBtn && saveBtn.parentElement) {
    const qrBtn = document.createElement("button");
    qrBtn.type = "button";
    qrBtn.id = "save-and-open-qr-btn";
    qrBtn.className = "btn";
    qrBtn.style.cssText =
      "background:#38bdf8; color:#060913; flex:1; padding:13px; font-size:13px; font-weight:900;";
    qrBtn.innerHTML = "📱 Save & Open QR Standee 🚀";
    qrBtn.onclick = () => saveBuildingRecord(true);
    saveBtn.parentElement.insertBefore(qrBtn, saveBtn.nextSibling);
  }
}

window.openNewBuildingForm = function () {
  clearBuildingForm();
  ensureSaveAndOpenQrButtonInForm();
  const form = document.getElementById("building-form");
  if (form) form.classList.add("open");
  toggleSubBatchHelpText();
};

window.clearBuildingForm = function () {
  [
    "edit-building-id",
    "edit-building-req-id",
    "bldg-name",
    "bldg-area",
    "bldg-contact",
    "bldg-pincode",
    "bldg-map-link",
    "bldg-delivery-charge",
    "bldg-referred-by",
    "bldg-referral-bonus",
    "bldg-referral-min-order",
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  if (document.getElementById("bldg-sub-enabled"))
    document.getElementById("bldg-sub-enabled").value = "false";
  if (document.getElementById("building-batches-list"))
    document.getElementById("building-batches-list").innerHTML = "";
  if (document.getElementById("bldg-form-title"))
    document.getElementById("bldg-form-title").innerText =
      "🏢 Building & Delivery Batches Configuration";

  const form = document.getElementById("building-form");
  if (form) form.classList.remove("open");
};
let masterBuildingsList = [];
window.masterBuildingsList = masterBuildingsList;

window.loadBuildings = async function () {
  const tbody = document.getElementById("buildings-table-body");
  if (!tbody) return;
  ensureSaveAndOpenQrButtonInForm();

  try {
    const snap = await db.collection("buildings_rows").get();
    masterBuildingsList = [];
    snap.forEach((doc) => {
      masterBuildingsList.push({ id: doc.id, ...doc.data() });
    });
    window.masterBuildingsList = masterBuildingsList;

    masterBuildingsList.sort((a, b) => {
      const timeA = new Date(a.created_at || a.updated_at || 0).getTime();
      const timeB = new Date(b.created_at || b.updated_at || 0).getTime();
      return timeB - timeA;
    });

    const searchQ =
      document.getElementById("building-search")?.value.toLowerCase().trim() ||
      "";
    const filtered = masterBuildingsList.filter((b) => {
      const bName = (
        b.name ||
        b.buildingName ||
        b.building_name ||
        ""
      ).toLowerCase();
      const bArea = (b.area || b.location || "").toLowerCase();
      if (searchQ && !bName.includes(searchQ) && !bArea.includes(searchQ)) {
        return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:var(--text-muted); padding:20px;">No registered buildings found. Click "+ Building" above.</td></tr>`;
      return;
    }

    let html = "";
    filtered.forEach((b) => {
      const bName =
        b.name || b.buildingName || b.building_name || "Unnamed Building";
      const safeBName = bName.replace(/'/g, "\\'");
      const bArea = b.area || b.location || "-";
      const bContact = b.contact || b.phone || "";
      const delCharge = Number(
        b.deliveryCharge ?? b.delivery_charge ?? b.deliveryCharges ?? 0,
      );

      const isSub =
        b.subscriptionEnabled === true ||
        b.isSubscribedBuilding === true ||
        b.isSubBuilding === true;
      const batches = Array.isArray(b.batches) ? b.batches : [];

      const batchesBadges = isSub
        ? batches.length > 0
          ? batches
              .map((bt) => {
                const isEve = String(bt.batchType || bt.key || bt.title || "")
                  .toLowerCase()
                  .includes("eve");
                const icon = isEve ? "🌇" : "☀️";
                const slotTxt = normalizeSlotFormat(
                  bt.slot || bt.deliveryInterval || bt.deliveryTime || bt.time,
                );
                const isFree =
                  bt.isFreeSubBatch === true || bt.isSubBatch === true;
                const freeTag = isFree
                  ? `<span style="color:#34d399; font-weight:800;">₹0 Flask</span>`
                  : `<span style="color:#f59e0b;">₹${delCharge}</span>`;
                return `<div style="font-size:11.5px; margin-bottom:2px;">${icon} <strong>${slotTxt}</strong> • ${freeTag}</div>`;
              })
              .join("")
          : '<span style="color:var(--text-muted); font-size:11px;">No sub slots set</span>'
        : `<div style="font-size:11.5px; color:#38bdf8; font-weight:700;">All Slots • Rapido</div>`;

      html += `
        <tr>
          <td style="vertical-align:middle;">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <strong style="font-size:13.5px; color:var(--text-main);">🏢 ${bName}</strong>
            </div>
            <div style="font-size:11px; color:var(--text-muted); margin-top:3px;">
              📍 ${bArea}${b.pincode ? " • " + b.pincode : ""}${bContact ? " • 📞 " + bContact : ""}
            </div>
          </td>
          <td style="vertical-align:middle;">
            <div style="font-weight:800; color:var(--accent); font-size:13px;">₹${delCharge}</div>
            <div style="font-size:10.5px; font-weight:700; color:${isSub ? "#34d399" : "#94a3b8"};">
              ${isSub ? "Subscribed" : "Non-Sub"}
            </div>
          </td>
          <td style="vertical-align:middle;">${batchesBadges}</td>
          <td style="vertical-align:middle;">
            <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
              <button type="button" class="btn" style="padding:7px 10px; font-size:11px; background:#10b981; color:#060913; font-weight:900;" onclick="printBuildingQrStandee('${b.id}')">
                📱 QR
              </button>
              <button type="button" class="btn" style="padding:7px 10px; font-size:11px; background:#38bdf8; color:#060913; font-weight:900;" onclick="shareBuildingQrOnWhatsApp('${b.id}', '${safeBName}', '${bContact}')">
                💬 Link
              </button>
              <button type="button" class="btn" style="padding:7px 10px; font-size:11px; background:#f59e0b; color:#060913; font-weight:900;" onclick="editBuildingRecord('${b.id}')">
                ⚙️ Edit
              </button>
            </div>
          </td>
        </tr>`;
    });

    tbody.innerHTML = html;
  } catch (e) {
    console.error("Error loading buildings:", e);
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#f87171; padding:20px;">Error loading buildings: ${e.message}</td></tr>`;
  }
};

window.recordBuildingFloorIfNew = async function (bldgId, floorLabel) {
  const cleanF = String(floorLabel || "").trim();
  if (!bldgId || !cleanF) return;
  const bDoc = (window.masterBuildingsList || []).find(
    (x) => String(x.id) === String(bldgId),
  );
  const curFloors = Array.isArray(bDoc?.floors) ? [...bDoc.floors] : [];
  const exists = curFloors.some(
    (f) => String(f).toLowerCase() === cleanF.toLowerCase(),
  );
  if (!exists) {
    curFloors.push(cleanF);
    if (bDoc) bDoc.floors = curFloors;
    try {
      if (typeof db !== "undefined" && db) {
        await db
          .collection("buildings_rows")
          .doc(String(bldgId))
          .set({ floors: curFloors }, { merge: true });
      }
    } catch (e) {}
  }
};

window.shareBuildingQrOnWhatsApp = function (bldgId, bldgName, phone = "") {
  const bDoc =
    (window.masterBuildingsList || []).find(
      (x) => String(x.id) === String(bldgId),
    ) || {};
  const floorsArr = Array.isArray(bDoc.floors)
    ? bDoc.floors.filter(Boolean)
    : [];
  const floorsHint =
    floorsArr.length > 0 ? `\nSaved Floors: ${floorsArr.join(", ")}` : "";
  const defaultFloor = floorsArr.length > 0 ? floorsArr[0] : "";

  const floorVal = prompt(
    `Select or enter Floor / Block / Desk for ${bldgName} (leave blank for main building):${floorsHint}`,
    defaultFloor,
  );
  if (floorVal === null) return;
  const cleanFloor = floorVal.trim();
  if (cleanFloor) {
    window.recordBuildingFloorIfNew(bldgId, cleanFloor);
  }

  const orderUrl =
    `${window.location.origin}/?building=${encodeURIComponent(bldgName)}&bldgId=${encodeURIComponent(bldgId)}` +
    (cleanFloor ? `&floor=${encodeURIComponent(cleanFloor)}` : "");

  const msg =
    `*☕ TASTEA OFFICE DESK DELIVERY PASS*\n` +
    `--------------------------------\n` +
    `🏢 *Building:* ${bldgName}${cleanFloor ? " (" + cleanFloor + ")" : ""}\n\n` +
    `Tap the link below to lock your office building automatically and order hot Dum Tea & fresh snacks directly to your desk:\n` +
    `👉 ${orderUrl}`;

  const cleanPh = String(phone || "")
    .replace(/\D/g, "")
    .slice(-10);
  const waTarget =
    cleanPh.length === 10
      ? `https://wa.me/91${cleanPh}?text=${encodeURIComponent(msg)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;

  window.open(waTarget, "_blank");
};

window.editBuildingRecord = function (docId) {
  const b = masterBuildingsList.find((item) => item.id === docId);
  if (!b) return;

  clearBuildingForm();
  ensureSaveAndOpenQrButtonInForm();
  document.getElementById("edit-building-id").value = b.id;
  document.getElementById("bldg-name").value =
    b.name || b.buildingName || b.building_name || "";
  document.getElementById("bldg-area").value = b.area || b.location || "";
  document.getElementById("bldg-contact").value = b.contact || b.phone || "";
  document.getElementById("bldg-pincode").value = b.pincode || "";
  if (document.getElementById("bldg-map-link"))
    document.getElementById("bldg-map-link").value =
      b.mapLink || b.map_link || "";
  document.getElementById("bldg-delivery-charge").value =
    b.deliveryCharge ?? b.delivery_charge ?? b.deliveryCharges ?? 30;

  const isSub =
    b.subscriptionEnabled === true ||
    b.isSubscribedBuilding === true ||
    b.isSubBuilding === true;
  document.getElementById("bldg-sub-enabled").value = isSub ? "true" : "false";

  const batches = Array.isArray(b.batches) ? b.batches : [];
  if (batches.length > 0) {
    batches.forEach((bt) => addBuildingBatchRow(bt));
  } else if (isSub) {
    addBuildingBatchRow({
      batchType: "morning",
      slot: "10:00 - 10:30 AM",
      isFreeSubBatch: true,
    });
    addBuildingBatchRow({
      batchType: "evening",
      slot: "04:00 - 04:30 PM",
      isFreeSubBatch: true,
    });
  }

  if (document.getElementById("bldg-form-title")) {
    document.getElementById("bldg-form-title").innerText =
      `⚙️ Edit Building: ${b.name || b.buildingName || b.building_name}`;
  }
  const form = document.getElementById("building-form");
  if (form) form.classList.add("open");
  toggleSubBatchHelpText();
  form?.scrollIntoView({ behavior: "smooth", block: "start" });
};

window.saveBuildingRecord = async function (openQrImmediately = false) {
  const editId = document.getElementById("edit-building-id")?.value.trim();
  const name = document.getElementById("bldg-name")?.value.trim().toUpperCase();
  const area = document.getElementById("bldg-area")?.value.trim();
  const contact = document.getElementById("bldg-contact")?.value.trim();
  const pincode = document.getElementById("bldg-pincode")?.value.trim();
  const mapLink = document.getElementById("bldg-map-link")?.value.trim() || "";
  const deliveryCharge = Number(
    document.getElementById("bldg-delivery-charge")?.value,
  );
  const subEnabled =
    document.getElementById("bldg-sub-enabled")?.value === "true";

  if (!name || !area) {
    showToast("Building Name and Area are mandatory!", "danger");
    return;
  }
  if (!deliveryCharge || deliveryCharge <= 0) {
    showToast("Please enter a valid Building Delivery Charge (₹)!", "danger");
    return;
  }

  const batches = [];
  if (subEnabled) {
    const batchRows = document.querySelectorAll(
      "#building-batches-list .bldg-batch-row",
    );
    batchRows.forEach((row) => {
      const batchType =
        row.querySelector(".batch-row-type")?.value || "morning";
      const rawSlot = row.querySelector(".batch-row-slot")?.value.trim() || "";
      const slot = normalizeSlotFormat(rawSlot);
      const isFreeSubBatch =
        row.querySelector(".batch-row-submode")?.value === "true";
      const isEve = batchType.toLowerCase().includes("eve");

      if (slot) {
        batches.push({
          key: isEve ? "evening" : "morning",
          batchType: isEve ? "evening" : "morning",
          batchName: isEve ? "Evening Batch" : "Morning Batch",
          title: isEve ? "Evening Batch" : "Morning Batch",
          slot,
          time: slot,
          deliveryInterval: slot,
          deliveryTime: slot,
          closedTime: isEve ? "16:30" : "10:30",
          cutoff: isEve ? "16:30" : "10:30",
          prepLeadMinutes: 90,
          isFreeSubBatch: isFreeSubBatch,
          isSubBatch: isFreeSubBatch,
          active: true,
        });
      }
    });

    if (batches.length === 0) {
      showToast(
        "Please configure at least 1 Staff Flask Slot for this Subscribed Building!",
        "danger",
      );
      return;
    }
  } else {
    batches.push(
      {
        key: "morning",
        batchType: "morning",
        batchName: "Morning Batch",
        title: "Morning Batch",
        slot: "09:00 AM - 12:00 PM",
        deliveryTime: "09:00 AM - 12:00 PM",
        closedTime: "10:30",
        cutoff: "10:30",
        prepLeadMinutes: 90,
        isFreeSubBatch: false,
        isSubBatch: false,
        active: true,
      },
      {
        key: "evening",
        batchType: "evening",
        batchName: "Evening Batch",
        title: "Evening Batch",
        slot: "03:00 PM - 06:00 PM",
        deliveryTime: "03:00 PM - 06:00 PM",
        closedTime: "16:30",
        cutoff: "16:30",
        prepLeadMinutes: 90,
        isFreeSubBatch: false,
        isSubBatch: false,
        active: true,
      },
    );
  }

  const payload = {
    name,
    buildingName: name,
    building_name: name,
    area,
    location: area,
    contact,
    phone: contact,
    pincode,
    mapLink,
    map_link: mapLink,
    deliveryCharge,
    delivery_charge: deliveryCharge,
    deliveryCharges: deliveryCharge,
    subscriptionEnabled: subEnabled,
    isSubscribedBuilding: subEnabled,
    isSubBuilding: subEnabled,
    batches,
    status: "Approved",
    updated_at: new Date().toISOString(),
  };

  try {
    let savedDocId = editId;
    if (editId) {
      await db.collection("buildings_rows").doc(editId).update(payload);
      showToast("Building updated! ✅");
    } else {
      payload.created_at = new Date().toISOString();
      const docRef = await db.collection("buildings_rows").add(payload);
      savedDocId = docRef.id;
      showToast("New building registered! 🎉");
    }
    clearBuildingForm();
    await loadBuildings();

    if (openQrImmediately && savedDocId) {
      window.printBuildingQrStandee(savedDocId);
    }
  } catch (e) {
    showToast("Failed to save building: " + e.message, "danger");
  }
};

window.deleteBuildingRecord = async function (docId) {
  if (!confirm("Delete this building permanently?")) return;
  try {
    await db.collection("buildings_rows").doc(docId).delete();
    showToast("Building removed!");
    loadBuildings();
  } catch (e) {
    showToast("Failed to delete building.", "danger");
  }
};

window.printBuildingQrStandee = function (docId) {
  if (typeof event !== "undefined" && event) event.stopPropagation();

  const b =
    (window.masterBuildingsList || []).find(
      (item) => String(item.id) === String(docId),
    ) || {};

  const bName = (
    b.name ||
    b.buildingName ||
    b.building_name ||
    "OFFICE"
  ).toUpperCase();
  const bId = String(b.id || docId || "");
  const originUrl = window.location.origin;
  const localStorageKey = `tastea_saved_qr_tags_${bId || bName}`;

  function loadSavedTags() {
    const merged = [];
    const seen = new Set();
    const addTag = (val) => {
      const clean = String(val || "").trim();
      if (!clean) return;
      const low = clean.toLowerCase();
      if (!seen.has(low)) {
        seen.add(low);
        merged.push(clean);
      }
    };

    if (Array.isArray(b.floors)) {
      b.floors.forEach(addTag);
    }

    try {
      const raw = localStorage.getItem(localStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) parsed.forEach(addTag);
      }
    } catch (e) {}

    return merged;
  }

  function persistTagLocally(val) {
    const clean = String(val || "").trim();
    if (!clean) return;
    const list = loadSavedTags();
    if (!list.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      list.push(clean);
    }
    try {
      localStorage.setItem(localStorageKey, JSON.stringify(list));
    } catch (e) {}
    if (bId) {
      window.recordBuildingFloorIfNew(bId, clean);
    }
  }

  const oldModal = document.getElementById("qr-standee-modal-overlay");
  if (oldModal) oldModal.remove();

  const overlay = document.createElement("div");
  overlay.id = "qr-standee-modal-overlay";
  overlay.style.cssText =
    "position:fixed; inset:0; background:rgba(6, 9, 19, 0.88); z-index:99999; display:flex; flex-direction:column; align-items:center; justify-content:flex-start; padding:18px 12px; overflow-y:auto;";

  overlay.innerHTML = `
    <div style="width:100%; max-width:340px; background:#1e293b; border:1.5px solid #f59e0b; border-radius:14px; padding:12px; margin-bottom:14px; box-shadow:0 12px 30px rgba(0,0,0,0.6);">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
        <span style="font-size:12.5px; font-weight:900; color:#f59e0b;">📱 QR &amp; Link Standee</span>
        <button type="button" onclick="document.getElementById('qr-standee-modal-overlay').remove()" style="background:#ef4444; color:#fff; border:none; border-radius:6px; padding:5px 10px; font-size:11.5px; font-weight:900; cursor:pointer;">✕ Close</button>
      </div>
      <div style="display:flex; gap:6px; margin-bottom:8px;">
        <input
          type="text"
          id="floor-input"
          autocomplete="off"
          placeholder="Room / Floor / Tag (e.g. Room 01)"
          style="flex:1; min-width:0; box-sizing:border-box; background:#0f172a; color:#ffffff; border:1.5px solid #475569; border-radius:8px; padding:9px 10px; font-size:12.5px; font-weight:700; outline:none;"
        />
        <button type="button" id="save-tag-btn" style="background:#f59e0b; color:#060913; border:none; border-radius:8px; padding:9px 12px; font-size:12px; font-weight:900; cursor:pointer; white-space:nowrap;">
          💾 Save
        </button>
      </div>
      <div id="saved-qr-tags-box" style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:10px;"></div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
        <button type="button" id="dl-btn" style="background:#10b981; color:#060913; border:none; border-radius:8px; padding:9px 10px; font-size:12px; font-weight:900; cursor:pointer;">
          📥 Download PNG
        </button>
        <button type="button" id="wa-btn" style="background:#38bdf8; color:#060913; border:none; border-radius:8px; padding:9px 10px; font-size:12px; font-weight:900; cursor:pointer;">
          💬 Share WA Link
        </button>
      </div>
    </div>

    <div style="position:relative; width:340px; height:481px; background:#ffffff url('${originUrl}/images/qr-template.jpg') no-repeat center center; background-size:100% 100%; border-radius:10px; box-shadow:0 15px 40px rgba(0,0,0,0.75); overflow:hidden; flex-shrink:0;">
      <img
        id="qr-code-img"
        alt="Scan QR to Order"
        crossorigin="anonymous"
        style="position:absolute !important; top:207px !important; left:109px !important; width:124px !important; height:124px !important; margin:0 !important; padding:0 !important; transform:none !important; background:transparent !important; border:none !important; border-radius:2px !important; display:block !important; object-fit:contain !important; z-index:10 !important;"
      />
      <div
        id="bldg-title-wrap"
        style="position:absolute; top:376px; left:0; width:100%; display:flex; justify-content:center; z-index:10; pointer-events:none;"
      >
        <div
          id="bldg-title-display"
          style="width:max-content; max-width:50%; text-align:center; color:#0f172a; text-transform:uppercase;"
        >
          <div id="bldg-line-1" style="font-size:10px; font-weight:900; line-height:1.15; color:#0f172a; padding:0 4px 3px 4px; border-bottom:1.8px solid #f59e0b; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${bName}</div>
          <div id="bldg-line-2" style="font-size:9px; font-weight:800; line-height:1.15; color:#334155; padding:3px 4px 0 4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; display:none;"></div>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const floorInput = document.getElementById("floor-input");
  const saveTagBtn = document.getElementById("save-tag-btn");
  const savedTagsBox = document.getElementById("saved-qr-tags-box");
  const line1El = document.getElementById("bldg-line-1");
  const line2El = document.getElementById("bldg-line-2");
  const qrImgEl = document.getElementById("qr-code-img");

  function getTargetOrderUrl() {
    const floorVal = floorInput.value.trim();
    let url =
      originUrl +
      "/?building=" +
      encodeURIComponent(bName) +
      "&bldgId=" +
      encodeURIComponent(bId);
    if (floorVal) {
      url +=
        "&floor=" +
        encodeURIComponent(floorVal) +
        "&tag=" +
        encodeURIComponent(floorVal);
    }
    return url;
  }

  function renderSavedTagChips() {
    if (!savedTagsBox) return;
    const tags = loadSavedTags();
    const activeLow = floorInput.value.trim().toLowerCase();
    if (!tags.length) {
      savedTagsBox.innerHTML = `<span style="font-size:10.5px; color:#94a3b8;">Type a room/floor &amp; tap Save to reuse anytime.</span>`;
      return;
    }
    savedTagsBox.innerHTML = tags
      .map((t) => {
        const isSel = activeLow && activeLow === t.toLowerCase();
        const safeVal = t.replace(/"/g, "&quot;").replace(/'/g, "\\'");
        return `<button type="button" onclick="document.getElementById('floor-input').value='${safeVal}'; document.getElementById('floor-input').dispatchEvent(new Event('input'));" style="padding:4px 8px; border-radius:999px; font-size:10.5px; font-weight:800; cursor:pointer; border:1px solid ${isSel ? "#f59e0b" : "#475569"}; background:${isSel ? "rgba(245,158,11,0.25)" : "#0f172a"}; color:${isSel ? "#fde68a" : "#e2e8f0"};">${t}</button>`;
      })
      .join("");
  }

  function updateStandeeQrAndText() {
    const floorVal = floorInput.value.trim().toUpperCase();
    line1El.textContent = bName;

    if (floorVal) {
      line2El.textContent = floorVal;
      line2El.style.display = "block";
    } else {
      line2El.textContent = "";
      line2El.style.display = "none";
    }

    const targetUrl = getTargetOrderUrl();
    qrImgEl.src =
      "https://api.qrserver.com/v1/create-qr-code/?size=400x400&margin=0&ecc=H&data=" +
      encodeURIComponent(targetUrl);
    renderSavedTagChips();
  }

  saveTagBtn.onclick = function () {
    const val = floorInput.value.trim();
    if (!val) {
      if (typeof showToast === "function") {
        showToast("Enter a Room / Floor name to save.", "danger");
      }
      return;
    }
    persistTagLocally(val);
    renderSavedTagChips();
    if (typeof showToast === "function") {
      showToast(`Saved "${val}" for ${bName}`);
    }
  };

  floorInput.addEventListener("input", updateStandeeQrAndText);

  async function buildStandeeCanvas() {
    const canvas = document.createElement("canvas");
    const W = 1020;
    const H = 1443;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    const bgImg = new Image();
    bgImg.crossOrigin = "anonymous";
    await new Promise((resolve, reject) => {
      bgImg.onload = resolve;
      bgImg.onerror = reject;
      bgImg.src = originUrl + "/images/qr-template.jpg";
    });
    ctx.drawImage(bgImg, 0, 0, W, H);

    const qrImg = new Image();
    qrImg.crossOrigin = "anonymous";
    await new Promise((resolve, reject) => {
      qrImg.onload = resolve;
      qrImg.onerror = reject;
      qrImg.src = qrImgEl.src;
    });

    const qrSize = 372;
    const qrX = 327;
    const qrY = 621;
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

    const centerX = Math.round(W / 2);
    const maxAllowedWidth = Math.round(W * 0.5);
    const lineY = Math.round(H * 0.808);
    const floorVal = floorInput.value.trim().toUpperCase();

    ctx.font = "900 29px 'Segoe UI', Arial, sans-serif";
    const bNameWidth = Math.min(ctx.measureText(bName).width, maxAllowedWidth);

    let floorWidth = 0;
    if (floorVal) {
      ctx.font = "800 25px 'Segoe UI', Arial, sans-serif";
      floorWidth = Math.min(ctx.measureText(floorVal).width, maxAllowedWidth);
    }

    const dynamicLineWidth = Math.min(
      Math.max(bNameWidth, floorWidth) + 24,
      maxAllowedWidth,
    );

    ctx.fillStyle = "#0f172a";
    ctx.font = "900 29px 'Segoe UI', Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(bName, centerX, lineY - 8, maxAllowedWidth);

    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(centerX - dynamicLineWidth / 2, lineY);
    ctx.lineTo(centerX + dynamicLineWidth / 2, lineY);
    ctx.stroke();

    if (floorVal) {
      ctx.font = "800 25px 'Segoe UI', Arial, sans-serif";
      ctx.fillStyle = "#334155";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(floorVal, centerX, lineY + 10, maxAllowedWidth);
    }

    return canvas;
  }

  function getCleanFileName() {
    const floorVal = floorInput.value.trim().toUpperCase();
    const cleanFile = (bName + (floorVal ? "_" + floorVal : "")).replace(
      /[^a-zA-Z0-9_-]/g,
      "_",
    );
    return "Tastea_QR_" + cleanFile + ".png";
  }

  document.getElementById("dl-btn").onclick = async function () {
    const btn = document.getElementById("dl-btn");
    btn.textContent = "⏳ Saving...";
    btn.disabled = true;

    try {
      if (floorInput && floorInput.value.trim()) {
        persistTagLocally(floorInput.value.trim());
        renderSavedTagChips();
      }
      const canvas = await buildStandeeCanvas();
      const dataUrl = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.download = getCleanFileName();
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      alert("Error generating PNG: " + err.message);
    } finally {
      btn.textContent = "📥 Download PNG";
      btn.disabled = false;
    }
  };

  document.getElementById("wa-btn").onclick = async function () {
    const waBtn = document.getElementById("wa-btn");
    const origText = waBtn.textContent;
    waBtn.textContent = "⏳ Preparing...";
    waBtn.disabled = true;

    const floorVal = floorInput.value.trim().toUpperCase();
    if (floorVal) {
      persistTagLocally(floorVal);
      renderSavedTagChips();
    }
    const displayText = bName + (floorVal ? " - " + floorVal : "");
    const url = getTargetOrderUrl();
    const msg =
      "*☕ TASTEA OFFICE DESK DELIVERY*\n🏢 *Building:* " +
      displayText +
      "\n\nTap below to lock your office building & order hot tea/snacks:\n👉 " +
      url;

    try {
      const canvas = await buildStandeeCanvas();
      const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
      const fileName = getCleanFileName();

      if (blob) {
        const file = new File([blob], fileName, { type: "image/png" });

        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: "Tastea QR - " + displayText,
            text: msg,
          });
          return;
        }

        if (navigator.clipboard && window.ClipboardItem) {
          try {
            await navigator.clipboard.write([
              new ClipboardItem({ "image/png": blob }),
            ]);
          } catch (clipErr) {
            console.warn("Clipboard image copy skipped:", clipErr);
          }
        }
      }
    } catch (err) {
      console.warn("WA image build warning:", err);
    } finally {
      waBtn.textContent = origText;
      waBtn.disabled = false;
    }

    window.open(
      "https://api.whatsapp.com/send?text=" + encodeURIComponent(msg),
      "_blank",
    );
  };

  updateStandeeQrAndText();
};

window.openBuildingQrModal = window.printBuildingQrStandee;
// ============================================================================
// FAST IMAGE -> LIVE URL GENERATOR (COMPRESS FIRST -> UPLOAD TINY FILE)
// ============================================================================
function compressImageFileToPermanentDataUrl(
  file,
  maxDim = 420,
  quality = 0.68,
) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("File read failed"));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image"));
      img.onload = () => {
        let w = img.width || 420;
        let h = img.height || 420;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        canvas.toBlob(
          (blob) => {
            resolve({ blob, dataUrl });
          },
          "image/jpeg",
          quality,
        );
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function uploadFileToFirebaseStorageWithTimeout(
  blobOrFile,
  timeoutMs = 12000,
  origName = "item.jpg",
) {
  return new Promise((resolve) => {
    if (
      !blobOrFile ||
      typeof firebase === "undefined" ||
      typeof firebase.storage !== "function"
    ) {
      resolve("");
      return;
    }

    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve("");
      }
    }, timeoutMs);

    (async () => {
      try {
        if (
          typeof firebase.auth === "function" &&
          !firebase.auth().currentUser
        ) {
          await firebase.auth().signInAnonymously();
        }
        const baseClean = String(origName || "item")
          .replace(/\.[^.]+$/, "")
          .replace(/[^a-zA-Z0-9_-]/g, "_");
        const safeName = `${Date.now()}_${baseClean}.jpg`;
        const storageRef = firebase
          .storage()
          .ref()
          .child(`catalog_uploads/${safeName}`);
        const snap = await storageRef.put(blobOrFile, {
          contentType: "image/jpeg",
        });
        const url = await snap.ref.getDownloadURL();
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(url || "");
        }
      } catch (e) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve("");
        }
      }
    })();
  });
}

function updateCatalogImageLivePreview(targetInputId, urlVal) {
  const previewId = `img-live-preview-${targetInputId}`;
  const previewImg = document.getElementById(previewId);
  if (!previewImg) return;
  if (urlVal && !urlVal.startsWith("blob:")) {
    previewImg.src = urlVal;
    previewImg.style.display = "block";
  } else {
    previewImg.style.display = "none";
  }
}

window.triggerCatalogImageUrlPicker = function (targetInputId) {
  const existing = document.getElementById("tastea-ephemeral-img-picker");
  if (existing) existing.remove();

  const picker = document.createElement("input");
  picker.type = "file";
  picker.id = "tastea-ephemeral-img-picker";
  picker.accept = "image/*";
  picker.style.display = "none";

  picker.addEventListener("change", async function () {
    const file = picker.files && picker.files[0];
    if (!file) {
      picker.value = "";
      return;
    }

    const urlInput = document.getElementById(targetInputId);
    const triggerBtn = document.getElementById(
      `btn-create-url-${targetInputId}`,
    );
    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.innerText = "⏳ Creating...";
    }

    try {
      const compressed = await compressImageFileToPermanentDataUrl(
        file,
        420,
        0.68,
      );
      const storageUrl = await uploadFileToFirebaseStorageWithTimeout(
        compressed.blob || file,
        12000,
        file.name,
      );
      const createdUrl = storageUrl || compressed.dataUrl;

      if (urlInput && createdUrl) {
        urlInput.value = createdUrl;
        urlInput.dispatchEvent(new Event("input", { bubbles: true }));
        urlInput.dispatchEvent(new Event("change", { bubbles: true }));
        updateCatalogImageLivePreview(targetInputId, createdUrl);
      }

      if (typeof showToast === "function") {
        showToast("✅ Live Image URL created! Click Save to publish.");
      }
    } catch (err) {
      console.error("Image URL creation failed:", err);
      if (typeof showToast === "function") {
        showToast("Image conversion failed. Try a smaller image.", "danger");
      }
    } finally {
      if (triggerBtn) {
        triggerBtn.disabled = false;
        triggerBtn.innerText = "Create URL";
      }
      picker.value = "";
      picker.remove();
    }
  });

  document.body.appendChild(picker);
  picker.click();
};

function attachCreateUrlButtonToInput(inputEl) {
  if (!inputEl || !inputEl.id) return;
  const btnId = `btn-create-url-${inputEl.id}`;
  if (document.getElementById(btnId)) {
    updateCatalogImageLivePreview(inputEl.id, inputEl.value);
    return;
  }

  const wrap = document.createElement("div");
  wrap.style.cssText = "display:flex; gap:6px; align-items:center; width:100%;";

  const parent = inputEl.parentElement;
  if (!parent) return;

  parent.insertBefore(wrap, inputEl);
  inputEl.style.flex = "1";

  const preview = document.createElement("img");
  preview.id = `img-live-preview-${inputEl.id}`;
  preview.alt = "Preview";
  preview.style.cssText =
    "width:38px; height:38px; object-fit:cover; border-radius:8px; border:1.5px solid #10b981; display:none; flex-shrink:0;";
  wrap.appendChild(preview);

  wrap.appendChild(inputEl);

  inputEl.addEventListener("input", () => {
    updateCatalogImageLivePreview(inputEl.id, inputEl.value.trim());
  });

  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = btnId;
  btn.className = "btn";
  btn.style.cssText =
    "padding:9px 11px; font-size:11px; font-weight:900; background:#38bdf8; color:#060913; white-space:nowrap; flex-shrink:0;";
  btn.innerText = "Create URL";
  btn.onclick = () => window.triggerCatalogImageUrlPicker(inputEl.id);
  wrap.appendChild(btn);

  updateCatalogImageLivePreview(inputEl.id, inputEl.value.trim());
}

function initCatalogImageUrlButtons() {
  attachCreateUrlButtonToInput(document.getElementById("new-prod-img"));
  attachCreateUrlButtonToInput(document.getElementById("edit-prod-img"));
}

window.addEventListener("DOMContentLoaded", () => {
  setTimeout(initCatalogImageUrlButtons, 400);
});
setTimeout(initCatalogImageUrlButtons, 1000);

// ============================================================================
// DYNAMIC KITCHEN TIMING & AUTO-SLOT ENGINE (ANY OPEN/CLOSE TIME + BUFFER)
// ============================================================================
function minsTo12HrLabel(totalMins) {
  const h24 = Math.floor(totalMins / 60) % 24;
  const m = totalMins % 60;
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${ampm}`;
}

function parse24HrInputToMins(hhmm, fallbackMins) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "").trim());
  if (!m) return fallbackMins;
  return Number(m[1]) * 60 + Number(m[2]);
}

window.buildDynamic30MinSlotsBetween = function (openTimeStr, closeTimeStr) {
  const openMins = parse24HrInputToMins(openTimeStr, 9 * 60);
  let closeMins = parse24HrInputToMins(closeTimeStr, 19 * 60);
  if (closeMins <= openMins) closeMins = openMins + 60;

  const morningSlots = [];
  const eveningSlots = [];
  const allSlots = [];

  for (let cur = openMins; cur + 30 <= closeMins; cur += 30) {
    const slotLabel = `${minsTo12HrLabel(cur)} - ${minsTo12HrLabel(cur + 30)}`;
    const item = {
      startMins: cur,
      endMins: cur + 30,
      label: slotLabel,
    };
    allSlots.push(item);
    if (cur < 15 * 60) {
      morningSlots.push(slotLabel);
    } else {
      eveningSlots.push(slotLabel);
    }
  }

  return { openMins, closeMins, morningSlots, eveningSlots, allSlots };
};

window.getAvailableUpcomingSlotsForUser = function (
  openTimeStr = "09:00",
  closeTimeStr = "19:00",
  bufferMins = 60,
  nowDate = new Date(),
  maxVisible = 6,
) {
  const { openMins, closeMins, allSlots } =
    window.buildDynamic30MinSlotsBetween(openTimeStr, closeTimeStr);
  const nowMins = nowDate.getHours() * 60 + nowDate.getMinutes();
  if (nowMins >= closeMins) return [];

  const earliestAllowedStart = Math.max(
    openMins,
    nowMins + Number(bufferMins || 0),
  );
  const openUpcoming = allSlots
    .filter(
      (s) => s.startMins >= earliestAllowedStart && s.endMins <= closeMins,
    )
    .map((s) => s.label);

  return openUpcoming.slice(0, maxVisible);
};

window.recalculateTimingInputsFromOpenClose = function () {
  const openEl = document.getElementById("admin-kitchen-open-time");
  const closeEl = document.getElementById("admin-kitchen-close-time");
  const morEl = document.getElementById("admin-mor-intervals");
  const eveEl = document.getElementById("admin-eve-intervals");
  if (!openEl || !closeEl) return;

  const built = window.buildDynamic30MinSlotsBetween(
    openEl.value,
    closeEl.value,
  );
  if (morEl) morEl.value = built.morningSlots.join(", ");
  if (eveEl) eveEl.value = built.eveningSlots.join(", ");
};

window.saveDynamicKitchenTimingSettings = async function () {
  const statusEl = document.getElementById("admin-kitchen-manual-status");
  const dateEl = document.getElementById("admin-kitchen-date");
  const openEl = document.getElementById("admin-kitchen-open-time");
  const closeEl = document.getElementById("admin-kitchen-close-time");
  const bufEl = document.getElementById("admin-mor-buffer");

  let existingData = {};
  try {
    if (typeof db !== "undefined" && db) {
      const prevDoc = await db
        .collection("settings")
        .doc("kitchen_timing")
        .get();
      if (prevDoc.exists) existingData = prevDoc.data() || {};
    }
  } catch (e) {}

  const statusVal = String(
    statusEl?.value ||
      existingData.manual_status ||
      existingData.status ||
      (window.isMainKitchenClosed ? "closed" : "open"),
  ).toLowerCase();
  const dateVal =
    dateEl?.value?.trim() ||
    existingData.date ||
    new Date().toISOString().slice(0, 10);
  const openTime =
    openEl?.value?.trim() ||
    existingData.open_time ||
    existingData.openTime ||
    "09:00";
  const closeTime =
    closeEl?.value?.trim() ||
    existingData.close_time ||
    existingData.closeTime ||
    "19:00";
  const bufferMins = Number(
    bufEl?.value !== undefined && bufEl?.value !== ""
      ? bufEl.value
      : (existingData.buffer_mins ?? existingData.bufferMinutes ?? 60),
  );

  if (openEl) openEl.value = openTime;
  if (closeEl) closeEl.value = closeTime;
  if (bufEl) bufEl.value = String(bufferMins);
  if (statusEl) statusEl.value = statusVal;

  window.recalculateTimingInputsFromOpenClose();
  const built = window.buildDynamic30MinSlotsBetween(openTime, closeTime);

  const payload = {
    manual_status: statusVal,
    status: statusVal,
    force_open_override: statusVal === "open",
    date: dateVal,
    open_time: openTime,
    close_time: closeTime,
    openTime: openTime,
    closeTime: closeTime,
    buffer_mins: bufferMins,
    bufferMinutes: bufferMins,
    morning_slots: built.morningSlots,
    evening_slots: built.eveningSlots,
    all_slots: built.allSlots.map((s) => s.label),
    max_visible_slots: 6,
    updated_at: new Date().toISOString(),
  };

  try {
    if (typeof db !== "undefined" && db) {
      await Promise.all([
        db
          .collection("settings")
          .doc("kitchen_timing")
          .set(payload, { merge: true }),
        db
          .collection("settings_rows")
          .doc("batch_timing_v1")
          .set(payload, { merge: true }),
      ]);
    }
    if (typeof window.syncMainKitchenToggleUi === "function") {
      window.syncMainKitchenToggleUi(statusVal === "closed");
    }
    if (typeof showToast === "function") {
      showToast(
        `Timing saved (${openTime} – ${closeTime}, Buffer ${bufferMins}m)!`,
      );
    }
  } catch (e) {
    console.error("Save timing error:", e);
    if (typeof showToast === "function") {
      showToast("Failed to save kitchen timing.", "danger");
    }
  }
};
window.resetDefaultKitchenTiming9to7 = async function () {
  if (document.getElementById("admin-kitchen-manual-status"))
    document.getElementById("admin-kitchen-manual-status").value = "open";
  if (document.getElementById("admin-kitchen-open-time"))
    document.getElementById("admin-kitchen-open-time").value = "09:00";
  if (document.getElementById("admin-kitchen-close-time"))
    document.getElementById("admin-kitchen-close-time").value = "19:00";
  if (document.getElementById("admin-mor-buffer"))
    document.getElementById("admin-mor-buffer").value = "60";
  if (document.getElementById("admin-eve-buffer"))
    document.getElementById("admin-eve-buffer").value = "60";
  await window.saveDynamicKitchenTimingSettings();
};

function bindDynamicKitchenTimingControls() {
  const openEl = document.getElementById("admin-kitchen-open-time");
  const closeEl = document.getElementById("admin-kitchen-close-time");
  const saveBtn = document.getElementById("save-batch-setup-btn");

  if (openEl && !openEl.dataset.dynBound) {
    openEl.dataset.dynBound = "true";
    openEl.addEventListener(
      "change",
      window.recalculateTimingInputsFromOpenClose,
    );
  }
  if (closeEl && !closeEl.dataset.dynBound) {
    closeEl.dataset.dynBound = "true";
    closeEl.addEventListener(
      "change",
      window.recalculateTimingInputsFromOpenClose,
    );
  }
  if (saveBtn && !saveBtn.dataset.dynBound) {
    saveBtn.dataset.dynBound = "true";
    saveBtn.onclick = window.saveDynamicKitchenTimingSettings;
  }

  if (typeof db !== "undefined" && db) {
    db.collection("settings")
      .doc("kitchen_timing")
      .get()
      .then((doc) => {
        if (!doc.exists) return;
        const d = doc.data() || {};
        if (d.open_time && document.getElementById("admin-kitchen-open-time"))
          document.getElementById("admin-kitchen-open-time").value =
            d.open_time;
        if (d.close_time && document.getElementById("admin-kitchen-close-time"))
          document.getElementById("admin-kitchen-close-time").value =
            d.close_time;
        if (
          d.buffer_mins !== undefined &&
          document.getElementById("admin-mor-buffer")
        )
          document.getElementById("admin-mor-buffer").value = d.buffer_mins;
        if (
          d.manual_status &&
          document.getElementById("admin-kitchen-manual-status")
        )
          document.getElementById("admin-kitchen-manual-status").value =
            d.manual_status;
        window.recalculateTimingInputsFromOpenClose();
      })
      .catch(() => {});
  }
}

// ============================================================================
// CATALOG PRODUCT WHATSAPP SHARE MODAL & SEQUENTIAL QUEUE
// ============================================================================
window._catShareQueue = window._catShareQueue || [];
window._catShareQueueIndex = window._catShareQueueIndex || 0;

window.buildCatalogProductDirectUrl = function (p, bldgName = "") {
  const origin = (
    window.location.origin || "https://www.tasteasnacks.in"
  ).replace(/\/+$/, "");
  const target = p && (p.id || p.name) ? String(p.id || p.name).trim() : "";
  const cleanBldg = String(bldgName || "")
    .trim()
    .toUpperCase();
  const params = new URLSearchParams();

  if (cleanBldg && cleanBldg !== "OFFICE" && cleanBldg !== "NOT SCANNED") {
    params.set("bldg", cleanBldg);
  }
  if (target) {
    params.set("product", target);
  }

  const qs = params.toString();
  return qs ? `${origin}/?${qs}` : origin;
};

function formatCatalogShareMessage(rawTpl, custName, bldgName, productUrl) {
  const cleanUrl = String(productUrl || "").replace(
    /(\/p\/[^/?#\s]+)\/?p\/[^/?#\s]+/gi,
    "$1",
  );
  return String(rawTpl || "")
    .replace(/\{customerName\}/g, custName || "Customer")
    .replace(/\{buildingName\}/g, bldgName || "Office")
    .replace(/\{productLink\}/g, cleanUrl)
    .replace(/https?:\/\/(?:www\.)?tasteasnacks\.in(?![/\w-])/gi, cleanUrl)
    .replace(/(\/p\/[^/?#\s]+)\/?p\/[^/?#\s]+/gi, "$1");
}

window.openCatalogProductWhatsAppShareModal = function (prodId) {
  const p = (masterCatalog || []).find((x) => String(x.id) === String(prodId));
  if (!p) return;
  window._currentSharingCatalogProduct = p;

  const baseP = Number(p.price || 0);
  const offerP = Number(p.offerPrice || p.discount_price || baseP);
  const priceLine =
    baseP > offerP ? `₹${offerP} (MRP ₹${baseP})` : `₹${offerP}`;
  const isCombo =
    p.isCombo === true ||
    String(p.type || p.category || "").toLowerCase() === "combos";
  const badgeTitle = isCombo ? "TODAY'S SPECIAL COMBO" : "TODAY'S SPECIAL";

  const defaultMsg =
    `வணக்கம் {customerName},\n` +
    `Tastea - {buildingName}\n\n` +
    `*${badgeTitle}: ${p.name}*\n` +
    `விலை: ${priceLine}\n\n` +
    `நேரடியாக இந்த ப்ராடக்ட்டை ஆர்டர் செய்ய:\n` +
    `{productLink}`;

  const customers = Array.isArray(window.cachedCustomers)
    ? window.cachedCustomers
    : [];
  const validCustomers = customers.filter(
    (c) => String(c.phone || "").replace(/\D/g, "").length >= 10,
  );
  const bldgSet = new Set(
    [
      ...(window.masterBuildingsList || []).map((b) =>
        String(b.name || b.buildingName || b.building_name || "")
          .trim()
          .toUpperCase(),
      ),
      ...validCustomers.map((c) =>
        String(c.building_name || "")
          .trim()
          .toUpperCase(),
      ),
    ].filter(Boolean),
  );
  const buildings = Array.from(bldgSet).sort();

  const bldgOptsHtml =
    `<option value="">-- Select Building (Optional) --</option>` +
    buildings
      .map((b) => `<option value="${b.replace(/"/g, "&quot;")}">${b}</option>`)
      .join("");

  const individualOptsHtml = validCustomers
    .map((c, idx) => {
      const ph = String(c.phone || "")
        .replace(/\D/g, "")
        .slice(-10);
      const bldg = c.building_name || "Office";
      return `<option value="${idx}">${c.customer_name || "Customer"} (${ph}) — ${bldg}</option>`;
    })
    .join("");

  const custCheckboxesHtml = validCustomers.length
    ? validCustomers
        .map((c, idx) => {
          const ph = String(c.phone || "")
            .replace(/\D/g, "")
            .slice(-10);
          return `
            <label style="display:flex; align-items:center; gap:8px; padding:6px 8px; border-bottom:1px solid var(--border); font-size:12px; cursor:pointer;">
              <input type="checkbox" class="cat-share-cust-cb" value="${idx}" checked style="width:auto; margin:0; accent-color:#10b981;" />
              <span><strong>${c.customer_name || "Customer"}</strong> (${ph}) — <small style="color:var(--accent);">${c.building_name || "Office"}</small></span>
            </label>
          `;
        })
        .join("")
    : `<div style="padding:10px; color:var(--text-muted); font-size:11.5px;">No saved customers with phone numbers yet.</div>`;

  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText =
      `💬 Share Product on WhatsApp: ${p.name}`;
  }

  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="display:flex; flex-direction:column; gap:10px;">
        <div>
          <label style="font-size:11px; color:var(--accent); font-weight:800; display:block; margin-bottom:4px;">1. Select Share Mode:</label>
          <select id="cat-share-target-mode" onchange="onCatalogShareTargetModeChange(this.value)" style="padding:9px; font-weight:700;">
            <option value="individual">👤 Individual Customer (Uses Customer's Building)</option>
            <option value="building">🏢 Building-Wise (All in Selected Building)</option>
            <option value="all">🌐 All Customers (${validCustomers.length})</option>
            <option value="selected">✅ Selected Customers (Tick List)</option>
            <option value="direct">📲 Direct WhatsApp Forward (Pick Contact + Building)</option>
          </select>
        </div>

        <div id="cat-share-ind-box">
          <label style="font-size:11px; color:var(--text-muted); display:block; margin-bottom:4px;">Select Customer:</label>
          <select id="cat-share-ind-select" style="padding:9px;">
            ${individualOptsHtml || `<option value="">No saved customers found</option>`}
          </select>
        </div>

        <div id="cat-share-bldg-box" style="display:none;">
          <label style="font-size:11px; color:var(--text-muted); display:block; margin-bottom:4px;">Select Building:</label>
          <select id="cat-share-bldg-select" style="padding:9px;">
            ${bldgOptsHtml}
          </select>
        </div>

        <div id="cat-share-cust-list-box" style="display:none; background:var(--bg-main); border:1px solid var(--border); border-radius:8px; padding:6px;">
          <div style="display:flex; justify-content:space-between; align-items:center; padding:2px 6px 6px; border-bottom:1px solid var(--border); margin-bottom:4px;">
            <span style="font-size:10.5px; color:var(--text-muted); font-weight:700;">Tick customers to include:</span>
            <div style="display:flex; gap:6px;">
              <button type="button" class="btn" style="padding:2px 8px; font-size:10px; background:var(--surface-hover);" onclick="toggleAllCatalogShareCustomers(true)">Select All</button>
              <button type="button" class="btn" style="padding:2px 8px; font-size:10px; background:var(--surface-hover);" onclick="toggleAllCatalogShareCustomers(false)">Clear</button>
            </div>
          </div>
          <div style="max-height:160px; overflow-y:auto;">
            ${custCheckboxesHtml}
          </div>
        </div>

        <div>
          <label style="font-size:11px; color:var(--text-muted); display:block; margin-bottom:4px;">2. Message (Tags: {customerName}, {buildingName}, {productLink}):</label>
          <textarea id="cat-share-msg-text" rows="6">${defaultMsg}</textarea>
        </div>

        <button type="button" class="btn" style="width:100%; padding:12px; background:#10b981; color:#060913; font-weight:900;" onclick="buildAndStartCatalogProductShare()">
          🚀 Start WhatsApp Share
        </button>

        <div id="cat-share-queue-box"></div>
      </div>
    `;
  }

  window._catShareValidCustomers = validCustomers;
  onCatalogShareTargetModeChange("individual");
  document.getElementById("detail-modal").style.display = "flex";
};

window.onCatalogShareTargetModeChange = function (mode) {
  const iBox = document.getElementById("cat-share-ind-box");
  const bBox = document.getElementById("cat-share-bldg-box");
  const cBox = document.getElementById("cat-share-cust-list-box");
  if (iBox) iBox.style.display = mode === "individual" ? "block" : "none";
  if (bBox)
    bBox.style.display =
      mode === "building" || mode === "direct" ? "block" : "none";
  if (cBox) cBox.style.display = mode === "selected" ? "block" : "none";
};

window.toggleAllCatalogShareCustomers = function (checked) {
  document.querySelectorAll(".cat-share-cust-cb").forEach((cb) => {
    cb.checked = Boolean(checked);
  });
};

window.buildAndStartCatalogProductShare = function () {
  const mode =
    document.getElementById("cat-share-target-mode")?.value || "individual";
  const rawTpl = document.getElementById("cat-share-msg-text")?.value.trim();
  if (!rawTpl) {
    if (typeof showToast === "function") {
      showToast("Please enter a message first!", "danger");
    }
    return;
  }

  const sharingProd = window._currentSharingCatalogProduct || {};
  const validCustomers = Array.isArray(window._catShareValidCustomers)
    ? window._catShareValidCustomers
    : [];

  if (mode === "direct") {
    const selBldgDirect = String(
      document.getElementById("cat-share-bldg-select")?.value || "",
    ).trim();
    const directProdUrl = buildCatalogProductDirectUrl(
      sharingProd,
      selBldgDirect,
    );
    const plainMsg = formatCatalogShareMessage(
      rawTpl,
      "Team",
      selBldgDirect || "Office",
      directProdUrl,
    );
    window.open(
      `https://api.whatsapp.com/send?text=${encodeURIComponent(plainMsg)}`,
      "_blank",
    );
    return;
  }

  let chosenCustomers = [];

  if (mode === "individual") {
    const indIdx = Number(
      document.getElementById("cat-share-ind-select")?.value ?? -1,
    );
    if (indIdx >= 0 && validCustomers[indIdx]) {
      chosenCustomers = [validCustomers[indIdx]];
    }
  } else if (mode === "all") {
    chosenCustomers = [...validCustomers];
  } else if (mode === "building") {
    const selBldg = String(
      document.getElementById("cat-share-bldg-select")?.value || "",
    )
      .trim()
      .toUpperCase();
    chosenCustomers = validCustomers.filter(
      (c) =>
        String(c.building_name || "")
          .trim()
          .toUpperCase() === selBldg,
    );
  } else if (mode === "selected") {
    const checkedIndices = Array.from(
      document.querySelectorAll(".cat-share-cust-cb:checked"),
    ).map((cb) => Number(cb.value));
    chosenCustomers = checkedIndices
      .map((i) => validCustomers[i])
      .filter(Boolean);
  }

  window._catShareQueue = chosenCustomers.map((c) => {
    const ph10 = String(c.phone || "")
      .replace(/\D/g, "")
      .slice(-10);
    const custName = c.customer_name || "Customer";
    const bldgName = c.building_name || "Office";
    const bldgProdUrl = buildCatalogProductDirectUrl(sharingProd, bldgName);
    return {
      name: custName,
      building: bldgName,
      displayPhone: ph10,
      message: formatCatalogShareMessage(
        rawTpl,
        custName,
        bldgName,
        bldgProdUrl,
      ),
      sent: false,
    };
  });
  window._catShareQueueIndex = 0;

  if (window._catShareQueue.length === 0) {
    if (typeof showToast === "function") {
      showToast("No customers selected for sharing!", "danger");
    }
    return;
  }

  if (window._catShareQueue.length === 1) {
    triggerCatalogShareQueueItem(0);
    return;
  }

  renderCatalogShareQueueUI();
};

function renderCatalogShareQueueUI() {
  const box = document.getElementById("cat-share-queue-box");
  if (!box) return;

  const queue = Array.isArray(window._catShareQueue)
    ? window._catShareQueue
    : [];
  const curIdx = Number(window._catShareQueueIndex || 0);
  const sentCount = queue.filter((q) => q.sent).length;
  const totalCount = queue.length;
  const nextItem = queue[curIdx];

  let nextBtnHtml = "";
  if (nextItem) {
    nextBtnHtml = `
      <div style="background:var(--bg-main); padding:11px; border-radius:10px; border:2px solid #10b981; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <div>
          <span style="font-size:10px; color:#34d399; font-weight:bold; display:block;">NEXT IN QUEUE (${curIdx + 1} of ${totalCount}):</span>
          <strong style="font-size:13px; color:var(--text-main);">👤 ${nextItem.name} (${nextItem.displayPhone})</strong>
          <div style="font-size:11px; color:var(--text-muted);">🏢 ${nextItem.building}</div>
        </div>
        <button type="button" class="btn" style="background:#10b981; color:#060913; padding:9px 14px; font-size:12px; font-weight:900;" onclick="triggerCatalogShareQueueItem(${curIdx})">
          📲 Send ${curIdx + 1}/${totalCount} ➔
        </button>
      </div>`;
  } else {
    nextBtnHtml = `
      <div style="background:rgba(52,211,153,0.2); padding:11px; border-radius:10px; border:1px solid #34d399; text-align:center; color:#34d399; font-weight:bold; margin-bottom:10px; font-size:12px;">
        🎉 All ${totalCount} product share messages have been pushed!
      </div>`;
  }

  const rowsHtml = queue
    .map(
      (q, idx) => `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 9px; background:${q.sent ? "rgba(52,211,153,0.1)" : "var(--surface-hover)"}; border-radius:8px; margin-bottom:4px; border:1px solid ${idx === curIdx ? "#f59e0b" : "var(--border)"}; font-size:11.5px;">
          <div>
            <strong>#${idx + 1} ${q.name}</strong> (${q.displayPhone}) — <span style="color:var(--accent);">${q.building}</span>
          </div>
          <div style="display:flex; gap:6px; align-items:center;">
            <span class="pill ${q.sent ? "active" : ""}">${q.sent ? "SENT ✓" : "QUEUED"}</span>
            <button type="button" class="btn" style="padding:3px 8px; font-size:10px; background:#38bdf8; color:#060913;" onclick="triggerCatalogShareQueueItem(${idx})">
              ${q.sent ? "↻ Resend" : "💬 Send"}
            </button>
          </div>
        </div>`,
    )
    .join("");

  box.innerHTML = `
    <div style="border-top:1px solid var(--border); padding-top:10px;">
      <div style="margin-bottom:8px;">
        <strong style="color:var(--accent); font-size:12px;">📋 Share Queue Progress: ${sentCount} / ${totalCount} Sent</strong>
      </div>
      ${nextBtnHtml}
      <div style="max-height:180px; overflow-y:auto;">${rowsHtml}</div>
    </div>
  `;
}
window.renderCatalogShareQueueUI = renderCatalogShareQueueUI;

window.triggerCatalogShareQueueItem = function (idx) {
  const queue = Array.isArray(window._catShareQueue)
    ? window._catShareQueue
    : [];
  const item = queue[idx];
  if (!item) return;

  if (typeof window.sendWhatsAppTextOnly === "function") {
    window.sendWhatsAppTextOnly(item.displayPhone, item.message);
  } else {
    window.open(
      `https://api.whatsapp.com/send?phone=91${item.displayPhone}&text=${encodeURIComponent(item.message)}`,
      "_blank",
    );
  }

  item.sent = true;
  if (idx === window._catShareQueueIndex) {
    const nextUnsent = queue.findIndex((q, i) => i > idx && !q.sent);
    window._catShareQueueIndex = nextUnsent !== -1 ? nextUnsent : queue.length;
  }

  if (typeof showToast === "function") {
    showToast(
      `📲 WhatsApp opened for ${item.name} (${idx + 1}/${queue.length})`,
    );
  }
  renderCatalogShareQueueUI();
};

window.addEventListener("DOMContentLoaded", () => {
  setTimeout(bindDynamicKitchenTimingControls, 500);
});
setTimeout(bindDynamicKitchenTimingControls, 1200);

// ============================================================================
// MASTER HUB — CREATE COMBO MODAL & SAVE HANDLER
// ============================================================================
window.openCreateComboModal = function () {
  const modal = document.getElementById("detail-modal");
  const titleEl = document.getElementById("modal-title");
  const bodyEl = document.getElementById("modal-body");
  if (!modal || !titleEl || !bodyEl) return;

  const baseItems = (masterCatalog || []).filter((p) => {
    const cat = String(p.type || p.category || "").toLowerCase();
    return !p.isCombo && cat !== "combos";
  });

  const itemsPickerHtml = baseItems.length
    ? baseItems
        .map((p) => {
          const unitPrice = Number(
            p.offerPrice || p.discount_price || p.price || 0,
          );
          const diet = String(p.dietary || "veg").toLowerCase();
          return `
            <div class="combo-pick-row" data-name="${(p.name || "").toLowerCase()}" style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:7px 8px; border-bottom:1px solid var(--border);">
              <label style="display:flex; align-items:center; gap:8px; flex:1; cursor:pointer; font-size:12px;">
                <input
                  type="checkbox"
                  class="combo-item-cb"
                  data-id="${p.id}"
                  data-name="${(p.name || "").replace(/"/g, "&quot;")}"
                  data-price="${unitPrice}"
                  data-diet="${diet}"
                  onchange="recalcComboTotals()"
                  style="width:auto; margin:0; accent-color:#f59e0b;"
                />
                <span>
                  <strong>${p.name}</strong>
                  <small style="color:var(--text-muted);"> (₹${unitPrice} • ${diet === "nonveg" ? "🍗" : "🌱"})</small>
                </span>
              </label>
              <input
                type="number"
                class="combo-item-qty"
                data-for="${p.id}"
                value="1"
                min="1"
                oninput="recalcComboTotals()"
                style="width:58px; padding:4px 6px; font-size:12px; text-align:center;"
              />
            </div>
          `;
        })
        .join("")
    : `<div style="padding:12px; color:var(--text-muted); font-size:12px;">No base items found in catalog yet.</div>`;

  titleEl.innerText = "🎁 Create New Combo";
  bodyEl.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:10px;">
      <div>
        <label style="font-size:11px; color:var(--accent); font-weight:800; display:block; margin-bottom:4px;">Combo Name *:</label>
        <input type="text" id="combo-prod-name" placeholder="e.g. Chicken Sandwich + Rose Milk" />
      </div>

      <div>
        <label style="font-size:11px; color:#38bdf8; font-weight:800; display:block; margin-bottom:4px;">Select Items Included in Combo:</label>
        <input
          type="text"
          id="combo-item-search"
          placeholder="Search items to add..."
          oninput="filterComboPickerItems(this.value)"
          style="margin-bottom:6px; padding:7px 10px; font-size:12px;"
        />
        <div style="max-height:175px; overflow-y:auto; background:var(--bg-main); border:1.5px solid var(--border); border-radius:8px;">
          ${itemsPickerHtml}
        </div>
        <div id="combo-selected-summary" style="font-size:11px; color:#34d399; margin-top:4px; font-weight:700;">No items selected yet.</div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
        <div>
          <label style="font-size:11px; color:var(--text-muted); display:block; margin-bottom:4px;">Base / MRP Price (₹) *:</label>
          <input type="number" id="combo-prod-price" placeholder="Auto-calculated" />
        </div>
        <div>
          <label style="font-size:11px; color:var(--accent); font-weight:800; display:block; margin-bottom:4px;">Combo Offer Price (₹) *:</label>
          <input type="number" id="combo-prod-offer" oninput="this.dataset.userEdited='true'" placeholder="Discounted Combo Price" />
        </div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
        <div>
          <label style="font-size:11px; color:var(--text-muted); display:block; margin-bottom:4px;">Min Qty:</label>
          <input type="number" id="combo-prod-minqty" value="1" min="1" />
        </div>
        <div>
          <label style="font-size:11px; color:var(--text-muted); display:block; margin-bottom:4px;">Dietary:</label>
          <select id="combo-prod-dietary">
            <option value="veg">🌱 Veg</option>
            <option value="nonveg">🍗 Non-Veg</option>
          </select>
        </div>
      </div>

      <div>
        <label style="font-size:11px; color:var(--text-muted); display:block; margin-bottom:4px;">Combo Image URL:</label>
        <input type="text" id="combo-prod-img" placeholder="Paste URL or tap Create URL" />
      </div>

      ${buildMobileShowHideAndStockWidgetHtml("combo", true, false)}

      <button type="button" class="btn" style="width:100%; padding:12px; background:#f59e0b; color:#060913; font-weight:900;" onclick="saveNewComboProduct()">
        🎁 Save Combo to Catalog
      </button>
    </div>
  `;

  modal.style.display = "flex";
  setTimeout(() => {
    if (typeof attachCreateUrlButtonToInput === "function") {
      attachCreateUrlButtonToInput(document.getElementById("combo-prod-img"));
    }
  }, 40);
};

window.filterComboPickerItems = function (query) {
  const q = String(query || "")
    .toLowerCase()
    .trim();
  document.querySelectorAll(".combo-pick-row").forEach((row) => {
    const name = row.getAttribute("data-name") || "";
    row.style.display = !q || name.includes(q) ? "flex" : "none";
  });
};

window.recalcComboTotals = function () {
  const checked = Array.from(
    document.querySelectorAll(".combo-item-cb:checked"),
  );
  let totalMrp = 0;
  let hasNonVeg = false;
  const parts = [];

  checked.forEach((cb) => {
    const id = cb.dataset.id;
    const name = cb.dataset.name;
    const price = Number(cb.dataset.price || 0);
    const qtyEl = document.querySelector(`.combo-item-qty[data-for="${id}"]`);
    const qty = Math.max(1, Number(qtyEl?.value || 1));
    totalMrp += price * qty;
    if (cb.dataset.diet === "nonveg") hasNonVeg = true;
    parts.push(qty > 1 ? `${qty}× ${name}` : name);
  });

  const priceEl = document.getElementById("combo-prod-price");
  const offerEl = document.getElementById("combo-prod-offer");
  const dietEl = document.getElementById("combo-prod-dietary");
  const sumEl = document.getElementById("combo-selected-summary");

  if (priceEl && totalMrp > 0) priceEl.value = totalMrp;
  if (offerEl && totalMrp > 0 && !offerEl.dataset.userEdited) {
    offerEl.value = totalMrp;
  }
  if (dietEl) dietEl.value = hasNonVeg ? "nonveg" : "veg";
  if (sumEl) {
    sumEl.textContent = parts.length
      ? `Includes: ${parts.join(" + ")} (Sum: ₹${totalMrp})`
      : "No items selected yet.";
  }
};

window.saveNewComboProduct = async function () {
  const name = document.getElementById("combo-prod-name")?.value.trim();
  const price = Number(document.getElementById("combo-prod-price")?.value) || 0;
  const offerPrice =
    Number(document.getElementById("combo-prod-offer")?.value) || price;
  const minQty =
    Number(document.getElementById("combo-prod-minqty")?.value) || 1;
  const dietary = document.getElementById("combo-prod-dietary")?.value || "veg";
  const image = document.getElementById("combo-prod-img")?.value.trim() || "";
  const isPaused =
    document.getElementById("combo-prod-paused")?.value === "true";
  const isSoldOut =
    document.getElementById("combo-prod-soldout")?.value === "true";

  if (!name || !price) {
    if (typeof showToast === "function") {
      showToast("Combo Name and Price are required!", "danger");
    }
    return;
  }

  const comboItems = Array.from(
    document.querySelectorAll(".combo-item-cb:checked"),
  ).map((cb) => {
    const id = cb.dataset.id;
    const qtyEl = document.querySelector(`.combo-item-qty[data-for="${id}"]`);
    return {
      id,
      name: cb.dataset.name,
      qty: Math.max(1, Number(qtyEl?.value || 1)),
      unitPrice: Number(cb.dataset.price || 0),
    };
  });

  const subCategory = comboItems
    .map((it) => (it.qty > 1 ? `${it.qty}× ${it.name}` : it.name))
    .join(" + ");

  const newComboDoc = {
    name,
    price,
    offerPrice,
    discount_price: offerPrice < price ? offerPrice : 0,
    minQty,
    min_qty: minQty,
    type: "combos",
    category: "combos",
    subCategory,
    sub_category: subCategory,
    isCombo: true,
    comboItems,
    dietary,
    batch: "both",
    batches: ["morning", "evening"],
    activeBatches: ["morning", "evening"],
    morningBatch: true,
    eveningBatch: true,
    image,
    activeDays: !isPaused ? ALL_7_DAYS_KEYS : [],
    daySchedule: !isPaused ? ALL_7_DAYS_SCHEDULE : {},
    isDailyItem: !isPaused,
    isPaused,
    paused: isPaused,
    soldOut: isSoldOut,
    isSoldOut: isSoldOut,
    inStock: !isSoldOut,
    status: isPaused ? "Paused" : "Active",
    activeToday: !isPaused,
    activeTomorrow: !isPaused,
    created_at: new Date().toISOString(),
  };

  try {
    const docRef = await db.collection("menu_items_rows").add(newComboDoc);
    masterCatalog.unshift({ id: docRef.id, ...newComboDoc });
    closeDetailModal();
    renderFilteredCatalogTable();
    if (typeof showToast === "function") {
      showToast(`🎁 Combo "${name}" added to catalog!`);
    }
  } catch (e) {
    console.error("Combo save failed:", e);
    if (typeof showToast === "function") {
      showToast("Failed to save combo.", "danger");
    }
  }
};

// ============================================================================
// GLOBAL MINIMUM CART VALUE SETTINGS (SUBSCRIBED / NON-SUBSCRIBED)
// ============================================================================
window.tasteaMinCartRules = window.tasteaMinCartRules || {
  subscribed: 0,
  nonSubscribed: 100,
};

function syncMinCartInputsFromState() {
  const r = window.tasteaMinCartRules || {
    subscribed: 0,
    nonSubscribed: 100,
  };
  const subEl = document.getElementById("admin-min-subscribed");
  const nonSubEl = document.getElementById("admin-min-nonsubscribed");

  if (subEl) subEl.value = Number(r.subscribed ?? 0);
  if (nonSubEl) nonSubEl.value = Number(r.nonSubscribed ?? 100);
}

window.loadMinCartRulesForAdmin = async function () {
  try {
    if (typeof db !== "undefined" && db) {
      const doc = await db.collection("settings").doc("min_cart_rules").get();
      if (doc.exists) {
        const d = doc.data() || {};
        window.tasteaMinCartRules = {
          subscribed: Number(d.subscribed ?? 0),
          nonSubscribed: Number(d.nonSubscribed ?? 100),
        };
      }
    }
  } catch (e) {
    console.warn("Min cart rules load notice:", e);
  }
  syncMinCartInputsFromState();
};

window.saveMinCartRulesFromAdmin = async function () {
  const subVal = Math.max(
    0,
    Number(document.getElementById("admin-min-subscribed")?.value ?? 0),
  );
  const nonSubVal = Math.max(
    0,
    Number(document.getElementById("admin-min-nonsubscribed")?.value ?? 0),
  );

  const payload = {
    subscribed: subVal,
    nonSubscribed: nonSubVal,
    updated_at: new Date().toISOString(),
  };

  try {
    await db
      .collection("settings")
      .doc("min_cart_rules")
      .set(payload, { merge: true });
    window.tasteaMinCartRules = payload;
    syncMinCartInputsFromState();
    if (typeof showToast === "function") {
      showToast(`✅ Min Cart Saved! Sub: ₹${subVal} | Non-Sub: ₹${nonSubVal}`);
    }
  } catch (e) {
    if (typeof showToast === "function") {
      showToast("Failed to save minimum cart rules.", "danger");
    }
  }
};

window.addEventListener("DOMContentLoaded", () => {
  setTimeout(window.loadMinCartRulesForAdmin, 600);
});
setTimeout(window.loadMinCartRulesForAdmin, 1200);

// ============================================================================
// ADMIN ORDER-ONLY NTFY ALERT CONFIGURATION & TEST SENDER
// ============================================================================
window.tasteaNtfyTopic = window.tasteaNtfyTopic || "tastea-orders-suresh99";
window.tasteaNtfyUnlocked = false;

window.toggleAdminNtfyEditLock = function () {
  window.tasteaNtfyUnlocked = !window.tasteaNtfyUnlocked;
  renderAdminOrdersNtfyBar();
  if (window.tasteaNtfyUnlocked) {
    const inp = document.getElementById("admin-ntfy-topic-input");
    if (inp) inp.focus();
  }
};

window.sendTasteaOrderNtfy = async function (
  title,
  message,
  priority = "high",
) {
  try {
    let topic = String(window.tasteaNtfyTopic || "").trim();
    if (!topic && typeof db !== "undefined" && db) {
      const doc = await db.collection("settings").doc("ntfy_config").get();
      if (doc.exists && doc.data()?.topic) {
        topic = String(doc.data().topic).trim();
        window.tasteaNtfyTopic = topic;
      }
    }
    if (!topic) return false;

    const cleanTopic = topic.replace(/^https?:\/\/ntfy\.sh\//i, "").trim();
    if (!cleanTopic) return false;

    await fetch(`https://ntfy.sh/${encodeURIComponent(cleanTopic)}`, {
      method: "POST",
      headers: {
        Title: String(title || "New Tastea Order").replace(/[^\x20-\x7E]/g, ""),
        Priority: priority,
        Tags: "shopping_cart,bell",
      },
      body: String(message || "New order received!"),
    });
    return true;
  } catch (e) {
    console.warn("ntfy send notice:", e);
    return false;
  }
};

window.saveAdminNtfyTopicSetting = async function (sendTestAfter = false) {
  const inp = document.getElementById("admin-ntfy-topic-input");
  const rawTopic = String(inp?.value || window.tasteaNtfyTopic || "")
    .replace(/^https?:\/\/ntfy\.sh\//i, "")
    .trim();

  if (!rawTopic) {
    return typeof showToast === "function"
      ? showToast("Please enter an ntfy topic name first.", "danger")
      : null;
  }

  try {
    await db.collection("settings").doc("ntfy_config").set(
      {
        topic: rawTopic,
        enabled: true,
        updated_at: new Date().toISOString(),
      },
      { merge: true },
    );
    window.tasteaNtfyTopic = rawTopic;
    window.tasteaNtfyUnlocked = false;
    renderAdminOrdersNtfyBar();

    if (sendTestAfter) {
      const ok = await window.sendTasteaOrderNtfy(
        "Tastea Test Order Alert",
        "New Order Alert is active on your phone.",
        "high",
      );
      if (typeof showToast === "function") {
        showToast(
          ok
            ? `Saved and test alert sent to "${rawTopic}".`
            : "Saved, but test alert failed. Check connection.",
        );
      }
    } else if (typeof showToast === "function") {
      showToast(`Order ntfy topic "${rawTopic}" saved and locked.`);
    }
  } catch (e) {
    if (typeof showToast === "function") {
      showToast("Failed to save ntfy topic.", "danger");
    }
  }
};

function renderAdminOrdersNtfyBar() {
  const timingSettingsView = document.getElementById(
    "bldg-internal-view-batch-setup",
  );
  if (!timingSettingsView) return;

  const isUnlocked = Boolean(window.tasteaNtfyUnlocked);
  const currentTopic = window.tasteaNtfyTopic || "tastea-orders-suresh99";

  let bar = document.getElementById("admin-ntfy-order-alert-bar");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "admin-ntfy-order-alert-bar";
    bar.style.cssText =
      "background:#1e293b; border:1.5px solid rgba(56,189,248,0.45); border-radius:14px; padding:14px 16px; margin-top:14px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px;";
    timingSettingsView.appendChild(bar);
  }
  bar.innerHTML = `
    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; flex:1; min-width:220px;">
      <strong style="color:#38bdf8; font-size:12px; white-space:nowrap;">New Order Alert (ntfy):</strong>
      <input
        type="text"
        id="admin-ntfy-topic-input"
        value="${currentTopic}"
        ${isUnlocked ? "" : "readonly"}
        placeholder="e.g. tastea-orders-suresh99"
        style="flex:1; min-width:170px; padding:7px 10px; font-size:12px; opacity:${isUnlocked ? "1" : "0.85"}; cursor:${isUnlocked ? "text" : "not-allowed"};"
      />
    </div>
    <div style="display:flex; gap:6px; flex-wrap:wrap;">
      ${
        isUnlocked
          ? `<button type="button" class="btn" style="padding:7px 12px; font-size:11px; background:#34d399; color:#060913; font-weight:900;" onclick="saveAdminNtfyTopicSetting(false)">Save</button>
             <button type="button" class="btn" style="padding:7px 12px; font-size:11px; background:#38bdf8; color:#060913; font-weight:900;" onclick="saveAdminNtfyTopicSetting(true)">Save & Test</button>
             <button type="button" class="btn btn-danger" style="padding:7px 10px; font-size:11px; font-weight:900;" onclick="window.tasteaNtfyUnlocked=false; renderAdminOrdersNtfyBar();">Cancel</button>`
          : `<button type="button" class="btn" style="padding:7px 12px; font-size:11px; background:#f59e0b; color:#060913; font-weight:900;" onclick="toggleAdminNtfyEditLock()">Change</button>`
      }
    </div>
  `;
}

window.loadAdminNtfyTopicSetting = async function () {
  try {
    if (typeof db !== "undefined" && db) {
      const doc = await db.collection("settings").doc("ntfy_config").get();
      if (doc.exists && doc.data()?.topic) {
        window.tasteaNtfyTopic = String(doc.data().topic).trim();
      }
    }
  } catch (e) {}
  renderAdminOrdersNtfyBar();
};

window.addEventListener("DOMContentLoaded", () => {
  setTimeout(window.loadAdminNtfyTopicSetting, 500);
});
setTimeout(window.loadAdminNtfyTopicSetting, 1200);

// ============================================================================
// TASTEA CONTROL HUB: LINK + 200M GEO-FENCE + INTERACTIVE MAP PICKER
// ============================================================================
function extractLatLngFromMapUrl(urlStr) {
  const s = String(urlStr || "").trim();
  const atMatch = s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (atMatch) return { lat: Number(atMatch[1]), lng: Number(atMatch[2]) };
  const qMatch = s.match(/[?&](?:q|ll|query)=(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (qMatch) return { lat: Number(qMatch[1]), lng: Number(qMatch[2]) };
  return null;
}

window.captureCurrentGpsForBuilding = function () {
  if (!navigator.geolocation) {
    return showToast("உங்கள் பிரவுசரில் GPS வசதி இல்லை.", "danger");
  }
  showToast("📍 தற்போதைய லொகேஷன் எடுக்கப்படுகிறது...");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const latEl = document.getElementById("bldg-lat");
      const lngEl = document.getElementById("bldg-lng");
      if (latEl) latEl.value = pos.coords.latitude.toFixed(6);
      if (lngEl) lngEl.value = pos.coords.longitude.toFixed(6);
      showToast("✅ லொகேஷன் (Lat/Lng) சேர்க்கப்பட்டது!");
    },
    () => showToast("லொகேஷன் பெர்மிஷன் அனுமதிக்கவும்.", "danger"),
    { enableHighAccuracy: true, timeout: 10000 },
  );
};

window.toggleBuildingAccessModeUI = function () {
  const mode =
    document.getElementById("bldg-access-mode")?.value || "link_geofence";
  const box = document.getElementById("bldg-geofence-coords-box");
  if (box) box.style.opacity = mode === "link_geofence" ? "1" : "0.6";
};

document.addEventListener("input", (e) => {
  if (e.target && e.target.id === "bldg-map-link") {
    const coords = extractLatLngFromMapUrl(e.target.value);
    if (coords) {
      if (document.getElementById("bldg-lat"))
        document.getElementById("bldg-lat").value = coords.lat;
      if (document.getElementById("bldg-lng"))
        document.getElementById("bldg-lng").value = coords.lng;
      showToast("📍 Map Link-லிருந்து Lat/Lng தானாக எடுக்கப்பட்டது!");
    }
  }
});
const _origEditBldgControl = window.editBuildingRecord;
window.editBuildingRecord = function (docId) {
  if (typeof _origEditBldgControl === "function") _origEditBldgControl(docId);
  const b = (window.masterBuildingsList || []).find((x) => x.id === docId);
  if (!b) return;
  if (document.getElementById("bldg-access-mode"))
    document.getElementById("bldg-access-mode").value =
      b.accessMode || "link_geofence";
  if (document.getElementById("bldg-community-type"))
    document.getElementById("bldg-community-type").value =
      b.communityType || "office";
  if (document.getElementById("bldg-lat"))
    document.getElementById("bldg-lat").value = b.lat || "";
  if (document.getElementById("bldg-lng"))
    document.getElementById("bldg-lng").value = b.lng || "";
  if (document.getElementById("bldg-referred-by"))
    document.getElementById("bldg-referred-by").value = b.referredByPhone || "";
  if (document.getElementById("bldg-referral-bonus"))
    document.getElementById("bldg-referral-bonus").value =
      b.referralBonus !== undefined && b.referralBonus !== null
        ? b.referralBonus
        : "";
  if (document.getElementById("bldg-referral-min-order"))
    document.getElementById("bldg-referral-min-order").value =
      b.referralMinOrder !== undefined && b.referralMinOrder !== null
        ? b.referralMinOrder
        : "";
  toggleBuildingAccessModeUI();
};
const _origSaveBldgControl = window.saveBuildingRecord;
window.saveBuildingRecord = async function (openQrImmediately = false) {
  const accessMode =
    document.getElementById("bldg-access-mode")?.value || "link_geofence";
  const communityType =
    document.getElementById("bldg-community-type")?.value || "office";
  const mapLink = document.getElementById("bldg-map-link")?.value.trim() || "";
  let lat = Number(document.getElementById("bldg-lat")?.value || 0);
  let lng = Number(document.getElementById("bldg-lng")?.value || 0);

  if ((!lat || !lng) && mapLink) {
    const parsed = extractLatLngFromMapUrl(mapLink);
    if (parsed) {
      lat = parsed.lat;
      lng = parsed.lng;
    }
  }

  if (accessMode === "link_geofence" && (!lat || !lng)) {
    showToast(
      "Office/PG/Apt லிங்க் முறைக்கு Map-ல் இடத்தைத் தேர்வு செய்யவும்!",
      "danger",
    );
    return;
  }

  const referredByPhone = String(
    document.getElementById("bldg-referred-by")?.value || "",
  )
    .replace(/\D/g, "")
    .slice(-10);
  const referralBonus = Math.max(
    0,
    Number(document.getElementById("bldg-referral-bonus")?.value || 0),
  );
  const referralMinOrder = Math.max(
    0,
    Number(document.getElementById("bldg-referral-min-order")?.value || 0),
  );

  await _origSaveBldgControl(openQrImmediately);

  if (typeof db !== "undefined" && db) {
    const snap = await db
      .collection("buildings_rows")
      .orderBy("updated_at", "desc")
      .limit(1)
      .get();
    for (const doc of snap.docs) {
      await db
        .collection("buildings_rows")
        .doc(doc.id)
        .set(
          {
            accessMode,
            communityType,
            lat: lat || null,
            lng: lng || null,
            geoRadiusMeters: 200,
            paymentModes: ["PREPAID", "POSTPAID"],
            referredByPhone,
            referralBonus,
            referralMinOrder,
          },
          { merge: true },
        );
    }
    if (typeof loadBuildings === "function") await loadBuildings();
  }
};
// ============================================================================
// INTERACTIVE MAP PICKER MODAL (SEARCH & TAP PIN — ZERO TYPING ERRORS)
// ============================================================================
window._tasteaMapPickerInstance = null;
window._tasteaMapPickerMarker = null;
window._tasteaMapPickerCircle = null;
window._tasteaPickedCoords = null;

window.openInteractiveBuildingMapPicker = function () {
  if (typeof L === "undefined") {
    return showToast(
      "Map library loading... Please try again in 2 seconds.",
      "danger",
    );
  }

  const oldModal = document.getElementById("tastea-map-picker-modal");
  if (oldModal) oldModal.remove();

  const existingLat = Number(document.getElementById("bldg-lat")?.value || 0);
  const existingLng = Number(document.getElementById("bldg-lng")?.value || 0);
  const bldgNameQuery =
    document.getElementById("bldg-name")?.value.trim() || "";
  const bldgAreaQuery =
    document.getElementById("bldg-area")?.value.trim() || "";
  const defaultSearch = [bldgNameQuery, bldgAreaQuery, "Tirunelveli"]
    .filter(Boolean)
    .join(", ");

  const startLat = existingLat || 8.7289;
  const startLng = existingLng || 77.7081;
  window._tasteaPickedCoords =
    existingLat && existingLng ? { lat: existingLat, lng: existingLng } : null;

  const overlay = document.createElement("div");
  overlay.id = "tastea-map-picker-modal";
  overlay.style.cssText =
    "position:fixed; inset:0; background:rgba(6,9,19,0.92); z-index:999999; display:flex; align-items:center; justify-content:center; padding:12px;";

  overlay.innerHTML = `
    <div style="background:var(--surface); border:2px solid var(--accent); border-radius:16px; width:100%; max-width:540px; overflow:hidden; display:flex; flex-direction:column; box-shadow:0 20px 50px rgba(0,0,0,0.85);">
      <div style="padding:12px 14px; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center;">
        <strong style="color:var(--accent); font-size:14px;">🗺️ Pick Building Location (200m Geo-Fence)</strong>
        <button type="button" class="btn btn-danger" style="padding:4px 10px; font-size:11px;" onclick="document.getElementById('tastea-map-picker-modal').remove()">✕</button>
      </div>

      <div style="padding:10px 12px; background:var(--bg-main); display:flex; gap:6px; flex-wrap:wrap; border-bottom:1px solid var(--border);">
        <input
          type="text"
          id="map-picker-search-inp"
          value="${defaultSearch.replace(/"/g, "&quot;")}"
          placeholder="Search building / area (e.g. Jio Kokkirakulam Tirunelveli)..."
          onkeydown="if(event.key==='Enter') searchLocationOnBuildingMap()"
          style="flex:1; min-width:180px; padding:8px 10px; font-size:12px;"
        />
        <button type="button" class="btn" style="padding:8px 12px; font-size:11.5px; background:#38bdf8; color:#060913; font-weight:900;" onclick="searchLocationOnBuildingMap()">
          🔍 Search
        </button>
        <button type="button" class="btn" style="padding:8px 10px; font-size:11px; background:#10b981; color:#060913; font-weight:900;" onclick="centerBuildingMapOnMyGps()">
          📍 My GPS
        </button>
      </div>

      <div id="tastea-leaflet-map-box" style="width:100%; height:310px; z-index:1;"></div>

      <div style="padding:12px 14px; background:var(--surface-hover); border-top:1px solid var(--border); display:flex; flex-direction:column; gap:8px;">
        <div id="map-picker-status-bar" style="font-size:11.5px; color:#34d399; font-weight:800;">
          ${
            window._tasteaPickedCoords
              ? `✅ Selected: ${startLat.toFixed(6)}, ${startLng.toFixed(6)} (Drag pin or tap anywhere on map to adjust)`
              : "👆 வரைபடத்தில் (Map) கட்டிடத்தின் சரியான இடத்தைத் தொடவும் (Tap to drop pin)"
          }
        </div>
        <button type="button" class="btn" style="width:100%; padding:11px; background:#34d399; color:#060913; font-weight:900; font-size:13px;" onclick="confirmPickedMapLocation()">
          ✅ Confirm & Lock This Location
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  setTimeout(() => {
    const map = L.map("tastea-leaflet-map-box").setView(
      [startLat, startLng],
      existingLat ? 17 : 14,
    );
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "© OpenStreetMap",
    }).addTo(map);

    window._tasteaMapPickerInstance = map;

    const placePinAt = (lat, lng, labelPrefix = "✅ Pinned") => {
      const cleanLat = Number(lat.toFixed(6));
      const cleanLng = Number(lng.toFixed(6));
      window._tasteaPickedCoords = { lat: cleanLat, lng: cleanLng };

      if (window._tasteaMapPickerMarker) {
        window._tasteaMapPickerMarker.setLatLng([cleanLat, cleanLng]);
      } else {
        window._tasteaMapPickerMarker = L.marker([cleanLat, cleanLng], {
          draggable: true,
        }).addTo(map);
        window._tasteaMapPickerMarker.on("dragend", function (ev) {
          const pos = ev.target.getLatLng();
          placePinAt(pos.lat, pos.lng, "✅ Adjusted");
        });
      }

      if (window._tasteaMapPickerCircle) {
        window._tasteaMapPickerCircle.setLatLng([cleanLat, cleanLng]);
      } else {
        window._tasteaMapPickerCircle = L.circle([cleanLat, cleanLng], {
          radius: 200,
          color: "#10b981",
          fillColor: "#10b981",
          fillOpacity: 0.15,
        }).addTo(map);
      }

      const stEl = document.getElementById("map-picker-status-bar");
      if (stEl) {
        stEl.innerHTML = `${labelPrefix}: <strong>${cleanLat}, ${cleanLng}</strong> (Green circle = 200m Order Zone)`;
      }
    };

    if (existingLat && existingLng) {
      placePinAt(existingLat, existingLng, "✅ Current Saved Pin");
    } else if (bldgNameQuery) {
      searchLocationOnBuildingMap();
    }

    map.on("click", function (e) {
      placePinAt(e.latlng.lat, e.latlng.lng, "✅ Selected");
    });

    window._tasteaPlaceMapPin = placePinAt;
  }, 80);
};

window.searchLocationOnBuildingMap = async function () {
  const q = document.getElementById("map-picker-search-inp")?.value.trim();
  const stEl = document.getElementById("map-picker-status-bar");
  if (!q) return;

  if (stEl) stEl.innerText = "🔍 Searching location on map...";
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`,
    );
    const data = await res.json();
    if (
      Array.isArray(data) &&
      data.length > 0 &&
      window._tasteaMapPickerInstance
    ) {
      const lat = Number(data[0].lat);
      const lng = Number(data[0].lon);
      window._tasteaMapPickerInstance.setView([lat, lng], 17);
      if (typeof window._tasteaPlaceMapPin === "function") {
        window._tasteaPlaceMapPin(lat, lng, "📍 Found");
      }
    } else if (stEl) {
      stEl.innerText =
        "⚠️ Exact building not found in search — zoom & tap the building directly on map!";
    }
  } catch (e) {
    if (stEl)
      stEl.innerText = "⚠️ Search error — tap directly on the map to drop pin.";
  }
};

window.centerBuildingMapOnMyGps = function () {
  const stEl = document.getElementById("map-picker-status-bar");
  if (!navigator.geolocation) return;
  if (stEl) stEl.innerText = "📍 Getting your current GPS...";
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      if (window._tasteaMapPickerInstance) {
        window._tasteaMapPickerInstance.setView([lat, lng], 18);
      }
      if (typeof window._tasteaPlaceMapPin === "function") {
        window._tasteaPlaceMapPin(lat, lng, "📍 Your GPS");
      }
    },
    () => {
      if (stEl)
        stEl.innerText = "⚠️ Please allow Location permission in browser.";
    },
    { enableHighAccuracy: true, timeout: 10000 },
  );
};

window.confirmPickedMapLocation = async function () {
  const coords = window._tasteaPickedCoords;
  if (!coords || !coords.lat || !coords.lng) {
    return showToast(
      "முதலில் மேப்பில் கட்டிடத்தின் இடத்தைத் தொடவும்!",
      "danger",
    );
  }

  const latEl = document.getElementById("bldg-lat");
  const lngEl = document.getElementById("bldg-lng");
  if (latEl) latEl.value = coords.lat;
  if (lngEl) lngEl.value = coords.lng;

  const pinEl = document.getElementById("bldg-pincode");
  if (pinEl && !pinEl.value.trim()) {
    try {
      const rev = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${coords.lat}&lon=${coords.lng}`,
      );
      const revData = await rev.json();
      if (revData?.address?.postcode) {
        pinEl.value = String(revData.address.postcode)
          .replace(/\D/g, "")
          .slice(0, 6);
      }
    } catch (e) {}
  }

  document.getElementById("tastea-map-picker-modal")?.remove();
  showToast(
    `✅ Location Locked (${coords.lat}, ${coords.lng})! Tap Save Building.`,
  );
};
