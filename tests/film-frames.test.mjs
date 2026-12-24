import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeWindow, loadOrder, nearestFrame } from "../src/lib/film-frames.ts";

test("every frame is fetched once, coarse frames first", () => {
  const order = loadOrder(172);
  assert.deepEqual(order.slice(0, 3), [0, 8, 16]);
  assert.deepEqual([...order].sort((a, b) => a - b), Array.from({ length: 172 }, (_, i) => i));
});

test("a slow link fetches a quarter of the frames", () => {
  const order = loadOrder(172, 4);
  assert.equal(order.length, 43);
  assert.ok(order.every((i) => i % 4 === 0));
});

test("a missing frame falls back to its closest neighbour", () => {
  const have = new Set([0, 8, 16]);
  assert.equal(nearestFrame(11, 20, (i) => have.has(i)), 8);
  assert.equal(nearestFrame(13, 20, (i) => have.has(i)), 16);
  assert.equal(nearestFrame(5, 20, () => false), -1);
});

test("the decode window leads the scroll and stays inside the film", () => {
  assert.deepEqual(decodeWindow(10, 1, 20, 3, 1), [10, 11, 9, 12, 13]);
  assert.deepEqual(decodeWindow(10, -1, 20, 3, 1), [10, 9, 11, 8, 7]);
  assert.deepEqual(decodeWindow(0, -1, 20, 3, 1), [0, 1]);
});
