// ============================================================================
// TASTEA ADMIN HUB: 7-DASHBOARD.JS (GROWTH MILESTONES + AUTO-WA QUEUE + NO-SUN)
// ============================================================================

window.activeDashSubTab = window.activeDashSubTab || "overview";
window.activeDashTimeframe = window.activeDashTimeframe || "all"; // 'today' | 'week' | 'month' | 'all'

window.dashWaQueueState = window.dashWaQueueState || {
  segment: "due", // "due" | "zero_sales" | "regular"
  kitchenMode: "open", // "open" | "closed"
  sentPhones: {},
  skippedPhones: {},
};

function cleanDashPhone10(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  const last10 = digits.length >= 10 ? digits.slice(-10) : "";
  return /^[6-9]\d{9}$/.test(last10) ? last10 : "";
}

// 1. SHARED ENGINE: DAY-BY-DAY SUBSCRIPTION HISTORY (STRICTLY EXCLUDING SUNDAYS)
window.getSubscriptionDayByDayHistory = function (
  sub,
  fromIso = "",
  toIso = "",
) {
  if (!sub) return { rows: [], totalCups: 0, totalAmount: 0, workingDays: 0 };

  const fallbackM = Number(sub.morningQty ?? sub.morning_cups ?? 0);
  const fallbackE = Number(sub.eveningQty ?? sub.evening_cups ?? 0);
  const rate = Number(sub.unitPrice || sub.ratePerCup || 12);

  if (
    fallbackM <= 0 &&
    fallbackE <= 0 &&
    (!Array.isArray(sub.cupOverrides) || sub.cupOverrides.length === 0)
  ) {
    return { rows: [], totalCups: 0, totalAmount: 0, workingDays: 0 };
  }

  const rawStart = String(
    sub.startDate || sub.createdAt || sub.created_at || "",
  ).slice(0, 10);
  const parseLocalIso = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "").trim());
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0);
  };

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const subStart = parseLocalIso(rawStart) || new Date(today);
  const filterStart = parseLocalIso(fromIso);
  const filterEnd = parseLocalIso(toIso);

  const effectiveStart =
    filterStart && filterStart > subStart ? filterStart : subStart;
  const effectiveEnd = filterEnd && filterEnd < today ? filterEnd : today;

  if (effectiveStart > effectiveEnd) {
    return { rows: [], totalCups: 0, totalAmount: 0, workingDays: 0 };
  }

  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const opDays =
    Array.isArray(sub.operatingDays) && sub.operatingDays.length > 0
      ? sub.operatingDays.filter((d) => d !== "Sun")
      : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const pausedDays = Array.isArray(sub.pausedDays) ? sub.pausedDays : [];
  const pausedDates = new Set(
    Array.isArray(sub.pausedDates) ? sub.pausedDates : [],
  );

  const rows = [];
  let totalCups = 0;
  let totalAmount = 0;

  const cur = new Date(effectiveStart);
  while (cur <= effectiveEnd) {
    const dow = cur.getDay();
    if (dow !== 0) {
      const dName = dayNames[dow];
      const iso = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}-${String(cur.getDate()).padStart(2, "0")}`;
      if (
        opDays.includes(dName) &&
        !pausedDays.includes(dName) &&
        !pausedDates.has(iso)
      ) {
        const resolved =
          typeof window.getSubscriptionCupsForDate === "function"
            ? window.getSubscriptionCupsForDate(sub, iso)
            : { morningQty: fallbackM, eveningQty: fallbackE };

        const mQty = Number(resolved.morningQty ?? fallbackM ?? 0);
        const eQty = Number(resolved.eveningQty ?? fallbackE ?? 0);
        const dailyCups = mQty + eQty;
        const dailyAmount = dailyCups * rate;

        if (dailyCups > 0) {
          totalCups += dailyCups;
          totalAmount += dailyAmount;
          rows.push({
            date: iso,
            dayName: dName,
            morningQty: mQty,
            eveningQty: eQty,
            cups: dailyCups,
            rate,
            amount: dailyAmount,
            particulars: `Tea Supply (${mQty > 0 ? `AM ${mQty}` : ""}${mQty > 0 && eQty > 0 ? " + " : ""}${eQty > 0 ? `PM ${eQty}` : ""} = ${dailyCups} cups @ ₹${rate})`,
          });
        }
      }
    }
    cur.setDate(cur.getDate() + 1);
  }

  return {
    rows,
    totalCups,
    totalAmount,
    workingDays: rows.length,
  };
};
// 2. CLEAN SUB-TAB LABELS & SWITCHER
function syncCleanDashboardTabLabels() {
  const map = {
    overview: "Overview",
    batches: "Subscriptions",
    buildings: "Buildings",
    financial: "Financial",
  };
  document.querySelectorAll("#dash-subtabs-bar .filter-btn").forEach((btn) => {
    const k = btn.getAttribute("data-dsub");
    if (map[k]) btn.textContent = map[k];
  });
}

window.setDashboardSubTab = function (subKey, btnEl) {
  window.activeDashSubTab = subKey || "overview";
  syncCleanDashboardTabLabels();
  const bar = document.getElementById("dash-subtabs-bar");
  if (bar) {
    bar.querySelectorAll(".filter-btn").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-dsub") === subKey);
    });
  }
  if (btnEl) btnEl.classList.add("active");
  ["overview", "batches", "buildings", "financial"].forEach((k) => {
    const pan = document.getElementById(`dash-sub-${k}`);
    if (pan) pan.style.display = k === subKey ? "block" : "none";
  });
  renderGrowthDashboard();
};

window.setDashboardTimeframe = function (tf) {
  window.activeDashTimeframe = tf || "all";
  renderGrowthDashboard();
};

function getDashRangeIso(tf) {
  const now = new Date();
  const fmt = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const todayIso = fmt(now);

  if (tf === "today") return { from: todayIso, to: todayIso, label: "Today" };
  if (tf === "week") {
    const d = new Date(now);
    const diff = d.getDay() === 0 ? -6 : 1 - d.getDay();
    d.setDate(d.getDate() + diff);
    return { from: fmt(d), to: todayIso, label: "This Week" };
  }
  if (tf === "month") {
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: fmt(first), to: todayIso, label: "This Month" };
  }
  return { from: "", to: todayIso, label: "All-Time (From Start Date)" };
}

// 3. AUTO WHATSAPP QUEUE BUILDER & SEQUENTIAL SENDER
function getUnifiedSocialWaTemplate(tplId, vars = {}) {
  const fallbackTemplates = {
    tpl_pay_reminder:
      `*TASTEA F&B — நிலுவை நினைவூட்டல்* ☕\n` +
      `────────────────────\n` +
      `வணக்கம் *{customerName}*,\n` +
      `உங்கள் கணக்கின் இனிமையான நினைவூட்டல்:\n\n` +
      `- அலுவலகம் : {buildingName}\n` +
      `- நிலுவைத் தொகை : *₹{dueAmount}*\n` +
      `────────────────────\n` +
      `வசதியான நேரத்தில் UPI மூலம் செலுத்தி உதவ வேண்டுகிறோம்.\n` +
      `மிக்க நன்றி! 🙏`,
    tpl_sub_due_reminder:
      `*TASTEA F&B — சப்ஸ்கிரிப்ஷன் நிலுவை* ☕\n` +
      `────────────────────\n` +
      `வணக்கம் *{customerName}*,\n` +
      `*{buildingName}* அலுவலக சப்ஸ்கிரிப்ஷனின் நிலுவை விவரம்:\n\n` +
      `- சப்ஸ்கிரிப்ஷன் நிலுவை : *₹{dueAmount}*\n` +
      `────────────────────\n` +
      `வசதியான நேரத்தில் UPI மூலம் செலுத்தி உதவ வேண்டுகிறோம்.\n` +
      `மிக்க நன்றி! 🙏`,
    tpl_todays_special:
      `வணக்கம் {customerName},\n` +
      `Tastea - {buildingName}\n\n` +
      `இன்றைய சூடான டீ மற்றும் சிற்றுண்டி வகைகள் இப்போ கிடைக்குது.\n\n` +
      `இங்கே ஆர்டர் செய்யுங்க:\n` +
      `www.tasteasnacks.in`,
    tpl_place_order:
      `வணக்கம் {customerName},\n` +
      `Tastea - {buildingName}\n\n` +
      `புதிய பேட்ச் இப்போ திறந்திருக்கு.\n` +
      `அடுத்த 15 நிமிடத்துக்குள்ள ஆர்டர் செய்யலாம்.\n\n` +
      `இங்கே ஆர்டர் செய்யுங்க:\n` +
      `www.tasteasnacks.in`,
    tpl_cutoff_closing:
      `வணக்கம் {customerName},\n` +
      `Tastea - {buildingName}\n\n` +
      `இந்த நேரத்துக்கான ஆர்டர் முடிய இன்னும் 10 நிமிடமே இருக்கு.\n` +
      `சீக்கிரமா ஆர்டர் பண்ணிக்கோங்க.\n\n` +
      `இங்கே ஆர்டர் செய்யுங்க:\n` +
      `www.tasteasnacks.in`,
  };

  const liveList =
    (Array.isArray(window.whatsAppTemplates) && window.whatsAppTemplates.length
      ? window.whatsAppTemplates
      : typeof whatsAppTemplates !== "undefined" &&
          Array.isArray(whatsAppTemplates) &&
          whatsAppTemplates.length
        ? whatsAppTemplates
        : typeof DEFAULT_CRM_WA_TEMPLATES !== "undefined" &&
            Array.isArray(DEFAULT_CRM_WA_TEMPLATES)
          ? DEFAULT_CRM_WA_TEMPLATES
          : []) || [];

  const matched = liveList.find((t) => String(t.id) === String(tplId));
  let rawText = (matched && matched.text) || fallbackTemplates[tplId] || "";

  return String(rawText)
    .replace(/\{customerName\}/g, vars.customerName || "Customer")
    .replace(/\{buildingName\}/g, vars.buildingName || "Office")
    .replace(/\{dueAmount\}/g, vars.dueAmount || "0");
}

function buildDashboardWaQueueLists() {
  const customers = Array.isArray(window.cachedCustomers)
    ? window.cachedCustomers
    : [];
  const subs = Array.isArray(window.cachedSubscriptions)
    ? window.cachedSubscriptions
    : [];
  const orders =
    typeof window.getUnifiedAllOrders === "function"
      ? window.getUnifiedAllOrders()
      : [];

  const activeSubPhones = new Set();
  const activeSubBldgs = new Set();
  subs.forEach((s) => {
    const st = String(s.status || "Active").toLowerCase();
    if (st.includes("cancel") || st.includes("pause")) return;
    const ph = cleanDashPhone10(s.phone);
    const bldg = String(s.buildingName || s.name || "")
      .trim()
      .toUpperCase();
    if (ph) activeSubPhones.add(ph);
    if (bldg) activeSubBldgs.add(bldg);
  });

  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recentOrderPhones = new Set();
  const orderCountByPhone = {};
  const itemsByPhone = {};
  const beverageCupsByPhone = {};
  const bevRegex =
    /\b(tea|coffee|milk|boost|horlicks|sukku|karupatti|ginger|cardamom|lemon|juice|rose\s*milk|badam)\b/i;

  orders.forEach((o) => {
    const ph = cleanDashPhone10(o.phone);
    if (!ph) return;
    orderCountByPhone[ph] = (orderCountByPhone[ph] || 0) + 1;
    const items = Array.isArray(o.items_json)
      ? o.items_json
      : Array.isArray(o.items)
        ? o.items
        : [];
    let qtySum = 0;
    let bevSum = 0;
    items.forEach((it) => {
      const q = Number(it.qty || it.quantity || 1);
      const nm = String(it.name || it.title || "");
      const cat = String(it.category || "");
      qtySum += q;
      if (bevRegex.test(nm) || /beverage|tea|coffee/i.test(cat)) {
        bevSum += q;
      }
    });
    if (!items.length) qtySum = 1;
    itemsByPhone[ph] = (itemsByPhone[ph] || 0) + qtySum;
    beverageCupsByPhone[ph] = (beverageCupsByPhone[ph] || 0) + bevSum;

    const dt = new Date(o.created_at || o.date || 0).getTime();
    if (!isNaN(dt) && dt >= sevenDaysAgoMs) {
      recentOrderPhones.add(ph);
    }
  });

  // A. DUE PAYMENT REMINDER LIST (SYNCED WITH SOCIAL TEMPLATES)
  const dueMap = new Map();
  customers.forEach((c) => {
    const ph = cleanDashPhone10(c.phone);
    const due = Math.max(0, Number(c.outstanding || 0));
    if (!ph || due <= 0) return;
    const name = c.customer_name || "Customer";
    const bldg = c.building_name || "Office";
    const formattedDue = due.toLocaleString("en-IN");
    dueMap.set(ph, {
      phone: ph,
      name,
      building: bldg,
      amount: due,
      tag: `Due ₹${formattedDue}`,
      msg: getUnifiedSocialWaTemplate("tpl_pay_reminder", {
        customerName: name,
        buildingName: bldg,
        dueAmount: formattedDue,
      }),
    });
  });

  subs.forEach((s) => {
    const st = String(s.status || "Active").toLowerCase();
    const paySt = String(s.payment_status || "Pending").toLowerCase();
    if (st.includes("cancel") || paySt === "paid") return;
    const ph = cleanDashPhone10(s.phone);
    const due = Number(s.price || 0);
    if (!ph || due <= 0 || dueMap.has(ph)) return;
    const bldg = s.buildingName || s.name || "Office";
    const custName = s.name || bldg;
    const formattedDue = due.toLocaleString("en-IN");
    dueMap.set(ph, {
      phone: ph,
      name: custName,
      building: bldg,
      amount: due,
      tag: `Sub Due ₹${formattedDue}`,
      msg: getUnifiedSocialWaTemplate("tpl_sub_due_reminder", {
        customerName: custName,
        buildingName: bldg,
        dueAmount: formattedDue,
      }),
    });
  });

  // B. ZERO SALES (7+ DAYS NO ORDER) MENU SHARE LIST
  const zeroMap = new Map();
  customers.forEach((c) => {
    const ph = cleanDashPhone10(c.phone);
    if (!ph) return;
    const bldgUpper = String(c.building_name || "")
      .trim()
      .toUpperCase();
    if (activeSubPhones.has(ph) || (bldgUpper && activeSubBldgs.has(bldgUpper)))
      return;
    if (recentOrderPhones.has(ph)) return;
    if (zeroMap.has(ph)) return;

    const name = c.customer_name || "Customer";
    const bldg = c.building_name || "Office";
    zeroMap.set(ph, {
      phone: ph,
      name,
      building: bldg,
      tag: "7d+ No Order",
      msg: getUnifiedSocialWaTemplate("tpl_todays_special", {
        customerName: name,
        buildingName: bldg,
      }),
    });
  });

  // C. REGULAR USERS (2+ ORDERS OR ACTIVE SUB) — KITCHEN OPEN / CLOSED
  const mode = window.dashWaQueueState.kitchenMode || "open";
  const regMap = new Map();
  customers.forEach((c) => {
    const ph = cleanDashPhone10(c.phone);
    if (!ph) return;
    const isSub = activeSubPhones.has(ph);
    const ordCnt = orderCountByPhone[ph] || 0;
    if (!isSub && ordCnt < 2) return;
    if (regMap.has(ph)) return;

    const name = c.customer_name || "Customer";
    const bldg = c.building_name || "Office";
    const tplId = mode === "open" ? "tpl_place_order" : "tpl_cutoff_closing";

    regMap.set(ph, {
      phone: ph,
      name,
      building: bldg,
      tag: isSub ? "Subscriber" : `${ordCnt} Orders`,
      msg: getUnifiedSocialWaTemplate(tplId, {
        customerName: name,
        buildingName: bldg,
      }),
    });
  });

  // D. HOT-TO-SUB CONVERSION LEADS (Repeat Hot Buyers without Subscription)
  const conversionLeads = [];
  customers.forEach((c) => {
    const ph = cleanDashPhone10(c.phone);
    if (!ph || activeSubPhones.has(ph)) return;
    const ordCnt = orderCountByPhone[ph] || 0;
    const totalItems = itemsByPhone[ph] || 0;
    const bevCups = beverageCupsByPhone[ph] || 0;
    if (ordCnt >= 3 || bevCups >= 8 || totalItems >= 10) {
      conversionLeads.push({
        id: c.id,
        phone: ph,
        name: c.customer_name || "Customer",
        building: c.building_name || "Office",
        orders: ordCnt,
        items: totalItems,
        cups: bevCups,
      });
    }
  });
  conversionLeads.sort((a, b) => b.cups - a.cups || b.items - a.items);
  return {
    due: Array.from(dueMap.values()),
    zero_sales: Array.from(zeroMap.values()),
    regular: Array.from(regMap.values()),
    conversionLeads,
  };
}
window.setDashWaSegment = function (seg) {
  window.dashWaQueueState.segment = seg || "due";
  renderGrowthDashboard();
};

window.setDashWaKitchenMode = function (mode) {
  window.dashWaQueueState.kitchenMode = mode || "open";
  window.dashWaQueueState.sentPhones = {};
  window.dashWaQueueState.skippedPhones = {};
  renderGrowthDashboard();
};

window.resetDashWaQueue = function () {
  window.dashWaQueueState.sentPhones = {};
  window.dashWaQueueState.skippedPhones = {};
  renderGrowthDashboard();
};

window.sendNextDashWaQueueItem = function (phone, skipOnly = false) {
  const cleanPh = cleanDashPhone10(phone);
  if (!cleanPh) return;

  if (skipOnly) {
    window.dashWaQueueState.skippedPhones[cleanPh] = true;
    renderGrowthDashboard();
    return;
  }

  const customTxt = document.getElementById("dash-wa-preview-msg")?.value;
  const lists = buildDashboardWaQueueLists();
  const seg = window.dashWaQueueState.segment || "due";
  const item = (lists[seg] || []).find((x) => x.phone === cleanPh);
  const finalMsg = (customTxt && customTxt.trim()) || (item ? item.msg : "");

  if (finalMsg) {
    if (typeof window.sendWhatsAppTextOnly === "function") {
      window.sendWhatsAppTextOnly(cleanPh, finalMsg);
    } else {
      window.open(
        `https://api.whatsapp.com/send?phone=91${cleanPh}&text=${encodeURIComponent(finalMsg)}`,
        "_blank",
      );
    }
  }

  window.dashWaQueueState.sentPhones[cleanPh] = true;
  renderGrowthDashboard();
};

