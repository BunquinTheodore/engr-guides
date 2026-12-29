// Renders the 1200x630 link preview. Chats show it about a third of that size, so it holds only
// big things: the name, one line under it, and the black and pink CALQ side by side.
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import sharp from "sharp";

const WIDTH = 1200;
const HEIGHT = 630;
const MARGIN = 72;
const CALC_HEIGHT = 520;

const base64 = (file) => readFileSync(file).toString("base64");
// The masters are far larger than the preview, so they are scaled down first.
const photo = async (name) => {
  const buffer = await sharp(`src/assets/${name}.png`).trim().resize({ height: CALC_HEIGHT * 2 }).png().toBuffer();
  return `data:image/png;base64,${buffer.toString("base64")}`;
};

const html = `<style>
@font-face{font-family:Poppins;font-weight:700;src:url(data:font/woff2;base64,${base64("public/fonts/poppins-latin-700-normal.woff2")})}
body{margin:0;width:${WIDTH}px;height:${HEIGHT}px;background:#FFBC54;color:#000;overflow:hidden;font-family:Poppins;font-weight:700}
.words{position:absolute;left:${MARGIN}px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;gap:52px}
h1{margin:0 0 0 -.04em;font-size:160px;line-height:.92;letter-spacing:-.03em}
p{margin:0;font-size:41px;line-height:1.28;letter-spacing:-.01em;white-space:nowrap}
img{position:absolute;height:${CALC_HEIGHT}px;filter:drop-shadow(0 22px 26px rgb(90 50 0 / .35))}
.black{right:250px;top:36px;rotate:-9deg}
.pink{right:52px;top:78px;rotate:8deg}
</style>
<div class="words"><h1>ENGR.<br>GUIDES</h1><p>Calculators, Study Tools,<br>Printing &amp; 3D Printing</p></div>
<img class="black" src="${await photo("calq-black")}"><img class="pink" src="${await photo("calq-pink")}">`;

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: "public/og.jpg", type: "jpeg", quality: 90 });
await browser.close();
