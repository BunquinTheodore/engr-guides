// Browser checks against the built site, served with the production headers.
// Uses the installed Chrome. Set SHOTS=<dir> to also save screenshots,
// or BASE_URL=<url> to test a deployed copy instead of ./dist.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { chromium } from "playwright-core";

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
  { name: "tablet", width: 768, height: 1024 },
  { name: "phone", width: 390, height: 844, touch: true },
  { name: "small", width: 320, height: 640, touch: true },
];

const server = process.env.BASE_URL ? null : await serve();
const base = process.env.BASE_URL ?? `http://127.0.0.1:${server.address().port}`;
const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const failures = [];

async function check(name, run) {
  try {
    await run();
    console.log("ok  ", name);
  } catch (error) {
    failures.push(name);
    console.log("FAIL", name, "\n     ", error.message.split("\n").slice(0, 4).join(" "));
  }
}

for (const size of SIZES) {
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    hasTouch: Boolean(size.touch),
    isMobile: Boolean(size.touch),
    deviceScaleFactor: size.touch ? 2 : 1,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("requestfailed", (r) => !r.url().endsWith(".mp4") && errors.push(`failed ${r.url()}`));
  page.on("response", (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  await page.goto(base, { waitUntil: "load" });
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

  // Walk down the page so lazy images and reveals run.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += size.height / 2) {
    await page.evaluate((top) => scrollTo({ top, behavior: "instant" }), y);
    await page.waitForTimeout(90);
  }
  await page.waitForTimeout(3500);

  await check(`${size.name}: no console errors or bad responses`, () => assert.deepEqual(errors, []));
  await check(`${size.name}: no sideways overflow`, async () => {
    const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    assert.ok(scroll <= inner, `${scroll} > ${inner}`);
  });
  await check(`${size.name}: every visible image decoded`, async () => {
    const broken = await page.evaluate(() =>
      [...document.images].filter((i) => i.offsetParent && !i.closest(".shelf") && !i.naturalWidth).map((i) => i.alt),
    );
    assert.deepEqual(broken, []);
  });
  await check(`${size.name}: the right navigation shows`, async () => {
    assert.equal(await page.locator(".dock").isVisible(), size.width < 768);
    assert.equal(await page.locator(".nav").isVisible(), size.width >= 768);
  });

  if (shots) {
    for (const id of ["home", "story", "calq", "calculators", "tools", "prints", "labs", "free", "contact"]) {
      await page.evaluate((i) => document.getElementById(i).scrollIntoView({ behavior: "instant" }), id);
      await page.waitForTimeout(500);
      await page.locator(`#${id}`).screenshot({ path: join(shots, `${size.name}-${id}.png`) });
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
  await check(`${size.name}: sound can be turned off`, async () => {
    await page.locator("[data-sound]").click();
    assert.equal(await page.locator("[data-sound]").textContent(), "Sound off");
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
