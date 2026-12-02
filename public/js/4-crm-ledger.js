// ============================================================================
// TASTEA PRO: MASTER HUB CRM & LEDGER ENGINE (SUBSCRIPTIONS + DAILY ORDERS)
// ============================================================================

window.cachedCustomers = window.cachedCustomers || [];
window.subscriptionLedgerCache = window.subscriptionLedgerCache || [];

window.ledgerViewState = window.ledgerViewState || {
  tab: "all", // "all" | "subscription" | "daily"
  duesOnly: false,
  search: "",
  selectedKey: "",
  fromDate: "",
  toDate: "",
};

window.crmViewState = window.crmViewState || {
  type: "all", // "all" | "subscription" | "hot"
  sort: "lifo", // "lifo" (Latest) | "high"
  search: "",
  expanded: {},
};

if (!window.crmViewState._userPickedSort) {
  window.crmViewState.sort = "lifo";
}

function cleanPhone10(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : "";
}

function normalizeNameKey(raw) {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
}

function isValidFullIsoDate(dStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dStr || "").trim());
  if (!m) return false;
  const yr = Number(m[1]);
  const mo = Number(m[2]);
  const dy = Number(m[3]);
  return yr >= 1900 && yr <= 2100 && mo >= 1 && mo <= 12 && dy >= 1 && dy <= 31;
}

function getSafeIsoDate(val) {
  if (!val) return new Date().toISOString().slice(0, 10);
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const d = new Date(str);
  if (isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function findMatchingSub(c) {
  const subs = Array.isArray(window.cachedSubscriptions)
    ? window.cachedSubscriptions
    : [];
  const ph = cleanPhone10(c?.phone);
  const bldg = normalizeNameKey(c?.building_name || c?.buildingName);
  const name = normalizeNameKey(c?.customer_name || c?.name);
  return (
    subs.find((s) => {
      const sPh = cleanPhone10(s.phone);
      const sBldg = normalizeNameKey(s.buildingName || s.building_name);
      const sName = normalizeNameKey(s.name);
      return (
        (ph && sPh && ph === sPh) ||
        (bldg && sBldg && bldg === sBldg) ||
        (name && sName && name === sName)
      );
    }) || null
  );
}

function detectCustomerType(c, sub = null) {
  const hasSub = Boolean(sub || findMatchingSub(c));
  const raw = String(c?.customer_type || c?.type || "").toLowerCase();
  if (hasSub || raw.includes("sub")) return "subscription";
  return "hot";
}

function getAccountKey(c) {
  const isSub = detectCustomerType(c, findMatchingSub(c)) === "subscription";
  const ph = cleanPhone10(c?.phone);
  const bldg = normalizeNameKey(c?.building_name || c?.buildingName);
  const name = normalizeNameKey(c?.customer_name || c?.name);
  if (isSub && bldg && bldg !== "OFFICE" && bldg !== "NOT SCANNED") {
    return `BLDG_${bldg}`;
  }
  if (ph) return `PH_${ph}`;
  if (bldg && bldg !== "OFFICE" && bldg !== "NOT SCANNED") {
    return `BLDG_${bldg}`;
  }
  return `NM_${name || c?.id || "CUST"}`;
}

window.getUnifiedAllOrders = function () {
  const out = [];
  const seen = new Set();

  (window.firebaseOrdersCache || []).forEach((o) => {
    const id = String(o.id || "");
    const src = String(o.order_source || "").toUpperCase();
    if (src === "SUBSCRIPTION" || src === "PARTY" || id.startsWith("SUB_")) {
      return;
    }

    const paySt = String(o.payment_status || "")
      .trim()
      .toLowerCase();
    const ordSt = String(o.status || o.kitchen_status || "")
      .trim()
      .toLowerCase();
    if (
      paySt === "initiated" ||
      paySt === "failed" ||
      paySt.includes("cancel") ||
      ordSt.includes("cancel")
    ) {
      return;
    }

    if (id) seen.add(id);
    const st = paySt || ordSt || "pending";
    const isPaid = st === "paid" || st === "completed" || st === "settled";
    out.push({
      ...o,
      id,
      _collection: "orders_rows",
      customer_name:
        o.customer_name || o.guestName || o.customerName || "Customer",
      building_name: o.building_name || o.buildingName || "Office",
      phone: cleanPhone10(o.phone || o.customer_phone || ""),
      total_amount: Number(o.total_amount ?? o.grandTotal ?? o.amount ?? 0),
      payment_status: isPaid ? "Paid" : "Pending",
      _isPaid: isPaid,
      _isParty: false,
      _isSubOrder: false,
      created_at: o.created_at || o.date || new Date().toISOString(),
    });
  });

  return out;
};
function getCustomerOrders(c) {
  const cPh = cleanPhone10(c?.phone);
  const cBldg = normalizeNameKey(c?.building_name);
  const cName = normalizeNameKey(c?.customer_name);
  const isSub = detectCustomerType(c, findMatchingSub(c)) === "subscription";

  return window.getUnifiedAllOrders().filter((o) => {
    const oPh = cleanPhone10(o.phone);
    const oBldg = normalizeNameKey(o.building_name);
    const oName = normalizeNameKey(o.customer_name);
    if (cPh && oPh) return cPh === oPh;
    return (
      (isSub && cBldg && cBldg !== "OFFICE" && oBldg === cBldg) ||
      (!cPh && cName && oName && cName === oName)
    );
  });
}

async function loadSubscriptionLedgerHistory(force = false) {
  if (
    !force &&
    Array.isArray(window.subscriptionLedgerCache) &&
    window.subscriptionLedgerCache.length > 0
  ) {
    return window.subscriptionLedgerCache;
  }
  if (typeof db === "undefined" || !db) return window.subscriptionLedgerCache;

  try {
    const snap = await db.collection("subscription_ledger_rows").get();
    const rows = [];
    snap.forEach((doc) => rows.push({ id: doc.id, ...doc.data() }));
    rows.sort(
      (a, b) =>
        new Date(b.created_at || b.period_range || 0).getTime() -
        new Date(a.created_at || a.period_range || 0).getTime(),
    );
    window.subscriptionLedgerCache = rows;
  } catch (e) {
    console.warn("Ledger load notice:", e);
  }
  return window.subscriptionLedgerCache;
}
window.loadSubscriptionLedgerHistory = loadSubscriptionLedgerHistory;

function getOrderItemsSummaryWithQty(ord) {
  const itemsArr = Array.isArray(ord?.items_json)
    ? ord.items_json
    : Array.isArray(ord?.items)
      ? ord.items
      : [];
  if (!itemsArr.length) return "Order";
  return itemsArr
    .map((i) => {
      const nm = String(i.name || i.title || "Item").trim();
      const q = Number(i.qty ?? i.quantity ?? 1);
      return `${nm} ×${q}`;
    })
    .join(", ");
}

function computeDayWiseStatement(c, fromStr = "", toStr = "") {
  const cPh = cleanPhone10(c?.phone);
  const cBldg = normalizeNameKey(c?.building_name || c?.buildingName);
  const cName = normalizeNameKey(c?.customer_name || c?.name);
  const matchedSub = findMatchingSub(c);
  const isSubAcct = detectCustomerType(c, matchedSub) === "subscription";
  const events = [];

  let hasSubCycleDebitRow = false;
  (window.subscriptionLedgerCache || []).forEach((row) => {
    const rPh = cleanPhone10(row.phone);
    const rBldg = normalizeNameKey(row.building_name || row.buildingName);
    const rName = normalizeNameKey(row.customer_name || row.name);
    const match = isSubAcct
      ? (cBldg && cBldg !== "OFFICE" && rBldg === cBldg) ||
        (cPh && rPh && cPh === rPh) ||
        (cName && rName && cName === rName)
      : (cPh && rPh && cPh === rPh) ||
        (!rPh && cName && rName && cName === rName);
    if (!match) return;

    const kindUpper = String(row.entry_kind || "").toUpperCase();
    const eventUpper = String(row.event_type || "").toUpperCase();
    const isDebitRow =
      kindUpper === "DEBIT" ||
      eventUpper === "MANUAL_DEBIT" ||
      eventUpper === "SUBSCRIPTION_CYCLE_BILLED";

    const debit = isDebitRow
      ? Number(row.debit_amount ?? row.billed_amount ?? 0)
      : 0;
    const credit = !isDebitRow
      ? Number(
          row.credit_amount !== undefined
            ? row.credit_amount
            : row.paid_amount || 0,
        )
      : 0;

    if (credit <= 0 && debit <= 0) return;
    if (debit > 0) hasSubCycleDebitRow = true;

    const isoDate = getSafeIsoDate(row.period_range || row.created_at);
    const paidDate =
      credit > 0
        ? row.payment_date
          ? getSafeIsoDate(row.payment_date)
          : isoDate
        : "";
    const dt = new Date(row.created_at || `${isoDate}T18:00:00`);

    events.push({
      id: row.id || "",
      sourceCol: "subscription_ledger_rows",
      editable: Boolean(row.id),
      entryKind: isDebitRow ? "DEBIT" : "CREDIT",
      statusTag: isDebitRow ? "DUE" : "PAID",
      date: isoDate,
      paidDate,
      timeMs: isNaN(dt.getTime()) ? 0 : dt.getTime(),
      channel: isSubAcct ? "subscription" : "daily",
      particulars:
        row.notes ||
        (debit > 0
          ? `Cycle / Bill (${isoDate})`
          : `Payment Received (${paidDate})`),
      debit,
      credit,
    });
  });

  if (isSubAcct && matchedSub && !hasSubCycleDebitRow) {
    const isPaidNow =
      String(
        matchedSub.payment_status || matchedSub.paymentStatus || "",
      ).toLowerCase() === "paid";
    const cycleAmt = Number(matchedSub.price || 0);
    if (!isPaidNow && cycleAmt > 0) {
      const cycleIso = getSafeIsoDate(
        matchedSub.updatedAt ||
          matchedSub.startDate ||
          new Date().toISOString(),
      );
      events.push({
        date: cycleIso,
        paidDate: "",
        statusTag: "DUE",
        timeMs: new Date(`${cycleIso}T09:00:00`).getTime(),
        channel: "subscription",
        particulars: `${matchedSub.period || "Weekly"} Subscription Cycle Due`,
        debit: cycleAmt,
        credit: 0,
      });
    }
  }

  getCustomerOrders(c).forEach((ord) => {
    const amt = Number(ord.total_amount || 0);
    const isoDate = getSafeIsoDate(ord.created_at || ord.date);
    const dt = new Date(ord.created_at || `${isoDate}T12:00:00`);
    const itemsText = getOrderItemsSummaryWithQty(ord);

    events.push({
      id: ord.id || "",
      sourceCol: "orders_rows",
      date: isoDate,
      paidDate: ord._isPaid ? isoDate : "",
      statusTag: ord._isPaid ? "PAID" : "DUE",
      timeMs: isNaN(dt.getTime()) ? 0 : dt.getTime(),
      channel: "daily",
      particulars: `${itemsText} (${ord.building_name || "Office"})`,
      debit: amt,
      credit: ord._isPaid ? amt : 0,
    });
  });

  const drSumRaw = events.reduce((s, e) => s + e.debit, 0);
  const crSumRaw = events.reduce((s, e) => s + e.credit, 0);
  const dbDue = Number(c?.db_outstanding ?? c?.outstanding ?? 0);
  if (
    (events.length === 0 && dbDue > 0) ||
    (drSumRaw === 0 && crSumRaw === 0 && dbDue > 0)
  ) {
    const legacyIso = getSafeIsoDate(c?.created_at);
    const dt = new Date(`${legacyIso}T09:00:00`);
    events.push({
      date: legacyIso,
      paidDate: "",
      statusTag: "DUE",
      timeMs: isNaN(dt.getTime()) ? 0 : dt.getTime(),
      channel: detectCustomerType(c),
      particulars: "Opening / Pending Due",
      debit: dbDue,
      credit: 0,
    });
  }

  events.sort((a, b) => a.timeMs - b.timeMs || a.date.localeCompare(b.date));

  let openingBalance = 0;
  let totalDebit = 0;
  let totalCredit = 0;
  let signedRunning = 0;
  const rows = [];

  const validFrom = isValidFullIsoDate(fromStr) ? fromStr : "";
  const validTo = isValidFullIsoDate(toStr) ? toStr : "";

  for (const ev of events) {
    const effDate = ev.paidDate || ev.date;
    if (validFrom && effDate && effDate < validFrom) {
      signedRunning = signedRunning + ev.debit - ev.credit;
      openingBalance = Math.max(0, signedRunning);
      continue;
    }
    if (validTo && effDate && effDate > validTo) {
      continue;
    }
    totalDebit += ev.debit;
    totalCredit += ev.credit;
    signedRunning = signedRunning + ev.debit - ev.credit;
    rows.push({
      ...ev,
      signedBalance: signedRunning,
      balance: Math.max(0, signedRunning),
    });
  }

  const closingBalance =
    rows.length > 0 ? Math.max(0, signedRunning) : openingBalance;
  const advanceCredit = Math.max(0, -signedRunning);
  const totalVolume = Math.max(totalDebit + openingBalance, closingBalance);

  return {
    openingBalance,
    totalDebit,
    totalCredit,
    closingBalance,
    advanceCredit,
    totalVolume,
    rows: rows.reverse(),
  };
}

// ============================================================================
// DELETED CUSTOMERS REGISTRY (PERSISTENT ACROSS REFRESH)
// ============================================================================
window._tasteaDeletedCustomerKeys = window._tasteaDeletedCustomerKeys || {
  phones: new Set(),
  ids: new Set(),
  names: new Set(),
};

function isCustomerMarkedDeleted(obj = {}) {
  const store = window._tasteaDeletedCustomerKeys;
  if (!store) return false;
  const ph = cleanPhone10(obj.phone || obj.id);
  const id = String(obj.id || "").trim();
  const nm = normalizeNameKey(obj.customer_name || obj.name);
  if (ph && store.phones.has(ph)) return true;
  if (id && store.ids.has(id)) return true;
  if (nm && store.names.has(nm)) return true;
  return false;
}

window.loadDeletedCustomersRegistry = async function () {
  if (typeof db === "undefined" || !db) return;
  try {
    const snap = await db.collection("deleted_customers").get();
    const store = window._tasteaDeletedCustomerKeys;
    snap.forEach((doc) => {
      const d = doc.data() || {};
      const ph = cleanPhone10(d.phone || doc.id);
      const id = String(d.id || doc.id || "").trim();
      const nm = normalizeNameKey(d.customer_name || d.name);
      if (ph) store.phones.add(ph);
      if (id) store.ids.add(id);
      if (nm) store.names.add(nm);
    });
  } catch (e) {}
};

// ============================================================================
// EDIT CUSTOMER (CREDIT LIMIT + BILLING DATE) & PAYMENT IN (SETTLE) MODAL
// ============================================================================
window.openEditCustomerModal = function (customerId) {
  const c = (window.cachedCustomers || []).find(
    (x) => String(x.id) === String(customerId),
  );
  if (!c) return;

  const currentBldg = String(c.building_name || "OFFICE").toUpperCase();
  const currentType = detectCustomerType(c, findMatchingSub(c));
  const currentLimit = Number(c.credit_limit ?? c.custom_credit_limit ?? 0);

  const now = new Date();
  const daysUntilSat = (6 - now.getDay() + 7) % 7 || 7;
  const nextSat = new Date(now);
  nextSat.setDate(now.getDate() + daysUntilSat);
  const defaultSatIso = nextSat.toISOString().slice(0, 10);
  const currentBillDate = c.next_billing_date || defaultSatIso;

  const bldgNames = new Set(
    (window.masterBuildingsList || [])
      .map((b) =>
        String(b.name || b.buildingName || b.building_name || "")
          .trim()
          .toUpperCase(),
      )
      .filter(Boolean),
  );
  if (
    currentBldg &&
    currentBldg !== "OFFICE" &&
    currentBldg !== "NOT SCANNED"
  ) {
    bldgNames.add(currentBldg);
  }

  const bldgOpts = Array.from(bldgNames)
    .sort()
    .map(
      (bn) =>
        `<option value="${bn}" ${bn === currentBldg ? "selected" : ""}>${bn}</option>`,
    )
    .join("");

  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText =
      `✏️ Edit Customer: ${c.customer_name || "Customer"}`;
  }
  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="display:flex; flex-direction:column; gap:10px;">
        <div>
          <label style="font-size:11px; color:var(--text-muted);">Customer Name *</label>
          <input type="text" id="edit-crm-name" value="${(c.customer_name || "").replace(/"/g, "&quot;")}" placeholder="Customer Name" />
        </div>
        <div>
          <label style="font-size:11px; color:var(--text-muted);">10-Digit Phone *</label>
          <input type="text" id="edit-crm-phone" maxlength="10" value="${cleanPhone10(c.phone)}" placeholder="10-digit WhatsApp number" />
        </div>
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <label style="font-size:11px; color:var(--text-muted);">Office / Building</label>
            <button type="button" class="btn" style="padding:2px 8px; font-size:10px; background:#38bdf8; color:#060913;" onclick="closeDetailModal(); quickNavSub('master', 'new-bldg');">+ New Building</button>
          </div>
          <select id="edit-crm-building">
            <option value="OFFICE" ${currentBldg === "OFFICE" ? "selected" : ""}>OFFICE</option>
            ${bldgOpts}
          </select>
        </div>
        <div class="form-grid-2">
          <div>
            <label style="font-size:11px; color:var(--accent); font-weight:800;">Credit Limit (₹)</label>
            <input type="number" id="edit-crm-credit-limit" min="0" step="50" value="${currentLimit}" placeholder="e.g. 1000" />
          </div>
          <div>
            <label style="font-size:11px; color:#38bdf8; font-weight:800;">Billing Date (Saturday)</label>
            <input type="date" id="edit-crm-billing-date" value="${currentBillDate}" />
          </div>
        </div>
        <div>
          <label style="font-size:11px; color:var(--text-muted);">Account Type</label>
          <select id="edit-crm-type">
            <option value="hot" ${currentType === "hot" ? "selected" : ""}>Daily</option>
            <option value="subscription" ${currentType === "subscription" ? "selected" : ""}>Subscription</option>
          </select>
        </div>
        <div style="display:flex; gap:8px; margin-top:4px;">
          <button type="button" class="btn" style="flex:1; background:#34d399; color:#060913; padding:11px; font-weight:900;" onclick="saveEditedCustomerRecord('${c.id}')">
            ✅ Save Changes
          </button>
          <button type="button" class="btn btn-danger" style="padding:11px 14px; font-weight:900;" onclick="deleteCustomerRecord('${c.id}')">
            🗑️
          </button>
        </div>
      </div>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";
};

