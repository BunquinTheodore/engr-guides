import { test } from "node:test";
import assert from "node:assert/strict";
import { LOOP, STEPS, layersAt, stepAt } from "../../src/scripts/making-steps.js";

test("stepAt walks through the steps in order and starts over", () => {
  assert.deepEqual(stepAt(0), { index: 0, share: 0 });
  assert.equal(stepAt(STEPS[0].seconds).index, 1);
  assert.equal(stepAt(LOOP - 0.01).index, STEPS.length - 1);
  assert.equal(stepAt(LOOP + 0.5).index, 0);
});
test("layersAt starts empty, never goes back and finishes every layer", () => {
  assert.deepEqual(layersAt(0, 18), { full: 0, part: 0 });
  let before = 0;
  for (let i = 0; i <= 200; i += 1) {
    const { full, part } = layersAt(i / 200, 18);
    assert.ok(part >= 0 && part <= 1);
    assert.ok(full + part >= before - 1e-9, `went back at ${i}`);
    before = full + part;
  }
  assert.deepEqual(layersAt(1, 18), { full: 18, part: 0 });
});
