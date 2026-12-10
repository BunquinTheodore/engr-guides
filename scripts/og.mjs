// Renders the 1200x630 link preview from the same lockup as the hero.
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { buildLockup } from "../src/data/lockup.js";

const { name, tagline } = buildLockup();
const image = (file) => `data:image/png;base64,${readFileSync(`src/assets/${file}.png`).toString("base64")}`;
const svg = (line, extra = "") => `<svg viewBox="${line.viewBox}" style="display:block;width:100%;${extra}"><path d="${line.d}"/></svg>`;

const html = `<body style="margin:0;width:1200px;height:630px;overflow:hidden;background:#fff;box-sizing:border-box;padding:64px 80px 0">
${svg(name)}${svg(tagline, "margin-top:20px")}
<div style="display:flex;justify-content:center;margin-top:34px">
<img src="${image("calq-pink-angle")}" style="height:380px;transform:rotate(-9deg);margin-right:-30px">
<img src="${image("calq-black-angle")}" style="height:400px;transform:rotate(6deg);position:relative">
</div></body>`;

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html, { waitUntil: "load" });
await page.screenshot({ path: "public/og.jpg", type: "jpeg", quality: 86 });
await browser.close();
