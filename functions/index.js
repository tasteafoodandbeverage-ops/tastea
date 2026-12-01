const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const admin = require("firebase-admin");

if (!admin.apps.length) {
  admin.initializeApp();
}

const NTFY_TOPIC = "tastea-orders-suresh99"; // Exact topic name from your phone

async function sendNtfyOrderAlert(title, body, priority = "urgent") {
  const res = await fetch(`https://ntfy.sh/${NTFY_TOPIC}`, {
    method: "POST",
    body: body,
    headers: {
      Title: title,
      Priority: priority,
      Tags: "rotating_light",
      Click: "https://www.tasteasnacks.in/admin.html",
      Actions:
        "view, Open Admin, https://www.tasteasnacks.in/admin.html, clear=true",
    },
  });

  if (!res.ok) {
    throw new Error(`ntfy failed: ${res.status} ${await res.text()}`);
  }
}

exports.notifyAdminOnNewOrder = onDocumentCreated(
  "orders_rows/{orderId}",
  async (event) => {
    const order = event.data?.data() || {};
    const building =
      order.buildingName || order.building_name || order.building || "Office";
    const amount = order.total_amount || order.total || order.amount || "0";
    const customer = order.customer_name || order.name || "";

    const body = `${building} • ₹${amount}${customer ? ` (${customer})` : ""}\nபுதிய ஆர்டர் வந்துள்ளது — உடனே செக் செய்யவும்!`;

    await sendNtfyOrderAlert("Tastea: New Order!", body);
  },
);

exports.notifyAdminOnNewPartyOrder = onDocumentCreated(
  "party_orders_rows/{orderId}",
  async (event) => {
    const order = event.data?.data() || {};
    const building =
      order.buildingName ||
      order.building_name ||
      order.location ||
      "Party Order";
    const amount = order.total_amount || order.total || order.budget || "0";

    const body = `🎉 Party Order: ${building} • ₹${amount}\nஉடனே Admin Panel-ல் செக் செய்யவும்!`;

    await sendNtfyOrderAlert("Tastea: New Party Order!", body);
  },
);
