const crypto = require("crypto");
const admin = require("firebase-admin");

// Razorpay Signature சரிபார்க்க Raw Body தேவை
export const config = {
  api: {
    bodyParser: false,
  },
};

function getDb() {
  if (!admin.apps.length) {
    const serviceAccount = JSON.parse(
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
    );
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
  }
  return admin.firestore();
}

async function getRawBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const rawBody = await getRawBody(req);
    const signature = req.headers["x-razorpay-signature"];
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

    if (!signature || !webhookSecret) {
      return res.status(400).json({ error: "Missing signature or secret" });
    }

    // 1. Razorpay Signature சரிபார்ப்பு
    const expectedSignature = crypto
      .createHmac("sha256", webhookSecret)
      .update(rawBody)
      .digest("hex");

    if (expectedSignature !== signature) {
      return res.status(400).json({ error: "Invalid signature" });
    }

    const event = JSON.parse(rawBody.toString("utf8"));

    // 2. payment.captured நிகழ்வை மட்டும் செயலாக்குகிறது
    if (event.event !== "payment.captured") {
      return res.status(200).json({ status: "ignored" });
    }

    const payment = event.payload?.payment?.entity || {};
    const paymentId = payment.id || "";
    const notes = payment.notes || {};
    const orderDocId = String(notes.order_id || "").trim();
    const cleanPh = String(notes.phone || "")
      .replace(/\D/g, "")
      .slice(-10);
    const clearedDue = Number(notes.cleared_due || 0);
    const paymentType = String(notes.payment_type || "order");

    const db = getDb();
    const nowIso = new Date().toISOString();

    // 3. ஆர்டரை Paid என அப்டேட் செய்கிறது (Duplicate தடுப்புடன்)
    if (orderDocId) {
      const ordRef = db.collection("orders_rows").doc(orderDocId);
      const ordSnap = await ordRef.get();
      if (ordSnap.exists && ordSnap.data()?.payment_settled !== true) {
        await ordRef.set(
          {
            payment_status: "paid",
            payment_mode: "Online (Razorpay)",
            payment_settled: true,
            razorpay_payment_id: paymentId,
            settled_at: nowIso,
            verified_by_webhook: true,
          },
          { merge: true },
        );
      }
    }

    // 4. பழைய டியூ (Due) கட்டியிருந்தால் Customer & Pending Orders-ஐ Sync செய்கிறது
    if (
      cleanPh.length === 10 &&
      (clearedDue > 0 || paymentType === "due_settlement")
    ) {
      const custRef = db.collection("customers_rows").doc(cleanPh);
      const custSnap = await custRef.get();

      if (custSnap.exists) {
        const custData = custSnap.data() || {};
        // இதே paymentId ஏற்கனவே process ஆகியிருந்தால் மீண்டும் கழிக்காது
        if (custData.last_due_payment_id !== paymentId) {
          const prevDue = Number(custData.outstanding || 0);
          const nextDue =
            paymentType === "due_settlement"
              ? 0
              : Math.max(0, prevDue - clearedDue);

          await custRef.set(
            {
              outstanding: nextDue,
              last_due_cleared_at: nowIso,
              last_due_payment_id: paymentId,
              updated_at: nowIso,
            },
            { merge: true },
          );

          // அந்த போன் நம்பரின் Pending ஆர்டர்களையும் Paid ஆக்குகிறது
          const pendingSnap = await db
            .collection("orders_rows")
            .where("phone", "==", cleanPh)
            .get();

          const batch = db.batch();
          let updateCount = 0;
          pendingSnap.forEach((doc) => {
            const d = doc.data() || {};
            const st = String(d.payment_status || "").toLowerCase();
            if (st !== "paid" && st !== "settled" && st !== "completed") {
              batch.update(doc.ref, {
                payment_status: "paid",
                payment_settled: true,
                due_settled_payment_id: paymentId,
                settled_at: nowIso,
              });
              updateCount++;
            }
          });
          if (updateCount > 0) await batch.commit();
        }
      }
    }

    return res.status(200).json({ status: "ok", paymentId });
  } catch (err) {
    console.error("Webhook error:", err);
    return res.status(500).json({ error: "Internal Server Error" });
  }
}