window.pitchSubscriptionToHotLead = function (phone, name, bldg) {
  const cleanPh = cleanDashPhone10(phone);
  if (!cleanPh) return;
  const msg = `வணக்கம் ${name} (${bldg})! ☕🏢\nநீங்கள் தொடர்ந்து Tastea-வில் ஆர்டர் செய்வதற்கு மிக்க நன்றி!\nதினமும் ஆர்டர் செய்யும் நேரத்தை மிச்சப்படுத்த, எங்கள் *Weekly Corporate Tea Pass* (₹12–₹15/cup + இலவச மாலை சுண்டல் வகைகள்) திட்டத்தில் இணையலாம்.\nவிருப்பம் இருந்தால் பதில் அனுப்புங்கள்!\nwww.tasteasnacks.in`;
  if (typeof window.sendWhatsAppTextOnly === "function") {
    window.sendWhatsAppTextOnly(cleanPh, msg);
  } else {
    window.open(
      `https://api.whatsapp.com/send?phone=91${cleanPh}&text=${encodeURIComponent(msg)}`,
      "_blank",
    );
  }
};

// 4. PRINT DAY-BY-DAY SUBSCRIPTION STATEMENT (NO SUNDAYS)
window.openSubDayByDayStatementModal = function (subId) {
  const sub = (window.cachedSubscriptions || []).find(
    (s) => String(s.id) === String(subId),
  );
  if (!sub) return;
  const hist = window.getSubscriptionDayByDayHistory(sub);
  const bldg = sub.buildingName || sub.name || "Office";

  const modal = document.getElementById("detail-modal");
  const titleEl = document.getElementById("modal-title");
  const bodyEl = document.getElementById("modal-body");
  if (!modal || !titleEl || !bodyEl) return;

  titleEl.innerText = `📄 ${bldg} — Day-by-Day Statement (No Sundays)`;
  bodyEl.innerHTML = `
    <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:8px; margin-bottom:12px;">
      <div style="background:var(--bg-main); padding:10px; border-radius:8px; border:1px solid var(--border);">
        <span style="font-size:10px; color:var(--text-muted); display:block;">WORKING DAYS</span>
        <strong style="color:#38bdf8; font-size:15px;">${hist.workingDays} Days</strong>
      </div>
      <div style="background:var(--bg-main); padding:10px; border-radius:8px; border:1px solid var(--border);">
        <span style="font-size:10px; color:var(--text-muted); display:block;">TOTAL CUPS</span>
        <strong style="color:#fbbf24; font-size:15px;">${hist.totalCups.toLocaleString("en-IN")}</strong>
      </div>
      <div style="background:var(--bg-main); padding:10px; border-radius:8px; border:1px solid var(--border);">
        <span style="font-size:10px; color:var(--text-muted); display:block;">TOTAL VALUE</span>
        <strong style="color:#34d399; font-size:15px;">₹${hist.totalAmount.toLocaleString("en-IN")}</strong>
      </div>
    </div>
    <div class="table-box" style="max-height:52vh; overflow-y:auto;">
      <table>
        <thead>
          <tr><th>Date</th><th>Day</th><th>AM / PM</th><th>Cups</th><th>Amount</th></tr>
        </thead>
        <tbody>
          ${[...hist.rows]
            .reverse()
            .map(
              (r) => `
              <tr>
                <td><strong>${r.date}</strong></td>
                <td>${r.dayName}</td>
                <td>${r.morningQty} / ${r.eveningQty}</td>
                <td>${r.cups}</td>
                <td><strong style="color:#34d399;">₹${r.amount.toLocaleString("en-IN")}</strong></td>
              </tr>`,
            )
            .join("")}
        </tbody>
      </table>
    </div>
  `;
  modal.style.display = "flex";
};

