// ============================================================================
// PRIORITY 4: GLOBAL CRM, PARTIAL DUE CLEARANCE & 8-TAB MASTER LEDGER
// ============================================================================

function cleanPhone10(raw) {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.length > 10) digits = digits.slice(-10);
  return digits;
}

function getCustomerOrders(c) {
  const cPhone = cleanPhone10(c.phone);
  const cName = (c.customer_name || "").trim().toLowerCase();
  return firebaseOrdersCache.filter((o) => {
    const oPhone = cleanPhone10(o.phone || o.guestPhone || "");
    const oName = (o.guestName || o.customer_name || "").trim().toLowerCase();
    if (cPhone && oPhone && cPhone === oPhone) return true;
    if (!cPhone && cName && oName === cName) return true;
    return false;
  });
}

function getCustomerTotalOrderValue(c) {
  return getCustomerOrders(c).reduce(
    (sum, o) => sum + Number(o.total_amount || 0),
    0,
  );
}

async function loadCustomersCRM() {
  try {
    const snap = await db.collection("customers_rows").get();
    cachedCustomers = [];
    snap.forEach((doc) => {
      const data = doc.data();
      cachedCustomers.push({
        id: doc.id,
        customer_name:
          data.customer_name || data.name || data.guestName || "Customer",
        building_name:
          data.company || data.building_name || data.buildingName || "Office",
        phone: data.phone || data.mobile || "",
        credit_limit:
          data.credit_limit !== undefined ? Number(data.credit_limit) : 0,
        outstanding: Number(data.outstanding || data.total_amount || 0),
        created_at: data.created_at || "",
      });
    });
    cachedCustomers.sort(
      (a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0),
    );
    applyCrmSearchAndFilters();
  } catch (e) {
    console.error(e);
  }
}

function syncCrmSearchInputs(val) {
  activeCrmSearchQuery = String(val || "")
    .toLowerCase()
    .trim();
  const gInput = document.getElementById("global-crm-search-input");
  if (gInput && gInput.value.toLowerCase().trim() !== activeCrmSearchQuery)
    gInput.value = val;
  applyCrmSearchAndFilters();
}

function syncCrmFilterSelects(mode) {
  activeCrmFilterMode = mode || "all";
  const gSel = document.getElementById("global-crm-filter-select");
  if (gSel) gSel.value = activeCrmFilterMode;
  applyCrmSearchAndFilters();
}

function applyCrmSearchAndFilters() {
  let enriched = cachedCustomers.map((c) => ({
    ...c,
    totalOrderValue: getCustomerTotalOrderValue(c),
    ordersCount: getCustomerOrders(c).length,
  }));

  let filtered = enriched.filter((c) => {
    const name = (c.customer_name || "").toLowerCase();
    const bldg = (c.building_name || "").toLowerCase();
    const phone = String(c.phone || "").toLowerCase();
    const valStr = String(c.totalOrderValue || "");
    const dueStr = String(c.outstanding || "");

    const matchesQuery =
      !activeCrmSearchQuery ||
      name.includes(activeCrmSearchQuery) ||
      bldg.includes(activeCrmSearchQuery) ||
      phone.includes(activeCrmSearchQuery) ||
      valStr.includes(activeCrmSearchQuery) ||
      dueStr.includes(activeCrmSearchQuery);

    if (!matchesQuery) return false;
    if (activeCrmFilterMode === "pending_due") {
      return Number(c.outstanding || 0) > 0;
    }
    return true;
  });

  if (activeCrmFilterMode === "order_high") {
    filtered.sort((a, b) => b.totalOrderValue - a.totalOrderValue);
  } else if (activeCrmFilterMode === "order_low") {
    filtered.sort((a, b) => a.totalOrderValue - b.totalOrderValue);
  } else if (activeCrmFilterMode === "pending_due") {
    filtered.sort(
      (a, b) => Number(b.outstanding || 0) - Number(a.outstanding || 0),
    );
  }

  renderCrmTable(filtered);
  renderPosCrmTable(filtered);
}

