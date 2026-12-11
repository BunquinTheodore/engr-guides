import { countAt, formatCount } from "./lib.js";
import { play } from "./sfx.js";

const COUNT_MS = 1600;
const still = matchMedia("(prefers-reduced-motion: reduce)");

function whenSeen(elements, run, threshold = 0.15) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        run(entry.target);
      }
    },
    { threshold },
  );
  for (const element of elements) observer.observe(element);
}

/** Calls step(progress) from 0 to 1 over the given time. Returns a cancel function. */
function tween(ms, step, done) {
  const start = performance.now();
  let handle = 0;
  const tick = (now) => {
    const progress = Math.max(0, Math.min(1, (now - start) / ms));
    step(progress);
    if (progress < 1) handle = requestAnimationFrame(tick);
    else done?.();
  };
  handle = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(handle);
}

function initCounter(box) {
  const target = Number(box.dataset.count);
  const out = box.querySelector("[data-count-out]");
  let cancel = () => {};
  const run = () => {
    if (still.matches) return;
    cancel();
    cancel = tween(COUNT_MS, (p) => (out.textContent = formatCount(countAt(p, target), target)), () => play("done"));
  };
  whenSeen([box], run, 0.6);
  box.querySelector("[data-count-again]").addEventListener("click", run);
}

/** The chess set photo builds up from the bottom, layer by layer, the first time it is seen. */
function initPrint(photo) {
  whenSeen([photo], () => !still.matches && photo.classList.add("running"), 0.5);
}

export function initMotion() {
  document.documentElement.classList.add("js");
  whenSeen(document.querySelectorAll("[data-reveal]"), (el) => el.classList.add("in"), 0.12);
  document.querySelectorAll("[data-count]").forEach(initCounter);
  document.querySelectorAll("[data-print]").forEach(initPrint);
}
