// A twisting figure of eight made of tiles, drawn by hand on two canvases: the strand that runs
// behind the word and the strand that runs in front of it. It draws itself on when first seen, then
// keeps travelling. Scrolling and dragging pull it along. On tall screens the loop stands upright.
import { PHONE, fitCanvas, whileVisible } from "./near.js";
import { figures } from "./ribbon-figures.js";

const TILES = 26;
const GAP = 0.09; // share of a tile left open between two of them
const SAMPLES = 360;
const CRUISE = 0.55; // tiles per second
const DRAW_ON = 1.9; // seconds for the loop to draw itself
const DEPTH = 0.62; // how far the strands stand apart, as a share of the half width
// No black tiles: they would run into the black letters they cross.
const COLOURS = ["#ffffff", "#e8892b", "#ffe3b0", "#ffffff", "#d9741a", "#f2dadd"];
const TAU = Math.PI * 2;

const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (v) => {
  const x = clamp(v);
  return x * x * (3 - 2 * x);
};

// Tile outline with rounded corners, in tile space: along 0 to 1, across -1 to 1.
const OUTLINE = (() => {
  const points = [];
  const r = 0.09;
  for (const [cx, cy, start] of [[1 - r, 1 - 2 * r, 0], [r, 1 - 2 * r, 1], [r, 2 * r - 1, 2], [1 - r, 2 * r - 1, 3]]) {
    for (let k = 0; k <= 3; k += 1) {
      const a = ((start + k / 3) * Math.PI) / 2;
      points.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * 2]);
    }
    // A few points along each long edge, so it follows the bend.
    if (start === 0) points.push([0.7, 1], [0.5, 1], [0.3, 1]);
    if (start === 2) points.push([0.3, -1], [0.5, -1], [0.7, -1]);
  }
  return points;
})();

