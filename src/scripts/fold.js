// The contact booklet. Its panels are chained edge to edge in 3D: the three in view lie flat
// and the rest stay folded in a zigzag. Scrolling moves which three are flat.
const FLAT = 3;
const MAX_ANGLE = (58 * Math.PI) / 180;

const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (v) => {
  const x = clamp(v);
  return x * x * (3 - 2 * x);
};

export function initFold() {
  const root = document.querySelector("[data-fold]");
  if (!root) return;
  const pin = root.firstElementChild;
  const leaves = [...root.querySelectorAll("[data-leaf]")];
  const steps = leaves.length - FLAT;
  const able = matchMedia("(prefers-reduced-motion: no-preference) and (min-width: 900px) and (min-height: 600px)");
  let queued = false;

  const stick = () => parseFloat(getComputedStyle(pin).top) || 0;
  const travel = () => root.offsetHeight - pin.offsetHeight;

  const draw = () => {
    queued = false;
    if (!root.classList.contains("folding")) return;
    const box = root.getBoundingClientRect();
    const top = stick();
    // The booklet opens while it comes up the screen, then turns through its panels once pinned.
    const open = smooth((innerHeight - box.top) / (innerHeight - top));
    const first = clamp((top - box.top) / travel() / 0.9) * steps;
    const width = leaves[0].offsetWidth;
    let x = 0;
    let z = 0;
    const placed = leaves.map((leaf, i) => {
      const flat = smooth(1 - Math.max(first - i, i - (first + FLAT - 1))) * (0.15 + 0.85 * open);
      const angle = (1 - flat) * MAX_ANGLE * (i % 2 ? -1 : 1);
      const here = { x, z, angle, flat };
      x += width * Math.cos(angle);
      z -= width * Math.sin(angle);
      return here;
    });
    const edge = (at) => {
      const i = Math.min(leaves.length - 1, Math.floor(at));
      return placed[i].x + (at - i) * width * Math.cos(placed[i].angle);
    };
    // The flat panels always sit at depth 0, however many are folded away before them.
    const from = placed[Math.floor(first)];
    const depth = from.z - (first - Math.floor(first)) * width * Math.sin(from.angle);
    const offset = pin.clientWidth / 2 - (edge(first) + edge(first + FLAT)) / 2;
    leaves.forEach((leaf, i) => {
      const { x, z, angle, flat } = placed[i];
      leaf.style.transform = `translate3d(${(x + offset).toFixed(1)}px, -50%, ${(z - depth).toFixed(1)}px) rotateY(${angle.toFixed(4)}rad)`;
      leaf.style.setProperty("--shade", ((1 - flat) * 0.28).toFixed(3));
    });
  };
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(draw);
  };

  const set = () => {
    root.classList.toggle("folding", able.matches);
    root.style.setProperty("--steps", steps);
    if (able.matches) return queue();
    for (const leaf of leaves) leaf.removeAttribute("style");
  };

  // A link reached with the keyboard brings its own panel out flat.
  root.addEventListener("focusin", (event) => {
    if (!root.classList.contains("folding") || !event.target.matches(":focus-visible")) return;
    const i = leaves.findIndex((leaf) => leaf.contains(event.target));
    const first = Math.min(steps, Math.max(0, i - 1));
    const top = root.getBoundingClientRect().top + scrollY - stick() + (first / steps) * 0.9 * travel();
    scrollTo({ top, behavior: "instant" });
    draw();
  });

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
