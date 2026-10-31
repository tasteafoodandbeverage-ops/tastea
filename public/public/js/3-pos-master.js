// ============================================================================
// PRIORITY 3: POS ORDER HUB, MASTER CATALOG, BUILDINGS & STAFF ROLES/CASH
// ============================================================================

function toggleCollectorField(val) {
  const container = document.getElementById("collector-container");
  if (container) {
    container.style.display =
      val === "Cash" || val === "Cash on Delivery" ? "block" : "none";
  }
}

function openCombinedCheckoutModal() {
  if (!posCart.length) {
    showToast("Your cart is empty! Tap some product images first.", "danger");
    return;
  }

  const totalAmount = posCart.reduce((acc, i) => acc + i.price * i.qty, 0);
  const defaultBatch =
    posSavedHeader && posSavedHeader.targetBatch
      ? posSavedHeader.targetBatch
      : getProTargetBatch();

  let cartItemsHtml = posCart
    .map(
      (i) => `
      <div style="display:flex; justify-content:space-between; align-items:center; background:var(--bg-main); padding:8px 10px; border-radius:8px; margin-bottom:6px; border:1px solid var(--border);">
        <span>${i.name} (₹${i.price})</span>
        <div style="display:flex; gap:6px; align-items:center;">
          <button class="btn" style="padding:2px 6px; font-size:10px;" onclick="changePosCartQty('${i.id}', -1)">-</button>
          <span style="font-weight:bold; font-size:12px;">${i.qty}</span>
          <button class="btn" style="padding:2px 6px; font-size:10px;" onclick="changePosCartQty('${i.id}', 1)">+</button>
          <strong style="color:var(--accent); margin-left:6px;">₹${i.price * i.qty}</strong>
        </div>
      </div>
    `,
    )
    .join("");

  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText =
      "🛒 Combined Checkout & Pro Batch Routing";
  }

  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="margin-bottom:14px;">
        <h4 style="color:var(--accent); font-size:12.5px; margin:0 0 8px 0;">📦 1. Order Cart Summary</h4>
        <div style="max-height:140px; overflow-y:auto; margin-bottom:8px;">${cartItemsHtml}</div>
        <div style="display:flex; justify-content:space-between; font-size:15px; font-weight:800; color:var(--accent); border-top:1px solid var(--border); padding-top:6px;">
          <span>Total:</span>
          <span>₹${totalAmount}</span>
        </div>
      </div>

      <div style="background:var(--surface-hover); padding:14px; border-radius:12px; border:1.5px solid var(--border); margin-bottom:14px;">
        <h4 style="color:var(--accent); font-size:12.5px; margin:0 0 10px 0;">🚀 2. Pro Batch Auto-Routing</h4>
        <div style="margin-bottom:10px;">
          <label style="font-size:10.5px; color:var(--text-muted); display:block; margin-bottom:3px;">Assigned Delivery Batch (Auto-Calculated) *</label>
          <select id="popup-target-batch" style="padding:9px; width:100%; font-weight:bold; color:var(--accent);">
            <option value="Morning Batch" ${defaultBatch.includes("Morning") ? "selected" : ""}>☀️ Morning Batch</option>
            <option value="Noon Batch" ${defaultBatch.includes("Noon") ? "selected" : ""}>🌤️ Noon Batch</option>
            <option value="Evening Batch" ${defaultBatch.includes("Evening") ? "selected" : ""}>🌇 Evening Batch</option>
            <option value="Night Batch" ${defaultBatch.includes("Night") ? "selected" : ""}>🌙 Night Batch</option>
          </select>
        </div>

        <h4 style="color:var(--accent); font-size:12.5px; margin:12px 0 10px 0;">📝 3. Customer Details & Payment</h4>
        <div style="margin-bottom:8px;">
          <label style="font-size:10.5px; color:var(--text-muted); display:block; margin-bottom:3px;">Customer / Company Name *</label>
          <input type="text" id="popup-cust-name" placeholder="Enter Name" value="${posSavedHeader ? posSavedHeader.name : ""}" />
        </div>
        <div style="margin-bottom:8px;">
          <label style="font-size:10.5px; color:var(--text-muted); display:block; margin-bottom:3px;">Building / Location *</label>
          <input type="text" id="popup-cust-building" list="pos-buildings-datalist" placeholder="Select Building" value="${posSavedHeader ? posSavedHeader.building : ""}" />
          <datalist id="pos-buildings-datalist"></datalist>
        </div>
        <div style="margin-bottom:8px;">
          <label style="font-size:10.5px; color:var(--text-muted); display:block; margin-bottom:3px;">WhatsApp Number *</label>
          <input type="text" id="popup-cust-phone" placeholder="10-digit WhatsApp No" value="${posSavedHeader ? posSavedHeader.phone : ""}" />
        </div>
        <div style="margin-bottom:10px;">
          <label style="font-size:10.5px; color:var(--text-muted); display:block; margin-bottom:3px;">Payment Mode *</label>
          <select id="popup-payment-mode" style="padding:9px; width:100%;" onchange="toggleCollectorField(this.value)">
            <option value="UPI">📱 UPI / Online</option>
            <option value="Cash">💵 Cash</option>
            <option value="Cash on Delivery">📦 Cash on Delivery (COD)</option>
          </select>
        </div>

        <div id="collector-container" style="margin-bottom:10px; display:none;">
          <label style="font-size:10.5px; color:var(--text-muted); display:block; margin-bottom:3px;">Cash Collector / Staff Name *</label>
          <select id="popup-cash-collector" style="padding:9px; width:100%;">
            ${getStaffList()
              .filter((s) => s.canCollectCash)
              .map(
                (s) =>
                  `<option value="${s.name}">${s.name} (${s.role})</option>`,
              )
              .join("")}
          </select>
        </div>
      </div>

      <div style="display:flex; gap:10px; flex-wrap:wrap;">
        <button class="btn" style="flex:1; background:#34d399; color:#060913; padding:11px;" onclick="executeCheckoutWithBatch()">
          ✅ Confirm & Generate Bill 🚀
        </button>
      </div>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";

  const datalist = document.getElementById("pos-buildings-datalist");
  if (datalist && registeredBuildings.length) {
    datalist.innerHTML = registeredBuildings
      .map((b) => `<option value="${b.name}">${b.area || ""}</option>`)
      .join("");
  }
}

