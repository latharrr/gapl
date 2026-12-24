import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// [data-rise] elements are revealed inside RiseScope only. Pages that render those
// components without it (/pricing) must not hide them.

test("the data-rise hiding rule only applies inside a RiseScope, and not under reduced motion", () => {
  const css = read("src/app/globals.css");
  assert.match(css, /prefers-reduced-motion: no-preference\) \{\s*\.js \.rise-scope \[data-rise\]:not\(\[data-risen\]\) \{ opacity: 0; \}/);
  assert.doesNotMatch(css, /\.js \[data-rise\]/);
  assert.equal(css.match(/\[data-rise\][^{]*\{ opacity: 0/g).length, 1);
});

test("RiseScope marks its content as the reveal scope", () => {
  assert.match(read("src/components/motion/RiseScope.tsx"), /className="rise-scope"/);
});