function renderCrmTable(list) {
  let html = "";
  list.forEach((c) => {
    const dateObj = new Date(c.created_at);
    const dateStr = isNaN(dateObj.getTime())
      ? "Today"
      : getFormattedDate(dateObj);
    const timeStr = isNaN(dateObj.getTime())
      ? "12:00 PM"
      : dateObj.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
    const totalSpent =
      c.totalOrderValue !== undefined
        ? c.totalOrderValue
        : getCustomerTotalOrderValue(c);
    const ordCount =
      c.ordersCount !== undefined ? c.ordersCount : getCustomerOrders(c).length;
    const cleanPh = cleanPhone10(c.phone);

    html += `
      <tr>
        <td>
          <strong>${c.customer_name}</strong><br>
          <span style="color:var(--accent); font-size:11.5px;">🏢 ${c.building_name} | <a href="tel:+91${cleanPh}" style="color:#38bdf8; text-decoration:underline; font-weight:bold;" title="Click to Call ${c.phone}">📞 ${c.phone || "N/A"}</a></span>
        </td>
        <td>
          📅 ${dateStr} <span style="color:var(--text-muted); font-size:11px;">(${timeStr})</span><br>
          <span style="color:#38bdf8; font-weight:800; font-size:11.5px;">🛍️ Order Value: ₹${totalSpent.toLocaleString("en-IN")} (${ordCount} orders)</span>
        </td>
        <td style="font-weight:bold; color:var(--text-main);">₹${c.credit_limit}</td>
        <td style="color:${c.outstanding > 0 ? "#f87171" : "#34d399"}; font-weight:900; font-size:14px;">₹${c.outstanding}</td>
        <td style="white-space:normal; min-width:260px;">
          <div style="display:flex; flex-wrap:wrap; gap:5px; align-items:center;">
            <button class="btn" style="padding:4px 7px; font-size:10px; background:#f59e0b; color:#060913; font-weight:800;" onclick="selectCustomerForPosOrder('${c.id}')">🛍️ POS</button>
            <button class="btn" style="padding:4px 7px; font-size:10px; background:#10b981; color:#060913;" onclick="openCrmBroadcastModal('single', '${c.id}')">💬 WA</button>
            <a href="tel:+91${cleanPh}" class="btn" style="padding:4px 7px; font-size:10px; background:#34d399; color:#060913; text-decoration:none; display:inline-block;">📞 Call</a>
            <button class="btn" style="padding:4px 7px; font-size:10px; background:#38bdf8; color:#060913;" onclick="openCustomerLedgerModal('${c.id}')">👁️ View</button>
            <button class="btn" style="padding:4px 7px; font-size:10px; background:#a855f7; color:#fff;" onclick="openEditCustomerModal('${c.id}')">⚙️ Edit</button>
            <button class="btn" style="padding:4px 7px; font-size:10px; background:#34d399; color:#060913;" onclick="clearCustomerDues('${c.id}')">💵 Clear</button>
            <button class="btn btn-danger" style="padding:4px 7px; font-size:10px;" onclick="deleteCustomerRecord('${c.id}')">🗑️ Delete</button>
          </div>
        </td>
      </tr>`;
  });

  const globalTbody = document.getElementById("global-customers-tbody");
  if (globalTbody) {
    globalTbody.innerHTML =
      html ||
      `<tr><td colspan="5" style="text-align:center; color:var(--text-muted); padding:20px;">No customers match your search or filter.</td></tr>`;
  }
}

function renderPosCrmTable(list) {
  const posTbody = document.getElementById("pos-customers-tbody");
  if (!posTbody) return;
  let html = "";
  list.forEach((c) => {
    const dateObj = new Date(c.created_at);
    const dateStr = isNaN(dateObj.getTime())
      ? "Today"
      : getFormattedDate(dateObj);
    const totalSpent =
      c.totalOrderValue !== undefined
        ? c.totalOrderValue
        : getCustomerTotalOrderValue(c);
    const cleanPh = cleanPhone10(c.phone);

    html += `
      <tr>
        <td>
          <strong>${c.customer_name}</strong><br>
          <span style="color:var(--accent); font-size:11.5px;">🏢 ${c.building_name} | <a href="tel:+91${cleanPh}" style="color:#38bdf8; text-decoration:underline; font-weight:bold;">📞 ${c.phone || "N/A"}</a></span>
        </td>
        <td>
          📅 ${dateStr}<br>
          <span style="color:#38bdf8; font-weight:800; font-size:11.5px;">🛍️ Order Value: ₹${totalSpent.toLocaleString("en-IN")}</span>
        </td>
        <td style="font-weight:bold; color:var(--text-main);">₹${c.credit_limit}</td>
        <td style="color:${c.outstanding > 0 ? "#f87171" : "#34d399"}; font-weight:900;">₹${c.outstanding}</td>
        <td>
          <button class="btn" style="padding:4px 8px; font-size:10px; background:#34d399; color:#060913; margin-right:4px;" onclick="selectCustomerForPosOrder('${c.id}')">🛍️ Use in POS</button>
          <button class="btn" style="padding:4px 8px; font-size:10px; background:#38bdf8; color:#060913;" onclick="clearCustomerDues('${c.id}')">💵 Clear Due</button>
        </td>
      </tr>`;
  });
  posTbody.innerHTML =
    html ||
    `<tr><td colspan="5" style="text-align:center; color:var(--text-muted); padding:20px;">No matching customers found.</td></tr>`;
}

