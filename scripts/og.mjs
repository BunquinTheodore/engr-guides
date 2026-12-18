// Renders the 1200x630 link preview in the page's own language: one yellow field,
// ENGR. and GUIDES on one line from edge to edge, the two CALQ units standing between them.
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import sharp from "sharp";

const WIDTH = 1200;
const HEIGHT = 630;
const MARGIN = 72;
const CALC_HEIGHT = 400;
const UNIT_GAP = 24;
const WORD_GAP = 28;
// Poppins Bold at -0.02em, as on the page: the two words' boxes add up to 6.329em.
const WORDS_EM = 6.329;

const base64 = (file) => readFileSync(file).toString("base64");
// The masters are far larger than the preview, so they are scaled down first.
const photo = async (name) => {
  const buffer = await sharp(`src/assets/${name}.png`).resize({ height: CALC_HEIGHT * 2 }).png().toBuffer();
  const { width, height } = await sharp(buffer).metadata();
  return { src: `data:image/png;base64,${buffer.toString("base64")}`, ratio: width / height };
};
const units = [await photo("calq-pink"), await photo("calq-black")];
const pair = CALC_HEIGHT * units.reduce((sum, u) => sum + u.ratio, 0) + UNIT_GAP;
const fontSize = (WIDTH - 2 * MARGIN - pair - 2 * WORD_GAP) / WORDS_EM;

const html = `<style>
@font-face{font-family:Poppins;font-weight:700;src:url(data:font/woff2;base64,${base64("public/fonts/poppins-latin-700-normal.woff2")})}
@font-face{font-family:Poppins;src:url(data:font/woff2;base64,${base64("public/fonts/poppins-latin-400-normal.woff2")})}
body{margin:0;width:${WIDTH}px;height:${HEIGHT}px;background:#FFBC54;color:#000;overflow:hidden}
.line{position:absolute;left:${MARGIN}px;right:${MARGIN}px;top:44px;height:${CALC_HEIGHT + 20}px;display:grid;grid-template-columns:auto 1fr auto;column-gap:${WORD_GAP}px;align-items:center}
.word{margin:0;font:700 ${fontSize.toFixed(2)}px/1 Poppins;letter-spacing:-.02em;white-space:nowrap;text-box:trim-both cap alphabetic}
.engr{margin-left:-.062em}.guides{margin-right:-.023em}
.units{display:flex;justify-content:center;align-items:flex-end;gap:${UNIT_GAP}px;align-self:end;padding-bottom:10px}
.unit{position:relative}
.unit img{display:block;height:${CALC_HEIGHT}px}
.unit::after{content:"";position:absolute;z-index:-1;left:-6%;right:-6%;bottom:-10px;height:20px;border-radius:50%;background:#E9A23A}
.units{isolation:isolate}
.copy{position:absolute;left:${MARGIN}px;bottom:52px;margin:0;font:700 26px/1.2 Poppins;letter-spacing:-.01em}
.place{position:absolute;right:${MARGIN}px;bottom:52px;margin:0;font:400 20px/1.2 Poppins}
</style>
<div class="line"><p class="word engr">ENGR.</p><div class="units">${units.map((u) => `<div class="unit"><img src="${u.src}"></div>`).join("")}</div><p class="word guides">GUIDES</p></div>
<p class="copy">Built for future engineers and professionals</p>
<p class="place">Alangilan</p>`;

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: "public/og.jpg", type: "jpeg", quality: 90 });
await browser.close();
