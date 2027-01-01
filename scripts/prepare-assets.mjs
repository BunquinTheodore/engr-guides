// One time step: turns the raw brand files (kept outside the repo) into the
// masters in src/assets. Usage: node scripts/prepare-assets.mjs <rawDir> <video> [name...]
//
// Rules for every master: full resolution of its source, never upscaled (but see SMALL), and
// the whole subject inside the picture. A crop that cannot be made without
// cutting the product or keeping poster text is left out of the site.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { cutout, inkMask, largestBlob, shaveFringe } from "./pixels.mjs";

const [raw, video, ...only] = process.argv.slice(2);
if (!raw || !video) throw new Error("usage: prepare-assets.mjs <rawDir> <video> [name...]");

// One image at a time keeps memory low on small machines.
sharp.cache(false);
sharp.concurrency(1);

const OUT = "src/assets";
const TMP = ".frames";
mkdirSync(OUT, { recursive: true });
mkdirSync(TMP, { recursive: true });

const drive = (name) => join(raw, "Drive Download", name);
const post = (n) => join(raw, "Skincare Post", `${n}.png`);
const engr = (n) => join(raw, "Engr", `${n}.png`);
const wanted = (name) => !only.length || only.includes(name);

async function rgba(image) {
  const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

const fromRaw = ({ data, width, height }) => sharp(data, { raw: { width, height, channels: 4 } });

// Three times the largest size any photo is shown at, so masters stay sharp without bloating the repo.
const MAX_EDGE = 2400;

// These ten only exist small, inside 300 and 1080 pixel posters and a 640 by 360 video. They are resampled
// (Lanczos, then a light unsharp mask) to this many times their size, which looks crisper on sharp
// screens than the browser's own enlarging. It adds no detail. DENSER in
// src/components/assets.js names them too, so the page does not lay them out larger. (The cases are shown at 1.75 times
// their real size on purpose, the owner wants them big.)
const SMALL = {
  "case-black": 3.5, "case-yellow": 3.5, "case-beige": 3.5,
  "keychain-engr": 2, "keychain-hardhat": 2, "formula-booklet": 2, "formula-page": 2,
  "light-pad": 2, "labs-chess": 2, "labs-prints": 2,
};
const FROM_VIDEO = new Set(["light-pad", "labs-chess", "labs-prints"]);

async function resample(image, name) {
  let source = await image.png().toBuffer();
  if (FROM_VIDEO.has(name)) {
    // Calm the compression noise first, by mixing in a median filtered copy.
    const own = await sharp(source).ensureAlpha(0.55).png().toBuffer();
    source = await sharp(await sharp(source).median(3).png().toBuffer()).composite([{ input: own }]).removeAlpha().png().toBuffer();
  }
  const { width } = await sharp(source).metadata();
  const large = await sharp(source).resize({ width: Math.round(width * SMALL[name]), kernel: "lanczos3" }).png().toBuffer();
  return sharp(large).sharpen(FROM_VIDEO.has(name) ? { sigma: 1.3, m1: 0.2, m2: 2.2, x1: 3, y2: 7, y3: 9 } : { sigma: 1.1, m1: 0.5, m2: 2.2, x1: 3, y2: 7, y3: 9 });
}

async function save(picture, name) {
  const image = SMALL[name] ? await resample(picture, name) : picture;
  await image
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
    .png({ compressionLevel: 9 }).toFile(join(OUT, `${name}.png`));
  console.log("asset", name);
}

/** Cut the product off its flat background at full size, then trim to its edges. */
async function product(source, name, isBackground, { region, poster = false } = {}) {
  if (!wanted(name)) return;
  const base = sharp(source).toColourspace("srgb");
  let cut = cutout(await rgba(region ? base.extract(region) : base), isBackground);
  // Poster cutouts keep a rim of poster colour and loose specks of text; studio shots do not.
  if (poster) cut = largestBlob(shaveFringe(cut));
  await save(sharp(await fromRaw(cut).trim().png().toBuffer()), name);
}

/** A straight crop. Every box was checked against its source so nothing of the subject is cut. */
async function crop(source, name, region) {
  if (wanted(name)) await save(sharp(source).extract(region), name);
}

/** Keep only what lies inside a polygon, given in source pixels. */
async function polygon(source, name, points) {
  if (!wanted(name)) return;
  const { width, height } = await sharp(source).metadata();
  const shape = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><polygon points="${points.map((p) => p.join(",")).join(" ")}"/></svg>`;
  const masked = await sharp(source).ensureAlpha().composite([{ input: Buffer.from(shape), blend: "dest-in" }]).png().toBuffer();
  await save(sharp(await sharp(masked).trim().png().toBuffer()), name);
}

const near = (value) => (r, g, b) => r > value && g > value && b > value;
const studio = near(232);
const promo = (r, g, b) =>
  studio(r, g, b) ||
  // orange and peach poster background
  (r > 232 && g > 150 && b < 225 && r - b > 40 && g - b > 12) ||
  // wooden podium and the soft shadow on the orange
  (r > 150 && r < 245 && g > 100 && g < 200 && b > 40 && b < 160 && r - g > 30 && g - b > 20);

// The Karce poster casts a deep brown shadow; the calculator itself has no warm colour on its rim.
const warm = (r, g, b) => promo(r, g, b) || (r > 90 && r > g + 12 && g > b + 8 && r - b > 45);

const box = (left, top, right, bottom) => ({ left, top, width: right - left, height: bottom - top });

// CALQ and Canon studio photos, cut out at their full 3833 and 4160 pixel size
await product(drive("Black 0.png"), "calq-black", studio);
await product(drive("Pink 0.png"), "calq-pink", studio);
await product(drive("Black 4.png"), "calq-black-angle", studio);
await product(drive("Pink 4.png"), "calq-pink-angle", studio);
if (wanted("calq-closeup")) await save(sharp(drive("01.png")), "calq-closeup");
await product(drive("F-789SGA-TBK front_no case.jpeg"), "canon-789", near(240));

// These models only exist inside 1080 pixel posters, so they stay at poster size.
const calc = (n, name, region, isBackground = promo) => product(post(n), name, isBackground, { region, poster: true });
await calc(1, "casio-570es", box(630, 240, 910, 925));
await calc(12, "casio-991cw", box(750, 310, 1040, 905));
await calc(5, "canon-789-ii", box(575, 110, 945, 925));
await calc(7, "canon-989x", box(530, 120, 915, 905));
await calc(2, "karce-s991", box(716, 400, 1030, 1030), warm);

// Study tools. The booklet leans, so it is cut along its own four corners.
await polygon(post(14), "formula-booklet", [[408, 586], [989, 568], [989, 957], [414, 977]]);
// Cut just inside the poster's black outline; the site draws its own frame line.
await crop(post(18), "formula-page", box(154, 476, 926, 1022));
// Leather cases. The pink poster's heading overlaps the case, so there is no clean pink photo.
await crop(engr(7), "case-black", box(70, 61, 222, 260));
await crop(engr(9), "case-yellow", box(74, 60, 226, 259));
await crop(engr(10), "case-beige", box(74, 62, 226, 261));
// Keychains: each photo from under the poster's title haze down to above the corner badge,
// both 273 by 162 so they sit as a pair. The whole hand, both tags and both hats are inside.
await crop(engr(4), "keychain-engr", box(0, 96, 273, 258));
await crop(engr(11), "keychain-hardhat", box(0, 78, 273, 240));

// Logos become single colour masks so they follow the text colour.
async function logo(file, name, isInk) {
  if (!wanted(name)) return;
  // The JPEG exports carry a faint border, so drop the outer pixels.
  const { width, height } = await sharp(drive(file)).metadata();
  const edge = Math.ceil(width * 0.012);
  const inner = await sharp(drive(file)).extract(box(edge, edge, width - edge, height - edge)).png().toBuffer();
  const mask = inkMask(await rgba(sharp(inner)), isInk);
  await save(sharp(await fromRaw(mask).trim().png().toBuffer()), name);
}
const dark = (r, g, b) => 255 - (r + g + b) / 3;
await logo("IMG_5399.JPG", "logo-engr", (r, g, b) => (dark(r, g, b) - 130) * 3);
await logo("IMG_5400.JPG", "logo-labs", (r) => (r - 60) * 1.6);
await logo("IMG_5401.JPG", "logo-vertex", (r, g, b) => (dark(r, g, b) - 40) * 2);
await logo("IMG_5402.JPG", "logo-calq", (r, g, b) => (255 - b - 20) * 1.6);
if (wanted("brand-engr")) await save(sharp(drive("IMG_5399.JPG")).resize(512), "brand-engr");

// The opening screen's logo: the ink mask on a white 4 by 5 card.
if (wanted("logo-card")) {
  const art = await sharp(join(OUT, "logo-engr.png")).resize({ width: 1080, height: 1440, fit: "inside" }).png().toBuffer();
  const card = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="1750"><rect width="1400" height="1750" rx="48" fill="#fff"/></svg>');
  await sharp(card).composite([{ input: art }]).png({ compressionLevel: 9 }).toFile(join(OUT, "logo-card.png"));
}

// Frames that only exist inside the 640 by 360 promo video
async function still(seconds, name, region) {
  if (!wanted(name)) return;
  const file = join(TMP, `${name}.png`);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(seconds), "-i", video, "-frames:v", "1", file]);
  await save(region ? sharp(file).extract(region) : sharp(file), name);
}
await still(38, "light-pad", box(345, 28, 580, 330));
await still(97, "labs-chess", box(362, 6, 548, 184));
await still(101, "labs-prints", box(0, 76, 640, 244));

rmSync(TMP, { recursive: true, force: true });
