// ============================================================================
// TASTEA PRO APP: 5-SUBSCRIPTION.JS (MANUAL SUBSCRIPTION & BILLING)
// ============================================================================

let cachedSubscriptions = [];
let activeSubTabFilter = "all"; // 'all', 'active', 'paused', 'due'

const SUB_WEEK_DAYS = [
  { key: "Mon", label: "Mon" },
  { key: "Tue", label: "Tue" },
  { key: "Wed", label: "Wed" },
  { key: "Thu", label: "Thu" },
  { key: "Fri", label: "Fri" },
  { key: "Sat", label: "Sat" },
  { key: "Sun", label: "Sun" },
];

const DEFAULT_SUB_PLANS = [
  {
    id: "plan_1",
    title: "☀️ Morning Tea Flask",
    rate: 12,
    schedule: "10:00 - 10:30 AM",
  },
  {
    id: "plan_2",
    title: "🌇 Evening Tea & Pulses",
    rate: 12,
    schedule: "04:00 - 04:30 PM",
  },
  {
    id: "plan_3",
    title: "⭐ Full Day Combo",
    rate: 11,
    schedule: "Morning + Evening",
  },
  {
    id: "plan_4",
    title: "🏢 Enterprise Custom",
    rate: 10,
    schedule: "Custom Schedule",
  },
];

window.activeSubPlans = [...DEFAULT_SUB_PLANS];

function getNormalizedOperatingDays(s = {}) {
  const raw = s.operatingDays || s.activeDays;
  if (Array.isArray(raw) && raw.length > 0) {
    const lowerSet = new Set(
      raw.map((d) => String(d).trim().slice(0, 3).toLowerCase()),
    );
    return SUB_WEEK_DAYS.filter((d) => lowerSet.has(d.key.toLowerCase())).map(
      (d) => d.key,
    );
  }
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
}

// ============================================================================
// 1. INITIALIZE & LOAD SUBSCRIPTIONS FROM FIREBASE
// ============================================================================
async function loadSubscriptionsFromFirebase() {
  try {
    const snap = await db.collection("subscriptions_rows").get();
    cachedSubscriptions = [];
    snap.forEach((doc) => {
      cachedSubscriptions.push({ id: doc.id, ...doc.data() });
    });

    if (cachedSubscriptions.length === 0) {
      cachedSubscriptions = JSON.parse(
        localStorage.getItem("dailybasket_subscriptions_v1") || "[]",
      );
    } else {
      localStorage.setItem(
        "dailybasket_subscriptions_v1",
        JSON.stringify(cachedSubscriptions),
      );
    }

    cachedSubscriptions.sort(
      (a, b) =>
        new Date(b.updatedAt || b.createdAt || 0) -
        new Date(a.updatedAt || a.createdAt || 0),
    );

    window.cachedSubscriptions = cachedSubscriptions;
    renderSubscriptionHub();
    if (typeof renderDashboards === "function") renderDashboards();
  } catch (e) {
    console.warn("Error loading subscriptions:", e);
    cachedSubscriptions = JSON.parse(
      localStorage.getItem("dailybasket_subscriptions_v1") || "[]",
    );
    window.cachedSubscriptions = cachedSubscriptions;
    renderSubscriptionHub();
  }
}
window.loadSubscriptionsFromFirebase = loadSubscriptionsFromFirebase;
window.renderSubRequests = renderSubscriptionHub;

