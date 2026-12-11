import { test } from "node:test";
import assert from "node:assert/strict";
import { activeIndex, formatCount, countAt } from "../../src/scripts/lib.js";

test("activeIndex picks the last section above the reading line", () => {
  assert.equal(activeIndex([-900, -100, 700], 800, false), 1);
});
test("activeIndex falls back to the first section at the top", () => {
  assert.equal(activeIndex([0, 900], 800, false), 0);
});
test("activeIndex picks the last section at the bottom of the page", () => {
  assert.equal(activeIndex([-2000, -900, 600], 800, true), 2);
});
test("formatCount adds separators and the plus sign only when finished", () => {
  assert.equal(formatCount(5299, 10000), "5,299");
  assert.equal(formatCount(10000, 10000), "10,000+");
});
test("countAt starts at zero, ends on the target and clamps", () => {
  assert.equal(countAt(0, 10000), 0);
  assert.equal(countAt(1, 10000), 10000);
  assert.equal(countAt(4, 10000), 10000);
});