window.saveEditedCustomerRecord = async function (customerId) {
  const c = (window.cachedCustomers || []).find(
    (x) => String(x.id) === String(customerId),
  );
  if (!c) return;

  const customer_name = document.getElementById("edit-crm-name")?.value.trim();
  const newPhone = cleanPhone10(
    document.getElementById("edit-crm-phone")?.value,
  );
  const oldPhone = cleanPhone10(c.phone);
  const building_name =
    document.getElementById("edit-crm-building")?.value.trim().toUpperCase() ||
    "OFFICE";
  const customer_type =
    document.getElementById("edit-crm-type")?.value || "hot";
  const credit_limit = Math.max(
    0,
    Number(document.getElementById("edit-crm-credit-limit")?.value ?? 0),
  );
  const next_billing_date =
    document.getElementById("edit-crm-billing-date")?.value.trim() || "";

  if (!customer_name) {
    return typeof showToast === "function"
      ? showToast("Please enter customer name.", "danger")
      : alert("Please enter customer name.");
  }

  try {
    const nowIso = new Date().toISOString();
    const docId = newPhone.length === 10 ? newPhone : oldPhone || String(c.id);

    await db
      .collection("customers_rows")
      .doc(docId)
      .set(
        {
          customer_name,
          phone: newPhone || oldPhone || "",
          building_name,
          customer_type,
          credit_limit,
          credit_billing_day: "Saturday",
          next_billing_date,
          outstanding: Number(c.outstanding || 0),
          created_at: c.created_at || nowIso,
          updated_at: nowIso,
        },
        { merge: true },
      );

    if (oldPhone && newPhone && oldPhone !== newPhone) {
      await db
        .collection("customers_rows")
        .doc(oldPhone)
        .delete()
        .catch(() => {});
    }

    closeDetailModal();
    if (typeof showToast === "function") {
      showToast(`Credit Limit (₹${credit_limit}) saved! ✅`);
    }
    await loadCustomersCRM();
  } catch (e) {
    console.error("Edit customer error:", e);
    if (typeof showToast === "function")
      showToast("Failed to update customer.", "danger");
  }
};