// ============================================================================
// 2. SUBSCRIPTION COMMAND CENTER UI
// ============================================================================
function renderSubscriptionHub() {
  const container =
    document.getElementById("subscription-container") ||
    document.getElementById("panel-subscription");
  if (!container) return;

  const searchQ = (document.getElementById("sub-hub-search")?.value || "")
    .toLowerCase()
    .trim();

  const activeList = [];
  const pausedList = [];
  const dueList = [];

  cachedSubscriptions.forEach((s) => {
    const st = String(s.status || "Active").toLowerCase();
    const paySt = String(s.payment_status || "Pending").toLowerCase();
    if (st.includes("pause") || st.includes("cancel")) {
      pausedList.push(s);
    } else {
      activeList.push(s);
    }
    if (paySt !== "paid" && !st.includes("cancel")) {
      dueList.push(s);
    }
  });

  const totalWeeklyVolume = activeList.reduce(
    (sum, s) => sum + Number(s.price || 0),
    0,
  );
  const totalUnpaidDues = dueList.reduce(
    (sum, s) => sum + Number(s.price || 0),
    0,
  );
  const totalDailyCups = activeList.reduce(
    (sum, s) => sum + Number(s.morningQty || 0) + Number(s.eveningQty || 0),
    0,
  );

  let displayList = cachedSubscriptions.filter((s) => {
    const st = String(s.status || "Active").toLowerCase();
    const paySt = String(s.payment_status || "Pending").toLowerCase();

    if (activeSubTabFilter === "active") {
      if (st.includes("pause") || st.includes("cancel")) return false;
    } else if (activeSubTabFilter === "paused") {
      if (!st.includes("pause") && !st.includes("cancel")) return false;
    } else if (activeSubTabFilter === "due") {
      if (paySt === "paid") return false;
    }

    if (searchQ) {
      const blob = `${s.name || ""} ${s.buildingName || ""} ${s.phone || ""} ${
        s.planName || ""
      }`.toLowerCase();
      if (!blob.includes(searchQ)) return false;
    }
    return true;
  });

  container.innerHTML = `
    <div class="card">
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 16px;">
        <div>
          <h3 style="color: var(--accent); margin: 0; font-size: 16px;">☕ Corporate Tea & Snacks Subscription Hub</h3>
          <p style="color: var(--text-muted); font-size: 11.5px; margin: 3px 0 0 0;">
            One-click control for Morning & Evening Flask Passes, Day-Wise Schedule, Pause/Resume, and Saturday Billing.
          </p>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center;">
          <input
            type="text"
            id="sub-hub-search"
            value="${searchQ}"
            placeholder="🔍 Search company, customer, phone..."
            oninput="renderSubscriptionHub()"
            style="width: 220px; padding: 8px 12px;"
          />
          <button type="button" class="btn" style="background: #34d399; color: #060913; font-weight: 900;" onclick="openSubscriptionModal()">
            ➕ Create New Pass
          </button>
        </div>
      </div>

      <div class="metrics-grid-full" style="margin-bottom: 16px;">
        <div class="metric-card" style="--accent: #34d399;" onclick="setSubTabFilter('active')">
          <span class="metric-title">✅ ACTIVE PASSES</span>
          <h3 class="metric-value" style="color: #34d399;">${activeList.length} <small style="font-size:11px; color:var(--text-muted);">(${totalDailyCups} cups/d)</small></h3>
        </div>
        <div class="metric-card" style="--accent: #f59e0b;" onclick="setSubTabFilter('paused')">
          <span class="metric-title">⏸️ PAUSED / HOLD</span>
          <h3 class="metric-value" style="color: #f59e0b;">${pausedList.length}</h3>
        </div>
        <div class="metric-card" style="--accent: #38bdf8;" onclick="setSubTabFilter('all')">
          <span class="metric-title">📊 CYCLE VOLUME</span>
          <h3 class="metric-value" style="color: #38bdf8;">₹${totalWeeklyVolume.toLocaleString("en-IN")}</h3>
        </div>
        <div class="metric-card" style="--accent: #f87171;" onclick="setSubTabFilter('due')">
          <span class="metric-title">💳 UNPAID DUES</span>
          <h3 class="metric-value" style="color: #f87171;">₹${totalUnpaidDues.toLocaleString("en-IN")}</h3>
        </div>
      </div>

      <div class="filter-tabs" style="margin-bottom: 14px;">
        <button type="button" class="filter-btn ${activeSubTabFilter === "all" ? "active" : ""}" onclick="setSubTabFilter('all')">
          🌐 All Passes (${cachedSubscriptions.length})
        </button>
        <button type="button" class="filter-btn ${activeSubTabFilter === "active" ? "active" : ""}" onclick="setSubTabFilter('active')">
          🟢 Active (${activeList.length})
        </button>
        <button type="button" class="filter-btn ${activeSubTabFilter === "due" ? "active" : ""}" onclick="setSubTabFilter('due')">
          💵 Unpaid Dues (${dueList.length})
        </button>
        <button type="button" class="filter-btn ${activeSubTabFilter === "paused" ? "active" : ""}" onclick="setSubTabFilter('paused')">
          ⏸️ Paused (${pausedList.length})
        </button>
      </div>

      <div class="table-box">
        <table>
          <thead>
            <tr>
              <th>Pass ID & Cycle</th>
              <th>Company / Building & Contact</th>
              <th>Daily Schedule & Cups</th>
              <th>Cycle Amount & Rate</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${renderSubscriptionTableRows(displayList)}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

window.setSubTabFilter = function (filterMode) {
  activeSubTabFilter = filterMode;
  renderSubscriptionHub();
};

function renderSubscriptionTableRows(list) {
  if (!list || list.length === 0) {
    return `<tr><td colspan="5" style="text-align: center; color: var(--text-muted); padding: 26px;">No subscription passes match this filter. Click "➕ Create New Pass" to add one.</td></tr>`;
  }

  return list
    .map((s) => {
      const st = String(s.status || "Active");
      const isPaused = st.toLowerCase().includes("pause");
      const isPaid = String(s.payment_status || "").toLowerCase() === "paid";

      const mQty = Number(s.morningQty || 0);
      const eQty = Number(s.eveningQty || 0);
      const unitRate = Number(s.unitPrice || 12);
      const totalAmt = Number(s.price || 0);
      const mSlot = s.morningDeliveryTime || "10:30 - 11:00 AM";
      const eSlot = s.eveningDeliveryTime || "04:30 - 05:00 PM";
      const cleanPh = String(s.phone || "")
        .replace(/\D/g, "")
        .slice(-10);

      const opDays = getNormalizedOperatingDays(s);
      const daysBadgesHtml = SUB_WEEK_DAYS.map((d) => {
        const isOn = opDays.includes(d.key);
        return `<span style="display:inline-block; padding:1px 5px; border-radius:4px; font-size:9.5px; font-weight:800; background:${isOn ? "rgba(16,185,129,0.18)" : "rgba(148,163,184,0.1)"}; color:${isOn ? "#34d399" : "#64748b"}; border:1px solid ${isOn ? "rgba(16,185,129,0.35)" : "rgba(148,163,184,0.15)"};">${d.label}</span>`;
      }).join(" ");

      const hasFreeSnacks =
        (mQty >= 7 && eQty >= 7) ||
        String(s.complimentaryStatus || "").includes("Included");

      const passStatusBadge = isPaused
        ? `<span class="pill cancelled" style="background:#f8717125; color:#f87171;">⏸️ PAUSED</span>`
        : `<span class="pill active">🟢 ACTIVE</span>`;

      const payStatusBadge = isPaid
        ? `<span class="pill active" style="background:#34d39920; color:#34d399;">💵 PAID ✓</span>`
        : `<span class="pill cancelled" style="background:#f8717120; color:#f87171;">⏳ DUE: ₹${totalAmt.toLocaleString("en-IN")}</span>`;

      return `
        <tr>
          <td>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
              <strong style="color:var(--accent);">#SUB-${String(s.id).slice(-5).toUpperCase()} • ${s.period || "Weekly"} (${opDays.length}d/wk)</strong>
              <div style="display:flex; gap:4px;">${passStatusBadge} ${payStatusBadge}</div>
            </div>
          </td>
          <td>
            <strong style="font-size:14px;">🏢 ${s.buildingName || s.name || "Office"}</strong><br>
            <span style="font-size:11.5px; color:var(--text-muted);">👤 ${s.name || "Corporate Admin"}</span>
            ${
              cleanPh
                ? ` • <a href="tel:+91${cleanPh}" style="color:#38bdf8; font-size:11.5px; font-weight:bold; text-decoration:underline;">📞 +91 ${cleanPh}</a>`
                : ""
            }
          </td>
          <td style="white-space:normal;">
            <div style="font-weight:800; color:var(--text-main); margin-bottom:4px;">${s.planName || "Morning & Evening Tea Pass"}</div>
            <div style="font-size:11.5px; color:#fbbf24;">☀️ Morning: <strong>${mQty} cups</strong> <small style="color:var(--text-muted);">(${mSlot})</small></div>
            <div style="font-size:11.5px; color:#38bdf8;">🌇 Evening: <strong>${eQty} cups</strong> <small style="color:var(--text-muted);">(${eSlot})</small></div>
            <div style="display:flex; gap:3px; flex-wrap:wrap; margin-top:5px;">
              ${daysBadgesHtml}
            </div>
            ${
              hasFreeSnacks
                ? `<div style="font-size:10.5px; color:#34d399; font-weight:bold; margin-top:4px;">🎁 Free Evening Boiled Snacks Included</div>`
                : ""
            }
          </td>
          <td>
            <strong style="color:var(--accent); font-size:15px;">₹${totalAmt.toLocaleString("en-IN")}</strong>
            <span style="color:var(--text-muted); font-size:11.5px; margin-left:6px;">(₹${unitRate}/cup • ${mQty + eQty} cups/day)</span>
          </td>
          <td>
            <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:6px; width:100%;">
              <button type="button" class="btn" style="background:#38bdf8; color:#060913; padding:7px 8px; font-size:10.5px;" onclick="viewSubscriptionDetailModal('${s.id}')">
                👁️ View
              </button>
              <button type="button" class="btn" style="background:#a855f7; color:#fff; padding:7px 8px; font-size:10.5px;" onclick="openSubscriptionModal('${s.id}')">
                ⚙️ Edit
              </button>
              ${
                !isPaid
                  ? `<button type="button" class="btn" style="background:#34d399; color:#060913; padding:7px 8px; font-size:10.5px; font-weight:900;" onclick="markSubscriptionPaid('${s.id}')">💵 Paid</button>`
                  : `<button type="button" class="btn" style="background:var(--surface-hover); color:var(--text-muted); border:1px solid var(--border); padding:7px 8px; font-size:10.5px;" onclick="resetSubscriptionCycleDue('${s.id}')">🔄 Reset</button>`
              }
              <button type="button" class="btn" style="background:#10b981; color:#060913; padding:7px 8px; font-size:10.5px;" onclick="sendSubscriptionWhatsApp('${s.id}')">
                💬 WA Bill
              </button>
              <button type="button" class="btn" style="background:var(--surface-hover); color:var(--text-main); border:1px solid var(--border); padding:7px 8px; font-size:10.5px;" onclick="openUniversalThermalBillModal('${s.id}')">
                🖨️ Bill
              </button>
              <button type="button" class="btn btn-danger" style="padding:7px 8px; font-size:10.5px;" onclick="deleteSubscription('${s.id}')">
                🗑️ Delete
              </button>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");
}

// ============================================================================
// 3. CREATE / EDIT SUBSCRIPTION PASS MODAL
// ============================================================================
window.openNewSubscriptionModal = function () {
  openSubscriptionModal(null);
};

window.onSubDayTickChange = function () {
  SUB_WEEK_DAYS.forEach((d) => {
    const cb = document.getElementById(`sub-day-${d.key}`);
    const lbl = cb?.closest(".sub-day-tick-pill");
    if (cb && lbl) {
      lbl.style.borderColor = cb.checked ? "#10b981" : "var(--border)";
      lbl.style.background = cb.checked
        ? "rgba(16, 185, 129, 0.16)"
        : "var(--bg-main)";
      lbl.style.color = cb.checked ? "#34d399" : "var(--text-muted)";
    }
  });
  recalcAdminSubModalTotal();
};

window.setSubModalDaysPreset = function (preset) {
  SUB_WEEK_DAYS.forEach((d) => {
    const cb = document.getElementById(`sub-day-${d.key}`);
    if (!cb) return;
    if (preset === "mon_sat") cb.checked = d.key !== "Sun";
    else if (preset === "mon_fri") cb.checked = !["Sat", "Sun"].includes(d.key);
    else if (preset === "all") cb.checked = true;
    else if (preset === "clear") cb.checked = false;
  });
  window.onSubDayTickChange();
};

window.onSubModalStatusChange = function (selEl) {
  if (!selEl) return;
  const isPaused = selEl.value === "Paused";
  selEl.style.borderColor = isPaused ? "#f59e0b" : "#10b981";
  selEl.style.color = isPaused ? "#fbbf24" : "#34d399";
};

function getSelectedSubDaysFromModal() {
  const days = [];
  SUB_WEEK_DAYS.forEach((d) => {
    if (document.getElementById(`sub-day-${d.key}`)?.checked) {
      days.push(d.key);
    }
  });
  return days;
}

window.quickTogglePauseResumeSub = async function (subId) {
  const s = cachedSubscriptions.find((x) => String(x.id) === String(subId));
  if (!s || typeof db === "undefined" || !db) return;

  const isPaused = String(s.status || "Active")
    .toLowerCase()
    .includes("pause");
  const nextStatus = isPaused ? "Active" : "Paused";
  const updatedAt = new Date().toISOString();

  s.status = nextStatus;
  s.updatedAt = updatedAt;

  try {
    await db
      .collection("subscriptions_rows")
      .doc(String(subId))
      .set({ status: nextStatus, updatedAt }, { merge: true });
    localStorage.setItem(
      "dailybasket_subscriptions_v1",
      JSON.stringify(cachedSubscriptions),
    );
    renderSubscriptionHub();
    if (typeof renderDashboards === "function") renderDashboards();
    if (typeof showToast === "function") {
      showToast(
        nextStatus === "Paused"
          ? `⏸️ Pass Paused: ${s.buildingName || s.name}`
          : `▶️ Pass Resumed: ${s.buildingName || s.name}`,
      );
    }
  } catch (e) {
    console.error("Pause/Resume error:", e);
    if (typeof showToast === "function") {
      showToast("Failed to update pass status.", "danger");
    }
  }
};

window.openModifySubscriptionModal = function (subId) {
  openSubscriptionModal(subId);
  setTimeout(() => {
    const scopeSel = document.getElementById("sub-modify-scope");
    if (scopeSel) {
      scopeSel.value = "ongoing";
      window.onSubModifyScopeChange(scopeSel);
    }
  }, 40);
};

window.onSubModifyScopeChange = function (selEl) {
  const mode = selEl?.value || "ongoing";
  const ongoingBox = document.getElementById("sub-ongoing-qty-box");
  const oneDayBox = document.getElementById("sub-oneday-override-box");
  if (ongoingBox)
    ongoingBox.style.display = mode === "ongoing" ? "block" : "none";
  if (oneDayBox)
    oneDayBox.style.display = mode === "one_day" ? "block" : "none";
  if (typeof recalcAdminSubModalTotal === "function")
    recalcAdminSubModalTotal();
};

window.openSubscriptionModal = function (subId = null) {
  const existing = subId
    ? cachedSubscriptions.find((x) => String(x.id) === String(subId))
    : null;

  const todayIso = new Date().toISOString().split("T")[0];
  const s = existing || {
    id: "",
    name: "",
    buildingName: "",
    phone: "",
    planName: "Morning & Evening Tea + Free Boiled Snacks",
    unitPrice: 12,
    period: "Weekly",
    startDate: todayIso,
    morningQty: 10,
    eveningQty: 10,
    morningDeliveryTime: "10:30 - 11:00 AM",
    eveningDeliveryTime: "04:30 - 05:00 PM",
    operatingDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
    status: "Active",
    payment_status: "Pending",
    notes: "",
  };

  const selectedDays = new Set(getNormalizedOperatingDays(s));
  const isPaused = String(s.status || "Active")
    .toLowerCase()
    .includes("pause");

  const dayTickHtml = SUB_WEEK_DAYS.map((d) => {
    const checked = selectedDays.has(d.key);
    return `
      <label class="sub-day-tick-pill" style="display:inline-flex; align-items:center; gap:6px; padding:7px 11px; border-radius:8px; cursor:pointer; font-size:12px; font-weight:800; border:1.5px solid ${checked ? "#10b981" : "var(--border)"}; background:${checked ? "rgba(16, 185, 129, 0.16)" : "var(--bg-main)"}; color:${checked ? "#34d399" : "var(--text-muted)"}; user-select:none; transition:0.15s;">
        <input type="checkbox" id="sub-day-${d.key}" value="${d.key}" ${checked ? "checked" : ""} onchange="onSubDayTickChange()" style="width:14px; height:14px; margin:0; accent-color:#10b981; cursor:pointer;" />
        ${d.label}
      </label>
    `;
  }).join("");

  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText = existing
      ? `✏️ Modify Pass: ${s.buildingName || s.name}`
      : `➕ Create New Corporate Subscription Pass`;
  }

  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="display:flex; flex-direction:column; gap:10px;">
        <input type="hidden" id="sub-edit-id" value="${s.id || ""}" />

        <div style="background:var(--bg-main); padding:10px 12px; border-radius:10px; border:1.5px solid #38bdf8;">
          <label style="font-size:11px; color:#38bdf8; font-weight:900; display:block; margin-bottom:5px;">
            மாற்ற வகை (Modify Type):
          </label>
          <select id="sub-modify-scope" onchange="onSubModifyScopeChange(this)" style="font-weight:800;">
            <option value="ongoing" selected>🔁 இனிமேல் தொடர்ந்து வரும் மாற்றம் (Regular / Ongoing From Now On)</option>
            <option value="one_day">📅 குறிப்பிட்ட தேதிக்கு மட்டும் மாற்றம் (One Specific Date Override)</option>
          </select>
        </div>

        <div class="form-grid-2">
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Building / Company Name *</label>
            <input type="text" id="sub-edit-bldg" value="${s.buildingName || ""}" placeholder="e.g. UNITED NERO" />
          </div>
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Contact Person Name *</label>
            <input type="text" id="sub-edit-name" value="${s.name || ""}" placeholder="e.g. HR Manager" />
          </div>
        </div>

        <div class="form-grid-2">
          <div>
            <label style="font-size:11px; color:var(--text-muted);">10-Digit WhatsApp Phone *</label>
            <input type="text" id="sub-edit-phone" value="${s.phone || ""}" maxlength="10" placeholder="9876543210" />
          </div>
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Start Date</label>
            <input type="date" id="sub-edit-start" value="${s.startDate || todayIso}" />
          </div>
        </div>

        <div class="form-grid-2">
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Subscription Plan</label>
            <select id="sub-edit-plan" onchange="const selOpt = this.options[this.selectedIndex]; if(selOpt && selOpt.dataset.rate) { document.getElementById('sub-edit-rate').value = selOpt.dataset.rate; } recalcAdminSubModalTotal();">
              ${(window.activeSubPlans || DEFAULT_SUB_PLANS)
                .map(
                  (p) => `
                <option value="${p.title}" data-rate="${p.rate}" ${
                  String(s.planName) === String(p.title) ? "selected" : ""
                }>${p.title} (₹${p.rate}/cup)</option>
              `,
                )
                .join("")}
            </select>
          </div>
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Rate Per Cup (₹) & Billing Cycle</label>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
              <input type="number" id="sub-edit-rate" value="${s.unitPrice || 12}" min="1" oninput="recalcAdminSubModalTotal()" />
              <select id="sub-edit-period" onchange="recalcAdminSubModalTotal()">
                <option value="Weekly" ${s.period === "Weekly" ? "selected" : ""}>Weekly</option>
                <option value="Monthly" ${s.period === "Monthly" ? "selected" : ""}>Monthly (4 wks)</option>
              </select>
            </div>
          </div>
        </div>

        <div id="sub-ongoing-qty-box" class="form-grid-2" style="background:var(--bg-main); padding:12px; border-radius:10px; border:1px solid var(--border);">
          <div>
            <label style="font-size:11px; color:#fbbf24; font-weight:bold;">☀️ Morning Cups / Day (Ongoing)</label>
            <input type="number" id="sub-edit-morn-qty" value="${s.morningQty ?? 10}" min="0" oninput="recalcAdminSubModalTotal()" style="margin-top:4px;" />
            <label style="font-size:10px; color:var(--text-muted); display:block; margin-top:6px;">Morning Slot:</label>
            <input type="text" id="sub-edit-morn-slot" value="${s.morningDeliveryTime || "10:30 - 11:00 AM"}" />
          </div>
          <div>
            <label style="font-size:11px; color:#38bdf8; font-weight:bold;">🌇 Evening Cups / Day (Ongoing)</label>
            <input type="number" id="sub-edit-eve-qty" value="${s.eveningQty ?? 10}" min="0" oninput="recalcAdminSubModalTotal()" style="margin-top:4px;" />
            <label style="font-size:10px; color:var(--text-muted); display:block; margin-top:6px;">Evening Slot:</label>
            <input type="text" id="sub-edit-eve-slot" value="${s.eveningDeliveryTime || "04:30 - 05:00 PM"}" />
          </div>
        </div>

        <div id="sub-oneday-override-box" style="display:none; background:rgba(56,189,248,0.08); padding:12px; border-radius:10px; border:1.5px solid #38bdf8;">
          <label style="font-size:11.5px; color:#38bdf8; font-weight:900; display:block; margin-bottom:6px;">
            📅 குறிப்பிட்ட தேதிக்கு மட்டும் எண்ணிக்கை (One Specific Date Only):
          </label>
          <div style="display:grid; grid-template-columns:1.2fr 1fr 1fr; gap:8px;">
            <div>
              <label style="font-size:10px; color:var(--text-muted);">Date</label>
              <input type="date" id="sub-oneday-date" value="${todayIso}" />
            </div>
            <div>
              <label style="font-size:10px; color:#fbbf24;">Morning Cups</label>
              <input type="number" id="sub-oneday-morn" min="0" value="${s.morningQty ?? 10}" />
            </div>
            <div>
              <label style="font-size:10px; color:#38bdf8;">Evening Cups</label>
              <input type="number" id="sub-oneday-eve" min="0" value="${s.eveningQty ?? 10}" />
            </div>
          </div>
        </div>

        <div style="background:var(--bg-main); padding:12px; border-radius:10px; border:1px solid var(--border);">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px;">
            <label style="font-size:11.5px; color:var(--accent); font-weight:800; margin:0;">
              📅 Day-Wise Delivery Schedule:
            </label>
            <div style="display:flex; gap:5px; flex-wrap:wrap;">
              <button type="button" class="btn" style="padding:3px 8px; font-size:10px; background:#10b981; color:#060913; font-weight:800;" onclick="setSubModalDaysPreset('mon_sat')">Mon–Sat (6d)</button>
              <button type="button" class="btn" style="padding:3px 8px; font-size:10px; background:#38bdf8; color:#060913; font-weight:800;" onclick="setSubModalDaysPreset('mon_fri')">Mon–Fri (5d)</button>
              <button type="button" class="btn" style="padding:3px 8px; font-size:10px; background:#f59e0b; color:#060913; font-weight:800;" onclick="setSubModalDaysPreset('all')">All 7d</button>
            </div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            ${dayTickHtml}
          </div>
        </div>

        <div style="background:var(--bg-main); padding:12px; border-radius:10px; border:1px solid var(--border);">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px;">
            <label style="font-size:11.5px; color:#38bdf8; font-weight:800; margin:0;">
              🗓️ Date-Wise Cup Ranges (Saved Overrides):
            </label>
            <button type="button" class="btn" style="padding:3px 9px; font-size:10.5px; background:#38bdf8; color:#060913; font-weight:800;" onclick="addSubDateOverrideRow()">
              + Add Date Range
            </button>
          </div>
          <div id="sub-date-overrides-list"></div>
        </div>

        <div class="form-grid-2">
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Pass Status (Resume / Pause)</label>
            <select id="sub-edit-status" onchange="onSubModalStatusChange(this)" style="font-weight:800; border:1.5px solid ${isPaused ? "#f59e0b" : "#10b981"}; color:${isPaused ? "#fbbf24" : "#34d399"};">
              <option value="Active" ${!isPaused ? "selected" : ""}>▶️ Resume / Active</option>
              <option value="Paused" ${isPaused ? "selected" : ""}>⏸️ Pause Pass</option>
            </select>
          </div>
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Cycle Payment Status</label>
            <select id="sub-edit-paystatus">
              <option value="Pending" ${s.payment_status !== "Paid" ? "selected" : ""}>⏳ Saturday Due (Unpaid)</option>
              <option value="Paid" ${s.payment_status === "Paid" ? "selected" : ""}>💵 Paid & Settled</option>
            </select>
          </div>
        </div>

        <div>
          <label style="font-size:11px; color:var(--text-muted);">Pantry / Flask Instructions</label>
          <input type="text" id="sub-edit-notes" value="${s.notes || ""}" placeholder="e.g. 2nd Floor Reception, include ginger tea flask" />
        </div>

        <div style="background:var(--surface-hover); padding:12px 14px; border-radius:10px; border:1.5px solid var(--accent); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap:wrap; gap:8px;">
          <span id="sub-edit-live-label" style="font-size:12px; font-weight:bold;">Calculated Cycle Total:</span>
          <strong id="sub-edit-live-total" style="font-size:18px; color:var(--accent);">₹0</strong>
        </div>

        <button type="button" class="btn" style="background:#34d399; color:#060913; width:100%; padding:12px; font-weight:900; font-size:13px;" onclick="saveSubscriptionFromAdminModal()">
          ✅ Save Pass Changes 🚀
        </button>
      </div>
    `;
    recalcAdminSubModalTotal();
  }
  const ovListEl = document.getElementById("sub-date-overrides-list");
  if (ovListEl) {
    ovListEl.innerHTML = "";
    const savedOverrides = Array.isArray(s.cupOverrides) ? s.cupOverrides : [];
    savedOverrides.forEach((ov) => addSubDateOverrideRow(ov));
  }
  document.getElementById("detail-modal").style.display = "flex";
};
window.recalcAdminSubModalTotal = function () {
  const rate = Number(document.getElementById("sub-edit-rate")?.value || 12);
  const mQty = Number(document.getElementById("sub-edit-morn-qty")?.value || 0);
  const eQty = Number(document.getElementById("sub-edit-eve-qty")?.value || 0);
  const period = document.getElementById("sub-edit-period")?.value || "Weekly";
  const selectedDays = getSelectedSubDaysFromModal();
  const weeklyDaysCount = selectedDays.length;
  const cycleDays =
    period === "Monthly" ? weeklyDaysCount * 4 : weeklyDaysCount;
  const total = (mQty + eQty) * rate * cycleDays;

  const lblEl = document.getElementById("sub-edit-live-label");
  if (lblEl) {
    const daysSummary =
      weeklyDaysCount > 0 ? selectedDays.join(", ") : "No days ticked";
    lblEl.innerText = `Calculated Cycle Total (${daysSummary}):`;
  }

  const el = document.getElementById("sub-edit-live-total");
  if (el) {
    el.innerText = `₹${total.toLocaleString("en-IN")} (${mQty + eQty} cups/d × ${cycleDays}d)`;
  }
  return total;
};