export function initRibbon(root) {
  const back = root.querySelector("[data-ribbon-back]");
  const front = root.querySelector("[data-ribbon-front]");
  const box = root.querySelector("[data-ribbon-word]");
  const mark = box.firstElementChild;
  const still = matchMedia(`(prefers-reduced-motion: reduce), ${PHONE}`); // on phones the loop is a still drawing
  root.classList.add("ready");

  let w = 0;
  let h = 0;
  let gBack;
  let gFront;
  let shape;
  let table = [];
  let offset = 0;
  let speed = CRUISE;
  let drawn = still.matches ? DRAW_ON : 0;
  let clock = 0;
  let aim = 0;
  let sway = 0;

  const size = () => {
    w = root.clientWidth;
    h = box.offsetTop + box.offsetHeight;
    gBack = fitCanvas(back, w, h);
    gFront = fitCanvas(front, w, h);
    for (const c of [back, front]) Object.assign(c.style, { width: `${w}px`, height: `${h}px` });
    const upright = h > w * 0.85;
    const [long, short] = upright ? [h, w] : [w, h];
    const b = Math.min(short * (upright ? 0.33 : 0.325), long * 0.2);
    const a = Math.min(long * (upright ? 0.36 : 0.42), b * 2.15);
    shape = { a, b, band: b * 0.31, upright, cx: w / 2, cy: box.offsetTop + box.offsetHeight / 2 };
    // The word fills the space inside the loop.
    root.style.setProperty("--word", `${Math.round(upright ? Math.min(w * 0.36, a * 0.7) : a * 0.62)}px`);
    // Equal steps along the curve, so every tile is the same length.
    let length = 0;
    let before = null;
    const steps = [];
    for (let i = 0; i <= SAMPLES; i += 1) {
      const t = (i / SAMPLES) * TAU;
      const p = [a * Math.cos(t), b * Math.sin(2 * t)];
      if (before) length += Math.hypot(p[0] - before[0], p[1] - before[1]);
      steps.push(length);
      before = p;
    }
    table = [];
    for (let i = 0, k = 0; i <= SAMPLES; i += 1) {
      const want = (i / SAMPLES) * length;
      while (k < SAMPLES - 1 && steps[k + 1] < want) k += 1;
      table.push(((k + (want - steps[k]) / (steps[k + 1] - steps[k] || 1)) / SAMPLES) * TAU);
    }
  };

  const angleAt = (s) => {
    const x = (((s % 1) + 1) % 1) * SAMPLES;
    const i = Math.floor(x);
    return table[i] + ((table[i + 1] ?? TAU) - table[i]) * (x - i);
  };
  // The band turns over once where it crosses in front of the word, showing its edge there so the
  // word stays readable, and once more low on the far loop.
  const twistAt = (t) =>
    Math.PI * (smooth((t - 0.95) / 1.25) + smooth((t - 4.95) / 1.15)) + 0.22 * Math.sin(2 * t + clock * 0.5);

  /** A point of the band: s along the loop, v across it from -1 to 1. */
  const place = (s, v, out) => {
    const t = angleAt(s);
    const { a, b, band, upright, cx, cy } = shape;
    const dx = -a * Math.sin(t);
    const dy = 2 * b * Math.cos(2 * t);
    const l = Math.hypot(dx, dy) || 1;
    const twist = twistAt(t);
    const flat = Math.cos(twist) * band * v;
    let x = a * Math.cos(t) + (-dy / l) * flat;
    const y = b * Math.sin(2 * t) + (dx / l) * flat;
    let z = a * DEPTH * Math.sin(t) + Math.sin(twist) * band * v;
    // The whole loop sways a little about its upright axis.
    const c = Math.cos(sway);
    const n = Math.sin(sway);
    [x, z] = [x * c + z * n, z * c - x * n];
    const near = (a * 5) / (a * 5 - z);
    out[0] = cx + (upright ? -y : x) * near;
    out[1] = cy + (upright ? x : y) * near;
    out[2] = z;
    return out;
  };

  const spot = [0, 0, 0];
  const trace = (g, points, s0, length, flip) => {
    points.forEach(([u, v], i) => {
      place(s0 + u * length, v * flip, spot);
      if (i) g.lineTo(spot[0], spot[1]);
      else g.moveTo(spot[0], spot[1]);
    });
  };

  const drawTile = (k, shown) => {
    const pitch = 1 / TILES;
    const s0 = (k + offset) * pitch;
    const start = (((s0 % 1) + 1) % 1);
    // While it draws itself on, the loop grows from the front crossing.
    const grown = clamp((shown - ((start + 0.75) % 1)) * TILES);
    if (grown <= 0.02) return;
    const length = pitch * (1 - GAP) * grown;
    const middle = s0 + length / 2;
    const t = angleAt(middle);
    const facing = Math.cos(twistAt(t));
    const depth = Math.sin(t);
    const g = depth > 0 ? gFront : gBack;
    // Seen from behind, the tile is turned round so its figure never reads mirrored.
    const flip = facing < 0 ? -1 : 1;
    const id = ((k % TILES) + TILES) % TILES;
    const colour = COLOURS[id % COLOURS.length];
    g.beginPath();
    trace(g, OUTLINE, s0, length, 1);
    g.closePath();
    g.fillStyle = colour;
    g.fill();
    if (grown === 1 && Math.abs(facing) > 0.2) {
      g.strokeStyle = "#1c1a17";
      g.lineWidth = Math.max(1, shape.band * 0.034);
      g.lineJoin = g.lineCap = "round";
      g.beginPath();
      for (const line of figures[id % figures.length]) {
        const flat = line.map(([x, y]) => [0.5 + (x - 0.5) * 0.8, (y - 0.5) * 2 * 0.68]);
        trace(g, flat, s0, length, shape.upright ? -flip : flip);
      }
      g.stroke();
    }
    // Shade as the band turns edge on, and let the far strand sink back.
    const shade = (1 - Math.abs(facing)) * 0.34 + (depth < 0 ? -depth * 0.12 : 0);
    g.beginPath();
    trace(g, OUTLINE, s0, length, 1);
    g.closePath();
    g.fillStyle = `rgb(60 30 0 / ${shade.toFixed(3)})`;
    g.fill();
  };

  const paint = () => {
    gBack.clearRect(0, 0, w, h);
    gFront.clearRect(0, 0, w, h);
    const shown = smooth(drawn / DRAW_ON) * 1.05;
    const order = Array.from({ length: TILES }, (_, k) => k).sort(
      (p, q) => Math.sin(angleAt((p + offset + 0.5) / TILES)) - Math.sin(angleAt((q + offset + 0.5) / TILES)),
    );
    for (const k of order) drawTile(k, shown);
  };

  let grab = null;
  const wake = whileVisible(
    box,
    (dt) => {
      clock += dt;
      drawn = Math.min(DRAW_ON, drawn + dt);
      // Pulled or pushed, it eases back to its own pace.
      if (!grab) speed += (CRUISE - speed) * (1 - Math.exp(-dt / 0.5));
      offset = (offset + speed * dt) % TILES;
      sway += (aim + Math.sin(clock * 0.45) * 0.1 - sway) * (1 - Math.exp(-dt / 0.35));
      paint();
    },
    () => !still.matches,
  );

  const perTile = () => (shape.a * 4.9) / TILES;
  front.addEventListener("pointerdown", (event) => {
    if (still.matches || event.button) return;
    grab = { x: event.clientX, at: performance.now(), sign: event.offsetY < shape.cy ? 1 : -1 };
    front.setPointerCapture(event.pointerId);
    root.classList.add("dragging");
  });
  front.addEventListener("pointermove", (event) => {
    aim = event.pointerType === "mouse" ? (event.offsetX / w - 0.5) * 0.5 : 0;
    if (!grab) return;
    const now = performance.now();
    const dt = Math.max(0.008, (now - grab.at) / 1000);
    const pulled = ((event.clientX - grab.x) * grab.sign) / perTile() / dt;
    speed += (Math.max(-14, Math.min(14, pulled)) - speed) * 0.4;
    grab.x = event.clientX;
    grab.at = now;
  });
  const drop = () => {
    grab = null;
    root.classList.remove("dragging");
  };
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) front.addEventListener(type, drop);
  front.addEventListener("pointerleave", () => (aim = 0));

  let pageY = scrollY;
  addEventListener(
    "scroll",
    () => {
      const moved = scrollY - pageY;
      pageY = scrollY;
      if (!grab) speed = Math.max(-7, Math.min(7, speed + moved * 0.012));
    },
    { passive: true },
  );

  const refresh = () => {
    size();
    paint();
  };
  new ResizeObserver(() => root.clientWidth !== w && refresh()).observe(root);
  addEventListener("resize", refresh);
  still.addEventListener("change", () => {
    drawn = DRAW_ON;
    paint();
    wake();
  });
  refresh();
  wake();
}
