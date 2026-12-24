// How a print is made, as one short 3D scene drawn on a canvas: a gear is sketched on paper, rises
// into a solid model, is cut into layers, is printed layer by layer, and turns round finished.
// It only runs while it is on screen. The steps under it light up in time.
import { fitCanvas, whileVisible } from "./near.js";
import { LOOP, STEPS, layersAt, stepAt } from "./making-steps.js";
import { TAU, clamp, createCamera, gearLoop, mix, ramp, rect, ring, smooth } from "./making-draw.js";

const LAYERS = 18;
const DISC_LAYERS = 11; // the toothed part; the rest is the hub
const THICK = 0.052;
const HEIGHT = LAYERS * THICK;
const OUTER = 1.12;
const TEETH = 16;
const HUB = 0.46;
const BORE = 0.2;
const BED = 1.7;
const EDGE = 3; // px kept free around the bed

const gear = gearLoop(OUTER, OUTER * 0.83, TEETH);
const bore = ring(BORE, 24);
const hub = ring(HUB, 40);
const holes = Array.from({ length: 6 }, (_, i) => {
  const a = ((i + 0.5) / 6) * TAU;
  return ring(0.13, 16, Math.cos(a) * 0.68, Math.sin(a) * 0.68);
});
const loopsOf = (layer) => (layer < DISC_LAYERS ? [gear, bore, ...holes] : [hub, bore]);

const plastic = ramp([150, 78, 8], [240, 158, 44], [255, 226, 160]);
const plasticDim = ramp([136, 68, 4], [224, 142, 34], [250, 214, 142]);
const clay = ramp([104, 104, 108], [186, 186, 190], [250, 250, 252]);
const metal = ramp([40, 40, 42], [128, 128, 132], [236, 236, 240]);
const brass = ramp([112, 74, 20], [206, 154, 62], [255, 226, 150]);
const steel = ramp([34, 34, 36], [70, 70, 74], [150, 150, 156]);

/** The pencil strokes of the sketch, in the order they are drawn: points, weight. */
const strokes = [
  [[[-1.42, 0], [1.42, 0]], 0.7],
  [[[0, -1.32], [0, 1.32]], 0.7],
  [[...bore, bore[0]], 1.4],
  [[...hub, hub[0]], 1.4],
  ...holes.map((hole) => [[...hole, hole[0]], 1.2]),
  [[...gear, gear[0]], 1.9],
];
const lengthOf = (points) => points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0);
const strokeLengths = strokes.map(([points]) => lengthOf(points));
const inkTotal = strokeLengths.reduce((a, b) => a + b);

