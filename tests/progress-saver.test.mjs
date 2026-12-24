import { test } from "node:test";
import assert from "node:assert/strict";
import { createProgressSaver } from "../src/lib/progress-saver.ts";

const settle = () => new Promise((resolve) => setImmediate(resolve));

function setup(save) {
  const shown = [];
  const errors = [];
  const saver = createProgressSaver(save, (tasks) => shown.push([...tasks]), (err) => errors.push(err.message));
  return { saver, shown, errors };
}

test("nothing is saved before the stored progress has loaded", async () => {
  const saves = [];
  const { saver } = setup(async (tasks) => { saves.push(tasks); });
  assert.equal(saver.toggle("1-a"), null);
  await settle();
  assert.deepEqual(saves, []);
});

test("quick taps save one at a time and end on the newest set", async () => {
  const saves = [];
  const release = [];
  const { saver } = setup((tasks) => { saves.push(tasks); return new Promise((resolve) => release.push(resolve)); });
  saver.load(["1-a"]);
  saver.toggle("1-b");
  saver.toggle("1-c");
  saver.toggle("1-a");
  assert.deepEqual(saves, [["1-a", "1-b"]]);
  release.shift()();
  await settle();
  assert.deepEqual(saves[1], ["1-b", "1-c"]);
  release.shift()();
  await settle();
  assert.equal(saves.length, 2);
});

test("a failed save shows the last saved progress again, and the next tap can retry", async () => {
  let fail = true;
  const saves = [];
  const { saver, shown, errors } = setup(async (tasks) => { if (fail) throw new Error("offline"); saves.push(tasks); });
  saver.load(["1-a"]);
  saver.toggle("1-b");
  await settle();
  assert.deepEqual(shown.at(-1), ["1-a"]);
  assert.deepEqual(errors, ["offline"]);
  fail = false;
  saver.toggle("1-b");
  await settle();
  assert.deepEqual(saves, [["1-a", "1-b"]]);
});