function executeCheckoutWithBatch() {
  const name = document.getElementById("popup-cust-name")?.value.trim();
  const building = document.getElementById("popup-cust-building")?.value.trim();
  const phone = document.getElementById("popup-cust-phone")?.value.trim();
  const paymentMode =
    document.getElementById("popup-payment-mode")?.value || "UPI";
  const cashCollector =
    document.getElementById("popup-cash-collector")?.value || "Admin";
  const targetBatch =
    document.getElementById("popup-target-batch")?.value || "Morning Batch";

  if (!name || !building || !phone) {
    showToast(
      "Please fill in Customer Name, Building, and WhatsApp No!",
      "danger",
    );
    return;
  }

  const bObj = registeredBuildings.find((x) => x.name === building);
  let batchConfig = bObj?.batches?.find((b) => b.title === targetBatch) || {};
  const deliveryCharges = Number(batchConfig.deliveryCharges) || 0;
  const deliveryTime = batchConfig.deliveryTime || "N/A";

  posSavedHeader = {
    name,
    building,
    phone,
    paymentMode,
    cashCollector,
    targetBatch,
    deliveryTime,
    deliveryCharges,
  };

  closeDetailModal();
  checkoutPosOrderAndThermalPrint();
}

function setPosCatFilter(cat, btn) {
  posCategoryFilter = cat;
  btn.parentElement
    .querySelectorAll(".filter-btn")
    .forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  renderPosOrderProducts();
}

function setPosDietFilter(diet, btn) {
  posDietaryFilter = diet;
  btn.parentElement
    .querySelectorAll(".filter-btn")
    .forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  renderPosOrderProducts();
}

