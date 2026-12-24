// A very small 3D drawing kit on a 2D canvas: a camera, flat slabs with shaded walls, and lines.
// Everything in the scene is a slab seen from above, so painting from the bottom up is always right.

export const TAU = Math.PI * 2;
export const clamp = (v) => Math.min(1, Math.max(0, v));
export const smooth = (v) => {
  const x = clamp(v);
  return x * x * (3 - 2 * x);
};
export const mix = (a, b, t) => a + (b - a) * t;

const LIGHT = 2.25; // where the light comes from: 0 is the right of the screen, half a turn the left
const SHADES = 24;

export function createCamera(g) {
  const cam = { yaw: 0, pitch: 0.6, scale: 100, cx: 0, cy: 0, lift: 0 };
  const FAR = 9;

  /** World to screen. x and y lie on the bed, z is up. */
  const project = (x, y, z) => {
    const c = Math.cos(cam.yaw);
    const s = Math.sin(cam.yaw);
    const px = x * c - y * s;
    const py = x * s + y * c;
    const up = z - cam.lift;
    const depth = py * Math.cos(cam.pitch) + up * Math.sin(cam.pitch);
    const k = (cam.scale * FAR) / (FAR - depth);
    return [cam.cx + px * k, cam.cy + (py * Math.sin(cam.pitch) - up * Math.cos(cam.pitch)) * k];
  };

  const path = (points, z, close = true) => {
    points.forEach(([x, y], i) => {
      const [a, b] = project(x, y, z);
      if (i) g.lineTo(a, b);
      else g.moveTo(a, b);
    });
    if (close) g.closePath();
  };

  const plane = (loops, z, fill) => {
    g.beginPath();
    for (const loop of loops) path(loop, z);
    g.fillStyle = fill;
    g.fill("evenodd");
  };

  const line = (points, z, stroke, width, close = false) => {
    g.beginPath();
    path(points, z, close);
    g.strokeStyle = stroke;
    g.lineWidth = width;
    g.stroke();
  };

  /**
   * A slab from z0 to z1. loops[0] is the outline, the rest are holes; all run the same way round.
   * paintOf(light) gives the wall colour for a brightness from 0 to 1.
   */
  const slab = (loops, z0, z1, paintOf, topFill) => {
    const walls = Array.from({ length: SHADES }, () => []);
    loops.forEach((loop, hole) => {
      for (let i = 0; i < loop.length; i += 1) {
        const a = loop[i];
        const b = loop[(i + 1) % loop.length];
        // Outward normal of this wall, turned to the camera. Holes face the other way.
        const sign = hole ? -1 : 1;
        const nx = (b[1] - a[1]) * sign;
        const ny = -(b[0] - a[0]) * sign;
        const facing = nx * Math.sin(cam.yaw) + ny * Math.cos(cam.yaw);
        if (facing <= 0) continue;
        const across = nx * Math.cos(cam.yaw) - ny * Math.sin(cam.yaw);
        const turn = Math.atan2(facing, across);
        const light = 0.5 + 0.5 * Math.cos(turn - LIGHT);
        const shine = Math.max(0, Math.cos(turn - LIGHT)) ** 24 * 0.3;
        const level = Math.min(SHADES - 1, Math.max(0, Math.round((light * light * 0.78 + shine) * (SHADES - 1))));
        walls[level].push([a, b]);
      }
    });
    walls.forEach((quads, level) => {
      if (!quads.length) return;
      g.beginPath();
      for (const [a, b] of quads) {
        const p = [project(a[0], a[1], z0), project(b[0], b[1], z0), project(b[0], b[1], z1), project(a[0], a[1], z1)];
        g.moveTo(...p[0]);
        for (const q of p.slice(1)) g.lineTo(...q);
        g.closePath();
      }
      g.fillStyle = g.strokeStyle = paintOf(level / (SHADES - 1));
      g.lineWidth = 0.7;
      g.fill();
      g.stroke();
    });
    if (topFill) plane(loops, z1, topFill);
  };

  return { cam, project, path, plane, line, slab };
}

export const ring = (r, n = 28, cx = 0, cy = 0) => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * TAU) * r, cy + Math.sin((i / n) * TAU) * r]);
export const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** A gear outline with sloped flanks and slightly rounded tips. */
export function gearLoop(outer, root, teeth) {
  const points = [];
  const pitch = TAU / teeth;
  for (let i = 0; i < teeth; i += 1) {
    const a = i * pitch;
    for (const [at, r] of [[-0.27, root], [-0.17, outer * 0.975], [-0.12, outer], [0.12, outer], [0.17, outer * 0.975], [0.27, root], [0.5, root]]) {
      points.push([Math.cos(a + at * pitch) * r, Math.sin(a + at * pitch) * r]);
    }
  }
  return points;
}

/** Colours between three stops, as a function of brightness. */
export function ramp(dark, middle, light) {
  const cache = new Map();
  return (v) => {
    const key = Math.round(v * 40);
    if (!cache.has(key)) {
      const [from, to, t] = v < 0.5 ? [dark, middle, v * 2] : [middle, light, v * 2 - 1];
      cache.set(key, `rgb(${from.map((c, i) => Math.round(mix(c, to[i], t))).join(" ")})`);
    }
    return cache.get(key);
  };
}
