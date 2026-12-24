import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { WEBHOOK_FAILURE_ACTION } from "@/lib/alerts-calculator";
import { getAdminDb } from "@/lib/firebase-admin";
import { Webhook } from "svix";

export const runtime = "nodejs";

// Resend webhook event payload (svix-verified). `data` is always present on
// Resend email events; everything else is optional to tolerate unknown events.
interface ResendWebhookData {
  email_id?: string;
  id?: string;
  subject?: string;
  to?: string | string[];
  click?: unknown;
}

interface ResendWebhookPayload {
  id?: string;
  type: string;
  created_at?: string;
  data: ResendWebhookData;
}

// Svix signs with `svix-*` headers; the Standard Webhooks spelling is `webhook-*`. Accept either.
function signatureHeader(req: NextRequest, name: "id" | "timestamp" | "signature"): string {
  return req.headers.get(`svix-${name}`) || req.headers.get(`webhook-${name}`) || "";
}

/** Counted in one audit entry per hour, so a flood of bad requests can't flood the log. Read by computeAlerts. */
async function recordRefusal() {
  const timestamp = new Date().toISOString();
  await getAdminDb().collection("audit_logs").doc(`${WEBHOOK_FAILURE_ACTION}-${timestamp.slice(0, 13)}`).set(
    {
      timestamp,
      adminId: "system",
      adminEmail: "system",
      adminRole: "system",
      action: WEBHOOK_FAILURE_ACTION,
      details: "Resend webhook signature did not match RESEND_WEBHOOK_SECRET.",
      count: FieldValue.increment(1),
    },
    { merge: true }
  );
}