window.saveSubscriptionFromAdminModal = async function () {
  const editId = document.getElementById("sub-edit-id")?.value.trim();
  const buildingName = document
    .getElementById("sub-edit-bldg")
    ?.value.trim()
    .toUpperCase();
  const name =
    document.getElementById("sub-edit-name")?.value.trim() || buildingName;
  const phone = String(document.getElementById("sub-edit-phone")?.value || "")
    .replace(/\D/g, "")
    .slice(-10);
  const startDate = document.getElementById("sub-edit-start")?.value;
  const planName = document.getElementById("sub-edit-plan")?.value;
  const unitPrice = Number(
    document.getElementById("sub-edit-rate")?.value || 12,
  );
  const period = document.getElementById("sub-edit-period")?.value || "Weekly";
  const morningQty = Number(
    document.getElementById("sub-edit-morn-qty")?.value || 0,
  );
  const eveningQty = Number(
    document.getElementById("sub-edit-eve-qty")?.value || 0,
  );
  const morningDeliveryTime =
    document.getElementById("sub-edit-morn-slot")?.value.trim() ||
    "10:30 - 11:00 AM";
  const eveningDeliveryTime =
    document.getElementById("sub-edit-eve-slot")?.value.trim() ||
    "04:30 - 05:00 PM";
  const status = document.getElementById("sub-edit-status")?.value || "Active";
  const payment_status =
    document.getElementById("sub-edit-paystatus")?.value || "Pending";
  const notes = document.getElementById("sub-edit-notes")?.value.trim() || "";

  const operatingDays = getSelectedSubDaysFromModal();

  if (!buildingName) {
    return showToast("Building / Company Name is required!", "danger");
  }
  if (morningQty === 0 && eveningQty === 0) {
    return showToast(
      "Please enter cups in Morning or Evening batch!",
      "danger",
    );
  }
  if (operatingDays.length === 0) {
    return showToast(
      "Please tick at least 1 delivery day (Mon–Sun)!",
      "danger",
    );
  }

  const cycleDays =
    period === "Monthly" ? operatingDays.length * 4 : operatingDays.length;
  let price = (morningQty + eveningQty) * unitPrice * cycleDays;
  const qualifiesSnacks = morningQty >= 7 && eveningQty >= 7;
  const cupOverrides =
    typeof readSubDateOverridesFromModal === "function"
      ? readSubDateOverridesFromModal()
      : [];
  const breakdown =
    typeof window.getSubscriptionCycleBreakdown === "function"
      ? window.getSubscriptionCycleBreakdown({
          unitPrice,
          period,
          startDate,
          morningQty,
          eveningQty,
          operatingDays,
          cupOverrides,
        })
      : null;
  price = breakdown
    ? breakdown.totalAmount
    : (morningQty + eveningQty) * unitPrice * cycleDays;

  const payload = {
    name,
    buildingName,
    phone,
    planName,
    unitPrice,
    price,
    period,
    startDate,
    morningQty,
    eveningQty,
    morningActive: morningQty > 0,
    eveningActive: eveningQty > 0,
    morningDeliveryTime,
    eveningDeliveryTime,
    operatingDays,
    cupOverrides,
    activeDays: operatingDays.map((d) => d.toLowerCase()),
    daysPerWeek: operatingDays.length,
    complimentaryStatus: qualifiesSnacks
      ? "🎁 Evening Boiled Snacks Included"
      : "☕ Tea Only Plan",
    status,
    payment_status,
    notes,
    updatedAt: new Date().toISOString(),
  };

  try {
    const todayIso = new Date().toISOString().slice(0, 10);

    if (editId) {
      const prevSub = cachedSubscriptions.find(
        (x) => String(x.id) === String(editId),
      );
      const wasPaid =
        String(prevSub?.payment_status || "").toLowerCase() === "paid";

      await db
        .collection("subscriptions_rows")
        .doc(editId)
        .set(payload, { merge: true });

      const todayKey = new Date().toISOString().slice(0, 10);
      const bldgKeyUp = String(buildingName || "")
        .trim()
        .toUpperCase();
      const ordSnap = await db.collection("orders_rows").get();
      const syncBatch = db.batch();
      let syncedCount = 0;

      ordSnap.forEach((doc) => {
        const o = doc.data() || {};
        const isSubDoc =
          String(doc.id).startsWith("SUB_") ||
          String(o.order_source || "").toUpperCase() === "SUBSCRIPTION";
        if (!isSubDoc) return;
        const oDate = String(o.date || o.created_at || "").slice(0, 10);
        const oBldg = String(o.buildingName || o.building_name || "")
          .trim()
          .toUpperCase();
        const matchesSub =
          String(o.subId || "") === String(editId) || oBldg === bldgKeyUp;
        if (!matchesSub || oDate !== todayKey) return;

        const batchTxt = String(
          o.batch_name || o.batch || doc.id || "",
        ).toLowerCase();
        const isEve = batchTxt.includes("eve");
        const qty = isEve ? eveningQty : morningQty;
        const amt = qty * unitPrice;
        const itemsArr = [
          {
            name: isEve
              ? "Evening Tea (Subscription)"
              : "Morning Tea (Subscription)",
            qty,
            price: unitPrice,
          },
        ];
        if (isEve && qualifiesSnacks) {
          itemsArr.push({
            name: "Complimentary Boiled Pulses (Free)",
            qty,
            price: 0,
          });
        }
        syncBatch.update(db.collection("orders_rows").doc(doc.id), {
          phone,
          customer_name: name,
          guestName: name,
          buildingName,
          building_name: buildingName,
          items_json: itemsArr,
          total_amount: amt,
          unitPrice,
          updated_at: new Date().toISOString(),
        });
        syncedCount++;
      });
      if (syncedCount > 0) await syncBatch.commit();

      const updatedSubObj = { id: editId, ...payload };
      const rangeTxt = getSubscriptionBillingRangeText(updatedSubObj);

      if (!wasPaid && payment_status === "Paid" && price > 0) {
        await logSubscriptionCycleLedgerEntry(
          updatedSubObj,
          "CREDIT",
          price,
          `Payment Received (${period}: ${rangeTxt})`,
          todayIso,
        );
      }
    } else {
      payload.createdAt = new Date().toISOString();
      const docRef = await db.collection("subscriptions_rows").add(payload);

      const newSubObj = { id: docRef.id, ...payload };
      const billDate = startDate || todayIso;
      const rangeTxt = getSubscriptionBillingRangeText(newSubObj);
      const totalCups = (morningQty + eveningQty) * cycleDays;
      await logSubscriptionCycleLedgerEntry(
        newSubObj,
        "DEBIT",
        price,
        `${period} Cycle Bill (${rangeTxt} • ${totalCups} cups @ ₹${unitPrice})`,
        billDate,
      );

      if (payment_status === "Paid" && price > 0) {
        await logSubscriptionCycleLedgerEntry(
          newSubObj,
          "CREDIT",
          price,
          `Payment Received (${period}: ${rangeTxt})`,
          billDate,
        );
      }
    }

    if (phone.length === 10) {
      await db.collection("customers_rows").doc(phone).set(
        {
          customer_name: name,
          building_name: buildingName,
          phone: phone,
          customer_type: "subscription",
          isCorporateAdmin: true,
          updated_at: new Date().toISOString(),
        },
        { merge: true },
      );
    }

    closeDetailModal();
    showToast(`Subscription Pass for ${buildingName} saved! 🎉`);
    await loadSubscriptionsFromFirebase();
    if (typeof loadCustomersCRM === "function") await loadCustomersCRM();
    if (typeof syncActiveSubscriptionsToLiveOrders === "function") {
      await syncActiveSubscriptionsToLiveOrders();
    }
  } catch (e) {
    console.error("Save subscription error:", e);
    showToast("Failed to save subscription.", "danger");
  }
};

