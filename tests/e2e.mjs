// Browser checks against the built site, served with the production headers.
// Uses the installed Chrome. Set SHOTS=<dir> to also save screenshots,
// or BASE_URL=<url> to test a deployed copy instead of ./dist.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { chromium } from "playwright-core";
import sharp from "sharp";

const DIST = resolve("dist");
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4",
  ".vtt": "text/vtt",
  ".txt": "text/plain",
};
const headers = JSON.parse(readFileSync("vercel.json", "utf8")).headers[0].headers;

function serve() {
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url, "http://local").pathname);
    let file = normalize(join(DIST, path));
    if (file !== DIST && !file.startsWith(DIST + sep)) return response.writeHead(403).end();
    try {
      if (statSync(file).isDirectory()) file = join(file, "index.html");
      const body = readFileSync(file);
      for (const { key, value } of headers) response.setHeader(key, value);
      response.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" }).end(body);
    } catch {
      response.writeHead(404).end("not found");
    }
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done(server)));
}

const SIZES = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "laptop", width: 1280, height: 720 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "phone", width: 390, height: 844, touch: true },
  // This size runs with the animated metal switched off: the buttons must keep their CSS chrome.
  { name: "small", width: 320, height: 640, touch: true, plain: true },
];

const server = process.env.BASE_URL ? null : await serve();
const base = process.env.BASE_URL ?? `http://127.0.0.1:${server.address().port}`;
const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const failures = [];

/** Counts WebGL contexts and audio contexts the page creates. Runs before any page script. */
function countContexts() {
  window.__webgl = 0;
  window.__audio = 0;
  const wrap = (proto) => {
    const real = proto.getContext;
    proto.getContext = function (type, ...rest) {
      const made = real.call(this, type, ...rest);
      if (made && String(type).includes("webgl")) window.__webgl += 1;
      return made;
    };
  };
  wrap(HTMLCanvasElement.prototype);
  if (window.OffscreenCanvas) wrap(OffscreenCanvas.prototype);
  const Real = window.AudioContext;
  if (Real) {
    window.AudioContext = class extends Real {
      constructor(...args) {
        super(...args);
        window.__audio += 1;
      }
    };
  }
}

const SUN = [255, 188, 84];
const WHITE = [255, 255, 255];
const SLOPE = 0.249;
const CLEAR = 24;

/** Colour of one CSS pixel of the viewport. */
async function pixelReader(page, scale) {
  const { data, info } = await sharp(await page.screenshot()).raw().toBuffer({ resolveWithObject: true });
  return (x, y) => {
    const i = (Math.round(y * scale) * info.width + Math.round(x * scale)) * info.channels;
    return [data[i], data[i + 1], data[i + 2]];
  };
}
const isColour = (pixel, colour) => pixel.every((v, i) => Math.abs(v - colour[i]) <= 6);

async function check(name, run) {
  try {
    await run();
    console.log("ok  ", name);
  } catch (error) {
    failures.push(name);
    console.log("FAIL", name, "\n     ", error.message.split("\n").slice(0, 14).join(" "));
  }
}