function clearCustomerDues(docId) {
  const c = cachedCustomers.find((item) => item.id === docId);
  if (!c) return;
  const currentDue = Number(c.outstanding || 0);

  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText =
      `💵 Clear Customer Dues (Partial or Full): ${c.customer_name}`;
  }

  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="background:var(--surface-hover); padding:16px; border-radius:12px; border:1.5px solid var(--border); margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; margin-bottom:6px;">
          <span style="color:var(--text-muted);">Customer:</span>
          <strong>${c.customer_name} (${c.phone || "N/A"})</strong>
        </div>
        <div style="display:flex; justify-content:space-between; margin-bottom:6px;">
          <span style="color:var(--text-muted);">Building:</span>
          <strong style="color:var(--accent);">${c.building_name}</strong>
        </div>
        <div style="display:flex; justify-content:space-between; font-size:15px; border-top:1px solid var(--border); padding-top:8px; margin-top:6px;">
          <span>Current Outstanding Due:</span>
          <strong style="color:#f87171; font-size:17px;">₹${currentDue}</strong>
        </div>
      </div>

      <div style="margin-bottom:12px;">
        <label style="font-size:11.5px; color:var(--accent); font-weight:bold; display:block; margin-bottom:6px;">
          Enter Amount Received Today (Partial or Full ₹) *
        </label>
        <input
          type="number"
          id="partial-clear-input"
          value="${currentDue}"
          min="1"
          max="${currentDue}"
          oninput="updateRemainingDuePreview(${currentDue}, this.value)"
          style="font-size:16px; font-weight:900; color:#34d399;"
        />
        <div style="display:flex; gap:6px; margin-top:8px;">
          <button type="button" class="btn" style="padding:4px 10px; font-size:10.5px; background:var(--surface-hover); color:var(--text-main); border:1px solid var(--border);" onclick="document.getElementById('partial-clear-input').value=${Math.round(currentDue / 2)}; updateRemainingDuePreview(${currentDue}, ${Math.round(currentDue / 2)});">50% (₹${Math.round(currentDue / 2)})</button>
          <button type="button" class="btn" style="padding:4px 10px; font-size:10.5px; background:var(--surface-hover); color:#34d399; border:1px solid #34d399;" onclick="document.getElementById('partial-clear-input').value=${currentDue}; updateRemainingDuePreview(${currentDue}, ${currentDue});">Full Due (₹${currentDue})</button>
        </div>
      </div>

      <div style="background:var(--bg-main); padding:12px; border-radius:10px; border:1px dashed var(--border); margin-bottom:14px; display:flex; justify-content:space-between; align-items:center;">
        <span style="font-size:12px; color:var(--text-muted);">Remaining Balance Due After Payment:</span>
        <strong id="remaining-due-preview" style="font-size:16px; color:#34d399;">₹0</strong>
      </div>

      <div style="display:flex; gap:10px;">
        <button class="btn" style="flex:1; background:#34d399; color:#060913; padding:11px;" onclick="confirmPartialDueClearance('${c.id}', false)">
          ✅ Update Due Balance
        </button>
        <button class="btn" style="flex:1; background:#10b981; color:#060913; padding:11px;" onclick="confirmPartialDueClearance('${c.id}', true)">
          💬 Update & Send WhatsApp Receipt
        </button>
      </div>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";
}

function updateRemainingDuePreview(currentDue, val) {
  const entered = Number(val || 0);
  const rem = Math.max(0, currentDue - entered);
  const el = document.getElementById("remaining-due-preview");
  if (el) {
    el.innerText = "₹" + rem;
    el.style.color = rem > 0 ? "#f59e0b" : "#34d399";
  }
}

async function confirmPartialDueClearance(docId, sendWhatsApp = false) {
  const c = cachedCustomers.find((item) => item.id === docId);
  if (!c) return;
  const currentDue = Number(c.outstanding || 0);
  const clearAmt = Number(
    document.getElementById("partial-clear-input")?.value || 0,
  );

  if (clearAmt <= 0) {
    return showToast("Please enter an amount greater than ₹0!", "danger");
  }
  if (clearAmt > currentDue && currentDue > 0) {
    return showToast(
      `Amount cannot exceed current due of ₹${currentDue}!`,
      "danger",
    );
  }

  const newDue = Math.max(0, currentDue - clearAmt);

  try {
    await db.collection("customers_rows").doc(docId).update({
      outstanding: newDue,
    });
    await db.collection("due_payments_rows").add({
      customer_id: docId,
      customer_name: c.customer_name,
      phone: c.phone,
      previous_due: currentDue,
      cleared_amount: clearAmt,
      remaining_due: newDue,
      cleared_by: "Suresh Kannan (8754991879)",
      created_at: new Date().toISOString(),
    });

    showToast(
      `Cleared ₹${clearAmt} for ${c.customer_name}! Remaining Due: ₹${newDue}`,
    );
    closeDetailModal();
    await loadCustomersCRM();

    if (sendWhatsApp && c.phone) {
      let ph = cleanPhone10(c.phone);
      if (ph.length === 10) ph = "91" + ph;
      const msg =
        `*☕ TASTEA F&B - PAYMENT RECEIPT*\n` +
        `From Admin: +91 8754991879\n` +
        `--------------------------------\n` +
        `Hello *${c.customer_name}*,\n` +
        `We have received your payment of *₹${clearAmt}*.\n\n` +
        `• Previous Due: ₹${currentDue}\n` +
        `• Amount Paid: ₹${clearAmt}\n` +
        `• *Remaining Balance Due: ₹${newDue}*\n` +
        `--------------------------------\n` +
        `Thank you for choosing Tastea! 🙏`;
      window.open(
        `https://wa.me/${ph}?text=${encodeURIComponent(msg)}`,
        "_blank",
      );
    }
  } catch (e) {
    console.error(e);
    showToast("Failed to update due balance.", "danger");
  }
}

function openEditCustomerModal(docId) {
  const c = cachedCustomers.find((item) => item.id === docId);
  if (!c) return;
  if (document.getElementById("modal-title"))
    document.getElementById("modal-title").innerText =
      `⚙️ Edit Customer: ${c.customer_name}`;
  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="margin-bottom:10px;"><label style="font-size:11px; color:var(--text-muted);">Customer Name:</label><input type="text" id="edit-crm-name" value="${c.customer_name}" /></div>
      <div style="margin-bottom:10px;"><label style="font-size:11px; color:var(--text-muted);">Building / Office:</label><input type="text" id="edit-crm-building" value="${c.building_name}" /></div>
      <div style="margin-bottom:10px;"><label style="font-size:11px; color:var(--text-muted);">Phone Number:</label><input type="text" id="edit-crm-phone" value="${c.phone}" /></div>
      <div style="margin-bottom:10px;"><label style="font-size:11px; color:var(--text-muted);">Credit Limit (₹):</label><input type="number" id="edit-crm-credit" value="${c.credit_limit}" /></div>
      <div style="margin-bottom:10px;"><label style="font-size:11px; color:var(--text-muted);">Outstanding Dues (₹):</label><input type="number" id="edit-crm-outstanding" value="${c.outstanding}" /></div>
      <button class="btn" style="width:100%; padding:10px;" onclick="saveEditedCustomer('${c.id}')">Save Changes 🚀</button>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";
}

