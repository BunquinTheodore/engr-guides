// Drawn scenes load only once the reader gets close to them, so they cost the first screen nothing.

/** The phone layout: the page scrolls on its own, with no pinned scenes and nothing redrawn under the finger. */
export const PHONE = "(max-width: 767px), (pointer: coarse) and (max-height: 500px)"; // the second half is a phone turned sideways

/** Runs start(element) once, when the element is about a screen away. */
export function initWhenNear(selector, start) {
  const root = document.querySelector(selector);
  if (!root) return;
  const near = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      // The scene is an extra: if it cannot load, the text around it still stands.
      start(root).catch((error) => console.error(`${selector} did not start`, error));
    },
    { rootMargin: "100% 0px" },
  );
  near.observe(root);
}

/** A canvas sized to its box in real pixels: at most twice the CSS size, and 1.5 times on phones. */
export function fitCanvas(canvas, width, height, most = matchMedia("(pointer: coarse)").matches ? 1.5 : 2) {
  const ratio = Math.min(most, devicePixelRatio || 1);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const g = canvas.getContext("2d");
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  return g;
}

/** Calls step(seconds since the last frame) while the element is on screen and wanted() is true. Returns wake(). */
export function whileVisible(element, step, wanted = () => true) {
  let onScreen = false;
  let handle = 0;
  let last = 0;
  const tick = (now) => {
    handle = 0;
    if (!onScreen || !wanted()) return;
    step(Math.min(0.05, (now - last) / 1000));
    last = now;
    handle = requestAnimationFrame(tick);
  };
  const wake = () => {
    if (handle || !onScreen || !wanted()) return;
    last = performance.now();
    handle = requestAnimationFrame(tick);
  };
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    wake();
  }).observe(element);
  return wake;
}