export async function POST(req: NextRequest) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  const payloadText = await req.text();

  let payload: ResendWebhookPayload;
  
  // 1. Signature Verification
  if (secret) {
    const svixId = signatureHeader(req, "id");
    const svixTimestamp = signatureHeader(req, "timestamp");
    const svixSignature = signatureHeader(req, "signature");

    if (!svixId || !svixTimestamp || !svixSignature) {
      return NextResponse.json({ error: "Missing SVIX webhook headers." }, { status: 400 });
    }

    try {
      const wh = new Webhook(secret);
      payload = wh.verify(payloadText, {
        "svix-id": svixId,
        "svix-timestamp": svixTimestamp,
        "svix-signature": svixSignature,
      }) as ResendWebhookPayload;
    } catch (err: unknown) {
      console.error("Webhook signature verification failed:", err instanceof Error ? err.message : err);
      await recordRefusal().catch((e) => console.error("Could not record the refused webhook:", e));
      return NextResponse.json({ error: "Webhook verification failed." }, { status: 400 });
    }
  } else if (process.env.NODE_ENV === "production") {
    // Unsigned events could forge bounces and complaints; refuse them in production.
    console.error("RESEND_WEBHOOK_SECRET is not configured; rejecting unsigned Resend webhook.");
    return NextResponse.json({ error: "Webhook is not configured." }, { status: 503 });
  } else {
    // Development fallback
    console.warn("RESEND_WEBHOOK_SECRET is not configured. Webhook signature check was skipped.");
    try {
      payload = JSON.parse(payloadText);
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
  }

  // Set once this delivery is claimed, so a failure below can hand it back for Resend's retry.
  let claimedEvent: FirebaseFirestore.DocumentReference | null = null;

  try {
    const eventType = payload.type; // e.g. email.sent, email.delivered, email.opened, email.clicked, email.bounced
    const emailData = payload.data;
    const resendEmailId = emailData.email_id || emailData.id;

    if (!resendEmailId) {
      return NextResponse.json({ error: "Missing email_id in payload." }, { status: 400 });
    }

    const db = getAdminDb();

    // 1.5. Idempotency check using webhook_events collection. create() is atomic:
    // two concurrent deliveries of the same event cannot both pass, unlike get()+set().
    const svixId = signatureHeader(req, "id") || payload.id || `evt-${resendEmailId}-${eventType}`;
    const webhookEventRef = db.collection("webhook_events").doc(svixId);

    try {
      await webhookEventRef.create({
        eventId: svixId,
        type: eventType,
        receivedAt: new Date().toISOString(),
      });
      claimedEvent = webhookEventRef;
    } catch (err: unknown) {
      // Firestore ALREADY_EXISTS (gRPC code 6) means this delivery was already processed.
      if ((err as { code?: number })?.code === 6) {
        console.log(`Duplicate webhook event ignored: ${svixId}`);
        return NextResponse.json({ success: true, duplicated: true });
      }
      throw err;
    }

    // Map Resend events to email_messages statuses and email_events types. Unknown
    // types (e.g. email.delivery_delayed) are acknowledged but ignored: they must not
    // reset a message's status or write a bogus email_sent log.
    const EVENT_MAP: Record<string, { status: string; logType: string }> = {
      "email.sent": { status: "sent", logType: "email_sent" },
      "email.delivered": { status: "delivered", logType: "email_delivered" },
      "email.opened": { status: "opened", logType: "email_opened" },
      "email.clicked": { status: "clicked", logType: "email_clicked" },
      "email.bounced": { status: "bounced", logType: "email_bounced" },
      "email.complained": { status: "complained", logType: "email_complained" },
      "email.failed": { status: "failed", logType: "email_failed" },
    };
    if (eventType.includes("unsubscribe")) {
      EVENT_MAP[eventType] = { status: "unsubscribed", logType: "email_unsubscribed" };
    }
    const mapped = EVENT_MAP[eventType];
    if (!mapped) {
      return NextResponse.json({ success: true, ignored: eventType });
    }
    const { status: newStatus, logType } = mapped;
    
    // 2. Query email_messages to locate matching sent record
    const messagesRef = db.collection("email_messages");
    const qSnap = await messagesRef.where("resendEmailId", "==", resendEmailId).limit(1).get();

    if (qSnap.empty) {
      console.warn(`Webhook received for untracked Resend email ID: ${resendEmailId}`);
      return NextResponse.json({ success: true, message: "Webhook received but untracked." });
    }

    const msgDoc = qSnap.docs[0];
    const msgData = msgDoc.data() ?? {};
    const messageId = msgDoc.id;
    const campaignId = msgData.campaignId || "unknown_campaign";
    const userId = msgData.userId || "anonymous";

    const timestamp = payload.created_at || new Date().toISOString();
    
    // 3. Update Email Message Document. Events can arrive out of order, so a status
    // only advances forward (sent < delivered < opened < clicked); a late "delivered"
    // must never overwrite an "opened". Terminal states always apply.
    const STATUS_RANK: Record<string, number> = { sent: 1, delivered: 2, opened: 3, clicked: 4 };
    const TERMINAL_STATUSES = new Set(["bounced", "complained", "failed", "unsubscribed"]);
    const currentStatus = typeof msgData.status === "string" ? msgData.status : "";
    const isRegression =
      !TERMINAL_STATUSES.has(newStatus) &&
      (STATUS_RANK[newStatus] ?? 0) <= (STATUS_RANK[currentStatus] ?? 0);

    const updatePayload: Record<string, string> = {
      updatedAt: timestamp,
    };
    if (!isRegression) {
      updatePayload.status = newStatus;
    }

    if (eventType === "email.delivered") {
      updatePayload.deliveredAt = timestamp;
    } else if (eventType === "email.opened") {
      updatePayload.openedAt = msgData.openedAt || timestamp;
    } else if (eventType === "email.clicked") {
      updatePayload.clickedAt = msgData.clickedAt || timestamp;
    }

    await msgDoc.ref.update(updatePayload);

    // 4. Create Transaction Log in email_events
    const eventRef = db.collection("email_events").doc();
    await eventRef.set({
      id: eventRef.id,
      emailId: messageId,
      userId,
      type: logType,
      timestamp,
      metadata: {
        eventType,
        subject: emailData.subject || "none",
        to: emailData.to || [],
        clickDetails: emailData.click || null, // Contains click destination if Resend opens/clicks tracking is enabled
      },
    });

    // 5. Add to global analytics_events for Funnel tracking
    await db.collection("analytics_events").add({
      event: logType,
      campaignId,
      emailId: messageId,
      userId,
      timestamp,
    });

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.error("Error processing Resend Webhook:", err);
    // Otherwise the retry would be dropped as a duplicate and the event lost.
    await claimedEvent?.delete().catch((e) => console.error("Could not release webhook event:", e));
    return NextResponse.json({ error: "Failed to process webhook." }, { status: 500 });
  }
}
