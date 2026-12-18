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
  page.on("requestfailed", (r) => errors.push(`failed ${r.url()}`));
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
      const nodes = [...document.querySelectorAll(".hero .word, .hero h1, .hero .hero-copy p, .hero img, .hero .btn")];
      return {
        items: nodes.map((n) => ({ name: n.alt || n.textContent.trim().slice(0, 24), ...box(n) })),
        nav: box(document.querySelector(".nav")),
        dock: box(document.querySelector(".dock")),
      };
    });
    const top = boxes.nav ? boxes.nav.bottom : 0;
    const bottom = boxes.dock ? boxes.dock.top : size.height;
    assert.ok(boxes.items.length >= 7, "hero items found");
    for (const item of boxes.items) {
      assert.ok(item.top >= top - 0.5, `${item.name} starts at ${Math.round(item.top)}, above ${Math.round(top)}`);
      assert.ok(item.bottom <= bottom + 0.5, `${item.name} ends at ${Math.round(item.bottom)}, below ${Math.round(bottom)}`);
      assert.ok(item.left >= 0 && item.right <= size.width, `${item.name} leaves the screen sideways`);
    }
  });
  await check(`${size.name}: the calculator stands in front of the name, on a yellow field`, async () => {
    const g = await page.evaluate(() => {
      const rect = (s) => document.querySelector(s).getBoundingClientRect().toJSON();
      return { img: rect(".hero .calc img"), hero: rect(".hero"), wrap: rect(".hero .wrap"), engr: rect(".hero .engr"), guides: rect(".hero .guides"), across: getComputedStyle(document.querySelector(".hero-mark")).display === "flex", z: getComputedStyle(document.querySelector(".hero .calc")).zIndex };
    });
    assert.equal(g.across, size.width >= 600 && size.width / size.height >= 1.25, "one line on wide screens, stacked on tall ones");
    assert.equal(g.z, "1", "the calculator is not above the words");
    const middle = (g.img.left + g.img.right) / 2;
    if (g.across) {
      assert.ok(g.img.left < g.engr.right && g.img.right > g.guides.left, "the calculator does not overlap both words");
      assert.ok(Math.abs(middle - (g.engr.right + g.guides.left) / 2) <= g.img.width * 0.08, "the calculator is not over the space between the words");
      assert.ok(Math.abs(g.engr.top - g.guides.top) <= 2, "the two words do not stand on one line");
    } else {
      assert.ok(g.img.top < g.engr.bottom && g.img.bottom > g.guides.top, "the calculator does not overlap both words");
      assert.ok(Math.abs(middle - (g.wrap.left + g.wrap.right) / 2) <= 2, "the calculator is not centred");
    }
    const pixel = await pixelReader(page, size.touch ? 2 : 1);
    for (const [x, y] of [[4, g.hero.top + 8], [size.width - 4, g.hero.top + 8]]) assert.ok(isColour(pixel(x, y), SUN), `the opening screen is not yellow at ${x},${Math.round(y)}`);
  });
  await check(`${size.name}: no sound engine before the first tap`, async () => {
    assert.equal(await page.evaluate(() => window.__audio), 0);
  });

  // The opening scene comes apart as it scrolls away: the words move out and the calculator rises.
  await check(`${size.name}: the opening scene moves on scroll and stays inside the screen`, async () => {
    const at = async (share) => {
      await page.evaluate((s) => scrollTo({ top: document.querySelector(".hero").offsetHeight * s, behavior: "instant" }), share);
      await page.waitForTimeout(150);
      return page.evaluate(() => {
        // A word is measured by its text, which can run past its block on the right.
        const x = (s) => {
          const e = document.querySelector(s);
          if (!e.matches(".word")) return e.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(e);
          return range.getBoundingClientRect();
        };
        const pieces = [".hero .engr", ".hero .guides", ".hero .calc img"].map(x);
        return { pieces: pieces.map((p) => [p.left, p.right]), scroll: document.documentElement.scrollWidth, inner: document.documentElement.clientWidth };
      });
    };
    const rest = await at(0);
    for (const share of [0.25, 0.5, 0.75]) {
      const now = await at(share);
      assert.ok(now.scroll <= now.inner, `the page is ${now.scroll - now.inner}px too wide with the opening ${share * 100}% scrolled away`);
      for (const [left, right] of now.pieces) assert.ok(left >= 0 && right <= size.width, `a piece of the opening leaves the screen at ${share * 100}%`);
      if (share === 0.5) {
        const [engr, guides] = now.pieces.map(([left], i) => left - rest.pieces[i][0]);
        assert.ok(engr < -2 && guides > 2, "the two words do not drift apart");
      }
    }
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  });

  // Walk down the page so lazy images and reveals run, checking the width at every step.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const wider = [];
  for (let y = 0; y < height; y += size.height / 2) {
    await page.evaluate((top) => scrollTo({ top, behavior: "instant" }), y);
    await page.waitForTimeout(120);
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (extra > 0) wider.push(`${extra}px at ${Math.round(y)}`);
  }
  await check(`${size.name}: nothing widens the page while it animates`, () => assert.deepEqual(wider, []));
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
    const hidden = await page.evaluate(() =>
      [...document.querySelectorAll("[data-reveal], [data-reveal] :is(.rows > li, .specs > div, .head > *)")]
        .filter((e) => getComputedStyle(e).opacity !== "1")
        .map((e) => e.className || e.textContent.trim().slice(0, 24)),
    );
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
        // The showcase and the line of calculators move their photos through a frame; each has its own check.
        if (!img.offsetParent || img.closest(".showcase, .shelf, .fold")) continue;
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
        const home = logo.closest("section, footer").getBoundingClientRect();
        if (box.top < home.top || box.bottom > home.bottom || box.left < home.left || box.right > home.right) problems.push(`${logo.getAttribute("aria-label")} logo leaves its panel`);
      }
      const word = document.querySelector(".foot-word").getBoundingClientRect();
      if (word.left < 0 || word.right > document.documentElement.clientWidth) problems.push("the footer wordmark does not fit the screen");
      if (document.querySelector("[data-job], [data-layer], .job, .layer-line")) problems.push("a mock print job or layer counter is on the page");
      return problems;
    });
    assert.deepEqual(report, []);
  });
  await check(`${size.name}: the showcase brings in each photo whole, with its own text`, async () => {
    const pinned = await page.locator(".showcase.pinned").count();
    assert.equal(pinned, 1, "the showcase is not pinned");
    const total = await page.evaluate(() => Number(document.querySelector(".showcase").style.getPropertyValue("--units")));
    const rests = [1.35, 2.8, total];
    for (const [index, rest] of rests.entries()) {
      await page.evaluate((share) => {
        const root = document.querySelector(".showcase");
        const pin = root.firstElementChild;
        const travel = root.offsetHeight - pin.offsetHeight;
        scrollTo({ top: root.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(pin).top) + travel * share, behavior: "instant" });
      }, rest / total);
      await page.waitForTimeout(500);
      const state = await page.evaluate((i) => {
        const items = [...document.querySelectorAll("[data-sc-item]")];
        const photo = items[i].querySelector(".sc-photo").getBoundingClientRect();
        const img = items[i].querySelector("img").getBoundingClientRect();
        return {
          shown: items.map((e) => Number(getComputedStyle(e.querySelector(".sc-info")).opacity)),
          whole: img.left >= photo.left - 1 && img.right <= photo.right + 1 && img.top >= photo.top - 1 && img.bottom <= photo.bottom + 1 && img.width > 60,
          shape: img.width / img.height / (items[i].querySelector("img").width / items[i].querySelector("img").height),
        };
      }, index);
      assert.deepEqual(state.shown.map((o) => o > 0.95), rests.map((_, i) => i === index), `text at scene ${index + 1}: ${state.shown}`);
      assert.ok(state.whole, `photo ${index + 1} is not whole inside its frame`);
      assert.ok(Math.abs(state.shape - 1) < 0.02, `photo ${index + 1} is squeezed`);
    }
  });
  if (!size.touch) await check(`${size.name}: the line of calculators slides left and stops under the mouse`, async () => {
    const track = page.locator("#calculators .shelf");
    await track.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }));
    await page.mouse.move(2, 2);
    // Distance travelled, allowing for the jump of one set when the loop wraps.
    const travel = () => track.evaluate(async (e) => {
      let total = 0, last = e.scrollLeft;
      for (let i = 0; i < 10; i += 1) {
        await new Promise((done) => setTimeout(done, 100));
        if (Math.abs(e.scrollLeft - last) < 300) total += e.scrollLeft - last;
        last = e.scrollLeft;
      }
      return total;
    });
    await page.waitForTimeout(400);
    assert.ok((await travel()) > 10, "it does not slide to the left by itself");
    await track.hover();
    await page.waitForTimeout(900);
    assert.ok(Math.abs(await travel()) < 2, "it keeps sliding under the mouse");
    await page.mouse.move(2, 2);
  });
  if (!size.touch) await check(`${size.name}: the line of calculators runs right to left as the page scrolls down`, async () => {
    const moved = await page.evaluate(async () => {
      const track = document.querySelector("#calculators .shelf");
      const wait = (ms) => new Promise((done) => setTimeout(done, ms));
      track.scrollIntoView({ block: "center", behavior: "instant" });
      await wait(700);
      let total = 0, last = track.scrollLeft;
      for (let i = 0; i < 6; i += 1) {
        scrollBy({ top: 40, behavior: "instant" });
        await wait(100);
        if (Math.abs(track.scrollLeft - last) < 300) total += track.scrollLeft - last;
        last = track.scrollLeft;
      }
      return total;
    });
    assert.ok(moved > 60, `the line moved ${Math.round(moved)}px`);
  });
  await check(`${size.name}: every calculator on the line can be brought to the middle`, async () => {
    await page.evaluate(() => document.querySelector("#calculators .shelf").scrollIntoView({ block: "center", behavior: "instant" }));
    const bad = await page.evaluate(async () => {
      const problems = [];
      const track = document.querySelector("#calculators .shelf");
      track.closest("section").dataset.plHold = "";
      const cards = [...track.children].filter((e) => !e.hasAttribute("aria-hidden"));
      if (cards.length !== 6) problems.push(`${cards.length} cards`);
      for (const [i, card] of cards.entries()) {
        track.classList.add("dragging");
        track.scrollTo({ left: card.offsetLeft + card.offsetWidth / 2 - track.clientWidth / 2, behavior: "instant" });
        await new Promise((done) => setTimeout(done, 120));
        const off = card.offsetLeft + card.offsetWidth / 2 - track.scrollLeft - track.clientWidth / 2;
        if (Math.abs(off) > 2) problems.push(`card ${i + 1} stops ${Math.round(off)}px off the middle`);
        const img = card.querySelector("img");
        if (img.scrollWidth > card.clientWidth || img.clientHeight < 60) problems.push(`card ${i + 1}: the photo does not fit`);
      }
      track.classList.remove("dragging");
      delete track.closest("section").dataset.plHold;
      return problems;
    });
    assert.deepEqual(bad, []);
  });
  if (size.width >= 900) await check(`${size.name}: the contact booklet lays each account out flat in turn`, async () => {
    const bad = await page.evaluate(async () => {
      const problems = [];
      const root = document.querySelector("[data-fold]");
      if (!root.classList.contains("folding")) return ["the booklet is not folding"];
      const pin = root.firstElementChild;
      const start = root.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(pin).top);
      const travel = root.offsetHeight - pin.offsetHeight;
      for (const [share, flat] of [[0, [0, 1, 2]], [0.3, [1, 2, 3]], [0.6, [2, 3, 4]], [0.95, [3, 4, 5]]]) {
        scrollTo({ top: start + travel * share, behavior: "instant" });
        await new Promise((done) => setTimeout(done, 350));
        const leaves = [...root.querySelectorAll("[data-leaf]")];
        for (const i of flat) {
          const box = leaves[i].getBoundingClientRect();
          if (Math.abs(box.width - leaves[i].offsetWidth) > 4) problems.push(`at ${share}, panel ${i} is not flat`);
          if (box.left < 0 || box.right > innerWidth) problems.push(`at ${share}, panel ${i} is off the screen`);
          if (leaves[i].scrollHeight > leaves[i].clientHeight + 2) problems.push(`at ${share}, panel ${i} does not fit its contents`);
        }
      }
      return problems;
    });
    assert.deepEqual(bad, []);
  });
  if (size.width >= 900) await check(`${size.name}: pressing a logo on a booklet panel does not move the page`, async () => {
    const moved = await page.evaluate(async () => {
      const root = document.querySelector("[data-fold]");
      const pin = root.firstElementChild;
      scrollTo({ top: root.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(pin).top), behavior: "instant" });
      await new Promise((done) => setTimeout(done, 400));
      const link = root.querySelectorAll("[data-leaf]")[2].querySelector(".social");
      const block = (event) => event.preventDefault();
      link.addEventListener("click", block);
      window.__probe = { y: scrollY, link, block };
      const box = link.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    });
    await page.mouse.move(moved.x, moved.y);
    await page.mouse.down();
    await page.waitForTimeout(250);
    const shift = await page.evaluate(() => Math.abs(scrollY - window.__probe.y));
    await page.mouse.up();
    await page.evaluate(() => window.__probe.link.removeEventListener("click", window.__probe.block));
    assert.ok(shift <= 1, `the page jumped ${Math.round(shift)}px`);
  });
  if (!size.touch) await check(`${size.name}: the arrow keys never run out of calculators`, async () => {
    const track = page.locator("#calculators .shelf");
    await track.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }));
    await track.focus();
    await page.keyboard.press("Shift");
    for (let i = 0; i < 16; i += 1) {
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(800);
    }
    const room = await track.evaluate((e) => e.scrollWidth - e.clientWidth - e.scrollLeft);
    await track.evaluate((e) => e.blur());
    assert.ok(room > 200, `only ${Math.round(room)}px left before the end of the line`);
  });
  // Alignment is measured at rest. The scroll linked motion only scales and moves, so it cannot
  // change the layout; it is checked on its own above.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await check(`${size.name}: edges line up with the page grid`, async () => {
    const off = await page.evaluate((desktop) => {
      const problems = [];
      const visible = (e) => e.offsetParent !== null;
      const wrapOf = (e) => e.closest("section, footer, .nav").querySelector(".wrap").getBoundingClientRect();
      const lefts = [".head h2", ".watch h2", ".frame.booklet", ".item .shot img", ".keychains", ".sold", ".nav .brand"];
      const rights = [".nav .mbtn", ".sold", ".works", ".works .past img", ".panel", ".keychains"];
      if (desktop) {
        rights.push(".page", "[data-count-again]", ".cases");
        // The shared column lines: halves and their subdivisions.
        const line = (n) => (wrapOf(document.querySelector("#calq")).width + 24) * (n / 12);
        const starts = { ".sold .term": 6, ".item .about": 2, ".item .more": 6, "#labs .works": 4, ".keychains li + li": 6, ".keychains li p": [3, 9] };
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
      const groups = { card: ".card", "card name": ".card h3", "card facts": ".card .rows", "hero button": ".hero .btn", "case colour": "#tools .choices .mbtn", "keychain photo": ".keychains img", "keychain caption": ".keychains p", "labs photo": ".works img" };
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
      const sameHeight = [".card", ".card .rows", ".hero .btn", ".keychains img"];
      for (const selector of sameHeight) {
        const heights = [...document.querySelectorAll(selector)].map((e) => e.getBoundingClientRect());
        const byRow = new Map();
        for (const box of heights) byRow.set(Math.round(box.top + scrollY), [...(byRow.get(Math.round(box.top + scrollY)) ?? []), box.height]);
        for (const [row, list] of byRow) if (Math.max(...list) - Math.min(...list) > 1) problems.push(`${selector}: heights differ in the row at ${row}`);
      }
      if (desktop) {
        // Split rows: the two columns share their top and, where a frame stretches, their bottom.
        const pair = [...document.querySelectorAll(".works img")].map((e) => e.getBoundingClientRect().height);
        if (Math.abs(pair[0] - pair[1]) > 1) problems.push(`the two Labs photos are ${pair[0].toFixed(1)} and ${pair[1].toFixed(1)}px tall`);
        for (const item of document.querySelectorAll(".item")) {
          const tops = [...item.children].map((e) => e.getBoundingClientRect().top);
          if (Math.max(...tops) - Math.min(...tops) > 1) problems.push(`${item.querySelector("h3").textContent}: the photo and its text start at different heights`);
        }
        for (const row of document.querySelectorAll(".tool:has(.booklet), #prints .row:not(.head), #labs .row:not(.head)")) {
          const [a, b] = [...row.children].map((e) => e.getBoundingClientRect());
          if (Math.abs(a.top - b.top) > 1) problems.push(`${row.className} in #${row.closest("section").id}: columns start ${(a.top - b.top).toFixed(1)}px apart`);
          if (Math.abs(a.bottom - b.bottom) > 1) problems.push(`${row.className} in #${row.closest("section").id}: columns end ${(a.bottom - b.bottom).toFixed(1)}px apart`);
        }
      }
      return problems;
    }, wide);
    assert.deepEqual(off, []);
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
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
    assert.ok(report.count >= 7, `only ${report.count} buttons found`);
    assert.ok(report.webgl <= 1, `${report.webgl} WebGL contexts were made`);
    // The page itself opens no WebGL context: one worker owns the only one and serves every button and the dock.
    assert.equal(report.webgl, 0, "a WebGL context was opened on the page itself");
    assert.equal(page.workers().length, size.plain ? 0 : 1, "metal workers");
    if (size.plain) assert.equal(report.animated, 0, "animated canvases with the metal switched off");
    else assert.ok(report.animated >= report.count, `${report.animated} animated canvases for ${report.count} buttons`);
  });
  await check(`${size.name}: text on yellow is black`, async () => {
    const light = await page.evaluate(() =>
      [...document.querySelectorAll(".sun *")]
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
    // Scroll linked motion is held still for these, or photos below the fold would show part way in.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await page.waitForTimeout(300);
    for (const id of ["home", "calq", "calculators", "tools", "prints", "labs", "free", "contact"]) {
      const box = await page.evaluate((i) => {
        const r = document.getElementById(i).getBoundingClientRect();
        return { x: 0, y: r.top + scrollY, width: r.width, height: r.height };
      }, id);
      await page.screenshot({ path: join(shots, `${size.name}-${id}.png`), fullPage: true, clip: box });
    }
    await page.emulateMedia({ reducedMotion: "no-preference" });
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
  await check(`${size.name}: colour picker swaps the case`, async () => {
    await page.locator('#tools [data-pick]').nth(1).click();
    const keys = await page.locator("#tools [data-key]").evaluateAll((all) => all.map((e) => e.hidden));
    assert.equal(keys.filter((hidden) => !hidden).length, 1);
    assert.equal(keys[1], false);
  });
  await check(`${size.name}: one sound engine starts with the first tap, and there is no sound switch`, async () => {
    assert.equal(await page.evaluate(() => window.__audio), 1);
    assert.equal(await page.locator("[data-sound], .sound").count(), 0);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).length), 0);
  });
  await check(`${size.name}: every contact button opens its page in a new tab`, async () => {
    const links = await page.locator(".page-links a").evaluateAll((all) => all.map((a) => [a.href, a.target]));
    assert.deepEqual(links.map(([href]) => href), [
      "https://www.facebook.com/engr.guides", "https://www.instagram.com/engr.guides/",
      "https://www.facebook.com/calqph", "https://www.instagram.com/calq.ph/",
      "https://www.facebook.com/vertex.prints.alangilan", "https://www.instagram.com/vertexprintsalangilan/",
      "https://www.facebook.com/engr.labs3d", "https://www.instagram.com/engr.labs/",
      "https://shopee.ph/engr.guides", "https://vt.tiktok.com/ZS95ce7pjkQJ5-B5ajq/",
    ]);
    assert.ok(links.every(([, target]) => target === "_blank"));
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

// Without scripts, and for visitors who ask for less motion, everything shows at once and stays still.
for (const mode of [{ name: "reduced motion", reducedMotion: "reduce" }, { name: "no JavaScript", javaScriptEnabled: false }]) {
  const { name, ...options } = mode;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, ...options });
  const page = await context.newPage();
  await page.goto(`${base}/`, { waitUntil: "load" });
  await check(`${name}: every part of the page shows without scrolling to it`, async () => {
    const hidden = await page.locator("[data-reveal], [data-reveal] li, [data-reveal] dl > div, [data-reveal] tr, .head > *").evaluateAll((all) =>
      all.filter((e) => getComputedStyle(e).opacity !== "1").map((e) => e.className || e.textContent.trim().slice(0, 24)),
    );
    assert.deepEqual(hidden, []);
  });
  if (options.reducedMotion) await check(`${name}: the opening scene and the photos stay put on scroll`, async () => {
    await page.evaluate(() => scrollTo({ top: 400, behavior: "instant" }));
    await page.waitForTimeout(400);
    const moved = await page.locator(".hero .word, .hero .calc, .hero .unit, .sc-photo").evaluateAll((all) =>
      all.filter((e) => getComputedStyle(e).transform !== "none").map((e) => e.className || e.alt),
    );
    assert.deepEqual(moved, []);
  });
  await context.close();
}

await browser.close();
server?.close();
console.log(failures.length ? `\n${failures.length} checks failed` : "\nall checks passed");
process.exitCode = failures.length ? 1 : 0;
