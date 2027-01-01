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
  { name: "sideways", width: 844, height: 390, touch: true, plain: true },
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

  const wide = size.width >= 900;
  const phone = size.width < 768 || size.name === "sideways"; // no bar, nothing pinned
  await check(`${size.name}: the whole first screen shows, nothing under the bar`, async () => {
    const boxes = await page.evaluate(() => {
      const box = (e) => e && e.offsetParent !== null && e.getBoundingClientRect().toJSON();
      const nodes = [...document.querySelectorAll(".hero .word, .hero h1, .hero .slogan, .hero .hero-actions, .hero img")];
      return {
        items: nodes.map((n) => ({ name: n.alt || n.textContent.trim().slice(0, 24), ...box(n) })),
        nav: box(document.querySelector(".nav")),
      };
    });
    const top = boxes.nav ? boxes.nav.bottom : 0;
    const bottom = size.height;
    assert.ok(boxes.items.length >= 5, "hero items found");
    for (const item of boxes.items) {
      assert.ok(item.top >= top - 0.5, `${item.name} starts at ${Math.round(item.top)}, above ${Math.round(top)}`);
      assert.ok(item.bottom <= bottom + 0.5, `${item.name} ends at ${Math.round(item.bottom)}, below ${Math.round(bottom)}`);
      assert.ok(item.left >= 0 && item.right <= size.width, `${item.name} leaves the screen sideways`);
    }
  });
  await check(`${size.name}: the logo stands in front of the name, on a yellow field`, async () => {
    assert.equal(await page.locator(".hero-mark img").getAttribute("alt"), "Engineer Guides logo");
    const g = await page.evaluate(() => {
      const rect = (s) => document.querySelector(s).getBoundingClientRect().toJSON();
      return { img: rect(".hero .emblem img"), hero: rect(".hero"), wrap: rect(".hero .wrap"), engr: rect(".hero .engr"), guides: rect(".hero .guides"), across: getComputedStyle(document.querySelector(".hero-mark")).display === "flex", z: getComputedStyle(document.querySelector(".hero .emblem")).zIndex };
    });
    assert.equal(g.across, size.width >= 600 && size.width / size.height >= 1.25, "one line on wide screens, stacked on tall ones");
    assert.equal(g.z, "1", "the logo is not above the words");
    const middle = (g.img.left + g.img.right) / 2;
    if (g.across) {
      assert.ok(g.img.left < g.engr.right && g.img.right > g.guides.left, "the logo does not overlap both words");
      assert.ok(Math.abs(middle - (g.engr.right + g.guides.left) / 2) <= g.img.width * 0.08, "the logo is not over the space between the words");
      assert.ok(Math.abs(g.engr.top - g.guides.top) <= 2, "the two words do not stand on one line");
    } else if (size.width < 600) {
      // The phone design: the name reads whole, with the logo under it.
      assert.ok(g.img.top >= g.guides.bottom - 8, "the logo covers the name");
      assert.ok(Math.abs(middle - (g.wrap.left + g.wrap.right) / 2) <= 4, "the logo is not centred");
    } else {
      assert.ok(g.img.top < g.engr.bottom && g.img.bottom > g.guides.top, "the logo does not overlap both words");
      assert.ok(Math.abs(middle - (g.wrap.left + g.wrap.right) / 2) <= 2, "the logo is not centred");
    }
    const pixel = await pixelReader(page, size.touch ? 2 : 1);
    for (const [x, y] of [[4, g.hero.top + 8], [size.width - 4, g.hero.top + 8]]) assert.ok(isColour(pixel(x, y), SUN), `the opening screen is not yellow at ${x},${Math.round(y)}`);
  });
  await check(`${size.name}: no sound engine before the first tap`, async () => {
    assert.equal(await page.evaluate(() => window.__audio), 0);
  });

  // The opening scene comes apart as it scrolls away: the words move out and the logo rises.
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
        const pieces = [".hero .engr", ".hero .guides", ".hero .emblem img"].map(x);
        return { pieces: pieces.map((p) => [p.left, p.right]), scroll: document.documentElement.scrollWidth, inner: document.documentElement.clientWidth };
      });
    };
    const rest = await at(0);
    assert.equal(await page.locator(".hero .emblem").evaluate((e) => getComputedStyle(e).animationName), "rise", "the logo does not rise on scroll");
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
      [...document.querySelectorAll("[data-reveal], [data-reveal] :is(.rows > li, .head > *)")]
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
        // The showcase, the line of calculators and the study tools move their photos through a frame; each has its own check.
        if (!img.offsetParent || img.closest(".showcase, .shelf, .fold, .kit")) continue;
        const name = img.alt || img.currentSrc;
        const style = getComputedStyle(img);
        const box = img.getBoundingClientRect();
        const section = img.closest("section, footer").getBoundingClientRect();
        if (style.objectFit === "cover") problems.push(`${name}: object-fit cover`);
        const file = await pixels(img.currentSrc);
        const real = file.width;
        // The hero photo is tilted on phones, so its layout size is read, not the outline around the tilt.
        const shape = img.closest(".hero") ? img.offsetWidth / img.offsetHeight : box.width / box.height;
        const natural = file.width / file.height;
        if (Math.abs(shape / natural - 1) > 0.012) problems.push(`${name}: shown at ${shape.toFixed(3)}, picture is ${natural.toFixed(3)}`);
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
        // The logos on the crossing tapes run off the edge of the screen on purpose.
        if (!logo.offsetParent || logo.closest(".tape")) continue;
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
  if (!phone) await check(`${size.name}: the showcase brings in each photo whole, with its own text`, async () => {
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
  // Brings one chapter of the study tools to rest. The lengths match REST and MOVE in tools.js.
  const toChapter = async (index) => {
    await page.evaluate((i) => {
      const root = document.querySelector(".kit");
      const pin = root.firstElementChild;
      const share = (i * 1.3 + 0.275) / Number(root.style.getPropertyValue("--units"));
      const top = root.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(pin).top);
      scrollTo({ top: top + (root.offsetHeight - pin.offsetHeight) * share, behavior: "instant" });
    }, index);
    await page.waitForTimeout(700);
  };
  if (phone) await check(`${size.name}: no scene holds the screen, and every product photo is whole`, async () => {
    assert.equal(await page.locator(".pinned").count(), 0, "a scene is pinned on a phone");
    // A panel that holds at the top must show all of itself: the next one covers whatever runs past it.
    const bad = await page.evaluate(() =>
      [...document.querySelectorAll(".kit-item, .sc-item")]
        .filter((card) => getComputedStyle(card).position === "sticky")
        .flatMap((card) => {
          const floor = card.getBoundingClientRect().bottom + 1;
          return [...card.querySelectorAll("h2, h3, p, li, dd")].filter((e) => e.getBoundingClientRect().bottom > floor).map((e) => `covered: ${e.textContent.trim().slice(0, 30)}`);
        }),
    );
    for (const photo of await page.locator(".kit img, .showcase [data-sc-item] img").all()) {
      await photo.scrollIntoViewIfNeeded();
      await page.waitForTimeout(150);
      const box = await photo.boundingBox();
      if (!box || box.width < 40 || box.x < -1 || box.x + box.width > size.width + 1) bad.push(`${await photo.getAttribute("alt")}: ${JSON.stringify(box)}`);
    }
    assert.deepEqual(bad, []);
  });
  if (!phone) await check(`${size.name}: the study tools show each product whole, clear of its text`, async () => {
    assert.equal(await page.locator(".kit.pinned").count(), 1, "the stage is not pinned");
    const bad = [];
    for (const [i, photos] of [[0, 1], [1, 2], [2, 1], [3, 3], [4, 2]]) {
      await toChapter(i);
      bad.push(...(await page.evaluate(({ i, photos }) => {
        const problems = [];
        const pin = document.querySelector(".kit-pin").getBoundingClientRect();
        const floor = pin.bottom;
        const items = [...document.querySelectorAll("[data-kit-item]")];
        const shown = [...document.querySelectorAll(".kit img")].filter((e) => getComputedStyle(e).visibility === "visible");
        if (shown.length !== photos) problems.push(`chapter ${i + 1}: ${shown.length} photos instead of ${photos}`);
        const cases = [...document.querySelectorAll(".trio img")].map((e) => e.getBoundingClientRect());
        if (i === 3 && Math.max(...cases.map((c) => c.height)) - Math.min(...cases.map((c) => c.height)) > 1.5) problems.push("the three cases differ in height");
        if (i === 3 && innerWidth >= 1280 && Math.abs(cases[0].width - 190) > 1.5) problems.push(`the cases are ${Math.round(cases[0].width)}px wide, not the medium 190`);
        const texts = [...items[i].querySelectorAll("[data-kit-text] :is(h2, h3, h4, p, li, button)")].map((e) => [e.textContent.trim(), e.getBoundingClientRect()]);
        for (const [name, t] of texts) {
          if (t.left < -0.5 || t.right > pin.right + 0.5 || t.top < pin.top || t.bottom > floor + 0.5) problems.push(`chapter ${i + 1}: "${name}" is not whole on the stage`);
        }
        for (const img of shown) {
          const b = img.getBoundingClientRect();
          if (b.width < 40 || b.left < 0 || b.right > pin.right || b.top < pin.top || b.bottom > floor) problems.push(`chapter ${i + 1}: ${img.alt} is not whole on the stage`);
          if (Math.abs(b.width / b.height / (img.getAttribute("width") / img.getAttribute("height")) - 1) > 0.03) problems.push(`chapter ${i + 1}: ${img.alt} is squeezed`);
          // The leather cases are the one exception: their only photos are 152px wide and the owner asked for them big.
          if (!img.closest(".trio") && img.clientWidth > Number(img.getAttribute("width")) + 1) problems.push(`chapter ${i + 1}: ${img.alt} is enlarged`);
          for (const [name, t] of texts) if (b.left < t.right && b.right > t.left && b.top < t.bottom - 1 && b.bottom > t.top + 1) problems.push(`chapter ${i + 1}: ${img.alt} covers "${name}"`);
        }
        return problems;
      }, { i, photos })));
    }
    assert.deepEqual(bad, []);
  });
  await check(`${size.name}: the two printing tapes cross and run in opposite directions`, async () => {
    await page.evaluate(() => document.querySelector(".tapes").scrollIntoView({ block: "center", behavior: "instant" }));
    const read = () => page.evaluate(() => [...document.querySelectorAll(".tape-run")].map((e) => new DOMMatrix(getComputedStyle(e).transform).e));
    const before = await read();
    await page.waitForTimeout(500);
    const moved = (await read()).map((x, i) => x - before[i]);
    assert.ok(moved[0] * moved[1] < 0, `they moved ${moved.map(Math.round)}`);
  });
  await check(`${size.name}: the four facts run in one line from left to right and rest off screen`, async () => {
    await page.evaluate(() => document.querySelector(".facts-line").scrollIntoView({ block: "center", behavior: "instant" }));
    await page.mouse.move(2, 2);
    await page.waitForTimeout(400);
    const read = () => page.evaluate(() => {
      const run = document.querySelector(".facts-run");
      const lists = [...run.children].map((e) => e.getBoundingClientRect());
      return {
        x: new DOMMatrix(getComputedStyle(run).transform).e,
        rows: new Set([...run.querySelectorAll("li")].map((e) => Math.round(e.getBoundingClientRect().top))).size,
        read: [...run.children].filter((e) => !e.hasAttribute("aria-hidden")).length,
        // The seam: every copy is the same width and starts where the last one ended, and the others fill the screen.
        seam: Math.max(...lists.slice(1).map((b, i) => Math.abs(b.left - lists[i].right) + Math.abs(b.width - lists[i].width))),
        fills: lists[0].width * (lists.length - 1) >= innerWidth,
        icons: [...run.querySelectorAll('li')].every((e) => e.firstElementChild.matches('svg[aria-hidden]')),
        playing: run.getAnimations()[0]?.playState,
        // Neighbours differ in colour all the way along, seams included, and touch.
        turns: [...run.querySelectorAll("li")].every((e, i, all) => {
          if (!i) return true;
          const before = all[i - 1];
          const touching = Math.abs(e.getBoundingClientRect().left - before.getBoundingClientRect().right) < 0.5;
          return touching && getComputedStyle(e).backgroundColor === ["rgb(255, 188, 84)", "rgb(28, 26, 23)"][i % 2] && getComputedStyle(e).color === ["rgb(0, 0, 0)", "rgb(255, 255, 255)"][i % 2];
        }),
      };
    });
    const first = await read();
    await page.waitForTimeout(500);
    const second = await read();
    const moved = second.x - first.x;
    assert.ok(moved > 5 || moved < -200, `it moved ${moved.toFixed(1)}px`); // a big step back is the loop starting over
    assert.deepEqual([first.rows, first.read, first.fills, first.icons, first.turns, first.playing], [1, 1, true, true, true, "running"]);
    assert.ok(first.seam < 0.5, `the copies are ${first.seam}px out of step`);
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await page.waitForTimeout(300);
    assert.equal((await read()).playing, "paused");
  });
  await check(`${size.name}: every section meets the next without an empty band`, async () => {
    const bands = await page.evaluate(() => {
      const blocks = [...document.querySelectorAll("main > section, #contact > .fold, .foot")].filter((e) => e.getClientRects().length).map((e) => [e.id || e.className, e.getBoundingClientRect()]);
      const strip = document.querySelector(".facts-line").getBoundingClientRect().bottom;
      return [
        ...blocks.slice(1).map(([name, box], i) => [name, Math.round(box.top - blocks[i][1].bottom)]),
        ["under the moving strip", Math.round(document.querySelector("#labs").getBoundingClientRect().top - strip)],
      ].filter(([, gap]) => Math.abs(gap) > 1);
    });
    assert.deepEqual(bands, []);
  });
  await check(`${size.name}: the tapes run right into the Vertex Prints text without covering it`, async () => {
    const gap = await page.evaluate(() => {
      const words = Math.min(...[...document.querySelectorAll(".prints-row > *")].map((e) => e.getBoundingClientRect().top));
      return words - document.querySelector(".tapes").getBoundingClientRect().bottom;
    });
    assert.ok(gap >= 12 && gap <= 48, `the text starts ${Math.round(gap)}px under the tapes`);
  });
  await check(`${size.name}: the four free entries stand evenly between the heading and the two buttons`, async () => {
    const found = await page.evaluate(() => {
      const box = (e) => e.getBoundingClientRect();
      const count = (list, side) => new Set(list.map((e) => Math.round(e[side]))).size;
      const entries = [...document.querySelectorAll(".loop-facts > div")].map(box);
      const buttons = [...document.querySelectorAll(".loop-text .mbtn")];
      const [intro, facts, actions] = [".loop-intro", ".loop-facts", ".loop-text .actions"].map((s) => box(document.querySelector(s)));
      const middle = (left, right) => (left + right) / 2;
      const wrap = box(document.querySelector(".loop-text"));
      return {
        layout: [count(entries, "left"), count(entries, "top")],
        labels: buttons.map((e) => e.textContent.trim()),
        ordered: intro.bottom < facts.top && facts.bottom < actions.top,
        off: middle(box(buttons[0]).left, box(buttons.at(-1)).right) - middle(wrap.left, wrap.right),
      };
    });
    assert.deepEqual(found.layout, size.width < 600 ? [1, 4] : size.width < 900 ? [2, 2] : [4, 1]);
    assert.deepEqual(found.labels, ["Open the Gdrive", "Watch tutorials"]);
    assert.ok(found.ordered, "the heading, the entries and the buttons are out of order");
    if (size.width >= 600) assert.ok(Math.abs(found.off) <= 1, `the buttons are ${found.off.toFixed(1)}px off the middle`);
  });
  await check(`${size.name}: the chess set photo is simply there`, async () => {
    const chess = await page.evaluate(() => {
      const e = document.querySelector(".works .chess");
      const chain = [e, ...e.querySelectorAll("*"), e.parentElement];
      return { moving: chain.some((x) => x.getAnimations().length), reveal: Boolean(e.closest("[data-reveal]")), opacity: chain.map((x) => getComputedStyle(x).opacity).join() };
    });
    assert.ok(!chess.moving && !chess.reveal && /^1(,1)*$/.test(chess.opacity), JSON.stringify(chess));
  });
  await check(`${size.name}: the map buttons open the Vertex Prints place`, async () => {
    const links = await page.locator('a[href*="google.com/maps"]').evaluateAll((all) => all.map((a) => [a.textContent.trim(), a.href.includes("/place/VERTEX+PRINT/"), a.target, a.rel.includes("noopener")].join("|")));
    assert.deepEqual([...new Set(links)], ["Find Vertex Prints|true|_blank|true"]);
  });
  await check(`${size.name}: the printing scene plays its five steps in order and rests off screen`, async () => {
    await page.evaluate(() => document.querySelector(".making-view").scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForFunction(() => document.querySelector("#labs.ready"));
    const seen = [];
    for (const time of [1, 5, 8, 14, 21]) {
      seen.push(await page.evaluate((t) => {
        const root = document.querySelector("#labs");
        root.dispatchEvent(new CustomEvent("making:seek", { detail: t }));
        const canvas = root.querySelector(".making-view");
        const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
        let ink = 0;
        for (let i = 3; i < data.length; i += 400) if (data[i]) ink += 1;
        return [root.querySelector("[aria-current] h4").textContent, ink > 100];
      }, time));
    }
    assert.deepEqual(seen, ["Sketch", "3D Model", "Slicing", "Printing", "Finished Part"].map((name) => [name, true]));
    const frame = () => page.locator(".making-view").evaluate((c) => c.toDataURL());
    const before = await frame();
    await page.waitForTimeout(400);
    assert.ok(before !== (await frame()), "it does not move by itself");
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await page.waitForTimeout(300);
    const away = await frame();
    await page.waitForTimeout(400);
    assert.ok(away === (await frame()), "it keeps running off screen");
    assert.equal(await page.locator("#labs button").count(), 0, "there is a control in the section");
  });
  await check(`${size.name}: the ribbon runs behind and in front of the word Free`, async () => {
    await page.evaluate(() => document.querySelector(".loop-word").scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForFunction(() => document.querySelector(".loop.ready"));
    await page.waitForTimeout(2400);
    const state = await page.evaluate(async () => {
      const canvases = [...document.querySelectorAll(".loop > canvas")];
      const picture = () => canvases.map((c) => c.toDataURL());
      const before = picture();
      await new Promise((done) => setTimeout(done, 300));
      const word = document.querySelector(".loop-mark").getBoundingClientRect();
      const cut = canvases.some((c) => c.getContext("2d").getImageData(0, 0, c.width, 2).data.some(Boolean));
      return { moves: picture().every((p, i) => p !== before[i]), inside: word.left >= 0 && word.right <= innerWidth, cut, z: canvases.map((c) => getComputedStyle(c).zIndex) };
    });
    assert.deepEqual(state, { moves: !phone, inside: true, cut: false, z: ["-1", "1"] });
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
      if (cards.length !== 7) problems.push(`${cards.length} cards`);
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
  // The scenes hear about the change with a later frame, then lay themselves out plainly.
  await page.waitForFunction(() => !document.querySelector(".pinned"), null, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(300);
  await check(`${size.name}: edges line up with the page grid`, async () => {
    const off = await page.evaluate((desktop) => {
      const problems = [];
      const visible = (e) => e.offsetParent !== null;
      const wrapOf = (e) => e.closest("section, footer, .nav").querySelector(".wrap").getBoundingClientRect();
      const lefts = [".head:not(.head-mid) h2", ".kit-top .head > :first-child", ".kit-facts", ".loop-intro", ".prints-who", ".making-steps", ".labs-who", ".sold", ".nav .brand"];
      const rights = [".nav .mbtn", ".works", ".works .past img", ".prints-what", ".making-steps", ".loop-facts", ".sold"];
      if (desktop) {
        // The shared column lines: halves and their subdivisions.
        const line = (n) => (wrapOf(document.querySelector("#calq")).width + 24) * (n / 12);
        const starts = { ".sold .proofs .fact": 6, "#labs .works .chess": 4, ".kit-top .head > p:not(.one-line)": 6, ".prints-what": 5, ".loop-facts": 0 };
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
      const groups = { card: ".card", "card name": ".card h3", "card facts": ".card .rows", "keychain photo": ".keychains img", "keychain caption": ".keychains p", "labs photo": ".works img" };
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
      const sameHeight = [".card", ".card .rows", ".keychains img"];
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
        for (const row of document.querySelectorAll("#prints .row:not(.head), #labs .row:not(.head)")) {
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
  await check(`${size.name}: every button is liquid metal in the colour of its section, with a clear label`, async () => {
    const report = await page.evaluate(() => {
      const problems = [];
      const buttons = [...document.querySelectorAll("button, a.mbtn")].filter((e) => e.offsetParent !== null);
      for (const button of buttons) {
        const label = button.textContent.trim();
        const style = getComputedStyle(button);
        const canvas = button.querySelector(":scope > canvas.metal");
        const chrome = style.backgroundImage.includes("conic-gradient") && style.backgroundImage.includes("linear-gradient");
        if (!button.classList.contains("mbtn")) problems.push(`${label}: not a metal button`);
        if (!chrome) problems.push(`${label}: no CSS chrome underneath`);
        if (canvas && (canvas.width < 2 || getComputedStyle(canvas).position !== "absolute")) problems.push(`${label}: metal canvas is not laid over the button`);
        // Black on light sections, white on dark ones.
        const rgb = (value) => value.match(/[\d.]+/g).slice(0, 3).map(Number);
        const surface = rgb(style.getPropertyValue("--surface"));
        const wanted = Math.max(...surface) < 100 ? "rgb(255, 255, 255)" : "rgb(0, 0, 0)";
        if (style.color !== wanted) problems.push(`${label}: label is ${style.color} on ${surface}`);
        let ground = button.parentElement;
        while (ground && getComputedStyle(ground).backgroundColor === "rgba(0, 0, 0, 0)") ground = ground.parentElement;
        const behind = ground ? rgb(getComputedStyle(ground).backgroundColor) : [255, 255, 255];
        if (!button.closest(".pinned") && behind.join() !== surface.join()) problems.push(`${label}: cast in ${surface} but sits on ${behind}`);
      }
      return { problems, count: buttons.length, animated: document.querySelectorAll(".has-metal > canvas.metal").length, webgl: window.__webgl };
    });
    assert.deepEqual(report.problems, []);
    assert.ok(report.count >= 2, `only ${report.count} buttons found`);
    assert.ok(report.webgl <= 1, `${report.webgl} WebGL contexts were made`);
    // The page itself opens no WebGL context: one worker owns the only one and serves every button.
    assert.equal(report.webgl, 0, "a WebGL context was opened on the page itself");
    assert.equal(page.workers().length, size.plain ? 0 : 1, "metal workers");
    if (size.plain) assert.equal(report.animated, 0, "animated canvases with the metal switched off");
    else assert.ok(report.animated >= report.count, `${report.animated} animated canvases for ${report.count} buttons`);
  });
  await check(`${size.name}: the Engr. Labs heading is whole on one line`, async () => {
    const line = await page.evaluate(() => {
      const heading = document.querySelector("#labs h3");
      const range = document.createRange();
      range.selectNodeContents(heading);
      const box = range.getBoundingClientRect();
      return { rows: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size, over: box.right - heading.getBoundingClientRect().right };
    });
    assert.equal(line.rows, 1);
    assert.ok(line.over <= 1, `it runs ${Math.round(line.over)}px past its column`);
  });
  if (wide) await check(`${size.name}: the printing scene and its steps fit one screen`, async () => {
    const tall = await page.evaluate(() => document.querySelector(".making-steps").getBoundingClientRect().bottom - document.querySelector(".making-view").getBoundingClientRect().top);
    assert.ok(tall <= size.height - 64, `they need ${Math.round(tall)}px of ${size.height - 64}`);
  });
  if (!phone) await check(`${size.name}: the bar takes the colour under it and stays readable`, async () => {
    const report = await page.evaluate(async () => {
      const problems = [];
      const bar = document.querySelector(".nav");
      const rgb = (value) => value.match(/[\d.]+/g).slice(0, 3).map(Number);
      const light = (c) => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
      const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
      const seen = new Set();
      const visit = async (top, name, want) => {
        scrollTo({ top, behavior: "instant" });
        await new Promise((done) => setTimeout(done, 1000));
        // A busy machine can need longer than a second to scroll, draw and fade; the colour it settles on counts.
        const stage = name.startsWith(".") ? document.querySelector(name.split(" ")[0]) : null;
        // The colour it should settle on: the one asked for, or the one the playing scene names.
        const aim = () => {
          if (want) return want.join();
          if (!stage?.matches(".pinned")) return null;
          const probe = document.body.appendChild(document.createElement("i"));
          probe.style.color = stage.dataset.bar;
          const colour = rgb(getComputedStyle(probe).color).join();
          probe.remove();
          return colour;
        };
        for (let i = 0; aim() && i < 15 && rgb(getComputedStyle(bar).backgroundColor).join() !== aim(); i += 1) await new Promise((done) => setTimeout(done, 200));
        const back = rgb(getComputedStyle(bar).backgroundColor);
        seen.add(back.join());
        for (const link of bar.querySelectorAll("a:not(.mbtn)")) {
          const ratio = contrast(rgb(getComputedStyle(link).color), back);
          if (ratio < 4.5) problems.push(`${name}: ${link.textContent} has a contrast of ${ratio.toFixed(1)}`);
        }
        const ink = getComputedStyle(bar.querySelector(".mbtn")).color;
        if (contrast(rgb(ink), back) < 4.5) problems.push(`${name}: the button label is hard to read`);
        const scene = name.startsWith(".") && document.querySelector(name.split(" ")[0]);
        if (scene && scene.matches(".pinned")) {
          const probe = document.createElement("i");
          probe.style.color = scene.dataset.bar;
          document.body.append(probe);
          if (rgb(getComputedStyle(probe).color).join() !== back.join()) problems.push(`${name}: the bar does not match the stage ${scene.dataset.bar}`);
          probe.remove();
        }
        if (want && back.join() !== want.join()) problems.push(`${name}: the bar is ${back}, not ${want}`);
      };
      const topOf = (selector) => document.querySelector(selector).getBoundingClientRect().top + scrollY;
      const white = [255, 255, 255];
      const sun = [255, 188, 84];
      const dark = [28, 26, 23];
      await visit(0, "opening", sun);
      await visit(topOf("#calculators") + 100, "calculators", dark);
      await visit(topOf("#prints") + 100, "prints", white);
      await visit(topOf("#labs") + 100, "labs", dark);
      await visit(topOf("#free") + 100, "free", sun);
      // The footer only reaches the bar where it is as tall as the window; otherwise the contact fold is still there.
      const reached = topOf(".foot") - (document.documentElement.scrollHeight - innerHeight) <= bar.offsetHeight + 1;
      await visit(document.documentElement.scrollHeight, "end of the page", reached ? dark : [239, 236, 229]);
      for (const scene of [".showcase", ".kit"]) {
        const e = document.querySelector(scene);
        for (let i = 0; i <= 10; i += 1) await visit(topOf(scene) - bar.offsetHeight + ((e.offsetHeight - innerHeight + bar.offsetHeight) * i) / 10, `${scene} at ${i * 10}%`);
      }
      return { problems, colours: seen.size };
    });
    assert.deepEqual(report.problems, []);
    // The taller footer reaches the bar on a laptop, so the fold beige is not seen at the end there.
    assert.ok(report.colours >= 6, `only ${report.colours} colours of the bar were seen`);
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
    assert.equal(await page.locator(".dock").count(), 0, "there is a bottom bar");
    assert.equal(await page.locator(".nav").isVisible(), !phone);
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
  if (!phone) await check(`${size.name}: navigation link reaches its section`, async () => {
    const scope = ".nav";
    await page.locator(`${scope} [data-nav="prints"]`).click();
    await page.waitForFunction(() => Math.abs(document.getElementById("prints").getBoundingClientRect().top) < 120);
    await page.waitForFunction((s) => document.querySelector(`${s} [data-nav="prints"]`).getAttribute("aria-current") === "location", scope);
  });
  if (!size.touch) {
    await check(`${size.name}: cursor ring stays on the pointer over a button`, async () => {
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      const box = await page.locator(".nav .mbtn").boundingBox();
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.mouse.move(x - 5, y);
      await page.mouse.move(x, y);
      await page.waitForTimeout(900);
      const ring = await page.locator(".ring").boundingBox();
      const off = Math.hypot(ring.x + ring.width / 2 - x, ring.y + ring.height / 2 - y);
      assert.ok(off < 6, `ring is ${Math.round(off)}px away`);
    });
  }
  await check(`${size.name}: one sound engine starts with the first tap, and there is no sound switch`, async () => {
    if (phone) await page.locator("h1").click(); // phones have no bar, so nothing above has tapped yet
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
  await check(`${size.name}: focus is never left under the bar`, async () => {
    const hidden = await page.evaluate(async () => {
      const problems = [];
      const top = document.querySelector(".nav").offsetParent ? document.querySelector(".nav").getBoundingClientRect().bottom : 0;
      const bottom = innerHeight;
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
        // The two "send files" lines sit close together for a mouse (24px is enough there).
        .filter((e) => e.getBoundingClientRect().height < (e.closest(".leaf-send, .prints-send") && !matchMedia("(pointer: coarse)").matches ? 24 : 44))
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
    const moved = await page.locator(".hero .word, .hero .emblem, .hero .unit, .sc-photo").evaluateAll((all) =>
      all.filter((e) => getComputedStyle(e).transform !== "none").map((e) => e.className || e.alt),
    );
    assert.deepEqual(moved, []);
  });
  await context.close();
}

// About and FAQ are off the home page until a link opens them, so the checks above skip them.
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto(`${base}/`, { waitUntil: "load" });
  await check("About, FAQ and the brand buttons open from their links and fit the phone", async () => {
    for (const [hash, section] of [["about", "#about"], ["brands", "#about"], ["faq", "#faq"]]) {
      await page.evaluate((h) => (location.hash = h), hash);
      assert.ok(await page.locator(section).isVisible(), `#${hash} did not open ${section}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `#${hash} widens the page`);
    }
    await page.evaluate(() => (location.hash = "home"));
    assert.ok(!(await page.locator("#faq").isVisible()), "FAQ stayed open on the home page");
  });
  await context.close();
}

await browser.close();
server?.close();
console.log(failures.length ? `\n${failures.length} checks failed` : "\nall checks passed");
process.exitCode = failures.length ? 1 : 0;
