// 11. ACCOUNT, INSTANT LOGIN & SATURDAY LEDGER GRACE ENGINE (THEME #3)
function normalizePhone(rawPhone) {
  let digits = String(rawPhone || "").replace(/\D/g, "");
  if (digits.length > 10) digits = digits.slice(-10);
  return digits;
}

function isSaturdayBillingOverdue(userRec) {
  const due = Number(userRec?.outstanding || 0);
  if (due <= 0) return false;
  if (userRec?.credit_restricted === true || userRec?.grace_expired === true) {
    return true;
  }
  const now = new Date();
  const dayOfWeek = now.getDay();
  if (dayOfWeek === 6) return false;
  const daysSinceSaturday = (dayOfWeek + 1) % 7;
  const lastSaturdayEnd = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - daysSinceSaturday,
    23,
    59,
    59,
  );
  const lastClearedStr =
    userRec?.last_due_cleared_at || userRec?.updated_at || "";
  const lastClearedDate = lastClearedStr ? new Date(lastClearedStr) : null;
  if (!lastClearedDate || lastClearedDate < lastSaturdayEnd) {
    return true;
  }
  return false;
}

window.toggleProCustomerLedgerView = function () {
  const box = document.getElementById("acc-ledger-collapsible-box");
  const icon = document.getElementById("acc-ledger-toggle-icon");
  if (!box) return;
  const isHidden = box.classList.toggle("hidden");
  if (icon) icon.innerText = isHidden ? "▼" : "▲";
};

async function isRoomOrHotelBuildingLocked(bldgName) {
  const cleanBldg = extractCleanBuildingName(bldgName || "");
  if (!isRealBuildingName(cleanBldg)) return false;
  if (typeof db === "undefined" || !db) return false;
  try {
    const snap = await db.collection("buildings_rows").get();
    let isRoomOnly = false;
    snap.forEach((doc) => {
      const d = doc.data() || {};
      const nm = String(d.name || d.buildingName || d.building_name || "")
        .trim()
        .toUpperCase();
      if (
        nm &&
        (nm === cleanBldg || nm.includes(cleanBldg) || cleanBldg.includes(nm))
      ) {
        const mode = String(d.accessMode || "").toLowerCase();
        const cType = String(d.communityType || "").toLowerCase();
        if (mode === "qr_room" || cType === "hotel") {
          isRoomOnly = true;
        }
      }
    });
    return isRoomOnly;
  } catch (e) {
    return false;
  }
}

async function syncUserAccountData(phone, allowCreateIfMissing = false) {
  const lockedQrBldg = localStorage.getItem("tastea_qr_permanent_lock");
  try {
    const cleanPhone = normalizePhone(phone);
    if (cleanPhone.length !== 10) return false;

    const custRef = db.collection("customers_rows").doc(cleanPhone);
    const docSnap = await custRef.get();

    if (docSnap.exists) {
      const data = docSnap.data();
      currentUserRecord = { id: docSnap.id, ...data };
      localStorage.setItem("tastea_user_phone", cleanPhone);
      if (data.customer_name && data.customer_name !== "Guest User") {
        localStorage.setItem("tastea_user_name", data.customer_name);
      }

      const savedBldg = extractCleanBuildingName(data.building_name || "");
      const savedIsHotelRoom = await isRoomOrHotelBuildingLocked(savedBldg);

      if (isRealBuildingName(lockedQrBldg)) {
        currentBuilding = lockedQrBldg;
        localStorage.setItem("tastea_building", lockedQrBldg);
      } else if (savedIsHotelRoom) {
        currentBuilding = "";
        localStorage.removeItem("tastea_building");
      } else if (
        !isRealBuildingName(currentBuilding) &&
        isRealBuildingName(savedBldg)
      ) {
        currentBuilding = savedBldg;
        localStorage.setItem("tastea_building", savedBldg);
      }
      return true;
    } else if (allowCreateIfMissing) {
      const newCust = {
        customer_name: localStorage.getItem("tastea_user_name") || "Guest User",
        phone: cleanPhone,
        building_name: lockedQrBldg || currentBuilding || "Not Scanned",
        credit_limit: 0,
        outstanding: 0,
        created_at: new Date().toISOString(),
      };
      await custRef.set(newCust);
      currentUserRecord = { id: cleanPhone, ...newCust };
      localStorage.setItem("tastea_user_phone", cleanPhone);
      return true;
    }
    return false;
  } catch (err) {
    return Boolean(localStorage.getItem("tastea_user_phone"));
  }
}

async function lookupCustomerNameByPhone(rawVal) {
  const cleanPhone = normalizePhone(rawVal);
  const nameWrapper = document.getElementById("auth-name-wrapper");
  const nameInput = document.getElementById("auth-name");
  const statusLabel = document.getElementById("auth-name-status-label");

  if (!nameWrapper || !nameInput) return;

  if (cleanPhone.length < 10) {
    nameWrapper.classList.add("hidden");
    nameInput.value = "";
    nameInput.readOnly = false;
    return;
  }

  nameWrapper.classList.remove("hidden");
  statusLabel.style.color = "#64748b";
  statusLabel.className = "text-[10.5px] font-bold uppercase block";
  statusLabel.innerText = "Checking...";
  nameInput.value = "Checking...";
  nameInput.readOnly = true;

  try {
    let existingName = "";
    const docRef = await db.collection("customers_rows").doc(cleanPhone).get();
    if (docRef.exists) {
      const d = docRef.data();
      if (d.customer_name && d.customer_name !== "Guest User")
        existingName = d.customer_name;
    }
    if (!existingName) {
      const snap = await db
        .collection("customers_rows")
        .where("phone", "==", cleanPhone)
        .get();
      snap.forEach((doc) => {
        const d = doc.data();
        if (
          !existingName &&
          d.customer_name &&
          d.customer_name !== "Guest User"
        ) {
          existingName = d.customer_name;
        }
      });
    }

    if (existingName) {
      nameInput.value = existingName;
      nameInput.readOnly = true;
      nameInput.style.cssText =
        "background:#ecfdf5; color:#065f46; border:1.5px solid #10b981; font-weight:900; cursor:not-allowed;";
      nameInput.className =
        "w-full rounded-2xl px-4 py-3 text-xs outline-none font-black";
      statusLabel.style.color = "#059669";
      statusLabel.className = "text-[10.5px] font-extrabold uppercase block";
      statusLabel.innerText = "Verified Member";
    } else {
      nameInput.value = "";
      nameInput.readOnly = false;
      nameInput.placeholder = "Enter your full name";
      nameInput.style.cssText = "";
      nameInput.className =
        "w-full input-theme rounded-2xl px-4 py-3 text-xs outline-none font-semibold";
      statusLabel.style.color = "#581c87";
      statusLabel.className = "text-[10.5px] font-bold uppercase block";
      statusLabel.innerText = "Your Name";
      nameInput.focus();
    }
  } catch (err) {
    nameInput.value = "";
    nameInput.readOnly = false;
    statusLabel.style.color = "#581c87";
    statusLabel.innerText = "Your Name";
  }
}

async function completeInstantPhoneLogin() {
  const phoneInput = normalizePhone(
    document.getElementById("auth-phone")?.value,
  );
  const rawName = document.getElementById("auth-name")?.value.trim() || "";
  if (phoneInput.length !== 10) {
    showToast("Enter valid 10-digit WhatsApp number.", "danger");
    return;
  }
  if (!rawName || rawName === "Checking...") {
    showToast("Enter your name.", "danger");
    return;
  }

  localStorage.setItem("tastea_user_name", rawName);
  localStorage.setItem("tastea_user_phone", phoneInput);

  await syncUserAccountData(phoneInput, true);
  updateHeaderBuildingDisplay(currentBuilding);
  await loadCustomerAccountAndLedger();

  if (typeof startLiveOrderTracker === "function") startLiveOrderTracker();
  renderStorefrontSections();

  const pendingCheckout = localStorage.getItem("tastea_pending_checkout");
  localStorage.removeItem("tastea_pending_checkout");

  if (pendingCheckout === "hot-menu" || Object.keys(cart).length > 0) {
    switchMainAppView("hot-menu");
    openCheckoutModal();
  } else {
    switchMainAppView("account");
    showToast("Logged in!");
  }
}

function sendOtpCode() {
  return completeInstantPhoneLogin();
}

async function verifyOtpCode() {
  return completeInstantPhoneLogin();
}

function logoutCustomerSession() {
  if (typeof unsubscribeLedgerOrders === "function") unsubscribeLedgerOrders();
  if (typeof unsubscribeLedgerCustomer === "function")
    unsubscribeLedgerCustomer();

  localStorage.removeItem("tastea_user_phone");
  localStorage.removeItem("tastea_user_name");
  localStorage.removeItem("tastea_building");
  localStorage.removeItem("tastea_building_raw");
  localStorage.removeItem("tastea_qr_permanent_lock");
  localStorage.removeItem("tastea_user_desk");
  localStorage.removeItem("tastea_floor");
  localStorage.removeItem("tastea_qr_scanned_lock");

  currentBuilding = "";
  currentUserRecord = null;
  updateHeaderBuildingDisplay("");
  loadCustomerAccountAndLedger();
  showToast("Reset complete.");
  setTimeout(() => window.location.reload(), 1000);
}

