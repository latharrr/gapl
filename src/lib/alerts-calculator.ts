import type { Firestore } from "firebase-admin/firestore";
import { toDate } from "./timestamps.ts";

const DAY = 24 * 60 * 60 * 1000;

export interface Alert {
  id: string;
  type: "danger" | "warning";
  title: string;
  message: string;
  metric: string;
  /** What the metric is judged against: the limit it crossed, or the earlier period. */
  reference: { label: string; value: string };
}

type Doc = Record<string, unknown>;

export interface AlertInputs {
  /** Email messages from the last 30 days. */
  messages: Doc[];
  /** Payments and reports from the last 9 days. */
  payments: Doc[];
  reports: Doc[];
  /** AI calls from the last 7 days. */
  aiCalls: Doc[];
  /** Resend webhooks refused in the last 7 days. */
  webhookFailures: number;
}

export const WEBHOOK_FAILURE_ACTION = "webhook_verification_failed";

const DELIVERED = new Set(["delivered", "opened", "clicked"]);
const OPENED = new Set(["opened", "clicked"]);

const percent = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);
const withStatus = (docs: Doc[], status: string) => docs.filter((d) => d.status === status).length;

function countBetween(docs: Doc[], from: number, to: number) {
  return docs.filter((d) => {
    const at = toDate(d.createdAt)?.getTime();
    return at !== undefined && at >= from && at < to;
  }).length;
}

