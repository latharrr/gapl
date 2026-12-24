import { test } from "node:test";
import assert from "node:assert/strict";
import { serializeTimestamps, toDate, toIso } from "../src/lib/timestamps.ts";
import { EMAIL_WINDOW_MS, formatResetTime, nextEmailWindow, readEmailWindow } from "../src/lib/email-window.ts";

const ISO = "2026-12-24T05:00:00.000Z";
const timestamp = { toDate: () => new Date(ISO) };

test("Timestamps, Dates and strings all read as the same moment; junk reads as null", () => {
  for (const value of [timestamp, new Date(ISO), ISO, Date.parse(ISO)]) assert.equal(toIso(value), ISO);
  for (const value of [undefined, null, "", "soon", {}]) assert.equal(toDate(value), null);
});

test("serialising converts nested Timestamps and leaves the rest alone", () => {
  const doc = { createdAt: timestamp, n: 0, none: null, list: [{ at: timestamp }, "x"] };
  assert.deepEqual(serializeTimestamps(doc), { createdAt: ISO, n: 0, none: null, list: [{ at: ISO }, "x"] });
});

test("three sends fill the window, and it reopens after eight hours", () => {
  const start = Date.parse(ISO);
  let user = {};
  for (let i = 0; i < 3; i++) {
    const window = readEmailWindow(user, "cv", start + i);
    assert.equal(window.blocked, false);
    user = { ...user, ...nextEmailWindow(window, "cv", start + i) };
  }
  const full = readEmailWindow(user, "cv", start + 10);
  assert.equal(full.blocked, true);
  assert.equal(full.resetAt.getTime(), start + EMAIL_WINDOW_MS);
  assert.equal(readEmailWindow(user, "summary", start + 10).blocked, false);
  const reopened = readEmailWindow(user, "cv", start + EMAIL_WINDOW_MS);
  assert.equal(reopened.blocked, false);
  assert.deepEqual(nextEmailWindow(reopened, "cv", 5), { cvEmailWindowCount: 1, cvEmailWindowStart: 5 });
});

test("the reset time is printed in Indian time wherever the server runs", () => {
  assert.match(formatResetTime(new Date(ISO)), /^10:30 am IST$/i);
});
