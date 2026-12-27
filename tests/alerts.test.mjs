import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateAlerts } from "../src/lib/alerts-calculator.ts";

const NOW = Date.parse("2026-12-24T12:00:00Z");
const DAY = 86_400_000;
const none = { messages: [], payments: [], reports: [], aiCalls: [], webhookFailures: 0 };
const stamp = (daysAgo) => ({ toDate: () => new Date(NOW - daysAgo * DAY) }); // a Firestore Timestamp
const ids = (inputs) => evaluateAlerts({ ...none, ...inputs }, NOW).map((a) => a.id);
const times = (n, doc) => Array.from({ length: n }, () => doc);

test("no data raises nothing", () => assert.deepEqual(ids({}), []));

test("a conversion drop is seen when dates are Firestore Timestamps", () => {
  const reports = [...times(10, { createdAt: stamp(5) }), ...times(10, { createdAt: stamp(1) })];
  const before = times(4, { status: "captured", createdAt: stamp(5) });
  const [alert] = evaluateAlerts({ ...none, reports, payments: [...before, { status: "captured", createdAt: stamp(1) }] }, NOW);
  assert.equal(alert.id, "payment_conversion_drop");
  assert.equal(alert.metric, "10.0%");
  assert.deepEqual(alert.reference, { label: "Previous 7 days", value: "40.0%" });
  assert.deepEqual(ids({ reports, payments: [...before, ...times(4, { status: "captured", createdAt: stamp(1) })] }), []);
});

test("a quiet couple of days with no reports does not read as a conversion drop", () => {
  // Two payments and three reports in the 7 days before, then nothing at all.
  const payments = [...times(2, { status: "captured", createdAt: stamp(5) })];
  const reports = [...times(3, { createdAt: stamp(5) })];
  assert.deepEqual(ids({ payments, reports }), []);
  // The same drop with a real sample on both sides still fires.
  const busy = [...times(10, { createdAt: stamp(5) }), ...times(10, { createdAt: stamp(1) })];
  assert.deepEqual(ids({ payments: times(4, { status: "captured", createdAt: stamp(5) }), reports: busy }), [
    "payment_conversion_drop",
  ]);
});

test("bounces, complaints and AI failures compare with their limits", () => {
  const messages = [...times(90, { status: "sent" }), ...times(6, { status: "bounced" }), ...times(4, { status: "complained" })];
  assert.deepEqual(ids({ messages }), ["bounce_rate_high", "spam_complaints_high"]);
  assert.deepEqual(ids({ aiCalls: [...times(9, { status: "success" }), { status: "error" }] }), ["report_generation_failed"]);
});

test("old send failures and small campaigns are ignored", () => {
  const failed = (daysAgo) => ({ status: "failed", sentAt: new Date(NOW - daysAgo * DAY).toISOString() });
  assert.deepEqual(ids({ messages: [failed(20)] }), []);
  // A single failed hand-off is a bad address, not an outage.
  assert.deepEqual(ids({ messages: [failed(1)] }), []);
  assert.deepEqual(ids({ messages: [failed(1), failed(2), failed(3)] }), ["resend_delivery_failures"]);
  assert.deepEqual(ids({ messages: times(4, { status: "delivered", campaignId: "x" }) }), []);
  assert.deepEqual(ids({ messages: times(5, { status: "delivered", campaignId: "x" }) }), ["open_rate_low_x"]);
});

test("refused webhooks are reported", () => assert.deepEqual(ids({ webhookFailures: 3 }), ["webhook_failures_detected"]));
