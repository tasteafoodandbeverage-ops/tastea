// ============================================================================
// PRIORITY 3: MASTER CATALOG, BUILDINGS (2-STEP ONBOARDING) & STAFF ROLES
// ============================================================================

// ================= MASTER CATALOG MANAGEMENT =================
async function loadCatalog() {
  try {
    const snap = await db.collection("menu_items_rows").get();
    masterCatalog = [];
    snap.forEach((doc) => masterCatalog.push({ id: doc.id, ...doc.data() }));
    masterCatalog.reverse();
    renderFilteredCatalogTable();
  } catch (e) {
    console.error("Error loading catalog:", e);
  }
}

function renderFilteredCatalogTable() {
  const searchQuery =
    document.getElementById("catalog-search")?.value.toLowerCase().trim() || "";
  const catFilter = document.getElementById("filter-cat")?.value || "all";
  const dietaryFilter =
    document.getElementById("filter-dietary")?.value || "all";

  let filtered = masterCatalog.filter((p) => {
    const name = (p.name || "").toLowerCase();
    const pCat = (p.type || p.category || "snacks").toLowerCase();
    const pDietary = (p.dietary || "veg").toLowerCase();

    if (searchQuery && !name.includes(searchQuery)) return false;
    if (catFilter !== "all" && pCat !== catFilter) return false;
    if (dietaryFilter !== "all" && pDietary !== dietaryFilter) return false;
    return true;
  });

  let html = "";
  filtered.forEach((p) => {
    const pCat = (p.type || p.category || "snacks").toLowerCase();
    const pDietary = (p.dietary || "veg").toLowerCase();
    const isToday = p.activeToday !== false;
    const isTomorrow = p.activeTomorrow !== false;
    const img = p.image || "floting_icon.png";
    const dietaryBadge =
      pDietary === "nonveg"
        ? '<span style="color:#f87171; font-weight:bold; font-size:10px;">🍗 Non-Veg</span>'
        : '<span style="color:#34d399; font-weight:bold; font-size:10px;">🌱 Veg</span>';

    html += `
      <tr>
        <td><img src="${img}" style="width:36px; height:36px; object-fit:cover; border-radius:50%; border:1px solid var(--border);" onerror="this.src='floting_icon.png'"></td>
        <td><strong>${p.name}</strong></td>
        <td style="color:var(--accent); font-weight:bold;">₹${p.price}</td>
        <td>${pCat.toUpperCase()} | ${dietaryBadge}</td>
        <td>
          <button class="btn" style="padding:3px 8px; font-size:10px; background:${isToday ? "rgba(52,211,153,0.2)" : "var(--surface-hover)"}; color:${isToday ? "#34d399" : "var(--text-muted)"}; border:1px solid ${isToday ? "#34d399" : "var(--border)"}; margin-right:4px;" onclick="toggleRoutine('${p.id}', 'today', ${isToday})">Today: ${isToday ? "Active" : "Off"}</button>
          <button class="btn" style="padding:3px 8px; font-size:10px; background:${isTomorrow ? "rgba(52,211,153,0.2)" : "var(--surface-hover)"}; color:${isTomorrow ? "#34d399" : "var(--text-muted)"}; border:1px solid ${isTomorrow ? "#34d399" : "var(--border)"};" onclick="toggleRoutine('${p.id}', 'tomorrow', ${isTomorrow})">Tomorrow: ${isTomorrow ? "Active" : "Off"}</button>
        </td>
        <td>
          <button class="btn" style="padding:4px 8px; font-size:10px; background:#f59e0b; color:#060913;" onclick="openEditProductModal('${p.id}')">⚙️ Edit</button>
          <button class="btn btn-danger" style="padding:4px 8px; font-size:10px;" onclick="deleteCatalogItem('${p.id}')">🗑️ Delete</button>
        </td>
      </tr>`;
  });

  const tbody = document.getElementById("catalog-table-body");
  if (tbody) {
    tbody.innerHTML =
      html ||
      `<tr><td colspan="6" style="text-align:center; color:var(--text-muted); padding:20px;">No matching products found.</td></tr>`;
  }
}

async function addNewProduct() {
  const name = document.getElementById("new-prod-name")?.value.trim();
  const price = Number(document.getElementById("new-prod-price")?.value) || 0;
  const discountPrice =
    Number(document.getElementById("new-prod-discount")?.value) || 0;
  const minQty = Number(document.getElementById("new-prod-minqty")?.value) || 1;
  const type = document.getElementById("new-prod-category")?.value;
  const dietary = document.getElementById("new-prod-dietary")?.value;
  const image = document.getElementById("new-prod-img")?.value.trim();

  if (!name || !price) {
    showToast("Name and base price are mandatory!", "danger");
    return;
  }
  try {
    await db.collection("menu_items_rows").add({
      name,
      price,
      offerPrice: discountPrice > 0 ? discountPrice : price,
      discount_price: discountPrice,
      minQty: minQty,
      min_qty: minQty,
      type,
      dietary,
      image,
      activeToday: true,
      activeTomorrow: true,
      created_at: new Date().toISOString(),
    });
    showToast("Product added to catalog!");
    toggleCollapsibleForm("catalog-form");
    document.getElementById("new-prod-name").value = "";
    document.getElementById("new-prod-price").value = "";
    if (document.getElementById("new-prod-discount"))
      document.getElementById("new-prod-discount").value = "";
    if (document.getElementById("new-prod-minqty"))
      document.getElementById("new-prod-minqty").value = "";
    if (document.getElementById("new-prod-img")) {
      document.getElementById("new-prod-img").value = "";
    }
    loadCatalog();
  } catch (e) {
    showToast("Failed to add product.", "danger");
  }
}

