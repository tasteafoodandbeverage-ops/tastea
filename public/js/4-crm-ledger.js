// ============================================================================
// TASTEA PRO: MASTER HUB CRM & DAY-WISE LEDGER ENGINE (A4 PRINT + CREDIT ENTRY)
// ============================================================================

window.cachedCustomers = window.cachedCustomers || [];
window.partyOrdersCache = window.partyOrdersCache || [];
window.subscriptionLedgerCache = window.subscriptionLedgerCache || [];

window.ledgerViewState = window.ledgerViewState || {
  tab: "subscription", // "subscription" | "daily_party" | "all"
  duesOnly: false,
  search: "",
  selectedKey: "",
  fromDate: "2026-07-01",
  toDate: "",
};

window.crmViewState = window.crmViewState || {
  type: "all", // "all" | "subscription" | "hot" | "party"
  sort: "lifo", // "lifo" (Latest) | "high"
  search: "",
  expanded: {},
};

// Enforce Latest by default on first CRM load unless user explicitly clicked High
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

function getSafeFormattedDate(val) {
  const d = new Date(val || Date.now());
  if (isNaN(d.getTime())) return "Active";
  if (typeof getFormattedDate === "function") {
    try {
      return getFormattedDate(d);
    } catch (e) {}
  }
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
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
  if (raw.includes("party")) return "party";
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
    if (
      String(o.order_source || "").toUpperCase() === "SUBSCRIPTION" ||
      id.startsWith("SUB_")
    ) {
      return;
    }
    if (id) seen.add(id);
    const isParty = String(o.order_source || "").toUpperCase() === "PARTY";
    const st = String(o.payment_status || o.status || "Pending").toLowerCase();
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
      _isParty: isParty,
      _isSubOrder: false,
      created_at: o.created_at || o.date || new Date().toISOString(),
    });
  });

  (window.partyOrdersCache || []).forEach((p) => {
    const id = String(p.id || "");
    if (id && seen.has(id)) return;
    if (id) seen.add(id);
    const st = String(p.payment_status || p.status || "Pending").toLowerCase();
    const isPaid = st === "paid" || st === "completed" || st === "settled";
    out.push({
      ...p,
      id,
      _collection: "party_orders_rows",
      order_source: "PARTY",
      customer_name: p.customer_name || p.customerName || "Party Customer",
      building_name: p.building_name || p.buildingName || "Office Venue",
      phone: cleanPhone10(p.customer_phone || p.phone || ""),
      total_amount: Number(p.total_amount ?? p.food_subtotal ?? 0),
      payment_status: isPaid ? "Paid" : "Pending",
      _isPaid: isPaid,
      _isParty: true,
      _isSubOrder: false,
      created_at: p.created_at || p.date || new Date().toISOString(),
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

async function loadPartyOrdersForLedger() {
  try {
    if (typeof db === "undefined" || !db) return;
    const snap = await db.collection("party_orders_rows").get();
    window.partyOrdersCache = [];
    snap.forEach((doc) =>
      window.partyOrdersCache.push({ id: doc.id, ...doc.data() }),
    );
  } catch (e) {}
}
window.loadPartyOrdersForLedger = loadPartyOrdersForLedger;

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

  // 1. All Recorded Cycle Bills, Payments & Manual Adjustments (subscription_ledger_rows)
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
      editable: Boolean(row.id),
      entryKind: isDebitRow ? "DEBIT" : "CREDIT",
      paymentMode: row.payment_mode || "",
      utrRef: row.utr_ref || "",
      date: isoDate,
      paidDate,
      timeMs: isNaN(dt.getTime()) ? 0 : dt.getTime(),
      channel: isSubAcct ? "subscription" : detectCustomerType(c),
      particulars:
        row.notes ||
        (debit > 0
          ? `Cycle / Manual Debit (${isoDate})`
          : `Payment Received (${paidDate})`),
      debit,
      credit,
    });
  });

  // 2. Legacy Fallback: Active Unpaid Subscription created before cycle-ledger logging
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
        timeMs: new Date(`${cycleIso}T09:00:00`).getTime(),
        channel: "subscription",
        particulars: `${matchedSub.period || "Weekly"} Subscription Cycle Due`,
        debit: cycleAmt,
        credit: 0,
      });
    }
  }

  // 3. Regular Hot Menu & Party Orders
  getCustomerOrders(c).forEach((ord) => {
    const amt = Number(ord.total_amount || 0);
    const isoDate = getSafeIsoDate(ord.created_at || ord.date);
    const dt = new Date(ord.created_at || `${isoDate}T12:00:00`);
    const itemsText = getOrderItemsSummaryWithQty(ord);

    events.push({
      date: isoDate,
      paidDate: ord._isPaid ? isoDate : "",
      timeMs: isNaN(dt.getTime()) ? 0 : dt.getTime(),
      channel: ord._isParty ? "party" : "daily",
      particulars: `${itemsText} (${ord.building_name || "Office"})`,
      debit: amt,
      credit: ord._isPaid ? amt : 0,
    });
  });

  // 4. Legacy Customer Opening Due Fallback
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
// EDIT CUSTOMER & ADD CREDIT / DUE MODALS (FROM CRM & LEDGER)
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
            <option value="hot" ${currentType === "hot" ? "selected" : ""}>Hot Menu</option>
            <option value="subscription" ${currentType === "subscription" ? "selected" : ""}>Subscription</option>
            <option value="party" ${currentType === "party" ? "selected" : ""}>Party</option>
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
      showToast(`Customer & Credit Limit (₹${credit_limit}) updated! ✅`);
    }
    await loadCustomersCRM();
  } catch (e) {
    console.error("Edit customer error:", e);
    if (typeof showToast === "function")
      showToast("Failed to update customer.", "danger");
  }
};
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

