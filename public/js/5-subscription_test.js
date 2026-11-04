// ============================================================================
// PRIORITY 5: CORPORATE SUBSCRIPTIONS, PLANS, UNITS & BILLING HUB
// ============================================================================

let currentSubViewMode = "active"; // 'active' (Managed Subscribers) or 'pending' (User Sub Requests)

// Helper: Checks 2-Batch + (Evening Qty >= Morning Qty) + Plan Free Slot Rule
function evaluateComplimentaryRule(planObj, morningQty, eveningQty) {
  const minQty = Number(planObj?.minBatchQty || planObj?.minQty || 1);
  const freeEnabled =
    planObj?.freeEveningPulses !== false &&
    planObj?.freeSnacksBothBatches !== false &&
    planObj?.freeSnackSlot !== "none";
  const slot = planObj?.freeSnackSlot || "evening"; // 'evening' (default now) or 'morning' (future switch)
  const slotLabel = slot === "morning" ? "Morning Batch" : "Evening Batch";
  const defaultSnackText =
    planObj?.defaultFreeSnackName ||
    `Oil-Free Boiled Pulses (${slotLabel} - FREE)`;

  if (!freeEnabled) {
    return {
      qualifies: false,
      slot: "none",
      slotLabel: "Disabled in Plan",
      defaultSnackText,
      reason: "☕ Plan does not include complimentary snacks",
    };
  }

  if (morningQty < minQty || eveningQty < minQty) {
    return {
      qualifies: false,
      slot,
      slotLabel,
      defaultSnackText,
      reason: `❌ Requires 2 Batches (Min ${minQty} cups in both Morning & Evening)`,
    };
  }

  if (eveningQty < morningQty) {
    return {
      qualifies: false,
      slot,
      slotLabel,
      defaultSnackText,
      reason: `❌ Evening Qty (${eveningQty}) cannot be less than Morning Qty (${morningQty}) for Free Snacks`,
    };
  }

  return {
    qualifies: true,
    slot,
    slotLabel,
    defaultSnackText,
    reason: `🎁 Includes FREE Boiled Pulses (${slotLabel})`,
  };
}

// Smart Normalizer: Repairs "headless" or storefront-submitted subscription records
function normalizeSubRecord(s) {
  if (!s || typeof s !== "object") return null;

  const compName =
    s.name ||
    s.buildingName ||
    s.building_name ||
    s.building ||
    s.officeName ||
    s.customerName ||
    s.customer_name ||
    "Corporate Subscriber";

  const matchedBldg =
    (Array.isArray(registeredBuildings) &&
      registeredBuildings.find(
        (b) =>
          String(b.name || "").toLowerCase() === String(compName).toLowerCase(),
      )) ||
    null;

  const matchedCust =
    (Array.isArray(cachedCustomers) &&
      cachedCustomers.find(
        (c) =>
          String(c.customer_name || "").toLowerCase() ===
            String(compName).toLowerCase() ||
          String(c.building_name || "").toLowerCase() ===
            String(compName).toLowerCase(),
      )) ||
    null;

  const phone =
    s.phone ||
    s.contact ||
    s.mobile ||
    matchedBldg?.contact ||
    matchedBldg?.phone ||
    matchedCust?.phone ||
    "";

  const plans = typeof getPlans === "function" ? getPlans() : [];
  const matchedPlan =
    plans.find(
      (p) =>
        String(p.id) === String(s.planId || s.plan_id) ||
        String(p.name || "").toLowerCase() ===
          String(s.planName || s.plan || "").toLowerCase(),
    ) ||
    plans[0] ||
    {};

  const planName =
    s.planName || s.plan || matchedPlan.name || "Corporate Tea Plan";
  const unitPrice = Number(s.unitPrice || matchedPlan.price || 12);
  const minBatchQty = Number(
    s.minBatchQty || matchedPlan.minBatchQty || matchedPlan.minQty || 25,
  );

  let morningQty = Number(s.morningQty ?? s.morning_cups ?? s.morning ?? 0);
  let noonQty = Number(s.noonQty ?? s.noon_cups ?? s.noon ?? 0);
  let eveningQty = Number(s.eveningQty ?? s.evening_cups ?? s.evening ?? 0);
  let nightQty = Number(s.nightQty ?? s.night_cups ?? s.night ?? 0);

  const rawTotalQty = Number(s.quantity || s.cups || s.dailyQty || 0);
  if (
    morningQty === 0 &&
    noonQty === 0 &&
    eveningQty === 0 &&
    nightQty === 0 &&
    rawTotalQty > 0
  ) {
    morningQty = rawTotalQty;
    eveningQty = rawTotalQty;
  }

  const morningActive = s.morningActive !== false && morningQty > 0;
  const noonActive = s.noonActive !== false && noonQty > 0;
  const eveningActive = s.eveningActive !== false && eveningQty > 0;
  const nightActive = s.nightActive !== false && nightQty > 0;

  const effectiveMorn = morningActive ? morningQty : 0;
  const effectiveNoon = noonActive ? noonQty : 0;
  const effectiveEve = eveningActive ? eveningQty : 0;
  const effectiveNight = nightActive ? nightQty : 0;
  const activeDailyUnits =
    effectiveMorn + effectiveNoon + effectiveEve + effectiveNight;

  const allWeekDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  let operatingDays =
    Array.isArray(s.operatingDays) && s.operatingDays.length > 0
      ? s.operatingDays
      : allWeekDays;

  let pausedDays = Array.isArray(s.pausedDays) ? s.pausedDays : [];
  const billableDays = operatingDays.filter((d) => !pausedDays.includes(d));
  const billableDaysCount = billableDays.length;

  const compRule = evaluateComplimentaryRule(
    matchedPlan,
    effectiveMorn,
    effectiveEve,
  );

  let daySnacksSchedule = Array.isArray(s.daySnacksSchedule)
    ? s.daySnacksSchedule
    : [];
  if (compRule.qualifies && daySnacksSchedule.length === 0) {
    daySnacksSchedule = [{ day: "Mon-Sat", snack: compRule.defaultSnackText }];
  } else if (!compRule.qualifies) {
    daySnacksSchedule = [];
  }

  const liveWeeklyTotal = activeDailyUnits * unitPrice * billableDaysCount;

  return {
    ...s,
    id: String(s.id || s.docId || "sub-" + Date.now()),
    name: compName,
    buildingName:
      s.buildingName || s.building_name || matchedBldg?.name || compName,
    area: matchedBldg?.area || s.area || "",
    phone,
    planId: matchedPlan.id || s.planId || "",
    planName,
    unitPrice,
    minBatchQty,
    morningQty,
    noonQty,
    eveningQty,
    nightQty,
    morningActive,
    noonActive,
    eveningActive,
    nightActive,
    activeDailyUnits,
    operatingDays,
    pausedDays,
    billableDays,
    billableDaysCount,
    daySnacksSchedule,
    freeSnackSlot: compRule.qualifies ? compRule.slot : "none",
    freeSnackSlotLabel: compRule.slotLabel,
    defaultFreeSnackName: compRule.defaultSnackText,
    complimentaryStatus: compRule.qualifies
      ? `🎁 FREE Pulses (${compRule.slotLabel})`
      : compRule.reason,
    price: liveWeeklyTotal,
    liveWeeklyTotal,
    status: s.status || "Pending",
  };
}