// 5. MAIN CLEAN DASHBOARD RENDERER
window.renderGrowthDashboard = function () {
  syncCleanDashboardTabLabels();
  const overviewEl = document.getElementById("dash-sub-overview");
  const subsEl = document.getElementById("dash-sub-batches");
  const buildingsEl = document.getElementById("dash-sub-buildings");
  const financialEl = document.getElementById("dash-sub-financial");
  if (!overviewEl) return;

  const tf = window.activeDashTimeframe || "all";
  const range = getDashRangeIso(tf);

  const allOrders =
    typeof window.getUnifiedAllOrders === "function"
      ? window.getUnifiedAllOrders()
      : [];

  const periodOrders = allOrders.filter((o) => {
    const iso = String(o.date || o.created_at || "").slice(0, 10);
    if (range.from && iso && iso < range.from) return false;
    if (range.to && iso && iso > range.to) return false;
    return true;
  });

  // Retail & Party Orders
  let hotMenuRev = 0,
    hotMenuCount = 0;
  let partyRev = 0,
    partyCount = 0;
  let ordersPaid = 0,
    ordersDue = 0;
  const itemMap = {};
  const bldgMap = {};

  (window.masterBuildingsList || []).forEach((b) => {
    const key = String(b.name || b.buildingName || b.building_name || "")
      .trim()
      .toUpperCase();
    if (!key) return;
    bldgMap[key] = {
      name: key,
      franchiseId: b.franchiseId || "HQ",
      commPct: Number(
        b.franchiseCommPct ??
          (b.franchiseId && b.franchiseId !== "HQ" ? 15 : 0),
      ),
      rev: 0,
      netPaid: 0,
      orders: 0,
      subRev: 0,
    };
  });

  periodOrders.forEach((o) => {
    const amt = Number(o.total_amount || 0);
    if (o._isParty) {
      partyRev += amt;
      partyCount++;
    } else {
      hotMenuRev += amt;
      hotMenuCount++;
    }
    if (o._isPaid) ordersPaid += amt;
    else ordersDue += amt;

    const bKey = String(o.building_name || o.buildingName || "OFFICE")
      .trim()
      .toUpperCase();
    if (!bldgMap[bKey]) {
      bldgMap[bKey] = {
        name: bKey,
        franchiseId: "HQ",
        commPct: 0,
        rev: 0,
        netPaid: 0,
        orders: 0,
        subRev: 0,
      };
    }
    const brk =
      typeof window.computeOrderFinancialBreakup === "function"
        ? window.computeOrderFinancialBreakup(o)
        : { netProductAmount: amt };
    bldgMap[bKey].rev += amt;
    bldgMap[bKey].orders += 1;
    if (o._isPaid) bldgMap[bKey].netPaid += Number(brk.netProductAmount || 0);

    const items = Array.isArray(o.items_json)
      ? o.items_json
      : Array.isArray(o.items)
        ? o.items
        : [];
    items.forEach((it) => {
      const nm = String(it.name || it.title || "Item").trim();
      const q = Number(it.qty || it.quantity || 1);
      const val = Number(it.price || 0) * q;
      if (!itemMap[nm]) itemMap[nm] = { name: nm, qty: 0, rev: 0 };
      itemMap[nm].qty += q;
      itemMap[nm].rev += val;
    });
  });

  // Subscriptions (Day-by-Day, Excluding Sundays)
  const rawAllSubs = window.cachedSubscriptions || [];
  const allSubs = rawAllSubs.filter(
    (s) =>
      !String(s.status || "")
        .toLowerCase()
        .includes("cancel"),
  );
  const pausedSubs = allSubs.filter((s) =>
    String(s.status || "")
      .toLowerCase()
      .includes("pause"),
  );
  const activeDeliveringSubs = allSubs.filter(
    (s) =>
      !String(s.status || "")
        .toLowerCase()
        .includes("pause"),
  );

  let subTotalRev = 0;
  let subTotalCups = 0;
  let subPeriodDue = 0;

  const subSummaries = allSubs.map((sub) => {
    const hist = window.getSubscriptionDayByDayHistory(
      sub,
      range.from,
      range.to,
    );
    const isPaid =
      String(sub.payment_status || "Pending").toLowerCase() === "paid";

    let dueAmt = 0;
    if (!isPaid) {
      if (tf === "today") {
        dueAmt = hist.totalAmount;
      } else if (tf === "week") {
        dueAmt = Math.min(
          hist.totalAmount,
          Number(sub.price || hist.totalAmount),
        );
      } else {
        dueAmt = Number(sub.price || hist.totalAmount);
      }
    }

    subTotalRev += hist.totalAmount;
    subTotalCups += hist.totalCups;
    subPeriodDue += dueAmt;

    const bKey = String(sub.buildingName || sub.name || "OFFICE")
      .trim()
      .toUpperCase();
    if (!bldgMap[bKey]) {
      bldgMap[bKey] = {
        name: bKey,
        franchiseId: "HQ",
        commPct: 0,
        rev: 0,
        netPaid: 0,
        orders: 0,
        subRev: 0,
      };
    }
    bldgMap[bKey].rev += hist.totalAmount;
    bldgMap[bKey].subRev += hist.totalAmount;

    return { sub, hist, isPaid, dueAmt, bKey };
  });

  const nonSubCustomerDues = (window.cachedCustomers || []).reduce((sum, c) => {
    const isSubCust =
      String(c.customer_type || "").toLowerCase() === "subscription";
    if (isSubCust) return sum;
    return sum + Math.max(0, Number(c.outstanding || 0));
  }, 0);

  const grossRevenue = hotMenuRev + partyRev + subTotalRev;
  const totalDue =
    tf === "all"
      ? Math.max(ordersDue, nonSubCustomerDues) + subPeriodDue
      : ordersDue + subPeriodDue;
  const totalCollected = Math.max(0, grossRevenue - totalDue);

  // Growth Milestone Calculations
  const dailySubCups = activeDeliveringSubs.reduce(
    (s, sub) => s + Number(sub.morningQty || 0) + Number(sub.eveningQty || 0),
    0,
  );
  const dailySubRunRate = activeDeliveringSubs.reduce(
    (s, sub) =>
      s +
      (Number(sub.morningQty || 0) + Number(sub.eveningQty || 0)) *
        Number(sub.unitPrice || 12),
    0,
  );
  const monthlyProjectedSubRev = dailySubRunRate * 26;
  const nextCupMilestone =
    dailySubCups < 250
      ? 250
      : dailySubCups < 500
        ? 500
        : dailySubCups < 1000
          ? 1000
          : Math.ceil((dailySubCups + 100) / 500) * 500;
  const milestonePct = Math.min(
    100,
    Math.round((dailySubCups / nextCupMilestone) * 100),
  );
  const cupsGap = Math.max(0, nextCupMilestone - dailySubCups);
  const officesNeeded = Math.max(1, Math.ceil(cupsGap / 40));
  const collectionPct =
    grossRevenue > 0 ? Math.round((totalCollected / grossRevenue) * 100) : 100;

  // Upsell Gaps (Morning-only or Evening-only subscriptions)
  const batchUpsellList = activeDeliveringSubs.filter((s) => {
    const m = Number(s.morningQty || 0);
    const e = Number(s.eveningQty || 0);
    return (m > 0 && e === 0) || (e > 0 && m === 0);
  });

  // Auto WA Queue State
  const waLists = buildDashboardWaQueueLists();
  const qState = window.dashWaQueueState;
  const currentSeg = qState.segment || "due";
  const activeQueue = waLists[currentSeg] || [];
  const sentCount = activeQueue.filter(
    (x) => qState.sentPhones[x.phone],
  ).length;
  const remainingQueue = activeQueue.filter(
    (x) => !qState.sentPhones[x.phone] && !qState.skippedPhones[x.phone],
  );
  const nextRecipient = remainingQueue[0] || null;

  const periodBarHtml = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:14px; background:var(--bg-main); padding:10px 12px; border-radius:10px; border:1px solid var(--border);">
      <strong style="font-size:12.5px; color:var(--accent);">${range.label}</strong>
      <div style="display:flex; gap:6px; flex-wrap:wrap;">
        <button type="button" class="filter-btn ${tf === "today" ? "active" : ""}" style="padding:5px 10px; font-size:11px;" onclick="setDashboardTimeframe('today')">Today</button>
        <button type="button" class="filter-btn ${tf === "week" ? "active" : ""}" style="padding:5px 10px; font-size:11px;" onclick="setDashboardTimeframe('week')">This Week</button>
        <button type="button" class="filter-btn ${tf === "month" ? "active" : ""}" style="padding:5px 10px; font-size:11px;" onclick="setDashboardTimeframe('month')">This Month</button>
        <button type="button" class="filter-btn ${tf === "all" ? "active" : ""}" style="padding:5px 10px; font-size:11px;" onclick="setDashboardTimeframe('all')">All-Time</button>
      </div>
    </div>
  `;

  // TAB 1: OVERVIEW
  const topItems = Object.values(itemMap)
    .sort((a, b) => b.rev - a.rev)
    .slice(0, 8);

  overviewEl.innerHTML = `
    ${periodBarHtml}
  <div class="metrics-grid-full" style="margin-bottom:16px;">
      <div class="metric-card" style="--accent:#34d399; cursor:pointer;" onclick="setDashboardSubTab('buildings')">
        <span class="metric-title">TOTAL REVENUE</span>
        <h3 class="metric-value" style="color:#34d399;">₹${grossRevenue.toLocaleString("en-IN")}</h3>
      </div>
      <div class="metric-card" style="--accent:#38bdf8; cursor:pointer;" onclick="setDashboardSubTab('financial')">
        <span class="metric-title">COLLECTED (${collectionPct}%)</span>
        <h3 class="metric-value" style="color:#38bdf8;">₹${totalCollected.toLocaleString("en-IN")}</h3>
      </div>
      <div class="metric-card" style="--accent:#f87171; cursor:pointer;" onclick="setDashboardSubTab('financial')">
        <span class="metric-title">PENDING DUE</span>
        <h3 class="metric-value" style="color:#f87171;">₹${totalDue.toLocaleString("en-IN")}</h3>
      </div>
      <div class="metric-card" style="--accent:#f59e0b; cursor:pointer;" onclick="setDashboardSubTab('batches')">
        <span class="metric-title">SUBSCRIPTIONS</span>
        <h3 class="metric-value" style="color:#f59e0b;">${activeDeliveringSubs.length} Active</h3>
      </div>
    </div>
    <!-- GROWTH MILESTONE & FOCUS RADAR -->
    <div style="background:var(--bg-main); border:1.5px solid var(--border); border-radius:12px; padding:14px; margin-bottom:16px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
        <div>
          <strong style="color:var(--accent); font-size:13.5px;">🎯 Growth Milestone: ${dailySubCups} / ${nextCupMilestone} Cups Per Day (${milestonePct}%)</strong>
          <div style="font-size:11.5px; color:var(--text-muted); margin-top:2px;">
            Monthly Sub Run-Rate: <strong style="color:#34d399;">₹${monthlyProjectedSubRev.toLocaleString("en-IN")}/mo</strong> (26 working days) •
            Gap: <strong style="color:#fbbf24;">${cupsGap} cups/day</strong> (~${officesNeeded} medium offices)
          </div>
        </div>
        <button type="button" class="btn" style="padding:6px 12px; font-size:11px; background:#34d399; color:#060913; font-weight:900;" onclick="if(typeof openSubscriptionModal==='function') openSubscriptionModal();">
          ➕ Add New Office Pass
        </button>
      </div>

      <div style="width:100%; height:10px; background:var(--surface); border-radius:999px; overflow:hidden; border:1px solid var(--border); margin-bottom:12px;">
        <div style="width:${milestonePct}%; height:100%; background:linear-gradient(90deg, #f59e0b, #34d399); border-radius:999px; transition:width 0.3s;"></div>
      </div>

      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:10px;">
        <div style="background:var(--surface); border:1px solid var(--border); border-radius:10px; padding:10px;">
          <div style="font-size:11.5px; font-weight:800; color:#38bdf8; margin-bottom:6px;">
            🔥 Hot-to-Sub Conversion Radar (${waLists.conversionLeads.length})
          </div>
          ${
            waLists.conversionLeads.length
              ? waLists.conversionLeads
                  .slice(0, 3)
                  .map(
                    (ld) => `
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; padding:5px 0; border-bottom:1px dashed rgba(148,163,184,0.15); font-size:11.5px;">
                      <div>
                        <strong>${ld.name}</strong> <small style="color:var(--text-muted);">(${ld.building} • ${ld.cups} cups)</small>
                      </div>
                      <button type="button" class="btn" style="padding:3px 8px; font-size:10px; background:#10b981; color:#060913; font-weight:800;" onclick="pitchSubscriptionToHotLead('${ld.phone}', '${ld.name.replace(/'/g, "")}', '${ld.building.replace(/'/g, "")}')">Pitch Pass</button>
                    </div>`,
                  )
                  .join("")
              : `<div style="font-size:11px; color:var(--text-muted);">Repeat hot buyers (3+ orders) will appear here for subscription pitch.</div>`
          }
        </div>

        <div style="background:var(--surface); border:1px solid var(--border); border-radius:10px; padding:10px;">
          <div style="font-size:11.5px; font-weight:800; color:#fbbf24; margin-bottom:6px;">
            ⚡ Batch Upsell & Retention (${batchUpsellList.length + pausedSubs.length})
          </div>
          ${
            batchUpsellList.length || pausedSubs.length
              ? [
                  ...batchUpsellList.slice(0, 2).map(
                    (s) => `
                    <div style="font-size:11.5px; padding:4px 0; border-bottom:1px dashed rgba(148,163,184,0.15);">
                      🏢 <strong>${s.buildingName || s.name}</strong>: ${Number(s.morningQty || 0) > 0 ? "Morning only → Pitch Evening Tea + Free Sundal" : "Evening only → Pitch Morning Tea"}
                    </div>`,
                  ),
                  ...pausedSubs.slice(0, 2).map(
                    (s) => `
                    <div style="font-size:11.5px; padding:4px 0; color:#f87171;">
                      ⏸️ <strong>${s.buildingName || s.name}</strong> is Paused — follow up to resume.
                    </div>`,
                  ),
                ].join("")
              : `<div style="font-size:11px; color:#34d399;">✅ All active passes run full day with 0 paused holds.</div>`
          }
        </div>
      </div>
    </div>

    <!-- AUTO WHATSAPP QUEUE -->
    <div style="background:var(--bg-main); border:1.5px solid var(--border); border-radius:12px; padding:14px; margin-bottom:16px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
        <div>
          <strong style="color:#34d399; font-size:13.5px;">📲 Auto WhatsApp Action Queue</strong>
          <div style="font-size:11px; color:var(--text-muted);">1-tap sequential queue for Dues, Zero-Sales Menu Share & Kitchen Open/Closed alerts.</div>
        </div>
       <button type="button" class="btn" style="padding:6px 12px; font-size:11px; background:#38bdf8; color:#060913; font-weight:900;" onclick="resetDashWaQueue()">
  🔄 Reset Queue
</button>
      </div>

      <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px;">
        <button type="button" class="filter-btn ${currentSeg === "due" ? "active" : ""}" style="padding:6px 11px; font-size:11px;" onclick="setDashWaSegment('due')">
          💰 Due Payment (${waLists.due.length})
        </button>
        <button type="button" class="filter-btn ${currentSeg === "zero_sales" ? "active" : ""}" style="padding:6px 11px; font-size:11px;" onclick="setDashWaSegment('zero_sales')">
          📋 Zero Sales Menu (${waLists.zero_sales.length})
        </button>
        <button type="button" class="filter-btn ${currentSeg === "regular" ? "active" : ""}" style="padding:6px 11px; font-size:11px;" onclick="setDashWaSegment('regular')">
          🍳 Regular Users (${waLists.regular.length})
        </button>
      </div>

      ${
        currentSeg === "regular"
          ? `<div style="display:flex; gap:6px; align-items:center; margin-bottom:10px; background:var(--surface); padding:8px 10px; border-radius:8px; border:1px solid var(--border);">
              <span style="font-size:11px; font-weight:800; color:var(--text-muted);">Alert Type:</span>
              <button type="button" class="btn" style="padding:5px 10px; font-size:11px; background:${qState.kitchenMode === "open" ? "#34d399" : "var(--bg-main)"}; color:${qState.kitchenMode === "open" ? "#060913" : "var(--text-main)"}; font-weight:900;" onclick="setDashWaKitchenMode('open')">
                🟢 Kitchen OPEN
              </button>
              <button type="button" class="btn" style="padding:5px 10px; font-size:11px; background:${qState.kitchenMode === "closed" ? "#f87171" : "var(--bg-main)"}; color:${qState.kitchenMode === "closed" ? "#060913" : "var(--text-main)"}; font-weight:900;" onclick="setDashWaKitchenMode('closed')">
                🔴 Kitchen CLOSED
              </button>
            </div>`
          : ""
      }

      ${
        activeQueue.length === 0
          ? `<div style="padding:12px; background:var(--surface); border-radius:8px; font-size:12px; color:var(--text-muted);">No customers with valid 10-digit mobile numbers in this list right now.</div>`
          : nextRecipient
            ? `<div style="background:var(--surface); border:1px solid var(--border); border-radius:10px; padding:12px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px;">
                  <div style="font-size:12.5px;">
                    <span class="pill" style="margin-right:6px;">${sentCount + 1} / ${activeQueue.length}</span>
                    <strong>${nextRecipient.name}</strong> • <span>${nextRecipient.building}</span> • <span style="color:#38bdf8;">${nextRecipient.phone}</span>
                    <span class="pill" style="margin-left:6px;">${nextRecipient.tag}</span>
                  </div>
                  <span style="font-size:11px; color:#34d399; font-weight:800;">Sent: ${sentCount} | Left: ${remainingQueue.length}</span>
                </div>
                <textarea id="dash-wa-preview-msg" rows="3" style="width:100%; font-size:12px; margin-bottom:8px; padding:8px; border-radius:8px;">${nextRecipient.msg}</textarea>
                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                  <button type="button" class="btn" style="flex:1; min-width:200px; padding:10px 14px; background:#10b981; color:#060913; font-weight:900; font-size:12.5px;" onclick="sendNextDashWaQueueItem('${nextRecipient.phone}', false)">
                    📲 Send WhatsApp to ${nextRecipient.name} (${sentCount + 1}/${activeQueue.length})
                  </button>
                  <button type="button" class="btn" style="padding:10px 14px; background:#1e293b; color:#f8fafc; border:1px solid #475569; font-size:11.5px; font-weight:800;" onclick="sendNextDashWaQueueItem('${nextRecipient.phone}', true)">
  Skip ⏭️
</button>
                </div>
              </div>`
            : `<div style="padding:12px; background:var(--surface); border-radius:8px; font-size:12.5px; color:#34d399; font-weight:800;">
                ✅ Queue Completed! Sent to ${sentCount} of ${activeQueue.length} recipients.
              </div>`
      }
    </div>

    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:14px;">
      <div style="background:var(--bg-main); border:1px solid var(--border); border-radius:12px; padding:14px;">
        <strong style="color:var(--accent); font-size:13px; display:block; margin-bottom:10px;">Revenue Breakdown</strong>
        <div style="display:flex; flex-direction:column; gap:8px; font-size:12.5px;">
          <div style="display:flex; justify-content:space-between; padding:8px; background:var(--surface); border-radius:8px;">
            <span>☕ Corporate Subscriptions (${subTotalCups.toLocaleString("en-IN")} cups)</span>
            <strong style="color:#34d399;">₹${subTotalRev.toLocaleString("en-IN")}</strong>
          </div>
          <div style="display:flex; justify-content:space-between; padding:8px; background:var(--surface); border-radius:8px;">
            <span>⚡ Hot Menu Orders (${hotMenuCount})</span>
            <strong style="color:#38bdf8;">₹${hotMenuRev.toLocaleString("en-IN")}</strong>
          </div>
          <div style="display:flex; justify-content:space-between; padding:8px; background:var(--surface); border-radius:8px;">
            <span>🎉 Party Orders (${partyCount})</span>
            <strong style="color:#c084fc;">₹${partyRev.toLocaleString("en-IN")}</strong>
          </div>
        </div>
      </div>

      <div style="background:var(--bg-main); border:1px solid var(--border); border-radius:12px; padding:14px;">
        <strong style="color:var(--accent); font-size:13px; display:block; margin-bottom:10px;">Top Selling Menu Items</strong>
        ${
          topItems.length
            ? topItems
                .map(
                  (it) => `
                <div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px dashed rgba(148,163,184,0.15); font-size:12px;">
                  <span>${it.name} <small style="color:var(--text-muted);">×${it.qty}</small></span>
                  <strong style="color:#34d399;">₹${it.rev.toLocaleString("en-IN")}</strong>
                </div>`,
                )
                .join("")
            : `<p style="color:var(--text-muted); font-size:12px;">No menu items sold in this period.</p>`
        }
      </div>
    </div>
  `;

  // TAB 2: SUBSCRIPTIONS (DAY-BY-DAY, NO SUNDAYS)
  if (subsEl) {
    subsEl.innerHTML = `
      ${periodBarHtml}
      <div class="table-box">
        <table>
          <thead>
            <tr>
              <th>Company / Building</th>
              <th>Start Date</th>
              <th>Working Days (No Sun)</th>
              <th>Total Cups</th>
              <th>Total Value</th>
              <th>Statement</th>
            </tr>
          </thead>
          <tbody>
            ${
              subSummaries.length
                ? subSummaries
                    .map(
                      ({ sub, hist, isPaid, dueAmt, bKey }) => `
                      <tr>
                        <td>
                          <strong>${bKey}</strong>
                          <div style="font-size:11px; color:var(--text-muted);">${sub.morningQty || 0} AM / ${sub.eveningQty || 0} PM @ ₹${sub.unitPrice || 12}</div>
                        </td>
                        <td>${sub.startDate || "-"}</td>
                        <td><strong>${hist.workingDays} days</strong></td>
                        <td>${hist.totalCups.toLocaleString("en-IN")}</td>
                        <td>
                          <strong style="color:#34d399;">₹${hist.totalAmount.toLocaleString("en-IN")}</strong>
                          ${!isPaid && dueAmt > 0 ? `<div style="font-size:10.5px; color:#f87171;">Current Due: ₹${dueAmt.toLocaleString("en-IN")}</div>` : ""}
                        </td>
                        <td>
                          <button type="button" class="btn" style="padding:6px 10px; font-size:11px; background:#38bdf8; color:#060913;" onclick="openSubDayByDayStatementModal('${sub.id}')">📄 Day-by-Day</button>
                        </td>
                      </tr>`,
                    )
                    .join("")
                : `<tr><td colspan="6" style="text-align:center; color:var(--text-muted); padding:18px;">No active subscriptions found.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    `;
  }

  // TAB 3: BUILDINGS
  if (buildingsEl) {
    const sortedBldgs = Object.values(bldgMap)
      .filter((b) => b.rev > 0)
      .sort((a, b) => b.rev - a.rev);

    buildingsEl.innerHTML = `
      ${periodBarHtml}
      <div class="table-box">
        <table>
          <thead>
            <tr><th>Building</th><th>Franchise</th><th>Orders</th><th>Revenue</th></tr>
          </thead>
          <tbody>
            ${
              sortedBldgs.length
                ? sortedBldgs
                    .map(
                      (b) => `
                      <tr>
                        <td><strong>${b.name}</strong></td>
                        <td><span class="pill">${b.franchiseId}</span></td>
                        <td>${b.orders}${b.subRev > 0 ? " + Sub" : ""}</td>
                        <td><strong style="color:#34d399;">₹${b.rev.toLocaleString("en-IN")}</strong></td>
                      </tr>`,
                    )
                    .join("")
                : `<tr><td colspan="4" style="text-align:center; color:var(--text-muted); padding:18px;">No building revenue in this period.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    `;
  }

  // TAB 4: FINANCIAL
  if (financialEl) {
    const debtors = (window.cachedCustomers || [])
      .filter((c) => Number(c.outstanding || 0) > 0)
      .sort((a, b) => Number(b.outstanding || 0) - Number(a.outstanding || 0));

    financialEl.innerHTML = `
      ${periodBarHtml}
      <div class="metrics-grid-full" style="margin-bottom:16px;">
        <div class="metric-card" style="--accent:#34d399;">
          <span class="metric-title">TOTAL COLLECTED</span>
          <h3 class="metric-value" style="color:#34d399;">₹${totalCollected.toLocaleString("en-IN")}</h3>
        </div>
        <div class="metric-card" style="--accent:#f87171;">
          <span class="metric-title">PENDING DUES</span>
          <h3 class="metric-value" style="color:#f87171;">₹${totalDue.toLocaleString("en-IN")}</h3>
        </div>
      </div>

      <div style="background:var(--bg-main); border:1px solid var(--border); border-radius:12px; padding:14px;">
        <strong style="color:#f87171; font-size:13px; display:block; margin-bottom:10px;">Pending Customer Dues (${debtors.length})</strong>
        ${
          debtors.length
            ? debtors
                .map(
                  (c) => `
                  <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 10px; background:var(--surface); border-radius:8px; margin-bottom:6px; font-size:12px;">
                    <div>
                      <strong>${c.customer_name || "Customer"}</strong> <small style="color:var(--text-muted);">(${c.building_name || "Office"})</small>
                    </div>
                    <strong style="color:#f87171;">₹${Number(c.outstanding || 0).toLocaleString("en-IN")}</strong>
                  </div>`,
                )
                .join("")
            : `<p style="color:#34d399; font-size:12px; margin:0;">✅ All dues settled!</p>`
        }
      </div>
    `;
  }
};

window.loadDashboardAnalyticsData = async function () {
  if (typeof window.syncData === "function") await window.syncData();
  window.renderGrowthDashboard();
};
// ============================================================================
// ADMIN DASHBOARD: LIVE APP VISITORS & BROWSING LEADS PANEL
// ============================================================================
window.cachedAppVisitors = window.cachedAppVisitors || [];
window.dashVisitorFilter = window.dashVisitorFilter || "today"; // 'today' | 'leads' | 'verified' | 'all'

window.followUpVisitorOnWhatsApp = function (phone, name, bldg) {
  const cleanPh = String(phone || "")
    .replace(/\D/g, "")
    .slice(-10);
  if (!cleanPh) return;
  const msg = getUnifiedSocialWaTemplate("tpl_todays_special", {
    customerName: name || "Customer",
    buildingName: bldg || "Office",
  });
  if (typeof window.sendWhatsAppTextOnly === "function") {
    window.sendWhatsAppTextOnly(cleanPh, msg);
  } else {
    window.open(
      `https://api.whatsapp.com/send?phone=91${cleanPh}&text=${encodeURIComponent(msg)}`,
      "_blank",
    );
  }
};