// ============================================================================
// 4. VIEW DETAIL, PAUSE/RESUME, MARK PAID & WHATSAPP ACTIONS
// ============================================================================
window.viewSubscriptionDetailModal = function (subId) {
  const s = cachedSubscriptions.find((x) => String(x.id) === String(subId));
  if (!s) return;

  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText =
      `📋 Subscription Pass: ${s.buildingName || s.name}`;
  }

  const mQty = Number(s.morningQty || 0);
  const eQty = Number(s.eveningQty || 0);
  const rate = Number(s.unitPrice || 12);
  const dailyCost = (mQty + eQty) * rate;
  const opDays = getNormalizedOperatingDays(s);

  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="background:var(--surface-hover); padding:15px; border-radius:12px; border:1px solid var(--border);">
        <p style="margin:0 0 6px 0;"><strong>🏢 Building / Company:</strong> <span style="color:var(--accent);">${s.buildingName || "Office"}</span></p>
        <p style="margin:0 0 6px 0;"><strong>👤 Contact Person:</strong> ${s.name || "N/A"} (📞 ${s.phone || "N/A"})</p>
        <p style="margin:0 0 6px 0;"><strong>☕ Selected Plan:</strong> ${s.planName || "Corporate Pass"}</p>
        <p style="margin:0 0 6px 0;"><strong>📅 Active Days (${opDays.length}d/wk):</strong> <span style="color:#34d399; font-weight:bold;">${opDays.join(", ")}</span></p>
        <p style="margin:0 0 6px 0;"><strong>⏯️ Pass Status:</strong> <span style="color:${String(s.status).toLowerCase().includes("pause") ? "#f87171" : "#34d399"}; font-weight:bold;">${s.status || "Active"}</span></p>
        <p style="margin:0 0 6px 0;"><strong>☀️ Morning Batch:</strong> ${mQty} Cups (${s.morningDeliveryTime || "10:30 - 11:00 AM"})</p>
        <p style="margin:0 0 6px 0;"><strong>🌇 Evening Batch:</strong> ${eQty} Cups (${s.eveningDeliveryTime || "04:30 - 05:00 PM"})</p>
        <p style="margin:0 0 6px 0;"><strong>🎁 Complimentary Perk:</strong> <span style="color:#34d399;">${s.complimentaryStatus || "Standard"}</span></p>
        <p style="margin:0 0 6px 0;"><strong>💰 Daily Cost:</strong> ${mQty + eQty} cups × ₹${rate} = <strong>₹${dailyCost}/day</strong></p>
        <p style="margin:0 0 6px 0;"><strong>💳 Cycle Total (${s.period || "Weekly"}):</strong> <strong style="color:var(--accent); font-size:15px;">₹${Number(s.price || 0).toLocaleString("en-IN")}</strong> (${s.payment_status || "Pending"})</p>
        <p style="margin:0;"><strong>📍 Notes:</strong> ${s.notes || "None"}</p>
      </div>
      <div style="display:flex; gap:8px; margin-top:14px; flex-wrap:wrap;">
        <button type="button" class="btn" style="flex:1; background:#a855f7; color:#fff;" onclick="openSubscriptionModal('${s.id}')">⚙️ Edit / Pause</button>
        <button type="button" class="btn" style="flex:1; background:#10b981; color:#060913;" onclick="sendSubscriptionWhatsApp('${s.id}')">💬 WA Bill</button>
        <button type="button" class="btn" style="flex:1; background:#38bdf8; color:#060913;" onclick="openUniversalThermalBillModal('${s.id}')">🖨️ Print Bill</button>
      </div>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";
};