async function saveEditedCustomer(docId) {
  const customer_name = document.getElementById("edit-crm-name")?.value.trim();
  const building_name = document
    .getElementById("edit-crm-building")
    ?.value.trim();
  const phone = document.getElementById("edit-crm-phone")?.value.trim();
  const credit_limit = Number(
    document.getElementById("edit-crm-credit")?.value || 0,
  );
  const outstanding =
    Number(document.getElementById("edit-crm-outstanding")?.value) || 0;

  try {
    await db.collection("customers_rows").doc(docId).update({
      customer_name,
      building_name,
      phone,
      credit_limit,
      outstanding,
    });
    showToast("Customer updated successfully!");
    closeDetailModal();
    loadCustomersCRM();
  } catch (e) {
    showToast("Failed to update customer.", "danger");
  }
}

function openCustomerLedgerModal(docId, filterMode = "all") {
  activeModalCustomerId = docId;
  activeModalOrderFilter = filterMode;
  const c = cachedCustomers.find((item) => item.id === docId);
  if (!c) return;

  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText =
      `📊 Individual Ledger & Order History: ${c.customer_name}`;
  }

  const allCustOrders = getCustomerOrders(c).sort(
    (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0),
  );

  let paidTotal = 0;
  let creditTotal = 0;

  const isOrderCredit = (ord) => {
    const mode = String(ord.payment_mode || "").toLowerCase();
    const status = String(ord.payment_status || "").toLowerCase();
    return (
      mode.includes("later") ||
      mode.includes("credit") ||
      status === "pending" ||
      status === "unpaid"
    );
  };

  allCustOrders.forEach((ord) => {
    const amt = Number(ord.total_amount || 0);
    if (isOrderCredit(ord)) creditTotal += amt;
    else paidTotal += amt;
  });

  const filteredOrders = allCustOrders.filter((ord) => {
    if (activeModalOrderFilter === "paid") return !isOrderCredit(ord);
    if (activeModalOrderFilter === "credit") return isOrderCredit(ord);
    return true;
  });

  let ordersHtml = "";
  if (filteredOrders.length > 0) {
    filteredOrders.forEach((ord) => {
      const dObj = new Date(ord.created_at || Date.now());
      const ordDate = getFormattedDate(dObj);
      const ordTime = dObj.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      const isCred = isOrderCredit(ord);
      const itemsArr =
        Array.isArray(ord.items_json) && ord.items_json.length > 0
          ? ord.items_json
          : [{ name: "Standard Order", qty: 1, price: ord.total_amount || 0 }];

      const itemRowsHtml = itemsArr
        .map(
          (it, idx) => `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:5px 8px; background:${idx % 2 === 0 ? "var(--bg-main)" : "var(--surface-hover)"}; border-radius:6px; margin-bottom:3px; font-size:11.5px;">
              <span style="font-weight:600; color:var(--text-main);">🍲 ${it.name || "Item"}</span>
              <span style="color:var(--accent); font-weight:bold;">Qty: ${it.qty || 1} × ₹${it.price || 0} = ₹${Number(it.qty || 1) * Number(it.price || 0)}</span>
            </div>`,
        )
        .join("");

      ordersHtml += `
        <tr>
          <td style="vertical-align:top;">
            <strong>${ordDate}</strong><br>
            <span style="font-size:10.5px; color:var(--text-muted);">🕒 ${ordTime}</span><br>
            <span style="font-size:10px; color:var(--accent);">${ord.batch_name || "Batch"}</span>
          </td>
          <td style="vertical-align:top; min-width:250px; white-space:normal;">
            ${itemRowsHtml}
          </td>
          <td style="vertical-align:top; color:var(--accent); font-weight:900; font-size:13.5px;">
            ₹${ord.total_amount || 0}
          </td>
          <td style="vertical-align:top;">
            <span class="pill ${isCred ? "cancelled" : "active"}">${isCred ? "CREDIT / DUE" : "PAID"}</span><br>
            <small style="color:var(--text-muted); font-size:10px;">${ord.payment_mode || "UPI"}</small>
          </td>
        </tr>`;
    });
  } else {
    ordersHtml = `<tr><td colspan="4" style="text-align:center; color:var(--text-muted); padding:18px;">No ${activeModalOrderFilter !== "all" ? activeModalOrderFilter.toUpperCase() : ""} orders found for this customer.</td></tr>`;
  }

  const cleanPh = cleanPhone10(c.phone);

  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="background:var(--surface-hover); padding:14px 16px; border-radius:12px; border:1px solid var(--border); margin-bottom:14px; display:flex; justify-content:space-between; flex-wrap:wrap; gap:10px; align-items:center;">
        <div>
          <p style="margin:0 0 5px 0;"><strong>🏢 Building:</strong> ${c.building_name}</p>
          <p style="margin:0 0 5px 0;"><strong>📞 Phone:</strong> <a href="tel:+91${cleanPh}" style="color:#38bdf8; font-weight:bold; text-decoration:underline;">${c.phone} (Click to Call)</a></p>
          <p style="margin:0;"><strong>💳 Credit Limit:</strong> ₹${c.credit_limit} | <strong>⏳ Current Due:</strong> <span style="color:${c.outstanding > 0 ? "#f87171" : "#34d399"}; font-weight:900;">₹${c.outstanding}</span></p>
        </div>
        <div style="display:flex; gap:6px; flex-direction:column;">
          <a href="tel:+91${cleanPh}" class="btn" style="background:#34d399; color:#060913; text-decoration:none; text-align:center; padding:6px 12px; font-size:11px;">📞 Call User</a>
          <button class="btn" style="background:#38bdf8; color:#060913; padding:6px 12px; font-size:11px;" onclick="clearCustomerDues('${c.id}')">💵 Clear Due</button>
        </div>
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
        <h4 style="color:var(--accent); font-size:13px; margin:0;">📜 Order History (${filteredOrders.length} Orders)</h4>
        <div style="display:flex; gap:6px;">
          <button type="button" class="filter-btn ${activeModalOrderFilter === "all" ? "active" : ""}" style="padding:5px 12px; font-size:11px;" onclick="openCustomerLedgerModal('${c.id}', 'all')">
            🌐 All (₹${paidTotal + creditTotal})
          </button>
          <button type="button" class="filter-btn ${activeModalOrderFilter === "paid" ? "active" : ""}" style="padding:5px 12px; font-size:11px;" onclick="openCustomerLedgerModal('${c.id}', 'paid')">
            ✅ Paid (₹${paidTotal})
          </button>
          <button type="button" class="filter-btn ${activeModalOrderFilter === "credit" ? "active" : ""}" style="padding:5px 12px; font-size:11px;" onclick="openCustomerLedgerModal('${c.id}', 'credit')">
            ⏳ Credit / Pay Later (₹${creditTotal})
          </button>
        </div>
      </div>

      <div class="table-box" style="max-height:46vh; overflow-y:auto;">
        <table>
          <thead>
            <tr>
              <th>Date & Batch</th>
              <th>Ordered Items (Row-by-Row)</th>
              <th>Total</th>
              <th>Payment</th>
            </tr>
          </thead>
          <tbody>${ordersHtml}</tbody>
        </table>
      </div>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";
}