window.deleteCustomerRecord = async function (customerId) {
  const c = (window.cachedCustomers || []).find(
    (x) => String(x.id) === String(customerId),
  );
  if (!c) return;

  const stmt = computeDayWiseStatement(c);
  const dueBal = Math.max(0, Number(stmt.closingBalance || 0));
  const custOrders = getCustomerOrders(c);

  const cPh = cleanPhone10(c.phone);
  const cBldg = normalizeNameKey(c.building_name || c.buildingName);
  const cName = normalizeNameKey(c.customer_name || c.name);
  const isSubAcct =
    detectCustomerType(c, findMatchingSub(c)) === "subscription";

  const custLedgerRows = (window.subscriptionLedgerCache || []).filter(
    (row) => {
      const rPh = cleanPhone10(row.phone);
      const rBldg = normalizeNameKey(row.building_name || row.buildingName);
      const rName = normalizeNameKey(row.customer_name || row.name);
      return isSubAcct
        ? (cBldg && cBldg !== "OFFICE" && rBldg === cBldg) ||
            (cPh && rPh && cPh === rPh) ||
            (cName && rName && cName === rName)
        : (cPh && rPh && cPh === rPh) ||
            (!rPh && cName && rName && cName === rName);
    },
  );

  if (dueBal > 0 || custOrders.length > 0 || custLedgerRows.length > 0) {
    const reasons = [];
    if (dueBal > 0) reasons.push(`₹${dueBal.toLocaleString("en-IN")} Due`);
    if (custOrders.length > 0) reasons.push(`${custOrders.length} Order(s)`);
    if (custLedgerRows.length > 0)
      reasons.push(`${custLedgerRows.length} Ledger Entry(ies)`);

    alert(
      `Cannot delete "${c.customer_name || "Customer"}" yet.\n\nFound: ${reasons.join(", ")}.\n\nOpening their Ledger now — delete those entries first, then delete the customer.`,
    );
    closeDetailModal();
    window.openCustomerExactLedger(customerId);
    return;
  }

  if (!confirm(`Delete customer "${c.customer_name || "Customer"}" from CRM?`))
    return;

  const ph = cleanPhone10(c.phone);
  const idStr = String(c.id || "").trim();
  const nmKey = normalizeNameKey(c.customer_name || c.name);
  const store = window._tasteaDeletedCustomerKeys;

  if (ph) store.phones.add(ph);
  if (idStr) store.ids.add(idStr);
  if (nmKey) store.names.add(nmKey);

  try {
    if (typeof db !== "undefined" && db) {
      const markerKey = ph || idStr || `DEL_${Date.now()}`;
      await db
        .collection("deleted_customers")
        .doc(markerKey)
        .set(
          {
            id: idStr,
            phone: ph,
            customer_name: c.customer_name || "",
            deleted_at: new Date().toISOString(),
          },
          { merge: true },
        );

      if (ph) {
        await db
          .collection("customers_rows")
          .doc(ph)
          .delete()
          .catch(() => {});
      }
      if (idStr && idStr !== ph) {
        await db
          .collection("customers_rows")
          .doc(idStr)
          .delete()
          .catch(() => {});
      }

      const matchedSub = findMatchingSub(c);
      if (matchedSub && matchedSub.id) {
        await db
          .collection("subscriptions_rows")
          .doc(String(matchedSub.id))
          .delete()
          .catch(() => {});
        window.cachedSubscriptions = (window.cachedSubscriptions || []).filter(
          (s) => String(s.id) !== String(matchedSub.id),
        );
      }
    }

    window.cachedCustomers = (window.cachedCustomers || []).filter(
      (x) => String(x.id) !== String(customerId),
    );
    cachedCustomers = window.cachedCustomers;
    closeDetailModal();
    if (typeof showToast === "function") showToast("Customer deleted.");
    renderCrmTable();
    renderMasterLedger();
    if (typeof renderDashboards === "function") renderDashboards();
  } catch (e) {
    console.error("Delete customer error:", e);
    if (typeof showToast === "function") {
      showToast("Failed to delete customer.", "danger");
    }
  }
};

window.deleteLedgerOrOrderEntry = async function (
  sourceCol,
  docId,
  customerId,
) {
  if (!sourceCol || !docId) return;
  if (!confirm("Delete this entry permanently from Firestore?")) return;

  try {
    if (typeof db !== "undefined" && db) {
      await db.collection(sourceCol).doc(String(docId)).delete();
    }

    if (sourceCol === "orders_rows") {
      window.firebaseOrdersCache = (window.firebaseOrdersCache || []).filter(
        (o) => String(o.id) !== String(docId),
      );
    } else if (sourceCol === "subscription_ledger_rows") {
      window.subscriptionLedgerCache = (
        window.subscriptionLedgerCache || []
      ).filter((r) => String(r.id) !== String(docId));
    }

    const c = (window.cachedCustomers || []).find(
      (x) => String(x.id) === String(customerId),
    );
    if (c) {
      const nextBal = Math.max(
        0,
        Number(computeDayWiseStatement(c).closingBalance || 0),
      );
      c.outstanding = nextBal;
      c.db_outstanding = nextBal;
      const ph = cleanPhone10(c.phone);
      if (ph.length === 10 && typeof db !== "undefined" && db) {
        await db
          .collection("customers_rows")
          .doc(ph)
          .set({ outstanding: nextBal }, { merge: true })
          .catch(() => {});
      }
    }

    if (typeof showToast === "function") showToast("Entry deleted.");
    renderCrmTable();
    renderMasterLedger();
    if (typeof renderDashboards === "function") renderDashboards();
  } catch (e) {
    console.error("Delete ledger/order entry error:", e);
    if (typeof showToast === "function") {
      showToast("Failed to delete entry.", "danger");
    }
  }
};

// Payment In / Settle Modal for Subscription & Due Accounts (Auto-fills Due amount)
window.openPaymentInSettleModal = function (customerId) {
  const c = (window.cachedCustomers || []).find(
    (x) => String(x.id) === String(customerId),
  );
  if (!c) return;

  const stmt = computeDayWiseStatement(c);
  const dueBal = Math.max(0, Number(stmt.closingBalance || 0));
  const sub = findMatchingSub(c);
  const prefillAmt = dueBal > 0 ? dueBal : Number(sub?.price || 0);
  const todayIso = new Date().toISOString().slice(0, 10);

  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText =
      `💵 Payment In (Settle): ${c.customer_name || "Customer"}`;
  }
  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="display:flex; flex-direction:column; gap:10px;">
        <div style="background:var(--surface-hover); padding:10px 12px; border-radius:10px; border:1px solid var(--border); display:flex; justify-content:space-between; align-items:center; font-size:12px;">
          <span>🏢 <strong>${c.building_name || "Office"}</strong></span>
          <span>Current Due: <strong style="color:${dueBal > 0 ? "#f87171" : "#34d399"};">₹${dueBal.toLocaleString("en-IN")}</strong></span>
        </div>

        <div class="form-grid-2">
          <div>
            <label style="font-size:11px; color:var(--accent); font-weight:800;">Amount Received (₹) *</label>
            <input type="number" id="settle-in-amt" min="1" value="${prefillAmt > 0 ? prefillAmt : ""}" placeholder="Amount" />
          </div>
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Payment Mode *</label>
            <select id="settle-in-mode" style="padding:9px; font-weight:700;">
              <option value="UPI / GPay">UPI / GPay</option>
              <option value="Cash">Cash</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Cheque">Cheque</option>
            </select>
          </div>
        </div>

        <div class="form-grid-2">
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Received Date *</label>
            <input type="date" id="settle-in-date" value="${todayIso}" />
          </div>
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Ref / Cheque # (Optional)</label>
            <input type="text" id="settle-in-ref" placeholder="UTR or Cheque No" />
          </div>
        </div>

        <button type="button" class="btn" style="width:100%; padding:12px; background:#10b981; color:#060913; font-weight:900;" onclick="confirmPaymentInSettlement('${c.id}')">
          ✅ Confirm Payment In
        </button>
      </div>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";
};

