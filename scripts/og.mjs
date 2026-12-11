// Renders the 1200x630 link preview in the page's own language: white and
// yellow fields, one 14 degree cut, the two CALQ units on the wooden stand.
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import sharp from "sharp";

const WIDTH = 1200;
const HEIGHT = 630;
const SLOPE = 0.249;
const CALC_HEIGHT = 300;

const base64 = (file) => readFileSync(file).toString("base64");
// The masters are far larger than the preview, so they are scaled down first.
const photo = async (name) => `data:image/png;base64,${(await sharp(`src/assets/${name}.png`).resize({ height: CALC_HEIGHT * 2 }).png().toBuffer()).toString("base64")}`;
const logo = `data:image/png;base64,${base64("src/assets/logo-engr.png")}`;
const foot = 560;

const html = `<style>
@font-face{font-family:Poppins;font-weight:700;src:url(data:font/woff2;base64,${base64("public/fonts/poppins-latin-700-normal.woff2")})}
@font-face{font-family:Poppins;src:url(data:font/woff2;base64,${base64("public/fonts/poppins-latin-400-normal.woff2")})}
body{margin:0;width:${WIDTH}px;height:${HEIGHT}px;background:#fff;position:relative;overflow:hidden;color:#000}
.sun{position:absolute;inset:0;background:#FFBC54;clip-path:polygon(${foot}px 100%,${foot + HEIGHT * SLOPE}px 0,100% 0,100% 100%)}
.copy{position:absolute;left:72px;top:0;bottom:0;width:470px;display:flex;flex-direction:column;justify-content:center;gap:28px}
h1{margin:0;font:700 50px/1.12 Poppins;letter-spacing:-.01em}
p{margin:0;font:400 22px/1.5 Poppins}
.logo{position:absolute;right:72px;top:48px;width:84px}
.stage{position:absolute;left:686px;width:427px;bottom:64px;display:grid;justify-items:center}
.items{display:flex;gap:20px;align-items:flex-end;position:relative;z-index:1}
.items img{height:${CALC_HEIGHT}px}
svg{width:100%;margin-top:-37px}
</style>
<div class="sun"></div>
<div class="copy"><h1>Built for future engineers and professionals</h1><p>Calculators, formula sheets, prints and 3D printing for engineering students in Alangilan.</p></div>
<img class="logo" src="${logo}">
<div class="stage"><div class="items"><img src="${await photo("calq-pink")}"><img src="${await photo("calq-black")}"></div>
<svg viewBox="0 0 200 44"><ellipse cx="100" cy="31" rx="100" ry="12" fill="#E9A23A"/><ellipse cx="100" cy="22" rx="92" ry="14" fill="#B07A45"/><rect x="8" y="17.6" width="184" height="4.4" fill="#B07A45"/><ellipse cx="100" cy="17.6" rx="92" ry="14" fill="#D9A76A"/></svg></div>`;

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: "public/og.jpg", type: "jpeg", quality: 90 });
await browser.close();