function renderPosOrderProducts() {
  const grid = document.getElementById("pos-product-grid");
  if (!grid) return;

  let filtered = masterCatalog.filter((p) => {
    const pCat = (p.type || p.category || "snacks").toLowerCase();
    const pDiet = (p.dietary || "veg").toLowerCase();
    if (posCategoryFilter !== "all" && pCat !== posCategoryFilter) return false;
    if (posDietaryFilter !== "all" && pDiet !== posDietaryFilter) return false;
    return true;
  });

  if (!filtered.length) {
    grid.innerHTML = `<div style="grid-column: 1 / -1; text-align:center; color:var(--text-muted); padding:25px;">No products match the selected filter.</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((p) => {
      const img = p.image || "floting_icon.png";
      const inCart = posCart.find((c) => c.id === p.id);
      const qty = inCart ? inCart.qty : 0;
      const dietIcon =
        (p.dietary || "veg").toLowerCase() === "nonveg" ? "🍗" : "🌱";

      return `
        <div class="pos-prod-card" style="display:flex; flex-direction:column; justify-content:space-between; height:185px;">
          <div onclick="addProductToPosCart('${p.id}')" style="cursor:pointer;">
            <img src="${img}" alt="${p.name}" onerror="this.src='floting_icon.png'" />
            <div style="font-weight:700; font-size:12px; color:var(--text-main); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
              ${dietIcon} ${p.name}
            </div>
            <div style="color:var(--accent); font-weight:800; font-size:12.5px; margin-top:2px;">
              ₹${p.price}
            </div>
          </div>

          <div style="display:flex; justify-content:center; align-items:center; gap:6px; margin-top:4px; background:var(--bg-main); padding:4px; border-radius:8px; border:1px solid var(--border);">
            <button class="btn" style="padding:2px 8px; font-size:11px; background:#f87171; color:#fff;" onclick="changePosCartQty('${p.id}', -1)">-</button>
            <span style="font-weight:800; font-size:12px; color:var(--text-main); min-width:16px; text-align:center;">${qty}</span>
            <button class="btn" style="padding:2px 8px; font-size:11px; background:#34d399; color:#060913;" onclick="addProductToPosCart('${p.id}')">+</button>
          </div>
        </div>
      `;
    })
    .join("");
}

function addProductToPosCart(prodId) {
  const prod = masterCatalog.find((p) => p.id === prodId);
  if (!prod) return;

  const existing = posCart.find((item) => item.id === prodId);
  if (existing) {
    existing.qty += 1;
  } else {
    posCart.push({
      id: prod.id,
      name: prod.name,
      price: Number(prod.price) || 0,
      image: prod.image || "floting_icon.png",
      qty: 1,
    });
  }
  renderPosCartUI();
  renderPosOrderProducts();
  updateStickyCartBar();
}

function changePosCartQty(prodId, delta) {
  const idx = posCart.findIndex((i) => i.id === prodId);
  if (idx === -1) return;

  posCart[idx].qty += delta;
  if (posCart[idx].qty <= 0) {
    posCart.splice(idx, 1);
  }

  renderPosCartUI();
  renderPosOrderProducts();
  updateStickyCartBar();
}

function clearPosCart() {
  posCart = [];
  renderPosCartUI();
  renderPosOrderProducts();
  updateStickyCartBar();
}

function updateStickyCartBar() {
  const countEl = document.getElementById("sticky-cart-count");
  const totalEl = document.getElementById("sticky-cart-total");
  if (!countEl || !totalEl) return;

  const totalItems = posCart.reduce((sum, item) => sum + item.qty, 0);
  const totalAmount = posCart.reduce(
    (sum, item) => sum + item.price * item.qty,
    0,
  );

  countEl.innerText = totalItems + (totalItems === 1 ? " Item" : " Items");
  totalEl.innerText = "₹" + totalAmount;
}

function renderPosCartUI() {
  const listEl = document.getElementById("pos-cart-items");
  const totalEl = document.getElementById("pos-cart-total");
  if (!listEl || !totalEl) return;

  let grandTotal = 0;
  listEl.innerHTML = posCart
    .map((item) => {
      const sub = item.price * item.qty;
      grandTotal += sub;
      return `
        <div style="display:flex; justify-content:space-between; align-items:center; background:var(--bg-main); padding:8px 10px; border-radius:10px; border:1px solid var(--border);">
          <div style="display:flex; align-items:center; gap:8px;">
            <img src="${item.image}" style="width:32px; height:32px; border-radius:6px; object-fit:cover;" onerror="this.src='floting_icon.png'" />
            <div>
              <div style="font-weight:700; font-size:12px;">${item.name}</div>
              <div style="font-size:11px; color:var(--text-muted);">₹${item.price} × ${item.qty} = <strong style="color:var(--accent);">₹${sub}</strong></div>
            </div>
          </div>
          <div style="display:flex; gap:5px; align-items:center;">
            <button class="btn" style="padding:3px 8px; font-size:11px;" onclick="changePosCartQty('${item.id}', -1)">-</button>
            <span style="font-weight:800; font-size:12px; min-width:18px; text-align:center;">${item.qty}</span>
            <button class="btn" style="padding:3px 8px; font-size:11px;" onclick="changePosCartQty('${item.id}', 1)">+</button>
          </div>
        </div>
      `;
    })
    .join("");

  totalEl.innerText = "₹" + grandTotal.toLocaleString("en-IN");
}

// Replace renderActiveDeliveries() in 3-pos-master.js:
function renderActiveDeliveries() {
  const tbody = document.getElementById("active-deliveries-tbody");
  if (!tbody) return;

  const todaysOrders = getSharedOrdersCache().filter((o) => isOrderToday(o));

  if (todaysOrders.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:var(--text-muted);">No active deliveries found for today yet.</td></tr>`;
    return;
  }

  let html = "";
  todaysOrders.forEach((ord) => {
    const custName = (ord.guestName || ord.customer_name || "Customer").replace(
      /'/g,
      "\\'",
    );
    const bldgName = (
      ord.buildingName ||
      ord.building_name ||
      "Office"
    ).replace(/'/g, "\\'");
    const phone = ord.phone || "";
    const itemsStr = Array.isArray(ord.items_json)
      ? ord.items_json.map((i) => `${i.name} (x${i.qty})`).join(", ")
      : "Standard Order";
    const payStatus = ord.payment_status || "Paid";
    const kStage = String(ord.kitchen_status || "PREPARATION").toUpperCase();

    let deliveryStageBtn = "";
    if (kStage === "PREPARATION") {
      deliveryStageBtn = `<button class="btn" style="background:#f59e0b; color:#060913; padding:6px 10px; font-size:11px;" onclick="cycleOrderKitchenStatus('${ord.id}', 'PREPARED')">🔥 Mark Ready</button>`;
    } else if (kStage === "PREPARED") {
      deliveryStageBtn = `<button class="btn" style="background:#38bdf8; color:#060913; padding:6px 10px; font-size:11px;" onclick="cycleOrderKitchenStatus('${ord.id}', 'DISPATCHED')">🚚 Start Delivery</button>`;
    } else if (kStage === "DISPATCHED") {
      deliveryStageBtn = `<button class="btn" style="background:#34d399; color:#060913; padding:6px 10px; font-size:11px;" onclick="cycleOrderKitchenStatus('${ord.id}', 'DELIVERED')">📦 Mark Delivered ✓</button>`;
    } else {
      deliveryStageBtn = `<span class="pill active">📦 DELIVERED ✓</span>`;
    }

    html += `
      <tr>
        <td>
          <strong>${custName}</strong><br>
          <span style="color:var(--accent); font-size:11px;">🏢 ${bldgName} | 📞 ${phone || "N/A"}</span><br>
          <span style="font-size:10px; color:var(--text-muted);">${ord.batch_name || "Batch"}</span>
        </td>
        <td style="font-size:11.5px; white-space:normal;">${itemsStr}</td>
        <td>
          <span class="pill active" style="margin-bottom:4px;">${payStatus}</span><br>
          <small style="color:var(--text-muted); font-size:10px;">Stage: ${kStage}</small>
        </td>
        <td>
          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
            ${deliveryStageBtn}
            <button class="btn" style="background:var(--surface-hover); color:var(--accent); border:1px solid var(--border); padding:6px 10px; font-size:11px;"
                    onclick="bookNextBatchForCustomer('${custName}', '${bldgName}', '${phone}')">
              🔄 Book Next Batch ➔
            </button>
          </div>
        </td>
      </tr>`;
  });
  tbody.innerHTML = html;
}
function getNextValidBatchForBuilding(buildingName) {
  const b = registeredBuildings.find((x) => x.name === buildingName);
  if (!b || !b.batches || b.batches.length === 0) {
    return {
      title: "Morning Batch",
      deliveryTime: "08:00",
      deliveryCharges: 0,
      isTomorrow: false,
    };
  }

  const now = new Date();
  const currentMins = now.getHours() * 60 + now.getMinutes();

  const sorted = [...b.batches].sort((a, b) => {
    const toMins = (t) => {
      if (!t || !t.includes(":")) return 9999;
      const [h, m] = t.split(":");
      return Number(h) * 60 + Number(m);
    };
    return toMins(a.closedTime) - toMins(b.closedTime);
  });

  for (let bat of sorted) {
    if (!bat.closedTime || !bat.closedTime.includes(":")) continue;
    const [h, m] = bat.closedTime.split(":");
    const closeMins = Number(h) * 60 + Number(m);

    if (closeMins > currentMins) {
      return {
        title: bat.title,
        deliveryTime: bat.deliveryTime || "N/A",
        deliveryCharges: Number(bat.deliveryCharges) || 0,
        isTomorrow: false,
      };
    }
  }

  return {
    title: sorted[0].title,
    deliveryTime: sorted[0].deliveryTime || "N/A",
    deliveryCharges: Number(sorted[0].deliveryCharges) || 0,
    isTomorrow: true,
  };
}

function bookNextBatchForCustomer(name, building, phone) {
  const targetBatchObj = getNextValidBatchForBuilding(building);
  let batchLabel = targetBatchObj.title;
  if (targetBatchObj.isTomorrow) batchLabel += " (Tomorrow)";

  posSavedHeader = { name, building, phone, targetBatch: batchLabel };

  const banner = document.getElementById("pos-active-header-banner");
  if (banner) {
    banner.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <div>👤 <strong style="color:var(--text-main); font-size:15px;">${name}</strong> <br> 🏢 <span style="color:var(--text-muted); font-size:12px;">${building}</span></div>
        <div style="text-align:right;">
          <span style="font-size:10px; color:var(--text-muted); display:block;">Target Batch:</span>
          <span class="pill" style="background:#34d399; color:#060913; font-size:12px; font-weight:800;">🚀 ${batchLabel}</span>
        </div>
      </div>
    `;
  }

  showToast(`Auto-routing ${name} to ${batchLabel}...`);
  const orderBtn = document.querySelector(
    "#pos-main-subtabs .filter-btn:nth-child(2)",
  );
  switchPosSub("order", orderBtn);
}

async function checkoutPosOrderAndThermalPrint() {
  if (!posSavedHeader) return;
  if (!posCart.length) {
    showToast("Please tap at least one product image!", "danger");
    return;
  }

  const totalAmount = posCart.reduce((acc, i) => acc + i.price * i.qty, 0);
  const nowIso = new Date().toISOString();
  const billNo = "POS-" + String(Date.now()).slice(-6);
  const assignedBatch = posSavedHeader.targetBatch || "Morning Batch";

  try {
    await db.collection("orders_rows").add({
      bill_no: billNo,
      guestName: posSavedHeader.name,
      customer_name: posSavedHeader.name,
      buildingName: posSavedHeader.building,
      building_name: posSavedHeader.building,
      phone: posSavedHeader.phone,
      batch_name: assignedBatch,
      items_json: posCart.map((i) => ({
        id: i.id,
        name: i.name,
        price: i.price,
        qty: i.qty,
      })),
      total_amount: totalAmount,
      payment_status:
        posSavedHeader.paymentMode === "Cash on Delivery" ? "Pending" : "Paid",
      payment_mode: posSavedHeader.paymentMode || "UPI",
      cash_collector:
        posSavedHeader.paymentMode === "Cash" ||
        posSavedHeader.paymentMode === "Cash on Delivery"
          ? posSavedHeader.cashCollector
          : "N/A",
      cash_collected_status:
        posSavedHeader.paymentMode === "Cash on Delivery"
          ? "Pending Collection"
          : "Collected",
      order_source: "POS",
      created_at: nowIso,
    });
    showToast(`Order ${billNo} saved to ${assignedBatch}!`);
    loadOrdersForHistory();
  } catch (err) {
    console.error("POS Order save error:", err);
  }

  const dateFormatted = new Date().toLocaleString("en-IN");
  let itemsRowsHtml = posCart
    .map(
      (i) => `
      <tr>
        <td style="padding:4px 0; color:#000; border-bottom:1px dashed #ccc; font-family:monospace; font-size:12px;">${i.name}</td>
        <td style="padding:4px 0; color:#000; border-bottom:1px dashed #ccc; font-family:monospace; font-size:12px; text-align:center;">${i.qty}</td>
        <td style="padding:4px 0; color:#000; border-bottom:1px dashed #ccc; font-family:monospace; font-size:12px; text-align:right;">₹${i.price * i.qty}</td>
      </tr>`,
    )
    .join("");

  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText =
      `🖨️ Thermal Bill Receipt (${billNo})`;
  }

  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div id="thermal-receipt-printable" style="background:#fff; color:#000; width:300px; margin:0 auto; padding:16px; border-radius:8px; font-family:'Courier New', monospace; box-shadow:0 4px 20px rgba(0,0,0,0.5);">
        <div style="text-align:center; border-bottom:2px dashed #000; padding-bottom:8px; margin-bottom:8px;">
          <div style="font-size:16px; font-weight:900;">TASTEA F&B HUB</div>
          <div style="font-size:11px;">Target Batch: ${assignedBatch}</div>
        </div>
        <div style="font-size:11.5px; line-height:1.4; border-bottom:1px dashed #000; padding-bottom:6px; margin-bottom:6px;">
          <div><strong>Bill No:</strong> ${billNo}</div>
          <div><strong>Date:</strong> ${dateFormatted}</div>
          <div><strong>Customer:</strong> ${posSavedHeader.name}</div>
          <div><strong>Building:</strong> ${posSavedHeader.building}</div>
          <div><strong>Batch:</strong> ${assignedBatch}</div>
          <div><strong>Payment:</strong> ${posSavedHeader.paymentMode || "UPI"}</div>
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
      <div style="display:flex; gap:10px; margin-top:16px;">
        <button class="btn" style="flex:1; background:#38bdf8; color:#060913; padding:11px;" onclick="printThermalReceiptWindow()">🖨️ Print Receipt</button>
        <button class="btn" style="flex:1; background:#10b981; color:#fff; padding:11px;" onclick="clearPosCart(); closeDetailModal();">Done ✓</button>
      </div>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";
}

function printThermalReceiptWindow() {
  const content = document.getElementById(
    "thermal-receipt-printable",
  )?.outerHTML;
  if (!content) return window.print();
  const win = window.open("", "_blank", "width=360,height=600");
  const htmlOpen = "<" + "html><" + "head><title>Thermal Receipt<" + "/title>";
  const styleBlock =
    "<style>@page { size: 80mm auto; margin: 0; } body { margin: 0; padding: 8px; background: #fff; color: #000; font-family: 'Courier New', monospace; }<" +
    "/style><" +
    "/head>";
  const bodyBlock =
    "<" +
    "body onload='window.print(); window.close();'>" +
    content +
    "<" +
    "/body><" +
    "/html>";
  win.document.write(htmlOpen + styleBlock + bodyBlock);
  win.document.close();
}

function selectCustomerForPosOrder(custId) {
  const c = cachedCustomers.find((x) => x.id === custId);
  if (!c) return;
  const name = c.customer_name || "Customer";
  const building = c.building_name || "Office";
  const phone = c.phone || "";

  const targetBatchObj =
    typeof getNextValidBatchForBuilding === "function"
      ? getNextValidBatchForBuilding(building)
      : { title: "Morning Batch", isTomorrow: false };
  let batchLabel = targetBatchObj.title || "Morning Batch";
  if (targetBatchObj.isTomorrow) batchLabel += " (Tomorrow)";

  posSavedHeader = { name, building, phone, targetBatch: batchLabel };

  const banner = document.getElementById("pos-active-header-banner");
  if (banner) {
    banner.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <div>👤 <strong style="color:var(--text-main); font-size:15px;">${name}</strong> | 📞 ${phone}<br>🏢 <span style="color:var(--accent); font-size:12px;">${building}</span></div>
        <div style="text-align:right;">
          <span style="font-size:10px; color:var(--text-muted); display:block;">Target Batch:</span>
          <span class="pill" style="background:#34d399; color:#060913; font-size:12px; font-weight:800;">🚀 ${batchLabel}</span>
        </div>
      </div>
    `;
  }

  switchTab("pos");
  const orderBtn = document.querySelector(
    "#pos-main-subtabs .filter-btn:nth-child(2)",
  );
  switchPosSub("order", orderBtn);
  showToast(`Loaded ${name} into POS Order Hub! Tap products to add.`);
}

// ================= MASTER CATALOG MANAGEMENT =================
async function loadCatalog() {
  try {
    const snap = await db.collection("menu_items_rows").get();
    masterCatalog = [];
    snap.forEach((doc) => masterCatalog.push({ id: doc.id, ...doc.data() }));
    masterCatalog.reverse();
    renderFilteredCatalogTable();
    renderPosOrderProducts();
  } catch (e) {
    console.error(e);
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
  const type = document.getElementById("new-prod-category")?.value;
  const dietary = document.getElementById("new-prod-dietary")?.value;
  const image = document.getElementById("new-prod-img")?.value.trim();
  const activeToday =
    document.getElementById("new-prod-today")?.checked ?? true;
  const activeTomorrow =
    document.getElementById("new-prod-tomorrow")?.checked ?? true;

  if (!name || !price) {
    showToast("Name and price are mandatory!", "danger");
    return;
  }
  try {
    await db.collection("menu_items_rows").add({
      name,
      price,
      type,
      dietary,
      image,
      activeToday,
      activeTomorrow,
      created_at: new Date().toISOString(),
    });
    showToast("Product added and assigned successfully!");
    toggleCollapsibleForm("catalog-form");
    document.getElementById("new-prod-name").value = "";
    document.getElementById("new-prod-price").value = "";
    if (document.getElementById("new-prod-img"))
      document.getElementById("new-prod-img").value = "";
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
  if (document.getElementById("modal-title"))
    document.getElementById("modal-title").innerText =
      `⚙️ Edit Product: ${p.name}`;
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
  if (!confirm("Delete product?")) return;
  try {
    await db.collection("menu_items_rows").doc(docId).delete();
    showToast("Product deleted successfully!");
    loadCatalog();
  } catch (e) {
    showToast("Failed to delete product.", "danger");
  }
}

// ================= BUILDINGS & BATCHES MANAGEMENT =================
function addBuildingBatchRow(bat = {}) {
  const container = document.getElementById("building-batches-list");
  if (!container) return;
  const row = document.createElement("div");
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

  const batchTitle = bat.title || bat.batchName || "";
  const closeVal = normalizeTimeInput(bat.closedTime);
  const delivVal = normalizeTimeInput(bat.deliveryTime);
  const chargeVal = bat.deliveryCharges ?? bat.deliveryCharge ?? "";

  row.innerHTML = `
    <input type="text" class="batch-title-input" placeholder="Batch Name" value="${batchTitle}" />
    <input type="time" class="batch-closed-input" title="Order Cutoff Time" value="${closeVal}" />
    <input type="time" class="batch-delivery-input" title="Delivery Time" value="${delivVal}" />
    <input type="number" class="batch-charges-input" placeholder="Delivery ₹" value="${chargeVal}" />
    <button type="button" class="btn btn-danger" style="padding:6px 10px; font-size:10px;" onclick="this.parentElement.remove()">✕</button>
  `;
  container.appendChild(row);
}

async function saveBuildingRecord() {
  const editId = document.getElementById("edit-building-id")?.value;
  const name = document.getElementById("bldg-name")?.value.trim();
  const area = document.getElementById("bldg-area")?.value.trim();
  const contact = document.getElementById("bldg-contact")?.value.trim() || "";
  const pincode = document.getElementById("bldg-pincode")?.value.trim() || "";

  if (!name || !area) {
    showToast("Building Name and Area are mandatory!", "danger");
    return;
  }

  const batchRows = document.querySelectorAll("#building-batches-list > div");
  const batches = [];
  batchRows.forEach((row) => {
    const title = row.querySelector(".batch-title-input")?.value.trim() || "";
    const closedTime = row.querySelector(".batch-closed-input")?.value || "";
    const deliveryTime =
      row.querySelector(".batch-delivery-input")?.value || "";
    const deliveryCharges =
      Number(row.querySelector(".batch-charges-input")?.value) || 0;
    if (title || closedTime || deliveryTime) {
      batches.push({
        title,
        batchName: title,
        closedTime,
        deliveryTime,
        deliveryCharges,
        deliveryCharge: deliveryCharges,
      });
    }
  });

  const payload = {
    name,
    area,
    contact,
    pincode,
    batches,
    closedTime: batches[0]?.closedTime || "",
    deliveryTime: batches[0]?.deliveryTime || "",
    deliveryCharges: batches[0]?.deliveryCharges || 0,
    updated_at: new Date().toISOString(),
  };

  try {
    if (editId) {
      await db.collection("buildings_rows").doc(editId).update(payload);
      showToast(`Building "${name}" updated in database!`);
    } else {
      payload.created_at = new Date().toISOString();
      await db.collection("buildings_rows").add(payload);
      showToast(`Building "${name}" registered in database!`);
    }

    document.getElementById("building-form")?.classList.remove("open");
    document.getElementById("building-form").style.display = "";
    clearBuildingForm();
    await loadBuildings();
  } catch (e) {
    console.error("Save building error:", e);
    showToast("Failed to save building record.", "danger");
  }
}

function clearBuildingForm() {
  if (document.getElementById("edit-building-id"))
    document.getElementById("edit-building-id").value = "";
  if (document.getElementById("bldg-name"))
    document.getElementById("bldg-name").value = "";
  if (document.getElementById("bldg-area"))
    document.getElementById("bldg-area").value = "";
  if (document.getElementById("bldg-contact"))
    document.getElementById("bldg-contact").value = "";
  if (document.getElementById("bldg-pincode"))
    document.getElementById("bldg-pincode").value = "";
  const container = document.getElementById("building-batches-list");
  if (container) container.innerHTML = "";
}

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
      } else if (b.closedTime) {
        batchesStr = `<div>Close: ${b.closedTime} | Delivery: ${b.deliveryTime || "N/A"} (₹${b.deliveryCharges || 0})</div>`;
      }

      html += `
        <tr>
          <td><strong>${b.name}</strong></td>
          <td>${b.area || "N/A"}</td>
          <td>${b.contact || "N/A"}</td>
          <td>${batchesStr}</td>
          <td>
            <button class="btn" style="padding:4px 8px; font-size:10px; background:#34d399; color:#060913;" onclick="showBuildingQRModal('${b.name}', '${b.area || ""}', '${b.floorBlock || ""}', '${b.pincode || ""}')">🖨️ QR</button>
            <button class="btn" style="padding:4px 8px; font-size:10px; background:#f59e0b; color:#060913;" onclick="openEditBuildingModal(${idx})">⚙️ Edit</button>
            <button class="btn btn-danger" style="padding:4px 8px; font-size:10px;" onclick="deleteBuildingItem('${b.id}')">🗑️ Delete</button>
          </td>
        </tr>`;
    });

    if (document.getElementById("buildings-table-body")) {
      document.getElementById("buildings-table-body").innerHTML =
        html ||
        `<tr><td colspan="5" style="text-align:center; color:var(--text-muted);">No buildings found.</td></tr>`;
    }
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