async function toggleRoutine(docId, day, currentState) {
  try {
    let updatePayload = {};
    if (day === "today") updatePayload.activeToday = !currentState;
    if (day === "tomorrow") updatePayload.activeTomorrow = !currentState;
    await db.collection("menu_items_rows").doc(docId).update(updatePayload);
    showToast("Routine assignment updated!");
    loadCatalog();
  } catch (e) {
    showToast("Failed to update routine.", "danger");
  }
}

function openEditProductModal(docId) {
  const p = masterCatalog.find((item) => item.id === docId);
  if (!p) return;
  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText =
      `⚙️ Edit Product: ${p.name}`;
  }
  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="margin-bottom:10px;"><label style="font-size:11px; color:var(--text-muted);">Product Name *:</label><input type="text" id="edit-prod-name" value="${p.name || ""}" required /></div>
      <div style="margin-bottom:10px;"><label style="font-size:11px; color:var(--text-muted);">Base Price (₹) *:</label><input type="number" id="edit-prod-price" value="${p.price || 0}" required /></div>
      <div style="margin-bottom:10px;">
        <label style="font-size:11px; color:var(--text-muted);">Category:</label>
        <select id="edit-prod-category">
          <option value="snacks" ${p.type === "snacks" ? "selected" : ""}>🍿 Snacks</option>
          <option value="beverages" ${p.type === "beverages" ? "selected" : ""}>☕ Beverages</option>
          <option value="food" ${p.type === "food" ? "selected" : ""}>🍲 Food</option>
        </select>
      </div>
      <div style="margin-bottom:10px;">
        <label style="font-size:11px; color:var(--text-muted);">Dietary:</label>
        <select id="edit-prod-dietary">
          <option value="veg" ${p.dietary === "veg" ? "selected" : ""}>🌱 Veg</option>
          <option value="nonveg" ${p.dietary === "nonveg" ? "selected" : ""}>🍗 Non-Veg</option>
        </select>
      </div>
      <div style="margin-bottom:10px;"><label style="font-size:11px; color:var(--text-muted);">Image URL:</label><input type="text" id="edit-prod-img" value="${p.image || ""}" /></div>
      <div style="display: flex; gap: 15px; margin-bottom: 14px;">
        <label style="font-size: 11px; cursor: pointer;"><input type="checkbox" id="edit-prod-today" ${p.activeToday !== false ? "checked" : ""} /> Active Today ☀️</label>
        <label style="font-size: 11px; cursor: pointer;"><input type="checkbox" id="edit-prod-tomorrow" ${p.activeTomorrow !== false ? "checked" : ""} /> Active Tomorrow 🌙</label>
      </div>
      <button class="btn" style="width:100%; padding:10px;" onclick="saveEditedProduct('${p.id}')">Save Changes 🚀</button>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";
}

async function saveEditedProduct(docId) {
  const name = document.getElementById("edit-prod-name")?.value.trim();
  const price = Number(document.getElementById("edit-prod-price")?.value) || 0;
  const type = document.getElementById("edit-prod-category")?.value;
  const dietary = document.getElementById("edit-prod-dietary")?.value;
  const image = document.getElementById("edit-prod-img")?.value.trim();
  const activeToday =
    document.getElementById("edit-prod-today")?.checked ?? true;
  const activeTomorrow =
    document.getElementById("edit-prod-tomorrow")?.checked ?? true;

  if (!name || !price) {
    showToast("Name and price are mandatory!", "danger");
    return;
  }
  try {
    await db.collection("menu_items_rows").doc(docId).update({
      name,
      price,
      type,
      dietary,
      image,
      activeToday,
      activeTomorrow,
    });
    showToast("Product updated successfully!");
    closeDetailModal();
    loadCatalog();
  } catch (e) {
    showToast("Failed to update product.", "danger");
  }
}

async function deleteCatalogItem(docId) {
  if (!confirm("Delete product permanently?")) return;
  try {
    await db.collection("menu_items_rows").doc(docId).delete();
    showToast("Product deleted successfully!");
    loadCatalog();
  } catch (e) {
    showToast("Failed to delete product.", "danger");
  }
}

// ============================================================================
// BUILDINGS, BATCHES & MANDATORY 2-STEP ONBOARDING WIZARD
// ============================================================================

