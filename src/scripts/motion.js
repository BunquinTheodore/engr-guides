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

function initPrintJob(job) {
  const state = job.querySelector("[data-job-state]");
  whenSeen(
    [job],
    () => {
      if (still.matches) return;
      state.textContent = "Printing";
      job.classList.add("running");
      job.querySelector(".job-line").addEventListener("animationend", () => (state.textContent = "Ready for pickup"), { once: true });
    },
    0.8,
  );
}

function initLayers(figure) {
  const out = figure.querySelector("[data-layer]");
  whenSeen(
    [figure],
    () => {
      if (still.matches) return;
      figure.classList.add("running");
      tween(3200, (p) => (out.textContent = String(Math.round(p * 380))));
    },
    0.5,
  );
}

export function initMotion() {
  document.documentElement.classList.add("js");
  whenSeen(document.querySelectorAll("[data-reveal]"), (el) => el.classList.add("in"), 0.12);
  document.querySelectorAll("[data-count]").forEach(initCounter);
  document.querySelectorAll("[data-job]").forEach(initPrintJob);
  document.querySelectorAll("[data-print]").forEach(initLayers);
}