function openEditBuildingModal(index) {
  const b = registeredBuildings[index];
  if (!b) return;

  if (document.getElementById("edit-building-id"))
    document.getElementById("edit-building-id").value = b.id;
  if (document.getElementById("bldg-name"))
    document.getElementById("bldg-name").value = b.name || "";
  if (document.getElementById("bldg-area"))
    document.getElementById("bldg-area").value = b.area || "";
  if (document.getElementById("bldg-contact"))
    document.getElementById("bldg-contact").value = b.contact || "";
  if (document.getElementById("bldg-pincode"))
    document.getElementById("bldg-pincode").value = b.pincode || "";

  const container = document.getElementById("building-batches-list");
  if (container) container.innerHTML = "";

  if (Array.isArray(b.batches) && b.batches.length > 0) {
    b.batches.forEach((bat) => addBuildingBatchRow(bat));
  } else if (b.closedTime || b.deliveryTime) {
    addBuildingBatchRow({
      title: "Morning Batch",
      closedTime: b.closedTime,
      deliveryTime: b.deliveryTime,
      deliveryCharges: b.deliveryCharges,
    });
  }

  const form = document.getElementById("building-form");
  if (form) {
    form.style.display = "block";
    form.classList.add("open");
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function deleteBuildingItem(docId) {
  if (!confirm("Delete this registered building permanently?")) return;
  try {
    await db.collection("buildings_rows").doc(docId).delete();
    showToast("Building deleted from database!");
    await loadBuildings();
  } catch (e) {
    showToast("Failed to delete building.", "danger");
  }
}

function showBuildingQRModal(name, area, floorBlock = "", pincode = "") {
  if (document.getElementById("modal-title"))
    document.getElementById("modal-title").innerText = `🖨️ QR Standee: ${name}`;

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

  if (!name || !phone)
    return showToast(
      "Security Notice: Staff Name and Secret PIN/Phone are mandatory!",
      "danger",
    );

  const roleTabMap = {
    "Super Admin": ["all"],
    "POS Cashier": ["live", "pos", "crm"],
    "Delivery Executive": ["pos", "live"],
    "Kitchen Chef": ["kitchen"],
  };

  const finalTabs = roleTabMap[role] || ["pos"];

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
  if (document.getElementById("edit-staff-id"))
    document.getElementById("edit-staff-id").value = s.id;
  if (document.getElementById("new-staff-name"))
    document.getElementById("new-staff-name").value = s.name;
  if (document.getElementById("new-staff-phone"))
    document.getElementById("new-staff-phone").value = s.phone;
  if (document.getElementById("new-staff-role"))
    document.getElementById("new-staff-role").value = s.role;
  const btn = document.getElementById("save-staff-btn");
  if (btn) btn.innerText = `💾 Update Profile (${s.name})`;
}

function resetStaffForm() {
  if (document.getElementById("edit-staff-id"))
    document.getElementById("edit-staff-id").value = "";
  if (document.getElementById("new-staff-name"))
    document.getElementById("new-staff-name").value = "";
  if (document.getElementById("new-staff-phone"))
    document.getElementById("new-staff-phone").value = "";
  const btn = document.getElementById("save-staff-btn");
  if (btn) btn.innerText = "➕ Add Staff & Sync Collector List";
}

function deleteStaffMember(id) {
  if (
    !confirm(
      "Security Warning: Are you sure you want to revoke access and delete this staff member?",
    )
  )
    return;
  const list = getStaffList().filter((s) => s.id !== id);
  saveStaffList(list);
  renderRolesAndCashHub();
  showToast("Staff access revoked.");
}

function renderRolesAndCashHub() {
  const staffList = getStaffList();
  const currentActiveId =
    localStorage.getItem("tastea_active_staff_id") || staffList[0].id;

  const switcher = document.getElementById("active-staff-switcher");
  if (switcher) {
    switcher.innerHTML = staffList
      .map(
        (s) =>
          `<option value="${s.id}" ${s.id === currentActiveId ? "selected" : ""}>${s.name} (${s.role})</option>`,
      )
      .join("");
  }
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
            ${s.tabs.includes("all") || s.tabs.length >= 8 ? "🌟 Full Access (All Tabs)" : s.tabs.map((t) => t.toUpperCase()).join(", ")}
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
  )
    return;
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
    "pos",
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
// ============================================================================
// ADDITION TO 3-pos-master.js: BUILDING REGISTRATION REQUESTS APPROVAL
// ============================================================================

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

window.approveBuildingRegistrationRequest = async function (reqId) {
  const reqObj = window.buildingRequestsCache.find(
    (r) => String(r.id) === String(reqId),
  );
  if (!reqObj) return;

  const offerInput = document.getElementById(`bldg-req-offer-${reqId}`);
  const offerPrice = Number(offerInput ? offerInput.value : 12) || 12;

  const bName =
    reqObj.building_name ||
    reqObj.buildingName ||
    reqObj.name ||
    "Corporate Building";
  const bArea =
    reqObj.area_floor || reqObj.area || reqObj.address || "Tirunelveli";
  const fullBuildingName =
    reqObj.full_label || `${bName} (${bArea.toUpperCase()})`;

  // Populate building_prices for all catalog items so index.html unlocks immediately!
  const assignedPricesMap = { default_offer: offerPrice };
  if (Array.isArray(masterCatalog)) {
    masterCatalog.forEach((item) => {
      if (item && item.id) {
        const itemCat = String(item.type || item.category || "").toLowerCase();
        // Apply the corporate offer price to beverages/tea or discount snacks
        assignedPricesMap[item.id] =
          itemCat === "beverages"
            ? offerPrice
            : Number(item.price || offerPrice);
      }
    });
  }

  const newBuildingDoc = {
    name: fullBuildingName,
    buildingName: fullBuildingName,
    area: bArea,
    contact: reqObj.phone || reqObj.contact || "",
    status: "Approved",
    approved: true,
    building_prices: assignedPricesMap,
    offerPrices: assignedPricesMap,
    batches: [
      {
        title: "Morning Batch",
        batchName: "Morning Batch",
        openTime: "06:00",
        closedTime: "10:30",
        deliveryTime: "11:30",
        deliveryCharges: 0,
      },
      {
        title: "Evening Batch",
        batchName: "Evening Batch",
        openTime: "12:00",
        closedTime: "15:30",
        deliveryTime: "16:30",
        deliveryCharges: 0,
      },
      {
        title: "Night Batch",
        batchName: "Night Batch",
        openTime: "16:00",
        closedTime: "17:00",
        deliveryTime: "20:00",
        deliveryCharges: 0,
      },
    ],
    created_at: new Date().toISOString(),
  };

  try {
    await db.collection("buildings_rows").add(newBuildingDoc);
    await db.collection("building_requests_rows").doc(String(reqId)).delete();

    showToast(
      `Building "${fullBuildingName}" approved & unlocked with ₹${offerPrice} offer! ✅`,
    );
    await loadBuildingRequestsForAdmin();
    await loadBuildings();
    if (typeof renderUnifiedAdminSystem === "function")
      renderUnifiedAdminSystem();

    // Optional WhatsApp notification to customer that their building is unlocked
    if (reqObj.phone) {
      let cleanPh = String(reqObj.phone).replace(/\D/g, "").slice(-10);
      if (cleanPh.length === 10) {
        const msg = encodeURIComponent(
          `🎉 *TASTEA CORPORATE BUILDING APPROVED!*\n\n` +
            `Hello *${reqObj.contact_name || "Customer"}*,\n` +
            `Your building *${fullBuildingName}* has been approved by Admin with Corporate Offer Pricing!\n\n` +
            `Ordering is now unlocked on your Tastea app: https://www.tasteasnacks.in/index.html`,
        );
        window.open(`https://wa.me/91${cleanPh}?text=${msg}`, "_blank");
      }
    }
  } catch (err) {
    console.error("Error approving building:", err);
    showToast("Failed to approve building request.", "danger");
  }
};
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
    <p style="font-size:11.5px; color:var(--text-muted); margin-bottom:12px;">Review incoming office registrations, assign offer prices, and click Approve to unlock storefront ordering.</p>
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
              <div style="font-size:11px; color:var(--text-muted);">Requested by: ${contactName} | 📞 ${phone} | Team Size: ${r.team_size || 10}</div>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <label style="font-size:11px; color:var(--accent);">Offer Cup ₹:</label>
              <input type="number" id="bldg-req-offer-${safeId}" value="12" min="1" style="width:70px; padding:6px; font-weight:bold; color:var(--accent);" />
              <button class="btn" style="background:#34d399; color:#060913;" onclick="approveBuildingRegistrationRequest('${safeId}')">✅ Approve & Accept</button>
            </div>
          </div>`;
        })
        .join("")}
    </div>
  `;
}

// Hook into building load lifecycle
const origLoadBuildings = window.loadBuildings;
window.loadBuildings = async function () {
  if (typeof origLoadBuildings === "function") await origLoadBuildings();
  await loadBuildingRequestsForAdmin();
};
