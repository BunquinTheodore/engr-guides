import { test } from "node:test";
import assert from "node:assert/strict";
import { cutout, inkMask } from "../../scripts/pixels.mjs";

const white = [255, 255, 255, 255];
const black = [0, 0, 0, 255];
const image = (rows) => ({ data: Buffer.from(rows.flat(2)), width: rows[0].length, height: rows.length });
const isWhite = (r, g, b) => r > 200 && g > 200 && b > 200;
const alphas = ({ data }) => Array.from(data).filter((_, i) => i % 4 === 3);

test("cutout clears the edge background but keeps enclosed light pixels", () => {
  const w = white;
  const k = black;
  const source = image([
    [w, w, w, w, w],
    [w, k, k, k, w],
    [w, k, w, k, w],
    [w, k, k, k, w],
    [w, w, w, w, w],
  ]);
  const result = cutout(source, isWhite);
  assert.equal(alphas(result)[0], 0);
  assert.equal(alphas(result)[12], 255);
  assert.equal(source.data[3], 255, "input is not mutated");
});
test("inkMask turns strength into clamped alpha on black", () => {
  const result = inkMask(image([[black, white]]), (r) => (255 - r) * 2);
  assert.deepEqual(alphas(result), [255, 0]);
});

import { largestBlob, shaveFringe } from "../../scripts/pixels.mjs";

const clear = [0, 0, 0, 0];

test("largestBlob keeps the biggest connected shape and drops loose specks", () => {
  const k = black;
  const c = clear;
  const source = image([
    [k, k, c, c, k],
    [k, k, c, c, c],
  ]);
  const result = largestBlob(source);
  assert.deepEqual(alphas(result), [255, 255, 0, 0, 0, 255, 255, 0, 0, 0]);
  assert.equal(source.data[19], 255, "input is not mutated");
});
test("shaveFringe clears only the pixels that touch transparency", () => {
  const k = black;
  const c = clear;
  const source = image([
    [c, c, c, c, c],
    [c, k, k, k, c],
    [c, k, k, k, c],
    [c, k, k, k, c],
    [c, c, c, c, c],
  ]);
  const result = alphas(shaveFringe(source));
  assert.equal(result.filter((a) => a === 255).length, 1);
  assert.equal(result[12], 255);
});