window.deleteCustomerRecord = async function (customerId) {
  const c = (window.cachedCustomers || []).find(
    (x) => String(x.id) === String(customerId),
  );
  if (!c) return;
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
window.openCustomerCreditModal = function (customerId, defaultKind = "CREDIT") {
  const c = (window.cachedCustomers || []).find(
    (x) => String(x.id) === String(customerId),
  );
  if (!c) return;

  const stmt = computeDayWiseStatement(c);
  const dueBal = Math.max(0, Number(stmt.closingBalance || 0));
  const advCred = Math.max(0, Number(stmt.advanceCredit || 0));
  const creditLimit = Math.max(
    0,
    Number(c.credit_limit ?? c.custom_credit_limit ?? 0),
  );
  const availCredit = Math.max(0, creditLimit - dueBal);
  const billingDateStr =
    c.next_billing_date || c.credit_billing_day || "Saturday";
  const todayIso = new Date().toISOString().slice(0, 10);

  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText =
      `💳 Credit / Balance: ${c.customer_name || "Customer"}`;
  }
  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="display:flex; flex-direction:column; gap:10px;">
        <div style="background:var(--surface-hover); padding:10px 12px; border-radius:10px; border:1px solid var(--border); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; font-size:12px;">
          <div>
            <span>🏢 <strong>${c.building_name || "Office"}</strong> (${c.phone || "-"})</span>
            <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">
              Limit: <strong style="color:#c084fc;">₹${creditLimit.toLocaleString("en-IN")}</strong> •
              Available: <strong style="color:#38bdf8;">₹${availCredit.toLocaleString("en-IN")}</strong> •
              Bill: <strong>${billingDateStr}</strong>
            </div>
          </div>
          <span>
            Due: <strong style="color:${dueBal > 0 ? "#f87171" : "#34d399"};">₹${dueBal.toLocaleString("en-IN")}</strong>
            ${advCred > 0 ? ` • <strong style="color:#38bdf8;">Credit: ₹${advCred.toLocaleString("en-IN")}</strong>` : ""}
          </span>
        </div>

        <div>
          <label style="font-size:11px; color:var(--accent); font-weight:800; display:block; margin-bottom:4px;">1. Transaction Type *</label>
          <select id="crm-credit-kind" style="padding:9px; font-weight:700;">
            <option value="CREDIT" ${defaultKind === "CREDIT" ? "selected" : ""}>🟢 Credit / Payment Received (Reduces Due / Adds Credit)</option>
            <option value="DEBIT" ${defaultKind === "DEBIT" ? "selected" : ""}>🟠 Add Due / Credit Sale (Adds Balance Due)</option>
          </select>
        </div>

        <div class="form-grid-2">
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Amount (₹) *</label>
            <input type="number" id="crm-credit-amt" min="1" value="${dueBal > 0 ? dueBal : ""}" placeholder="e.g. 2500" />
          </div>
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Entry Date *</label>
            <input type="date" id="crm-credit-date" value="${todayIso}" />
          </div>
        </div>

        <div class="form-grid-2">
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Payment Mode</label>
            <select id="crm-credit-mode" style="padding:9px; font-weight:700;">
              <option value="UPI / GPay">UPI / GPay</option>
              <option value="Cash">Cash</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Adjustment">Adjustment</option>
            </select>
          </div>
          <div>
            <label style="font-size:11px; color:var(--text-muted);">UTR / Ref # (Optional)</label>
            <input type="text" id="crm-credit-utr" placeholder="e.g. 432198765432" />
          </div>
        </div>

        <div>
          <label style="font-size:11px; color:var(--text-muted);">Notes / Particulars</label>
          <input type="text" id="crm-credit-note" placeholder="e.g. Partial UPI Payment / Cash Received" />
        </div>

        <button type="button" class="btn" style="width:100%; padding:12px; background:#34d399; color:#060913; font-weight:900;" onclick="saveCustomerCreditEntry('${c.id}')">
          ✅ Save Credit Entry
        </button>
      </div>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";
};
window.edit_ledger_voucher = function (entryId) {
  const row = (window.subscriptionLedgerCache || []).find(
    (x) => String(x.id) === String(entryId),
  );
  if (!row) return;

  const isDebit =
    String(row.entry_kind || "").toUpperCase() === "DEBIT" ||
    String(row.event_type || "")
      .toUpperCase()
      .includes("DEBIT") ||
    String(row.event_type || "").toUpperCase() === "SUBSCRIPTION_CYCLE_BILLED";
  const curAmt = isDebit
    ? Number(row.debit_amount ?? row.billed_amount ?? 0)
    : Number(row.credit_amount ?? row.paid_amount ?? 0);
  const curDate = getSafeIsoDate(
    row.payment_date || row.period_range || row.created_at,
  );

  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText = `✏️ Edit Ledger Entry`;
  }
  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="display:flex; flex-direction:column; gap:10px;">
        <div>
          <label style="font-size:11px; color:var(--text-muted);">Entry Type</label>
          <select id="edit-vch-kind" style="padding:9px; font-weight:700;">
            <option value="CREDIT" ${!isDebit ? "selected" : ""}>🟢 Credit (Payment Received)</option>
            <option value="DEBIT" ${isDebit ? "selected" : ""}>🟠 Debit (Bill / Due)</option>
          </select>
        </div>
        <div class="form-grid-2">
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Amount (₹) *</label>
            <input type="number" id="edit-vch-amt" value="${curAmt}" min="1" />
          </div>
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Date *</label>
            <input type="date" id="edit-vch-date" value="${curDate}" />
          </div>
        </div>
        <div>
          <label style="font-size:11px; color:var(--text-muted);">Particulars / Notes</label>
          <input type="text" id="edit-vch-note" value="${String(row.notes || "").replace(/"/g, "&quot;")}" />
        </div>
        <div style="display:flex; gap:8px; margin-top:4px;">
          <button type="button" class="btn" style="flex:1; background:#34d399; color:#060913; padding:11px; font-weight:900;" onclick="save_edited_ledger_voucher('${row.id}')">✅ Save Changes</button>
          <button type="button" class="btn btn-danger" style="padding:11px 14px; font-weight:900;" onclick="delete_ledger_voucher('${row.id}')">🗑️ Delete</button>
        </div>
      </div>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";
};

async function refreshCustomerBalanceAfterVoucherChange(rowObj) {
  const rPh = cleanPhone10(rowObj?.phone);
  const rBldg = normalizeNameKey(rowObj?.building_name || rowObj?.buildingName);
  const rName = normalizeNameKey(rowObj?.customer_name || rowObj?.name);

  const cust = (window.cachedCustomers || []).find((c) => {
    const cPh = cleanPhone10(c.phone);
    const cBldg = normalizeNameKey(c.building_name || c.buildingName);
    const cName = normalizeNameKey(c.customer_name || c.name);
    return (
      (cPh && rPh && cPh === rPh) ||
      (cBldg && rBldg && cBldg !== "OFFICE" && cBldg === rBldg) ||
      (cName && rName && cName === rName)
    );
  });

  if (cust) {
    const stmt = computeDayWiseStatement(cust);
    const nextBal = Math.max(0, Number(stmt.closingBalance || 0));
    const advCred = Math.max(0, Number(stmt.advanceCredit || 0));
    cust.db_outstanding = nextBal;
    cust.outstanding = nextBal;
    cust.available_credit = advCred;

    const ph = cleanPhone10(cust.phone);
    if (ph.length === 10 && typeof db !== "undefined" && db) {
      await db
        .collection("customers_rows")
        .doc(ph)
        .set(
          { outstanding: nextBal, available_credit: advCred },
          { merge: true },
        )
        .catch(() => {});
    }
  }

  renderMasterLedger();
  renderCrmTable();
  if (typeof renderDashboards === "function") renderDashboards();
}

