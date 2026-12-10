// One time step: turns the raw brand files (kept outside the repo) into the
// masters in src/assets. Usage: node scripts/prepare-assets.mjs <rawDir> <video>
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { cutout, inkMask } from "./pixels.mjs";

const [raw, video] = process.argv.slice(2);
if (!raw || !video) throw new Error("usage: prepare-assets.mjs <rawDir> <video>");

sharp.cache(false);
sharp.concurrency(1);

const OUT = "src/assets";
const TMP = ".frames";
mkdirSync(OUT, { recursive: true });
mkdirSync(TMP, { recursive: true });

const drive = (name) => join(raw, "Drive Download", name);
const post = (n) => join(raw, "Skincare Post", `${n}.png`);
const engr = (n) => join(raw, "Engr", `${n}.png`);

async function rgba(image) {
  const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

const fromRaw = ({ data, width, height }) => sharp(data, { raw: { width, height, channels: 4 } });

async function save(image, name) {
  await image.png({ compressionLevel: 9 }).toFile(join(OUT, `${name}.png`));
  console.log("asset", name);
}

/** Cut the product off its flat background, trim, and cap the height. */
async function product(source, name, isBackground, { region, height = 900 } = {}) {
  const base = sharp(source).toColourspace("srgb");
  const cropped = region ? base.extract(region) : base;
  // Resize first so the flood fill works on a small buffer.
  const small = await cropped.resize({ height: 1400, withoutEnlargement: true }).png().toBuffer();
  const cut = cutout(await rgba(sharp(small)), isBackground);
  const trimmed = await fromRaw(cut).trim().png().toBuffer();
  await save(sharp(trimmed).resize({ height, withoutEnlargement: true }), name);
}

const near = (value) => (r, g, b) => r > value && g > value && b > value;
const studio = near(232);
const promo = (r, g, b) =>
  studio(r, g, b) ||
  // orange and peach poster background
  (r > 232 && g > 150 && b < 225 && r - b > 40 && g - b > 12) ||
  // wooden podium
  (r > 150 && r < 245 && g > 100 && g < 200 && b > 60 && b < 160 && r - g > 30 && g - b > 20);

const box = (left, top, right, bottom) => ({ left, top, width: right - left, height: bottom - top });

// CALQ and Canon product cutouts
await product(drive("Black 0.png"), "calq-black", studio);
await product(drive("Pink 0.png"), "calq-pink", studio);
await product(drive("Black 4.png"), "calq-black-angle", studio);
await product(drive("Pink 4.png"), "calq-pink-angle", studio);
await save(sharp(drive("01.png")).resize({ width: 1800 }), "calq-closeup");
await product(drive("F-789SGA-TBK front_no case.jpeg"), "canon-789", near(240), { height: 640 });

const calc = (n, name, region) => product(post(n), name, promo, { region, height: 640 });
await calc(1, "casio-570es", box(643, 257, 896, 905));
await calc(12, "casio-991cw", box(760, 330, 1030, 890));
await calc(5, "canon-789-ii", box(582, 125, 935, 905));
await calc(7, "canon-989x", box(537, 138, 903, 888));
await calc(2, "karce-s991", box(722, 410, 1016, 975));

// Study tools
await save(sharp(post(14)).extract(box(410, 566, 994, 892)), "formula-booklet");
await save(sharp(post(15)).extract(box(20, 360, 745, 1050)), "formula-open");
await save(sharp(post(18)).extract(box(146, 468, 934, 1030)), "formula-page");
await save(sharp(post(20)).extract(box(100, 462, 1080, 1080)), "guidelines");
await save(sharp(post(23)).extract(box(250, 270, 860, 1080)), "kc30");
for (const [n, name] of [[7, "case-black"], [8, "case-pink"], [9, "case-yellow"], [10, "case-beige"]]) {
  await save(sharp(engr(n)).extract(box(60, 62, 240, 250)), name);
}
await save(sharp(engr(4)).extract(box(40, 90, 260, 300)), "keychain-engr");
await save(sharp(engr(11)).extract(box(30, 80, 250, 300)), "keychain-hardhat");

// Logos become single colour masks so they follow the text colour.
async function logo(file, name, isInk) {
  // The JPEG exports carry a faint border, so drop the outer pixels.
  const inner = await sharp(drive(file)).resize({ width: 736 }).png().toBuffer();
  const small = await sharp(inner).extract(box(8, 8, 728, 726)).png().toBuffer();
  const mask = inkMask(await rgba(sharp(small)), isInk);
  const trimmed = await fromRaw(mask).trim().png().toBuffer();
  await save(sharp(trimmed), name);
}
const dark = (r, g, b) => 255 - (r + g + b) / 3;
await logo("IMG_5399.JPG", "logo-engr", (r, g, b) => (dark(r, g, b) - 130) * 3);
await logo("IMG_5400.JPG", "logo-labs", (r) => (r - 60) * 1.6);
await logo("IMG_5401.JPG", "logo-vertex", (r, g, b) => (dark(r, g, b) - 40) * 2);
await logo("IMG_5402.JPG", "logo-calq", (r, g, b) => (255 - b - 20) * 1.6);
await save(sharp(drive("IMG_5399.JPG")).resize(512), "brand-engr");

// Frames that only exist inside the promo video
function frame(seconds, name) {
  const file = join(TMP, `${name}.png`);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(seconds), "-i", video, "-frames:v", "1", file]);
  return file;
}
await save(sharp(frame(38, "pad")).extract(box(392, 30, 570, 346)), "light-pad");
await save(sharp(frame(74.5, "shop")).extract(box(320, 64, 422, 194)), "vertex-shop");
await save(sharp(frame(97, "chess")).extract(box(340, 0, 540, 184)), "labs-chess");
await save(sharp(frame(101, "polaroids")).extract(box(22, 86, 628, 228)), "labs-prints");
await save(sharp(frame(59, "poster")), "video-poster");

rmSync(TMP, { recursive: true, force: true });
