// Build time: draws the hero name and tagline as outlines whose visible edges
// start and end at exactly the same two x positions.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import opentype from "opentype.js";

const WIDTH = 1000;

/** Letter spacing needed for the visible letter shapes to span `target`. */
export function solveTracking({ advances, leftBearing, rightBearing, target }) {
  const natural = advances.reduce((sum, a) => sum + a, 0) - leftBearing - rightBearing;
  return (target - natural) / (advances.length - 1);
}

function loadFont(file) {
  const bytes = readFileSync(resolve("node_modules", file));
  return opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

/** One line of text as an SVG path, ink running from x = 0 to x = WIDTH. */
function line(font, text, minTracking) {
  const glyphs = font.stringToGlyphs(text);
  const unit = 1 / font.unitsPerEm;
  const first = glyphs[0].getMetrics();
  const lastGlyph = glyphs.at(-1);
  const bearing = {
    left: first.xMin * unit,
    right: (lastGlyph.advanceWidth - lastGlyph.getMetrics().xMax) * unit,
  };
  const em = glyphs.map((g) => g.advanceWidth * unit);
  const natural = em.reduce((sum, a) => sum + a, 0) - bearing.left - bearing.right;
  const size = WIDTH / (natural + minTracking * (glyphs.length - 1));
  const tracking = solveTracking({
    advances: em.map((a) => a * size),
    leftBearing: bearing.left * size,
    rightBearing: bearing.right * size,
    target: WIDTH,
  });

  const capHeight = (font.tables.os2.sCapHeight || font.ascender * 0.7) * unit * size;
  let x = -bearing.left * size;
  const d = glyphs
    .map((glyph) => {
      const path = glyph.getPath(x, capHeight, size).toPathData(1);
      x += glyph.advanceWidth * unit * size + tracking;
      return path;
    })
    .join("");
  // Small overshoot room for round letters, which dip past the baseline.
  const pad = size * 0.03;
  return { d, viewBox: `0 ${-pad} ${WIDTH} ${capHeight + pad * 2}` };
}

export function buildLockup() {
  const bold = loadFont("@fontsource/josefin-sans/files/josefin-sans-latin-700-normal.woff");
  const regular = loadFont("@fontsource/josefin-sans/files/josefin-sans-latin-400-normal.woff");
  const name = line(bold, "ENGR. GUIDES", 0.08);
  const tagline = line(regular, "BUILT FOR FUTURE ENGINEERS AND PROFESSIONALS", 0.3);
  const taglinePhone = [
    line(regular, "BUILT FOR FUTURE ENGINEERS", 0.25),
    line(regular, "AND PROFESSIONALS", 0.5),
  ];
  return { name, tagline, taglinePhone };
}