async function loadCustomerAccountAndLedger() {
  const guestCard = document.getElementById("account-guest-auth-card");
  const profileCard = document.getElementById("account-verified-profile-card");
  const phone = localStorage.getItem("tastea_user_phone");

  if (!phone || normalizePhone(phone).length !== 10) {
    if (guestCard) guestCard.classList.remove("hidden");
    if (profileCard) profileCard.classList.add("hidden");
    const ledgerBox = document.getElementById("acc-ledger-collapsible-box");
    const ledgerIcon = document.getElementById("acc-ledger-toggle-icon");
    if (ledgerBox) ledgerBox.classList.add("hidden");
    if (ledgerIcon) ledgerIcon.innerText = "▼";
    return;
  }

  if (!currentUserRecord) {
    await syncUserAccountData(phone, true);
  }

  if (guestCard) guestCard.classList.add("hidden");
  if (profileCard) profileCard.classList.remove("hidden");

  document.getElementById("acc-modal-name").innerText =
    currentUserRecord?.customer_name || currentUserRecord?.name || "Guest";
  document.getElementById("acc-modal-phone").innerText =
    "+91 " + (currentUserRecord?.phone || phone);

  const hasValidBuilding = isRealBuildingName(currentBuilding);
  const savedFloor =
    localStorage.getItem("tastea_floor") ||
    localStorage.getItem("tastea_user_desk") ||
    "";
  const buildingEl = document.getElementById("acc-modal-building");

  const registerBoxEl = document.getElementById(
    "account-register-building-box",
  );
  if (registerBoxEl) {
    registerBoxEl.classList.toggle("hidden", hasValidBuilding);
  }

  const accScanBtn = document.getElementById("acc-modal-scan-btn");

  if (hasValidBuilding) {
    const displayBldg = savedFloor
      ? `${currentBuilding} (${savedFloor})`
      : currentBuilding;
    buildingEl.innerText = isBuildingApprovedAndPriced
      ? `${displayBldg} ✓`
      : `${displayBldg}`;
    buildingEl.style.color = isBuildingApprovedAndPriced
      ? "#059669"
      : "#581c87";
    buildingEl.className = "text-[11px] font-extrabold truncate";
    if (accScanBtn) accScanBtn.classList.add("hidden");
  } else {
    buildingEl.innerText = "Scan Office QR";
    buildingEl.style.color = "#db2777";
    buildingEl.className = "text-[11px] font-bold truncate";
    if (accScanBtn) accScanBtn.classList.remove("hidden");
  }

  const updateAccountCreditCardsUI = (rec) => {
    const limit = Number(rec?.credit_limit || 0);
    const due = Number(rec?.outstanding || 0);
    const avail = Math.max(0, limit - due);
    const overdue = isSaturdayBillingOverdue(rec);

    const limitEl = document.getElementById("acc-modal-limit");
    const credEl = document.getElementById("acc-modal-credit");
    const dueEl = document.getElementById("acc-modal-due");
    const payBtn = document.getElementById("acc-pay-due-now-btn");
    const graceAlert = document.getElementById("acc-saturday-grace-alert");

    if (limitEl) limitEl.innerText = `₹${limit}`;
    if (credEl) credEl.innerText = `₹${avail}`;
    if (dueEl) dueEl.innerText = `₹${due}`;
    if (payBtn) payBtn.classList.toggle("hidden", due <= 0);

    if (graceAlert) {
      if (overdue && due > 0) {
        graceAlert.classList.remove("hidden");
        graceAlert.innerHTML = `Due ₹${due} • Clear to unlock Pay Later`;
      } else {
        graceAlert.classList.add("hidden");
      }
    }
  };

  updateAccountCreditCardsUI(currentUserRecord);

  const cleanPhone = normalizePhone(phone);

  if (typeof unsubscribeLedgerCustomer === "function")
    unsubscribeLedgerCustomer();
  if (currentUserRecord && currentUserRecord.id) {
    unsubscribeLedgerCustomer = db
      .collection("customers_rows")
      .doc(currentUserRecord.id)
      .onSnapshot((docSnap) => {
        if (!docSnap.exists) return;
        currentUserRecord = { id: docSnap.id, ...docSnap.data() };
        updateAccountCreditCardsUI(currentUserRecord);
      });
  }

  if (typeof unsubscribeLedgerOrders === "function") unsubscribeLedgerOrders();
  unsubscribeLedgerOrders = db
    .collection("orders_rows")
    .onSnapshot((ordersSnap) => {
      const ledgerContainer = document.getElementById("acc-ledger-items");
      if (!ledgerContainer) return;

      let matchingOrders = [];
      ordersSnap.forEach((doc) => {
        const ord = doc.data();
        const oPhone = normalizePhone(ord.phone || ord.guestPhone || "");
        if (oPhone === cleanPhone) {
          matchingOrders.push({ id: doc.id, ...ord });
        }
      });

      matchingOrders.sort(
        (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0),
      );

      if (matchingOrders.length === 0) {
        ledgerContainer.innerHTML = `<p class="text-xs py-2 text-center" style="color:#64748b;">No orders yet.</p>`;
        return;
      }

      ledgerContainer.innerHTML = matchingOrders
        .map((ord) => {
          const status = ord.payment_status || ord.status || "Pending";
          const itemSummary = Array.isArray(ord.items_json)
            ? ord.items_json.map((i) => `${i.qty}× ${i.name}`).join(", ")
            : "";
          return `
                  <div id="ledger-row-${ord.id}" style="background:#ffffff; border:1px solid #e2e8f0;" class="p-3 rounded-xl space-y-1 text-xs mt-2 shadow-sm">
                    <div class="flex justify-between font-bold" style="color:#111827;">
                      <span>🏢 ${ord.buildingName || "Office"}</span>
                      <span style="background:#ecfdf5; color:#059669; border:1px solid #a7f3d0;" class="px-2 py-0.5 rounded-full text-[9.5px] uppercase font-black">${status}</span>
                    </div>
                    ${itemSummary ? `<p style="color:#475569;" class="text-[10.5px] truncate">${itemSummary}</p>` : ""}
                    <p style="color:#581c87;" class="font-black text-[11.5px]">₹${ord.total_amount || 0}</p>
                  </div>`;
        })
        .join("");
    });
}

// 12. QR SCANNER ENGINE
function openQrModal() {
  document.getElementById("qr-modal")?.classList.remove("hidden");
  if (typeof setGlobalModalScrollLock === "function") {
    setGlobalModalScrollLock(true);
  }
  startLiveQrScanner();
}

function closeQrScannerModal() {
  document.getElementById("qr-modal")?.classList.add("hidden");
  if (typeof setGlobalModalScrollLock === "function") {
    setGlobalModalScrollLock(false);
  }
  stopLiveQrScanner();
}

function requestBuildingQrViaWhatsApp() {
  closeQrScannerModal();
  const savedName = localStorage.getItem("tastea_user_name") || "Customer";
  const savedPhone = localStorage.getItem("tastea_user_phone") || "";
  const waMsg = encodeURIComponent(
    `Hello Tastea, please share my Office Building QR Code.\nName: ${savedName}` +
      (savedPhone ? `\nPhone: +91 ${savedPhone}` : ""),
  );
  window.open(`https://wa.me/${ADMIN_WHATSAPP_NUMBER}?text=${waMsg}`, "_blank");
}

async function startLiveQrScanner() {
  const readerEl = document.getElementById("qr-camera-reader");
  const statusEl = document.getElementById("qr-camera-status");
  if (!readerEl) return;

  if (statusEl) {
    statusEl.style.display = "flex";
    statusEl.innerHTML = "📷 Starting camera...";
  }

  await stopLiveQrScanner();

  setTimeout(async () => {
    try {
      readerEl.innerHTML = "";
      html5QrLiveInstance = new Html5Qrcode("qr-camera-reader");
      const config = {
        fps: 10,
        qrbox: { width: 180, height: 180 },
        aspectRatio: 1.0,
      };

      await html5QrLiveInstance.start(
        { facingMode: "environment" },
        config,
        (decodedText) => handleDecodedQrResult(decodedText),
        () => {},
      );

      if (statusEl) statusEl.style.display = "none";
    } catch (err) {
      if (statusEl) {
        statusEl.style.display = "flex";
        statusEl.innerHTML =
          "Camera unavailable.<br>Choose QR from gallery below.";
      }
    }
  }, 200);
}

async function stopLiveQrScanner() {
  if (html5QrLiveInstance) {
    try {
      if (html5QrLiveInstance.isScanning) {
        await html5QrLiveInstance.stop();
      }
      await html5QrLiveInstance.clear();
    } catch (e) {}
    html5QrLiveInstance = null;
  }
}