export function initMaking(root) {
  const canvas = root.querySelector("[data-making-canvas]");
  const labels = [...root.querySelectorAll("[data-making-step]")];
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let g;
  let kit;
  let w = 0;
  let h = 0;
  let time = 0;
  let lit = -1;

  const size = () => {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    g = fitCanvas(canvas, w, h);
    g.lineJoin = g.lineCap = "round";
    kit = createCamera(g);
    kit.cam.cx = w / 2;
  };

  /** Draws the view in just enough that no corner of the bed is cut off by the edge of the canvas. */
  const keepBedInside = () => {
    const { cam, project } = kit;
    const room = (at, centre, size) => (at > centre ? size - EDGE - centre : centre - EDGE) / Math.max(1, Math.abs(at - centre));
    const corners = [[-BED, -BED], [BED, -BED], [BED, BED], [-BED, BED]].map(([x, y]) => project(x, y, -0.1));
    cam.scale *= Math.min(1, ...corners.flatMap(([x, y]) => [room(x, cam.cx, w), room(y, cam.cy, h)]));
  };
  const bed = (alpha) => {
    keepBedInside();
    g.globalAlpha = alpha;
    kit.slab([rect(-BED, -BED, BED, BED)], -0.1, 0, steel, "#2b2925");
    g.beginPath();
    for (let i = -6; i <= 6; i += 1) {
      const at = (i / 7) * BED;
      kit.path([[at, -BED], [at, BED]], 0, false);
      kit.path([[-BED, at], [BED, at]], 0, false);
    }
    g.strokeStyle = "rgb(255 255 255 / 0.09)";
    g.lineWidth = 1;
    g.stroke();
    g.globalAlpha = 1;
  };

  const shadow = (strength, spread = 1.1) => {
    for (const [k, a] of [[1.24, 0.05], [1.19, 0.06], [1.14, 0.07], [1.09, 0.08], [1.04, 0.1], [0.99, 0.12]]) {
      kit.plane([ring(OUTER * k * spread * 0.94, 36, 0.07, 0.05)], 0, `rgb(0 0 0 / ${a * strength})`);
    }
  };

  const paper = (alpha, drawn) => {
    g.globalAlpha = alpha;
    kit.plane([rect(-1.52, -1.42, 1.6, 1.5)], -0.002, "rgb(0 0 0 / 0.35)");
    kit.plane([rect(-1.56, -1.47, 1.56, 1.47)], 0, "#fbf9f4");
    let ink = drawn * inkTotal;
    let tip = null;
    strokes.forEach(([points, weight], i) => {
      if (ink <= 0) return;
      const share = Math.min(1, ink / strokeLengths[i]);
      ink -= strokeLengths[i];
      const shown = [points[0]];
      let left = share * strokeLengths[i];
      for (let n = 1; n < points.length && left > 0; n += 1) {
        const [a, b] = [points[n - 1], points[n]];
        const step = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const k = Math.min(1, left / step);
        shown.push([mix(a[0], b[0], k), mix(a[1], b[1], k)]);
        left -= step;
      }
      tip = shown.at(-1);
      kit.line(shown, 0.001, "#2b2b30", weight * (w > 700 ? 1.25 : 0.9));
    });
    g.globalAlpha = 1;
    return tip;
  };

  const pencil = (tip, lift) => {
    const [x, y] = kit.project(tip[0], tip[1], lift);
    const s = kit.cam.scale / 100;
    g.save();
    g.translate(x, y);
    g.rotate(0.62);
    g.scale(s, s);
    const part = (fill, points) => {
      g.beginPath();
      points.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
      g.fillStyle = fill;
      g.fill();
    };
    part("#2b2b30", [[0, 0], [-2.4, -8], [2.4, -8]]);
    part("#ecd0a4", [[-2.4, -8], [2.4, -8], [7, -24], [-7, -24]]);
    part("#e08a1e", [[-7, -24], [-2.4, -24], [-2.4, -128], [-7, -128]]);
    part("#ffbc54", [[-2.4, -24], [2.4, -24], [2.4, -128], [-2.4, -128]]);
    part("#ffd590", [[2.4, -24], [7, -24], [7, -128], [2.4, -128]]);
    part("#c9c9cf", [[-7, -128], [7, -128], [7, -138], [-7, -138]]);
    part("#e9a0a4", [[-7, -138], [7, -138], [7, -150], [-7, -150]]);
    g.restore();
  };

  /** The soft dark where the hub meets the toothed part. */
  const seat = (strength = 1) => {
    for (const r of [1.22, 1.13, 1.05]) kit.plane([ring(HUB * r, 36)], DISC_LAYERS * THICK, `rgb(40 20 0 / ${0.09 * strength})`);
  };

  /** The model as a smooth solid, up to a given height. Drawn in slices so it hides itself correctly. */
  const solid = (height) => {
    if (height <= 0.004) return;
    const edge = "rgb(20 20 24 / 0.45)";
    for (let i = 0; i * THICK < height; i += 1) {
      const z = i * THICK;
      const top = Math.min(height, z + THICK);
      const last = top === height || i === DISC_LAYERS - 1 || i === LAYERS - 1;
      kit.slab(loopsOf(i), z, top, clay, "#e6e6ea");
      if (!last) continue;
      for (const loop of loopsOf(i)) kit.line(loop, top, edge, 1, true);
      if (i === DISC_LAYERS - 1 && height > top) seat();
    }
  };

  /** One layer of the print. A share under 1 shows only the part the nozzle has passed. */
  const layer = (index, z, share = 1, paint = null) => {
    const loops = loopsOf(index);
    const walls = paint ?? (index % 2 ? plasticDim : plastic);
    const top = paint ? "#e4e4e8" : index === LAYERS - 1 || index === DISC_LAYERS - 1 || share < 1 ? "#f9b654" : "#e79c33";
    if (share < 1) {
      const reach = OUTER * 1.2;
      const wedge = [[0, 0]];
      const steps = Math.max(2, Math.ceil(share * 40));
      for (let i = 0; i <= steps; i += 1) wedge.push([Math.cos((i / steps) * share * TAU) * reach, Math.sin((i / steps) * share * TAU) * reach]);
      g.save();
      g.beginPath();
      kit.path(wedge, z + THICK);
      kit.path(wedge, z);
      g.clip();
    }
    kit.slab(loops, z, z + THICK, walls, top);
    if (share < 1) g.restore();
  };

  const stack = (count) => {
    for (let i = 0; i < count; i += 1) {
      if (i === DISC_LAYERS) seat();
      layer(i, i * THICK);
    }
  };

  /** The print head: brass nozzle, heater block, cooling fins, and the rail it rides on. */
  const head = (x, y, z, alpha = 1) => {
    if (alpha <= 0) return;
    g.globalAlpha = alpha;
    const at = (loop) => loop.map(([a, b]) => [a + x, b + y]);
    const cone = (r0, r1, z0, z1, paint, top) => {
      // Built around the origin, then moved, so the taper stays centred on the nozzle.
      const n = 18;
      const low = at(ring(r0, n));
      const high = at(ring(r1, n));
      for (let i = 0; i < n; i += 1) {
        const j = (i + 1) % n;
        const a = (i + 0.5) / n * TAU;
        const facing = Math.sin(a + kit.cam.yaw);
        if (facing <= -0.1) continue;
        g.beginPath();
        const quad = [[low[i], z0], [low[j], z0], [high[j], z1], [high[i], z1]].map(([p, q]) => kit.project(p[0], p[1], q));
        quad.forEach((q, k) => (k ? g.lineTo(...q) : g.moveTo(...q)));
        g.closePath();
        g.fillStyle = g.strokeStyle = paint(clamp(0.5 - Math.cos(a + kit.cam.yaw + 0.5) * 0.5));
        g.lineWidth = 0.6;
        g.fill();
        g.stroke();
      }
      if (top) kit.plane([high], z1, top);
    };
    cone(0.018, 0.085, z, z + 0.13, brass);
    cone(0.085, 0.085, z + 0.13, z + 0.18, brass, "#c9973f");
    kit.slab([at(rect(-0.17, -0.12, 0.17, 0.12))], z + 0.18, z + 0.36, metal, "#c4c4ca");
    cone(0.05, 0.05, z + 0.36, z + 0.42, metal);
    for (let i = 0; i < 5; i += 1) cone(0.15, 0.15, z + 0.42 + i * 0.085, z + 0.47 + i * 0.085, metal, "#a9a9af");
    const top = z + 0.86;
    kit.slab([rect(-2.6, y - 0.07, 2.6, y + 0.07)], top + 0.03, top + 0.15, steel, "#5a5a60");
    kit.slab([at(rect(-0.24, -0.17, 0.24, 0.17))], top, top + 0.26, steel, "#4a4a50");
    // The filament coming down into the head.
    const [ax, ay] = kit.project(x, y, top + 0.26);
    g.beginPath();
    g.moveTo(ax, ay);
    g.quadraticCurveTo(ax + kit.cam.scale * 0.1, ay - kit.cam.scale * 0.9, ax + kit.cam.scale * 0.9, -20);
    g.strokeStyle = "#ffbc54";
    g.lineWidth = Math.max(2, kit.cam.scale * 0.03);
    g.stroke();
    g.globalAlpha = 1;
  };

  const paint = () => {
    const { index, share } = stepAt(time);
    const { cam } = kit;
    const base = Math.min(w / 4.8, h / 3.95);
    g.clearRect(0, 0, w, h);
    cam.scale = base;
    cam.lift = 0.3;
    cam.cy = h * 0.55;
    const name = STEPS[index].name;

    if (name === "sketch") {
      const enter = smooth(share / 0.1);
      cam.pitch = 1.24;
      cam.yaw = -0.16;
      cam.lift = 0;
      cam.cy = h * 0.5;
      bed(1);
      const tip = paper(enter, clamp((share - 0.08) / 0.8));
      if (tip) pencil(tip, smooth((share - 0.88) / 0.12) * 1.6);
    } else if (name === "model") {
      const move = smooth(share / 0.55);
      cam.pitch = mix(1.24, 0.66, move);
      cam.yaw = mix(-0.16, 0.5, smooth(share));
      cam.lift = 0.3 * move;
      cam.cy = h * mix(0.5, 0.55, move);
      bed(1);
      paper(1 - smooth((share - 0.55) / 0.35), 1);
      shadow(smooth((share - 0.2) / 0.5));
      solid(HEIGHT * smooth((share - 0.14) / 0.6));
    } else if (name === "slice") {
      cam.yaw = 0.5;
      cam.pitch = mix(0.66, 0.5, smooth(share / 0.4)) + 0.12 * smooth((share - 0.75) / 0.25);
      const open = smooth((share - 0.08) / 0.4) * (1 - smooth((share - 0.7) / 0.2));
      const gone = smooth((share - 0.9) / 0.1);
      cam.lift = 0.3 + open * 0.45;
      bed(1);
      shadow(1 - gone);
      g.globalAlpha = 1 - gone;
      for (let i = 0; i < LAYERS; i += 1) {
        // The layers part from the top down, like a deck being fanned.
        const z = i * THICK + i * open * 0.062;
        layer(i, z, 1, clay);
        g.lineWidth = 1;
        for (const loop of loopsOf(i).slice(0, 1)) kit.line(loop, z + THICK, `rgb(255 188 84 / ${0.25 + open * 0.75})`, 1 + open * 0.5, true);
      }
      g.globalAlpha = 1;
    } else if (name === "print") {
      cam.pitch = 0.62;
      cam.yaw = 0.5;
      const arrive = smooth(share / 0.06);
      const leave = smooth((share - 0.95) / 0.05);
      const { full, part } = layersAt((share - 0.05) / 0.9, LAYERS);
      bed(1);
      shadow(smooth(share / 0.2));
      stack(full);
      if (part > 0.01) layer(full, full * THICK, part);
      const a = part * TAU;
      const r = (full < DISC_LAYERS ? OUTER * 0.72 : HUB * 0.72) + (full < DISC_LAYERS ? 0.2 : 0.06) * Math.sin(part * TAU * 9);
      head(Math.cos(a) * r, Math.sin(a) * r, Math.min(LAYERS, full + 1) * THICK + (1 - arrive) * 1.8 + leave * 1.8, 1);
    } else {
      const turn = smooth(share / 0.85);
      cam.yaw = 0.5 + turn * TAU * 0.5;
      cam.pitch = mix(0.62, 0.5, Math.sin(clamp(share / 0.85) * Math.PI));
      cam.scale = base * mix(1, 1.13, smooth(share / 0.35)) * mix(1, 1 / 1.13, smooth((share - 0.8) / 0.2));
      const gone = smooth((share - 0.92) / 0.08);
      bed(1);
      g.globalAlpha = 1 - gone;
      shadow(1 - gone);
      stack(LAYERS);
      g.globalAlpha = 1;
    }
    if (still.matches || index === lit) return;
    lit = index;
    labels.forEach((label, i) => (i === index ? label.setAttribute("aria-current", "step") : label.removeAttribute("aria-current")));
  };

  const wake = whileVisible(
    canvas,
    (dt) => {
      time = (time + dt) % LOOP;
      paint();
    },
    () => !still.matches,
  );

  // Standing still, it shows the finished part and every step at full strength.
  const settle = () => {
    root.classList.toggle("playing", !still.matches);
    if (still.matches) {
      time = LOOP - STEPS.at(-1).seconds + 0.01;
      labels.forEach((label) => label.removeAttribute("aria-current"));
      lit = -1;
    }
    paint();
    wake();
  };

  root.classList.add("ready");
  size();
  settle();
  new ResizeObserver(() => {
    if (canvas.clientWidth === w && canvas.clientHeight === h) return;
    size();
    paint();
  }).observe(canvas);
  still.addEventListener("change", settle);
  // Used by the browser checks to look at one moment of the scene.
  root.addEventListener("making:seek", (event) => {
    time = event.detail;
    paint();
  });
}