window.confirmPaymentInSettlement = async function (customerId) {
  const c = (window.cachedCustomers || []).find(
    (x) => String(x.id) === String(customerId),
  );
  if (!c || typeof db === "undefined" || !db) return;

  const amt = Number(document.getElementById("settle-in-amt")?.value || 0);
  const mode = document.getElementById("settle-in-mode")?.value || "UPI / GPay";
  const payDate =
    document.getElementById("settle-in-date")?.value ||
    new Date().toISOString().slice(0, 10);
  const refNo = document.getElementById("settle-in-ref")?.value.trim() || "";

  if (isNaN(amt) || amt <= 0) {
    return typeof showToast === "function"
      ? showToast("Enter valid amount greater than ₹0.", "danger")
      : alert("Enter valid amount.");
  }

  const sub = findMatchingSub(c);
  const entryId = `LED_CR_${c.id}_${Date.now()}`;
  const entry = {
    id: entryId,
    subId: sub ? String(sub.id) : String(c.id),
    bill_no: `#CR-${payDate.replace(/-/g, "")}`,
    customer_name: c.customer_name || "Customer",
    building_name: c.building_name || "Office",
    phone: cleanPhone10(c.phone),
    customer_type: detectCustomerType(c, sub),
    period: "Payment In",
    period_range: payDate,
    payment_date: payDate,
    payment_mode: mode,
    utr_ref: refNo,
    entry_kind: "CREDIT",
    event_type: "SETTLED_PAYMENT",
    debit_amount: 0,
    credit_amount: amt,
    billed_amount: 0,
    paid_amount: amt,
    notes: `Payment Received (${payDate}) • ${mode}${refNo ? ` • Ref: ${refNo}` : ""}`,
    created_at: new Date(`${payDate}T18:30:00`).toISOString(),
  };

  try {
    window.subscriptionLedgerCache = window.subscriptionLedgerCache || [];
    window.subscriptionLedgerCache.unshift(entry);
    await db.collection("subscription_ledger_rows").doc(entryId).set(entry);

    if (sub && sub.id) {
      await db
        .collection("subscriptions_rows")
        .doc(String(sub.id))
        .set(
          {
            payment_status: "Paid",
            paymentStatus: "Paid",
            last_settled_date: payDate,
            last_payment_mode: mode,
          },
          { merge: true },
        )
        .catch(() => {});
      sub.payment_status = "Paid";
      sub.paymentStatus = "Paid";
    }

    const updatedStmt = computeDayWiseStatement(c);
    const nextBal = Math.max(0, Number(updatedStmt.closingBalance || 0));
    const ph = cleanPhone10(c.phone);
    if (ph.length === 10) {
      await db
        .collection("customers_rows")
        .doc(ph)
        .set(
          {
            outstanding: nextBal,
            last_due_cleared_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
          { merge: true },
        )
        .catch(() => {});
    }

    c.db_outstanding = nextBal;
    c.outstanding = nextBal;

    closeDetailModal();
    if (typeof showToast === "function") {
      showToast(
        `✅ ₹${amt.toLocaleString("en-IN")} (${mode}) Settled! Due: ₹${nextBal.toLocaleString("en-IN")}`,
      );
    }
    renderCrmTable();
    renderMasterLedger();
    if (typeof renderDashboards === "function") renderDashboards();
  } catch (e) {
    console.error("Settle error:", e);
    if (typeof showToast === "function") {
      showToast("Failed to save payment.", "danger");
    }
  }
};

window.openCustomerExactLedger = function (customerId) {
  const c = (window.cachedCustomers || []).find(
    (x) => String(x.id) === String(customerId),
  );
  if (!c) return;

  const accKey = getAccountKey(c);
  window.ledgerViewState.tab = "all";
  window.ledgerViewState.duesOnly = false;
  window.ledgerViewState.search = "";
  window.ledgerViewState.selectedKey = accKey;

  if (typeof switchTab === "function") {
    switchTab("ledger");
  }
  renderMasterLedger();

  setTimeout(() => {
    const stmtBox = document.getElementById("ledger-active-statement-box");
    if (stmtBox) {
      stmtBox.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, 120);
};

// ============================================================================
// PRINT A4 & LEDGER CONTROLS
// ============================================================================
window.printA4LedgerStatement = function (customerId) {
  const c = (window.cachedCustomers || []).find((x) => x.id === customerId);
  if (!c) return;

  const rawFrom = document.getElementById("ledger-stmt-from")?.value || "";
  const rawTo = document.getElementById("ledger-stmt-to")?.value || "";
  const fromStr = isValidFullIsoDate(rawFrom) ? rawFrom : "";
  const toStr = isValidFullIsoDate(rawTo) ? rawTo : "";
  const stmt = computeDayWiseStatement(c, fromStr, toStr);
  const rangeLabel =
    fromStr || toStr
      ? `${fromStr || "Start"} to ${toStr || "Today"}`
      : "Full Statement";
  const bal = Number(stmt.closingBalance || 0);
  const limit = Math.max(
    0,
    Number(c.credit_limit ?? c.custom_credit_limit ?? 0),
  );
  const avail = Math.max(0, limit - bal);

  const rowsHtml = stmt.rows
    .map(
      (r) => `
      <tr>
        <td>${r.date}${r.paidDate ? ` (Paid ${r.paidDate})` : ""}</td>
        <td>${r.particulars}</td>
        <td style="text-align:center;">${r.statusTag || (r.credit > 0 ? "PAID" : "DUE")}</td>
        <td style="text-align:right;">₹${Number(r.debit || 0).toLocaleString("en-IN")}</td>
        <td style="text-align:right;">₹${Number(r.credit || 0).toLocaleString("en-IN")}</td>
        <td style="text-align:right; font-weight:700;">₹${Number(r.balance || 0).toLocaleString("en-IN")}</td>
      </tr>
    `,
    )
    .join("");

  const win = window.open("", "_blank", "width=820,height=960");
  if (!win) return;
  win.document.write(`
    <html>
      <head>
        <title>Statement - ${c.customer_name}</title>
        <style>
          @page { size: A4 portrait; margin: 14mm; }
          body { font-family: Arial, sans-serif; color: #0f172a; margin: 0; font-size: 12px; }
          .hdr { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 12px; }
          .sum { display: flex; flex-wrap: wrap; gap: 16px; margin-bottom: 12px; font-weight: 700; }
          table { width: 100%; border-collapse: collapse; }
          th, td { border: 1px solid #cbd5e1; padding: 6px 8px; font-size: 11px; }
          th { background: #f1f5f9; text-align: left; }
        </style>
      </head>
      <body>
        <div class="hdr">
          <div>
            <h2 style="margin:0;">TASTEA — ACCOUNT STATEMENT</h2>
            <div>Customer: <strong>${c.customer_name}</strong> (${c.building_name || "Office"}) • ${c.phone || ""}</div>
          </div>
          <div style="text-align:right;">
            <div><strong>Period:</strong> ${rangeLabel}</div>
            <div><strong>Status:</strong> ${bal > 0 ? `Due ₹${bal.toLocaleString("en-IN")}` : "Zero Balance (₹0)"}</div>
          </div>
        </div>
        <div class="sum">
          <span>Credit Limit: ₹${limit.toLocaleString("en-IN")}</span>
          <span>Available: ₹${avail.toLocaleString("en-IN")}</span>
          <span>Total Billed: ₹${stmt.totalDebit.toLocaleString("en-IN")}</span>
          <span>Total Paid: ₹${stmt.totalCredit.toLocaleString("en-IN")}</span>
          <span>Balance Due: ₹${bal.toLocaleString("en-IN")}</span>
        </div>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Particulars</th>
              <th style="text-align:center;">Status</th>
              <th style="text-align:right;">Billed (Dr)</th>
              <th style="text-align:right;">Paid (Cr)</th>
              <th style="text-align:right;">Balance</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </body>
    </html>
  `);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
    win.close();
  }, 350);
};

window.setLedgerSubTab = function (tabKey) {
  window.ledgerViewState.tab = tabKey || "all";
  const subHub = document.getElementById("ledger-subscription-hub-host");
  if (subHub) {
    subHub.style.display =
      window.ledgerViewState.tab === "subscription" ? "block" : "none";
    if (
      window.ledgerViewState.tab === "subscription" &&
      typeof renderSubscriptionHub === "function"
    ) {
      renderSubscriptionHub();
    }
  }
  renderMasterLedger();
};

window.toggleLedgerDuesOnly = function () {
  window.ledgerViewState.duesOnly = !window.ledgerViewState.duesOnly;
  renderMasterLedger();
};

window.selectLedgerAccount = function (accKey) {
  window.ledgerViewState.selectedKey = accKey;
  renderMasterLedger();
};

window.applyLedgerDateRangeFilter = function () {
  if (
    document.activeElement &&
    typeof document.activeElement.blur === "function"
  ) {
    document.activeElement.blur();
  }
  const fEl = document.getElementById("ledger-stmt-from");
  const tEl = document.getElementById("ledger-stmt-to");
  const fVal = fEl ? fEl.value : "";
  const tVal = tEl ? tEl.value : "";

  window.ledgerViewState.fromDate = isValidFullIsoDate(fVal) ? fVal : "";
  window.ledgerViewState.toDate = isValidFullIsoDate(tVal) ? tVal : "";
  renderMasterLedger();

  if (typeof showToast === "function") {
    showToast(
      `Filtered: ${window.ledgerViewState.fromDate || "Start"} to ${window.ledgerViewState.toDate || "Today"}`,
    );
  }
};

window.resetLedgerDateRangeFilter = function () {
  if (
    document.activeElement &&
    typeof document.activeElement.blur === "function"
  ) {
    document.activeElement.blur();
  }
  window.ledgerViewState.fromDate = "";
  window.ledgerViewState.toDate = "";
  renderMasterLedger();
  if (typeof showToast === "function") {
    showToast("Showing all entries");
  }
};

function renderMasterLedger() {
  const panel = document.getElementById("panel-ledger");
  if (!panel) return;
  const activeEl = document.activeElement;
  if (
    activeEl &&
    panel.contains(activeEl) &&
    activeEl.tagName === "INPUT" &&
    activeEl.type === "date"
  ) {
    return;
  }

  if (!window._ledgerHistoryFetched) {
    window._ledgerHistoryFetched = true;
    loadSubscriptionLedgerHistory().then(() => renderMasterLedger());
  }

  const st = window.ledgerViewState;
  const custList = Array.isArray(window.cachedCustomers)
    ? window.cachedCustomers
    : [];

  const accounts = custList.map((c) => {
    const sub = findMatchingSub(c);
    const cType = detectCustomerType(c, sub);
    const stmt = computeDayWiseStatement(c, st.fromDate, st.toDate);
    const allStmt = computeDayWiseStatement(c, "", "");
    return {
      customer: c,
      sub,
      cType,
      stmt,
      allStmt,
      key: getAccountKey(c),
    };
  });

  accounts.sort((a, b) => {
    const aT = new Date(
      a.customer.updated_at || a.customer.created_at || 0,
    ).getTime();
    const bT = new Date(
      b.customer.updated_at || b.customer.created_at || 0,
    ).getTime();
    return (isNaN(bT) ? 0 : bT) - (isNaN(aT) ? 0 : aT);
  });

  const filteredAccounts = accounts.filter(({ customer, cType, allStmt }) => {
    if (st.tab === "subscription" && cType !== "subscription") return false;
    if (st.tab === "daily" && cType === "subscription") return false;
    if (st.duesOnly && Number(allStmt.closingBalance || 0) <= 0) return false;
    if (st.search) {
      const q = st.search.toLowerCase();
      const hay =
        `${customer.customer_name || ""} ${customer.building_name || ""} ${customer.phone || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const activeAcc =
    filteredAccounts.find((x) => x.key === st.selectedKey) ||
    filteredAccounts[0] ||
    null;
  if (activeAcc) st.selectedKey = activeAcc.key;

  const activeBal = activeAcc ? Number(activeAcc.stmt.closingBalance || 0) : 0;
  const activeAdvCredit = activeAcc
    ? Number(activeAcc.stmt.advanceCredit || 0)
    : 0;
  const activeLimit = activeAcc
    ? Math.max(
        0,
        Number(
          activeAcc.customer.credit_limit ??
            activeAcc.customer.custom_credit_limit ??
            0,
        ),
      )
    : 0;
  const activeAvail = Math.max(0, activeLimit - activeBal);

  const leftCardsHtml = filteredAccounts.length
    ? filteredAccounts
        .map(({ customer, cType, allStmt, key }) => {
          const isSel = activeAcc && activeAcc.key === key;
          const bal = Number(allStmt.closingBalance || 0);
          const adv = Number(allStmt.advanceCredit || 0);
          const lim = Math.max(
            0,
            Number(customer.credit_limit ?? customer.custom_credit_limit ?? 0),
          );
          const tag = cType === "subscription" ? "Subscription" : "Daily";
          return `
            <div onclick="selectLedgerAccount('${key}')" style="cursor:pointer; padding:10px 12px; border-radius:10px; margin-bottom:8px; border:1.5px solid ${isSel ? "var(--accent)" : "var(--border)"}; background:${isSel ? "var(--surface-hover)" : "var(--bg-main)"}; display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <div>
                <div style="font-weight:800; font-size:13px;">${customer.customer_name || "Customer"} <span class="pill" style="margin-left:4px;">${tag}</span></div>
                <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">
                  ${customer.building_name || "Office"} • Paid ₹${allStmt.totalCredit.toLocaleString("en-IN")}
                  ${lim > 0 ? ` • Limit ₹${lim.toLocaleString("en-IN")}` : ""}
                </div>
              </div>
              <div style="text-align:right;">
                <div style="font-weight:900; font-size:14px; color:${bal > 0 ? "#f87171" : adv > 0 ? "#38bdf8" : "#34d399"};">
                  ${adv > 0 && bal === 0 ? `+₹${adv.toLocaleString("en-IN")}` : `₹${bal.toLocaleString("en-IN")}`}
                </div>
                <div style="font-size:10px; font-weight:800; color:${bal > 0 ? "#f87171" : adv > 0 ? "#38bdf8" : "#34d399"};">
                  ${bal > 0 ? "Due" : adv > 0 ? "Advance Cr" : "Zero Bal"}
                </div>
              </div>
            </div>
          `;
        })
        .join("")
    : `<div style="padding:18px; text-align:center; color:var(--text-muted); background:var(--bg-main); border-radius:10px;">No accounts found.</div>`;

  const statementRowsHtml =
    activeAcc && activeAcc.stmt.rows.length
      ? activeAcc.stmt.rows
          .map((r) => {
            const isPaidRow =
              (r.credit > 0 && r.debit === 0) ||
              (r.credit > 0 && r.debit === r.credit);
            const badgeHtml = isPaidRow
              ? `<span class="pill active" style="font-size:9.5px;">PAID</span>`
              : `<span class="pill cancelled" style="font-size:9.5px;">DUE</span>`;
            const delBtn =
              r.id && r.sourceCol
                ? `<button type="button" class="btn btn-danger" style="padding:3px 7px; font-size:10px;" title="Delete entry" onclick="deleteLedgerOrOrderEntry('${r.sourceCol}', '${r.id}', '${activeAcc.customer.id}')">🗑️</button>`
                : "";
            return `
         <tr>
           <td><strong>${r.date}</strong>${r.paidDate ? `<br><small style="color:#34d399;">Paid: ${r.paidDate}</small>` : ""}</td>
           <td style="white-space:normal; font-size:11.5px;">${r.particulars}</td>
           <td>${badgeHtml}</td>
           <td style="font-weight:800; color:var(--accent);">₹${Number(r.debit || 0).toLocaleString("en-IN")}</td>
           <td style="font-weight:800; color:#34d399;">₹${Number(r.credit || 0).toLocaleString("en-IN")}</td>
           <td style="font-weight:900; color:${r.balance > 0 ? "#f87171" : "#34d399"};">₹${Number(r.balance || 0).toLocaleString("en-IN")}</td>
           <td>${delBtn}</td>
         </tr>
       `;
          })
          .join("")
      : `<tr><td colspan="7" style="text-align:center; color:var(--text-muted); padding:16px;">No entries found.</td></tr>`;

  const showSettleBtn =
    activeAcc && (activeAcc.cType === "subscription" || activeBal > 0);

  panel.innerHTML = `
    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <button type="button" class="filter-btn ${st.tab === "all" ? "active" : ""}" onclick="setLedgerSubTab('all')">All Accounts</button>
          <button type="button" class="filter-btn ${st.tab === "subscription" ? "active" : ""}" onclick="setLedgerSubTab('subscription')">Subscriptions</button>
          <button type="button" class="filter-btn ${st.tab === "daily" ? "active" : ""}" onclick="setLedgerSubTab('daily')">Daily Orders</button>
        </div>
        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
          <button type="button" class="filter-btn ${st.duesOnly ? "active" : ""}" onclick="toggleLedgerDuesOnly()">Dues Only</button>
          <input type="text" placeholder="Search name, phone, office..." value="${st.search}" oninput="window.ledgerViewState.search=this.value; renderMasterLedger();" style="padding:6px 10px; font-size:12px; width:185px;" />
        </div>
      </div>

      <div id="ledger-subscription-hub-host" style="display:${st.tab === "subscription" ? "block" : "none"}; margin-bottom:14px;">
        <div id="subscription-container"></div>
      </div>

      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(290px, 1fr)); gap:14px; align-items:start;">
        <div>${leftCardsHtml}</div>
        <div id="ledger-active-statement-box">
          ${
            activeAcc
              ? `
              <div style="background:var(--bg-main); border:1.5px solid var(--border); border-radius:12px; padding:14px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                  <div>
                    <strong style="font-size:15px;">${activeAcc.customer.customer_name}</strong>
                    <div style="font-size:11px; color:var(--text-muted);">${activeAcc.customer.building_name || "Office"} • ${activeAcc.customer.phone || ""}</div>
                  </div>
                  <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    ${
                      showSettleBtn
                        ? `<button type="button" class="btn" style="padding:6px 12px; font-size:11px; background:#10b981; color:#060913; font-weight:900;" onclick="openPaymentInSettleModal('${activeAcc.customer.id}')">💵 Payment In</button>`
                        : ""
                    }
                    <button type="button" class="btn" style="padding:6px 12px; font-size:11px; background:#38bdf8; color:#060913;" onclick="printA4LedgerStatement('${activeAcc.customer.id}')">🖨️ Print A4</button>
                  </div>
                </div>

                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(105px, 1fr)); gap:8px; margin-bottom:12px; font-size:11.5px;">
                  <div style="background:var(--surface); padding:8px; border-radius:8px; border:1px solid var(--border);">
                    <span style="color:#c084fc; font-size:10px; display:block;">Credit Limit</span>
                    <strong style="color:#c084fc;">₹${activeLimit.toLocaleString("en-IN")}</strong>
                  </div>
                  <div style="background:var(--surface); padding:8px; border-radius:8px; border:1px solid var(--border);">
                    <span style="color:#38bdf8; font-size:10px; display:block;">Available</span>
                    <strong style="color:#38bdf8;">₹${activeAvail.toLocaleString("en-IN")}</strong>
                  </div>
                  <div style="background:var(--surface); padding:8px; border-radius:8px; border:1px solid var(--border);">
                    <span style="color:var(--accent); font-size:10px; display:block;">Total Billed</span>
                    <strong style="color:var(--accent);">₹${activeAcc.stmt.totalDebit.toLocaleString("en-IN")}</strong>
                  </div>
                  <div style="background:var(--surface); padding:8px; border-radius:8px; border:1px solid var(--border);">
                    <span style="color:#34d399; font-size:10px; display:block;">Total Paid</span>
                    <strong style="color:#34d399;">₹${activeAcc.stmt.totalCredit.toLocaleString("en-IN")}</strong>
                  </div>
                  <div style="background:var(--surface); padding:8px; border-radius:8px; border:1px solid ${activeBal > 0 ? "#f87171" : "#34d399"};">
                    <span style="color:${activeBal > 0 ? "#f87171" : activeAdvCredit > 0 ? "#38bdf8" : "#34d399"}; font-size:10px; display:block;">
                      ${activeAdvCredit > 0 && activeBal === 0 ? "Advance Credit" : "Balance Due"}
                    </span>
                    <strong style="color:${activeBal > 0 ? "#f87171" : activeAdvCredit > 0 ? "#38bdf8" : "#34d399"};">
                      ₹${(activeAdvCredit > 0 && activeBal === 0 ? activeAdvCredit : activeBal).toLocaleString("en-IN")}
                    </strong>
                  </div>
                </div>

                <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin-bottom:10px;">
                  <span style="font-size:11px; color:var(--text-muted); font-weight:800;">From:</span>
                  <input type="date" id="ledger-stmt-from" min="2020-01-01" max="2099-12-31" value="${isValidFullIsoDate(st.fromDate) ? st.fromDate : ""}" style="padding:5px 8px; font-size:11px; width:140px;" />
                  <span style="font-size:11px; color:var(--text-muted); font-weight:800;">To:</span>
                  <input type="date" id="ledger-stmt-to" min="2020-01-01" max="2099-12-31" value="${isValidFullIsoDate(st.toDate) ? st.toDate : ""}" style="padding:5px 8px; font-size:11px; width:140px;" />
                  <button type="button" class="btn" style="padding:5px 10px; font-size:11px; background:#f59e0b; color:#060913; font-weight:900;" onclick="applyLedgerDateRangeFilter()">Show</button>
                  <button type="button" class="btn" style="padding:5px 9px; font-size:10.5px; background:var(--surface); color:#38bdf8; border:1px solid var(--border);" onclick="resetLedgerDateRangeFilter()">All</button>
                </div>

                <div class="table-box" style="max-height:46vh; overflow-y:auto;">
                  <table>
                    <thead>
                      <tr><th>Date</th><th>Particulars</th><th>Status</th><th>Billed</th><th>Paid</th><th>Balance</th><th>Del</th></tr>
                    </thead>
                    <tbody>${statementRowsHtml}</tbody>
                  </table>
                </div>
              </div>
            `
              : `<div style="padding:20px; text-align:center; color:var(--text-muted); background:var(--bg-main); border-radius:12px;">Select an account.</div>`
          }
        </div>
      </div>
    </div>
  `;

  if (
    st.tab === "subscription" &&
    typeof renderSubscriptionHub === "function"
  ) {
    renderSubscriptionHub();
    if (typeof injectSubPlanCustomizerUI === "function")
      injectSubPlanCustomizerUI();
  }
}
window.renderMasterLedger = renderMasterLedger;
// ============================================================================
// CRM WHATSAPP, ADD CUSTOMER & TABLE
// ============================================================================
window.sendShortDueReminderWA = function (customerId) {
  const c = (window.cachedCustomers || []).find((x) => x.id === customerId);
  if (!c) return;
  const ph = cleanPhone10(c.phone);
  if (ph.length !== 10) {
    return typeof showToast === "function"
      ? showToast("Valid 10-digit phone required.", "danger")
      : alert("Valid 10-digit phone required.");
  }
  const bal = Number(computeDayWiseStatement(c).closingBalance || 0);
  const msg = `வணக்கம் ${c.customer_name || "Customer"} (${c.building_name || "Office"}), உங்களது மொத்த நிலுவைத் தொகை ₹${bal.toLocaleString("en-IN")}.`;
  if (typeof window.sendWhatsAppTextOnly === "function") {
    window.sendWhatsAppTextOnly(ph, msg);
  } else {
    window.open(
      `https://api.whatsapp.com/send?phone=91${ph}&text=${encodeURIComponent(msg)}`,
      "_blank",
    );
  }
};

window.openAddCustomerModal = function () {
  const bldgOpts = (window.masterBuildingsList || [])
    .map((b) => {
      const bn = (
        b.name ||
        b.buildingName ||
        b.building_name ||
        ""
      ).toUpperCase();
      return bn ? `<option value="${bn}">${bn}</option>` : "";
    })
    .join("");

  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText = "Add Customer";
  }
  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="display:flex; flex-direction:column; gap:10px;">
        <div><label style="font-size:11px; color:var(--text-muted);">Name *</label><input type="text" id="new-crm-name" placeholder="Name" /></div>
        <div><label style="font-size:11px; color:var(--text-muted);">Phone *</label><input type="text" id="new-crm-phone" maxlength="10" placeholder="10-digit number" /></div>
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <label style="font-size:11px; color:var(--text-muted);">Building *</label>
            <button type="button" class="btn" style="padding:2px 8px; font-size:10px; background:#38bdf8; color:#060913;" onclick="closeDetailModal(); quickNavSub('master', 'new-bldg');">+ Building</button>
          </div>
          <select id="new-crm-building">
            <option value="">-- Select Building --</option>
            ${bldgOpts}
          </select>
        </div>
        <div><label style="font-size:11px; color:var(--text-muted);">Type</label>
          <select id="new-crm-type">
            <option value="hot">Daily</option>
            <option value="subscription">Subscription</option>
          </select>
        </div>
        <button type="button" class="btn" style="background:#34d399; color:#060913; width:100%; padding:11px; font-weight:900;" onclick="saveNewCustomerRecord()">Save</button>
      </div>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";
};