async function logSubscriptionCycleLedgerEntry(
  sub,
  entryKind,
  amount,
  noteText,
  dateIso = new Date().toISOString().slice(0, 10),
) {
  const amt = Number(amount || 0);
  if (!sub || amt <= 0 || typeof db === "undefined" || !db) return;

  const isDebit = entryKind === "DEBIT";
  const bldgTitle = sub.buildingName || sub.name || "Office";
  const cleanPh = String(sub.phone || "")
    .replace(/\D/g, "")
    .slice(-10);
  const periodLabel =
    typeof getSubscriptionBillingRangeText === "function"
      ? getSubscriptionBillingRangeText(sub)
      : sub.period || "Weekly";

  const entryId = `SUB_${isDebit ? "DR" : "CR"}_${sub.id}_${Date.now()}`;
  const entry = {
    id: entryId,
    subId: String(sub.id),
    bill_no: `#${isDebit ? "INV" : "RCPT"}-${dateIso.replace(/-/g, "")}`,
    customer_name: bldgTitle,
    building_name: bldgTitle,
    phone: cleanPh,
    customer_type: "subscription",
    period: sub.period || "Weekly",
    period_range: dateIso,
    billing_cycle_label: periodLabel,
    payment_date: isDebit ? "" : dateIso,
    entry_kind: isDebit ? "DEBIT" : "CREDIT",
    event_type: isDebit ? "SUBSCRIPTION_CYCLE_BILLED" : "SUBSCRIPTION_PAID",
    debit_amount: isDebit ? amt : 0,
    credit_amount: isDebit ? 0 : amt,
    billed_amount: isDebit ? amt : 0,
    paid_amount: isDebit ? 0 : amt,
    notes: noteText,
    created_at: new Date().toISOString(),
  };

  window.subscriptionLedgerCache = window.subscriptionLedgerCache || [];
  window.subscriptionLedgerCache.unshift(entry);
  await db
    .collection("subscription_ledger_rows")
    .doc(entryId)
    .set(entry)
    .catch(() => {});
}
window.logSubscriptionCycleLedgerEntry = logSubscriptionCycleLedgerEntry;

window.markSubscriptionPaid = async function (subId) {
  if (!confirm("Mark this Weekly/Monthly subscription bill as Paid & Settled?"))
    return;
  try {
    const sub = cachedSubscriptions.find((s) => String(s.id) === String(subId));
    if (!sub) return;
    if (String(sub.payment_status || "").toLowerCase() === "paid") {
      return showToast("This cycle is already marked Paid.", "info");
    }
    const payDate = new Date().toISOString().slice(0, 10);
    sub.payment_status = "Paid";
    sub.status = "Active";
    sub.lastPaidDate = payDate;
    sub.updatedAt = new Date().toISOString();

    await db.collection("subscriptions_rows").doc(subId).update({
      payment_status: "Paid",
      status: "Active",
      lastPaidDate: payDate,
      updatedAt: sub.updatedAt,
    });

    const bldgKey = String(sub.buildingName || sub.name || "")
      .trim()
      .toUpperCase();
    const batch = db.batch();
    (window.firebaseOrdersCache || []).forEach((ord) => {
      const isMatch =
        String(ord.subId || "") === String(subId) ||
        (String(ord.id || "").startsWith("SUB_") &&
          String(ord.buildingName || ord.building_name || "")
            .trim()
            .toUpperCase() === bldgKey);
      if (isMatch && ord.payment_status !== "Paid") {
        ord.payment_status = "Paid";
        ord._isPaid = true;
        batch.update(db.collection("orders_rows").doc(String(ord.id)), {
          payment_status: "Paid",
          status: "Paid",
        });
      }
    });
    await batch.commit().catch(() => {});

    const cleanPh = String(sub.phone || "")
      .replace(/\D/g, "")
      .slice(-10);
    if (cleanPh.length === 10) {
      await db
        .collection("customers_rows")
        .doc(cleanPh)
        .set({ outstanding: 0 }, { merge: true })
        .catch(() => {});
    }

    const cycleAmt = Number(sub.price || 0);
    const rangeTxt = getSubscriptionBillingRangeText(sub);
    await logSubscriptionCycleLedgerEntry(
      sub,
      "CREDIT",
      cycleAmt,
      `Payment Received (${sub.period || "Weekly"}: ${rangeTxt})`,
      payDate,
    );

    localStorage.setItem(
      "dailybasket_subscriptions_v1",
      JSON.stringify(cachedSubscriptions),
    );
    showToast(
      `✅ Marked Paid (₹${cycleAmt.toLocaleString("en-IN")})! Ready to Reset for next cycle.`,
    );
    renderSubscriptionHub();
    if (typeof loadCustomersCRM === "function") await loadCustomersCRM();
    if (typeof renderDashboards === "function") renderDashboards();
    if (typeof renderMasterLedger === "function") renderMasterLedger();
  } catch (e) {
    showToast("Failed to update payment status.", "danger");
  }
};

window.resetSubscriptionCycleDue = async function (subId) {
  const sub = cachedSubscriptions.find((s) => String(s.id) === String(subId));
  if (!sub) return;
  const cycleAmt = Number(sub.price || 0);
  if (
    !confirm(
      `Start new unpaid ${sub.period || "Weekly"} billing cycle (₹${cycleAmt.toLocaleString("en-IN")}) for ${sub.buildingName || sub.name}?`,
    )
  )
    return;
  try {
    const startIso = new Date().toISOString().slice(0, 10);
    sub.payment_status = "Pending";
    sub.updatedAt = new Date().toISOString();
    await db.collection("subscriptions_rows").doc(subId).update({
      payment_status: "Pending",
      updatedAt: sub.updatedAt,
    });

    const bldgKey = String(sub.buildingName || sub.name || "")
      .trim()
      .toUpperCase();
    const batch = db.batch();
    (window.firebaseOrdersCache || []).forEach((ord) => {
      const isMatch =
        String(ord.subId || "") === String(subId) ||
        (String(ord.id || "").startsWith("SUB_") &&
          String(ord.buildingName || ord.building_name || "")
            .trim()
            .toUpperCase() === bldgKey);
      if (isMatch) {
        ord.payment_status = "Pending";
        ord._isPaid = false;
        batch.update(db.collection("orders_rows").doc(String(ord.id)), {
          payment_status: "Pending",
          status: "Pending",
        });
      }
    });
    await batch.commit().catch(() => {});

    const rangeTxt = getSubscriptionBillingRangeText(sub);
    const opDays = getNormalizedOperatingDays(sub);
    const totalCups =
      (Number(sub.morningQty || 0) + Number(sub.eveningQty || 0)) *
      (sub.period === "Monthly" ? opDays.length * 4 : opDays.length);

    await logSubscriptionCycleLedgerEntry(
      sub,
      "DEBIT",
      cycleAmt,
      `${sub.period || "Weekly"} Cycle Bill (${rangeTxt} • ${totalCups} cups @ ₹${sub.unitPrice || 12})`,
      startIso,
    );

    localStorage.setItem(
      "dailybasket_subscriptions_v1",
      JSON.stringify(cachedSubscriptions),
    );
    renderSubscriptionHub();
    if (typeof loadCustomersCRM === "function") await loadCustomersCRM();
    if (typeof renderDashboards === "function") renderDashboards();
    if (typeof renderMasterLedger === "function") renderMasterLedger();
    showToast(
      `🔄 New ${sub.period || "Weekly"} cycle billed (₹${cycleAmt.toLocaleString("en-IN")})!`,
    );
  } catch (e) {
    showToast("Failed to reset cycle.", "danger");
  }
};

function getSubscriptionBillingRangeText(sub = {}) {
  const period = String(sub.period || "Weekly").toLowerCase();
  const now = new Date();
  const dayOfWeek = now.getDay();
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() + diffToMonday);
  weekStart.setHours(0, 0, 0, 0);

  if (sub.startDate) {
    const parsedStart = new Date(`${sub.startDate}T00:00:00`);
    if (!isNaN(parsedStart.getTime()) && parsedStart > weekStart) {
      weekStart.setTime(parsedStart.getTime());
    }
  }

  const rangeEnd = new Date(weekStart);
  if (period === "monthly") {
    rangeEnd.setDate(weekStart.getDate() + 27);
  } else {
    const daysToSat = (6 - weekStart.getDay() + 7) % 7;
    rangeEnd.setDate(weekStart.getDate() + daysToSat);
  }

  const fmt = (d) =>
    d.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

  return `${fmt(weekStart)} to ${fmt(rangeEnd)}`;
}

