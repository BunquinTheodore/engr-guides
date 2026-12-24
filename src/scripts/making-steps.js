// The timeline of the printing scene, kept apart from the drawing so it can be tested.

export const STEPS = [
  { name: "sketch", seconds: 3.6 },
  { name: "model", seconds: 3.2 },
  { name: "slice", seconds: 3.2 },
  { name: "print", seconds: 9.5 },
  { name: "done", seconds: 4.6 },
];
export const LOOP = STEPS.reduce((sum, step) => sum + step.seconds, 0);

/** Which step the scene is in at a given time, and how far through it from 0 to 1. */
export function stepAt(time) {
  let left = ((time % LOOP) + LOOP) % LOOP;
  for (const [index, step] of STEPS.entries()) {
    if (left < step.seconds) return { index, share: left / step.seconds };
    left -= step.seconds;
  }
  return { index: STEPS.length - 1, share: 1 };
}

/** Layers finished and the share of the one being laid. The first and last ones go down slowest. */
export function layersAt(share, count) {
  const x = Math.min(1, Math.max(0, share));
  const done = Math.max(0, (x - 0.115 * Math.sin(Math.PI * 2 * x)) * count);
  if (x >= 1) return { full: count, part: 0 };
  const full = Math.min(count - 1, Math.floor(done));
  return { full, part: Math.max(0, done - full) };
}
