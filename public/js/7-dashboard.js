// ============================================================================
// TASTEA ADMIN HUB: 7-DASHBOARD.JS (MASTER + LEDGER 4 METRICS + CLICK-TO-VIEW)
// ============================================================================

window.tasteaDashState = window.tasteaDashState || {
  timeframe: "all", // 'today' | 'week' | 'month' | 'all'
  selectedCard: "sales", // 'sales' | 'collected' | 'products' | 'customers'
};

function dashCleanPhone10(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : "";
}

function dashNormKey(raw) {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
}

function dashLocalIsoDate(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getTasteaDashRange(tf) {
  const now = new Date();
  const todayIso = dashLocalIsoDate(now);

  if (tf === "today") {
    return { from: todayIso, to: todayIso, label: "Today" };
  }
  if (tf === "week") {
    const start = new Date(now);
    const diff = now.getDay() === 0 ? -6 : 1 - now.getDay();
    start.setDate(now.getDate() + diff);
    return { from: dashLocalIsoDate(start), to: todayIso, label: "This Week" };
  }
  if (tf === "month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: dashLocalIsoDate(start), to: todayIso, label: "This Month" };
  }
  return { from: "", to: todayIso, label: "Overall (All)" };
}

function isDateInDashRange(isoDate, range) {
  const clean = String(isoDate || "").slice(0, 10);
  if (!clean) return true;
  if (range.from && clean < range.from) return false;
  if (range.to && clean > range.to) return false;
  return true;
}

function getSubscriptionWorkingEntries(sub, range) {
  if (!sub) return [];
  const statusLower = String(sub.status || "Active").toLowerCase();
  if (statusLower.includes("cancel")) return [];

  const mDefault = Number(sub.morningQty ?? sub.morning_cups ?? 0);
  const eDefault = Number(sub.eveningQty ?? sub.evening_cups ?? 0);
  const rate = Number(sub.unitPrice ?? sub.ratePerCup ?? 12);
  if (rate <= 0) return [];

  const startRaw = String(
    sub.startDate || sub.createdAt || sub.created_at || "",
  ).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startRaw)) return [];

  const [sy, sm, sd] = startRaw.split("-").map(Number);
  const startDate = new Date(sy, sm - 1, sd, 0, 0, 0);
  const todayDate = new Date();
  todayDate.setHours(0, 0, 0, 0);

  let effectiveStart = startDate;
  if (range.from) {
    const [fy, fm, fd] = range.from.split("-").map(Number);
    const fDate = new Date(fy, fm - 1, fd, 0, 0, 0);
    if (fDate > effectiveStart) effectiveStart = fDate;
  }

  let effectiveEnd = todayDate;
  if (range.to) {
    const [ty, tm, td] = range.to.split("-").map(Number);
    const tDate = new Date(ty, tm - 1, td, 0, 0, 0);
    if (tDate < effectiveEnd) effectiveEnd = tDate;
  }

  if (effectiveStart > effectiveEnd) return [];

  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const opDays =
    Array.isArray(sub.operatingDays) && sub.operatingDays.length > 0
      ? sub.operatingDays.filter((d) => d !== "Sun")
      : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  const entries = [];
  const cur = new Date(effectiveStart);

  while (cur <= effectiveEnd) {
    const dow = cur.getDay();
    if (dow !== 0) {
      const dName = dayNames[dow];
      if (opDays.includes(dName)) {
        const iso = dashLocalIsoDate(cur);
        const resolved =
          typeof window.getSubscriptionCupsForDate === "function"
            ? window.getSubscriptionCupsForDate(sub, iso)
            : { morningQty: mDefault, eveningQty: eDefault };

        const mQty = Math.max(0, Number(resolved.morningQty ?? mDefault ?? 0));
        const eQty = Math.max(0, Number(resolved.eveningQty ?? eDefault ?? 0));

        if (mQty > 0) {
          entries.push({
            date: iso,
            itemName: "Morning Tea (Subscription)",
            qty: mQty,
            amount: mQty * rate,
          });
        }
        if (eQty > 0) {
          entries.push({
            date: iso,
            itemName: "Evening Tea (Subscription)",
            qty: eQty,
            amount: eQty * rate,
          });
        }
      }
    }
    cur.setDate(cur.getDate() + 1);
  }

  return entries;
}