function formatVisitorLastSeen(ms) {
  const diffSec = Math.max(
    0,
    Math.floor((Date.now() - Number(ms || 0)) / 1000),
  );
  if (diffSec < 60) return "🟢 Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(ms).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
  });
}

function renderDashVisitorsPanel() {
  const overviewEl = document.getElementById("dash-sub-overview");
  if (!overviewEl) return;

  let host = document.getElementById("dash-live-visitors-card");
  if (!host) {
    host = document.createElement("div");
    host.id = "dash-live-visitors-card";
    host.style.cssText =
      "background:var(--bg-main); border:1.5px solid var(--border); border-radius:12px; padding:14px; margin-top:16px;";
    overviewEl.appendChild(host);
  }

  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const fiveMinsAgo = Date.now() - 5 * 60 * 1000;

  const todayOrderedPhones = new Set();
  const allOrds =
    typeof window.getUnifiedAllOrders === "function"
      ? window.getUnifiedAllOrders()
      : [];
  allOrds.forEach((o) => {
    const iso = String(o.date || o.created_at || "").slice(0, 10);
    const ph = String(o.phone || "")
      .replace(/\D/g, "")
      .slice(-10);
    if (iso === todayIso && ph.length === 10) {
      todayOrderedPhones.add(ph);
    }
  });

  const allVisitors = Array.isArray(window.cachedAppVisitors)
    ? window.cachedAppVisitors
    : [];
  const todayVisitors = allVisitors.filter(
    (v) => String(v.last_visit_date || "") === todayIso,
  );
  const onlineNowCount = allVisitors.filter(
    (v) => Number(v.last_seen_ms || 0) >= fiveMinsAgo,
  ).length;
  const browsingLeads = todayVisitors.filter((v) => {
    const ph = String(v.phone || "")
      .replace(/\D/g, "")
      .slice(-10);
    return ph.length === 10 && !todayOrderedPhones.has(ph);
  });

  const filterMode = window.dashVisitorFilter || "today";
  const filteredList = allVisitors.filter((v) => {
    const ph = String(v.phone || "")
      .replace(/\D/g, "")
      .slice(-10);
    const isToday = String(v.last_visit_date || "") === todayIso;
    if (filterMode === "today") return isToday;
    if (filterMode === "leads")
      return isToday && ph.length === 10 && !todayOrderedPhones.has(ph);
    if (filterMode === "verified") return ph.length === 10;
    return true;
  });

  const rowsHtml = filteredList.length
    ? filteredList
        .slice(0, 25)
        .map((v) => {
          const ph = String(v.phone || "")
            .replace(/\D/g, "")
            .slice(-10);
          const isOnline = Number(v.last_seen_ms || 0) >= fiveMinsAgo;
          const orderedToday = ph.length === 10 && todayOrderedPhones.has(ph);
          const isLead =
            String(v.last_visit_date || "") === todayIso &&
            ph.length === 10 &&
            !orderedToday;
          const tabsArr = Array.isArray(v.tabs_viewed)
            ? v.tabs_viewed
            : v.last_tab
              ? [v.last_tab]
              : ["Home Menu"];
          const safeName = String(v.customer_name || "Customer").replace(
            /'/g,
            "",
          );
          const safeBldg = String(v.building_name || "Office").replace(
            /'/g,
            "",
          );

          return `
            <tr>
              <td>
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                  <strong>${v.customer_name || "Guest Visitor"}</strong>
                  ${isOnline ? `<span class="pill active" style="font-size:9.5px;">🟢 ONLINE</span>` : ""}
                  ${orderedToday ? `<span class="pill active" style="font-size:9.5px;">✅ Ordered</span>` : ""}
                  ${isLead ? `<span class="pill" style="background:rgba(245,158,11,0.2); color:#fbbf24; font-size:9.5px;">🔥 No Order Yet</span>` : ""}
                </div>
                <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">
                  ${ph ? `📞 <strong>${ph}</strong> • ` : ""}${v.device || "Mobile"} • Opens Today: <strong>${v.today_opens || 1}</strong>
                </div>
              </td>
              <td>
                <strong>🏢 ${v.building_name || "Not Scanned"}</strong>
                ${v.floor ? `<div style="font-size:10.5px; color:#38bdf8;">Floor: ${v.floor}</div>` : ""}
              </td>
              <td>
                <div style="font-size:11px;">${tabsArr.join(" → ")}</div>
              </td>
              <td><strong>${formatVisitorLastSeen(v.last_seen_ms)}</strong></td>
              <td>
                ${
                  ph
                    ? `<button type="button" class="btn" style="padding:5px 10px; font-size:10.5px; background:#10b981; color:#060913; font-weight:900;" onclick="followUpVisitorOnWhatsApp('${ph}', '${safeName}', '${safeBldg}')">💬 WA Follow-up</button>`
                    : `<span style="font-size:10.5px; color:var(--text-muted);">Guest</span>`
                }
              </td>
            </tr>`;
        })
        .join("")
    : `<tr><td colspan="5" style="text-align:center; color:var(--text-muted); padding:16px;">No visitors in this filter yet.</td></tr>`;

  host.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
      <div>
        <strong style="color:#38bdf8; font-size:13.5px;">👀 Live App Visitors & Browsing Leads</strong>
        <div style="font-size:11px; color:var(--text-muted);">
          Online Now: <strong style="color:#34d399;">${onlineNowCount}</strong> •
          Viewed Today: <strong style="color:#38bdf8;">${todayVisitors.length}</strong> •
          Browsed Without Ordering: <strong style="color:#fbbf24;">${browsingLeads.length}</strong>
        </div>
      </div>
      <button type="button" class="btn" style="padding:6px 12px; font-size:11px; background:#38bdf8; color:#060913; font-weight:900;" onclick="loadAppVisitorsForDashboard(false)">
        🔄 Refresh Visitors
      </button>
    </div>

    <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px;">
      <button type="button" class="filter-btn ${filterMode === "today" ? "active" : ""}" style="padding:5px 10px; font-size:11px;" onclick="setDashVisitorFilter('today')">👀 Today (${todayVisitors.length})</button>
      <button type="button" class="filter-btn ${filterMode === "leads" ? "active" : ""}" style="padding:5px 10px; font-size:11px;" onclick="setDashVisitorFilter('leads')">🔥 No Order Leads (${browsingLeads.length})</button>
      <button type="button" class="filter-btn ${filterMode === "verified" ? "active" : ""}" style="padding:5px 10px; font-size:11px;" onclick="setDashVisitorFilter('verified')">📱 Verified Users</button>
      <button type="button" class="filter-btn ${filterMode === "all" ? "active" : ""}" style="padding:5px 10px; font-size:11px;" onclick="setDashVisitorFilter('all')">🌐 All History (${allVisitors.length})</button>
    </div>

    <div class="table-box" style="max-height:300px; overflow-y:auto;">
      <table>
        <thead>
          <tr>
            <th>Visitor & Status</th>
            <th>Office Building</th>
            <th>Sections Viewed</th>
            <th>Last Seen</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;
}