export function evaluateAlerts(inputs: AlertInputs, now = Date.now()): Alert[] {
  const { messages, payments, reports, aiCalls, webhookFailures } = inputs;
  const alerts: Alert[] = [];
  const limit = (value: string) => ({ label: "Limit", value });

  const bounceRate = percent(withStatus(messages, "bounced"), messages.length);
  if (bounceRate > 5) {
    alerts.push({
      id: "bounce_rate_high",
      type: "danger",
      title: "High Bounce Rate Detected",
      message: `${bounceRate.toFixed(1)}% of email sent in the last 30 days bounced (limit: 5%). Inbox providers may start blocking the domain.`,
      metric: `${bounceRate.toFixed(1)}%`,
      reference: limit("5%"),
    });
  }

  const complaintRate = percent(withStatus(messages, "complained"), messages.length);
  if (complaintRate > 1) {
    alerts.push({
      id: "spam_complaints_high",
      type: "danger",
      title: "Critical Spam Complaints Spike",
      message: `${complaintRate.toFixed(1)}% of email sent in the last 30 days was marked as spam (limit: 1%). Yahoo and Google may quarantine outbound mail.`,
      metric: `${complaintRate.toFixed(1)}%`,
      reference: limit("1%"),
    });
  }

  // Payments per report: the last 2 days against the 7 days before them.
  const captured = payments.filter((p) => p.status === "captured");
  const split = now - 2 * DAY;
  const conversion = (from: number, to: number) => percent(countBetween(captured, from, to), countBetween(reports, from, to));
  const recentReports = countBetween(reports, split, now + DAY);
  const earlierReports = countBetween(reports, now - 9 * DAY, split);
  const recentConversion = conversion(split, now + DAY);
  const earlierConversion = conversion(now - 9 * DAY, split);
  // A quiet couple of days has no reports, so the ratio reads as 0% and paged him
  // twice over a weekend. Both windows need a real sample before this can fire.
  const minReports = 5;
  if (
    earlierConversion > 0 &&
    recentReports >= minReports &&
    earlierReports >= minReports &&
    recentConversion <= earlierConversion * 0.5
  ) {
    alerts.push({
      id: "payment_conversion_drop",
      type: "danger",
      title: "Payment Conversion Dropped 50%+",
      message: `Conversion fell to ${recentConversion.toFixed(1)}% in the last 2 days, from ${earlierConversion.toFixed(1)}% in the 7 days before. Check the checkout and the payment gateway.`,
      metric: `${recentConversion.toFixed(1)}%`,
      reference: { label: "Previous 7 days", value: `${earlierConversion.toFixed(1)}%` },
    });
  }

  const aiFailureRate = percent(withStatus(aiCalls, "error"), aiCalls.length);
  if (aiFailureRate > 5) {
    alerts.push({
      id: "report_generation_failed",
      type: "warning",
      title: "Report Generation Failures Spike",
      message: `${aiFailureRate.toFixed(1)}% of AI calls failed in the last 7 days (limit: 5%). Check the AI logs for the error.`,
      metric: `${aiFailureRate.toFixed(1)}%`,
      reference: limit("5%"),
    });
  }

  const campaigns = new Map<string, { delivered: number; opened: number }>();
  for (const message of messages) {
    const status = String(message.status);
    if (!DELIVERED.has(status)) continue;
    const id = String(message.campaignId || "unknown_campaign");
    const stats = campaigns.get(id) ?? { delivered: 0, opened: 0 };
    stats.delivered += 1;
    if (OPENED.has(status)) stats.opened += 1;
    campaigns.set(id, stats);
  }
  for (const [id, stats] of campaigns) {
    const openRate = percent(stats.opened, stats.delivered);
    if (stats.delivered < 5 || openRate >= 20) continue;
    alerts.push({
      id: `open_rate_low_${id}`,
      type: "warning",
      title: `Low Open Rate: ${id.replace(/_/g, " ")}`,
      message: `Campaign "${id}" was opened by ${openRate.toFixed(1)}% of recipients in the last 30 days (target: 20%). Check deliverability and the subject line.`,
      metric: `${openRate.toFixed(1)}%`,
      reference: { label: "Target", value: "20%" },
    });
  }

  if (webhookFailures > 0) {
    alerts.push({
      id: "webhook_failures_detected",
      type: "danger",
      title: "Webhook Verification Failures Detected",
      message: `${webhookFailures} Resend webhooks failed signature checks in the last 7 days. Check RESEND_WEBHOOK_SECRET.`,
      metric: `${webhookFailures} Errors`,
      reference: limit("0"),
    });
  }

  const sendFailures = messages.filter((m) => m.status === "failed" && (toDate(m.sentAt)?.getTime() ?? 0) >= now - 7 * DAY).length;
  // One bad address is not an outage; a pattern is.
  const sendFailureLimit = 3;
  if (sendFailures >= sendFailureLimit) {
    alerts.push({
      id: "resend_delivery_failures",
      type: "danger",
      title: "Resend SDK Transmission Failures",
      message: `${sendFailures} emails could not be handed to Resend in the last 7 days (limit: ${sendFailureLimit}). Check the API key and the Resend status page.`,
      metric: `${sendFailures} Failures`,
      reference: limit(String(sendFailureLimit)),
    });
  }

  return alerts;
}

export async function computeAlerts(db: Firestore): Promise<Alert[]> {
  const now = Date.now();
  const since = (days: number) => new Date(now - days * DAY);
  const [messages, payments, reports, aiCalls, refusals] = await Promise.all([
    db.collection("email_messages").where("sentAt", ">=", since(30).toISOString()).select("status", "campaignId", "sentAt").get(),
    db.collection("payments").where("createdAt", ">=", since(9)).select("status", "createdAt").get(),
    db.collection("reports").where("createdAt", ">=", since(9)).select("createdAt").get(),
    db.collection("ai_calls").where("timestamp", ">=", since(7).toISOString()).select("status").get(),
    db.collection("audit_logs").where("action", "==", WEBHOOK_FAILURE_ACTION).get(),
  ]);
  const data = (snap: FirebaseFirestore.QuerySnapshot): Doc[] => snap.docs.map((d) => d.data());

  const webhookFailures = data(refusals)
    .filter((d) => (toDate(d.timestamp)?.getTime() ?? 0) >= since(7).getTime())
    .reduce((sum, d) => sum + (Number(d.count) || 1), 0);

  return evaluateAlerts(
    { messages: data(messages), payments: data(payments), reports: data(reports), aiCalls: data(aiCalls), webhookFailures },
    now
  );
}