async function scanQrCodeFromFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  const statusEl = document.getElementById("qr-camera-status");
  if (statusEl) {
    statusEl.style.display = "flex";
    statusEl.innerHTML = "Scanning QR...";
  }

  await stopLiveQrScanner();

  try {
    const fileReader = new Html5Qrcode("reader-hidden-div");
    const decodedText = await fileReader.scanFile(file, true);
    handleDecodedQrResult(decodedText);
  } catch (err) {
    if (statusEl) {
      statusEl.style.display = "flex";
      statusEl.innerHTML = "No QR found. Try another photo.";
    }
  } finally {
    event.target.value = "";
  }
}

async function handleDecodedQrResult(decodedText) {
  await stopLiveQrScanner();

  const cleanedBuilding = extractCleanBuildingName(decodedText);
  if (!isRealBuildingName(cleanedBuilding)) {
    showToast("Invalid Office QR.", "danger");
    return;
  }

  let floorTag = "";
  try {
    if (decodedText.includes("?")) {
      const urlObj = new URL(
        decodedText.startsWith("http")
          ? decodedText
          : "https://tasteasnacks.in/" + decodedText,
      );
      floorTag =
        urlObj.searchParams.get("floor") ||
        urlObj.searchParams.get("tag") ||
        urlObj.searchParams.get("desk") ||
        "";
    }
  } catch (e) {}

  currentBuilding = cleanedBuilding;
  localStorage.setItem("tastea_building", cleanedBuilding);
  localStorage.setItem("tastea_building_raw", cleanedBuilding);
  localStorage.setItem("tastea_qr_permanent_lock", cleanedBuilding);
  localStorage.setItem("tastea_qr_scanned_lock", "true");
  if (floorTag) {
    const cleanFloor = decodeURIComponent(floorTag).trim();
    localStorage.setItem("tastea_user_desk", cleanFloor);
    localStorage.setItem("tastea_floor", cleanFloor);
  }

  const phone = localStorage.getItem("tastea_user_phone");
  if (phone && normalizePhone(phone).length === 10) {
    db.collection("customers_rows")
      .doc(normalizePhone(phone))
      .set({ building_name: cleanedBuilding }, { merge: true })
      .catch(() => {});
  }

  closeQrScannerModal();
  await loadDatabaseOfferPriceList();
  updateHeaderBuildingDisplay(cleanedBuilding);
  refreshBatchSelectorVisuals();
  renderStorefrontSections();
  if (activeMainView === "account") await loadCustomerAccountAndLedger();
  showToast(`Building locked: ${cleanedBuilding}`);
}

// 13. REGULAR CHECKOUT, SLOTS, RAZORPAY & SATURDAY LEDGER PAY LATER
function normalizeStorefrontSlot(slotStr) {
  if (!slotStr) return "";
  const s = String(slotStr).trim().toUpperCase();
  const m = s.match(
    /(\d{1,2}:\d{2})\s*(?:AM|PM)?\s*-\s*(\d{1,2}:\d{2})\s*(AM|PM)/i,
  );
  return m ? `${m[1]} - ${m[2]} ${m[3].toUpperCase()}` : s;
}

function getBuildingScheduledFreeSlot(batchKey) {
  if (
    !isRealBuildingName(currentBuilding) ||
    !isBuildingApprovedAndPriced ||
    !isCurrentBuildingSubEnabled ||
    !Array.isArray(buildingBatches)
  ) {
    return null;
  }

  const targetKey = String(batchKey || "morning").toLowerCase();
  const matchedSubBatch = buildingBatches.find((b) => {
    if (!b || (b.isSubBatch !== true && b.isFreeSubBatch !== true))
      return false;
    const bTitle = String(
      b.batchType || b.title || b.batchName || b.name || b.key || "",
    ).toLowerCase();
    const bSlot = String(
      b.slot || b.deliveryInterval || b.deliveryTime || b.time || "",
    ).toUpperCase();
    if (targetKey === "morning") {
      return (
        bTitle.includes("morn") ||
        bSlot.includes("AM") ||
        bSlot.includes("12:00 PM")
      );
    }
    return (
      bTitle.includes("eve") ||
      (bSlot.includes("PM") && !bSlot.includes("12:00 PM"))
    );
  });

  if (!matchedSubBatch) return null;
  return normalizeStorefrontSlot(
    matchedSubBatch.slot ||
      matchedSubBatch.deliveryInterval ||
      matchedSubBatch.deliveryTime ||
      matchedSubBatch.time ||
      "",
  );
}

function getEffectiveSlotDeliveryCharge(batchKey, selectedInterval) {
  if (!isRealBuildingName(currentBuilding) || !isBuildingApprovedAndPriced)
    return 0;
  const baseBuildingFee = Number(
    currentBuildingDeliveryCharges ||
      localStorage.getItem("tastea_charge") ||
      0,
  );
  const freeSlotForBatch = getBuildingScheduledFreeSlot(batchKey);
  if (
    freeSlotForBatch &&
    selectedInterval &&
    normalizeStorefrontSlot(freeSlotForBatch) ===
      normalizeStorefrontSlot(selectedInterval)
  ) {
    return 0;
  }
  return baseBuildingFee;
}

function closeCheckoutModal() {
  const modal = document.getElementById("checkout-modal");
  if (modal) {
    modal.classList.add("hidden");
    modal.style.display = "none";
  }
  if (typeof setGlobalModalScrollLock === "function") {
    setGlobalModalScrollLock(false);
  }
}
window.closeCheckoutModal = closeCheckoutModal;

window.TasteaCheckoutFlow = {
  getCleanPhone(rawPhone) {
    const ph =
      typeof normalizePhone === "function"
        ? normalizePhone(rawPhone)
        : String(rawPhone || "")
            .replace(/\D/g, "")
            .slice(-10);
    return ph.length === 10 ? ph : "";
  },

  canOpen(showAlert = true) {
    const totalQty = Object.values(cart || {}).reduce(
      (sum, item) => sum + Number(item?.qty || 0),
      0,
    );
    if (totalQty <= 0) {
      if (showAlert && typeof showToast === "function") {
        showToast("Cart is empty.", "danger");
      }
      return false;
    }

    if (typeof evaluateLiveBatchStates === "function") {
      const { states } = evaluateLiveBatchStates();
      if (states?.morning === "closed" && states?.evening === "closed") {
        if (showAlert && typeof showToast === "function") {
          showToast("Kitchen closed today.", "danger");
        }
        return false;
      }
    }

    if (typeof getOpenSlotsForBatch === "function") {
      const { openSlots } = getOpenSlotsForBatch("all");
      if (!Array.isArray(openSlots) || openSlots.length === 0) {
        if (showAlert && typeof showToast === "function") {
          showToast("No delivery slots open right now.", "danger");
        }
        return false;
      }
    }

    return true;
  },

  async settlePendingOrders(rawPhone, paymentId = "") {
    const cleanPh = this.getCleanPhone(rawPhone);
    if (!cleanPh || typeof db === "undefined" || !db) return 0;

    const snap = await db.collection("orders_rows").get();
    const batch = db.batch();
    let count = 0;
    let settledOrdersTotal = 0;
    const settledAt = new Date().toISOString();

    snap.forEach((doc) => {
      const d = doc.data() || {};
      const ordPh = this.getCleanPhone(d.phone || d.guestPhone || "");
      if (ordPh !== cleanPh) return;

      const status = String(d.payment_status || "")
        .trim()
        .toLowerCase();
      const mode = String(d.payment_mode || "")
        .trim()
        .toLowerCase();
      const alreadyPaid =
        status === "paid" || status === "settled" || status === "completed";

      if (
        !alreadyPaid &&
        (mode.includes("later") ||
          status === "pending" ||
          status === "due" ||
          status === "")
      ) {
        batch.update(doc.ref, {
          payment_status: "paid",
          payment_settled: true,
          due_settled_payment_id: paymentId || d.razorpay_payment_id || "",
          settled_at: settledAt,
        });
        settledOrdersTotal += Number(d.total_amount || 0);
        count++;
      }
    });

    if (count > 0) await batch.commit();
    return settledOrdersTotal;
  },

  async syncCustomerAndOrdersAfterPayment({
    phone,
    customerName = "",
    buildingName = "",
    clearedDueAmount = 0,
    paymentId = "",
    setZeroDue = false,
  }) {
    const cleanPh = this.getCleanPhone(phone);
    if (!cleanPh || typeof db === "undefined" || !db) return;

    const nowIso = new Date().toISOString();
    const todayIso = nowIso.slice(0, 10);
    const payload = {
      phone: cleanPh,
      last_order_at: nowIso,
    };
    if (customerName) payload.customer_name = customerName;
    if (buildingName) payload.building_name = buildingName;

    const prevDue = Number(currentUserRecord?.outstanding || 0);
    const paidDueAmt = setZeroDue ? prevDue : Number(clearedDueAmount || 0);

    if (setZeroDue) {
      payload.outstanding = 0;
      payload.last_due_cleared_at = nowIso;
      if (paymentId) payload.last_due_payment_id = paymentId;
    } else if (paidDueAmt > 0) {
      payload.outstanding = Math.max(0, prevDue - paidDueAmt);
      payload.last_due_cleared_at = nowIso;
      if (paymentId) payload.last_due_payment_id = paymentId;
    }

    await db.collection("customers_rows").doc(cleanPh).set(payload, {
      merge: true,
    });

    if (paidDueAmt > 0) {
      const settledOrdersAmt = await this.settlePendingOrders(
        cleanPh,
        paymentId,
      );
      const leftoverCredit = Math.max(0, paidDueAmt - settledOrdersAmt);

      if (leftoverCredit > 0) {
        const entryId = `LED_CR_RZP_${cleanPh}_${Date.now()}`;
        await db
          .collection("subscription_ledger_rows")
          .doc(entryId)
          .set({
            id: entryId,
            subId: cleanPh,
            bill_no: `#CR-${todayIso.replace(/-/g, "")}`,
            customer_name:
              customerName || currentUserRecord?.customer_name || "Customer",
            building_name:
              buildingName || currentUserRecord?.building_name || "Office",
            phone: cleanPh,
            customer_type: currentUserRecord?.customer_type || "hot",
            period: "Online Due Settlement",
            period_range: todayIso,
            payment_date: todayIso,
            entry_kind: "CREDIT",
            event_type: "SETTLED_PAYMENT",
            debit_amount: 0,
            credit_amount: leftoverCredit,
            billed_amount: 0,
            paid_amount: leftoverCredit,
            payment_mode: "Online (Razorpay)",
            utr_ref: paymentId || "",
            notes: `Online Due Paid via Razorpay${paymentId ? ` (${paymentId})` : ""}`,
            created_at: nowIso,
          });
      }
    }

    currentUserRecord = {
      ...(currentUserRecord || {}),
      id: cleanPh,
      ...payload,
    };

    if (typeof loadCustomerAccountAndLedger === "function") {
      await loadCustomerAccountAndLedger();
    }
    if (typeof updateCheckoutSummaryView === "function") {
      updateCheckoutSummaryView();
    }
  },
};