window.loadAppVisitorsForDashboard = async function (silent = false) {
  try {
    if (typeof db === "undefined" || !db) return;
    const snap = await db.collection("app_visitors_rows").get();
    const list = [];
    snap.forEach((doc) => list.push({ id: doc.id, ...doc.data() }));
    list.sort(
      (a, b) => Number(b.last_seen_ms || 0) - Number(a.last_seen_ms || 0),
    );
    window.cachedAppVisitors = list;
    renderDashVisitorsPanel();
    if (!silent && typeof showToast === "function") {
      showToast(`👀 Loaded ${list.length} visitor records!`);
    }
  } catch (e) {
    console.warn("Visitor load notice:", e);
  }
};

window.setDashVisitorFilter = function (mode) {
  window.dashVisitorFilter = mode || "today";
  renderDashVisitorsPanel();
};

const _origRenderGrowthDashboardForVisitors = window.renderGrowthDashboard;
window.renderGrowthDashboard = function () {
  if (typeof _origRenderGrowthDashboardForVisitors === "function") {
    _origRenderGrowthDashboardForVisitors.apply(this, arguments);
  }
  renderDashVisitorsPanel();
};

const _origLoadDashAnalyticsForVisitors = window.loadDashboardAnalyticsData;
window.loadDashboardAnalyticsData = async function () {
  if (typeof _origLoadDashAnalyticsForVisitors === "function") {
    await _origLoadDashAnalyticsForVisitors.apply(this, arguments);
  }
  await window.loadAppVisitorsForDashboard(true);
};

window.addEventListener("DOMContentLoaded", () => {
  setTimeout(() => window.loadAppVisitorsForDashboard(true), 1500);
});