async function deleteCustomerRecord(docId) {
  if (!confirm("Are you sure you want to delete this customer record?")) return;
  try {
    await db.collection("customers_rows").doc(docId).delete();
    showToast("Customer deleted successfully!");
    loadCustomersCRM();
  } catch (e) {
    showToast("Failed to delete customer.", "danger");
  }
}
function renderFinanceInvoices() {
  const tbody = document.getElementById("finance-invoices-tbody");
  if (!tbody) return;
  let html = "";

  firebaseOrdersCache.forEach((ord) => {
    const custName = ord.guestName || ord.customer_name || "Customer";
    const bldgName = ord.buildingName || ord.building_name || "Office";
    const phone = ord.phone || "";
    const amt = Number(ord.total_amount || 0);
    const status = ord.payment_status || "Pending";
    const isPaid =
      status.toLowerCase() === "paid" || status.toLowerCase() === "completed";
    const pillClass = isPaid ? "active" : "cancelled";

    html += `
      <tr>
        <td><strong>${custName}</strong><br><span style="color:var(--accent); font-size:11px;">🏢 ${bldgName} | 📞 ${phone || "N/A"}</span></td>
        <td>Standee QR Order (${bldgName})</td>
        <td style="color:var(--accent); font-weight:bold;">₹${amt}</td>
        <td><span class="pill ${pillClass}">${status}</span></td>
        <td>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button class="btn" style="padding:4px 8px; font-size:10px; background:#10b981; color:#060913;" onclick="sendInvoiceWhatsAppReminder('${custName.replace(/'/g, "\\'")}', '${bldgName.replace(/'/g, "\\'")}', '${phone}', ${amt}, 'Order')">💬 WA Reminder</button>
            ${!isPaid && ord.id ? `<button class="btn" style="padding:4px 8px; font-size:10px; background:#34d399; color:#060913;" onclick="markLedgerOrderPaid('${ord.id}')">💵 Mark Paid</button>` : ""}
          </div>
        </td>
      </tr>
    `;
  });

  let subs = getSubs();
  subs.forEach((s) => {
    const custName = (s.name || "Subscriber").replace(/'/g, "\\'");
    html += `
      <tr>
        <td><strong>${s.name}</strong><br><span style="color:var(--accent); font-size:11px;">📞 ${s.phone || "N/A"}</span></td>
        <td>${s.planName || "Subscription"} (${s.frequency || s.period || "Cycle"})</td>
        <td style="color:var(--accent); font-weight:bold;">₹${s.price || 0}</td>
        <td><span class="pill ${s.status === "Active" ? "active" : "cancelled"}">${s.status}</span></td>
        <td>
          <button class="btn" style="padding:4px 8px; font-size:10px; background:#10b981; color:#060913;" onclick="sendInvoiceWhatsAppReminder('${custName}', '${custName}', '${s.phone || ""}', ${Number(s.price || 0)}, 'Subscription')">💬 WA Reminder</button>
        </td>
      </tr>
    `;
  });

  tbody.innerHTML =
    html ||
    `<tr><td colspan="5" style="text-align:center; color:var(--text-muted);">No invoices generated.</td></tr>`;
}

window.sendInvoiceWhatsAppReminder = function (
  name,
  building,
  phone,
  amount,
  typeLabel,
) {
  let cleanPh = cleanPhone10(phone);
  if (cleanPh.length !== 10) {
    return showToast("Customer 10-digit WhatsApp number is missing!", "danger");
  }
  const msg =
    `*☕ TASTEA F&B - ${typeLabel.toUpperCase()} INVOICE REMINDER*\n` +
    `--------------------------------\n` +
    `Hello *${name}* (${building}),\n` +
    `This is a gentle reminder regarding your ${typeLabel.toLowerCase()} invoice of *₹${Number(amount).toLocaleString("en-IN")}*.\n\n` +
    `Kindly let us know once settled. Thank you for choosing Tastea! 🙏`;
  window.open(
    `https://wa.me/91${cleanPh}?text=${encodeURIComponent(msg)}`,
    "_blank",
  );
};
// ================= INVOICES, DASHBOARD METRICS & 8-TAB MASTER LEDGER =================
function renderDashboards() {
  let totalRev = 0;
  let collectedRev = 0;
  let pendingRev = 0;

  if (Array.isArray(firebaseOrdersCache)) {
    firebaseOrdersCache.forEach((o) => {
      const amt = Number(o.total_amount || 0);
      totalRev += amt;
      const st = (o.payment_status || "Pending").toLowerCase();
      if (st === "paid" || st === "completed") {
        collectedRev += amt;
      } else {
        pendingRev += amt;
      }
    });
  }

  const allSubs = typeof getSubs === "function" ? getSubs() : [];
  const activeSubsCount = allSubs.filter((s) => s.status === "Active").length;

  allSubs.forEach((s) => {
    const subAmt = Number(s.price || 0);
    totalRev += subAmt;
    if (s.status === "Active") {
      collectedRev += subAmt;
    } else {
      pendingRev += subAmt;
    }
  });

  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.innerText = val;
  };

  setTxt("stat-total-rev", "₹" + totalRev.toLocaleString("en-IN"));
  setTxt("stat-received", "₹" + collectedRev.toLocaleString("en-IN"));
  setTxt("stat-receivables", "₹" + pendingRev.toLocaleString("en-IN"));
  setTxt("stat-active-count", activeSubsCount);
}