window.save_edited_ledger_voucher = async function (entryId) {
  const row = (window.subscriptionLedgerCache || []).find(
    (x) => String(x.id) === String(entryId),
  );
  if (!row || typeof db === "undefined" || !db) return;

  const kind = document.getElementById("edit-vch-kind")?.value || "CREDIT";
  const amt = Number(document.getElementById("edit-vch-amt")?.value || 0);
  const dt =
    document.getElementById("edit-vch-date")?.value ||
    new Date().toISOString().slice(0, 10);
  const notes = document.getElementById("edit-vch-note")?.value.trim() || "";
  if (isNaN(amt) || amt <= 0) {
    return showToast("Enter a valid amount greater than ₹0.", "danger");
  }

  const isDebit = kind === "DEBIT";
  const updates = {
    entry_kind: isDebit ? "DEBIT" : "CREDIT",
    event_type: isDebit ? "MANUAL_DEBIT" : "SETTLED_PAYMENT",
    period_range: dt,
    payment_date: isDebit ? "" : dt,
    debit_amount: isDebit ? amt : 0,
    billed_amount: isDebit ? amt : 0,
    credit_amount: isDebit ? 0 : amt,
    paid_amount: isDebit ? 0 : amt,
    notes:
      notes || (isDebit ? `Manual Debit (${dt})` : `Payment Received (${dt})`),
    updated_at: new Date().toISOString(),
  };

  try {
    await db
      .collection("subscription_ledger_rows")
      .doc(String(entryId))
      .set(updates, { merge: true });
    Object.assign(row, updates);
    closeDetailModal();
    showToast("Ledger entry updated! ✅");
    await refreshCustomerBalanceAfterVoucherChange(row);
  } catch (e) {
    showToast("Failed to update ledger entry.", "danger");
  }
};

window.delete_ledger_voucher = async function (entryId) {
  const row = (window.subscriptionLedgerCache || []).find(
    (x) => String(x.id) === String(entryId),
  );
  if (
    !confirm(
      "Delete this ledger entry permanently? Balances will recalculate automatically.",
    )
  ) {
    return;
  }
  try {
    await db
      .collection("subscription_ledger_rows")
      .doc(String(entryId))
      .delete();
    window.subscriptionLedgerCache = (
      window.subscriptionLedgerCache || []
    ).filter((x) => String(x.id) !== String(entryId));
    closeDetailModal();
    showToast("🗑️ Ledger entry deleted & balance recalculated!");
    await refreshCustomerBalanceAfterVoucherChange(row);
  } catch (e) {
    showToast("Failed to delete ledger entry.", "danger");
  }
};

window.saveCustomerCreditEntry = async function (customerId) {
  const c = (window.cachedCustomers || []).find(
    (x) => String(x.id) === String(customerId),
  );
  if (!c || typeof db === "undefined" || !db) return;

  const kind = document.getElementById("crm-credit-kind")?.value || "CREDIT";
  const amt = Number(document.getElementById("crm-credit-amt")?.value || 0);
  const entryDate =
    document.getElementById("crm-credit-date")?.value ||
    new Date().toISOString().slice(0, 10);
  const rawNote = document.getElementById("crm-credit-note")?.value.trim();

  if (isNaN(amt) || amt <= 0) {
    return typeof showToast === "function"
      ? showToast("Please enter a valid amount greater than ₹0.", "danger")
      : alert("Please enter a valid amount.");
  }
  const payMode =
    document.getElementById("crm-credit-mode")?.value || "UPI / GPay";
  const utrRef = document.getElementById("crm-credit-utr")?.value.trim() || "";

  const isDuplicate = (window.subscriptionLedgerCache || []).some((row) => {
    const rDate = getSafeIsoDate(
      row.payment_date || row.period_range || row.created_at,
    );
    const rAmt =
      kind === "DEBIT"
        ? Number(row.debit_amount ?? row.billed_amount ?? 0)
        : Number(row.credit_amount ?? row.paid_amount ?? 0);
    const sameParty =
      (cleanPhone10(row.phone) &&
        cleanPhone10(row.phone) === cleanPhone10(c.phone)) ||
      normalizeNameKey(row.building_name) === normalizeNameKey(c.building_name);
    return sameParty && rDate === entryDate && rAmt === amt;
  });

  if (
    isDuplicate &&
    !confirm(
      `⚠️ Duplicate Warning: A ${kind} entry of ₹${amt} on ${entryDate} already exists for ${c.customer_name}. Save anyway?`,
    )
  ) {
    return;
  }
  const prevStmt = computeDayWiseStatement(c);
  const wasZeroDue = Number(prevStmt.closingBalance || 0) === 0;
  const sub = findMatchingSub(c);
  const isDebit = kind === "DEBIT";
  const entryId = `LED_${isDebit ? "DR" : "CR"}_${c.id}_${Date.now()}`;
  const defaultNote = isDebit
    ? `Manual Credit Sale / Due (${entryDate})`
    : `Payment Received (${entryDate})`;

  const entry = {
    id: entryId,
    subId: sub ? String(sub.id) : String(c.id),
    bill_no: `#${isDebit ? "DR" : "CR"}-${entryDate.replace(/-/g, "")}`,
    customer_name: c.customer_name || "Customer",
    building_name: c.building_name || "Office",
    phone: cleanPhone10(c.phone),
    customer_type: detectCustomerType(c, sub),
    period: isDebit ? "Manual Debit" : "Credit",
    period_range: entryDate,
    payment_date: isDebit ? "" : entryDate,
    entry_kind: isDebit ? "DEBIT" : "CREDIT",
    event_type: isDebit ? "MANUAL_DEBIT" : "SETTLED_PAYMENT",
    is_advance_credit: !isDebit && wasZeroDue,
    debit_amount: isDebit ? amt : 0,
    credit_amount: isDebit ? 0 : amt,
    billed_amount: isDebit ? amt : 0,
    paid_amount: isDebit ? 0 : amt,
    payment_mode: isDebit ? "" : payMode,
    utr_ref: utrRef,
    notes:
      rawNote ||
      `${defaultNote}${!isDebit ? ` • ${payMode}` : ""}${utrRef ? ` (Ref: ${utrRef})` : ""}`,
    created_at: new Date(`${entryDate}T18:30:00`).toISOString(),
  };

  try {
    window.subscriptionLedgerCache = window.subscriptionLedgerCache || [];
    window.subscriptionLedgerCache.unshift(entry);
    await db.collection("subscription_ledger_rows").doc(entryId).set(entry);

    const updatedStmt = computeDayWiseStatement(c);
    const nextBal = Math.max(0, Number(updatedStmt.closingBalance || 0));
    const advCred = Math.max(0, Number(updatedStmt.advanceCredit || 0));
    const ph = cleanPhone10(c.phone);

    if (ph.length === 10) {
      await db
        .collection("customers_rows")
        .doc(ph)
        .set(
          {
            customer_name: c.customer_name || "Customer",
            building_name: c.building_name || "Office",
            phone: ph,
            customer_type: detectCustomerType(c, sub),
            outstanding: nextBal,
            available_credit: advCred,
            updated_at: new Date().toISOString(),
          },
          { merge: true },
        )
        .catch(() => {});
    }

    c.db_outstanding = nextBal;
    c.outstanding = nextBal;
    c.available_credit = advCred;

    closeDetailModal();
    if (typeof showToast === "function") {
      showToast(
        advCred > 0
          ? `Credit Balance: +₹${advCred.toLocaleString("en-IN")}! ✅`
          : `${isDebit ? "Added Due" : "Added Credit"} ₹${amt.toLocaleString("en-IN")}! Due: ₹${nextBal.toLocaleString("en-IN")}`,
      );
    }
    renderCrmTable();
    renderMasterLedger();
    if (typeof renderDashboards === "function") renderDashboards();
  } catch (e) {
    console.error("Save credit entry error:", e);
    if (typeof showToast === "function")
      showToast("Failed to save entry.", "danger");
  }
};