function canOpenRegularCheckoutModal() {
  return window.TasteaCheckoutFlow.canOpen(true);
}

async function settleCustomerPendingOrdersInFirestore(
  rawPhone,
  paymentId = "",
) {
  return window.TasteaCheckoutFlow.settlePendingOrders(rawPhone, paymentId);
}

function bindCheckoutCloseButtons(checkoutModal) {
  if (!checkoutModal) return;
  Array.from(checkoutModal.querySelectorAll("button")).forEach((btn) => {
    if (btn.textContent && btn.textContent.includes("✕")) {
      btn.removeAttribute("onclick");
      btn.onclick = (e) => {
        e.preventDefault();
        closeCheckoutModal();
      };
    }
  });
}

function openCheckoutModal() {
  try {
    if (!window.TasteaCheckoutFlow.canOpen(true)) {
      closeCheckoutModal();
      return;
    }

    const phone = localStorage.getItem("tastea_user_phone");
    if (!phone) {
      localStorage.setItem("tastea_pending_checkout", "hot-menu");
      showToast("Verify your WhatsApp number to checkout.", "danger");
      switchMainAppView("account");
      return;
    }

    if (!isRealBuildingName(currentBuilding) || !isBuildingApprovedAndPriced) {
      showToast("Scan Office QR first.", "danger");
      openQrModal("scan");
      return;
    }

    const cartSubtotal = Object.values(cart).reduce(
      (sum, i) => sum + Number(i.price || 0) * Number(i.qty || 0),
      0,
    );
    const minReq =
      typeof window.getActiveMinCartRequirement === "function"
        ? window.getActiveMinCartRequirement("regular")
        : 0;

    if (cartSubtotal < minReq) {
      showToast(
        `Add ₹${minReq - cartSubtotal} more (Min ₹${minReq})`,
        "danger",
      );
      return;
    }

    if (typeof window.getMissingMandatoryAddonForCart === "function") {
      const missingAddon = window.getMissingMandatoryAddonForCart();
      if (missingAddon) {
        showToast(
          `${missingAddon.parentProd.name} requires an add-on to checkout.`,
          "danger",
        );
        window.openItemAddonPickerModal(missingAddon.parentProd, 0);
        return;
      }
    }

    const { states, nextOpenKey } = evaluateLiveBatchStates();
    if (states[activeBatchFilter] === "closed") {
      activeBatchFilter = nextOpenKey;
      refreshBatchSelectorVisuals();
    }

    const { openSlots } = getOpenSlotsForBatch("all");
    if (!openSlots || openSlots.length === 0) {
      closeCheckoutModal();
      showToast("No delivery slots open right now.", "danger");
      return;
    }

    const savedFloor =
      localStorage.getItem("tastea_floor") ||
      localStorage.getItem("tastea_user_desk") ||
      "";
    const locationLabel = document.getElementById("checkout-location-text");
    if (locationLabel) {
      locationLabel.innerText = savedFloor
        ? `${currentBuilding} (${savedFloor})`
        : currentBuilding;
    }

    checkoutSelectedBatchKey = activeBatchFilter || nextOpenKey || "morning";
    selectedCheckoutSlotPill = "";
    populateCheckoutSlotPills();
    selectCheckoutPaymentFilter("Pay Now");

    const checkoutModal = document.getElementById("checkout-modal");
    if (checkoutModal) {
      checkoutModal.classList.remove("hidden");
      checkoutModal.style.display = "flex";
      if (typeof setGlobalModalScrollLock === "function") {
        setGlobalModalScrollLock(true);
      }
      bindCheckoutCloseButtons(checkoutModal);
    }
  } catch (err) {
    console.error("Checkout open error:", err);
  }
}

(function installUnifiedCheckoutGuardOnce() {
  if (typeof window.openCheckoutModal !== "function") return;
  if (window.__tasteaUnifiedCheckoutGuardInstalled) return;
  window.__tasteaUnifiedCheckoutGuardInstalled = true;

  const baseOpenCheckoutModal = window.openCheckoutModal;
  window.__tasteaBaseOpenCheckoutModal = baseOpenCheckoutModal;

  window.openCheckoutModal = async function (...args) {
    if (!window.TasteaCheckoutFlow.canOpen(true)) {
      closeCheckoutModal();
      return;
    }

    if (typeof checkRoomQrRequiredForCheckout === "function") {
      const needsQr = await checkRoomQrRequiredForCheckout();
      if (needsQr) {
        showToast("ரூம் ஆர்டருக்கு QR கோடை ஸ்கேன் செய்யவும்.", "danger");
        if (typeof openQrModal === "function") openQrModal("scan");
        return;
      }
    }

    const activeBldg = extractCleanBuildingName(
      currentBuilding ||
        localStorage.getItem("tastea_qr_permanent_lock") ||
        localStorage.getItem("tastea_building") ||
        "",
    );

    if (typeof showBigDeliveryConfirmPopup === "function") {
      const savedFloor =
        localStorage.getItem("tastea_floor") ||
        localStorage.getItem("tastea_user_desk") ||
        "";
      const savedArea =
        window.currentBuildingRegisteredArea ||
        localStorage.getItem("tastea_bldg_area") ||
        "";
      const displayTitle = savedFloor
        ? `${activeBldg || "Office Building"} (${savedFloor})`
        : activeBldg || "Office Building";

      const confirmed = await showBigDeliveryConfirmPopup(
        displayTitle,
        savedArea,
      );
      if (!confirmed) return;
    }

    if (!window.TasteaCheckoutFlow.canOpen(true)) {
      closeCheckoutModal();
      return;
    }

    if (isRealBuildingName(activeBldg)) {
      currentBuilding = activeBldg;
      isBuildingApprovedAndPriced = true;
      localStorage.setItem("tastea_building", activeBldg);
    }

    const res = await baseOpenCheckoutModal.apply(this, args);
    const checkoutModal = document.getElementById("checkout-modal");
    if (checkoutModal && !checkoutModal.classList.contains("hidden")) {
      checkoutModal.style.display = "flex";
      bindCheckoutCloseButtons(checkoutModal);
    }
    if (typeof syncCheckoutDeliveryTrustBadge === "function") {
      syncCheckoutDeliveryTrustBadge();
    }
    if (typeof renderPinkDeliveryLocationAlert === "function") {
      renderPinkDeliveryLocationAlert();
    }
    if (typeof ensureCheckoutFloorDeskField === "function") {
      ensureCheckoutFloorDeskField();
    }
    return res;
  };
})();

