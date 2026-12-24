import { countAt, formatCount } from "./lib.js";
import { play } from "./sfx.js";

const COUNT_MS = 1600;
const STAGGER_MS = 90;
const MAX_STEP = 5;
const MAX_ROW = 8;
// Rows inside a block that follow it in one by one (see global.css).
const ROWS = ".rows > li, .head > *";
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

/** Blocks that come into view together rise one after another, top to bottom, left to right. */
function initReveal(blocks) {
  for (const block of blocks) {
    for (const row of block.querySelectorAll(ROWS)) {
      const n = [...row.parentElement.children].indexOf(row);
      row.style.setProperty("--n", String(Math.min(n, MAX_ROW)));
    }
  }
  const observer = new IntersectionObserver(
    (entries) => {
      const seen = entries.filter((e) => e.isIntersecting).map((e) => e.target);
      const place = (e) => e.getBoundingClientRect();
      seen.sort((a, b) => place(a).top - place(b).top || place(a).left - place(b).left);
      seen.forEach((block, step) => {
        observer.unobserve(block);
        block.style.setProperty("--delay", `${Math.min(step, MAX_STEP) * STAGGER_MS}ms`);
        block.classList.add("in");
      });
    },
    // Any part of a block, however tall, counts once it is above the bottom tenth of the screen.
    { threshold: 0, rootMargin: "0px 0px -10% 0px" },
  );
  for (const block of blocks) observer.observe(block);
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

/** The tapes and the line of facts only run while they are on screen. */
function initRuns(runs) {
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) entry.target.classList.toggle("away", !entry.isIntersecting);
  });
  for (const run of runs) observer.observe(run);
}

export function initMotion() {
  document.documentElement.classList.add("js");
  initReveal(document.querySelectorAll("[data-reveal]"));
  document.querySelectorAll("[data-count]").forEach(initCounter);
  initRuns(document.querySelectorAll("[data-run]"));
}
