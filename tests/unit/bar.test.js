import { test } from "node:test";
import assert from "node:assert/strict";
import { colourAt, luminance } from "../../src/scripts/bar.js";

test("luminance runs from black to white and reads short colours", () => {
  assert.equal(luminance("#000000"), 0);
  assert.ok(Math.abs(luminance("#fff") - 1) < 1e-9);
  assert.ok(luminance("#1c1a17") < 0.3 && luminance("#ffbc54") > 0.3);
});
test("colourAt takes the innermost zone under the line", () => {
  const zones = [
    { top: -100, bottom: 900, colour: "#ffffff" },
    { top: 0, bottom: 300, colour: "#f2dadd" },
    { top: 300, bottom: 900, colour: "#ffbc54" },
  ];
  assert.equal(colourAt(zones, 32), "#f2dadd");
  assert.equal(colourAt(zones, 300), "#ffbc54");
});
test("colourAt falls back to white between zones", () => {
  assert.equal(colourAt([{ top: 100, bottom: 200, colour: "#1c1a17" }], 32), "#ffffff");
});