function populateCheckoutSlotPills() {
  const gridContainer = document.getElementById("checkout-slot-pills-grid");
  if (!gridContainer) return;

  const { allSlots } = getOpenSlotsForBatch(checkoutSelectedBatchKey);
  const freeSlot = getBuildingScheduledFreeSlot(checkoutSelectedBatchKey);
  const flashBanner = document.getElementById(
    "checkout-free-slot-flash-banner",
  );
  const flashText = document.getElementById("checkout-free-slot-flash-text");
  const visibleSlots = allSlots.filter((s) => s.isOpen).slice(0, 6);

  if (visibleSlots.length === 0) {
    closeCheckoutModal();
    if (typeof showToast === "function") {
      showToast("No slots open right now.", "danger");
    }
    return;
  }

  if (flashBanner && flashText) {
    if (freeSlot && visibleSlots.some((s) => s.label === freeSlot)) {
      flashBanner.classList.remove("hidden");
      flashText.innerHTML = `Free slot: <strong>${freeSlot}</strong>`;
    } else {
      flashBanner.classList.add("hidden");
    }
  }

  if (
    selectedCheckoutSlotPill &&
    !visibleSlots.some((s) => s.label === selectedCheckoutSlotPill)
  ) {
    selectedCheckoutSlotPill = "";
  }

  gridContainer.innerHTML = visibleSlots
    .map((slotObj) => {
      const slot = slotObj.label;
      const compactSlot = slot.replace(/\s*-\s*/, "-");
      const isFree =
        freeSlot &&
        normalizeStorefrontSlot(slot) === normalizeStorefrontSlot(freeSlot);
      const isSelected = slot === selectedCheckoutSlotPill;
      const styleAttr = isSelected
        ? isFree
          ? "background:#059669; color:#ffffff; border:2px solid #047857; box-shadow:0 4px 10px rgba(5,150,105,0.25);"
          : "background:#581c87; color:#ffffff; border:2px solid #581c87; box-shadow:0 4px 10px rgba(88,28,135,0.22);"
        : isFree
          ? "background:#ecfdf5; color:#047857; border:1px solid #a7f3d0;"
          : "background:#ffffff; color:#111827; border:1px solid #cbd5e1;";

      return `
        <button type="button" onclick="selectCheckoutSlotPill('${slot}')" style="${styleAttr}" class="py-2 px-1.5 rounded-xl font-extrabold text-[10px] uppercase cursor-pointer transition flex flex-col items-center justify-center gap-0.5">
          <span class="tracking-tighter whitespace-nowrap">${compactSlot}</span>
          ${isFree ? `<span style="font-size:8px; font-weight:900; opacity:0.9;">FREE</span>` : ""}
        </button>`;
    })
    .join("");

  updateCheckoutSummaryView();
}

function selectCheckoutSlotPill(slot) {
  selectedCheckoutSlotPill = slot;
  populateCheckoutSlotPills();
}

window.removeCheckoutItemCompletely = function (id) {
  delete cart[id];
  updateCartUI();
  renderStorefrontSections();
  if (Object.keys(cart).length === 0) {
    closeCheckoutModal();
  } else {
    updateCheckoutSummaryView();
  }
};

window.selectedCheckoutPaymentMode =
  window.selectedCheckoutPaymentMode || "Pay Now";

window.selectCheckoutPaymentFilter = function (mode) {
  const cleanMode =
    String(mode || "").trim() === "Pay Later" ? "Pay Later" : "Pay Now";
  selectedCheckoutPaymentMode = cleanMode;
  window.selectedCheckoutPaymentMode = cleanMode;

  const payNowBtn = document.getElementById("filter-pay-now-btn");
  const payLaterBtn = document.getElementById("filter-pay-later-btn");
  const actionBox = document.getElementById("checkout-action-buttons");
  if (actionBox) actionBox.setAttribute("data-payment-mode", cleanMode);

  if (cleanMode === "Pay Now") {
    if (payNowBtn) {
      payNowBtn.style.cssText =
        "background:#581c87; color:#ffffff; border:1.5px solid #581c87; box-shadow:0 4px 10px rgba(88,28,135,0.2);";
    }
    if (payLaterBtn) {
      payLaterBtn.style.cssText =
        "background:#ffffff; color:#475569; border:1.5px solid #cbd5e1;";
    }
  } else {
    if (payLaterBtn) {
      payLaterBtn.style.cssText =
        "background:#581c87; color:#ffffff; border:1.5px solid #581c87; box-shadow:0 4px 10px rgba(88,28,135,0.2);";
    }
    if (payNowBtn) {
      payNowBtn.style.cssText =
        "background:#ffffff; color:#475569; border:1.5px solid #cbd5e1;";
    }
  }

  if (typeof updateCheckoutSummaryView === "function") {
    updateCheckoutSummaryView();
  }
  if (typeof syncRegularCheckoutCtaLabel === "function") {
    syncRegularCheckoutCtaLabel();
  }
};

window.submitConfirmedOrderDirect = async function () {
  const actionBox = document.getElementById("checkout-action-buttons");
  const domMode = actionBox?.getAttribute("data-payment-mode");
  const finalMode =
    domMode ||
    window.selectedCheckoutPaymentMode ||
    selectedCheckoutPaymentMode ||
    "Pay Now";
  if (typeof submitOrderToFirestore === "function") {
    await submitOrderToFirestore(finalMode);
  }
};

function syncRegularCheckoutCtaLabel() {
  const ctaTextEl = document.getElementById("confirm-main-cta-text");
  if (!ctaTextEl) return;

  if (selectedCheckoutPaymentMode === "Pay Later") {
    ctaTextEl.textContent = "CONFIRM & PAY LATER";
    return;
  }

  let subtotal = 0;
  Object.values(cart || {}).forEach((i) => {
    subtotal += Number(i.price || 0) * Number(i.qty || 0);
  });
  const selectedInterval = selectedCheckoutSlotPill || "09:00 - 09:30 AM";
  const campPerk =
    typeof getActiveCampaignDiscount === "function"
      ? getActiveCampaignDiscount(subtotal)
      : { discount: 0, freeDelivery: false };
  const baseDeliveryFee = getEffectiveSlotDeliveryCharge(
    checkoutSelectedBatchKey,
    selectedInterval,
  );
  const deliveryFee = campPerk.freeDelivery ? 0 : baseDeliveryFee;
  const cartTotal = Math.max(
    0,
    subtotal + deliveryFee - Number(campPerk.discount || 0),
  );
  const dueAmount = Number(currentUserRecord?.outstanding || 0);
  const totalPayable = cartTotal + dueAmount;

  ctaTextEl.textContent = `PAY ₹${totalPayable.toLocaleString("en-IN")} & ORDER`;
}