function buildMasterAndLedgerAnalytics(range) {
  const catalogByName = new Map();
  const catalogById = new Map();
  (window.masterCatalog || []).forEach((item) => {
    const nm = dashNormKey(item.name || item.item_name);
    if (nm) catalogByName.set(nm, item);
    if (item.id) catalogById.set(String(item.id), item);
  });

  const customerByPhone = new Map();
  const customerByName = new Map();
  (window.cachedCustomers || []).forEach((c) => {
    const ph = dashCleanPhone10(c.phone);
    const nm = dashNormKey(c.customer_name || c.name);
    if (ph) customerByPhone.set(ph, c);
    if (nm) customerByName.set(nm, c);
  });

  const buildingByName = new Map();
  (window.masterBuildingsList || []).forEach((b) => {
    const bKey = dashNormKey(b.name || b.buildingName || b.building_name);
    if (bKey) buildingByName.set(bKey, b);
  });

  let dailyOrdersSales = 0;
  let dailyOrdersCount = 0;
  let subscriptionSupplySales = 0;
  let subscriptionSupplyCount = 0;

  const productStats = new Map();
  const customerStats = new Map();
  const buildingStats = new Map();

  const ensureProduct = (rawName, itemId = "") => {
    const catMatch =
      (itemId && catalogById.get(String(itemId))) ||
      catalogByName.get(dashNormKey(rawName));
    const displayName = (catMatch?.name || rawName || "Item").trim();
    const key = dashNormKey(displayName);
    if (!productStats.has(key)) {
      productStats.set(key, {
        key,
        name: displayName,
        category: String(catMatch?.category || catMatch?.type || "General"),
        qty: 0,
        revenue: 0,
        ordersCount: 0,
        soldOut: Boolean(
          catMatch?.soldOut ||
          catMatch?.isSoldOut ||
          catMatch?.inStock === false,
        ),
      });
    }
    return productStats.get(key);
  };

  const ensureCustomer = (custName, phone, bldgName, kind = "Daily") => {
    const ph = dashCleanPhone10(phone);
    const nm = dashNormKey(custName);
    const bldg = dashNormKey(bldgName) || "OFFICE";
    const crmRec =
      (ph && customerByPhone.get(ph)) || (nm && customerByName.get(nm));
    const key = ph ? `PH_${ph}` : `NM_${nm || bldg}`;
    const displayName = (
      crmRec?.customer_name ||
      crmRec?.name ||
      custName ||
      bldgName ||
      "Customer"
    ).trim();
    const displayBldg = (crmRec?.building_name || bldgName || "Office").trim();

    if (!customerStats.has(key)) {
      customerStats.set(key, {
        key,
        name: displayName,
        phone: ph || crmRec?.phone || "-",
        building: displayBldg,
        kind,
        orderCount: 0,
        totalSpend: 0,
        due: Math.max(0, Number(crmRec?.outstanding || 0)),
      });
    }
    const entry = customerStats.get(key);
    if (displayBldg && displayBldg.toUpperCase() !== "OFFICE") {
      entry.building = displayBldg;
    }
    return entry;
  };

  const ensureBuilding = (bldgName) => {
    const cleanKey = dashNormKey(bldgName) || "OFFICE";
    const bldgRec = buildingByName.get(cleanKey);
    const displayName = (bldgRec?.name || bldgName || "Office").trim();
    if (!buildingStats.has(cleanKey)) {
      buildingStats.set(cleanKey, {
        key: cleanKey,
        name: displayName,
        area: bldgRec?.area || bldgRec?.location || "",
        ordersCount: 0,
        dailySales: 0,
        subSales: 0,
        totalSales: 0,
        customersSet: new Set(),
      });
    }
    return buildingStats.get(cleanKey);
  };

  // 1. Daily Orders from Ledger (orders_rows) + Master Catalog/CRM/Buildings
  const allOrders =
    typeof window.getUnifiedAllOrders === "function"
      ? window.getUnifiedAllOrders()
      : [];

  allOrders.forEach((ord) => {
    const iso = String(ord.date || ord.created_at || "").slice(0, 10);
    if (!isDateInDashRange(iso, range)) return;

    const amt = Number(ord.total_amount || 0);
    dailyOrdersSales += amt;
    dailyOrdersCount += 1;

    const custName = ord.customer_name || ord.guestName || "Customer";
    const ph = dashCleanPhone10(ord.phone || ord.customer_phone);
    const bldgName = ord.building_name || ord.buildingName || "Office";

    const cust = ensureCustomer(custName, ph, bldgName, "Daily");
    cust.orderCount += 1;
    cust.totalSpend += amt;

    const bldg = ensureBuilding(bldgName);
    bldg.ordersCount += 1;
    bldg.dailySales += amt;
    bldg.totalSales += amt;
    bldg.customersSet.add(cust.key);

    const itemsArr = Array.isArray(ord.items_json)
      ? ord.items_json
      : Array.isArray(ord.items)
        ? ord.items
        : [];

    const seenProdInOrder = new Set();
    itemsArr.forEach((it) => {
      const q = Math.max(0, Number(it.qty ?? it.quantity ?? 1));
      const p = Math.max(0, Number(it.price ?? 0));
      const prod = ensureProduct(it.name || it.title || "Item", it.id || "");
      prod.qty += q;
      prod.revenue += q * p;
      if (!seenProdInOrder.has(prod.key)) {
        seenProdInOrder.add(prod.key);
        prod.ordersCount += 1;
      }
    });
  });

  // 2. Subscriptions from Ledger (subscriptions_rows)
  const subs = Array.isArray(window.cachedSubscriptions)
    ? window.cachedSubscriptions
    : [];

  subs.forEach((sub) => {
    const bldgName = sub.buildingName || sub.name || "Office";
    const custName = sub.name || bldgName;
    const ph = dashCleanPhone10(sub.phone);
    const isPaidCycle =
      String(sub.payment_status || "Pending").toLowerCase() === "paid";

    const workEntries = getSubscriptionWorkingEntries(sub, range);
    if (workEntries.length > 0) {
      const cust = ensureCustomer(custName, ph, bldgName, "Subscription");
      const bldg = ensureBuilding(bldgName);
      bldg.customersSet.add(cust.key);

      let subPeriodAmt = 0;
      workEntries.forEach((we) => {
        subscriptionSupplySales += we.amount;
        subscriptionSupplyCount += 1;
        subPeriodAmt += we.amount;

        const prod = ensureProduct(we.itemName, "");
        prod.qty += we.qty;
        prod.revenue += we.amount;
        prod.ordersCount += 1;
      });

      cust.orderCount += workEntries.length;
      cust.totalSpend += subPeriodAmt;
      bldg.ordersCount += workEntries.length;
      bldg.subSales += subPeriodAmt;
      bldg.totalSales += subPeriodAmt;

      if (!isPaidCycle) {
        const cycleDue = Number(sub.price || subPeriodAmt || 0);
        if (cycleDue > 0) {
          cust.due = Math.max(cust.due, cycleDue);
        }
      }
    }
  });

  // 3. Cash Collected & Pending Due from Ledger
  let totalCollected = 0;
  let totalPendingDue = 0;

  (window.subscriptionLedgerCache || []).forEach((row) => {
    const effDate = String(
      row.payment_date || row.period_range || row.created_at || "",
    ).slice(0, 10);
    if (!isDateInDashRange(effDate, range)) return;

    const kindUpper = String(row.entry_kind || "").toUpperCase();
    const eventUpper = String(row.event_type || "").toUpperCase();
    const isDebit =
      kindUpper === "DEBIT" ||
      eventUpper === "MANUAL_DEBIT" ||
      eventUpper === "SUBSCRIPTION_CYCLE_BILLED";
    const credit = !isDebit
      ? Number(
          row.credit_amount !== undefined
            ? row.credit_amount
            : row.paid_amount || 0,
        )
      : 0;
    if (credit > 0) {
      totalCollected += credit;
    }
  });

  allOrders.forEach((ord) => {
    const iso = String(ord.date || ord.created_at || "").slice(0, 10);
    if (!isDateInDashRange(iso, range)) return;
    const amt = Number(ord.total_amount || 0);
    if (ord._isPaid) {
      totalCollected += amt;
    } else {
      totalPendingDue += amt;
    }
  });

  subs.forEach((sub) => {
    const st = String(sub.status || "Active").toLowerCase();
    const isPaid =
      String(sub.payment_status || "Pending").toLowerCase() === "paid";
    if (st.includes("cancel") || isPaid) return;
    const dueAmt = Number(sub.price || 0);
    if (dueAmt <= 0) return;

    if (range.from) {
      const workEntries = getSubscriptionWorkingEntries(sub, range);
      if (workEntries.length > 0) totalPendingDue += dueAmt;
    } else {
      totalPendingDue += dueAmt;
    }
  });

  (window.cachedCustomers || []).forEach((c) => {
    const isSub =
      String(c.customer_type || "").toLowerCase() === "subscription";
    if (isSub) return;
    const cDue = Math.max(0, Number(c.outstanding || 0));
    if (cDue > 0 && !range.from) {
      const ordDueForCust = allOrders
        .filter(
          (o) =>
            !o._isPaid &&
            dashCleanPhone10(o.phone) === dashCleanPhone10(c.phone),
        )
        .reduce((s, o) => s + Number(o.total_amount || 0), 0);
      if (ordDueForCust === 0) {
        totalPendingDue += cDue;
      }
    }
  });

  const totalSales = dailyOrdersSales + subscriptionSupplySales;
  const productsSorted = Array.from(productStats.values()).sort(
    (a, b) => b.qty - a.qty || b.revenue - a.revenue,
  );
  const topProduct = productsSorted[0] || null;

  const customersSorted = Array.from(customerStats.values()).sort(
    (a, b) => b.orderCount - a.orderCount || b.totalSpend - a.totalSpend,
  );
  const repeatCustomers = customersSorted.filter((c) => c.orderCount > 1);
  const topCustomer = repeatCustomers[0] || customersSorted[0] || null;

  const buildingsSorted = Array.from(buildingStats.values())
    .map((b) => ({
      ...b,
      customersCount: b.customersSet.size,
    }))
    .sort((a, b) => b.totalSales - a.totalSales);

  return {
    totalSales,
    dailyOrdersSales,
    dailyOrdersCount,
    subscriptionSupplySales,
    subscriptionSupplyCount,
    totalCollected,
    totalPendingDue,
    productsSorted,
    topProduct,
    customersSorted,
    repeatCustomers,
    topCustomer,
    buildingsSorted,
  };
}