window.sendSubscriptionWhatsApp = function (subId) {
  const s = (window.cachedSubscriptions || []).find(
    (x) => String(x.id) === String(subId),
  );
  if (!s) return showToast("Subscription pass not found!", "danger");

  const cleanPh = String(s.phone || "")
    .replace(/\D/g, "")
    .slice(-10);
  if (cleanPh.length !== 10) {
    return showToast("No valid 10-digit phone number found!", "danger");
  }

  const mQty = Number(s.morningQty || 0);
  const eQty = Number(s.eveningQty || 0);
  const rate = Number(s.unitPrice || 12);
  const opDays = getNormalizedOperatingDays(s);
  const daysCount = s.period === "Monthly" ? opDays.length * 4 : opDays.length;

  const breakdown =
    typeof window.getSubscriptionCycleBreakdown === "function"
      ? window.getSubscriptionCycleBreakdown(s)
      : null;

  const totalMorCups = breakdown
    ? breakdown.totalMorningCups
    : mQty * daysCount;
  const totalEveCups = breakdown
    ? breakdown.totalEveningCups
    : eQty * daysCount;
  const totalCups = totalMorCups + totalEveCups;
  const totalAmt = breakdown
    ? breakdown.totalAmount
    : Number(s.price || totalCups * rate);

  const companyLabel = s.buildingName || s.name || "Office";
  const cycleLabel = s.period || "Weekly";
  const billingPeriodRange = getSubscriptionBillingRangeText(s);
  const durationText = s.startDate
    ? `${cycleLabel} (${opDays.join(", ")} • ${opDays.length}d/wk, from ${s.startDate})`
    : `${cycleLabel} (${opDays.join(", ")} • ${opDays.length}d/wk)`;

  const groupedRanges = [];
  if (breakdown && Array.isArray(breakdown.days) && breakdown.days.length > 0) {
    for (const d of breakdown.days) {
      const prev = groupedRanges[groupedRanges.length - 1];
      if (
        prev &&
        prev.morningQty === d.morningQty &&
        prev.eveningQty === d.eveningQty
      ) {
        prev.endLabel = d.label;
        prev.count += 1;
      } else {
        groupedRanges.push({
          startLabel: d.label,
          endLabel: d.label,
          morningQty: d.morningQty,
          eveningQty: d.eveningQty,
          count: 1,
        });
      }
    }
  }

  const itemLines =
    groupedRanges.length > 0
      ? groupedRanges.map((g) => {
          const span =
            g.startLabel === g.endLabel
              ? g.startLabel
              : `${g.startLabel} – ${g.endLabel}`;
          return `• ${span} (${g.count}d): ${g.morningQty} Mor | ${g.eveningQty} Eve`;
        })
      : [
          mQty > 0
            ? `• Morning Tea (${s.morningDeliveryTime || "10:00 - 10:30 AM"}): ${mQty}/day × ${daysCount}d = ${totalMorCups} cups`
            : "",
          eQty > 0
            ? `• Evening Tea (${s.eveningDeliveryTime || "04:00 - 04:30 PM"}): ${eQty}/day × ${daysCount}d = ${totalEveCups} cups`
            : "",
        ].filter(Boolean);

  if (mQty >= 7 && eQty >= 7) {
    itemLines.push(
      `• Evening Boiled Pulses (Complimentary): ${totalEveCups} serves`,
    );
  }
  if (s.planName) {
    itemLines.push(`• Plan: ${s.planName}`);
  }

  const msg =
    `Hey ${companyLabel} team! 👋☕\n\n` +
    `Here's your ${cycleLabel.toLowerCase()} Tastea update so everything is clear and easy to check:\n\n` +
    `📅 Billing Period: ${billingPeriodRange}\n` +
    `🗓️ Schedule & Days: ${durationText}\n` +
    `🥤 Items & Qty (@ ₹${rate}/cup):\n` +
    `${itemLines.join("\n")}\n` +
    `• Morning / Evening Cups: ${totalMorCups} Mor | ${totalEveCups} Eve\n` +
    `• Total Qty: ${totalCups} cups\n\n` +
    `💰 Total Amount: ₹${totalAmt.toLocaleString("en-IN")} (${String(s.payment_status || "Pending")})\n\n` +
    `Let us know if any cups or days need tweaking this week—happy to serve! 😊\n` +
    `www.tasteasnacks.in`;

  window.sendWhatsAppTextOnly(cleanPh, msg);
};
window.sendDetailedItemizedWhatsApp = window.sendSubscriptionWhatsApp;

window.deleteSubscription = async function (subId) {
  if (!confirm("Are you sure you want to delete this subscription pass?"))
    return;
  try {
    await db
      .collection("subscriptions_rows")
      .doc(subId)
      .delete()
      .catch(() => {});
    cachedSubscriptions = cachedSubscriptions.filter(
      (s) => String(s.id) !== String(subId),
    );
    localStorage.setItem(
      "dailybasket_subscriptions_v1",
      JSON.stringify(cachedSubscriptions),
    );
    showToast("Subscription deleted successfully! 🗑️");
    renderSubscriptionHub();
  } catch (e) {
    showToast("Failed to delete subscription.", "danger");
  }
};