// 1. Single Definition: Builds item inputs & pre-populates existing offer prices
function renderBuildingPriceAssignmentFields(existingPrices = {}) {
  const container = document.getElementById("building-price-items-list");
  if (!container) return;

  const catalog =
    typeof allProductsCache !== "undefined" && allProductsCache.length > 0
      ? allProductsCache
      : typeof masterCatalog !== "undefined" && masterCatalog.length > 0
        ? masterCatalog
        : typeof getMasterCatalog === "function"
          ? getMasterCatalog()
          : [];

  if (!catalog.length) {
    container.innerHTML = `<span style="font-size:11px; color:var(--text-muted); grid-column:1/-1;">No products found in Master Catalog. Add items first.</span>`;
    return;
  }

  container.innerHTML = catalog
    .map((item) => {
      const itemId = String(item.id);
      const itemName = item.name || item.item_name || "Item";
      const basePrice = Number(item.price || item.unit_price || 0);
      const assignedVal =
        existingPrices &&
        existingPrices[itemId] !== undefined &&
        existingPrices[itemId] !== ""
          ? existingPrices[itemId]
          : "";

      return `
      <div style="display:flex; justify-content:space-between; align-items:center; background:var(--surface); padding:8px 10px; border-radius:8px; border:1px solid rgba(255,255,255,0.08);">
        <div style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:130px;" title="${itemName}">
          <strong style="font-size:11.5px; color:var(--text-main); display:block; overflow:hidden; text-overflow:ellipsis;">${itemName}</strong>
          <span style="font-size:9.5px; color:var(--text-muted);">Base: ₹${basePrice}</span>
        </div>
        <div style="display:flex; align-items:center; gap:4px;">
          <span style="font-size:11px; color:var(--accent);">₹</span>
          <input type="number" 
                 class="bldg-item-price-input" 
                 data-item-id="${itemId}" 
                 value="${assignedVal}" 
                 placeholder="${basePrice}" 
                 oninput="updateAssignedPriceCounter()"
                 style="width:70px; padding:4px 6px; font-size:11px; text-align:right; border-radius:6px; background:var(--bg-main); color:white; border:1px solid var(--border);" />
        </div>
      </div>
    `;
    })
    .join("");

  updateAssignedPriceCounter();
}

function updateAssignedPriceCounter() {
  let count = 0;
  document.querySelectorAll(".bldg-item-price-input").forEach((inp) => {
    if (Number(inp.value) > 0) count++;
  });
  const badge = document.getElementById("assigned-price-count-badge");
  if (badge) {
    badge.innerText = `${count} Items Priced`;
    badge.className = count > 0 ? "pill active" : "pill cancelled";
  }
}

// 2. Add Delivery Batch Row
function addBuildingBatchRow(bat = {}) {
  const container = document.getElementById("building-batches-list");
  if (!container) return;
  const row = document.createElement("div");
  row.className = "batch-config-row";
  row.style.cssText =
    "display:grid; grid-template-columns: 1.5fr 1fr 1fr 1fr auto; gap:6px; align-items:center; background:var(--bg-main); padding:8px; border-radius:8px; border:1px solid var(--border);";

  const normalizeTimeInput = (t) => {
    if (!t) return "";
    const str = String(t).trim();
    const match24 = str.match(/^(\d{1,2}):(\d{2})$/);
    if (match24) return `${match24[1].padStart(2, "0")}:${match24[2]}`;
    const match12 = str.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (match12) {
      let h = parseInt(match12[1], 10);
      const m = match12[2];
      const period = match12[3].toUpperCase();
      if (period === "PM" && h < 12) h += 12;
      if (period === "AM" && h === 12) h = 0;
      return `${String(h).padStart(2, "0")}:${m}`;
    }
    return str;
  };

  const batchTitle = bat.title || bat.batchName || "Evening Batch";
  const closeVal = normalizeTimeInput(bat.closedTime) || "17:00";
  const delivVal = normalizeTimeInput(bat.deliveryTime) || "20:00";
  const chargeVal = bat.deliveryCharges ?? bat.deliveryCharge ?? 0;

  row.innerHTML = `
    <input type="text" class="batch-title-input" placeholder="Batch Name" value="${batchTitle}" style="padding:4px; font-size:11px;" />
    <input type="time" class="batch-closed-input" title="Cutoff Time" value="${closeVal}" style="padding:4px; font-size:11px;" />
    <input type="time" class="batch-delivery-input" title="Delivery Time" value="${delivVal}" style="padding:4px; font-size:11px;" />
    <input type="number" class="batch-charges-input" placeholder="Delivery ₹" value="${chargeVal}" style="padding:4px; font-size:11px;" />
    <button type="button" class="btn btn-danger" style="padding:6px 10px; font-size:10px;" onclick="this.parentElement.remove()">✕</button>
  `;
  container.appendChild(row);
}

