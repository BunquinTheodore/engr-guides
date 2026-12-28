// Scroll choreography for the study tools stage. The product holds the middle of the screen.
// From one chapter to the next, all tied to the scroll:
//   the next colour opens out from behind the product,
//   the text slides past sideways as one strip,
//   the giant word behind changes letter by letter, left to right,
//   and the product turns away while the next one turns in.
// The booklet is the exception: it stays for its second chapter and a sample page comes out from behind it.
const REST = 0.55; // how long a chapter holds still, in units of about a screen of scrolling
const MOVE = 0.75;
const DRIFT = 9; // degrees a product leans either way while its chapter rests
const TURN = 88;
const DISC = 320 * 0.5 * 0.7; // the solid part of the colour disc, see .kit-bloom
const COVERED = 0.3; // by then the opening disc has reached the top of the stage
const EASE_MS = 90;

const clamp = (v) => Math.min(1, Math.max(0, v));
const between = (t, from, to) => {
  const x = clamp((t - from) / (to - from));
  return x * x * (3 - 2 * x);
};

/** Length of the scene in units, and where each chapter rests in it. */
export const kitLength = (count) => count * REST + (count - 1) * MOVE;
export const kitRest = (index) => index * (REST + MOVE) + REST / 2;

export function initTools() {
  const root = document.querySelector("[data-kit]");
  if (!root) return;
  const pin = root.firstElementChild;
  const items = [...root.querySelectorAll("[data-kit-item]")];
  const texts = items.map((item) => [...item.querySelectorAll("[data-kit-text]")]);
  const shots = items.map((item) => item.querySelector("[data-kit-shot]"));
  const blooms = [...root.querySelectorAll("[data-kit-bloom]")];
  const words = [...root.querySelectorAll("[data-kit-word]")].map((word) => [...word.children]);
  const total = kitLength(items.length);
  const able = matchMedia("(prefers-reduced-motion: no-preference) and (min-height: 560px) and (min-width: 768px)");
  let queued = false;
  let at = null; // where the scene is drawn, trailing where the page really is
  let last = 0;
  let drawn = ""; // what is on screen now, so scrolling elsewhere on the page costs nothing

  const stick = () => parseFloat(getComputedStyle(pin).top) || 0;
  const travel = () => root.offsetHeight - pin.offsetHeight;

  const draw = (now) => {
    queued = false;
    if (!root.classList.contains("pinned")) return;
    const box = root.getBoundingClientRect();
    const seen = box.top < innerHeight && box.bottom > 0;
    const glide = 1 - Math.exp(-Math.min(now - last, 32) / EASE_MS);
    last = now;
    at = seen && at !== null && Math.abs(box.top - at) > 0.5 ? at + (box.top - at) * glide : box.top;
    if (at !== box.top) queue();
    const t = clamp((stick() - at) / travel()) * total;
    const key = `${t} ${innerWidth} ${innerHeight}`;
    if (key === drawn) return;
    drawn = key;
    // How far each change has come. The first chapter has always arrived.
    const steps = items.map((_, i) => (i ? clamp((t - (i * REST + (i - 1) * MOVE)) / MOVE) : 1));
    const strip = steps.slice(1).reduce((sum, s) => sum + between(s, 0.12, 1), 0);
    const reach = Math.hypot(pin.clientWidth, pin.clientHeight) / 2 / DISC;

    // The bar above changes with the stage, as the new colour reaches the top.
    const showing = steps.findLastIndex((s) => s >= COVERED);
    const colour = items[showing].dataset.bar;
    if (root.dataset.bar !== colour) root.dataset.bar = colour;

    items.forEach((item, i) => {
      const into = steps[i];
      const out = steps[i + 1] ?? 0;
      const x = i - strip;
      for (const text of texts[i]) {
        text.style.transform = `translateX(${(x * 100).toFixed(2)}%)`;
        text.style.opacity = Math.abs(x) >= 1 ? 0 : 1;
      }
      const lean = clamp((t - kitRest(i)) / (REST + MOVE) + 0.5) * 2 * DRIFT - DRIFT;
      turn(i, steps, lean);
      words[i].forEach((letter, n) => {
        const from = 0.2 + (n / words[i].length) * 0.35;
        letter.style.opacity = i && !into ? 0 : (i ? between(into, from, from + 0.25) : 1) * (1 - between(out, from, from + 0.25));
      });
      if (!i) return;
      const bloom = blooms[i - 1];
      const grown = between(into, 0, 0.62);
      bloom.style.visibility = grown ? "visible" : "hidden";
      bloom.style.transform = `scale(${(grown * reach).toFixed(3)})`;
    });
  };

  const turn = (i, steps, lean) => {
    const shot = shots[i];
    if (i < 2) {
      // The booklet and its sample page share two chapters and leave together.
      const opened = between(steps[1], 0.1, 0.95);
      const gone = between(steps[2], 0, 0.5);
      shot.style.setProperty("--p", opened.toFixed(4));
      shot.style.setProperty("--turn", `${(gone * TURN + (i ? 0 : lean * (1 - opened))).toFixed(2)}deg`);
      shot.style.visibility = gone >= 1 || (i && !opened) ? "hidden" : "visible";
      return;
    }
    const into = steps[i];
    const out = steps[i + 1] ?? 0;
    const angle = lean - (1 - between(into, 0.5, 1)) * TURN + between(out, 0, 0.5) * TURN;
    shot.style.transform = `rotateY(${Math.max(-90, Math.min(90, angle)).toFixed(2)}deg)`;
    shot.style.visibility = into <= 0.5 || out >= 0.5 ? "hidden" : "visible";
  };
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(draw);
  };

  const set = () => {
    root.classList.toggle("pinned", able.matches);
    root.style.setProperty("--units", total);
    drawn = "";
    if (able.matches) return queue();
    for (const e of [...texts.flat(), ...shots]) e.style.cssText = "";
  };

  // Photos waiting off stage would not lazy load in time, so fetch them as the stage nears.
  const near = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      for (const img of root.querySelectorAll("img")) img.loading = "eager";
      near.disconnect();
    },
    { rootMargin: "100% 0px" },
  );
  near.observe(root);

  able.addEventListener("change", set);
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  set();
}