// ============================================================================
// 5. UNIVERSAL BILL PRINTER (SUBSCRIPTION A4 INVOICE + HOT MENU 80MM RECEIPT)
// ============================================================================
window.openUniversalThermalBillModal = function (recordId) {
  // 1. Subscription Pass — Full-Page A4 Client Accounts Invoice
  const s = cachedSubscriptions.find(
    (item) => String(item.id) === String(recordId),
  );
  if (s) {
    const opDays = getNormalizedOperatingDays(s);
    const daysCount =
      s.period === "Monthly" ? opDays.length * 4 : opDays.length;
    const mQty = Number(s.morningQty || 0);
    const eQty = Number(s.eveningQty || 0);
    const rate = Number(s.unitPrice || 12);

    const breakdown =
      typeof window.getSubscriptionCycleBreakdown === "function"
        ? window.getSubscriptionCycleBreakdown(s)
        : null;

    const totalMorCups = breakdown
      ? breakdown.totalMorningCups
      : mQty * daysCount;
    const totalEveCups = breakdown
      ? breakdown.totalEveningCups
      : eQty * daysCount;
    const totalCups = totalMorCups + totalEveCups;
    const totalAmt = breakdown
      ? breakdown.totalAmount
      : Number(s.price || totalCups * rate);

    const now = new Date();
    const billDateStr = now.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
    const passCode = String(s.id).slice(-5).toUpperCase();
    const invoiceNo = `INV-SUB-${passCode}-${ymd}`;
    const billingPeriod =
      typeof getSubscriptionBillingRangeText === "function"
        ? getSubscriptionBillingRangeText(s)
        : `${s.period || "Weekly"} Cycle`;

    const isPaid = String(s.payment_status || "").toLowerCase() === "paid";
    const payStatusLabel = isPaid ? "PAID" : "PENDING";
    const payStatusColor = isPaid ? "#059669" : "#dc2626";
    const payStatusBg = isPaid ? "#ecfdf5" : "#fef2f2";

    const groupedRanges = [];
    if (
      breakdown &&
      Array.isArray(breakdown.days) &&
      breakdown.days.length > 0
    ) {
      for (const d of breakdown.days) {
        const prev = groupedRanges[groupedRanges.length - 1];
        if (
          prev &&
          prev.morningQty === d.morningQty &&
          prev.eveningQty === d.eveningQty
        ) {
          prev.endLabel = d.label;
          prev.count += 1;
        } else {
          groupedRanges.push({
            startLabel: d.label,
            endLabel: d.label,
            morningQty: d.morningQty,
            eveningQty: d.eveningQty,
            count: 1,
          });
        }
      }
    }

    let rowIdx = 1;
    let itemRowsHtml = "";

    if (groupedRanges.length > 0) {
      itemRowsHtml = groupedRanges
        .map((g) => {
          const span =
            g.startLabel === g.endLabel
              ? g.startLabel
              : `${g.startLabel} – ${g.endLabel}`;
          const rowMor = g.morningQty * g.count;
          const rowEve = g.eveningQty * g.count;
          const rowCups = rowMor + rowEve;
          const rowAmt = rowCups * rate;
          return `
            <tr>
              <td style="text-align:center;">${rowIdx++}</td>
              <td>
                <strong>Office Tea Subscription (${span})</strong><br>
                <span style="color:#475569; font-size:11px;">${g.count} day(s) • ${g.morningQty} Morning + ${g.eveningQty} Evening cups/day</span>
              </td>
              <td style="text-align:right;">${rowMor}</td>
              <td style="text-align:right;">${rowEve}</td>
              <td style="text-align:right; font-weight:700;">${rowCups}</td>
              <td style="text-align:right;">₹${rate}</td>
              <td style="text-align:right; font-weight:700;">₹${rowAmt.toLocaleString("en-IN")}</td>
            </tr>`;
        })
        .join("");
    } else {
      itemRowsHtml = `
        <tr>
          <td style="text-align:center;">${rowIdx++}</td>
          <td>
            <strong>${s.planName || "Office Tea Subscription"}</strong><br>
            <span style="color:#475569; font-size:11px;">${daysCount} day(s) • ${mQty} Morning + ${eQty} Evening cups/day</span>
          </td>
          <td style="text-align:right;">${totalMorCups}</td>
          <td style="text-align:right;">${totalEveCups}</td>
          <td style="text-align:right; font-weight:700;">${totalCups}</td>
          <td style="text-align:right;">₹${rate}</td>
          <td style="text-align:right; font-weight:700;">₹${totalAmt.toLocaleString("en-IN")}</td>
        </tr>`;
    }

    const hasFreeSnacks =
      (mQty >= 7 && eQty >= 7) ||
      String(s.complimentaryStatus || "").includes("Included");

    if (hasFreeSnacks && totalEveCups > 0) {
      itemRowsHtml += `
        <tr>
          <td style="text-align:center;">${rowIdx++}</td>
          <td>
            <strong>Evening Boiled Pulses (Complimentary)</strong><br>
            <span style="color:#059669; font-size:11px;">Included free with Morning + Evening Tea Pass</span>
          </td>
          <td style="text-align:right;">—</td>
          <td style="text-align:right;">${totalEveCups}</td>
          <td style="text-align:right;">${totalEveCups} serves</td>
          <td style="text-align:right;">₹0</td>
          <td style="text-align:right; color:#059669; font-weight:700;">FREE</td>
        </tr>`;
    }

    const printWindow = window.open("", "_blank", "width=850,height=980");
    if (!printWindow) return;
    printWindow.document.write(`
      <html>
        <head>
          <title>Invoice ${invoiceNo} - ${s.buildingName || s.name || "Client"}</title>
          <style>
            @page { size: A4 portrait; margin: 16mm; }
            * { box-sizing: border-box; }
            body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; font-size: 12.5px; line-height: 1.45; }
            .invoice-wrap { max-width: 780px; margin: 0 auto; }
            .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2.5px solid #0f172a; padding-bottom: 14px; margin-bottom: 18px; }
            .brand h1 { margin: 0; font-size: 22px; letter-spacing: 0.5px; color: #0f172a; }
            .brand p { margin: 2px 0 0 0; color: #475569; font-size: 12px; }
            .inv-title { text-align: right; }
            .inv-title h2 { margin: 0; font-size: 20px; color: #0f172a; letter-spacing: 1px; }
            .status-pill { display: inline-block; margin-top: 6px; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; color: ${payStatusColor}; background: ${payStatusBg}; border: 1px solid ${payStatusColor}; }
            .meta-grid { display: grid; grid-template-columns: 1.15fr 1fr; gap: 16px; margin-bottom: 18px; }
            .meta-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 14px; }
            .meta-box h4 { margin: 0 0 6px 0; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.6px; color: #64748b; }
            .meta-row { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 3px; font-size: 12px; }
            .meta-row span:first-child { color: #475569; }
            .meta-row strong { color: #0f172a; text-align: right; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
            th, td { border: 1px solid #cbd5e1; padding: 9px 10px; font-size: 12px; vertical-align: top; }
            th { background: #0f172a; color: #ffffff; font-size: 11px; text-transform: uppercase; letter-spacing: 0.4px; text-align: left; }
            .totals-wrap { display: flex; justify-content: flex-end; margin-bottom: 24px; }
            .totals-box { width: 310px; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; }
            .tot-row { display: flex; justify-content: space-between; padding: 8px 12px; border-bottom: 1px solid #e2e8f0; font-size: 12.5px; }
            .tot-row.grand { background: #0f172a; color: #ffffff; font-size: 15px; font-weight: 800; border-bottom: none; }
            .notes-box { background: #f8fafc; border-left: 3px solid #0f172a; padding: 8px 12px; margin-bottom: 24px; font-size: 11.5px; color: #334155; }
            .footer { display: flex; justify-content: space-between; align-items: flex-end; border-top: 1px solid #cbd5e1; padding-top: 16px; margin-top: 28px; font-size: 11px; color: #475569; }
            .sign-box { text-align: right; }
            .sign-line { border-top: 1px solid #0f172a; width: 180px; margin-top: 34px; padding-top: 4px; font-weight: 700; color: #0f172a; }
          </style>
        </head>
        <body>
          <div class="invoice-wrap">
            <div class="header">
              <div class="brand">
                <h1>TASTEA FOOD & BEVERAGE</h1>
                <p>Corporate Office Tea & Snacks Delivery • Tirunelveli</p>
                <p>Web: <strong>www.tasteasnacks.in</strong> • Helpline: <strong>8754991879</strong></p>
              </div>
              <div class="inv-title">
                <h2>INVOICE</h2>
                <div class="status-pill">${payStatusLabel}</div>
              </div>
            </div>

            <div class="meta-grid">
              <div class="meta-box">
                <h4>Billed To</h4>
                <div style="font-size:14.5px; font-weight:800; margin-bottom:4px;">${s.buildingName || s.name || "Corporate Client"}</div>
                <div><strong>Contact:</strong> ${s.name || "Office Admin"}</div>
                <div><strong>Phone:</strong> ${s.phone ? "+91 " + String(s.phone).replace(/\D/g, "").slice(-10) : "N/A"}</div>
                <div><strong>Schedule:</strong> ${opDays.join(", ")} (${opDays.length}d/wk)</div>
              </div>
              <div class="meta-box">
                <h4>Bill Details</h4>
                <div class="meta-row"><span>Invoice No:</span><strong>${invoiceNo}</strong></div>
                <div class="meta-row"><span>Bill Date:</span><strong>${billDateStr}</strong></div>
                <div class="meta-row"><span>Billing Period:</span><strong>${billingPeriod}</strong></div>
                <div class="meta-row"><span>Pass ID:</span><strong>#SUB-${passCode} (${s.period || "Weekly"})</strong></div>
              </div>
            </div>

            <table>
              <thead>
                <tr>
                  <th style="width:36px; text-align:center;">#</th>
                  <th>Description</th>
                  <th style="width:72px; text-align:right;">Mor</th>
                  <th style="width:72px; text-align:right;">Eve</th>
                  <th style="width:86px; text-align:right;">Total Qty</th>
                  <th style="width:66px; text-align:right;">Rate</th>
                  <th style="width:98px; text-align:right;">Amount</th>
                </tr>
              </thead>
              <tbody>
                ${itemRowsHtml}
              </tbody>
            </table>

            <div class="totals-wrap">
              <div class="totals-box">
                <div class="tot-row"><span>Total Tea Cups</span><strong>${totalCups} cups (${totalMorCups} Mor + ${totalEveCups} Eve)</strong></div>
                <div class="tot-row"><span>Payment Status</span><strong style="color:${payStatusColor};">${payStatusLabel}</strong></div>
                <div class="tot-row grand"><span>GRAND TOTAL</span><span>₹${totalAmt.toLocaleString("en-IN")}</span></div>
              </div>
            </div>

            ${
              s.notes
                ? `<div class="notes-box"><strong>Notes / Instructions:</strong> ${s.notes}</div>`
                : ""
            }

            <div class="footer">
              <div>
                <div><strong>Thank you for partnering with Tastea!</strong></div>
                <div>This is a computer-generated invoice for corporate accounts.</div>
              </div>
              <div class="sign-box">
                <div class="sign-line">For Tastea Food & Beverage</div>
              </div>
            </div>
          </div>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 400);
    return;
  }

  // 2. Regular Office Desk Orders
  const ord = (window.firebaseOrdersCache || []).find(
    (o) => String(o.id) === String(recordId),
  );
  if (!ord) {
    return showToast("Record not found for printing!", "danger");
  }

  const itemsArr = Array.isArray(ord.items_json)
    ? ord.items_json
    : [{ name: "Order Item", qty: 1, price: ord.total_amount || 0 }];

  const itemsHtml = itemsArr
    .map(
      (i) =>
        `<tr><td>${i.name} x${i.qty}</td><td style="text-align:right;">₹${
          Number(i.qty || 1) * Number(i.price || 0)
        }</td></tr>`,
    )
    .join("");

  const delFee = Number(ord.delivery_charges ?? ord.delivery_charge ?? 0);
  const foodSub = Number(
    ord.food_subtotal ?? Math.max(0, Number(ord.total_amount || 0) - delFee),
  );
  const grandTotal = Number(ord.total_amount || foodSub + delFee);
  const bldgName = ord.buildingName || ord.building_name || "Office";
  const floorTxt = ord.floorBlock ? ` (${ord.floorBlock})` : "";
  const slotTxt =
    ord.deliveryTime ||
    ord.delivery_time_interval ||
    ord.slotTime ||
    "Standard";

  const deliveryRowHtml =
    delFee > 0
      ? `<div>Delivery Charge: ₹${delFee}</div>`
      : `<div>Delivery Charge: FREE (₹0)</div>`;

  const printWindow = window.open("", "_blank", "width=350,height=650");
  if (!printWindow) return;
  printWindow.document.write(`
    <html>
      <head>
        <style>
          body { font-family: 'Courier New', monospace; font-size: 11px; width: 280px; margin: 0; padding: 6px; color: #000; }
          .center { text-align: center; }
          .line { border-bottom: 1px dashed #000; margin: 5px 0; }
          table { width: 100%; border-collapse: collapse; }
          td { font-size: 11px; padding: 2px 0; }
        </style>
      </head>
      <body>
        <div class="center"><strong>TASTEA FOOD & BEVERAGE</strong></div>
        <div class="center">Tirunelveli - 627001</div>
        <div class="line"></div>
        <div>Bill ID: #${String(ord.id || recordId)
          .replace(/^SUB_/, "")
          .substring(0, 10)
          .toUpperCase()}</div>
        <div>Type: <strong>OFFICE DESK ORDER</strong></div>
        <div>Building: <strong>${bldgName}${floorTxt}</strong></div>
        <div>Customer: ${ord.guestName || ord.customer_name || "Customer"}</div>
        <div>Slot: ${ord.delivery_date ? ord.delivery_date + " " : ""}${slotTxt}</div>
        <div class="line"></div>
        <table>${itemsHtml}</table>
        <div class="line"></div>
        <div>Items Subtotal: ₹${foodSub.toLocaleString("en-IN")}</div>
        ${deliveryRowHtml}
        <div style="text-align:right; font-size:12.5px; margin-top:4px;"><strong>GRAND TOTAL: ₹${grandTotal.toLocaleString("en-IN")}</strong></div>
        <div>Payment: ${ord.payment_status || "Pending"} (${ord.payment_mode || "UPI"})</div>
        <div class="line"></div>
        <div class="center">Thank You For Ordering!</div>
      </body>
    </html>
  `);
  printWindow.document.close();
  printWindow.focus();
  setTimeout(() => {
    printWindow.print();
    printWindow.close();
  }, 400);
};

// ============================================================================
// 6. BATCH THERMAL PRINT HELPERS (KITCHEN SLIPS & WEEKLY STATEMENTS)
// ============================================================================
function getWeeklyStatementThermalText(data) {
  return `
      TASTEA FOOD AND BEVERAGE
        www.tasteasnacks.in
========================================
       WEEKLY CORPORATE STATEMENT
========================================
Company: ${data.companyName}
Period : ${data.period}
----------------------------------------
DAY         MORNING   EVENING   SNACKS
----------------------------------------
Monday        ${data.monM}        ${data.monE}     Incl.
Tuesday       ${data.tueM}        ${data.tueE}     Incl.
Wednesday     ${data.wedM}        ${data.wedE}     Incl.
Thursday      ${data.thuM}        ${data.thuE}     Incl.
Friday        ${data.friM}        ${data.friE}     Incl.
Saturday      ${data.satM}        ${data.satE}     Incl.
----------------------------------------
TOTAL: Morning: ${data.totalMorning} | Evening: ${data.totalEvening}
Total Cups: ${data.totalCups} Cups
----------------------------------------
TOTAL AMOUNT DUE: Rs. ${data.totalAmount}
STATUS: ${data.status.toUpperCase()}
========================================
   Thank you for partnering with Tastea!
========================================`.trim();
}

function getKitchenWorkOrderThermalText(workOrder) {
  let itemsRows = workOrder.items
    .map((item) => `${item.name.padEnd(28, " ")} ${item.count}`)
    .join("\n");

  return `
      TASTEA FOOD AND BEVERAGE
========================================
          KITCHEN WORK ORDER
========================================
Work Order No: ${workOrder.workOrderNo}
Date: ${workOrder.date}
Delivery Time: ${workOrder.deliveryTime}
Client: ${workOrder.clientName}
----------------------------------------
ITEM NAME                       COUNT
----------------------------------------
${itemsRows}
========================================`.trim();
}

window.printAllActiveKitchenOrders = function (subscriptionsList) {
  const list =
    Array.isArray(subscriptionsList) && subscriptionsList.length > 0
      ? subscriptionsList
      : (window.cachedSubscriptions || []).filter(
          (s) =>
            !String(s.status || "")
              .toLowerCase()
              .includes("pause"),
        );

  if (list.length === 0) {
    return showToast("No active subscriptions found to print.", "danger");
  }

  const win = window.open("", "_blank", "width=500,height=800");
  if (!win) return;
  let combinedHtml = `
    <html>
      <head>
        <title>Tastea - Batch Kitchen Work Orders</title>
        <style>
          body { font-family: 'Courier New', Courier, monospace; font-size: 12px; white-space: pre; margin: 10px; color: #000; }
          .page-break { page-break-after: always; margin-bottom: 24px; border-bottom: 2px dashed #000; padding-bottom: 24px; }
        </style>
      </head>
      <body>
  `;

  list.forEach((sub, index) => {
    const workOrderData = {
      workOrderNo:
        "WO-" +
        (sub.id ? sub.id.substring(0, 8).toUpperCase() : "2026-" + (index + 1)),
      date: new Date().toLocaleDateString("en-IN"),
      deliveryTime: `${sub.morningDeliveryTime || "10:30 AM"} / ${sub.eveningDeliveryTime || "04:30 PM"}`,
      clientName: sub.buildingName || sub.name || "OFFICE CLIENT",
      items: [
        { name: "Morning Tea Flask", count: (sub.morningQty || 0) + " Cups" },
        { name: "Evening Tea Flask", count: (sub.eveningQty || 0) + " Cups" },
      ],
    };
    combinedHtml += `<div class="page-break">${getKitchenWorkOrderThermalText(workOrderData)}</div>`;
  });

  combinedHtml += `</body></html>`;
  win.document.write(combinedHtml);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
    win.close();
  }, 400);
};

window.printAllWeeklyStatements = function (subscriptionsList) {
  const list =
    Array.isArray(subscriptionsList) && subscriptionsList.length > 0
      ? subscriptionsList
      : window.cachedSubscriptions || [];

  if (list.length === 0) {
    return showToast("No subscriptions found for statements.", "danger");
  }

  const win = window.open("", "_blank", "width=500,height=800");
  if (!win) return;
  let combinedHtml = `
    <html>
      <head>
        <title>Tastea - Batch Weekly Statements</title>
        <style>
          body { font-family: 'Courier New', Courier, monospace; font-size: 12px; white-space: pre; margin: 10px; color: #000; }
          .page-break { page-break-after: always; margin-bottom: 24px; border-bottom: 2px dashed #000; padding-bottom: 24px; }
        </style>
      </head>
      <body>
  `;

  list.forEach((sub) => {
    const breakdown =
      typeof window.getSubscriptionCycleBreakdown === "function"
        ? window.getSubscriptionCycleBreakdown(sub)
        : null;
    const opDays = getNormalizedOperatingDays(sub);
    const rate = Number(sub.unitPrice || 12);

    const byDay = {
      Mon: { m: 0, e: 0 },
      Tue: { m: 0, e: 0 },
      Wed: { m: 0, e: 0 },
      Thu: { m: 0, e: 0 },
      Fri: { m: 0, e: 0 },
      Sat: { m: 0, e: 0 },
    };

    if (breakdown && Array.isArray(breakdown.days)) {
      breakdown.days.forEach((d) => {
        if (byDay[d.dayName]) {
          byDay[d.dayName].m = d.morningQty;
          byDay[d.dayName].e = d.eveningQty;
        }
      });
    } else {
      const mQty = Number(sub.morningQty || 0);
      const eQty = Number(sub.eveningQty || 0);
      Object.keys(byDay).forEach((k) => {
        if (opDays.includes(k)) {
          byDay[k].m = mQty;
          byDay[k].e = eQty;
        }
      });
    }

    const totalMorning = breakdown
      ? breakdown.totalMorningCups
      : Object.values(byDay).reduce((s, x) => s + x.m, 0);
    const totalEvening = breakdown
      ? breakdown.totalEveningCups
      : Object.values(byDay).reduce((s, x) => s + x.e, 0);
    const totalCups = totalMorning + totalEvening;

    const statementData = {
      companyName: sub.buildingName || sub.name || "CLIENT",
      period: `${sub.period || "Weekly Cycle"} (${typeof getSubscriptionBillingRangeText === "function" ? getSubscriptionBillingRangeText(sub) : ""})`,
      monM: byDay.Mon.m,
      monE: byDay.Mon.e,
      tueM: byDay.Tue.m,
      tueE: byDay.Tue.e,
      wedM: byDay.Wed.m,
      wedE: byDay.Wed.e,
      thuM: byDay.Thu.m,
      thuE: byDay.Thu.e,
      friM: byDay.Fri.m,
      friE: byDay.Fri.e,
      satM: byDay.Sat.m,
      satE: byDay.Sat.e,
      totalMorning,
      totalEvening,
      totalCups,
      totalAmount: breakdown ? breakdown.totalAmount : totalCups * rate,
      status: sub.payment_status || "PENDING",
    };

    combinedHtml += `<div class="page-break">${getWeeklyStatementThermalText(statementData)}</div>`;
  });
  combinedHtml += `</body></html>`;
  win.document.write(combinedHtml);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
    win.close();
  }, 400);
};

window.addEventListener("DOMContentLoaded", () => {
  loadSubscriptionsFromFirebase();
});

window.getSubscriptionCupsForDate = function (sub, isoDate) {
  const defaultM = Number(sub?.morningQty ?? sub?.morning_cups ?? 0);
  const defaultE = Number(sub?.eveningQty ?? sub?.evening_cups ?? 0);
  const overrides = Array.isArray(sub?.cupOverrides) ? sub.cupOverrides : [];

  let matched = null;
  for (const ov of overrides) {
    const from = String(ov?.fromDate || "").slice(0, 10);
    const to = String(ov?.toDate || ov?.fromDate || "").slice(0, 10);
    if (from && isoDate >= from && (!to || isoDate <= to)) {
      matched = ov;
    }
  }

  if (!matched) {
    return { morningQty: defaultM, eveningQty: defaultE };
  }

  return {
    morningQty:
      matched.morningQty !== undefined && matched.morningQty !== ""
        ? Number(matched.morningQty)
        : defaultM,
    eveningQty:
      matched.eveningQty !== undefined && matched.eveningQty !== ""
        ? Number(matched.eveningQty)
        : defaultE,
  };
};

window.getSubscriptionCycleBreakdown = function (sub, overridesList = null) {
  const targetSub = overridesList
    ? { ...sub, cupOverrides: overridesList }
    : sub;
  const rate = Number(targetSub?.unitPrice ?? targetSub?.ratePerCup ?? 12);
  const period = String(targetSub?.period || "Weekly");
  const opDays = getNormalizedOperatingDays(targetSub);

  const now = new Date();
  const dayOfWeek = now.getDay();
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  const start = new Date(now);
  start.setDate(now.getDate() + diffToMonday);
  start.setHours(0, 0, 0, 0);

  if (targetSub?.startDate) {
    const parsedStart = new Date(
      `${String(targetSub.startDate).slice(0, 10)}T00:00:00`,
    );
    if (!isNaN(parsedStart.getTime()) && parsedStart > start) {
      start.setTime(parsedStart.getTime());
    }
  }

  const end = new Date(start);
  if (period.toLowerCase() === "monthly") {
    end.setDate(start.getDate() + 27);
  } else {
    const daysToSat = (6 - start.getDay() + 7) % 7;
    end.setDate(start.getDate() + daysToSat);
  }

  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const fmtIso = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  const days = [];
  let totalMorningCups = 0;
  let totalEveningCups = 0;

  const cur = new Date(start);
  while (cur <= end) {
    const dName = dayNames[cur.getDay()];
    if (opDays.includes(dName)) {
      const iso = fmtIso(cur);
      const { morningQty, eveningQty } = window.getSubscriptionCupsForDate(
        targetSub,
        iso,
      );
      totalMorningCups += morningQty;
      totalEveningCups += eveningQty;
      days.push({
        iso,
        dayName: dName,
        label: cur.toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
        }),
        morningQty,
        eveningQty,
        cups: morningQty + eveningQty,
      });
    }
    cur.setDate(cur.getDate() + 1);
  }

  const totalCups = totalMorningCups + totalEveningCups;
  const totalAmount = totalCups * rate;
  return {
    days,
    totalMorningCups,
    totalEveningCups,
    totalCups,
    totalAmount,
    rate,
  };
};

window.addSubDateOverrideRow = function (ov = {}) {
  const list = document.getElementById("sub-date-overrides-list");
  if (!list) return;
  const today = new Date().toISOString().slice(0, 10);
  const row = document.createElement("div");
  row.className = "sub-date-override-row";
  row.style.cssText =
    "display:grid; grid-template-columns:1fr 1fr 0.8fr 0.8fr auto; gap:6px; align-items:center; margin-bottom:6px;";
  row.innerHTML = `
    <input type="date" class="ov-from-date" value="${ov.fromDate || today}" onchange="recalcAdminSubModalTotal()" />
    <input type="date" class="ov-to-date" value="${ov.toDate || ov.fromDate || today}" onchange="recalcAdminSubModalTotal()" />
    <input type="number" class="ov-morn-qty" min="0" placeholder="Mor" value="${ov.morningQty ?? 86}" oninput="recalcAdminSubModalTotal()" />
    <input type="number" class="ov-eve-qty" min="0" placeholder="Eve" value="${ov.eveningQty ?? 80}" oninput="recalcAdminSubModalTotal()" />
    <button type="button" class="btn btn-danger" style="padding:6px 8px; font-size:11px;" onclick="this.parentElement.remove(); recalcAdminSubModalTotal();">✕</button>
  `;
  list.appendChild(row);
  recalcAdminSubModalTotal();
};

function readSubDateOverridesFromModal() {
  return Array.from(
    document.querySelectorAll(
      "#sub-date-overrides-list .sub-date-override-row",
    ),
  )
    .map((row) => ({
      fromDate: row.querySelector(".ov-from-date")?.value || "",
      toDate: row.querySelector(".ov-to-date")?.value || "",
      morningQty: Number(row.querySelector(".ov-morn-qty")?.value ?? 0),
      eveningQty: Number(row.querySelector(".ov-eve-qty")?.value ?? 0),
    }))
    .filter((r) => r.fromDate);
}