function updateCheckoutSummaryView() {
  const selectedInterval = selectedCheckoutSlotPill || "09:00 - 09:30 AM";

  let subtotal = 0;
  let totalQty = 0;
  let itemsHtml = "";

  Object.entries(cart).forEach(([id, i]) => {
    subtotal += i.price * i.qty;
    totalQty += i.qty;

    const matchedProd = allProductsCache.find(
      (p) => String(p.id) === String(id),
    );
    const imgUrl =
      matchedProd?.image ||
      matchedProd?.image_url ||
      "https://cdn-icons-png.flaticon.com/512/3076/3076137.png";

    itemsHtml += `
            <div style="background:#ffffff; border:1px solid #e2e8f0;" class="flex items-center justify-between gap-2.5 p-2.5 rounded-xl text-xs">
              <div class="flex items-center gap-2.5 min-w-0">
                <img src="${imgUrl}" alt="${i.name}" style="border:1px solid #e2e8f0;" class="w-9 h-9 rounded-lg object-cover flex-shrink-0" onerror="this.src='https://cdn-icons-png.flaticon.com/512/3076/3076137.png'" />
                <div class="min-w-0">
                  <p style="color:#111827;" class="font-extrabold truncate">${i.name}</p>
                  <span style="color:#64748b;" class="text-[10px] font-semibold">×${i.qty}</span>
                </div>
              </div>
              <div class="flex items-center gap-2 flex-shrink-0">
                <strong style="color:#111827;" class="font-black">₹${i.price * i.qty}</strong>
                <button type="button" onclick="removeCheckoutItemCompletely('${id}')" title="Remove" style="background:#fdf2f8; border:1px solid #fbcfe8; color:#db2777;" class="w-7 h-7 rounded-lg text-xs cursor-pointer flex items-center justify-center transition active:scale-95">
                  <i class="fa-solid fa-trash-can"></i>
                </button>
              </div>
            </div>`;
  });

  const itemsListEl = document.getElementById("checkout-items-list");
  if (itemsListEl) {
    itemsListEl.innerHTML =
      itemsHtml ||
      `<p class="text-center text-xs py-2" style="color:#64748b;">Cart empty</p>`;
  }

  const countBadge = document.getElementById("summary-item-count-badge");
  if (countBadge) countBadge.innerText = `${totalQty} Items`;

  const campPerk =
    typeof getActiveCampaignDiscount === "function"
      ? getActiveCampaignDiscount(subtotal)
      : { discount: 0, freeDelivery: false };
  const baseDeliveryFee = getEffectiveSlotDeliveryCharge(
    checkoutSelectedBatchKey,
    selectedInterval,
  );
  const deliveryFee = campPerk.freeDelivery ? 0 : baseDeliveryFee;
  const cartTotal = Math.max(
    0,
    subtotal + deliveryFee - Number(campPerk.discount || 0),
  );

  const creditLimit = Number(
    currentUserRecord?.credit_limit ??
      currentUserRecord?.custom_credit_limit ??
      0,
  );
  const rawDue = Number(currentUserRecord?.outstanding || 0);
  const actualPendingDue =
    creditLimit > 0 && rawDue === creditLimit ? 0 : Math.max(0, rawDue);

  const isPayLater =
    (window.selectedCheckoutPaymentMode || selectedCheckoutPaymentMode) ===
    "Pay Later";
  const displayPayAmount = isPayLater
    ? cartTotal
    : cartTotal + actualPendingDue;
  const availLimit = Math.max(0, creditLimit - actualPendingDue);

  const billingDateStr =
    currentUserRecord?.next_billing_date ||
    currentUserRecord?.credit_billing_day ||
    "Saturday";

  let breakupHtml = `
          <div class="flex justify-between text-xs">
            <span style="color:#475569; font-weight:700;">Food Total</span>
            <span style="color:#111827; font-weight:800;">₹${subtotal}</span>
          </div>
          <div class="flex justify-between text-xs">
            <span style="color:#64748b; font-weight:600;">Delivery</span>
            <span style="${deliveryFee === 0 ? "color:#059669; font-weight:800;" : "color:#475569; font-weight:700;"}">
              ${deliveryFee === 0 ? "FREE" : "₹" + deliveryFee}
            </span>
          </div>
          <div style="border-top:1px solid #e2e8f0;" class="flex justify-between items-baseline font-black pt-1.5">
            <span style="color:#111827; font-size:13px;">${isPayLater ? "Credit Bill Amount" : "Pay Now"}</span>
            <span style="color:#581c87; font-size:18px;">₹${displayPayAmount}</span>
          </div>`;

  if (!isPayLater && actualPendingDue > 0) {
    breakupHtml += `
            <div style="color:#db2777;" class="flex justify-between font-bold pt-0.5 text-[11px]">
              <span>Includes pending due</span>
              <span>₹${actualPendingDue}</span>
            </div>`;
  }

  if (creditLimit > 0) {
    breakupHtml += `
            <div style="color:#059669;" class="flex justify-between font-bold pt-1 text-[10.5px]">
              <span>Credit Limit: ₹${creditLimit} (Avail: ₹${availLimit})</span>
              <span>Bill Day: ${billingDateStr}</span>
            </div>`;
  }

  const limitBar = document.getElementById("checkout-avail-limit-bar");
  const limitVal = document.getElementById("checkout-avail-limit-val");
  if (limitBar && limitVal) {
    if (creditLimit > 0) {
      limitBar.classList.remove("hidden");
      limitVal.innerText = `₹${availLimit} • Due: ${billingDateStr}`;
    } else {
      limitBar.classList.add("hidden");
    }
  }

  const breakupBox = document.getElementById("checkout-breakup-details");
  if (breakupBox) breakupBox.innerHTML = breakupHtml;

  syncRegularCheckoutCtaLabel();
}

async function submitOrderToFirestore(mode) {
  const actionBox = document.getElementById("checkout-action-buttons");
  const resolvedMode =
    mode ||
    actionBox?.getAttribute("data-payment-mode") ||
    window.selectedCheckoutPaymentMode ||
    selectedCheckoutPaymentMode ||
    "Pay Now";

  try {
    if (!window.TasteaCheckoutFlow?.canOpen(true)) {
      closeCheckoutModal();
      return;
    }

    if (!isRealBuildingName(currentBuilding) || !isBuildingApprovedAndPriced) {
      showToast("Building not approved yet.", "danger");
      return;
    }

    const phone = localStorage.getItem("tastea_user_phone");
    const guestName = localStorage.getItem("tastea_user_name") || "Guest User";
    const itemsArr = Object.entries(cart).map(([id, item]) => ({
      id,
      name: item.name,
      price: item.price,
      qty: item.qty,
    }));

    if (itemsArr.length === 0) {
      showToast("Cart empty.", "danger");
      return;
    }

    const subtotal = itemsArr.reduce((sum, i) => sum + i.price * i.qty, 0);
    const minReq =
      typeof window.getActiveMinCartRequirement === "function"
        ? window.getActiveMinCartRequirement("regular")
        : 0;
    if (subtotal < minReq) {
      const diff = minReq - subtotal;
      showToast(`Add ₹${diff} more (Min ₹${minReq})`, "danger");
      return;
    }

    if (typeof window.getMissingMandatoryAddonForCart === "function") {
      const missingAddon = window.getMissingMandatoryAddonForCart();
      if (missingAddon) {
        closeCheckoutModal();
        showToast(
          `${missingAddon.parentProd.name} requires an add-on to place order.`,
          "danger",
        );
        window.openItemAddonPickerModal(missingAddon.parentProd, 0);
        return;
      }
    }

    if (!selectedCheckoutSlotPill) {
      showToast("Select a delivery slot.", "danger");
      const slotGrid = document.getElementById("checkout-slot-pills-grid");
      if (slotGrid) {
        slotGrid.scrollIntoView({ behavior: "smooth", block: "center" });
        slotGrid.classList.add("highlight-target-item");
        setTimeout(
          () => slotGrid.classList.remove("highlight-target-item"),
          2500,
        );
      }
      return;
    }

    const selectedInterval = selectedCheckoutSlotPill || "09:00 - 09:30 AM";
    const campPerk =
      typeof getActiveCampaignDiscount === "function"
        ? getActiveCampaignDiscount(subtotal)
        : { discount: 0, freeDelivery: false };
    const baseDeliveryFee = getEffectiveSlotDeliveryCharge(
      checkoutSelectedBatchKey,
      selectedInterval,
    );
    const deliveryFee = campPerk.freeDelivery ? 0 : baseDeliveryFee;
    const cartTotal = Math.max(
      0,
      subtotal + deliveryFee - Number(campPerk.discount || 0),
    );

    const rawDue = Number(currentUserRecord?.outstanding || 0);
    const creditLimit = Number(
      currentUserRecord?.credit_limit ??
        currentUserRecord?.custom_credit_limit ??
        0,
    );
    const dueAmount =
      creditLimit > 0 &&
      rawDue === creditLimit &&
      !currentUserRecord?.last_order_at
        ? 0
        : Math.max(0, rawDue);

    if (resolvedMode === "Pay Now") {
      const totalPayable = cartTotal + dueAmount;
      triggerRazorpayCheckout(
        guestName,
        phone,
        itemsArr,
        totalPayable,
        deliveryFee,
        dueAmount,
      );
    } else if (resolvedMode === "Pay Later") {
      const availableCredit = Math.max(0, creditLimit - dueAmount);

      if (creditLimit <= 0) {
        selectCheckoutPaymentFilter("Pay Now");
        showToast("No credit limit available. Please use Pay Now.", "danger");
        return;
      }

      if (dueAmount > 0 && isSaturdayBillingOverdue(currentUserRecord)) {
        showToast(`Due ₹${dueAmount} • Clear to unlock Pay Later`, "danger");
        return;
      }

      if (cartTotal > availableCredit) {
        showToast(
          `Available credit ₹${availableCredit} is lower than total.`,
          "danger",
        );
        return;
      }

      const cleanPh = window.TasteaCheckoutFlow.getCleanPhone(
        phone || currentUserRecord?.phone || currentUserRecord?.id || "",
      );
      const newOutstanding = dueAmount + cartTotal;

      await saveConfirmedOrder(
        guestName,
        cleanPh || phone,
        itemsArr,
        cartTotal,
        deliveryFee,
        "Pay Later",
        "Pending",
        "",
        0,
      );

      if (cleanPh) {
        await db.collection("customers_rows").doc(cleanPh).set(
          {
            phone: cleanPh,
            outstanding: newOutstanding,
            last_order_at: new Date().toISOString(),
          },
          { merge: true },
        );
        currentUserRecord = {
          ...(currentUserRecord || {}),
          id: cleanPh,
          phone: cleanPh,
          outstanding: newOutstanding,
        };
        if (typeof loadCustomerAccountAndLedger === "function") {
          await loadCustomerAccountAndLedger();
        }
      }
    }
  } catch (error) {
    console.error("Firestore order submission error:", error);
    showToast("Order failed. Check network.", "danger");
  }
}