window.openCustomerExactLedger = function (customerId) {
  const c = (window.cachedCustomers || []).find(
    (x) => String(x.id) === String(customerId),
  );
  if (!c) return;

  const sub = findMatchingSub(c);
  const cType = detectCustomerType(c, sub);
  const accKey = getAccountKey(c);

  window.ledgerViewState.tab =
    cType === "subscription" ? "subscription" : "daily_party";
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
// CREDIT ENTRY, PRINT & LEDGER VIEW
// ============================================================================

window.settleCustomerWithDate = async function (customerId) {
  const c = (window.cachedCustomers || []).find((x) => x.id === customerId);
  if (!c || typeof db === "undefined" || !db) return;

  await loadSubscriptionLedgerHistory();
  const stmt = computeDayWiseStatement(c);
  const curBal = Math.max(0, Number(stmt.closingBalance || 0));

  const payDate =
    document.getElementById("ledger-settled-date")?.value ||
    new Date().toISOString().slice(0, 10);
  if (curBal <= 0) {
    return typeof showToast === "function"
      ? showToast("Balance is already ₹0.", "info")
      : alert("Balance is already ₹0.");
  }
  const rawPayAmt = Number(
    document.getElementById("ledger-settled-amt")?.value ?? curBal,
  );
  const payAmt = Math.max(
    0,
    Math.min(curBal, isNaN(rawPayAmt) ? curBal : rawPayAmt),
  );

  if (payAmt <= 0) {
    return typeof showToast === "function"
      ? showToast("Balance is already ₹0.", "info")
      : alert("Balance is already ₹0.");
  }

  if (
    !confirm(
      `Confirm Credit of ₹${payAmt.toLocaleString("en-IN")} on ${payDate} for ${c.customer_name || "Customer"}?`,
    )
  ) {
    return;
  }

  const sub = findMatchingSub(c);
  const crId = `LED_CR_${c.id}_${Date.now()}`;
  const crEntry = {
    id: crId,
    subId: sub ? String(sub.id) : String(c.id),
    bill_no: `#CR-${payDate.replace(/-/g, "")}`,
    customer_name: c.customer_name || "Customer",
    building_name: c.building_name || "Office",
    phone: cleanPhone10(c.phone),
    customer_type: detectCustomerType(c, sub),
    period: "Credit Entry",
    period_range: payDate,
    payment_date: payDate,
    entry_kind: "CREDIT",
    event_type: "SETTLED_PAYMENT",
    debit_amount: 0,
    credit_amount: payAmt,
    billed_amount: 0,
    paid_amount: payAmt,
    notes: `Payment Received on ${payDate}`,
    created_at: new Date(`${payDate}T18:30:00`).toISOString(),
  };

  window.subscriptionLedgerCache = window.subscriptionLedgerCache || [];
  window.subscriptionLedgerCache.unshift(crEntry);
  await db.collection("subscription_ledger_rows").doc(crId).set(crEntry);

  const nextBal = Math.max(0, curBal - payAmt);
  const ph = cleanPhone10(c.phone);
  if (ph.length === 10) {
    await db
      .collection("customers_rows")
      .doc(ph)
      .set(
        {
          customer_name: c.customer_name,
          building_name: c.building_name,
          phone: ph,
          outstanding: nextBal,
          last_payment_date: payDate,
        },
        { merge: true },
      )
      .catch(() => {});
  }
  c.db_outstanding = nextBal;
  c.outstanding = nextBal;

  if (sub && nextBal === 0) {
    sub.payment_status = "Paid";
    await db
      .collection("subscriptions_rows")
      .doc(String(sub.id))
      .set({ payment_status: "Paid", lastPaidDate: payDate }, { merge: true })
      .catch(() => {});
  }

  if (typeof showToast === "function") {
    showToast(
      `Credited ₹${payAmt.toLocaleString("en-IN")} on ${payDate}! Balance: ₹${nextBal.toLocaleString("en-IN")}`,
    );
  }
  await renderMasterLedger();
  await loadCustomersCRM();
};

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

  const rowsHtml = stmt.rows
    .map(
      (r) => `
      <tr>
        <td>${r.date}${r.paidDate ? ` (Paid ${r.paidDate})` : ""}</td>
        <td>${r.particulars}</td>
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
          .sum { display: flex; gap: 16px; margin-bottom: 12px; font-weight: 700; }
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
          <span>Opening: ₹${stmt.openingBalance.toLocaleString("en-IN")}</span>
          <span>Total Debit: ₹${stmt.totalDebit.toLocaleString("en-IN")}</span>
          <span>Total Credit: ₹${stmt.totalCredit.toLocaleString("en-IN")}</span>
          <span>Balance: ₹${bal.toLocaleString("en-IN")}</span>
        </div>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Particulars</th>
              <th style="text-align:right;">Debit</th>
              <th style="text-align:right;">Credit</th>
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
  window.ledgerViewState.tab = tabKey || "subscription";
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
  const fEl = document.getElementById("ledger-stmt-from");
  const tEl = document.getElementById("ledger-stmt-to");
  const fVal = (fEl && fEl.value) || window.ledgerViewState.draftFrom || "";
  const tVal = (tEl && tEl.value) || window.ledgerViewState.draftTo || "";
  window.ledgerViewState.fromDate = isValidFullIsoDate(fVal) ? fVal : "";
  window.ledgerViewState.toDate = isValidFullIsoDate(tVal) ? tVal : "";
  renderMasterLedger();
};

window.setLedgerJuly1ToToday = function () {
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  window.ledgerViewState.fromDate = "2026-07-01";
  window.ledgerViewState.toDate = todayStr;
  window.ledgerViewState.draftFrom = "2026-07-01";
  window.ledgerViewState.draftTo = todayStr;
  renderMasterLedger();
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
    Promise.all([
      loadSubscriptionLedgerHistory(),
      loadPartyOrdersForLedger(),
    ]).then(() => renderMasterLedger());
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
    if (st.tab === "daily_party" && cType === "subscription") return false;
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

  const leftCardsHtml = filteredAccounts.length
    ? filteredAccounts
        .map(({ customer, cType, allStmt, key }) => {
          const isSel = activeAcc && activeAcc.key === key;
          const bal = Number(allStmt.closingBalance || 0);
          const adv = Number(allStmt.advanceCredit || 0);
          const tag =
            cType === "subscription"
              ? "Subscription"
              : cType === "party"
                ? "Party"
                : "Daily";
          return `
            <div onclick="selectLedgerAccount('${key}')" style="cursor:pointer; padding:10px 12px; border-radius:10px; margin-bottom:8px; border:1.5px solid ${isSel ? "var(--accent)" : "var(--border)"}; background:${isSel ? "var(--surface-hover)" : "var(--bg-main)"}; display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <div>
                <div style="font-weight:800; font-size:13px;">${customer.customer_name || "Customer"} <span class="pill" style="margin-left:4px;">${tag}</span></div>
                <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">${customer.building_name || "Office"} • Dr ₹${allStmt.totalDebit.toLocaleString("en-IN")} | Cr ₹${allStmt.totalCredit.toLocaleString("en-IN")}</div>
              </div>
              <div style="text-align:right;">
                <div style="font-weight:900; font-size:14px; color:${bal > 0 ? "#f87171" : adv > 0 ? "#38bdf8" : "#34d399"};">
                  ${adv > 0 && bal === 0 ? `+₹${adv.toLocaleString("en-IN")}` : `₹${bal.toLocaleString("en-IN")}`}
                </div>
                <div style="font-size:10px; font-weight:800; color:${bal > 0 ? "#f87171" : adv > 0 ? "#38bdf8" : "#34d399"};">
                  ${bal > 0 ? "Due" : adv > 0 ? "Credit Bal" : "Zero Bal"}
                </div>
              </div>
            </div>
          `;
        })
        .join("")
    : `<div style="padding:18px; text-align:center; color:var(--text-muted); background:var(--bg-main); border-radius:10px;">No accounts in this view.</div>`;

  const statementRowsHtml =
    activeAcc && activeAcc.stmt.rows.length
      ? activeAcc.stmt.rows
          .map(
            (r) => `
         <tr>
           <td><strong>${r.date}</strong>${r.paidDate ? `<br><small style="color:#34d399;">Paid: ${r.paidDate}</small>` : ""}</td>
           <td style="white-space:normal; font-size:11.5px;">${r.particulars}</td>
           <td style="font-weight:800; color:var(--accent);">₹${Number(r.debit || 0).toLocaleString("en-IN")}</td>
           <td style="font-weight:800; color:#34d399;">₹${Number(r.credit || 0).toLocaleString("en-IN")}</td>
           <td style="font-weight:900; color:${r.balance > 0 ? "#f87171" : "#34d399"};">₹${Number(r.balance || 0).toLocaleString("en-IN")}</td>
           <td>
             ${
               r.editable && r.id
                 ? `<div style="display:flex; gap:4px;">
                      <button type="button" class="btn" style="padding:3px 7px; font-size:10px; background:#f59e0b !important; color:#060913 !important; font-weight:900;" onclick="edit_ledger_voucher('${r.id}')" title="Edit">✏️</button>
                      <button type="button" class="btn btn-danger" style="padding:3px 7px; font-size:10px;" onclick="delete_ledger_voucher('${r.id}')" title="Delete">🗑️</button>
                    </div>`
                 : `<span style="font-size:10px; color:var(--text-muted);">Auto</span>`
             }
           </td>
         </tr>
       `,
          )
          .join("")
      : `<tr><td colspan="6" style="text-align:center; color:var(--text-muted); padding:16px;">No day-wise entries found.</td></tr>`;

  panel.innerHTML = `
    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <button type="button" class="filter-btn ${st.tab === "subscription" ? "active" : ""}" onclick="setLedgerSubTab('subscription')">Subscriptions</button>
          <button type="button" class="filter-btn ${st.tab === "daily_party" ? "active" : ""}" onclick="setLedgerSubTab('daily_party')">Daily & Party</button>
          <button type="button" class="filter-btn ${st.tab === "all" ? "active" : ""}" onclick="setLedgerSubTab('all')">All</button>
        </div>
        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
          <button type="button" class="filter-btn ${st.duesOnly ? "active" : ""}" onclick="toggleLedgerDuesOnly()">Dues Only</button>
          <input type="text" placeholder="Search..." value="${st.search}" oninput="window.ledgerViewState.search=this.value; renderMasterLedger();" style="padding:6px 10px; font-size:12px; width:155px;" />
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
                    <button type="button" class="btn" style="padding:6px 12px; font-size:11px; background:#10b981; color:#060913; font-weight:900;" onclick="openCustomerCreditModal('${activeAcc.customer.id}', 'CREDIT')">💳 + Credit</button>
                    <button type="button" class="btn" style="padding:6px 12px; font-size:11px; background:#38bdf8; color:#060913;" onclick="printA4LedgerStatement('${activeAcc.customer.id}')">Print A4</button>
                  </div>
                </div>

                <div style="display:grid; grid-template-columns:repeat(4,1fr); gap:8px; margin-bottom:10px; font-size:11.5px;">
                  <div style="background:var(--surface); padding:8px; border-radius:8px; border:1px solid var(--border);">
                    <span style="color:var(--text-muted); font-size:10px; display:block;">Opening</span>
                    <strong>₹${activeAcc.stmt.openingBalance.toLocaleString("en-IN")}</strong>
                  </div>
                  <div style="background:var(--surface); padding:8px; border-radius:8px; border:1px solid var(--border);">
                    <span style="color:var(--accent); font-size:10px; display:block;">Debit</span>
                    <strong style="color:var(--accent);">₹${activeAcc.stmt.totalDebit.toLocaleString("en-IN")}</strong>
                  </div>
                  <div style="background:var(--surface); padding:8px; border-radius:8px; border:1px solid var(--border);">
                    <span style="color:#34d399; font-size:10px; display:block;">Credit</span>
                    <strong style="color:#34d399;">₹${activeAcc.stmt.totalCredit.toLocaleString("en-IN")}</strong>
                  </div>
                  <div style="background:var(--surface); padding:8px; border-radius:8px; border:1px solid var(--border);">
                    <span style="color:${activeBal > 0 ? "#f87171" : activeAdvCredit > 0 ? "#38bdf8" : "#34d399"}; font-size:10px; display:block;">
                      ${activeAdvCredit > 0 && activeBal === 0 ? "Credit Bal" : "Balance"}
                    </span>
                    <strong style="color:${activeBal > 0 ? "#f87171" : activeAdvCredit > 0 ? "#38bdf8" : "#34d399"};">
                      ₹${(activeAdvCredit > 0 && activeBal === 0 ? activeAdvCredit : activeBal).toLocaleString("en-IN")}
                    </strong>
                  </div>
                </div>

                <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin-bottom:10px;">
                  <span style="font-size:11px; color:var(--text-muted); font-weight:800;">From:</span>
                  <input type="date" id="ledger-stmt-from" min="2020-01-01" max="2099-12-31" value="${isValidFullIsoDate(st.fromDate) ? st.fromDate : ""}" oninput="window.ledgerViewState.draftFrom=this.value;" onchange="if(isValidFullIsoDate(this.value)){window.ledgerViewState.fromDate=this.value; window.ledgerViewState.draftFrom=this.value;}" style="padding:5px 8px; font-size:11px; width:140px;" />
                  <span style="font-size:11px; color:var(--text-muted); font-weight:800;">To:</span>
                  <input type="date" id="ledger-stmt-to" min="2020-01-01" max="2099-12-31" value="${isValidFullIsoDate(st.toDate) ? st.toDate : ""}" oninput="window.ledgerViewState.draftTo=this.value;" onchange="if(isValidFullIsoDate(this.value)){window.ledgerViewState.toDate=this.value; window.ledgerViewState.draftTo=this.value;}" style="padding:5px 8px; font-size:11px; width:140px;" />
                  <button type="button" class="btn" style="padding:5px 10px; font-size:11px; background:#f59e0b; color:#060913; font-weight:900;" onclick="applyLedgerDateRangeFilter()">Show</button>
                  <button type="button" class="btn" style="padding:5px 9px; font-size:10.5px; background:var(--surface); color:#38bdf8; border:1px solid var(--border);" onclick="setLedgerJuly1ToToday()">Jul 1–Today</button>
                </div>

                <div class="table-box" style="max-height:46vh; overflow-y:auto;">
                  <table>
                    <thead>
                      <tr><th>Date</th><th>Particulars</th><th>Debit</th><th>Credit</th><th>Balance</th><th>Action</th></tr>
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

window.toggleCrmExpand = function (id) {
  window.crmViewState.expanded[id] = !window.crmViewState.expanded[id];
  renderCrmTable();
};

window.sendPaymentReceivedWA = function (customerId, paidAmt = 0) {
  const c = (window.cachedCustomers || []).find((x) => x.id === customerId);
  if (!c) return;
  const ph = cleanPhone10(c.phone);
  if (ph.length !== 10) return;
  const amtText =
    Number(paidAmt || 0) > 0
      ? ` ₹${Number(paidAmt).toLocaleString("en-IN")}`
      : "";
  const msg = `வணக்கம் ${c.customer_name || "Customer"},\nTastea - ${c.building_name || "Office"}\nஉங்கள் பணம்${amtText} பெறப்பட்டது. நன்றி!\nwww.tasteasnacks.in`;
  if (typeof window.sendWhatsAppTextOnly === "function") {
    window.sendWhatsAppTextOnly(ph, msg);
  } else {
    window.open(
      `https://api.whatsapp.com/send?phone=91${ph}&text=${encodeURIComponent(msg)}`,
      "_blank",
    );
  }
};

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
            <option value="subscription">Subscription</option>
            <option value="hot">Hot</option>
            <option value="party">Party</option>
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
  const customer_type =
    document.getElementById("new-crm-type")?.value || "subscription";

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
  await Promise.all([
    window.loadDeletedCustomersRegistry(),
    loadSubscriptionLedgerHistory(),
    loadPartyOrdersForLedger(),
  ]);
  try {
    await Promise.all([
      loadSubscriptionLedgerHistory(),
      loadPartyOrdersForLedger(),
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
      const isSubRow =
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
      const cleanCustName = isSubRow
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
          customer_type: isSubRow ? "subscription" : obj.customer_type || "hot",
          credit_limit: objLimit,
          next_billing_date: objBillDate,
          db_outstanding: Number(obj.outstanding || 0),
          outstanding: Number(obj.outstanding || 0),
          created_at: obj.created_at || "",
          updated_at: obj.updated_at || obj.created_at || "",
        });
      } else if (isSubRow && obj.building_name) {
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
        if (obj.customer_type && prev.customer_type === "hot") {
          prev.customer_type = obj.customer_type;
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
        customer_type: o._isParty ? "party" : "hot",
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
          const typeLabel =
            tag === "subscription" ? "Sub" : tag === "party" ? "Party" : "Hot";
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
              <td>
                <span class="pill">${typeLabel}</span>
              </td>
              <td style="font-weight:800; color:#c084fc;">
                ₹${limit.toLocaleString("en-IN")}
              </td>
              <td style="font-weight:800; color:#38bdf8;">
                ₹${avail.toLocaleString("en-IN")}
              </td>
              <td>
                ${dueDisplay}
              </td>
              <td>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                  ${
                    !isFranOnly
                      ? `<button type="button" class="btn" style="padding:5px 10px; font-size:11px; background:var(--surface-hover); border:1px solid var(--border);" onclick="openEditCustomerModal('${c.id}')">Edit</button>
                         <button type="button" class="btn" style="padding:5px 10px; font-size:11px; background:#38bdf8; color:#060913; font-weight:900;" onclick="openCustomerCreditModal('${c.id}', 'CREDIT')">+ Credit</button>`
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
    : `<tr><td colspan="6" style="text-align:center; color:var(--text-muted); padding:16px;">No records.</td></tr>`;

  host.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
      <div style="display:flex; gap:6px; flex-wrap:wrap;">
        <button type="button" class="filter-btn ${st.type === "all" ? "active" : ""}" onclick="window.crmViewState.type='all'; renderCrmTable();">All</button>
        <button type="button" class="filter-btn ${st.type === "subscription" ? "active" : ""}" onclick="window.crmViewState.type='subscription'; renderCrmTable();">Subscription</button>
        <button type="button" class="filter-btn ${st.type === "hot" ? "active" : ""}" onclick="window.crmViewState.type='hot'; renderCrmTable();">Hot</button>
        <button type="button" class="filter-btn ${st.type === "party" ? "active" : ""}" onclick="window.crmViewState.type='party'; renderCrmTable();">Party</button>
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

  let localSubsFallback = [];
  try {
    localSubsFallback = JSON.parse(
      localStorage.getItem("dailybasket_subscriptions_v1") || "[]",
    );
  } catch (e) {}

  const allSubs =
    (Array.isArray(window.cachedSubscriptions) &&
    window.cachedSubscriptions.length > 0
      ? window.cachedSubscriptions
      : typeof getSubs === "function" &&
          Array.isArray(getSubs()) &&
          getSubs().length > 0
        ? getSubs()
        : localSubsFallback) || [];

  let subTotalFromStart = 0;
  let subDueTotal = 0;
  let todayScheduledSubRev = 0;
  let todayScheduledSubSessions = 0;

  allSubs.forEach((sub) => {
    const st = String(sub.status || "Active").toLowerCase();
    if (st.includes("cancel")) return;
    if (typeof window.getSubscriptionDayByDayHistory === "function") {
      subTotalFromStart +=
        window.getSubscriptionDayByDayHistory(sub).totalAmount;
    }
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
      const pausedDays = Array.isArray(sub.pausedDays) ? sub.pausedDays : [];
      const pausedDates = Array.isArray(sub.pausedDates) ? sub.pausedDates : [];

      if (
        rawStart <= todayIso &&
        opDays.includes(todayDayName) &&
        !pausedDays.includes(todayDayName) &&
        !pausedDates.includes(todayIso)
      ) {
        const mQty = Number(sub.morningQty ?? sub.morning_cups ?? 0);
        const eQty = Number(sub.eveningQty ?? sub.evening_cups ?? 0);
        const rate = Number(sub.unitPrice || sub.ratePerCup || 12);
        todayScheduledSubRev += (mQty + eQty) * rate;
        if (mQty > 0) todayScheduledSubSessions++;
        if (eQty > 0) todayScheduledSubSessions++;
      }
    }
  });

  const todaySubLiveOrders = (window.firebaseOrdersCache || []).filter((o) => {
    const id = String(o.id || "");
    const isSub =
      String(o.order_source || "").toUpperCase() === "SUBSCRIPTION" ||
      id.startsWith("SUB_");
    if (!isSub) return false;
    const kSt = String(o.kitchen_status || o.status || "").toUpperCase();
    if (kSt.includes("CANCEL")) return false;
    if (typeof window.isOrderToday === "function") {
      return window.isOrderToday(o);
    }
    const iso = String(o.date || o.created_at || "").slice(0, 10);
    return iso === todayIso;
  });

  const todaySubLiveRev = todaySubLiveOrders.reduce(
    (sum, o) => sum + Number(o.total_amount || 0),
    0,
  );

  todayRev += Math.max(todayScheduledSubRev, todaySubLiveRev);
  todayOrdersCount += Math.max(
    todayScheduledSubSessions,
    todaySubLiveOrders.length,
  );

  const effectiveSubCollected = Math.max(
    subLedgerCredits,
    Math.max(0, subTotalFromStart - subDueTotal),
  );
  const collectedRev = ordersCollectedRev + effectiveSubCollected;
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

  const activeSubsCount =
    allSubs.filter(
      (s) => String(s.status || "Active").toLowerCase() === "active",
    ).length || (todaySubLiveOrders.length > 0 ? 1 : 0);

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

// ============================================================================
// MASTER REVENUE & DUE BREAKUP MODAL (CLICKING TOP METRIC CARDS)
// ============================================================================

window.openRevenueBreakupModal = function (focusMode = "all") {
  const modal = document.getElementById("detail-modal");
  const titleEl = document.getElementById("modal-title");
  const bodyEl = document.getElementById("modal-body");
  if (!modal || !titleEl || !bodyEl) return;

  const allOrders =
    typeof window.getUnifiedAllOrders === "function"
      ? window.getUnifiedAllOrders()
      : [];

  let hotTotal = 0,
    hotPaid = 0,
    hotCount = 0;
  let partyTotal = 0,
    partyPaid = 0,
    partyCount = 0;

  allOrders.forEach((o) => {
    const amt = Number(o.total_amount || 0);
    if (o._isParty) {
      partyTotal += amt;
      partyCount++;
      if (o._isPaid) partyPaid += amt;
    } else {
      hotTotal += amt;
      hotCount++;
      if (o._isPaid) hotPaid += amt;
    }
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

  let subTotal = 0;
  let subDue = 0;
  const dueEntries = [];

  allSubs.forEach((sub) => {
    if (typeof window.getSubscriptionDayByDayHistory === "function") {
      subTotal += window.getSubscriptionDayByDayHistory(sub).totalAmount;
    }
    const paySt = String(sub.payment_status || "Pending").toLowerCase();
    const dueVal = paySt !== "paid" ? Number(sub.price || 0) : 0;
    if (dueVal > 0) {
      subDue += dueVal;
      dueEntries.push({
        title: sub.buildingName || sub.name || "Subscription Pass",
        meta: `Subscription${sub.phone ? ` • +91 ${sub.phone}` : ""}`,
        amount: dueVal,
        channel: "subscription",
      });
    }
  });

  let nonSubDue = 0;
  (window.cachedCustomers || []).forEach((c) => {
    const cType = detectCustomerType(c, findMatchingSub(c));
    if (cType === "subscription") return;
    const bal = Math.max(
      0,
      Number(computeDayWiseStatement(c).closingBalance ?? c.outstanding ?? 0),
    );
    if (bal > 0) {
      nonSubDue += bal;
      dueEntries.push({
        title:
          c.customer_name ||
          c.name ||
          c.building_name ||
          c.buildingName ||
          "Customer",
        meta: [
          c.building_name || c.buildingName || "",
          c.phone ? `+91 ${c.phone}` : "",
        ]
          .filter(Boolean)
          .join(" • "),
        amount: bal,
        channel: cType,
      });
    }
  });

  dueEntries.sort((a, b) => b.amount - a.amount);

  const hotDue = dueEntries
    .filter((d) => d.channel !== "party" && d.channel !== "subscription")
    .reduce((s, d) => s + d.amount, 0);
  const partyDue = dueEntries
    .filter((d) => d.channel === "party")
    .reduce((s, d) => s + d.amount, 0);

  const subCollected = Math.max(
    subLedgerCredits,
    Math.max(0, subTotal - subDue),
  );
  const effectiveSubTotal = Math.max(subTotal, subCollected + subDue);
  const effectiveHotTotal = Math.max(hotTotal, hotPaid + hotDue);
  const effectivePartyTotal = Math.max(partyTotal, partyPaid + partyDue);

  const grandTotal =
    effectiveSubTotal + effectiveHotTotal + effectivePartyTotal;
  const grandCollected = subCollected + hotPaid + partyPaid;
  const grandDue = subDue + nonSubDue;

  const customerDueRowsHtml =
    dueEntries.length > 0
      ? dueEntries
          .map(
            (item) => `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:8px 10px; border-radius:8px; background:rgba(15,23,42,0.55); border:1px solid rgba(148,163,184,0.16);">
          <div style="min-width:0;">
            <div style="font-size:12.5px; font-weight:700; color:#f8fafc; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${item.title}</div>
            ${item.meta ? `<div style="font-size:10.5px; color:#94a3b8;">${item.meta}</div>` : ""}
          </div>
          <div style="font-size:13px; font-weight:800; color:#f87171; white-space:nowrap;">₹${item.amount.toLocaleString("en-IN")}</div>
        </div>
      `,
          )
          .join("")
      : `<div style="font-size:12px; color:#94a3b8; padding:6px 2px;">நிலுவைத் தொகை எதுவும் இல்லை.</div>`;

  const headingMap = {
    all: "💰 Total Revenue Breakup (All Channels)",
    collected: "✅ Collected Amount Breakup",
    pending: "⏳ Pending Credit & Dues Breakup",
  };

  titleEl.innerText = headingMap[focusMode] || headingMap.all;
  bodyEl.innerHTML = `
    <div id="rev-breakup-print-area" style="display:flex; flex-direction:column; gap:12px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <span style="font-size:11.5px; color:var(--text-muted);">
          Complete channel-wise account summary as of <strong>${new Date().toLocaleDateString("en-IN")}</strong>
        </span>
        <div style="display:flex; gap:6px;">
          <button type="button" class="btn" style="background:#38bdf8; color:#060913; padding:6px 12px; font-size:11px; font-weight:900;" onclick="printRevenueBreakupA4()">
            🖨️ Print A4
          </button>
          <button type="button" class="btn" style="background:var(--surface-hover); color:var(--text-main); border:1px solid var(--border); padding:6px 12px; font-size:11px;" onclick="closeDetailModal(); switchTab('ledger');">
            📜 Open Ledger
          </button>
        </div>
      </div>

      <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:8px;">
        <div style="background:var(--bg-main); padding:10px; border-radius:10px; border:1.5px solid #38bdf8;">
          <span style="font-size:10px; color:var(--text-muted); display:block;">TOTAL REVENUE</span>
          <strong style="color:#38bdf8; font-size:16px;">₹${grandTotal.toLocaleString("en-IN")}</strong>
        </div>
        <div style="background:var(--bg-main); padding:10px; border-radius:10px; border:1.5px solid #34d399;">
          <span style="font-size:10px; color:var(--text-muted); display:block;">COLLECTED</span>
          <strong style="color:#34d399; font-size:16px;">₹${grandCollected.toLocaleString("en-IN")}</strong>
        </div>
        <div style="background:var(--bg-main); padding:10px; border-radius:10px; border:1.5px solid #f87171;">
          <span style="font-size:10px; color:var(--text-muted); display:block;">BALANCE DUE</span>
          <strong style="color:#f87171; font-size:16px;">₹${grandDue.toLocaleString("en-IN")}</strong>
        </div>
      </div>

      <div class="table-box" style="margin-bottom:0;">
        <table>
          <thead>
            <tr>
              <th>Channel / Source</th>
              <th>Count</th>
              <th>Total Billed</th>
              <th>Collected</th>
              <th>Pending Due</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>☕ Corporate Subscriptions</strong></td>
              <td>${allSubs.length} Passes</td>
              <td><strong>₹${effectiveSubTotal.toLocaleString("en-IN")}</strong></td>
              <td style="color:#34d399; font-weight:800;">₹${subCollected.toLocaleString("en-IN")}</td>
              <td style="color:#f87171; font-weight:800;">₹${subDue.toLocaleString("en-IN")}</td>
            </tr>
            <tr>
              <td><strong>⚡ Daily / Hot Menu Orders</strong></td>
              <td>${hotCount} Orders</td>
              <td><strong>₹${effectiveHotTotal.toLocaleString("en-IN")}</strong></td>
              <td style="color:#34d399; font-weight:800;">₹${hotPaid.toLocaleString("en-IN")}</td>
              <td style="color:#f87171; font-weight:800;">₹${hotDue.toLocaleString("en-IN")}</td>
            </tr>
            <tr>
              <td><strong>🎉 Party & Bulk Orders</strong></td>
              <td>${partyCount} Events</td>
              <td><strong>₹${effectivePartyTotal.toLocaleString("en-IN")}</strong></td>
              <td style="color:#34d399; font-weight:800;">₹${partyPaid.toLocaleString("en-IN")}</td>
              <td style="color:#f87171; font-weight:800;">₹${partyDue.toLocaleString("en-IN")}</td>
            </tr>
          </tbody>
        </table>
        <div id="pending-dues-customer-breakdown" style="margin-top:14px; background:rgba(255,255,255,0.03); border:1px solid var(--border); border-radius:12px; padding:12px;">
          <div style="font-size:11.5px; font-weight:800; color:#f59e0b; text-transform:uppercase; margin-bottom:8px;">
            👤 Customer / Building-Wise Pending Dues
          </div>
          <div id="pending-dues-customer-list" style="display:flex; flex-direction:column; gap:6px; max-height:220px; overflow-y:auto;">${customerDueRowsHtml}</div>
        </div>
      </div>
    </div>
  `;

  modal.style.display = "flex";
};
window.printRevenueBreakupA4 = function () {
  const area = document.getElementById("rev-breakup-print-area");
  if (!area) return;
  const win = window.open("", "_blank", "width=800,height=900");
  if (!win) return;
  win.document.write(`
    <html>
      <head>
        <title>Tastea - Total Revenue & Accounts Summary</title>
        <style>
          @page { size: A4 portrait; margin: 15mm; }
          body { font-family: Arial, sans-serif; color: #0f172a; font-size: 12px; }
          h2 { margin: 0 0 8px 0; border-bottom: 2px solid #0f172a; padding-bottom: 6px; }
          table { width: 100%; border-collapse: collapse; margin-top: 12px; }
          th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
          th { background: #f1f5f9; }
          button { display: none !important; }
        </style>
      </head>
      <body>
        <h2>TASTEA FOOD & BEVERAGE — REVENUE & DUES SUMMARY</h2>
        ${area.innerHTML}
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

// Override top metric card clicks so Total Revenue / Collected / Pending Due open the Breakup Summary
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
