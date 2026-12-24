import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runAttempts } from "../src/lib/ai-attempts.ts";

const limits = { totalMs: 270_000, perAttemptMs: 150_000, minAttemptMs: 10_000 };

/** A clock that only moves when an attempt "uses" time. */
function fakeClock() {
  let time = 0;
  return { now: () => time, spend: (ms) => { time += ms; } };
}

test("the first good answer wins and nothing else runs", async () => {
  const tried = [];
  const result = await runAttempts(["a", "b"], async (c) => { tried.push(c); return `${c}!`; }, limits);
  assert.equal(result, "a!");
  assert.deepEqual(tried, ["a"]);
});

test("a rejected answer moves on to the next model", async () => {
  const failures = [];
  const result = await runAttempts(
    ["a", "b"],
    async (c) => { if (c === "a") throw new Error("malformed"); return c; },
    limits,
    (c, err) => failures.push([c, err.message]),
  );
  assert.equal(result, "b");
  assert.deepEqual(failures, [["a", "malformed"]]);
});

test("models that all time out stop inside the total limit", async () => {
  const clock = fakeClock();
  const allowed = [];
  await assert.rejects(
    runAttempts(["a", "b", "c", "d"], async (c, ms) => { allowed.push(ms); clock.spend(ms); throw new Error(`${c} timed out`); }, limits, () => {}, clock.now),
    /b timed out/,
  );
  assert.deepEqual(allowed, [150_000, 120_000]);
  assert.ok(clock.now() <= limits.totalMs);
});

test("the default limit leaves the credit routes time to refund before the platform stops them", () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  const total = Number(read("src/lib/ai-gateway.ts").match(/DEFAULT_TIMEOUT_MS = ([\d_]+)/)[1].replaceAll("_", ""));
  for (const route of ["analyze", "cv-builder", "tailor"]) {
    const max = Number(read(`src/app/api/${route}/route.ts`).match(/maxDuration = (\d+)/)[1]);
    assert.ok(total <= (max - 20) * 1000, route);
  }
});
