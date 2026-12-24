// The figures on the ribbon: shapes and diagrams from any engineering notebook, as lines in a unit
// square. Drawn as lines rather than pictures, so they bend with the band and stay sharp.

const circle = (cx, cy, r, from = 0, to = 1, steps = 22) =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const a = (from + ((to - from) * i) / steps) * Math.PI * 2;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });
const curve = (f, steps = 26) => Array.from({ length: steps + 1 }, (_, i) => [i / steps, f(i / steps)]);
const arrow = (x, y, dx, dy, s = 0.09) => {
  const l = Math.hypot(dx, dy);
  const [ux, uy] = [dx / l, dy / l];
  return [[x - ux * s - uy * s * 0.6, y - uy * s + ux * s * 0.6], [x, y], [x - ux * s + uy * s * 0.6, y - uy * s - ux * s * 0.6]];
};
const gear = (cx, cy, r, teeth) => {
  const points = [];
  for (let i = 0; i <= teeth * 4; i += 1) {
    const a = (i / (teeth * 4)) * Math.PI * 2;
    const reach = i % 4 < 2 ? r : r * 0.78;
    points.push([cx + Math.cos(a) * reach, cy + Math.sin(a) * reach]);
  }
  return points;
};

export const figures = [
  // A sine wave on its axes
  [[[0, 0.5], [1, 0.5]], [[0.06, 0], [0.06, 1]], curve((x) => 0.5 - Math.sin(x * Math.PI * 2) * 0.36)],
  // A gear
  [gear(0.5, 0.5, 0.46, 9), circle(0.5, 0.5, 0.15)],
  // A right triangle with its angle
  [[[0.05, 0.88], [0.95, 0.88], [0.95, 0.12], [0.05, 0.88]], [[0.83, 0.88], [0.83, 0.76], [0.95, 0.76]], circle(0.05, 0.88, 0.26, -0.11, 0, 6)],
  // A truss
  [[[0, 0.78], [1, 0.78], [0.75, 0.28], [0.25, 0.28], [0, 0.78]], [[0.25, 0.28], [0.5, 0.78], [0.75, 0.28]]],
  // A beam on two supports under a load
  [[[0, 0.52], [1, 0.52]], [[0.1, 0.52], [0.02, 0.72], [0.18, 0.72], [0.1, 0.52]], circle(0.9, 0.62, 0.09), [[0.5, 0.1], [0.5, 0.5]], arrow(0.5, 0.5, 0, 1)],
  // A bell curve
  [[[0, 0.86], [1, 0.86]], curve((x) => 0.86 - 0.7 * Math.exp(-((x - 0.5) ** 2) / 0.035)), [[0.5, 0.16], [0.5, 0.86]]],
  // A circle with its radius
  [circle(0.5, 0.5, 0.44, 0, 1, 30), [[0.5, 0.5], [0.81, 0.19]], arrow(0.81, 0.19, 1, -1), circle(0.5, 0.5, 0.02, 0, 1, 6)],
  // An I section
  [[[0.18, 0.06], [0.82, 0.06], [0.82, 0.2], [0.57, 0.2], [0.57, 0.8], [0.82, 0.8], [0.82, 0.94], [0.18, 0.94], [0.18, 0.8], [0.43, 0.8], [0.43, 0.2], [0.18, 0.2], [0.18, 0.06]], [[0.02, 0.5], [0.98, 0.5]]],
  // A resistor in a circuit
  [[[0, 0.5], [0.2, 0.5], [0.26, 0.3], [0.36, 0.7], [0.46, 0.3], [0.56, 0.7], [0.66, 0.3], [0.74, 0.5], [1, 0.5]]],
  // A vector on two axes
  [[[0.1, 0], [0.1, 0.9], [1, 0.9]], [[0.1, 0.9], [0.8, 0.22]], arrow(0.8, 0.22, 0.7, -0.68, 0.13), [[0.8, 0.22], [0.8, 0.9]]],
  // A cube
  [[[0.08, 0.34], [0.62, 0.34], [0.62, 0.92], [0.08, 0.92], [0.08, 0.34], [0.36, 0.08], [0.92, 0.08], [0.62, 0.34]], [[0.92, 0.08], [0.92, 0.66], [0.62, 0.92]]],
];