// 3. Edit Building Form Population
function openEditBuildingModal(index) {
  const b = registeredBuildings[index];
  if (!b) return;

  document.getElementById("edit-building-id").value = b.id || b.name;
  if (document.getElementById("edit-building-req-id")) {
    document.getElementById("edit-building-req-id").value = "";
  }
  document.getElementById("bldg-name").value = b.name || "";
  document.getElementById("bldg-area").value = b.area || "";
  document.getElementById("bldg-contact").value = b.contact || "";
  document.getElementById("bldg-pincode").value = b.pincode || "";

  const titleEl = document.getElementById("bldg-form-title");
  if (titleEl)
    titleEl.innerText = `✏️ Mandatory 2-Step Configuration: ${b.name}`;

  const container = document.getElementById("building-batches-list");
  if (container) {
    container.innerHTML = "";
    if (Array.isArray(b.batches) && b.batches.length > 0) {
      b.batches.forEach((bat) => addBuildingBatchRow(bat));
    } else {
      addBuildingBatchRow({
        title: "Evening Batch",
        closedTime: b.closedTime || "17:00",
        deliveryTime: b.deliveryTime || "20:00",
        deliveryCharges: b.deliveryCharges || 0,
      });
    }
  }

  const existingPrices = b.building_prices || b.offerPrices || {};
  renderBuildingPriceAssignmentFields(existingPrices);

  const form = document.getElementById("building-form");
  if (form) {
    form.classList.add("open");
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

window.editBuilding = function (bldgId) {
  const idx = registeredBuildings.findIndex(
    (b) => String(b.id || b.name) === String(bldgId),
  );
  if (idx !== -1) openEditBuildingModal(idx);
};

// 4. Open Blank Registration Wizard
window.openNewBuildingForm = function () {
  document.getElementById("edit-building-id").value = "";
  if (document.getElementById("edit-building-req-id")) {
    document.getElementById("edit-building-req-id").value = "";
  }
  document.getElementById("bldg-name").value = "";
  document.getElementById("bldg-area").value = "";
  document.getElementById("bldg-contact").value = "";
  document.getElementById("bldg-pincode").value = "";

  const batchesContainer = document.getElementById("building-batches-list");
  if (batchesContainer) {
    batchesContainer.innerHTML = "";
    addBuildingBatchRow({
      title: "Morning Batch",
      closedTime: "10:30",
      deliveryTime: "11:30",
      deliveryCharges: 0,
    });
    addBuildingBatchRow({
      title: "Evening Batch",
      closedTime: "17:00",
      deliveryTime: "20:00",
      deliveryCharges: 0,
    });
  }

  const formEl = document.getElementById("building-form");
  if (formEl) formEl.classList.add("open");

  renderBuildingPriceAssignmentFields({});
};

// 5. Strict 2-Step Save & Verification
async function saveBuildingRecord() {
  const bldgDocId =
    document.getElementById("edit-building-id")?.value.trim() ||
    "bldg_" + Date.now();
  const bldgName = document
    .getElementById("bldg-name")
    ?.value.trim()
    .toUpperCase();
  const bldgArea = document.getElementById("bldg-area")?.value.trim();
  const bldgContact = document.getElementById("bldg-contact")?.value.trim();
  const bldgPincode = document.getElementById("bldg-pincode")?.value.trim();

  if (!bldgName || !bldgArea) {
    showToast("Building Name and Area/Floor are mandatory!", "danger");
    return;
  }

  // STEP 1 CHECK: Minimum 1 delivery batch
  const batchRows = document.querySelectorAll(
    "#building-batches-list .batch-config-row",
  );
  if (batchRows.length === 0) {
    showToast(
      "❌ STEP 1 FAILED: At least 1 Delivery Batch must be configured!",
      "danger",
    );
    return;
  }

  const batches = [];
  batchRows.forEach((row) => {
    const title =
      row.querySelector(".batch-title-input")?.value.trim() || "Batch";
    const closedTime =
      row.querySelector(".batch-closed-input")?.value || "17:00";
    const deliveryTime =
      row.querySelector(".batch-delivery-input")?.value || "20:00";
    const deliveryCharges =
      Number(row.querySelector(".batch-charges-input")?.value) || 0;
    batches.push({
      title,
      batchName: title,
      closedTime,
      deliveryTime,
      deliveryCharges,
      deliveryCharge: deliveryCharges,
    });
  });

  // STEP 2 CHECK: Minimum 1 price mapped
  const buildingPrices = {};
  document.querySelectorAll(".bldg-item-price-input").forEach((input) => {
    const val = Number(input.value);
    if (val > 0) {
      buildingPrices[input.dataset.itemId] = val;
    }
  });

  const pricedCount = Object.keys(buildingPrices).length;
  if (pricedCount === 0) {
    showToast(
      "❌ STEP 2 FAILED: You must assign prices to at least one product before approving!",
      "danger",
    );
    return;
  }

  const bldgPayload = {
    name: bldgName,
    building_name: bldgName,
    area: bldgArea,
    contact: bldgContact,
    pincode: bldgPincode,
    batches: batches,
    deliveryCharge: batches[0]?.deliveryCharges || 0,
    deliveryCharges: batches[0]?.deliveryCharges || 0,
    building_prices: buildingPrices,
    offerPrices: buildingPrices,
    status: "Approved",
    approved_by_admin: true,
    updated_at: new Date().toISOString(),
  };

  try {
    await db
      .collection("buildings_rows")
      .doc(bldgDocId)
      .set(bldgPayload, { merge: true });

    const reqId = document.getElementById("edit-building-req-id")?.value;
    if (reqId) {
      await db.collection("building_requests_rows").doc(reqId).delete();
    }

    alert(
      `🎉 Success! "${bldgName}" has been APPROVED by you.\n\n• Batches: ${batches.length} Configured\n• Offer Prices: ${pricedCount} Items Priced\n\nStorefront ordering is now fully unlocked for employees!`,
    );

    document.getElementById("building-form")?.classList.remove("open");
    clearBuildingForm();
    await loadBuildings();
  } catch (err) {
    console.error("Error saving building:", err);
    showToast("Failed to save and approve building.", "danger");
  }
}

window.validateAndApproveBuildingWorkflow = saveBuildingRecord;

function clearBuildingForm() {
  if (document.getElementById("edit-building-id")) {
    document.getElementById("edit-building-id").value = "";
  }
  if (document.getElementById("edit-building-req-id")) {
    document.getElementById("edit-building-req-id").value = "";
  }
  if (document.getElementById("bldg-name")) {
    document.getElementById("bldg-name").value = "";
  }
  if (document.getElementById("bldg-area")) {
    document.getElementById("bldg-area").value = "";
  }
  if (document.getElementById("bldg-contact")) {
    document.getElementById("bldg-contact").value = "";
  }
  if (document.getElementById("bldg-pincode")) {
    document.getElementById("bldg-pincode").value = "";
  }
  const container = document.getElementById("building-batches-list");
  if (container) container.innerHTML = "";
  const form = document.getElementById("building-form");
  if (form) form.classList.remove("open");
}

// 6. Incoming User Building Registration Approval Routing
window.buildingRequestsCache = [];

async function loadBuildingRequestsForAdmin() {
  try {
    const snap = await db.collection("building_requests_rows").get();
    window.buildingRequestsCache = [];
    snap.forEach((doc) => {
      window.buildingRequestsCache.push({ id: doc.id, ...doc.data() });
    });
    renderBuildingApprovalPanel();
  } catch (e) {
    console.error("Error loading building requests:", e);
  }
}

function renderBuildingApprovalPanel() {
  const masterSub = document.getElementById("master-sub-buildings");
  if (!masterSub) return;

  let box = document.getElementById("admin-building-requests-box");
  if (!box) {
    box = document.createElement("div");
    box.id = "admin-building-requests-box";
    box.className = "card";
    box.style.background = "var(--surface-hover)";
    masterSub.prepend(box);
  }

  const reqs = window.buildingRequestsCache || [];
  if (reqs.length === 0) {
    box.innerHTML = `
      <h4 style="margin:0 0 6px 0; color:#34d399; font-size:14px;">🏢 Pending Building Registration Requests (0)</h4>
      <p style="font-size:12px; color:var(--text-muted); margin:0;">No pending building registration requests from storefront users.</p>
    `;
    return;
  }

  box.innerHTML = `
    <h4 style="margin:0 0 10px 0; color:#f59e0b; font-size:14px;">🏢 Pending Building Registration Requests (${reqs.length})</h4>
    <p style="font-size:11.5px; color:var(--text-muted); margin-bottom:12px;">Review incoming office registrations, configure Step 1 & 2, and approve to unlock storefront ordering.</p>
    <div style="display:flex; flex-direction:column; gap:8px;">
      ${reqs
        .map((r) => {
          const safeId = String(r.id);
          const bName = r.building_name || r.buildingName || "Building Request";
          const area = r.area_floor || r.area || "Tirunelveli";
          const contactName = r.contact_name || r.name || "Customer";
          const phone = r.phone || "N/A";
          return `
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; padding:12px; background:var(--bg-main); border-radius:10px; border:1px solid var(--border);">
            <div>
              <strong>🏢 ${bName} (${area})</strong>
              <div style="font-size:11px; color:var(--text-muted);">Requested by: ${contactName} | 📞 ${phone} | Team: ${r.team_size || 10}</div>
            </div>
            <button class="btn" style="background:#34d399; color:#060913;" onclick="routeBuildingRequestToWizard('${safeId}')">⚙️ Configure Batches & Prices ➔</button>
          </div>`;
        })
        .join("")}
    </div>
  `;
}

window.routeBuildingRequestToWizard = function (reqId) {
  const reqObj = window.buildingRequestsCache.find(
    (r) => String(r.id) === String(reqId),
  );
  if (!reqObj) return;

  const bName =
    reqObj.building_name || reqObj.buildingName || "Corporate Building";
  const bArea = reqObj.area_floor || reqObj.area || "Area";

  document.getElementById("edit-building-id").value = "bldg_" + Date.now();
  if (document.getElementById("edit-building-req-id")) {
    document.getElementById("edit-building-req-id").value = reqId;
  }
  document.getElementById("bldg-name").value = bName.toUpperCase();
  document.getElementById("bldg-area").value = bArea;
  document.getElementById("bldg-contact").value = reqObj.phone || "";

  const titleEl = document.getElementById("bldg-form-title");
  if (titleEl) titleEl.innerText = `🏢 Mandatory Approval Wizard: ${bName}`;

  const batchesContainer = document.getElementById("building-batches-list");
  if (batchesContainer) {
    batchesContainer.innerHTML = "";
    addBuildingBatchRow({
      title: "Morning Batch",
      closedTime: "10:30",
      deliveryTime: "11:30",
      deliveryCharges: 0,
    });
    addBuildingBatchRow({
      title: "Evening Batch",
      closedTime: "17:00",
      deliveryTime: "20:00",
      deliveryCharges: 0,
    });
  }

  renderBuildingPriceAssignmentFields({});

  const form = document.getElementById("building-form");
  if (form) {
    form.classList.add("open");
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  showToast(`Complete Step 1 & 2 to approve ${bName}! 🚀`);
};

async function loadBuildings() {
  try {
    const snap = await db.collection("buildings_rows").get();
    registeredBuildings = [];
    snap.forEach((doc) =>
      registeredBuildings.push({ id: doc.id, ...doc.data() }),
    );
    registeredBuildings.reverse();

    const query =
      document.getElementById("building-search")?.value.toLowerCase().trim() ||
      "";

    let html = "";
    registeredBuildings.forEach((b, idx) => {
      const bName = (b.name || "").toLowerCase();
      const bArea = (b.area || "").toLowerCase();
      if (query && !bName.includes(query) && !bArea.includes(query)) return;

      let batchesStr = "No batches configured";
      if (Array.isArray(b.batches) && b.batches.length > 0) {
        batchesStr = b.batches
          .map(
            (bat) =>
              `<div>🏷️ <strong>${bat.title || "Batch"}</strong>: Close: ${bat.closedTime || "N/A"} | Delivery: ${bat.deliveryTime || "N/A"} (₹${bat.deliveryCharges || 0})</div>`,
          )
          .join("");
      }

      const pricesCount = Object.keys(
        b.building_prices || b.offerPrices || {},
      ).length;
      const isApproved = pricesCount > 0 && b.status !== "Pending";

      html += `
        <tr>
          <td>
            <strong>${b.name}</strong><br>
            <span class="pill ${isApproved ? "active" : "cancelled"}">${isApproved ? "Approved ✓" : "Pending Prices ⏳"}</span>
          </td>
          <td>${b.area || "N/A"}</td>
          <td>${b.contact || "N/A"}</td>
          <td>${batchesStr}</td>
          <td>
            <button class="btn" style="padding:4px 8px; font-size:10px; background:#34d399; color:#060913;" onclick="showBuildingQRModal('${b.name}', '${b.area || ""}', '${b.floorBlock || ""}', '${b.pincode || ""}')">🖨️ QR</button>
            <button class="btn" style="padding:4px 8px; font-size:10px; background:#f59e0b; color:#060913;" onclick="openEditBuildingModal(${idx})">⚙️ Edit / Price</button>
            <button class="btn btn-danger" style="padding:4px 8px; font-size:10px;" onclick="deleteBuildingItem('${b.id}')">🗑️ Delete</button>
          </td>
        </tr>`;
    });

    if (document.getElementById("buildings-table-body")) {
      document.getElementById("buildings-table-body").innerHTML =
        html ||
        `<tr><td colspan="5" style="text-align:center; color:var(--text-muted);">No buildings found.</td></tr>`;
    }
    await loadBuildingRequestsForAdmin();
    if (typeof populateCompanyPlanDropdowns === "function") {
      populateCompanyPlanDropdowns();
    }
    if (typeof renderMasterLedger === "function") {
      renderMasterLedger();
    }
  } catch (e) {
    console.error("Error loading buildings:", e);
  }
}

async function deleteBuildingItem(docId) {
  if (!confirm("Are you sure you want to permanently delete this building?")) {
    return;
  }
  try {
    await db.collection("buildings_rows").doc(docId).delete();
    showToast("Building deleted from database!");
    await loadBuildings();
  } catch (e) {
    showToast("Failed to delete building.", "danger");
  }
}

// 7. QR Code Modal Generator
function showBuildingQRModal(name, area, floorBlock = "", pincode = "") {
  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText = `🖨️ QR Standee: ${name}`;
  }

  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="text-align:center; padding:15px; background:var(--surface-hover); border-radius:12px; border:1.5px solid var(--border);">
        <h3 style="color:var(--accent); margin:0 0 4px 0;">🏢 ${name}</h3>
        <p style="color:var(--text-muted); margin:0 0 10px 0; font-size:12px;">Area: ${area} | Pincode: ${pincode || "N/A"}</p>

        <div style="margin-bottom: 12px; text-align: left;">
          <label style="font-size: 11px; color: var(--text-muted); display: block; margin-bottom: 4px;">Dynamic Floor / Block / Desk / Section Tag:</label>
          <input type="text" id="qr-dynamic-tag" value="${floorBlock}" placeholder="e.g. 3rd Floor, IT Wing, Desk 42" style="width: 100%; padding: 8px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg-main); color: var(--text-main); font-size: 13px;" oninput="updateQrStandeePreview('${name}', '${area}')" />
        </div>

        <div style="background:#fff; padding:15px; display:inline-block; border-radius:10px; margin-bottom:10px;">
          <img id="modal-qr-img" src="" alt="Standee QR Code" style="width: 180px; height: 180px;" />
        </div>

        <div style="display: flex; gap: 8px; margin-top: 10px;">
          <a id="download-raw-qr-btn" class="btn" style="flex: 1; background: #38bdf8; color: #060913; padding: 10px; text-decoration: none; text-align: center; font-weight: bold;" download="raw-qr.png" target="_blank">📥 Download Raw QR</a>
          <button class="btn" style="flex: 1; background: #34d399; color: #060913; padding: 10px; font-weight: bold;" onclick="window.print()">🖨️ Print Standee</button>
        </div>
      </div>
    `;
    updateQrStandeePreview(name, area);
  }
  document.getElementById("detail-modal").style.display = "flex";
}

function updateQrStandeePreview(name, area) {
  const dynamicTag =
    document.getElementById("qr-dynamic-tag")?.value.trim() || "";
  const qrData = `${name} | Tag: ${dynamicTag || "Main"} | Area: ${area}`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(qrData)}`;

  const qrImg = document.getElementById("modal-qr-img");
  if (qrImg) qrImg.src = qrUrl;

  const downloadBtn = document.getElementById("download-raw-qr-btn");
  if (downloadBtn) downloadBtn.href = qrUrl;
}

// ================= ROLES, PERMISSIONS & CASH-IN-HAND ENGINE =================
function getStaffList() {
  try {
    const saved = JSON.parse(localStorage.getItem(STAFF_ROLES_KEY));
    if (Array.isArray(saved) && saved.length > 0) return saved;

    const rootAdmin = [
      {
        id: "st-root",
        name: "Suresh Kannan (Admin)",
        phone: "8754991879",
        role: "Super Admin",
        tabs: ["all"],
        canCollectCash: true,
      },
    ];
    localStorage.setItem(STAFF_ROLES_KEY, JSON.stringify(rootAdmin));
    return rootAdmin;
  } catch (e) {
    return [
      {
        id: "st-root",
        name: "Suresh Kannan (Admin)",
        phone: "8754991879",
        role: "Super Admin",
        tabs: ["all"],
        canCollectCash: true,
      },
    ];
  }
}

function saveStaffList(list) {
  localStorage.setItem(STAFF_ROLES_KEY, JSON.stringify(list));
  db.collection("settings_rows")
    .doc("staff_roles_v1")
    .set({
      staff: list,
      updated_at: new Date().toISOString(),
    })
    .catch(() => {});
}

function addNewStaffRoleMember() {
  const editId = document.getElementById("edit-staff-id")?.value;
  const name = document.getElementById("new-staff-name")?.value.trim();
  const phone = document.getElementById("new-staff-phone")?.value.trim();
  const role =
    document.getElementById("new-staff-role")?.value || "POS Cashier";
  const canCollectCash = role !== "Kitchen Chef";

  if (!name || !phone) {
    return showToast(
      "Security Notice: Staff Name and Secret PIN/Phone are mandatory!",
      "danger",
    );
  }

  const roleTabMap = {
    "Super Admin": ["all"],
    "Kitchen Chef": ["kitchen"],
    "Delivery Executive": ["live"],
  };

  const finalTabs = roleTabMap[role] || ["live"];

  let list = getStaffList();
  if (editId) {
    list = list.map((s) =>
      s.id === editId
        ? { ...s, name, phone, role, tabs: finalTabs, canCollectCash }
        : s,
    );
    showToast(`Security permissions updated for ${name}! ✅`);
  } else {
    list.push({
      id: "st-" + Date.now(),
      name,
      phone,
      role,
      tabs: finalTabs,
      canCollectCash,
    });
    showToast(`Secure staff profile created for ${name}! 🚀`);
  }

  saveStaffList(list);
  resetStaffForm();
  renderRolesAndCashHub();
}

function editStaffMember(id) {
  const s = getStaffList().find((x) => x.id === id);
  if (!s) return;
  if (document.getElementById("edit-staff-id")) {
    document.getElementById("edit-staff-id").value = s.id;
  }
  if (document.getElementById("new-staff-name")) {
    document.getElementById("new-staff-name").value = s.name;
  }
  if (document.getElementById("new-staff-phone")) {
    document.getElementById("new-staff-phone").value = s.phone;
  }
  if (document.getElementById("new-staff-role")) {
    document.getElementById("new-staff-role").value = s.role;
  }
  const btn = document.getElementById("save-staff-btn");
  if (btn) btn.innerText = `💾 Update Profile (${s.name})`;
}

function resetStaffForm() {
  if (document.getElementById("edit-staff-id")) {
    document.getElementById("edit-staff-id").value = "";
  }
  if (document.getElementById("new-staff-name")) {
    document.getElementById("new-staff-name").value = "";
  }
  if (document.getElementById("new-staff-phone")) {
    document.getElementById("new-staff-phone").value = "";
  }
  const btn = document.getElementById("save-staff-btn");
  if (btn) btn.innerText = "➕ Add Staff & Sync Collector List";
}

function deleteStaffMember(id) {
  if (
    !confirm(
      "Security Warning: Are you sure you want to revoke access and delete this staff member?",
    )
  ) {
    return;
  }
  const list = getStaffList().filter((s) => s.id !== id);
  saveStaffList(list);
  renderRolesAndCashHub();
  showToast("Staff access revoked.");
}

function renderRolesAndCashHub() {
  const staffList = getStaffList();
  const currentActiveId =
    localStorage.getItem("tastea_active_staff_id") || staffList[0].id;

  const loginSelect = document.getElementById("login-staff-select");
  if (loginSelect) {
    loginSelect.innerHTML = staffList
      .map((s) => `<option value="${s.id}">${s.name} — ${s.role}</option>`)
      .join("");
  }

  const staffTbody = document.getElementById("staff-roles-tbody");
  if (staffTbody) {
    staffTbody.innerHTML = staffList
      .map(
        (s) => `
        <tr>
          <td><strong>${s.name}</strong><br><span style="font-size:11px; color:var(--text-muted);">🔑 PIN: ••••</span></td>
          <td><span class="pill active">${s.role}</span></td>
          <td style="font-size:11px; color:#38bdf8; max-width:260px; white-space:normal;">
            ${s.tabs.includes("all") || s.tabs.length >= 7 ? "🌟 Full Access (All Tabs)" : s.tabs.map((t) => t.toUpperCase()).join(", ")}
          </td>
          <td>${s.canCollectCash ? '<span class="pill active">Yes (Cash/COD)</span>' : '<span class="pill cancelled">No</span>'}</td>
          <td>
            <button class="btn" style="padding:4px 8px; font-size:10px; background:#f59e0b; color:#060913; margin-right:4px;" onclick="editStaffMember('${s.id}')">⚙️ Edit</button>
            ${s.id === "st-root" ? '<span style="font-size:11px; color:var(--text-muted);">Root</span>' : `<button class="btn btn-danger" style="padding:4px 8px; font-size:10px;" onclick="deleteStaffMember('${s.id}')">🗑️ Revoke</button>`}
          </td>
        </tr>
      `,
      )
      .join("");
  }

  const cashTbody = document.getElementById("cash-in-hand-tbody");
  if (cashTbody) {
    let collectorMap = {};
    staffList
      .filter((s) => s.canCollectCash)
      .forEach((s) => {
        collectorMap[s.name] = { count: 0, pendingCod: 0, totalCash: 0 };
      });

    firebaseOrdersCache.forEach((ord) => {
      const mode = ord.payment_mode || "";
      if (
        (mode === "Cash" || mode === "Cash on Delivery") &&
        ord.cash_collected_status !== "Settled"
      ) {
        const collector = ord.cash_collector || staffList[0].name;
        if (!collectorMap[collector]) {
          collectorMap[collector] = { count: 0, pendingCod: 0, totalCash: 0 };
        }
        const amt = Number(ord.total_amount || 0);
        collectorMap[collector].count += 1;
        if (mode === "Cash on Delivery" && ord.payment_status === "Pending") {
          collectorMap[collector].pendingCod += amt;
        }
        collectorMap[collector].totalCash += amt;
      }
    });

    let cashHtml = "";
    Object.entries(collectorMap).forEach(([staffName, data]) => {
      cashHtml += `
        <tr>
          <td><strong>👤 ${staffName}</strong></td>
          <td>${data.count} Orders</td>
          <td style="color:#f59e0b; font-weight:bold;">₹${data.pendingCod.toLocaleString("en-IN")}</td>
          <td style="color:#34d399; font-weight:900; font-size:15px;">₹${data.totalCash.toLocaleString("en-IN")}</td>
          <td>
            <button class="btn" style="padding:5px 10px; font-size:11px; background:#34d399; color:#060913;" onclick="settleStaffCashDrawer('${staffName.replace(/'/g, "\\'")}')">
              💵 Collect & Settle Drawer
            </button>
          </td>
        </tr>
      `;
    });
    cashTbody.innerHTML = cashHtml;
  }
}

async function settleStaffCashDrawer(staffName) {
  if (
    !confirm(
      `Confirm that ${staffName} has handed over all collected cash to Admin? This will mark their current orders as Settled.`,
    )
  ) {
    return;
  }
  try {
    const batch = db.batch();
    firebaseOrdersCache.forEach((ord) => {
      const mode = ord.payment_mode || "";
      if (
        (mode === "Cash" || mode === "Cash on Delivery") &&
        (ord.cash_collector || "") === staffName &&
        ord.cash_collected_status !== "Settled"
      ) {
        ord.cash_collected_status = "Settled";
        ord.payment_status = "Paid";
        if (ord.id) {
          const ref = db.collection("orders_rows").doc(ord.id);
          batch.update(ref, {
            cash_collected_status: "Settled",
            payment_status: "Paid",
          });
        }
      }
    });
    await batch.commit();
    renderRolesAndCashHub();
    renderLiveOrdersTable();
    renderMasterLedger();
    renderDashboards();
    showToast(`Cash drawer settled for ${staffName}! ✅`);
  } catch (e) {
    console.error("Settle error:", e);
    showToast("Settled locally!", "success");
    renderRolesAndCashHub();
  }
}

function openStaffLoginScreen() {
  renderRolesAndCashHub();
  document.getElementById("login-staff-pin").value = "";
  document.getElementById("staff-login-overlay").style.display = "flex";
}

function authenticateStaffLogin() {
  const staffId = document.getElementById("login-staff-select")?.value;
  const enteredPin = document.getElementById("login-staff-pin")?.value.trim();
  const staff = getStaffList().find((s) => s.id === staffId);

  if (!staff) return;
  if (enteredPin !== staff.phone) {
    return showToast("Security Error: Invalid PIN or Phone Number!", "danger");
  }

  document.getElementById("staff-login-overlay").style.display = "none";
  switchActiveStaffRole(staff.id);
  showToast(`Welcome back, ${staff.name}! 🔓`);
}

function switchActiveStaffRole(staffId) {
  localStorage.setItem("tastea_active_staff_id", staffId);
  const staff = getStaffList().find((s) => s.id === staffId);
  if (!staff) return;

  const badge = document.getElementById("current-logged-staff-badge");
  if (badge) badge.innerText = `👤 ${staff.name} (${staff.role})`;

  const allTabs = [
    "live",
    "kitchen",
    "crm",
    "subscription",
    "ledger",
    "social",
    "master",
  ];
  const hasAll = staff.tabs.includes("all");

  allTabs.forEach((tab) => {
    const btn = document.getElementById("menu-" + tab);
    if (btn) {
      const allowed = hasAll || staff.tabs.includes(tab);
      btn.style.display = allowed ? "flex" : "none";
    }
  });

  renderRolesAndCashHub();
  const firstAllowedTab = hasAll ? "live" : staff.tabs[0] || "live";
  switchTab(firstAllowedTab);
}