window.saveNewCustomerRecord = async function () {
  const customer_name = document.getElementById("new-crm-name")?.value.trim();
  const phone = cleanPhone10(document.getElementById("new-crm-phone")?.value);
  const building_name =
    document.getElementById("new-crm-building")?.value.trim().toUpperCase() ||
    "OFFICE";
  const customer_type = document.getElementById("new-crm-type")?.value || "hot";

  if (!customer_name || phone.length !== 10) {
    return typeof showToast === "function"
      ? showToast("Enter valid Name and Phone.", "danger")
      : alert("Invalid inputs");
  }

  try {
    const nowIso = new Date().toISOString();
    await db.collection("customers_rows").doc(phone).set(
      {
        customer_name,
        phone,
        building_name,
        customer_type,
        created_at: nowIso,
        updated_at: nowIso,
      },
      { merge: true },
    );
    closeDetailModal();
    if (typeof showToast === "function") showToast("Saved");
    await loadCustomersCRM();
  } catch (e) {
    console.error("Add customer error:", e);
  }
};

window.clearCrmSearchAndRender = function () {
  window.crmViewState = window.crmViewState || {
    type: "all",
    sort: "lifo",
    search: "",
    expanded: {},
  };
  window.crmViewState.search = "";
  window.crmViewState.sort = "lifo";
  const inp = document.querySelector(
    '#master-sub-crm input[placeholder^="Search"]',
  );
  if (inp) inp.value = "";
  renderCrmTable();
};