function setLedgerFilter(filterType, btn) {
  currentLedgerFilter = filterType;
  const bar = document.getElementById("ledger-subtabs-bar");
  if (bar) {
    bar
      .querySelectorAll(".filter-btn")
      .forEach((b) => b.classList.remove("active"));
  }
  if (btn) {
    btn.classList.add("active");
  } else if (bar) {
    const matchBtn = bar.querySelector(
      `.filter-btn[data-lsub="${filterType}"]`,
    );
    if (matchBtn) matchBtn.classList.add("active");
  }
  renderMasterLedger();
}

function renderMasterLedger() {
  const tbody = document.getElementById("master-ledger-tbody");
  const thead = document.getElementById("master-ledger-thead");
  if (!tbody) return;

  const q = (document.getElementById("ledger-search-input")?.value || "")
    .toLowerCase()
    .trim();

  let matchCount = 0;
  let grossVol = 0;
  let settledVol = 0;
  let dueVol = 0;

  if (currentLedgerFilter === "bldg_summary") {
    if (thead) {
      thead.innerHTML =
        "<tr>" +
        "<th>Building / Corporate Campus</th>" +
        "<th>Total Orders</th>" +
        "<th>Gross Billed Volume</th>" +
        "<th>Collected / Paid</th>" +
        "<th>Pending Order Dues</th>" +
        "<th>Action</th>" +
        "</tr>";
    }

    // STRICT FIX: Build map ONLY from officially registered buildings in buildings_rows
    let bMap = {};
    const regLookup = {};
    registeredBuildings.forEach((rb) => {
      const cleanName = (rb.name || "").trim();
      if (!cleanName) return;
      if (q && !cleanName.toLowerCase().includes(q)) return;
      bMap[cleanName] = { orders: 0, total: 0, paid: 0, due: 0 };
      regLookup[cleanName.toLowerCase()] = cleanName;
    });

    firebaseOrdersCache.forEach((o) => {
      const rawBName = (o.buildingName || o.building_name || "").trim();
      const canonicalName = regLookup[rawBName.toLowerCase()];
      // Ignore unregistered fallback strings such as "Main Office"
      if (!canonicalName || !bMap[canonicalName]) return;

      const amt = Number(o.total_amount || 0);
      const st = (o.payment_status || "Pending").toLowerCase();
      const isPaid = st === "paid" || st === "completed";

      bMap[canonicalName].orders += 1;
      bMap[canonicalName].total += amt;
      if (isPaid) bMap[canonicalName].paid += amt;
      else bMap[canonicalName].due += amt;
    });

    const entries = Object.entries(bMap).sort(
      (a, b) => b[1].total - a[1].total,
    );
    let bHtml = "";
    entries.forEach(([bName, data]) => {
      matchCount += 1;
      grossVol += data.total;
      settledVol += data.paid;
      dueVol += data.due;
      const safeBName = bName.replace(/'/g, "\\'");

      bHtml +=
        "<tr>" +
        "<td><strong>🏢 " +
        bName +
        "</strong></td>" +
        "<td>" +
        data.orders +
        " Orders</td>" +
        '<td style="color:var(--accent); font-weight:bold;">₹' +
        data.total.toLocaleString("en-IN") +
        "</td>" +
        '<td style="color:#34d399; font-weight:bold;">₹' +
        data.paid.toLocaleString("en-IN") +
        "</td>" +
        '<td style="color:' +
        (data.due > 0 ? "#f87171" : "var(--text-muted)") +
        '; font-weight:bold;">₹' +
        data.due.toLocaleString("en-IN") +
        "</td>" +
        "<td>" +
        '<button class="btn" style="padding:4px 10px; font-size:10.5px; background:#38bdf8; color:#060913;" onclick="document.getElementById(\'ledger-search-input\').value=\'' +
        safeBName +
        "'; setLedgerFilter('all');\">" +
        "🔍 View Building Transactions</button>" +
        "</td>" +
        "</tr>";
    });

    tbody.innerHTML =
      bHtml ||
      '<tr><td colspan="6" style="text-align:center; color:var(--text-muted);">No registered building records match your search.</td></tr>';
  } else {
    if (thead) {
      thead.innerHTML =
        "<tr>" +
        "<th>Bill ID & Date</th>" +
        "<th>Channel & Batch</th>" +
        "<th>Customer / Company & Building</th>" +
        "<th>Detailed Items / Plan Breakdown</th>" +
        "<th>Amount</th>" +
        "<th>Payment Mode & Collector</th>" +
        "<th>Status / Action</th>" +
        "</tr>";
    }

    let rows = [];

    firebaseOrdersCache.forEach((ord) => {
      const isPos = ord.order_source === "POS";
      const typeKey = isPos ? "pos" : "scheduled";
      const st = (ord.payment_status || "Pending").toLowerCase();
      const isPaid = st === "paid" || st === "completed";
      const mode = ord.payment_mode || "UPI";
      const isCashOrCod =
        mode.toLowerCase().includes("cash") ||
        mode.toLowerCase().includes("cod");

      if (currentLedgerFilter === "collected" && !isPaid) return;
      if (currentLedgerFilter === "pending" && isPaid) return;
      if (currentLedgerFilter === "scheduled" && typeKey !== "scheduled")
        return;
      if (currentLedgerFilter === "pos" && typeKey !== "pos") return;
      if (currentLedgerFilter === "subscription") return;
      if (currentLedgerFilter === "cash_cod" && !isCashOrCod) return;

      const billId =
        ord.bill_no ||
        "#" +
          String(ord.id || "")
            .slice(-6)
            .toUpperCase();
      const custName = ord.guestName || ord.customer_name || "Customer";
      const bldgName = ord.buildingName || ord.building_name || "Office";
      const deskTag = ord.floorBlock ? " (" + ord.floorBlock + ")" : "";
      const itemsStr = Array.isArray(ord.items_json)
        ? ord.items_json
            .map((i) => i.name + " ×" + i.qty + " (₹" + i.price * i.qty + ")")
            .join(", ")
        : "Standard Items";
      const collector =
        ord.cash_collector && ord.cash_collector !== "N/A"
          ? "👤 " + ord.cash_collector
          : "Digital / Auto";
      const amt = Number(ord.total_amount || 0);
      const dateObj = new Date(ord.created_at || Date.now());

      const searchBlob = (
        billId +
        " " +
        custName +
        " " +
        bldgName +
        " " +
        itemsStr +
        " " +
        mode +
        " " +
        collector
      ).toLowerCase();
      if (q && !searchBlob.includes(q)) return;

      matchCount += 1;
      grossVol += amt;
      if (isPaid) settledVol += amt;
      else dueVol += amt;

      const markPaidBtn =
        !isPaid && ord.id
          ? '<br><button class="btn" style="margin-top:4px; padding:3px 8px; font-size:10px; background:#34d399; color:#060913;" onclick="markLedgerOrderPaid(\'' +
            ord.id +
            "')\">💵 Mark Paid</button>"
          : "";

      const thermalBtn =
        '<br><button class="btn" style="margin-top:4px; padding:3px 8px; font-size:10px; background:#38bdf8; color:#060913;" onclick="openUniversalThermalBillModal(\'' +
        (ord.id || "") +
        "')\">🖨️ Thermal</button>";

      rows.push({
        sortTime: dateObj.getTime(),
        html:
          "<tr>" +
          "<td><strong>" +
          billId +
          '</strong><br><small style="color:var(--text-muted);">' +
          getFormattedDate(dateObj) +
          " " +
          dateObj.toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }) +
          "</small></td>" +
          '<td><span class="pill" style="background:' +
          (isPos ? "#38bdf820" : "#34d39920") +
          "; color:" +
          (isPos ? "#38bdf8" : "#34d399") +
          ';">' +
          (isPos ? "🛍️ POS Walk-in" : "📦 QR Scheduled") +
          '</span><br><small style="color:var(--accent); font-weight:bold;">' +
          (ord.batch_name || "Morning Batch") +
          "</small></td>" +
          "<td><strong>" +
          custName +
          '</strong><br><small style="color:var(--text-muted);">🏢 ' +
          bldgName +
          deskTag +
          " | 📞 " +
          (ord.phone || "N/A") +
          "</small></td>" +
          '<td style="max-width:280px; white-space:normal; font-size:11.5px;">' +
          itemsStr +
          "</td>" +
          '<td style="color:var(--accent); font-weight:800; font-size:14px;">₹' +
          amt.toLocaleString("en-IN") +
          "</td>" +
          "<td><strong>" +
          mode +
          '</strong><br><small style="color:var(--text-muted);">' +
          collector +
          "</small></td>" +
          '<td><span class="pill ' +
          (isPaid ? "active" : "cancelled") +
          '">' +
          (isPaid ? "PAID ✓" : "PENDING ⏳") +
          "</span>" +
          markPaidBtn +
          thermalBtn +
          "</td>" +
          "</tr>",
      });
    });

    if (
      currentLedgerFilter === "all" ||
      currentLedgerFilter === "subscription" ||
      currentLedgerFilter === "pending"
    ) {
      let subs = getSubs();
      subs.forEach((s) => {
        const isSubActive = s.status === "Active";
        if (currentLedgerFilter === "pending" && s.status !== "Pending") return;

        const amt = Number(s.price || 0);
        const dateObj = new Date(s.createdAt || Date.now());
        const subDetails =
          (s.planName || "Corporate Plan") +
          " — ☀️ M:" +
          (s.morningQty || 0) +
          ", 🌤️ N:" +
          (s.noonQty || 0) +
          ", 🌇 E:" +
          (s.eveningQty || 0) +
          ", 🌙 Nt:" +
          (s.nightQty || 0) +
          " (" +
          (s.complimentaryStatus || "Standard") +
          ")";
        const searchBlob = (
          s.id +
          " " +
          s.name +
          " " +
          s.phone +
          " " +
          subDetails
        ).toLowerCase();
        if (q && !searchBlob.includes(q)) return;

        matchCount += 1;
        grossVol += amt;
        if (isSubActive) settledVol += amt;
        else dueVol += amt;

        const thermalBtn =
          '<br><button class="btn" style="margin-top:4px; padding:3px 8px; font-size:10px; background:#38bdf8; color:#060913;" onclick="openUniversalThermalBillModal(\'' +
          (s.id || "") +
          "')\">🖨️ Thermal</button>";

        rows.push({
          sortTime: dateObj.getTime(),
          html:
            "<tr>" +
            "<td><strong>#" +
            String(s.id).slice(-6).toUpperCase() +
            '</strong><br><small style="color:var(--text-muted);">' +
            getFormattedDate(dateObj) +
            "</small></td>" +
            '<td><span class="pill" style="background:#f59e0b20; color:#f59e0b;">📋 Subscription</span><br><small style="color:var(--accent);">' +
            (Array.isArray(s.operatingDays)
              ? s.operatingDays.join(",")
              : s.period || "Mon-Sat") +
            "</small></td>" +
            "<td><strong>" +
            s.name +
            '</strong><br><small style="color:var(--text-muted);">📞 ' +
            (s.phone || "N/A") +
            "</small></td>" +
            '<td style="max-width:280px; white-space:normal; font-size:11.5px;">' +
            subDetails +
            "</td>" +
            '<td style="color:#38bdf8; font-weight:800; font-size:14px;">₹' +
            amt.toLocaleString("en-IN") +
            "</td>" +
            '<td><strong>Recurring Cycle</strong><br><small style="color:var(--text-muted);">B2B Invoice</small></td>' +
            '<td><span class="pill ' +
            (isSubActive ? "active" : "cancelled") +
            '">' +
            s.status +
            '</span><br><button class="btn" style="margin-top:4px; padding:3px 8px; font-size:10px; background:#38bdf8; color:#060913;" onclick="previewThermalAndWhatsAppBill(\'' +
            s.id +
            "')\">📄 Bill</button>" +
            thermalBtn +
            "</td>" +
            "</tr>",
        });
      });
    }

    rows.sort((a, b) => b.sortTime - a.sortTime);
    tbody.innerHTML =
      rows.map((r) => r.html).join("") ||
      '<tr><td colspan="7" style="text-align:center; color:var(--text-muted); padding:24px;">No transactions found in this sub-tab.</td></tr>';
  }

  const setL = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.innerText = val;
  };
  setL("ledger-sum-count", matchCount);
  setL("ledger-sum-total", "₹" + grossVol.toLocaleString("en-IN"));
  setL("ledger-sum-paid", "₹" + settledVol.toLocaleString("en-IN"));
  setL("ledger-sum-due", "₹" + dueVol.toLocaleString("en-IN"));
}

async function markLedgerOrderPaid(orderId) {
  if (!confirm("Mark this pending order as Paid & Settled?")) return;
  try {
    await db.collection("orders_rows").doc(orderId).update({
      payment_status: "Paid",
      cash_collected_status: "Settled",
    });
    const ord = firebaseOrdersCache.find((o) => o.id === orderId);
    if (ord) {
      ord.payment_status = "Paid";
      ord.cash_collected_status = "Settled";
    }
    renderMasterLedger();
    renderDashboards();
    renderLiveOrdersTable();
    renderFinanceInvoices();
    showToast("Order marked as Paid & Settled! ✅");
  } catch (e) {
    showToast("Failed to update status.", "danger");
  }
}