function previewCompanyBill() {
  const compName = document.getElementById("comp-sub-name")?.value.trim();
  const planSelect = document.getElementById("comp-sub-plan");
  const planId = planSelect?.value;
  const planObj = getPlans().find((x) => String(x.id) === String(planId));

  if (!compName) {
    showToast("Please select a company/building first!", "danger");
    return;
  }
  if (!planObj) {
    showToast("Please select a subscription plan first!", "danger");
    return;
  }

  const morningQty =
    Number(document.getElementById("comp-sub-morning")?.value) || 0;
  const noonQty = Number(document.getElementById("comp-sub-noon")?.value) || 0;
  const eveningQty =
    Number(document.getElementById("comp-sub-evening")?.value) || 0;
  const nightQty =
    Number(document.getElementById("comp-sub-night")?.value) || 0;

  const totalCups = morningQty + noonQty + eveningQty + nightQty;
  const unitPrice = Number(planObj.price || 12);

  let checkedDays = document.querySelectorAll(".op-day-chk:checked");
  let activeDaysCount = checkedDays.length > 0 ? checkedDays.length : 6;
  const totalAmount = totalCups * unitPrice * activeDaysCount;
  const compRule = evaluateComplimentaryRule(planObj, morningQty, eveningQty);

  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText =
      `📄 Corporate Subscription Preview: ${compName}`;
  }

  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="background:#0b0f19; color:#f8fafc; padding:16px; border-radius:12px; font-family:monospace; font-size:11.5px; border:1.5px solid var(--border);">
        <div style="text-align:center; font-weight:bold; color:var(--accent); font-size:13px; margin-bottom:6px;">☕ TASTEA F&B - PREVIEW BILL</div>
        <div style="border-top:1px dashed var(--border); padding-top:6px; margin-bottom:6px;"></div>
        <div><strong>Company / Building:</strong> ${compName}</div>
        <div><strong>Plan:</strong> ${planObj.name} (₹${unitPrice}/${planObj.period || "unit"})</div>
        <div style="border-top:1px dashed var(--border); margin-top:6px; padding-top:6px;"><strong>BATCH ALLOCATION:</strong></div>
        ${morningQty > 0 ? `<div>• Morning Batch: ${morningQty} units</div>` : ""}
        ${noonQty > 0 ? `<div>• Noon Batch: ${noonQty} units</div>` : ""}
        ${eveningQty > 0 ? `<div>• Evening Batch: ${eveningQty} units</div>` : ""}
        ${nightQty > 0 ? `<div>• Night Batch: ${nightQty} units</div>` : ""}
        <div style="margin-top:6px; color:#38bdf8;"><strong>Daily Total Volume:</strong> ${totalCups} Units</div>
        <div><strong>Active Days / Week:</strong> ${activeDaysCount} Days</div>
        <div style="margin-top:4px; color:${compRule.qualifies ? "#34d399" : "#f87171"};"><strong>Complimentary Rule:</strong> ${compRule.reason}</div>
        <div style="border-top:1px dashed var(--border); margin-top:8px; padding-top:8px; font-size:14px; font-weight:bold; color:var(--accent);">
          ESTIMATED WEEKLY TOTAL: ₹${totalAmount.toLocaleString("en-IN")}
        </div>
      </div>
      <div style="display:flex; gap:10px; margin-top:16px;">
        <button class="btn" style="flex:1; background:#38bdf8; color:#060913; padding:11px;" onclick="window.print()">🖨️ Print Preview</button>
      </div>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";
}