async function loadCustomersCRM() {
  try {
    await Promise.all([
      window.loadDeletedCustomersRegistry(),
      loadSubscriptionLedgerHistory(),
    ]);

    const map = new Map();
    const putCust = (obj) => {
      if (isCustomerMarkedDeleted(obj)) return;
      const ph = cleanPhone10(obj.phone);
      const bldg = normalizeNameKey(obj.building_name);
      const name = normalizeNameKey(obj.customer_name);
      const explicitSub =
        String(obj.customer_type || obj.type || "")
          .toLowerCase()
          .includes("sub") ||
        (bldg &&
          bldg !== "OFFICE" &&
          bldg !== "NOT SCANNED" &&
          (window.cachedSubscriptions || []).some(
            (sub) =>
              normalizeNameKey(
                sub.buildingName || sub.building_name || sub.name,
              ) === bldg,
          ));

      const k =
        explicitSub && bldg && bldg !== "OFFICE" && bldg !== "NOT SCANNED"
          ? `BLDG_${bldg}`
          : ph
            ? `PH_${ph}`
            : `NM_${name || bldg || obj.id}`;
      if (!k || k === "NM_") return;
      const prev = map.get(k);
      const cleanCustName = explicitSub
        ? obj.building_name || obj.customer_name || "Customer"
        : obj.customer_name || obj.building_name || "Customer";

      const objLimit = Math.max(
        0,
        Number(obj.credit_limit ?? obj.custom_credit_limit ?? 0),
      );
      const objBillDate = obj.next_billing_date || "";

      if (!prev) {
        map.set(k, {
          id: obj.id || ph || k,
          customer_name: cleanCustName,
          building_name: obj.building_name || "Office",
          phone: ph || obj.phone || "",
          customer_type: explicitSub ? "subscription" : "hot",
          credit_limit: objLimit,
          next_billing_date: objBillDate,
          db_outstanding: Number(obj.outstanding || 0),
          outstanding: Number(obj.outstanding || 0),
          created_at: obj.created_at || "",
          updated_at: obj.updated_at || obj.created_at || "",
        });
      } else if (explicitSub && obj.building_name) {
        prev.customer_name = obj.building_name;
        prev.customer_type = "subscription";
        prev.credit_limit = Math.max(Number(prev.credit_limit || 0), objLimit);
        if (!prev.next_billing_date && objBillDate) {
          prev.next_billing_date = objBillDate;
        }
      } else {
        if (!prev.phone && ph) prev.phone = ph;
        if (
          (prev.building_name === "Office" ||
            prev.building_name === "Not Scanned") &&
          bldg &&
          bldg !== "OFFICE" &&
          bldg !== "NOT SCANNED"
        ) {
          prev.building_name = obj.building_name;
        }
        prev.credit_limit = Math.max(Number(prev.credit_limit || 0), objLimit);
        if (!prev.next_billing_date && objBillDate) {
          prev.next_billing_date = objBillDate;
        }
        prev.db_outstanding = Math.max(
          Number(prev.db_outstanding || 0),
          Number(obj.outstanding || 0),
        );
      }
    };

    if (typeof db !== "undefined" && db) {
      const snap = await db.collection("customers_rows").get();
      snap.forEach((doc) => {
        const d = doc.data();
        putCust({
          id: doc.id,
          customer_name: d.customer_name || d.name || "Customer",
          building_name:
            d.building_name || d.buildingName || d.company || "Office",
          phone: d.phone || d.mobile || cleanPhone10(doc.id),
          customer_type: d.customer_type || d.type || "hot",
          credit_limit: d.credit_limit ?? d.custom_credit_limit ?? 0,
          next_billing_date: d.next_billing_date || "",
          outstanding: d.outstanding || 0,
          created_at: d.created_at || "",
          updated_at: d.updated_at || d.created_at || "",
        });
      });
    }

    (window.cachedSubscriptions || []).forEach((s) => {
      const bldgTitle = s.buildingName || s.name || "Corporate Client";
      putCust({
        id: s.id,
        customer_name: bldgTitle,
        building_name: bldgTitle,
        phone: s.phone || "",
        customer_type: "subscription",
        credit_limit: s.credit_limit ?? s.custom_credit_limit ?? 0,
        next_billing_date: s.next_billing_date || "",
        outstanding:
          String(s.payment_status || "").toLowerCase() === "paid"
            ? 0
            : Number(s.price || 0),
        created_at: s.startDate || s.createdAt || "",
        updated_at: s.updatedAt || s.createdAt || "",
      });
    });

    (window.subscriptionLedgerCache || []).forEach((r) => {
      putCust({
        id: r.subId || r.id,
        customer_name: r.customer_name || r.building_name || "Customer",
        building_name: r.building_name || "Office",
        phone: r.phone || "",
        customer_type: r.customer_type || "hot",
        outstanding: 0,
        created_at: r.period_range || r.created_at || "",
        updated_at: r.created_at || r.period_range || "",
      });
    });

    window.getUnifiedAllOrders().forEach((o) => {
      putCust({
        id: o.phone || o.id,
        customer_name: o.customer_name || "Customer",
        building_name: o.building_name || "Office",
        phone: o.phone || "",
        customer_type: "hot",
        outstanding: o._isPaid ? 0 : Number(o.total_amount || 0),
        created_at: o.created_at || "",
        updated_at: o.created_at || "",
      });
    });

    window.cachedCustomers = Array.from(map.values());
    cachedCustomers = window.cachedCustomers;
    window.cachedCustomers.forEach((c) => {
      c.outstanding = Number(computeDayWiseStatement(c).closingBalance || 0);
    });

    renderCrmTable();
    renderMasterLedger();
    if (typeof renderDashboards === "function") renderDashboards();
  } catch (e) {
    console.error("CRM load error:", e);
  }
}
window.loadCustomersCRM = loadCustomersCRM;