async function triggerRazorpayCheckout(
  guestName,
  phone,
  itemsArr,
  totalPaidAmount,
  deliveryFee,
  clearedDueAmount,
) {
  const numericAmount = Number(totalPaidAmount || 0);
  const amountPaise = Math.round(numericAmount * 100);

  if (!Number.isFinite(numericAmount) || amountPaise < 100) {
    if (typeof showToast === "function") {
      showToast("Invalid payment amount (min ₹1).", "danger");
    }
    return;
  }

  if (typeof Razorpay !== "function") {
    if (typeof showToast === "function") {
      showToast("Payment gateway not loaded. Refresh page.", "danger");
    }
    return;
  }

  const cleanPh = window.TasteaCheckoutFlow.getCleanPhone(phone);
  const batchLabel =
    checkoutSelectedBatchKey === "evening" ? "EVENING BATCH" : "MORNING BATCH";
  const deliverySlot = selectedCheckoutSlotPill || "09:00 - 09:30 AM";
  const savedFloor =
    localStorage.getItem("tastea_floor") ||
    localStorage.getItem("tastea_user_desk") ||
    "Office Desk";

  let orderDocId = "";
  try {
    const docRef = await db.collection("orders_rows").add({
      buildingName: currentBuilding,
      floorBlock: savedFloor,
      batch_name: batchLabel,
      deliveryTime: deliverySlot,
      slotTime: deliverySlot,
      guestName,
      phone: cleanPh || phone,
      items_json: itemsArr,
      total_amount: numericAmount,
      delivery_charges: Number(deliveryFee || 0),
      payment_mode: "Online (Razorpay)",
      payment_status: "Initiated",
      payment_settled: false,
      cleared_due: Number(clearedDueAmount || 0),
      order_mode: "scheduled",
      created_at: new Date().toISOString(),
    });
    orderDocId = docRef.id;
  } catch (err) {
    if (typeof showToast === "function") {
      showToast("Could not initialize order. Check network.", "danger");
    }
    return;
  }

  const options = {
    key: "rzp_live_U6w8oiDzKHXhO1",
    amount: amountPaise,
    currency: "INR",
    name: "Tastea Office Delivery",
    description: "Office Order",
    notes: {
      order_id: orderDocId,
      phone: cleanPh || "",
      cleared_due: String(clearedDueAmount || 0),
      payment_type: "order",
    },
    handler: async function (response) {
      const payId = response?.razorpay_payment_id || "";
      try {
        await db.collection("orders_rows").doc(orderDocId).set(
          {
            payment_status: "paid",
            payment_settled: true,
            razorpay_payment_id: payId,
            settled_at: new Date().toISOString(),
          },
          { merge: true },
        );

        if (cleanPh) {
          await window.TasteaCheckoutFlow.syncCustomerAndOrdersAfterPayment({
            phone: cleanPh,
            customerName: guestName || "Customer",
            buildingName: currentBuilding || "Office",
            clearedDueAmount,
            paymentId: payId,
            setZeroDue: false,
          });
        }

        const itemsSummary = (itemsArr || [])
          .map((i) => `${i.qty}x ${i.name}`)
          .join(", ");
        sendStorefrontOrderNtfy(
          `New Order Rs.${numericAmount} - ${currentBuilding}`,
          `${guestName} (${cleanPh}) | ${itemsSummary} | Slot: ${deliverySlot} | Online (Razorpay)`,
        );

        cart = {};
        updateCartUI();
        renderStorefrontSections();
        closeCheckoutModal();
        showToast("Order placed!");
      } catch (e) {
        cart = {};
        updateCartUI();
        closeCheckoutModal();
        showToast("Payment received! Syncing order...");
      }
    },
    prefill: { name: guestName, contact: cleanPh || phone },
    theme: { color: "#581c87" },
  };

  try {
    const rzp = new Razorpay(options);
    rzp.on("payment.failed", async function (response) {
      const errDesc =
        response?.error?.description ||
        response?.error?.reason ||
        "Payment failed";
      if (orderDocId && typeof db !== "undefined" && db) {
        try {
          await db.collection("orders_rows").doc(orderDocId).set(
            {
              payment_status: "failed",
              payment_settled: false,
              payment_error: errDesc,
              failed_at: new Date().toISOString(),
            },
            { merge: true },
          );
        } catch (dbErr) {}
      }
      if (typeof showToast === "function") {
        showToast("Payment failed: " + errDesc, "danger");
      }
    });
    rzp.open();
  } catch (err) {
    if (orderDocId && typeof db !== "undefined" && db) {
      try {
        await db
          .collection("orders_rows")
          .doc(orderDocId)
          .set(
            {
              payment_status: "failed",
              payment_settled: false,
              payment_error: err?.message || "Could not launch payment",
              failed_at: new Date().toISOString(),
            },
            { merge: true },
          );
      } catch (dbErr) {}
    }
    if (typeof showToast === "function") {
      showToast("Could not launch payment.", "danger");
    }
  }
}
async function sendStorefrontOrderNtfy(title, bodyText) {
  try {
    let topic = localStorage.getItem("tastea_ntfy_topic_cache") || "";
    if (!topic && typeof db !== "undefined" && db) {
      const doc = await db.collection("settings").doc("ntfy_config").get();
      if (doc.exists && doc.data()?.topic) {
        topic = String(doc.data().topic).trim();
        localStorage.setItem("tastea_ntfy_topic_cache", topic);
      }
    }
    if (!topic) return;
    const cleanTopic = topic.replace(/^https?:\/\/ntfy\.sh\//i, "").trim();
    if (!cleanTopic) return;

    await fetch(`https://ntfy.sh/${encodeURIComponent(cleanTopic)}`, {
      method: "POST",
      headers: {
        Title: String(title || "New Tastea Order").replace(/[^\x20-\x7E]/g, ""),
        Priority: "high",
        Tags: "shopping_cart,bell",
      },
      body: String(bodyText || "New order received!"),
    });
  } catch (e) {}
}
window.sendStorefrontOrderNtfy = sendStorefrontOrderNtfy;

window.payAccountOutstandingDueOnline = function () {
  const dueAmount = Number(currentUserRecord?.outstanding || 0);
  if (dueAmount <= 0) {
    showToast("No pending due.");
    return;
  }
  const guestName = localStorage.getItem("tastea_user_name") || "Customer";
  const cleanPh = window.TasteaCheckoutFlow.getCleanPhone(
    localStorage.getItem("tastea_user_phone") ||
      currentUserRecord?.phone ||
      currentUserRecord?.id ||
      "",
  );
  if (!cleanPh) {
    showToast("Phone number missing.", "danger");
    return;
  }

  const options = {
    key: "rzp_live_U6w8oiDzKHXhO1",
    amount: Math.round(dueAmount * 100),
    currency: "INR",
    name: "Tastea Due Settlement",
    description: `Clear Due (₹${dueAmount})`,
    notes: {
      phone: cleanPh,
      cleared_due: String(dueAmount),
      payment_type: "due_settlement",
    },
    handler: async function (response) {
      await window.TasteaCheckoutFlow.syncCustomerAndOrdersAfterPayment({
        phone: cleanPh,
        customerName: guestName,
        buildingName: currentBuilding || "",
        paymentId: response?.razorpay_payment_id || "",
        setZeroDue: true,
      });
      showToast(`₹${dueAmount} due cleared.`);
    },
    prefill: { name: guestName, contact: cleanPh },
    theme: { color: "#581c87" },
  };
  const rzp = new Razorpay(options);
  rzp.on("payment.failed", function (response) {
    showToast(
      "Payment failed: " + (response?.error?.description || "Try again"),
      "danger",
    );
  });
  rzp.open();
};
async function saveConfirmedOrder(
  guestName,
  phone,
  itemsArr,
  grandTotal,
  deliveryFee,
  paymentMode,
  paymentStatus,
  paymentId = "",
  clearedDueAmount = 0,
) {
  try {
    const batchLabel =
      checkoutSelectedBatchKey === "evening"
        ? "EVENING BATCH"
        : "MORNING BATCH";
    const deliverySlot = selectedCheckoutSlotPill || "09:00 - 09:30 AM";
    const savedFloor =
      localStorage.getItem("tastea_floor") ||
      localStorage.getItem("tastea_user_desk") ||
      "Office Desk";
    const cleanPh = window.TasteaCheckoutFlow.getCleanPhone(phone);

    await db.collection("orders_rows").add({
      buildingName: currentBuilding,
      floorBlock: savedFloor,
      batch_name: batchLabel,
      deliveryTime: deliverySlot,
      slotTime: deliverySlot,
      guestName,
      phone: cleanPh || phone,
      items_json: itemsArr,
      total_amount: grandTotal,
      delivery_charges: deliveryFee,
      payment_mode: paymentMode,
      payment_status: paymentStatus,
      razorpay_payment_id: paymentId,
      cleared_due: clearedDueAmount,
      order_mode: "scheduled",
      created_at: new Date().toISOString(),
    });

    if (cleanPh) {
      await window.TasteaCheckoutFlow.syncCustomerAndOrdersAfterPayment({
        phone: cleanPh,
        customerName: guestName || "Customer",
        buildingName: currentBuilding || "Office",
        clearedDueAmount,
        paymentId,
        setZeroDue: false,
      });
    }

    const itemsSummary = (itemsArr || [])
      .map((i) => `${i.qty}x ${i.name}`)
      .join(", ");
    sendStorefrontOrderNtfy(
      `New Order Rs.${grandTotal} - ${currentBuilding}`,
      `${guestName} (${cleanPh}) | ${itemsSummary} | Slot: ${deliverySlot} | ${paymentMode}`,
    );

    cart = {};
    updateCartUI();
    renderStorefrontSections();
    closeCheckoutModal();
    showToast("Order placed!");
  } catch (e) {
    showToast("Failed to save order.", "danger");
  }
}

// ============================================================================
// CUSTOMER FLOOR / DESK REGISTRATION & PINK DELIVERY LOCATION ALERT
// ============================================================================
function renderPinkDeliveryLocationAlert() {
  const savedFloor =
    localStorage.getItem("tastea_floor") ||
    localStorage.getItem("tastea_user_desk") ||
    "";
  const bldgTitle = currentBuilding || "Office Building";
  const fullLocation = savedFloor ? `${bldgTitle} • ${savedFloor}` : bldgTitle;

  const trustBadge = document.getElementById("checkout-delivery-trust-badge");
  if (trustBadge) {
    trustBadge.style.cssText =
      "background:linear-gradient(135deg,#fdf2f8 0%,#fce7f3 100%); border:2px solid #ec4899; border-radius:16px; padding:11px 13px; box-shadow:0 4px 12px rgba(236,72,153,0.16);";
    trustBadge.innerHTML = `
      <div style="display:flex; align-items:flex-start; gap:9px;">
        <div style="font-size:18px; line-height:1.1; flex-shrink:0;">📍</div>
        <div style="min-width:0; flex:1;">
          <div style="font-size:9.5px; font-weight:900; text-transform:uppercase; letter-spacing:0.6px; color:#be185d;">
            DELIVERY ONLY TO THIS LOCATION
          </div>
          <div style="font-size:13px; font-weight:900; color:#831843; margin-top:2px; word-break:break-word;">
            ${fullLocation}
          </div>
          <div style="font-size:10px; font-weight:700; color:#9d174d; margin-top:2px;">
            உங்கள் ஆர்டர் இந்த பில்டிங்கிற்கு மட்டுமே டெலிவரி செய்யப்படும்.
          </div>
        </div>
      </div>
    `;
  }

  const locationLabel = document.getElementById("checkout-location-text");
  if (locationLabel) {
    locationLabel.innerText = fullLocation;
    locationLabel.style.color = "#be185d";
    locationLabel.style.fontWeight = "900";
  }
}
window.renderPinkDeliveryLocationAlert = renderPinkDeliveryLocationAlert;

window.saveCustomerFloorOrDesk = function (val) {
  const cleanFloor = String(val || "").trim();
  if (cleanFloor) {
    localStorage.setItem("tastea_floor", cleanFloor);
    localStorage.setItem("tastea_user_desk", cleanFloor);
  } else {
    localStorage.removeItem("tastea_floor");
    localStorage.removeItem("tastea_user_desk");
  }
  if (typeof syncCheckoutDeliveryTrustBadge === "function") {
    syncCheckoutDeliveryTrustBadge();
  }
  renderPinkDeliveryLocationAlert();
};

function ensureCheckoutFloorDeskField() {
  const trustBadge = document.getElementById("checkout-delivery-trust-badge");
  if (!trustBadge || !trustBadge.parentElement) return;

  let box = document.getElementById("tastea-checkout-floor-desk-box");
  if (!box) {
    box = document.createElement("div");
    box.id = "tastea-checkout-floor-desk-box";
    box.style.cssText =
      "background:#ffffff; border:1.5px solid #fbcfe8; border-radius:16px; padding:10px 12px; margin-top:8px;";
    box.innerHTML = `
      <label for="tastea-floor-desk-input" style="display:block; font-size:10px; font-weight:900; text-transform:uppercase; color:#be185d; margin-bottom:5px;">
        Floor / Desk / Room (Optional — Saved for Next Orders)
      </label>
      <input
        type="text"
        id="tastea-floor-desk-input"
        placeholder="e.g. 2nd Floor, Accounts Desk, Room 104"
        oninput="saveCustomerFloorOrDesk(this.value)"
        style="width:100%; padding:9px 12px; border-radius:12px; border:1.5px solid #f9a8d4; font-size:12px; font-weight:700; color:#111827; outline:none;"
      />
    `;
    trustBadge.parentElement.insertBefore(box, trustBadge.nextSibling);
  }

  const inp = document.getElementById("tastea-floor-desk-input");
  const savedFloor =
    localStorage.getItem("tastea_floor") ||
    localStorage.getItem("tastea_user_desk") ||
    "";
  if (inp && document.activeElement !== inp) {
    inp.value = savedFloor;
  }
}
window.shareOfficeReferralOnWhatsApp = function () {
  const userName = (
    currentUserRecord?.customer_name ||
    localStorage.getItem("tastea_user_name") ||
    "Friend"
  ).trim();
  const userBldg = isRealBuildingName(currentBuilding)
    ? currentBuilding
    : "Office";

  const firstName = userName.split(/\s+/)[0];
  const cleanBldg = userBldg.replace(/\s+/g, "+");
  const onboardLink = `https://wa.me/${ADMIN_WHATSAPP_NUMBER}?text=Hi+Tastea+(Via+${encodeURIComponent(firstName)}+-+${cleanBldg})`;

  const forwardMsg =
    `வணக்கம்! ☕\n` +
    `${userBldg}-ல நாங்க *Tastea* சூடான டீ & ஸ்நாக்ஸ் ஆர்டர் பண்ணி சாப்பிடுறோம், டேஸ்ட் சூப்பரா இருக்கு!\n\n` +
    `உங்க ஆபீஸுக்கும் டெய்லி டீ / ஸ்நாக்ஸ் வேணும்னா கீழ இருக்குற லிங்கை கிளிக் பண்ணுங்க (என் பேரைச் சொன்னா முதல் டெலிவரி ஃப்ரீ / ஸ்பெஷல் ஆஃபர் கிடைக்கும்):\n` +
    `👉 ${onboardLink}\n\n` +
    `🌐 மெனு பார்க்க: https://www.tasteasnacks.in`;

  window.open(
    `https://api.whatsapp.com/send?text=${encodeURIComponent(forwardMsg)}`,
    "_blank",
  );
};
window.openQuickHelplineWhatsApp = function () {
  const userName = (
    currentUserRecord?.customer_name ||
    localStorage.getItem("tastea_user_name") ||
    "Customer"
  ).trim();
  const userBldg = isRealBuildingName(currentBuilding)
    ? currentBuilding
    : "Office";

  const msg =
    `வணக்கம் Tastea! ☕\n` +
    `பெயர்: ${userName}\n` +
    `ஆபீஸ் / பில்டிங்: ${userBldg}\n` +
    `எனக்கு ஒரு உதவி / ஆர்டர் விவரம் தேவை.`;

  const targetNum =
    typeof ADMIN_WHATSAPP_NUMBER !== "undefined" && ADMIN_WHATSAPP_NUMBER
      ? String(ADMIN_WHATSAPP_NUMBER).replace(/\D/g, "")
      : "918754991879";

  window.open(
    `https://api.whatsapp.com/send?phone=${targetNum}&text=${encodeURIComponent(msg)}`,
    "_blank",
  );
};

function ensureAccountQuickHelplineCard() {
  const existing = document.getElementById("account-quick-helpline-box");
  if (existing) existing.remove();

  const viewAccount = document.getElementById("view-account");
  if (!viewAccount) return;

  const card = document.createElement("div");
  card.id = "account-quick-helpline-box";
  card.style.cssText =
    "background: linear-gradient(135deg, #f0fdf4 0%, #eff6ff 100%); border: 1.5px solid rgba(16, 185, 129, 0.35); margin-top: 12px;";
  card.className =
    "p-3.5 rounded-2xl flex justify-between items-center gap-2 shadow-sm";
  card.innerHTML = `
    <div>
      <p class="text-[11px] font-black" style="color: #065f46">
        📞 Quick Helpline
      </p>
      <p class="text-[10px] text-slate-600">
        ஆர்டர் உதவி அல்லது ஆபீஸ் பல்க் ஆர்டருக்கு உடனே தொடர்பு கொள்ளுங்கள்
      </p>
    </div>
    <div class="flex items-center gap-1.5 flex-shrink-0">
      <a
        href="tel:+918754991879"
        class="px-2.5 py-2 rounded-xl text-[10px] font-black uppercase bg-blue-600 text-white flex items-center gap-1"
      >
        <i class="fa-solid fa-phone text-[10px]"></i> Call
      </a>
      <button
        type="button"
        onclick="openQuickHelplineWhatsApp()"
        class="px-2.5 py-2 rounded-xl text-[10px] font-black uppercase bg-emerald-600 text-white flex items-center gap-1 cursor-pointer"
      >
        <i class="fa-brands fa-whatsapp text-xs"></i> Chat
      </button>
    </div>
  `;

  viewAccount.appendChild(card);
}

document.addEventListener("DOMContentLoaded", () => {
  ensureAccountQuickHelplineCard();
  setTimeout(ensureAccountQuickHelplineCard, 600);
});
setTimeout(ensureAccountQuickHelplineCard, 1200);