function renderDashDetailContent(data, selectedCard, rangeLabel) {
  const detailBox = document.getElementById("tastea-dash-detail-panel");
  if (!detailBox) return;

  if (selectedCard === "collected") {
    const dueCustomers = data.customersSorted
      .filter((c) => Number(c.due || 0) > 0)
      .sort((a, b) => b.due - a.due);

    const dueRows = dueCustomers.length
      ? dueCustomers
          .map(
            (c) => `
          <tr>
            <td><strong>${c.name}</strong></td>
            <td>${c.building}</td>
            <td><span class="pill">${c.kind}</span></td>
            <td><strong style="color:#f87171;">₹${Number(c.due).toLocaleString("en-IN")}</strong></td>
          </tr>`,
          )
          .join("")
      : `<tr><td colspan="4" style="text-align:center; color:#34d399; padding:14px;">No pending dues.</td></tr>`;

    detailBox.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
        <strong style="color:var(--accent); font-size:14px;">Cash Collected & Pending Due (${rangeLabel})</strong>
        <div style="font-size:12px;">
          Collected: <strong style="color:#34d399;">₹${data.totalCollected.toLocaleString("en-IN")}</strong> •
          Pending Due: <strong style="color:#f87171;">₹${data.totalPendingDue.toLocaleString("en-IN")}</strong>
        </div>
      </div>
      <div class="table-box" style="margin-bottom:0;">
        <table>
          <thead>
            <tr><th>Customer</th><th>Building</th><th>Type</th><th>Pending Due</th></tr>
          </thead>
          <tbody>${dueRows}</tbody>
        </table>
      </div>
    `;
    return;
  }

  if (selectedCard === "products") {
    const prodRows = data.productsSorted.length
      ? data.productsSorted
          .map(
            (p) => `
          <tr>
            <td><strong>${p.name}</strong></td>
            <td><span class="pill">${p.category}</span></td>
            <td><strong>${p.qty.toLocaleString("en-IN")}</strong></td>
            <td><strong style="color:#34d399;">₹${p.revenue.toLocaleString("en-IN")}</strong></td>
            <td>${p.soldOut ? `<span class="pill cancelled">Sold Out</span>` : `<span class="pill active">Available</span>`}</td>
          </tr>`,
          )
          .join("")
      : `<tr><td colspan="5" style="text-align:center; color:var(--text-muted); padding:14px;">No product sales found.</td></tr>`;

    detailBox.innerHTML = `
      <div style="margin-bottom:12px;">
        <strong style="color:var(--accent); font-size:14px;">Top Selling Products (${rangeLabel})</strong>
      </div>
      <div class="table-box" style="margin-bottom:0;">
        <table>
          <thead>
            <tr><th>Product</th><th>Category</th><th>Sold Qty</th><th>Revenue</th><th>Status</th></tr>
          </thead>
          <tbody>${prodRows}</tbody>
        </table>
      </div>
    `;
    return;
  }

  if (selectedCard === "customers") {
    const custList =
      data.repeatCustomers.length > 0
        ? data.repeatCustomers
        : data.customersSorted;
    const custRows = custList.length
      ? custList
          .map(
            (c) => `
          <tr>
            <td><strong>${c.name}</strong><div style="font-size:11px; color:var(--text-muted);">${c.phone}</div></td>
            <td><strong>${c.building}</strong></td>
            <td><span class="pill">${c.kind}</span></td>
            <td><strong>${c.orderCount}</strong></td>
            <td><strong style="color:#34d399;">₹${c.totalSpend.toLocaleString("en-IN")}</strong></td>
            <td><strong style="color:${c.due > 0 ? "#f87171" : "#34d399"};">₹${Number(c.due || 0).toLocaleString("en-IN")}</strong></td>
          </tr>`,
          )
          .join("")
      : `<tr><td colspan="6" style="text-align:center; color:var(--text-muted); padding:14px;">No customer records found.</td></tr>`;

    detailBox.innerHTML = `
      <div style="margin-bottom:12px;">
        <strong style="color:var(--accent); font-size:14px;">Repeat Customers & Buildings (${rangeLabel})</strong>
      </div>
      <div class="table-box" style="margin-bottom:0;">
        <table>
          <thead>
            <tr><th>Customer</th><th>Building</th><th>Type</th><th>Orders</th><th>Total Value</th><th>Due</th></tr>
          </thead>
          <tbody>${custRows}</tbody>
        </table>
      </div>
    `;
    return;
  }

  // Default: 'sales' -> Sales Breakdown + Building Performance
  const bldgRows = data.buildingsSorted.length
    ? data.buildingsSorted
        .map(
          (b) => `
        <tr>
          <td><strong>${b.name}</strong>${b.area ? `<div style="font-size:11px; color:var(--text-muted);">${b.area}</div>` : ""}</td>
          <td>${b.customersCount}</td>
          <td>${b.ordersCount}</td>
          <td>₹${b.subSales.toLocaleString("en-IN")}</td>
          <td>₹${b.dailySales.toLocaleString("en-IN")}</td>
          <td><strong style="color:#34d399;">₹${b.totalSales.toLocaleString("en-IN")}</strong></td>
        </tr>`,
        )
        .join("")
    : `<tr><td colspan="6" style="text-align:center; color:var(--text-muted); padding:14px;">No building sales found.</td></tr>`;

  detailBox.innerHTML = `
    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:10px; margin-bottom:14px;">
      <div style="background:var(--surface); border:1px solid var(--border); border-radius:10px; padding:12px;">
        <span style="font-size:11px; color:var(--text-muted); display:block;">Subscriptions</span>
        <strong style="color:#fbbf24; font-size:16px;">₹${data.subscriptionSupplySales.toLocaleString("en-IN")}</strong>
        <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">${data.subscriptionSupplyCount} entries</div>
      </div>
      <div style="background:var(--surface); border:1px solid var(--border); border-radius:10px; padding:12px;">
        <span style="font-size:11px; color:var(--text-muted); display:block;">Daily Orders</span>
        <strong style="color:#38bdf8; font-size:16px;">₹${data.dailyOrdersSales.toLocaleString("en-IN")}</strong>
        <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">${data.dailyOrdersCount} orders</div>
      </div>
    </div>

    <div style="margin-bottom:10px;">
      <strong style="color:var(--accent); font-size:14px;">Building Performance (${rangeLabel})</strong>
    </div>
    <div class="table-box" style="margin-bottom:0;">
      <table>
        <thead>
          <tr><th>Building</th><th>Customers</th><th>Orders</th><th>Subscription</th><th>Daily</th><th>Total Sales</th></tr>
        </thead>
        <tbody>${bldgRows}</tbody>
      </table>
    </div>
  `;
}

window.setTasteaDashTimeframe = function (tf) {
  window.tasteaDashState.timeframe = tf || "all";
  window.renderTasteaDashboard();
};

window.selectTasteaDashCard = function (cardKey) {
  window.tasteaDashState.selectedCard = cardKey || "sales";
  window.renderTasteaDashboard();
};

window.renderTasteaDashboard = function () {
  const gridEl = document.getElementById("tastea-dash-metrics-grid");
  const periodLabelEl = document.getElementById("tastea-dash-period-label");
  if (!gridEl) return;

  const tf = window.tasteaDashState.timeframe || "all";
  const selectedCard = window.tasteaDashState.selectedCard || "sales";
  const range = getTasteaDashRange(tf);

  if (periodLabelEl) periodLabelEl.textContent = range.label;

  document
    .querySelectorAll("#tastea-dash-timeframe-bar .filter-btn")
    .forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-tf") === tf);
    });

  const data = buildMasterAndLedgerAnalytics(range);

  const cards = [
    {
      key: "sales",
      title: "TOTAL SALES",
      value: `₹${data.totalSales.toLocaleString("en-IN")}`,
      sub: `Sub ₹${data.subscriptionSupplySales.toLocaleString("en-IN")} • Daily ₹${data.dailyOrdersSales.toLocaleString("en-IN")}`,
      color: "#f59e0b",
    },
    {
      key: "collected",
      title: "CASH COLLECTED",
      value: `₹${data.totalCollected.toLocaleString("en-IN")}`,
      sub: `Pending Due: ₹${data.totalPendingDue.toLocaleString("en-IN")}`,
      color: "#34d399",
    },
    {
      key: "products",
      title: "TOP PRODUCT",
      value: data.topProduct ? data.topProduct.name : "-",
      sub: data.topProduct
        ? `${data.topProduct.qty.toLocaleString("en-IN")} sold • ₹${data.topProduct.revenue.toLocaleString("en-IN")}`
        : "No sales yet",
      color: "#38bdf8",
    },
    {
      key: "customers",
      title: "REPEAT CUSTOMERS",
      value: `${data.repeatCustomers.length}`,
      sub: data.topCustomer
        ? `Top: ${data.topCustomer.name} (${data.topCustomer.building})`
        : `${data.customersSorted.length} total customers`,
      color: "#c084fc",
    },
  ];

  gridEl.style.gridTemplateColumns = "";
  gridEl.innerHTML = cards
    .map((c) => {
      const isActive = selectedCard === c.key;
      return `
        <div
          class="metric-card"
          style="--accent:${c.color}; ${isActive ? `border-color:${c.color}; background:var(--surface-hover);` : ""}"
          onclick="selectTasteaDashCard('${c.key}')"
        >
          <span class="metric-title">${c.title}</span>
          <h3 class="metric-value" style="color:${c.color};">${c.value}</h3>
          <small style="font-size:10.5px; color:var(--text-muted); margin-top:4px; line-height:1.25;">${c.sub}</small>
        </div>
      `;
    })
    .join("");

  renderDashDetailContent(data, selectedCard, range.label);
};

window.renderDashboards = window.renderTasteaDashboard;