for (const size of SIZES) {
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    hasTouch: Boolean(size.touch),
    isMobile: Boolean(size.touch),
    deviceScaleFactor: size.touch ? 2 : 1,
  });
  await context.addInitScript(countContexts);
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("requestfailed", (r) => !r.url().endsWith(".mp4") && errors.push(`failed ${r.url()}`));
  page.on("response", (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  // Machines that run tests often have no graphics chip, so the animated metal is forced on,
  // except at the one size that checks the plain CSS chrome.
  await page.goto(`${base}/?metal=${size.plain ? "off" : "force"}`, { waitUntil: "load" });
  await page.waitForTimeout(1500);
  if (shots) await page.screenshot({ path: join(shots, `${size.name}-hero.png`) });

  if (size.touch) {
    await check(`${size.name}: hero buttons sit above the dock`, async () => {
      const dock = await page.locator(".dock").boundingBox();
      for (const button of await page.locator(".hero .btn").all()) {
        const box = await button.boundingBox();
        assert.ok(box.y + box.height <= dock.y, `button ends at ${Math.round(box.y + box.height)}, dock starts at ${Math.round(dock.y)}`);
      }
    });
  }

  const wide = size.width >= 900;
  await check(`${size.name}: the whole first screen shows, nothing under the bar or the dock`, async () => {
    const boxes = await page.evaluate(() => {
      const box = (e) => e && e.offsetParent !== null && e.getBoundingClientRect().toJSON();
      const names = [".hero .hero-logo", ".hero h1", ".hero .hero-copy p", ".hero .stand", ...[...document.querySelectorAll(".hero img, .hero .btn")].map((_, i) => `#${i}`)];
      const nodes = [...document.querySelectorAll(".hero .hero-logo, .hero h1, .hero .hero-copy p, .hero .stand"), ...document.querySelectorAll(".hero img, .hero .btn")];
      return {
        items: nodes.map((n, i) => ({ name: names[i] ?? n.className, ...box(n) })),
        nav: box(document.querySelector(".nav")),
        dock: box(document.querySelector(".dock")),
      };
    });
    const top = boxes.nav ? boxes.nav.bottom : 0;
    const bottom = boxes.dock ? boxes.dock.top : size.height;
    assert.ok(boxes.items.length >= 8, "hero items found");
    for (const item of boxes.items) {
      assert.ok(item.top >= top - 0.5, `${item.name} starts at ${Math.round(item.top)}, above ${Math.round(top)}`);
      assert.ok(item.bottom <= bottom + 0.5, `${item.name} ends at ${Math.round(item.bottom)}, below ${Math.round(bottom)}`);
      assert.ok(item.left >= 0 && item.right <= size.width, `${item.name} leaves the screen sideways`);
    }
  });
  await check(`${size.name}: hero products do not overlap and stand on the stand`, async () => {
    const [a, b, stand] = await page.evaluate(() =>
      [...document.querySelectorAll(".hero .stage-items img"), document.querySelector(".hero .stand")].map((e) => e.getBoundingClientRect().toJSON()),
    );
    assert.ok(a.right <= b.left, "the two calculators overlap");
    assert.ok(Math.abs(a.bottom - b.bottom) <= 1, "the two calculators stand on different lines");
    assert.ok(a.bottom > stand.top && a.bottom < stand.bottom, "the calculators do not rest on the stand");
    const off = (a.left + b.right) / 2 - (stand.left + stand.right) / 2;
    assert.ok(Math.abs(off) <= 1, `the pair is ${off.toFixed(1)}px off the middle of the stand`);
  });
  await check(`${size.name}: the hero cut keeps ${CLEAR}px from every product, logo and line of text`, async () => {
    const geometry = await page.evaluate(() => {
      const rect = (s) => [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect().toJSON());
      return {
        hero: rect(".hero")[0],
        wrap: rect(".hero .wrap")[0],
        sun: rect(".hero-sun")[0],
        things: rect(".hero img, .hero .hero-logo, .hero .stand, .hero h1, .hero .hero-copy p, .hero .btn"),
      };
    });
    const pixel = await pixelReader(page, size.touch ? 2 : 1);
    const { hero, wrap, sun, things } = geometry;
    // The line of the cut, as x for a given y (desktop) or y for a given x (stacked).
    let distance;
    if (wide) {
      const foot = wrap.left + ((wrap.width + 24) * 5) / 12;
      const lineX = (y) => foot + (hero.bottom - y) * SLOPE;
      for (const y of [hero.top + 20, (hero.top + hero.bottom) / 2, hero.bottom - 20]) {
        assert.ok(isColour(pixel(lineX(y) - 4, y), WHITE), `left of the cut is not white at y ${Math.round(y)}`);
        assert.ok(isColour(pixel(lineX(y) + 4, y), SUN), `right of the cut is not yellow at y ${Math.round(y)}`);
      }
      const norm = Math.hypot(1, SLOPE);
      // Signed distance, positive on the yellow side.
      distance = (x, y) => (x - lineX(y)) / norm;
    } else {
      const rise = Math.min(size.width * SLOPE, size.height * 0.09);
      const lineY = (x) => sun.bottom - (x / size.width) * rise;
      for (const x of [10, size.width / 2, size.width - 10]) {
        assert.ok(isColour(pixel(x, lineY(x) - 4), SUN), `above the seam is not yellow at x ${Math.round(x)}`);
        assert.ok(isColour(pixel(x, lineY(x) + 4), WHITE), `below the seam is not white at x ${Math.round(x)}`);
      }
      const norm = Math.hypot(1, rise / size.width);
      distance = (x, y) => (lineY(x) - y) / norm;
    }
    for (const box of things) {
      const corners = [[box.left, box.top], [box.right, box.top], [box.left, box.bottom], [box.right, box.bottom]].map(([x, y]) => distance(x, y));
      const sameSide = corners.every((d) => d > 0) || corners.every((d) => d < 0);
      const nearest = Math.min(...corners.map(Math.abs));
      assert.ok(sameSide && nearest >= CLEAR, `a hero box at ${Math.round(box.left)},${Math.round(box.top)} is ${Math.round(nearest)}px from the cut`);
    }
  });
  await check(`${size.name}: no sound engine before the first tap`, async () => {
    assert.equal(await page.evaluate(() => window.__audio), 0);
  });

  await check(`${size.name}: video plays when shown and pauses when it leaves`, async () => {
    const video = page.locator("video");
    await video.evaluate((v) => v.scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForFunction(() => { const v = document.querySelector("video"); return !v.paused && v.muted && v.currentTime > 0; }, null, { timeout: 8000 });
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await page.waitForFunction(() => document.querySelector("video").paused, null, { timeout: 4000 });
  });

  // Walk down the page so lazy images and reveals run.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += size.height / 2) {
    await page.evaluate((top) => scrollTo({ top, behavior: "instant" }), y);
    await page.waitForTimeout(120);
  }
  // A fast walk can pass something before the browser reports it, so visit whatever is still waiting.
  for (let pass = 0; pass < 3; pass += 1) {
    const waiting = await page.evaluate(() => {
      const left = [...document.querySelectorAll("[data-reveal]:not(.in)")];
      left[0]?.scrollIntoView({ block: "center", behavior: "instant" });
      for (const e of left.slice(1)) setTimeout(() => e.scrollIntoView({ block: "center", behavior: "instant" }), 150 * left.indexOf(e));
      return left.length;
    });
    if (!waiting) break;
    await page.waitForTimeout(150 * waiting + 300);
  }
  await page.waitForTimeout(3500);

  await check(`${size.name}: every part of the page has come into view`, async () => {
    const hidden = await page.evaluate(() => [...document.querySelectorAll("[data-reveal]")].filter((e) => getComputedStyle(e).opacity !== "1").map((e) => e.className));
    assert.deepEqual(hidden, []);
  });

  await check(`${size.name}: no console errors or bad responses`, () => assert.deepEqual(errors, []));
  await check(`${size.name}: no sideways overflow`, async () => {
    const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    assert.ok(scroll <= inner, `${scroll} > ${inner}`);
  });
  await check(`${size.name}: every visible image decoded`, async () => {
    const broken = await page.evaluate(() =>
      [...document.images].filter((i) => i.offsetParent && !i.naturalWidth).map((i) => i.alt),
    );
    assert.deepEqual(broken, []);
  });
  await check(`${size.name}: no photo is cropped, squeezed or upscaled`, async () => {
    const bad = await page.evaluate(async () => {
      const problems = [];
      const clips = (e) => {
        const s = getComputedStyle(e);
        return [s.overflowX, s.overflowY].some((v) => v !== "visible") || (s.clipPath !== "none" && !e.matches("img"));
      };
      // The true pixel width of the file the browser chose. naturalWidth cannot be used: it is scaled by sizes.
      const pixels = (url) =>
        new Promise((done) => {
          const probe = new Image();
          probe.onload = () => done({ width: probe.naturalWidth, height: probe.naturalHeight });
          probe.onerror = () => done({ width: 0, height: 1 });
          probe.src = url;
        });
      for (const img of document.images) {
        if (!img.offsetParent) continue;
        const name = img.alt || img.currentSrc;
        const style = getComputedStyle(img);
        const box = img.getBoundingClientRect();
        const section = img.closest("section, footer").getBoundingClientRect();
        if (style.objectFit === "cover") problems.push(`${name}: object-fit cover`);
        const file = await pixels(img.currentSrc);
        const real = file.width;
        const shape = box.width / box.height;
        const natural = file.width / file.height;
        if (!img.closest(".running") && Math.abs(shape / natural - 1) > 0.012) problems.push(`${name}: shown at ${shape.toFixed(3)}, picture is ${natural.toFixed(3)}`);
        // Never drawn wider than its own pixels, and on sharp screens the file is sharp too
        // unless the page already serves the largest one it has.
        const picture = img.closest("picture");
        const offered = [...(picture ? picture.querySelectorAll("source") : []), img]
          .flatMap((e) => (e.getAttribute("srcset") ?? "").split(","))
          .map((entry) => Number(entry.trim().split(" ").pop().replace("w", "")))
          .filter(Boolean);
        const largest = Math.max(...offered);
        if (img.clientWidth > real + 1.5) problems.push(`${name}: ${img.clientWidth}px wide but the file has only ${real} pixels`);
        if (real < img.clientWidth * devicePixelRatio - 2 && real < largest) problems.push(`${name}: needs ${Math.round(img.clientWidth * devicePixelRatio)} pixels, got ${real} though ${largest} is offered`);
        if (box.left < -0.5 || box.right > document.documentElement.clientWidth + 0.5) problems.push(`${name}: leaves the screen`);
        if (box.top < section.top - 0.5 || box.bottom > section.bottom + 0.5) problems.push(`${name}: leaves its section`);
        for (let e = img.parentElement; e && !e.matches("section, footer"); e = e.parentElement) {
          if (clips(e)) problems.push(`${name}: an ancestor (${e.className}) clips its content`);
        }
      }
      return problems;
    });
    assert.deepEqual(bad, []);
  });
  await check(`${size.name}: logos show whole and no made up widgets remain`, async () => {
    const report = await page.evaluate(() => {
      const problems = [];
      for (const logo of document.querySelectorAll(".logo")) {
        if (!logo.offsetParent) continue;
        const box = logo.getBoundingClientRect();
        const home = logo.closest(".band, .hero-sun, section, footer").getBoundingClientRect();
        if (box.top < home.top || box.bottom > home.bottom || box.left < home.left || box.right > home.right) problems.push(`${logo.getAttribute("aria-label")} logo leaves its panel`);
      }
      const band = document.querySelector(".band").getBoundingClientRect();
      const mark = document.querySelector(".band .logo").getBoundingClientRect();
      const off = mark.top - band.top - (band.bottom - mark.bottom);
      if (Math.abs(off) > 1) problems.push(`footer logo is ${off.toFixed(1)}px off the middle of its band`);
      if (document.querySelector("[data-job], [data-layer], .job, .layer-line")) problems.push("a mock print job or layer counter is on the page");
      return problems;
    });
    assert.deepEqual(report, []);
  });
  await check(`${size.name}: the CALQ stage cut keeps ${CLEAR}px from the calculator`, async () => {
    await page.evaluate(() => document.querySelector(".viewer-stage").scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForTimeout(900);
    const { stage, shot } = await page.evaluate(() => ({
      stage: document.querySelector(".viewer-stage").getBoundingClientRect().toJSON(),
      shot: document.querySelector(".viewer-stage .swap-item:not([hidden]) img").getBoundingClientRect().toJSON(),
    }));
    const pixel = await pixelReader(page, size.touch ? 2 : 1);
    let corners;
    if (wide) {
      // The cut runs from the bottom right corner of the stage up and to the left.
      const lineX = (y) => stage.right - (stage.bottom - y) * SLOPE;
      const y = (stage.top + stage.bottom) / 2;
      assert.ok(isColour(pixel(lineX(y) - 4, y), SUN) && isColour(pixel(lineX(y) + 4, y), WHITE), "the cut is not where the layout says");
      corners = [shot.top, shot.bottom].map((cy) => (lineX(cy) - shot.right) / Math.hypot(1, SLOPE));
    } else {
      const rise = Math.min(stage.width * SLOPE, size.height * 0.09);
      const lineY = (x) => stage.bottom - ((x - stage.left) / stage.width) * rise;
      const x = (stage.left + stage.right) / 2;
      assert.ok(isColour(pixel(x, lineY(x) - 4), SUN) && isColour(pixel(x, lineY(x) + 4), WHITE), "the seam is not where the layout says");
      corners = [shot.left, shot.right].map((cx) => (lineY(cx) - shot.bottom) / Math.hypot(1, rise / stage.width));
    }
    assert.ok(Math.min(...corners) >= CLEAR, `the calculator is ${Math.round(Math.min(...corners))}px from the cut`);
    assert.ok(shot.left >= stage.left && shot.top >= stage.top, "the calculator leaves its stage");
  });
  await check(`${size.name}: edges line up with the page grid`, async () => {
    const off = await page.evaluate((desktop) => {
      const problems = [];
      const visible = (e) => e.offsetParent !== null;
      const wrapOf = (e) => e.closest("section, footer, .nav").querySelector(".wrap").getBoundingClientRect();
      const lefts = [".head h2", "footer h2", ".watch h2", ".head .logo", ".viewer-stage", ".viewer .choices", ".frame.booklet", ".item .shot img", ".keychains", ".shelf", ".night", ".opening .lead", ".family", ".sold", ".nav .brand"];
      const rights = [".copy", ".nav .mbtn", ".shelf", ".night", ".family", ".sold", ".band .logo", ".closeup", ".works", ".works .past img", ".panel", ".keychains"];
      if (desktop) {
        rights.push(".page", "[data-count-again]", ".cases");
        // The two colour keys span the stage above them and end level with the close up photo.
        const [keys, stage, closeup] = [".viewer .choices", ".viewer-stage", ".closeup"].map((q) => document.querySelector(q).getBoundingClientRect());
        if (Math.abs(keys.left - stage.left) > 1 || Math.abs(keys.right - stage.right) > 1) problems.push("the CALQ colour keys do not span their stage");
        if (Math.abs(keys.bottom - closeup.bottom) > 1) problems.push(`the CALQ colour keys end ${(keys.bottom - closeup.bottom).toFixed(1)}px off the close up photo`);
        if (Math.abs(stage.top - closeup.top) > 1) problems.push("the CALQ stage and the close up photo start at different heights");
        // The shared column lines: thirds in the story, halves everywhere else.
        const line = (n) => (wrapOf(document.querySelector("#story .night")).width + 24) * (n / 12);
        const starts = { ".opening h2": 4, ".opening .first": 4, ".opening .then": 8, ".night thead th:nth-child(2)": 4, ".night thead th:nth-child(3)": 8, ".sold .term": 6, ".item .about": 2, ".item .more": 6, "#labs .works": 4, ".keychains li + li": 6, ".keychains li p": [3, 9] };
        for (const [selector, columns] of Object.entries(starts)) {
          [...document.querySelectorAll(selector)].forEach((e, i) => {
            const want = line([columns].flat()[i % [columns].flat().length]);
            const d = e.getBoundingClientRect().left - wrapOf(e).left - want;
            if (Math.abs(d) > 1.5) problems.push(`${selector} starts ${d.toFixed(1)}px off its column line`);
          });
        }
      }
      for (const selector of lefts) {
        for (const e of document.querySelectorAll(selector)) {
          if (!visible(e)) continue;
          const d = e.getBoundingClientRect().left - wrapOf(e).left;
          if (Math.abs(d) > 1) problems.push(`${selector} starts ${d.toFixed(1)}px off the left edge`);
        }
      }
      for (const selector of rights) {
        for (const e of document.querySelectorAll(selector)) {
          if (!visible(e)) continue;
          const d = e.getBoundingClientRect().right - wrapOf(e).right;
          if (Math.abs(d) > 1) problems.push(`${selector} ends ${d.toFixed(1)}px off the right edge`);
        }
      }
      // Things that sit in one row share their top and height.
      const rows = new Map();
      const groups = { card: ".card", "card name": ".card h3", "card facts": ".card .rows", "hero button": ".hero .btn", "calculator colour": "#calq .choices .mbtn", "case colour": "#tools .choices .mbtn", "family role": ".family p", "keychain photo": ".keychains img", "keychain caption": ".keychains p", "labs photo": ".works img" };
      for (const [name, selector] of Object.entries(groups)) {
        for (const e of document.querySelectorAll(selector)) {
          const box = e.getBoundingClientRect();
          const key = `${name} row at ${Math.round(box.top + scrollY)}`;
          rows.set(key, [...(rows.get(key) ?? []), box]);
        }
        const tops = [...document.querySelectorAll(selector)].map((e) => e.getBoundingClientRect().top + scrollY).sort((a, b) => a - b);
        for (let i = 1; i < tops.length; i += 1) {
          const gap = tops[i] - tops[i - 1];
          if (gap > 0.5 && gap < 12) problems.push(`${name}: two items in a row are ${gap.toFixed(1)}px apart in height`);
        }
      }
      const sameHeight = [".card", ".card .rows", ".hero .btn", "#calq .choices .mbtn", ".keychains img"];
      // The family logos differ in height on purpose and stand on one line.
      const bottoms = new Map();
      for (const e of document.querySelectorAll(".family li")) {
        const row = Math.round(e.getBoundingClientRect().top + scrollY);
        bottoms.set(row, [...(bottoms.get(row) ?? []), e.querySelector(".logo").getBoundingClientRect().bottom]);
      }
      for (const [row, list] of bottoms) if (Math.max(...list) - Math.min(...list) > 1) problems.push(`family logos in the row at ${row} do not stand on one line`);
      for (const selector of sameHeight) {
        const heights = [...document.querySelectorAll(selector)].map((e) => e.getBoundingClientRect());
        const byRow = new Map();
        for (const box of heights) byRow.set(Math.round(box.top + scrollY), [...(byRow.get(Math.round(box.top + scrollY)) ?? []), box.height]);
        for (const [row, list] of byRow) if (Math.max(...list) - Math.min(...list) > 1) problems.push(`${selector}: heights differ in the row at ${row}`);
      }
      const widths = [...document.querySelectorAll("#calq .choices .mbtn")].map((e) => e.getBoundingClientRect().width);
      if (Math.max(...widths) - Math.min(...widths) > 1) problems.push("the two CALQ colour keys differ in width");
      if (desktop) {
        // Split rows: the two columns share their top and, where a frame stretches, their bottom.
        const pair = [...document.querySelectorAll(".works img")].map((e) => e.getBoundingClientRect().height);
        if (Math.abs(pair[0] - pair[1]) > 1) problems.push(`the two Labs photos are ${pair[0].toFixed(1)} and ${pair[1].toFixed(1)}px tall`);
        for (const item of document.querySelectorAll(".item")) {
          const tops = [...item.children].map((e) => e.getBoundingClientRect().top);
          if (Math.max(...tops) - Math.min(...tops) > 1) problems.push(`${item.querySelector("h3").textContent}: the photo and its text start at different heights`);
        }
        for (const row of document.querySelectorAll(".tool:has(.booklet), #calq .row:not(.head), #prints .row:not(.head), #labs .row:not(.head)")) {
          const [a, b] = [...row.children].map((e) => e.getBoundingClientRect());
          if (Math.abs(a.top - b.top) > 1) problems.push(`${row.className} in #${row.closest("section").id}: columns start ${(a.top - b.top).toFixed(1)}px apart`);
          if (Math.abs(a.bottom - b.bottom) > 1) problems.push(`${row.className} in #${row.closest("section").id}: columns end ${(a.bottom - b.bottom).toFixed(1)}px apart`);
        }
      }
      return problems;
    }, wide);
    assert.deepEqual(off, []);
  });
  await check(`${size.name}: every button is liquid metal with a black label`, async () => {
    const report = await page.evaluate(() => {
      const problems = [];
      const buttons = [...document.querySelectorAll("button, a.mbtn, .hero .btn")].filter((e) => e.offsetParent !== null);
      for (const button of buttons) {
        const label = button.textContent.trim();
        const style = getComputedStyle(button);
        const canvas = button.querySelector(":scope > canvas.metal");
        const chrome = style.backgroundImage.includes("conic-gradient") && style.backgroundImage.includes("linear-gradient");
        if (!button.classList.contains("mbtn")) problems.push(`${label}: not a metal button`);
        if (!chrome) problems.push(`${label}: no CSS chrome underneath`);
        if (canvas && (canvas.width < 2 || getComputedStyle(canvas).position !== "absolute")) problems.push(`${label}: metal canvas is not laid over the button`);
        if (style.color !== "rgb(0, 0, 0)") problems.push(`${label}: label is ${style.color}`);
      }
      return { problems, count: buttons.length, animated: document.querySelectorAll(".has-metal > canvas.metal").length, webgl: window.__webgl };
    });
    assert.deepEqual(report.problems, []);
    assert.ok(report.count >= 10, `only ${report.count} buttons found`);
    assert.ok(report.webgl <= 1, `${report.webgl} WebGL contexts were made`);
    // The page itself opens no WebGL context: one worker owns the only one and serves every button and the dock.
    assert.equal(report.webgl, 0, "a WebGL context was opened on the page itself");
    assert.equal(page.workers().length, size.plain ? 0 : 1, "metal workers");
    if (size.plain) assert.equal(report.animated, 0, "animated canvases with the metal switched off");
    else assert.ok(report.animated >= report.count, `${report.animated} animated canvases for ${report.count} buttons`);
  });
  await check(`${size.name}: text on yellow is black`, async () => {
    const light = await page.evaluate(() =>
      [...document.querySelectorAll(".sun *, .hero-sun *")]
        .filter((e) => e.offsetParent !== null && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
        .filter((e) => getComputedStyle(e).color !== "rgb(0, 0, 0)")
        .map((e) => `${e.textContent.trim().slice(0, 30)}: ${getComputedStyle(e).color}`),
    );
    assert.deepEqual(light, []);
  });
  await check(`${size.name}: the right navigation shows`, async () => {
    assert.equal(await page.locator(".dock").isVisible(), size.width < 768);
    assert.equal(await page.locator(".nav").isVisible(), size.width >= 768);
  });

  if (shots) {
    // Each section is captured whole from the full page, so nothing is lost at the edge of the window.
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await page.waitForTimeout(300);
    for (const id of ["home", "story", "calq", "calculators", "tools", "prints", "labs", "free", "contact"]) {
      const box = await page.evaluate((i) => {
        const r = document.getElementById(i).getBoundingClientRect();
        return { x: 0, y: r.top + scrollY, width: r.width, height: r.height };
      }, id);
      await page.screenshot({ path: join(shots, `${size.name}-${id}.png`), fullPage: true, clip: box });
    }
  }

  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await check(`${size.name}: navigation link reaches its section`, async () => {
    const scope = size.width < 768 ? ".dock" : ".nav";
    await page.locator(`${scope} [data-nav="prints"]`).click();
    await page.waitForFunction(() => Math.abs(document.getElementById("prints").getBoundingClientRect().top) < 120);
    await page.waitForFunction((s) => document.querySelector(`${s} [data-nav="prints"]`).getAttribute("aria-current") === "location", scope);
  });
  if (!size.touch) {
    await check(`${size.name}: cursor ring stays on the pointer over a button`, async () => {
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      const box = await page.locator(".hero .btn.solid").boundingBox();
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.mouse.move(x - 5, y);
      await page.mouse.move(x, y);
      await page.waitForTimeout(900);
      const ring = await page.locator(".ring").boundingBox();
      const off = Math.hypot(ring.x + ring.width / 2 - x, ring.y + ring.height / 2 - y);
      assert.ok(off < 6, `ring is ${Math.round(off)}px away`);
    });
  }
  await check(`${size.name}: colour picker swaps the calculator`, async () => {
    await page.locator('#calq [data-pick="pink"]').click();
    assert.equal(await page.locator('#calq [data-key="pink"]').isVisible(), true);
    assert.equal(await page.locator('#calq [data-key="black"]').isVisible(), false);
  });
  await check(`${size.name}: one sound engine starts with the first tap, and there is no sound switch`, async () => {
    assert.equal(await page.evaluate(() => window.__audio), 1);
    assert.equal(await page.locator("[data-sound], .sound").count(), 0);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).length), 0);
  });
  await check(`${size.name}: a copy button keeps its size and its metal`, async () => {
    const button = page.locator(".copy").first();
    await button.scrollIntoViewIfNeeded();
    const before = await button.boundingBox();
    await button.click();
    await page.waitForFunction(() => document.querySelector(".copy .mlabel").textContent !== "Copy name");
    const after = await button.boundingBox();
    assert.ok(Math.abs(before.width - after.width) <= 1, `width went from ${before.width} to ${after.width}`);
    assert.equal(await page.locator(".copy").first().locator("canvas.metal").count(), size.plain ? 0 : 1);
  });
  await check(`${size.name}: focus is never left under the bar or the dock`, async () => {
    const hidden = await page.evaluate(async () => {
      const problems = [];
      const top = document.querySelector(".nav").offsetParent ? document.querySelector(".nav").getBoundingClientRect().bottom : 0;
      const dock = document.querySelector(".dock");
      const bottom = dock.offsetParent ? dock.getBoundingClientRect().top : innerHeight;
      document.documentElement.style.scrollBehavior = "auto";
      const stops = [...document.querySelectorAll("main a, main button, footer a, footer button")].filter((e) => e.offsetParent);
      for (const order of [stops, [...stops].reverse()]) {
        for (const stop of order) {
          stop.focus();
          const box = stop.getBoundingClientRect();
          if (box.top < top - 0.5 || box.bottom > bottom + 0.5) problems.push(`${stop.textContent.trim()} at ${Math.round(box.top)} to ${Math.round(box.bottom)}, clear area is ${Math.round(top)} to ${Math.round(bottom)}`);
        }
      }
      document.activeElement.blur();
      document.documentElement.style.scrollBehavior = "";
      return problems;
    });
    assert.deepEqual(hidden, []);
  });
  await check(`${size.name}: touch targets are at least 44px tall`, async () => {
    const small = await page.evaluate(() =>
      [...document.querySelectorAll("a, button")]
        .filter((e) => e.offsetParent && !e.classList.contains("skip"))
        .filter((e) => e.getBoundingClientRect().height < 44)
        .map((e) => `${e.textContent.trim()} ${Math.round(e.getBoundingClientRect().height)}`),
    );
    assert.deepEqual(small, []);
  });
  await context.close();
}

await browser.close();
server?.close();
console.log(failures.length ? `\n${failures.length} checks failed` : "\nall checks passed");
process.exitCode = failures.length ? 1 : 0;