function renderCrmTable() {
  const host = document.getElementById("master-sub-crm");
  if (!host) return;

  const isFranOnly =
    typeof window.isCurrentUserFranchiseOnly === "function" &&
    window.isCurrentUserFranchiseOnly();

  const st = window.crmViewState;
  const list = [...(window.cachedCustomers || [])];

  if (st.sort === "high") {
    list.sort(
      (a, b) =>
        Number(computeDayWiseStatement(b).totalVolume || 0) -
        Number(computeDayWiseStatement(a).totalVolume || 0),
    );
  } else {
    list.sort((a, b) => {
      const aT = new Date(a.updated_at || a.created_at || 0).getTime();
      const bT = new Date(b.updated_at || b.created_at || 0).getTime();
      return (isNaN(bT) ? 0 : bT) - (isNaN(aT) ? 0 : aT);
    });
  }

  const filtered = list.filter((c) => {
    if (
      isFranOnly &&
      typeof window.isBuildingAllowedForCurrentStaff === "function" &&
      !window.isBuildingAllowedForCurrentStaff(c.building_name)
    ) {
      return false;
    }
    const tag = detectCustomerType(c, findMatchingSub(c));
    if (st.type !== "all" && tag !== st.type) return false;
    if (st.search) {
      const q = st.search.toLowerCase().trim();
      const hay =
        `${c.customer_name || ""} ${c.phone || ""} ${c.building_name || ""} ${tag}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const rowsHtml = filtered.length
    ? filtered
        .map((c) => {
          const tag = detectCustomerType(c, findMatchingSub(c));
          const typeLabel = tag === "subscription" ? "Sub" : "Daily";
          const stmt = computeDayWiseStatement(c);
          const bal = Math.max(0, Number(stmt.closingBalance || 0));
          const adv = Math.max(0, Number(stmt.advanceCredit || 0));
          const limit = Math.max(
            0,
            Number(c.credit_limit ?? c.custom_credit_limit ?? 0),
          );
          const avail = Math.max(0, limit - bal);

          const dueDisplay =
            bal > 0
              ? `<span style="color:#f87171; font-weight:900;">₹${bal.toLocaleString("en-IN")}</span>`
              : adv > 0
                ? `<span style="color:#38bdf8; font-weight:900;">+₹${adv.toLocaleString("en-IN")} Cr</span>`
                : `<span style="color:#34d399; font-weight:800;">₹0</span>`;

          const bldgTxt = c.building_name || "Office";
          const phoneTxt = c.phone || "-";

          return `
            <tr>
              <td style="white-space:normal;">
                <strong style="font-size:13px; color:var(--text-main); display:block;">${c.customer_name || "Customer"}</strong>
                <span style="font-size:11px; color:var(--text-muted);">${bldgTxt} • ${phoneTxt}</span>
              </td>
              <td><span class="pill">${typeLabel}</span></td>
              <td style="font-weight:800; color:#c084fc;">₹${limit.toLocaleString("en-IN")}</td>
              <td style="font-weight:800; color:#38bdf8;">₹${avail.toLocaleString("en-IN")}</td>
              <td style="font-weight:800; color:#34d399;">₹${Number(stmt.totalCredit || 0).toLocaleString("en-IN")}</td>
              <td>${dueDisplay}</td>
              <td>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                  ${
                    !isFranOnly
                      ? `<button type="button" class="btn" style="padding:5px 10px; font-size:11px; background:var(--surface-hover); border:1px solid var(--border);" onclick="openEditCustomerModal('${c.id}')">Edit</button>`
                      : ""
                  }
                  <button type="button" class="btn" style="padding:5px 10px; font-size:11px; background:#10b981; color:#060913;" onclick="sendShortDueReminderWA('${c.id}')">Reminder</button>
                  ${
                    !isFranOnly
                      ? `<button type="button" class="btn" style="padding:5px 10px; font-size:11px; background:#f59e0b; color:#060913; font-weight:900;" onclick="openCustomerExactLedger('${c.id}')">Ledger</button>`
                      : ""
                  }
                </div>
              </td>
            </tr>
          `;
        })
        .join("")
    : `<tr><td colspan="7" style="text-align:center; color:var(--text-muted); padding:16px;">No records.</td></tr>`;

  host.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
      <div style="display:flex; gap:6px; flex-wrap:wrap;">
        <button type="button" class="filter-btn ${st.type === "all" ? "active" : ""}" onclick="window.crmViewState.type='all'; renderCrmTable();">All</button>
        <button type="button" class="filter-btn ${st.type === "subscription" ? "active" : ""}" onclick="window.crmViewState.type='subscription'; renderCrmTable();">Subscription</button>
        <button type="button" class="filter-btn ${st.type === "hot" ? "active" : ""}" onclick="window.crmViewState.type='hot'; renderCrmTable();">Daily</button>
      </div>
      <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
        <button type="button" class="filter-btn ${st.sort === "lifo" ? "active" : ""}" onclick="window.crmViewState.sort='lifo'; renderCrmTable();">Latest</button>
        <button type="button" class="filter-btn ${st.sort === "high" ? "active" : ""}" onclick="window.crmViewState.sort='high'; renderCrmTable();">High</button>
        <input type="text" placeholder="Search..." value="${st.search}" oninput="window.crmViewState.search=this.value; renderCrmTable();" style="padding:5px 8px; font-size:12px; width:145px;" />
        ${
          !isFranOnly
            ? `<button type="button" class="btn" style="padding:6px 12px; font-size:11px; background:#34d399; color:#060913;" onclick="openAddCustomerModal()">+ Add</button>`
            : ""
        }
      </div>
    </div>
    <div class="table-box">
      <table>
        <thead>
          <tr>
            <th>Customer &amp; Building</th>
            <th>Type</th>
            <th>Credit Limit</th>
            <th>Available</th>
            <th>Paid</th>
            <th>Due</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;
}
window.renderCrmTable = renderCrmTable;

// ============================================================================
// TOP METRIC CARDS & SIMPLE REVENUE / COLLECTION / DUE BREAKUP
// ============================================================================
function renderDashboards() {
  const allOrders = window.getUnifiedAllOrders();
  const now = new Date();
  const todayStr = now.toDateString();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const todayDayName = dayNames[now.getDay()];

  let todayRev = 0;
  let todayOrdersCount = 0;
  let ordersCollectedRev = 0;

  allOrders.forEach((o) => {
    const amt = Number(o.total_amount || 0);
    const isToday =
      typeof window.isOrderToday === "function"
        ? window.isOrderToday(o)
        : new Date(o.created_at || o.date || Date.now()).toDateString() ===
          todayStr;
    if (isToday) {
      todayRev += amt;
      todayOrdersCount++;
    }
    if (o._isPaid) ordersCollectedRev += amt;
  });

  const subLedgerCredits = (window.subscriptionLedgerCache || []).reduce(
    (sum, r) => {
      const cr =
        r.credit_amount !== undefined
          ? Number(r.credit_amount || 0)
          : Number(r.paid_amount || 0);
      return sum + (cr > 0 ? cr : 0);
    },
    0,
  );

  const allSubs = (window.cachedSubscriptions || []).filter(
    (s) =>
      !String(s.status || "")
        .toLowerCase()
        .includes("cancel"),
  );

  let subDueTotal = 0;
  let todayScheduledSubRev = 0;
  let todayScheduledSubCount = 0;

  allSubs.forEach((sub) => {
    const st = String(sub.status || "Active").toLowerCase();
    const paySt = String(sub.payment_status || "Pending").toLowerCase();
    if (paySt !== "paid") subDueTotal += Number(sub.price || 0);

    if (!st.includes("pause") && now.getDay() !== 0) {
      const rawStart = String(
        sub.startDate || sub.createdAt || sub.created_at || todayIso,
      ).slice(0, 10);
      const opDays =
        Array.isArray(sub.operatingDays) && sub.operatingDays.length > 0
          ? sub.operatingDays
          : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      if (rawStart <= todayIso && opDays.includes(todayDayName)) {
        const mQty = Number(sub.morningQty ?? sub.morning_cups ?? 0);
        const eQty = Number(sub.eveningQty ?? sub.evening_cups ?? 0);
        const rate = Number(sub.unitPrice || sub.ratePerCup || 12);
        todayScheduledSubRev += (mQty + eQty) * rate;
        if (mQty > 0) todayScheduledSubCount++;
        if (eQty > 0) todayScheduledSubCount++;
      }
    }
  });

  todayRev += todayScheduledSubRev;
  todayOrdersCount += todayScheduledSubCount;

  const collectedRev = ordersCollectedRev + subLedgerCredits;
  const nonSubCustomerDue = (window.cachedCustomers || []).reduce((sum, c) => {
    const cType = detectCustomerType(c, findMatchingSub(c));
    if (cType === "subscription") return sum;
    const bal = Number(
      computeDayWiseStatement(c).closingBalance ?? c.outstanding ?? 0,
    );
    return sum + Math.max(0, bal);
  }, 0);

  const finalReceivables = Math.max(0, nonSubCustomerDue + subDueTotal);
  const finalTotalRev = collectedRev + finalReceivables;
  const activeSubsCount = allSubs.filter(
    (s) => String(s.status || "Active").toLowerCase() === "active",
  ).length;

  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.innerText = val;
  };

  setTxt("stat-today-rev", "₹" + todayRev.toLocaleString("en-IN"));
  setTxt("stat-today-orders", todayOrdersCount);
  setTxt("stat-total-rev", "₹" + finalTotalRev.toLocaleString("en-IN"));
  setTxt("stat-received", "₹" + collectedRev.toLocaleString("en-IN"));
  setTxt("stat-receivables", "₹" + finalReceivables.toLocaleString("en-IN"));
  setTxt("stat-active-count", activeSubsCount);
}
window.renderDashboards = renderDashboards;

window.openRevenueBreakupModal = function (focusMode = "all") {
  const modal = document.getElementById("detail-modal");
  const titleEl = document.getElementById("modal-title");
  const bodyEl = document.getElementById("modal-body");
  if (!modal || !titleEl || !bodyEl) return;

  const now = new Date();
  const todayStr = now.toDateString();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const todayDayName = dayNames[now.getDay()];

  const allOrders = window.getUnifiedAllOrders();

  if (focusMode === "today") {
    titleEl.innerText = `📅 Today's Revenue (${todayIso})`;

    const todaySubItems = [];
    let todaySubTotal = 0;

    (window.cachedSubscriptions || [])
      .filter(
        (s) =>
          !String(s.status || "")
            .toLowerCase()
            .includes("cancel") &&
          !String(s.status || "")
            .toLowerCase()
            .includes("pause"),
      )
      .forEach((sub) => {
        if (now.getDay() === 0) return;
        const rawStart = String(
          sub.startDate || sub.createdAt || sub.created_at || todayIso,
        ).slice(0, 10);
        const opDays =
          Array.isArray(sub.operatingDays) && sub.operatingDays.length > 0
            ? sub.operatingDays
            : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
        if (rawStart > todayIso || !opDays.includes(todayDayName)) return;

        const mQty = Number(sub.morningQty ?? sub.morning_cups ?? 0);
        const eQty = Number(sub.eveningQty ?? sub.evening_cups ?? 0);
        const rate = Number(sub.unitPrice || sub.ratePerCup || 12);
        const label = sub.buildingName || sub.name || "Subscription";

        if (mQty > 0) {
          const amt = mQty * rate;
          todaySubTotal += amt;
          todaySubItems.push({
            title: `${label} — Morning Batch`,
            sub: `${mQty} cups × ₹${rate}`,
            amount: amt,
          });
        }
        if (eQty > 0) {
          const amt = eQty * rate;
          todaySubTotal += amt;
          todaySubItems.push({
            title: `${label} — Evening Batch`,
            sub: `${eQty} cups × ₹${rate}`,
            amount: amt,
          });
        }
      });

    const todayDailyOrders = allOrders.filter((o) =>
      typeof window.isOrderToday === "function"
        ? window.isOrderToday(o)
        : new Date(o.created_at || o.date || Date.now()).toDateString() ===
          todayStr,
    );
    const todayDailyTotal = todayDailyOrders.reduce(
      (sum, o) => sum + Number(o.total_amount || 0),
      0,
    );
    const grandToday = todaySubTotal + todayDailyTotal;

    const subHtml = todaySubItems.length
      ? todaySubItems
          .map(
            (it) => `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:9px 11px; border-radius:8px; background:var(--bg-main); border:1px solid var(--border); font-size:12px;">
              <div>
                <strong>${it.title}</strong>
                <div style="font-size:11px; color:var(--text-muted);">${it.sub}</div>
              </div>
              <strong style="color:var(--accent); font-size:13px;">₹${it.amount.toLocaleString("en-IN")}</strong>
            </div>`,
          )
          .join("")
      : `<div style="font-size:12px; color:var(--text-muted);">No scheduled subscription batches for today.</div>`;

    const dailyHtml = todayDailyOrders.length
      ? todayDailyOrders
          .map(
            (o) => `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:9px 11px; border-radius:8px; background:var(--bg-main); border:1px solid var(--border); font-size:12px;">
              <div>
                <strong>${o.customer_name || "Customer"}</strong> <small style="color:var(--text-muted);">(${o.building_name || "Office"})</small>
                <div style="font-size:11px; color:var(--text-muted);">${getOrderItemsSummaryWithQty(o)}</div>
              </div>
              <strong style="color:#34d399; font-size:13px;">₹${Number(o.total_amount || 0).toLocaleString("en-IN")}</strong>
            </div>`,
          )
          .join("")
      : "";

    bodyEl.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:12px;">
        <div style="background:var(--bg-main); padding:12px 14px; border-radius:10px; border:1.5px solid var(--accent); display:flex; justify-content:space-between; align-items:center;">
          <div>
            <span style="font-size:11px; color:var(--text-muted); display:block;">TODAY REVENUE (${todayIso})</span>
            <strong style="color:var(--accent); font-size:18px;">₹${grandToday.toLocaleString("en-IN")}</strong>
          </div>
          <div style="text-align:right; font-size:11px; color:var(--text-muted);">
            <div>Subscriptions: <strong>₹${todaySubTotal.toLocaleString("en-IN")}</strong></div>
            <div>Daily Orders: <strong>₹${todayDailyTotal.toLocaleString("en-IN")}</strong></div>
          </div>
        </div>
        <div style="display:flex; flex-direction:column; gap:7px; max-height:300px; overflow-y:auto;">
          ${subHtml}
          ${dailyHtml}
        </div>
      </div>
    `;
    modal.style.display = "flex";
    return;
  }

  const dailyPaid = allOrders.reduce(
    (sum, o) => sum + (o._isPaid ? Number(o.total_amount || 0) : 0),
    0,
  );
  const subCredits = (window.subscriptionLedgerCache || []).filter((r) => {
    const cr =
      r.credit_amount !== undefined
        ? Number(r.credit_amount || 0)
        : Number(r.paid_amount || 0);
    return cr > 0;
  });
  const subPaid = subCredits.reduce(
    (sum, r) =>
      sum +
      Number(
        r.credit_amount !== undefined ? r.credit_amount : r.paid_amount || 0,
      ),
    0,
  );
  const allSubs = (window.cachedSubscriptions || []).filter(
    (s) =>
      !String(s.status || "")
        .toLowerCase()
        .includes("cancel"),
  );
  const subDue = allSubs.reduce(
    (sum, s) =>
      String(s.payment_status || "Pending").toLowerCase() !== "paid"
        ? sum + Number(s.price || 0)
        : sum,
    0,
  );
  const subTotal = subPaid + subDue;

  let dailyDue = 0;
  const dueEntries = [];
  allSubs.forEach((s) => {
    const dueVal =
      String(s.payment_status || "Pending").toLowerCase() !== "paid"
        ? Number(s.price || 0)
        : 0;
    if (dueVal > 0) {
      dueEntries.push({
        name: s.buildingName || s.name || "Subscription",
        detail: `${s.period || "Weekly"} Cycle Due`,
        amount: dueVal,
      });
    }
  });
  (window.cachedCustomers || []).forEach((c) => {
    if (detectCustomerType(c, findMatchingSub(c)) === "subscription") return;
    const bal = Math.max(
      0,
      Number(computeDayWiseStatement(c).closingBalance ?? c.outstanding ?? 0),
    );
    if (bal > 0) {
      dailyDue += bal;
      dueEntries.push({
        name: c.customer_name || "Customer",
        detail: c.building_name || "Office",
        amount: bal,
      });
    }
  });

  const dailyTotal = dailyPaid + dailyDue;
  const grandPaid = dailyPaid + subPaid;
  const grandDue = dailyDue + subDue;
  const grandTotal = grandPaid + grandDue;

  titleEl.innerText =
    focusMode === "pending" ? "⏳ Pending Due Summary" : "💰 Revenue Summary";

  const dueListHtml = dueEntries.length
    ? dueEntries
        .map(
          (item) => `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:8px 10px; border-radius:8px; background:var(--bg-main); border:1px solid var(--border); font-size:12px;">
            <div>
              <strong>${item.name}</strong> <small style="color:var(--text-muted);">(${item.detail})</small>
            </div>
            <strong style="color:#f87171; white-space:nowrap;">₹${item.amount.toLocaleString("en-IN")}</strong>
          </div>`,
        )
        .join("")
    : `<div style="font-size:12px; color:#34d399;">No pending due (₹0).</div>`;

  bodyEl.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:12px;">
      <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:8px;">
        <div style="background:var(--bg-main); padding:10px; border-radius:10px; border:1.5px solid #38bdf8;">
          <span style="font-size:10px; color:var(--text-muted); display:block;">TOTAL</span>
          <strong style="color:#38bdf8; font-size:15px;">₹${grandTotal.toLocaleString("en-IN")}</strong>
        </div>
        <div style="background:var(--bg-main); padding:10px; border-radius:10px; border:1.5px solid #34d399;">
          <span style="font-size:10px; color:var(--text-muted); display:block;">PAID</span>
          <strong style="color:#34d399; font-size:15px;">₹${grandPaid.toLocaleString("en-IN")}</strong>
        </div>
        <div style="background:var(--bg-main); padding:10px; border-radius:10px; border:1.5px solid #f87171;">
          <span style="font-size:10px; color:var(--text-muted); display:block;">DUE</span>
          <strong style="color:#f87171; font-size:15px;">₹${grandDue.toLocaleString("en-IN")}</strong>
        </div>
      </div>

      <div style="background:var(--surface-hover); padding:10px 12px; border-radius:10px; border:1px solid var(--border); font-size:12px; display:flex; flex-direction:column; gap:6px;">
        <div style="display:flex; justify-content:space-between;">
          <span>☕ Subscriptions (Paid ₹${subPaid.toLocaleString("en-IN")} • Due ₹${subDue.toLocaleString("en-IN")})</span>
          <strong>₹${subTotal.toLocaleString("en-IN")}</strong>
        </div>
        <div style="display:flex; justify-content:space-between;">
          <span>⚡ Daily Orders (Paid ₹${dailyPaid.toLocaleString("en-IN")} • Due ₹${dailyDue.toLocaleString("en-IN")})</span>
          <strong>₹${dailyTotal.toLocaleString("en-IN")}</strong>
        </div>
      </div>

      <div>
        <div style="font-size:11px; font-weight:800; color:#f87171; margin-bottom:6px;">Pending Dues</div>
        <div style="display:flex; flex-direction:column; gap:6px; max-height:220px; overflow-y:auto;">${dueListHtml}</div>
      </div>
    </div>
  `;
  modal.style.display = "flex";
};
const _origJumpToLedgerSub = window.jumpToLedgerSub;
window.jumpToLedgerSub = function (filterType) {
  const ft = String(filterType || "all").toLowerCase();
  if (ft === "all" || ft === "collected" || ft === "pending") {
    window.openRevenueBreakupModal(ft);
    return;
  }
  if (typeof _origJumpToLedgerSub === "function") {
    _origJumpToLedgerSub(filterType);
  }
};