function previewThermalAndWhatsAppBill(subId) {
  let subs = getSubs();
  let raw = subs.find((x) => String(x.id) === String(subId));
  if (!raw) {
    showToast("Subscription record not found in database!", "danger");
    return;
  }
  const s = normalizeSubRecord(raw);

  const currentDate = new Date()
    .toLocaleDateString("en-GB")
    .replace(/\//g, "-");
  const currentTime = new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  const hasComp =
    s.freeSnackSlot !== "none" &&
    Array.isArray(s.daySnacksSchedule) &&
    s.daySnacksSchedule.length > 0;

  let compSummary = hasComp
    ? `[✓] ${s.complimentaryStatus} (${s.daySnacksSchedule.map((d) => `${d.day}: ${d.snack}`).join(", ")})`
    : `[✕] ${s.complimentaryStatus}`;

  const dailyUnits = s.activeDailyUnits;
  const operatingDaysCount = s.billableDaysCount;
  const totalCups = dailyUnits * operatingDaysCount;

  const unitPrice = Number(s.unitPrice || 12);
  const subtotalAmount = totalCups * unitPrice;
  const grandTotal = Number(s.liveWeeklyTotal ?? subtotalAmount);

  const bldgObj = registeredBuildings.find((b) => b.name === s.name);
  const batchesLabel =
    bldgObj && Array.isArray(bldgObj.batches) && bldgObj.batches.length > 0
      ? bldgObj.batches
          .map((b) => `${b.title || b.batchName} (${b.deliveryTime || ""})`)
          .join(" / ")
      : "Morning & Evening";

  if (document.getElementById("modal-title"))
    document.getElementById("modal-title").innerText =
      `🖨️ Pro Receipt & WhatsApp Bill: #${s.id}`;

  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap:15px; align-items:start;">
        <div style="background:#0b0f19; color:#f8fafc; padding:16px; border-radius:12px; font-family:monospace; font-size:11px; border:1.5px solid var(--border);">
          <div style="text-align:center; font-weight:bold; color:var(--accent); font-size:12px; margin-bottom:4px;">☕ TASTEA F&B</div>
          <div style="border-top:1px dashed var(--border); padding-top:6px;"></div>
          <div><strong>Bill No:</strong> #${s.id}</div>
          <div><strong>Date:</strong> ${currentDate} | ${currentTime}</div>
          <div><strong>Customer:</strong> ${s.name}</div>
          <div><strong>Plan:</strong> ${s.planName || "-"}</div>
          <div><strong>Batches:</strong> ${batchesLabel}</div>
          <div style="border-top:1px dashed var(--border); margin-top:6px; padding-top:6px;"><strong>ACTIVE BATCH ALLOCATION:</strong></div>
          ${s.morningQty > 0 ? `<div>• Morning: ${s.morningQty} /day ${s.morningActive ? "" : "(PAUSED)"}</div>` : ""}
          ${s.noonQty > 0 ? `<div>• Noon: ${s.noonQty} /day ${s.noonActive ? "" : "(PAUSED)"}</div>` : ""}
          ${s.eveningQty > 0 ? `<div>• Evening: ${s.eveningQty} /day ${s.eveningActive ? "" : "(PAUSED)"}</div>` : ""}
          ${s.nightQty > 0 ? `<div>• Night: ${s.nightQty} /day ${s.nightActive ? "" : "(PAUSED)"}</div>` : ""}
          <div style="margin-top:4px; color:#38bdf8; font-weight:bold;">Total Billable Volume: ${totalCups} Units</div>
          <div style="border-top:1px dashed var(--border); margin-top:6px; padding-top:6px;"><strong>COMPLIMENTARY SNACKS:</strong></div>
          <div style="color:${hasComp ? "#34d399" : "#f87171"};">${compSummary}</div>
          <div style="border-top:1px dashed var(--border); margin-top:6px; padding-top:6px;">
            <strong>BILLABLE DAYS (${s.billableDaysCount}):</strong> ${s.billableDays.join(", ") || "None"}
            ${s.pausedDays.length > 0 ? `<br><span style="color:#f87171;"><strong>PAUSED DAYS:</strong> ${s.pausedDays.join(", ")}</span>` : ""}
          </div>
          <div style="border-top:1px dashed var(--border); margin-top:6px; padding-top:6px;">
            <div>SUBTOTAL: ${totalCups} × ₹${unitPrice} = ₹${subtotalAmount.toLocaleString("en-IN")}</div>
          </div>
          <div style="border-top:1px dashed var(--border); margin-top:6px; padding-top:6px; font-size:13px; font-weight:bold; color:var(--accent);">
            GRAND TOTAL: ₹${grandTotal.toLocaleString("en-IN")}
          </div>
        </div>

        <div style="background:#0b0f19; color:#f8fafc; padding:16px; border-radius:12px; font-size:11.5px; border:1.5px solid var(--border);">
          <div style="text-align:center; font-weight:bold; color:#34d399; margin-bottom:8px;">💬 WHATSAPP FORMAT</div>
          <div style="background:#1e293b; padding:12px; border-radius:8px; line-height:1.5; font-family:sans-serif;">
            <strong>*☕ TASTEA F&B - SUBSCRIPTION BILL*</strong><br>
            --------------------------------<br>
            *Bill No:* #${s.id}<br>
            *Company:* ${s.name}<br>
            *Plan:* ${s.planName || "-"}<br>
            *Daily Active Units:* ${dailyUnits} Cups/day<br>
            *Billable Days (${s.billableDaysCount}):* ${s.billableDays.join(", ") || "-"}<br>
            ${s.pausedDays.length > 0 ? `*Paused Days:* ${s.pausedDays.join(", ")}<br>` : ""}
            *Total Volume:* *${totalCups} Units*<br>
            *Complimentary:* ${compSummary}<br>
            --------------------------------<br>
            *GRAND TOTAL: ₹${grandTotal.toLocaleString("en-IN")}*
          </div>
        </div>
      </div>
      <div style="display:flex; gap:10px; margin-top:16px; flex-wrap:wrap;">
        <button class="btn" style="flex:1; background:#38bdf8; color:#060913; padding:11px;" onclick="window.print()">🖨️ Print Receipt</button>
        <button class="btn" style="flex:1; background:#10b981; color:#060913; padding:11px; font-weight:bold;" onclick="sendSubWhatsAppConfirmation('${s.id}')">💬 Send Bill on WhatsApp</button>
      </div>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";
}

window.sendSubWhatsAppConfirmation = function (subId) {
  const raw = getSubs().find((x) => String(x.id) === String(subId));
  if (!raw) return;
  const s = normalizeSubRecord(raw);

  let cleanPh = String(s.phone || "")
    .replace(/\D/g, "")
    .slice(-10);
  if (cleanPh.length !== 10) {
    return showToast(
      "Valid 10-digit customer phone number not found! Click ✏️ Edit to add phone.",
      "danger",
    );
  }

  const totalCups = s.activeDailyUnits * s.billableDaysCount;
  const pausedLine =
    s.pausedDays.length > 0
      ? `*Paused Days:* ${s.pausedDays.join(", ")}\n`
      : "";

  const msg =
    `*☕ TASTEA CORPORATE SUBSCRIPTION (${String(s.status).toUpperCase()})*\n` +
    `--------------------------------\n` +
    `*Company:* ${s.name}\n` +
    `*Plan:* ${s.planName || "Corporate Plan"} (₹${s.unitPrice}/unit)\n` +
    `*Morning Batch:* ${s.morningActive ? s.morningQty : 0} Cups\n` +
    (s.noonQty > 0
      ? `*Noon Batch:* ${s.noonActive ? s.noonQty : 0} Cups\n`
      : "") +
    `*Evening Batch:* ${s.eveningActive ? s.eveningQty : 0} Cups\n` +
    (s.nightQty > 0
      ? `*Night Batch:* ${s.nightActive ? s.nightQty : 0} Cups\n`
      : "") +
    `*Billable Days (${s.billableDaysCount}):* ${s.billableDays.join(", ")}\n` +
    pausedLine +
    `*Weekly Volume:* ${totalCups} Units\n` +
    `*Complimentary:* ${s.complimentaryStatus}\n` +
    `*Weekly Total:* *₹${Number(s.liveWeeklyTotal || 0).toLocaleString("en-IN")}*\n` +
    `--------------------------------\n` +
    `Thank you for partnering with Tastea Food & Beverage! 🙏`;
  window.open(
    `https://wa.me/91${cleanPh}?text=${encodeURIComponent(msg)}`,
    "_blank",
  );
};

function toggleComplimentaryBuilder() {
  const isChecked = document.getElementById("comp-has-complimentary")?.checked;
  const container = document.getElementById("complimentary-builder-container");
  if (container) {
    container.classList.toggle("hidden", !isChecked);
  }
  const rowsContainer = document.getElementById("day-snacks-rows");
  if (isChecked && rowsContainer && rowsContainer.children.length === 0) {
    addDaySnackRow("", "");
  }
}

function addDaySnackRow(dayTitle = "", snackName = "") {
  const container = document.getElementById("day-snacks-rows");
  if (!container) return;
  const rowId =
    "snack-row-" + Date.now() + Math.random().toString(36).substring(2, 5);
  const row = document.createElement("div");
  row.id = rowId;
  row.style.cssText = "display: flex; gap: 8px; align-items: center;";
  row.innerHTML = `
    <input type="text" class="snack-day-title" placeholder="Day (e.g. Mon)" value="${dayTitle}" style="width: 90px;" />
    <input type="text" class="snack-item-name" placeholder="Complimentary Snack Name" value="${snackName}" style="flex: 1;" />
    <button type="button" class="btn btn-danger" style="padding: 6px 10px; font-size: 10px;" onclick="document.getElementById('${rowId}').remove()">✕</button>
  `;
  container.appendChild(row);
}

// ================= DYNAMIC UNITS SETTING =================
async function loadMeasurementUnitsFromDB() {
  try {
    const doc = await db
      .collection("settings_rows")
      .doc("measurement_units_v1")
      .get();
    if (doc.exists && Array.isArray(doc.data().units)) {
      customMeasurementUnits = doc.data().units;
    }
    renderUnitsTable();
    syncUnitDropdowns();
  } catch (e) {
    console.error("Error loading units:", e);
  }
}

async function saveMeasurementUnitsToDB() {
  try {
    await db.collection("settings_rows").doc("measurement_units_v1").set({
      units: customMeasurementUnits,
      updated_at: new Date().toISOString(),
    });
    syncUnitDropdowns();
  } catch (e) {
    console.error("Error saving units:", e);
  }
}

function syncUnitDropdowns() {
  const periodSelect = document.getElementById("period");
  if (periodSelect && customMeasurementUnits.length > 0) {
    periodSelect.innerHTML = customMeasurementUnits
      .map((u) => `<option value="${u}">${u}</option>`)
      .join("");
  }
}

async function addNewMeasurementUnit() {
  const input = document.getElementById("new-unit-input");
  const val = input?.value.trim().toLowerCase();
  if (!val) return showToast("Please enter a unit name!", "danger");
  if (customMeasurementUnits.includes(val))
    return showToast("Unit already exists!", "danger");
  customMeasurementUnits.push(val);
  input.value = "";
  await saveMeasurementUnitsToDB();
  renderUnitsTable();
  showToast(`Unit "${val}" saved to database!`);
}

async function removeMeasurementUnit(idx) {
  customMeasurementUnits.splice(idx, 1);
  await saveMeasurementUnitsToDB();
  renderUnitsTable();
}

function renderUnitsTable() {
  const tbody = document.getElementById("units-setting-tbody");
  if (!tbody) return;
  if (customMeasurementUnits.length === 0) {
    tbody.innerHTML = `<tr><td colspan="3" style="text-align:center; color:var(--text-muted);">No measurement units configured yet. Add one above.</td></tr>`;
    return;
  }
  tbody.innerHTML = customMeasurementUnits
    .map(
      (u, idx) => `
      <tr>
        <td><strong>${u}</strong></td>
        <td><span class="pill active">Active</span></td>
        <td><button class="btn btn-danger" style="padding: 4px 8px; font-size: 10px;" onclick="removeMeasurementUnit(${idx})">🗑️ Remove</button></td>
      </tr>
    `,
    )
    .join("");
}

// ================= SUBSCRIPTION REGISTRATION & PLANS =================
function populateCompanyPlanDropdowns() {
  let planSelect = document.getElementById("comp-sub-plan");
  if (planSelect) {
    let plans = getPlans();
    let opts = '<option value="">Select Plan...</option>';
    plans.forEach((p) => {
      opts += `<option value="${p.id}" data-price="${p.price}" data-period="${p.period}">${p.name} - ₹${p.price} (${p.period})</option>`;
    });
    planSelect.innerHTML = opts;
  }

  let compSelect = document.getElementById("comp-sub-name");
  if (compSelect) {
    let compOpts = '<option value="">Select Building / Company...</option>';
    if (Array.isArray(registeredBuildings) && registeredBuildings.length > 0) {
      registeredBuildings.forEach((b) => {
        compOpts += `<option value="${b.name}">${b.name} (${b.area || "Area"})</option>`;
      });
    } else {
      compOpts +=
        '<option value="" disabled>⚠️ No buildings registered yet in Master Hub</option>';
    }
    compSelect.innerHTML = compOpts;
  }
}

function calculateCompBill() {
  const planSelect = document.getElementById("comp-sub-plan");
  const morningInput = document.getElementById("comp-sub-morning");
  const noonInput = document.getElementById("comp-sub-noon");
  const eveningInput = document.getElementById("comp-sub-evening");
  const nightInput = document.getElementById("comp-sub-night");
  const totalDisplay = document.getElementById("comp-sub-totaldisplay");
  const compCheckbox = document.getElementById("comp-has-complimentary");

  if (!planSelect || !totalDisplay) return;

  const planId = planSelect.value;
  const planObj = getPlans().find((x) => String(x.id) === String(planId)) || {};
  const basePrice = Number(planObj.price || 12);

  const morningQty = Number(morningInput?.value) || 0;
  const noonQty = Number(noonInput?.value) || 0;
  const eveningQty = Number(eveningInput?.value) || 0;
  const nightQty = Number(nightInput?.value) || 0;

  const compRule = evaluateComplimentaryRule(planObj, morningQty, eveningQty);

  if (compCheckbox) {
    compCheckbox.checked = compRule.qualifies;
    toggleComplimentaryBuilder();
  }

  const dailyTotalUnits = morningQty + noonQty + eveningQty + nightQty;
  const checkedDays = document.querySelectorAll(".op-day-chk:checked");
  const activeDaysCount = checkedDays.length > 0 ? checkedDays.length : 6;

  const total = basePrice * dailyTotalUnits * activeDaysCount;

  totalDisplay.value = `₹${total.toLocaleString("en-IN")} (${activeDaysCount} Days/Wk) | ${compRule.reason}`;
}

async function saveCompanySubscription() {
  const compName = document.getElementById("comp-sub-name")?.value.trim();
  const planSelect = document.getElementById("comp-sub-plan");
  const planId = planSelect?.value;
  const planObj = getPlans().find((x) => String(x.id) === String(planId));

  if (!compName)
    return showToast("Please select a company/building!", "danger");
  if (!planObj)
    return showToast("Please select a subscription plan!", "danger");

  const minQty = Number(planObj.minBatchQty || planObj.minQty || 1);
  const pricePerUnit = Number(planObj.price || 12);

  const morningQty =
    Number(document.getElementById("comp-sub-morning")?.value) || 0;
  const noonQty = Number(document.getElementById("comp-sub-noon")?.value) || 0;
  const eveningQty =
    Number(document.getElementById("comp-sub-evening")?.value) || 0;
  const nightQty =
    Number(document.getElementById("comp-sub-night")?.value) || 0;

  if (morningQty > 0 && morningQty < minQty) {
    return showToast(
      `Morning Batch requires minimum ${minQty} cups!`,
      "danger",
    );
  }
  if (eveningQty > 0 && eveningQty < minQty) {
    return showToast(
      `Evening Batch requires minimum ${minQty} cups!`,
      "danger",
    );
  }
  if (morningQty === 0 && noonQty === 0 && eveningQty === 0 && nightQty === 0) {
    return showToast(
      `Please enter quantity (Min ${minQty}) for at least one batch!`,
      "danger",
    );
  }

  const compRule = evaluateComplimentaryRule(planObj, morningQty, eveningQty);
  let daySnacksSchedule = [];
  if (compRule.qualifies) {
    document.querySelectorAll("#day-snacks-rows > div").forEach((r) => {
      const d = r.querySelector(".snack-day-title")?.value.trim();
      const s = r.querySelector(".snack-item-name")?.value.trim();
      if (d && s) daySnacksSchedule.push({ day: d, snack: s });
    });
    if (daySnacksSchedule.length === 0) {
      daySnacksSchedule = [
        { day: "Mon-Sat", snack: compRule.defaultSnackText },
      ];
    }
  }

  const startDate =
    document.getElementById("comp-sub-startdate")?.value ||
    new Date().toISOString().split("T")[0];

  let operatingDays = [];
  document
    .querySelectorAll(".op-day-chk:checked")
    .forEach((chk) => operatingDays.push(chk.value));
  if (operatingDays.length === 0) {
    operatingDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  }
  const activeDaysCount = operatingDays.length;

  const totalAmount =
    pricePerUnit *
    (morningQty + noonQty + eveningQty + nightQty) *
    activeDaysCount;

  const matchedBldg = registeredBuildings.find((b) => b.name === compName);
  const companyPhone = matchedBldg?.contact || matchedBldg?.phone || "";

  const newSub = normalizeSubRecord({
    id: "sub-" + Date.now(),
    name: compName,
    buildingName: compName,
    phone: companyPhone,
    planId: planObj.id,
    planName: planObj.name,
    price: totalAmount,
    unitPrice: pricePerUnit,
    minBatchQty: minQty,
    period: operatingDays.join(", "),
    morningQty,
    noonQty,
    eveningQty,
    nightQty,
    morningActive: morningQty > 0,
    noonActive: noonQty > 0,
    eveningActive: eveningQty > 0,
    nightActive: nightQty > 0,
    quantity: morningQty + noonQty + eveningQty + nightQty,
    operatingDays,
    pausedDays: [],
    daySnacksSchedule,
    freeSnackSlot: compRule.qualifies ? compRule.slot : "none",
    complimentaryStatus: compRule.qualifies
      ? `🎁 FREE Pulses (${compRule.slotLabel})`
      : compRule.reason,
    start: startDate,
    status: "Active",
    createdAt: new Date().toISOString(),
  });

  let subs = getSubs();
  subs.unshift(newSub);
  saveSubs(subs);
  try {
    await db.collection("subscriptions_rows").doc(newSub.id).set(newSub);
  } catch (e) {}

  currentSubViewMode = "active";
  showToast(
    compRule.qualifies
      ? `Registered ${compName} with ${compRule.reason}! 🎁`
      : `Registered ${compName} (${compRule.reason})! 🚀`,
  );
  await renderUnifiedAdminSystem();
  renderSubRequests();
  if (typeof renderFinanceInvoices === "function") renderFinanceInvoices();
}

function renderSubStats(subs) {
  const normalized = subs.map(normalizeSubRecord).filter(Boolean);
  const pendingCount = normalized.filter(
    (s) => String(s.status).toLowerCase() === "pending",
  ).length;
  const activeList = normalized.filter(
    (s) => String(s.status).toLowerCase() === "active",
  );

  if (document.getElementById("sub-total"))
    document.getElementById("sub-total").textContent = normalized.length;
  if (document.getElementById("sub-pending"))
    document.getElementById("sub-pending").textContent = pendingCount;
  if (document.getElementById("sub-active"))
    document.getElementById("sub-active").textContent = activeList.length;

  let pendingWeeklyRevenue = activeList.reduce(
    (n, s) => n + Number(s.liveWeeklyTotal || s.price || 0),
    0,
  );
  if (document.getElementById("sub-revenue"))
    document.getElementById("sub-revenue").textContent =
      "₹" + pendingWeeklyRevenue.toLocaleString("en-IN");
}

async function loadSubscriptionsFromFirebase() {
  try {
    const snap = await db.collection("subscriptions_rows").get();
    let fbSubs = [];
    snap.forEach((doc) => {
      const d = doc.data();
      if (d) {
        const norm = normalizeSubRecord({ ...d, id: doc.id });
        if (norm && norm.name && norm.name !== "undefined") {
          fbSubs.push(norm);
        }
      }
    });

    let finalSubs = fbSubs.sort(
      (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0),
    );
    saveSubs(finalSubs);
    renderSubRequests();
    if (typeof renderDashboards === "function") renderDashboards();
    if (typeof renderMasterLedger === "function") renderMasterLedger();
  } catch (e) {
    console.error("Error syncing subscriptions:", e);
  }
}

window.switchSubViewMode = function (mode) {
  currentSubViewMode = mode;
  renderSubRequests();
};

function renderSubRequests() {
  let q = document.getElementById("sub-search")?.value.toLowerCase() || "";
  let st = document.getElementById("sub-statusFilter")?.value || "All";
  let rawSubs = getSubs();
  let subs = rawSubs.map(normalizeSubRecord).filter(Boolean);

  renderSubStats(subs);

  let el = document.getElementById("subRequestsTable");
  if (!el) return;

  const pendingList = subs.filter(
    (s) => String(s.status).toLowerCase() === "pending",
  );
  const managedList = subs.filter(
    (s) => String(s.status).toLowerCase() !== "pending",
  );

  if (currentSubViewMode !== "pending" && currentSubViewMode !== "active") {
    currentSubViewMode = "active";
  }

  const basePool = currentSubViewMode === "pending" ? pendingList : managedList;

  let arr = basePool.filter(
    (s) =>
      (st === "All" || s.status === st) &&
      [s.id, s.name, s.buildingName, s.phone, s.planName]
        .join(" ")
        .toLowerCase()
        .includes(q),
  );

  const switcherHtml = `
    <div style="display:flex; gap:10px; margin-bottom:14px; flex-wrap:wrap; align-items:center; justify-content:space-between; background:var(--bg-main); padding:10px 12px; border-radius:10px; border:1px solid var(--border);">
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button type="button" class="btn" style="padding:8px 14px; font-size:12px; font-weight:bold; background:${currentSubViewMode === "active" ? "#10b981" : "var(--surface-hover)"}; color:${currentSubViewMode === "active" ? "#060913" : "var(--text-main)"};" onclick="switchSubViewMode('active')">
          🏢 Active Corporate Subscribers (${managedList.length})
        </button>
        <button type="button" class="btn" style="padding:8px 14px; font-size:12px; font-weight:bold; background:${currentSubViewMode === "pending" ? "#f59e0b" : "var(--surface-hover)"}; color:${currentSubViewMode === "pending" ? "#060913" : "var(--text-main)"};" onclick="switchSubViewMode('pending')">
          ⏳ Pending User Sub Requests (${pendingList.length})
        </button>
      </div>
      <div style="font-size:11px; color:var(--text-muted);">
        💡 <em>Click any Day Pill (Mon–Sat) to pause/unpause that day for the current week's bill & kitchen sync.</em>
      </div>
    </div>
  `;

  if (!arr.length) {
    el.innerHTML =
      switcherHtml +
      `<div class="empty" style="text-align:center; padding:25px; color:var(--text-muted);">
        ${
          currentSubViewMode === "pending"
            ? "✅ No pending user subscription requests waiting for approval!"
            : "No active corporate subscriptions found."
        }
      </div>`;
    return;
  }

  const allDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  el.innerHTML =
    switcherHtml +
    `<div style="overflow-x:auto;"><table>
      <thead>
        <tr>
          <th>Customer / Company</th>
          <th>Plan & Free Snack Rule</th>
          <th>Batch Counts & Pause Control</th>
          <th>Weekly Operating Days (Click to Pause)</th>
          <th>Live Weekly Bill</th>
          <th>Status & Actions</th>
        </tr>
      </thead>
      <tbody>` +
    arr
      .map((s) => {
        const mActive = s.morningActive !== false && s.morningQty > 0;
        const nActive = s.noonActive !== false && s.noonQty > 0;
        const eActive = s.eveningActive !== false && s.eveningQty > 0;
        const niActive = s.nightActive !== false && s.nightQty > 0;
        const isPending = String(s.status || "").toLowerCase() === "pending";

        const dayPillsHtml = allDays
          .map((day) => {
            const isOpDay = s.operatingDays.includes(day);
            const isPaused = s.pausedDays.includes(day);
            if (!isOpDay) {
              return `<span style="display:inline-block; padding:3px 6px; margin:2px; border-radius:6px; font-size:10px; background:#1e293b; color:#64748b; border:1px dashed #334155;" title="Not in operating schedule">${day}</span>`;
            }
            return `<button type="button" onclick="toggleSubDayPause('${s.id}', '${day}')" title="${isPaused ? "Paused for this week (Click to Resume)" : "Active (Click to Pause this day)"}" style="padding:3px 7px; margin:2px; border-radius:6px; font-size:10.5px; font-weight:bold; cursor:pointer; border:none; background:${isPaused ? "#ef4444" : "#10b981"}; color:#060913; text-decoration:${isPaused ? "line-through" : "none"};">
              ${day} ${isPaused ? "⏸" : "✓"}
            </button>`;
          })
          .join("");

        return `<tr>
          <td>
            <strong style="font-size:13px; color:var(--text-main);">${s.name}</strong>
            ${s.buildingName && s.buildingName !== s.name ? `<br><span style="font-size:11px; color:#38bdf8;">🏢 ${s.buildingName}</span>` : ""}
            <br><span style="color:var(--text-muted); font-size:11px;">📞 ${s.phone || "No Phone Linked"}</span>
            ${s.notes ? `<br><small style="color:var(--accent); font-size:10px;">📝 ${s.notes}</small>` : ""}
          </td>
          <td>
            <strong>${s.planName}</strong><br>
            <span style="color:#38bdf8; font-size:11px; font-weight:bold;">₹${s.unitPrice}/unit · Min ${s.minBatchQty}/batch</span><br>
            <small style="color:${s.freeSnackSlot !== "none" ? "#34d399" : "#f87171"}; font-size:10.5px; font-weight:bold;">
              ${s.complimentaryStatus}
            </small>
          </td>
          <td style="line-height:1.7;">
            <div>
              ☀️ Morn: <strong>${s.morningQty || 0}</strong>
              <button class="btn small" style="padding:2px 6px; font-size:10px; background:${mActive ? "#34d399" : "#f87171"}; color:#060913;" onclick="toggleBatch('${s.id}', 'morning')">${mActive ? "Active" : "Paused"}</button>
            </div>
            ${
              s.noonQty > 0
                ? `<div>🌤️ Noon: <strong>${s.noonQty}</strong> <button class="btn small" style="padding:2px 6px; font-size:10px; background:${nActive ? "#34d399" : "#f87171"}; color:#060913;" onclick="toggleBatch('${s.id}', 'noon')">${nActive ? "Active" : "Paused"}</button></div>`
                : ""
            }
            <div>
              🌇 Eve: <strong>${s.eveningQty || 0}</strong>
              <button class="btn small" style="padding:2px 6px; font-size:10px; background:${eActive ? "#34d399" : "#f87171"}; color:#060913;" onclick="toggleBatch('${s.id}', 'evening')">${eActive ? "Active" : "Paused"}</button>
            </div>
            ${
              s.nightQty > 0
                ? `<div>🌙 Night: <strong>${s.nightQty}</strong> <button class="btn small" style="padding:2px 6px; font-size:10px; background:${niActive ? "#34d399" : "#f87171"}; color:#060913;" onclick="toggleBatch('${s.id}', 'night')">${niActive ? "Active" : "Paused"}</button></div>`
                : ""
            }
          </td>
          <td>
            <div style="max-width:210px;">${dayPillsHtml}</div>
            <div style="font-size:10.5px; color:var(--text-muted); margin-top:4px;">
              Active: <strong style="color:#34d399;">${s.billableDaysCount} Days</strong>
              ${s.pausedDays.length > 0 ? ` · <span style="color:#f87171;">Paused: ${s.pausedDays.join(", ")}</span>` : ""}
              ${s.pausedDays.length > 0 ? `<button type="button" onclick="resetSubPausedDays('${s.id}')" style="margin-left:4px; background:transparent; border:1px solid #38bdf8; color:#38bdf8; border-radius:4px; font-size:9.5px; padding:1px 5px; cursor:pointer;">Reset Week</button>` : ""}
            </div>
          </td>
          <td>
            <strong style="font-size:14px; color:var(--accent);">₹${Number(s.liveWeeklyTotal || 0).toLocaleString("en-IN")}</strong>
            <div style="font-size:10.5px; color:var(--text-muted);">
              ${s.activeDailyUnits} units/day × ${s.billableDaysCount} days
            </div>
          </td>
          <td>
            <span class="pill ${s.status === "Active" ? "active" : "cancelled"}">${s.status}</span>
            ${
              isPending
                ? `<div style="margin-top:6px;">
                    <button class="btn" style="width:100%; padding:6px 10px; font-size:11px; background:#34d399; color:#060913; font-weight:900;" onclick="approveSubscriptionRequest('${s.id}')">✅ Approve & Move to Active</button>
                  </div>`
                : `<div style="margin-top:5px;">
                    <select onchange="changeSubStatus('${s.id}', this.value)" style="width:115px; padding:4px; font-size:11px;">
                      <option value="Pending" ${s.status === "Pending" ? "selected" : ""}>Pending</option>
                      <option value="Active" ${s.status === "Active" ? "selected" : ""}>Active</option>
                      <option value="Paused" ${s.status === "Paused" ? "selected" : ""}>Paused</option>
                      <option value="Cancelled" ${s.status === "Cancelled" ? "selected" : ""}>Cancelled</option>
                    </select>
                  </div>`
            }
            <div style="display:flex; gap:4px; margin-top:6px; flex-wrap:wrap;">
              <button class="btn" style="padding:4px 8px; font-size:10px; background:#f59e0b; color:#060913; font-weight:bold;" onclick="openEditSubscriptionModal('${s.id}')">✏️ Edit</button>
              <button class="btn" style="padding:4px 8px; font-size:10px; background:#38bdf8; color:#060913; font-weight:bold;" onclick="previewThermalAndWhatsAppBill('${s.id}')">📄 Bill</button>
              <button class="btn" style="padding:4px 8px; font-size:10px; background:#10b981; color:#060913; font-weight:bold;" onclick="sendSubWhatsAppConfirmation('${s.id}')">💬 WA</button>
              <button class="btn danger small" style="padding:4px 8px; font-size:10px; background:#f87171; color:#fff;" onclick="deleteSubReq('${s.id}')">🗑️</button>
            </div>
          </td>
        </tr>`;
      })
      .join("") +
    `</tbody></table></div>`;
}

window.approveSubscriptionRequest = async function (id) {
  let subs = getSubs().map((raw) => {
    if (String(raw.id) === String(id)) {
      return normalizeSubRecord({ ...raw, status: "Active" });
    }
    return normalizeSubRecord(raw);
  });
  saveSubs(subs);

  const approved = subs.find((x) => String(x.id) === String(id));
  if (approved) {
    try {
      await db
        .collection("subscriptions_rows")
        .doc(String(id))
        .set(approved, { merge: true });
    } catch (e) {}
  }

  currentSubViewMode = "active";
  renderSubRequests();
  await renderUnifiedAdminSystem();
  if (typeof renderFinanceInvoices === "function") renderFinanceInvoices();
  showToast(
    "Subscription Approved & Moved to Active Corporate Subscribers! 🎉",
  );
  sendSubWhatsAppConfirmation(id);
};

window.toggleSubDayPause = async function (id, dayName) {
  let updatedSub = null;
  let subs = getSubs().map((raw) => {
    let s = normalizeSubRecord(raw);
    if (String(s.id) === String(id)) {
      let paused = Array.isArray(s.pausedDays) ? [...s.pausedDays] : [];
      if (paused.includes(dayName)) {
        paused = paused.filter((d) => d !== dayName);
      } else {
        paused.push(dayName);
      }
      updatedSub = normalizeSubRecord({ ...s, pausedDays: paused });
      return updatedSub;
    }
    return s;
  });

  saveSubs(subs);
  if (updatedSub) {
    try {
      await db
        .collection("subscriptions_rows")
        .doc(String(id))
        .set(updatedSub, { merge: true });
    } catch (e) {}
  }
  renderSubRequests();
  await renderUnifiedAdminSystem();
  if (typeof renderFinanceInvoices === "function") renderFinanceInvoices();
  showToast(
    `Updated ${dayName} schedule & recalculated weekly bill for ${updatedSub?.name || "Subscriber"}!`,
  );
};

window.resetSubPausedDays = async function (id) {
  let updatedSub = null;
  let subs = getSubs().map((raw) => {
    let s = normalizeSubRecord(raw);
    if (String(s.id) === String(id)) {
      updatedSub = normalizeSubRecord({ ...s, pausedDays: [] });
      return updatedSub;
    }
    return s;
  });
  saveSubs(subs);
  if (updatedSub) {
    try {
      await db
        .collection("subscriptions_rows")
        .doc(String(id))
        .set(updatedSub, { merge: true });
    } catch (e) {}
  }
  renderSubRequests();
  await renderUnifiedAdminSystem();
  showToast("All paused days reset for the new billing week!");
};

window.openEditSubscriptionModal = function (id) {
  const raw = getSubs().find((x) => String(x.id) === String(id));
  if (!raw) return showToast("Subscription not found!", "danger");
  const s = normalizeSubRecord(raw);

  const plans = getPlans();
  const planOpts = plans
    .map(
      (p) =>
        `<option value="${p.id}" ${String(p.id) === String(s.planId) || p.name === s.planName ? "selected" : ""}>${p.name} (₹${p.price}/${p.period || "unit"} · Min ${p.minBatchQty || 25})</option>`,
    )
    .join("");

  const bldgOpts =
    `<option value="${s.name}">${s.name}</option>` +
    (Array.isArray(registeredBuildings)
      ? registeredBuildings
          .filter((b) => b.name !== s.name)
          .map(
            (b) =>
              `<option value="${b.name}">${b.name} (${b.area || "Corporate"})</option>`,
          )
          .join("")
      : "");

  const allDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const opDaysHtml = allDays
    .map(
      (d) => `
      <label style="display:inline-flex; align-items:center; gap:4px; background:var(--surface-hover); padding:5px 9px; border-radius:6px; font-size:11.5px; cursor:pointer;">
        <input type="checkbox" class="edit-sub-opday" value="${d}" ${s.operatingDays.includes(d) ? "checked" : ""} /> ${d}
      </label>`,
    )
    .join(" ");

  const pausedDaysHtml = allDays
    .map(
      (d) => `
      <label style="display:inline-flex; align-items:center; gap:4px; background:rgba(239,68,68,0.12); border:1px solid #ef4444; padding:5px 9px; border-radius:6px; font-size:11.5px; cursor:pointer; color:#fca5a5;">
        <input type="checkbox" class="edit-sub-pauseday" value="${d}" ${s.pausedDays.includes(d) ? "checked" : ""} /> Pause ${d}
      </label>`,
    )
    .join(" ");

  if (document.getElementById("modal-title")) {
    document.getElementById("modal-title").innerText =
      `✏️ Edit Corporate Subscription: ${s.name}`;
  }

  if (document.getElementById("modal-body")) {
    document.getElementById("modal-body").innerHTML = `
      <div style="display:flex; flex-direction:column; gap:10px; font-size:12px;">
        <div class="form-grid-2">
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Company / Registered Building:</label>
            <select id="edit-sub-name" style="width:100%; padding:8px;">${bldgOpts}</select>
          </div>
          <div>
            <label style="font-size:11px; color:var(--text-muted);">WhatsApp / Contact Number:</label>
            <input type="text" id="edit-sub-phone" value="${s.phone || ""}" placeholder="10-digit mobile number" style="width:100%; padding:8px;" />
          </div>
        </div>

        <div class="form-grid-2">
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Subscription Plan:</label>
            <select id="edit-sub-plan" style="width:100%; padding:8px;">${planOpts}</select>
          </div>
          <div>
            <label style="font-size:11px; color:var(--text-muted);">Unit Price Override (₹):</label>
            <input type="number" id="edit-sub-unitprice" value="${s.unitPrice}" style="width:100%; padding:8px;" />
          </div>
        </div>

        <div style="background:var(--bg-main); padding:10px; border-radius:8px; border:1px solid var(--border);">
          <strong style="color:var(--accent); display:block; margin-bottom:6px;">☕ Daily Batch Quantities (Rule: Evening Qty ≥ Morning Qty for Free Snacks):</strong>
          <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:8px;">
            <div>
              <label style="font-size:10.5px;">☀️ Morning</label>
              <input type="number" id="edit-sub-morn" value="${s.morningQty}" min="0" style="width:100%; padding:6px;" />
            </div>
            <div>
              <label style="font-size:10.5px;">🌤️ Noon</label>
              <input type="number" id="edit-sub-noon" value="${s.noonQty}" min="0" style="width:100%; padding:6px;" />
            </div>
            <div>
              <label style="font-size:10.5px;">🌇 Evening</label>
              <input type="number" id="edit-sub-eve" value="${s.eveningQty}" min="0" style="width:100%; padding:6px;" />
            </div>
            <div>
              <label style="font-size:10.5px;">🌙 Night</label>
              <input type="number" id="edit-sub-night" value="${s.nightQty}" min="0" style="width:100%; padding:6px;" />
            </div>
          </div>
        </div>

        <div>
          <label style="font-size:11px; color:var(--text-muted); display:block; margin-bottom:4px;">📅 Standard Operating Days:</label>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">${opDaysHtml}</div>
        </div>

        <div>
          <label style="font-size:11px; color:#f87171; font-weight:bold; display:block; margin-bottom:4px;">⏸️ Paused Days This Week (Excluded from Weekly Bill & Kitchen Sync):</label>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">${pausedDaysHtml}</div>
        </div>

        <div style="display:flex; gap:10px; margin-top:8px;">
          <button type="button" class="btn" style="flex:1; background:#10b981; color:#060913; font-weight:900; padding:11px;" onclick="saveEditedSubscription('${s.id}')">
            💾 Save & Sync Subscription
          </button>
        </div>
      </div>
    `;
  }
  document.getElementById("detail-modal").style.display = "flex";
};

window.saveEditedSubscription = async function (id) {
  const name = document.getElementById("edit-sub-name")?.value.trim();
  const phone = document.getElementById("edit-sub-phone")?.value.trim();
  const planId = document.getElementById("edit-sub-plan")?.value;
  const planObj = getPlans().find((p) => String(p.id) === String(planId)) || {};
  const unitPrice =
    Number(document.getElementById("edit-sub-unitprice")?.value) ||
    Number(planObj.price || 12);

  const morningQty =
    Number(document.getElementById("edit-sub-morn")?.value) || 0;
  const noonQty = Number(document.getElementById("edit-sub-noon")?.value) || 0;
  const eveningQty =
    Number(document.getElementById("edit-sub-eve")?.value) || 0;
  const nightQty =
    Number(document.getElementById("edit-sub-night")?.value) || 0;

  let operatingDays = [];
  document
    .querySelectorAll(".edit-sub-opday:checked")
    .forEach((c) => operatingDays.push(c.value));
  if (operatingDays.length === 0)
    operatingDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  let pausedDays = [];
  document
    .querySelectorAll(".edit-sub-pauseday:checked")
    .forEach((c) => pausedDays.push(c.value));

  let updatedSub = null;
  let subs = getSubs().map((raw) => {
    if (String(raw.id) === String(id)) {
      updatedSub = normalizeSubRecord({
        ...raw,
        name,
        buildingName: name,
        phone,
        planId: planObj.id || raw.planId,
        planName: planObj.name || raw.planName,
        unitPrice,
        morningQty,
        noonQty,
        eveningQty,
        nightQty,
        morningActive: morningQty > 0,
        noonActive: noonQty > 0,
        eveningActive: eveningQty > 0,
        nightActive: nightQty > 0,
        operatingDays,
        pausedDays,
      });
      return updatedSub;
    }
    return normalizeSubRecord(raw);
  });

  saveSubs(subs);
  if (updatedSub) {
    try {
      await db
        .collection("subscriptions_rows")
        .doc(String(id))
        .set(updatedSub, { merge: true });
    } catch (e) {}
  }

  document.getElementById("detail-modal").style.display = "none";
  renderSubRequests();
  await renderUnifiedAdminSystem();
  if (typeof renderFinanceInvoices === "function") renderFinanceInvoices();
  showToast(`Subscription "${name}" updated & synced! 🚀`);
};

async function toggleBatch(id, batchType) {
  let updatedSub = null;
  let subs = getSubs().map((raw) => {
    let s = normalizeSubRecord(raw);
    if (String(s.id) === String(id)) {
      if (batchType === "morning") {
        s.morningActive = s.morningActive === false ? true : false;
      } else if (batchType === "noon") {
        s.noonActive = s.noonActive === false ? true : false;
      } else if (batchType === "evening") {
        s.eveningActive = s.eveningActive === false ? true : false;
      } else if (batchType === "night") {
        s.nightActive = s.nightActive === false ? true : false;
      }
      updatedSub = normalizeSubRecord(s);
      return updatedSub;
    }
    return s;
  });
  saveSubs(subs);
  if (updatedSub) {
    try {
      await db
        .collection("subscriptions_rows")
        .doc(String(id))
        .set(updatedSub, { merge: true });
    } catch (e) {}
  }
  renderSubRequests();
  await renderUnifiedAdminSystem();
  if (typeof renderFinanceInvoices === "function") renderFinanceInvoices();
  showToast("Batch status & weekly bill synced with Kitchen!");
}

async function changeSubStatus(id, status) {
  let updatedSub = null;
  let subs = getSubs().map((raw) => {
    let s = normalizeSubRecord(raw);
    if (String(s.id) === String(id)) {
      updatedSub = normalizeSubRecord({ ...s, status });
      return updatedSub;
    }
    return s;
  });
  saveSubs(subs);
  if (updatedSub) {
    try {
      await db
        .collection("subscriptions_rows")
        .doc(String(id))
        .set(updatedSub, { merge: true });
    } catch (e) {}
  }
  renderSubRequests();
  await renderUnifiedAdminSystem();
  if (typeof renderFinanceInvoices === "function") renderFinanceInvoices();
}

async function deleteSubReq(id) {
  if (!confirm("Delete this subscription permanently?")) return;

  const remaining = getSubs().filter((s) => String(s.id) !== String(id));
  saveSubs(remaining);

  try {
    await db.collection("subscriptions_rows").doc(String(id)).delete();
    const snap = await db
      .collection("subscriptions_rows")
      .where("id", "==", id)
      .get();
    const batch = db.batch();
    snap.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    showToast("Subscription permanently deleted! 🗑️");
  } catch (e) {
    console.error("Firebase delete error:", e);
    showToast("Deleted locally!", "danger");
  }

  renderSubRequests();
  await renderUnifiedAdminSystem();
  if (typeof renderFinanceInvoices === "function") renderFinanceInvoices();
}

async function loadPlansFromFirebase() {
  try {
    let fbPlans = [];
    const snap = await db.collection("subscription_plans_rows").get();
    snap.forEach((doc) => fbPlans.push({ ...doc.data(), id: doc.id }));

    if (fbPlans.length === 0) {
      const docSnap = await db
        .collection("settings")
        .doc("subscription_plans_v1")
        .get();
      if (docSnap.exists && Array.isArray(docSnap.data().plans)) {
        fbPlans = docSnap.data().plans;
      }
    }

    if (fbPlans.length > 0) {
      localStorage.setItem(PLAN_KEY, JSON.stringify(fbPlans));
    }
    renderPlansList();
    populateCompanyPlanDropdowns();
  } catch (e) {
    console.error("Error loading plans from Firebase:", e);
  }
}

function ensurePlanFreeSlotUI() {
  const form = document.getElementById("planForm");
  if (!form || document.getElementById("freeSnackSlot")) return;

  const wrapper = document.createElement("div");
  wrapper.style.cssText =
    "margin: 10px 0; padding: 10px; background: rgba(52, 211, 153, 0.08); border: 1px dashed #34d399; border-radius: 8px;";
  wrapper.innerHTML = `
    <label style="font-size:11px; color:#34d399; font-weight:bold; display:block; margin-bottom:4px;">
      🎁 Complimentary Boiled Pulses Batch Slot (Admin Switchable Anytime):
    </label>
    <select id="freeSnackSlot" style="width:100%; padding:8px; margin-bottom:8px;">
      <option value="evening">🌇 Evening Batch (Default: Free Pulses in Evening)</option>
      <option value="morning">☀️ Morning Batch (Switch when promoting Evening Chef Menu)</option>
      <option value="none">❌ Disabled (No Complimentary Snacks for this Plan)</option>
    </select>
    <label style="font-size:11px; color:var(--text-muted); display:block; margin-bottom:4px;">
      Default Free Snack Label (Used on Bills & Kitchen Orders):
    </label>
    <input type="text" id="defaultFreeSnackName" placeholder="e.g. Oil-Free Boiled Pulses (6 Varieties - FREE)" value="Oil-Free Boiled Pulses (6 Varieties - FREE)" style="width:100%; padding:8px;" />
    <small style="display:block; margin-top:4px; font-size:10px; color:#38bdf8;">
      *Rule: Unlocks only when Morning >= Min Qty, Evening >= Min Qty, AND Evening Qty >= Morning Qty.
    </small>
  `;

  const descEl = document.getElementById("description");
  if (descEl && descEl.parentElement) {
    descEl.parentElement.insertBefore(wrapper, descEl);
  } else {
    form.appendChild(wrapper);
  }
}

function renderPlansList() {
  ensurePlanFreeSlotUI();
  let ps = getPlans(),
    el = document.getElementById("plansList");
  if (!el) return;
  if (!ps.length) {
    el.innerHTML =
      '<div class="empty" style="color:var(--text-muted); padding:15px 0;">No plans yet. Add a subscription plan on the left.</div>';
    return;
  }
  el.innerHTML = ps
    .map((p) => {
      const safeId = String(p.id).replace(/'/g, "\\'");
      const minQ = p.minBatchQty || p.minQty || 25;
      const slot =
        p.freeSnackSlot ||
        (p.freeEveningPulses !== false && p.freeSnacksBothBatches !== false
          ? "evening"
          : "none");
      const hasFreePulses = slot !== "none";
      const slotBadge =
        slot === "morning"
          ? "☀️ Morning Batch Free Pulses"
          : "🌇 Evening Batch Free Pulses";

      return `
        <div style="padding:12px 0; border-bottom:1px solid var(--border);">
          <div>
            <strong style="font-size:14px; color:var(--text-main);">${p.name}</strong>
            <div style="font-size:12px; color:var(--accent); font-weight:bold; margin:4px 0;">
              ${p.category || "Beverages"} · ₹${p.price}/${p.period || "per cup"} · <span style="color:#38bdf8;">Min Qty: ${minQ}/batch</span>
            </div>
            <div style="font-size:11px; color:${hasFreePulses ? "#34d399" : "#f87171"}; font-weight:bold; margin-bottom:4px;">
              ${hasFreePulses ? `🎁 2-Batch Offer (${slotBadge}) · Rule: Eve Qty ≥ Morn Qty` : "☕ Single-Batch Plan: No Complimentary Snacks"}
            </div>
            <div style="font-size:12px; color:var(--text-muted);">${p.description || ""}</div>
          </div>
          <div style="margin-top:10px; display:flex; gap:8px;">
            <button type="button" class="btn" style="padding:6px 14px; font-size:11px; background:#f59e0b; color:#060913;" onclick="editPlan('${safeId}')">⚙️ Edit Plan</button>
            <button type="button" class="btn btn-danger" style="padding:6px 14px; font-size:11px;" onclick="deletePlan('${safeId}')">🗑️ Delete</button>
          </div>
        </div>`;
    })
    .join("");
}

window.editPlan = function (id) {
  ensurePlanFreeSlotUI();
  let p = getPlans().find((x) => String(x.id) === String(id));
  if (!p) {
    showToast("Plan not found!", "danger");
    return;
  }
  document.getElementById("editId").value = p.id;
  document.getElementById("planName").value = p.name || "";
  document.getElementById("category").value = p.category || "Beverages";
  document.getElementById("price").value = p.price ?? "";
  document.getElementById("period").value = p.period || "";
  if (document.getElementById("plan-image-input")) {
    document.getElementById("plan-image-input").value =
      p.image || p.image_url || "";
  }
  if (document.getElementById("minBatchQty")) {
    document.getElementById("minBatchQty").value =
      p.minBatchQty || p.minQty || "";
  }

  const slot =
    p.freeSnackSlot ||
    (p.freeEveningPulses !== false && p.freeSnacksBothBatches !== false
      ? "evening"
      : "none");

  if (document.getElementById("freeSnackSlot")) {
    document.getElementById("freeSnackSlot").value = slot;
  }
  if (document.getElementById("defaultFreeSnackName")) {
    document.getElementById("defaultFreeSnackName").value =
      p.defaultFreeSnackName || "Oil-Free Boiled Pulses (6 Varieties - FREE)";
  }
  if (document.getElementById("freeEveningPulses")) {
    document.getElementById("freeEveningPulses").checked = slot !== "none";
  }
  document.getElementById("description").value = p.description || "";

  const titleEl = document.getElementById("planFormTitle");
  if (titleEl) {
    titleEl.innerHTML = `✏️ Editing Plan: <span style="color:#34d399;">${p.name}</span>`;
  }
  document
    .getElementById("planForm")
    ?.scrollIntoView({ behavior: "smooth", block: "center" });
  document.getElementById("planName")?.focus();
  showToast(`Loaded "${p.name}" for editing!`);
};

window.deletePlan = async function (id) {
  if (!confirm("Delete this subscription plan permanently?")) return;
  const remaining = getPlans().filter((p) => String(p.id) !== String(id));
  savePlans(remaining);
  try {
    await db.collection("subscription_plans_rows").doc(String(id)).delete();
  } catch (e) {}
  renderPlansList();
  populateCompanyPlanDropdowns();
  showToast("Plan deleted!");
};

// Daily Subscription to Orders Sync
async function syncDatabaseSubscriptionsToOrdersRows() {
  if (isSyncingDailySubs) return;
  isSyncingDailySubs = true;

  try {
    const todayKey = getTodayDateKey();
    const currentDayShort = new Date().toLocaleString("en-US", {
      weekday: "short",
    });
    const ordersList = getSharedOrdersCache();
    const rawSubs = typeof getSubs === "function" ? getSubs() : [];
    const subs = rawSubs.map(normalizeSubRecord).filter(Boolean);

    for (const sub of subs) {
      if (!sub || String(sub.status || "").toLowerCase() !== "active") continue;

      if (!sub.billableDays.includes(currentDayShort)) {
        continue;
      }

      const subId = String(sub.id || "SUB");
      const custName = sub.name || "Subscriber";
      const bldgName = sub.buildingName || custName;

      const rate = Number(sub.unitPrice || 12);
      const itemName = sub.planName || "Corporate Tea";

      const billingFreq = String(
        sub.billingFrequency || sub.plan || sub.period || "Weekly",
      ).toLowerCase();
      const payModeLabel = billingFreq.includes("month")
        ? "MONTHLY BILLING"
        : "WEEKLY BILLING";

      const mornQty = sub.morningActive ? Number(sub.morningQty || 0) : 0;
      const noonQty = sub.noonActive ? Number(sub.noonQty || 0) : 0;
      const eveQty = sub.eveningActive ? Number(sub.eveningQty || 0) : 0;
      const nightQty = sub.nightActive ? Number(sub.nightQty || 0) : 0;

      let todayFreeSnackName = null;
      if (sub.freeSnackSlot !== "none") {
        const matchedDaySnack =
          (Array.isArray(sub.daySnacksSchedule) &&
            sub.daySnacksSchedule.find(
              (d) =>
                String(d.day || "")
                  .toLowerCase()
                  .includes(currentDayShort.toLowerCase()) ||
                String(d.day || "")
                  .toLowerCase()
                  .includes("mon-sat"),
            )) ||
          sub.daySnacksSchedule?.[0];
        todayFreeSnackName =
          matchedDaySnack?.snack ||
          sub.defaultFreeSnackName ||
          "Complimentary Boiled Pulses (FREE)";
      }

      const slotsToCreate = [];
      if (mornQty > 0) {
        slotsToCreate.push({
          slotKey: "MORN",
          qty: mornQty,
          deliveryTime: sub.morningDeliveryTime || "10:30 AM",
          batchName: "Morning Batch",
          attachFreePulse: sub.freeSnackSlot === "morning",
        });
      }
      if (noonQty > 0) {
        slotsToCreate.push({
          slotKey: "NOON",
          qty: noonQty,
          deliveryTime: "01:30 PM",
          batchName: "Noon Batch",
          attachFreePulse: false,
        });
      }
      if (eveQty > 0) {
        slotsToCreate.push({
          slotKey: "EVE",
          qty: eveQty,
          deliveryTime: sub.eveningDeliveryTime || "04:30 PM",
          batchName: "Evening Batch",
          attachFreePulse: sub.freeSnackSlot === "evening",
        });
      }
      if (nightQty > 0) {
        slotsToCreate.push({
          slotKey: "NIGHT",
          qty: nightQty,
          deliveryTime: "08:00 PM",
          batchName: "Night Batch",
          attachFreePulse: false,
        });
      }

      for (const slot of slotsToCreate) {
        const docId = `SUB_${subId}_${slot.slotKey}_${todayKey}`;
        const correctAmount = slot.qty * rate;

        const orderItems = [{ name: itemName, price: rate, qty: slot.qty }];
        if (slot.attachFreePulse && todayFreeSnackName) {
          orderItems.push({
            name: `🎁 ${todayFreeSnackName}`,
            price: 0,
            qty: slot.qty,
          });
        }

        const existingIndex = ordersList.findIndex(
          (o) => String(o.id) === docId,
        );
        if (existingIndex !== -1) {
          ordersList[existingIndex].total_amount = correctAmount;
          ordersList[existingIndex].payment_status = "Pay Later";
          ordersList[existingIndex].payment_mode = payModeLabel;
          ordersList[existingIndex].items_json = orderItems;
        } else {
          const newOrderDoc = {
            id: docId,
            order_date_key: todayKey,
            created_at: new Date().toISOString(),
            guestName: custName,
            customer_name: custName,
            buildingName: bldgName,
            building_name: bldgName,
            phone: sub.phone || "",
            deliveryTime: slot.deliveryTime,
            slotTime: slot.deliveryTime,
            batch_name: slot.batchName,
            items_json: orderItems,
            total_amount: correctAmount,
            payment_status: "Pay Later",
            payment_mode: payModeLabel,
            order_source: "SUBSCRIPTION",
            kitchen_status: "PREPARATION",
          };
          ordersList.unshift(newOrderDoc);
          await pushOrderToFirestore(newOrderDoc);
        }
      }
    }
  } finally {
    isSyncingDailySubs = false;
  }
}

// ================= SUBSCRIPTION LISTENERS =================
document.getElementById("planForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  ensurePlanFreeSlotUI();
  let id = document.getElementById("editId").value || "plan-" + Date.now();
  const selectedSlot =
    document.getElementById("freeSnackSlot")?.value ||
    (document.getElementById("freeEveningPulses")?.checked === false
      ? "none"
      : "evening");
  const isFreePulses = selectedSlot !== "none";
  const defaultFreeSnackName =
    document.getElementById("defaultFreeSnackName")?.value.trim() ||
    "Oil-Free Boiled Pulses (6 Varieties - FREE)";
  const minQ = Number(document.getElementById("minBatchQty")?.value) || 1;
  const imageUrl =
    document.getElementById("plan-image-input")?.value.trim() || "";

  let p = {
    id,
    name: document.getElementById("planName").value.trim(),
    category: document.getElementById("category").value,
    price: Number(document.getElementById("price").value) || 0,
    image: imageUrl,
    image_url: imageUrl,
    period: document.getElementById("period").value,
    minBatchQty: minQ,
    minQty: minQ,
    freeSnackSlot: selectedSlot,
    defaultFreeSnackName,
    freeEveningPulses: isFreePulses,
    freeSnacksBothBatches: isFreePulses,
    description: document.getElementById("description").value.trim(),
    updated_at: new Date().toISOString(),
  };

  let ps = getPlans();
  let i = ps.findIndex((x) => String(x.id) === String(id));
  if (i >= 0) ps[i] = p;
  else ps.push(p);
  savePlans(ps);

  try {
    await db.collection("subscription_plans_rows").doc(String(id)).set(p);
    showToast("Plan & Complimentary Batch Rules saved to Firebase! 🚀");
  } catch (err) {
    console.error("Error syncing plan to Firebase:", err);
    showToast("Failed to save plan to database.", "danger");
  }

  document.getElementById("planForm").reset();
  document.getElementById("editId").value = "";
  if (document.getElementById("plan-image-input")) {
    document.getElementById("plan-image-input").value = "";
  }
  document.getElementById("planFormTitle").textContent =
    "Add subscription plan";
  renderPlansList();
  populateCompanyPlanDropdowns();
});

document.getElementById("resetPlan")?.addEventListener("click", () => {
  document.getElementById("planForm").reset();
  document.getElementById("editId").value = "";
  document.getElementById("planFormTitle").textContent =
    "Add subscription plan";
});

document.querySelectorAll("#panel-subscription .tab").forEach((b) => {
  b.addEventListener("click", () => {
    document
      .querySelectorAll("#panel-subscription .tab")
      .forEach((x) => x.classList.toggle("active", x === b));
    const tabName = b.dataset.tab;
    document
      .getElementById("subtab-requests")
      ?.classList.toggle("hidden", tabName !== "requests");
    document
      .getElementById("subtab-addcompany")
      ?.classList.toggle("hidden", tabName !== "addcompany");
    document
      .getElementById("subtab-plans")
      ?.classList.toggle("hidden", tabName !== "plans");
    document
      .getElementById("subtab-containers")
      ?.classList.toggle("hidden", tabName !== "containers");
    document
      .getElementById("subtab-unitssetting")
      ?.classList.toggle("hidden", tabName !== "unitssetting");

    if (tabName === "containers") renderContainerTracker();
    if (tabName === "unitssetting") renderUnitsTable();
    if (tabName === "plans") ensurePlanFreeSlotUI();
    if (tabName === "requests") renderSubRequests();
  });
});
// Function called when admin toggles pause on a corporate subscription
async function toggleCorporateSubscriptionPause(subId, shouldPause) {
  try {
    const subDoc = await db
      .collection("corporate_subscriptions_rows")
      .doc(subId)
      .get();
    if (!subDoc.exists) return;

    const subData = subDoc.data();
    const bldgName = subData.company_name || subData.building_name;

    // 1. Update the subscription state
    await db
      .collection("corporate_subscriptions_rows")
      .doc(subId)
      .update({
        status: shouldPause ? "Paused" : "Active",
        paused_at: shouldPause ? new Date().toISOString() : null,
      });

    // 2. Lock / Unlock retail desk delivery for the building
    if (bldgName) {
      const bldgSnap = await db
        .collection("buildings_rows")
        .where("name", "==", bldgName.toUpperCase().trim())
        .get();

      const batch = db.batch();
      bldgSnap.forEach((doc) => {
        batch.update(doc.ref, {
          b2b_route_locked: shouldPause,
          route_lock_reason: shouldPause
            ? "Corporate bulk delivery is paused today (Office Holiday)."
            : "",
        });
      });
      await batch.commit();
    }

    showToast(
      `B2B Subscription ${shouldPause ? "Paused" : "Resumed"} & building route synced! ✅`,
    );
    if (typeof renderSubRequests === "function") renderSubRequests();
  } catch (err) {
    console.error("Error updating B2B pause state:", err);
    showToast("Failed to update subscription status.", "danger");
  }
}
