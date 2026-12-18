// Scroll choreography for the photo showcase. One unit is about one screen of scrolling:
//   before 0   two photos come up with the page, the right one lagging, so no screen is ever empty
//   0.25 to 1  the first photo slides over the second and its text comes in
//   then       each further photo pushes the previous one up, with its own text
const MERGE = [0.25, 1.05];
const FIRST_PUSH = 1.65;
const PUSH = 0.8;
const EVERY = 1.5;

const clamp = (v) => Math.min(1, Math.max(0, v));
const between = (t, from, to) => {
  const x = clamp((t - from) / (to - from));
  return x * x * (3 - 2 * x);
};

function frame(t, count) {
  const merge = between(t, ...MERGE);
  // How far each photo has pushed in. The first has always arrived.
  const pushed = Array.from({ length: count }, (_, i) => (i ? between(t, FIRST_PUSH + (i - 1) * EVERY, FIRST_PUSH + (i - 1) * EVERY + PUSH) : 1));
  return { merge, pushed };
}

export function initShowcase() {
  const root = document.querySelector("[data-showcase]");
  if (!root) return;
  const items = [...root.querySelectorAll("[data-sc-item]")];
  const peek = root.querySelector("[data-sc-peek]");
  const panel = root.querySelector("[data-sc-panel]");
  const pin = root.firstElementChild;
  const total = FIRST_PUSH + (items.length - 2) * EVERY + PUSH + 0.7;
  const able = matchMedia("(prefers-reduced-motion: no-preference) and (min-height: 560px)");
  const wide = matchMedia("(min-width: 900px)");
  let queued = false;

  const draw = () => {
    queued = false;
    if (!root.classList.contains("pinned")) return;
    const box = root.getBoundingClientRect();
    const travel = box.height - pin.offsetHeight;
    const stick = parseFloat(getComputedStyle(pin).top) || 0;
    const t = clamp((stick - box.top) / travel) * total;
    const { merge: merged, pushed } = frame(t, items.length);
    // Stacked screens have no second column, so the first text is there from the start.
    const merge = wide.matches ? merged : 1;
    // How far the frame has come up the screen, 0 at the bottom edge and 1 once it sticks.
    const entry = clamp((innerHeight - box.top) / (innerHeight - stick));
    const side = wide.matches ? (merge - 1) * 100 : 0;
    items.forEach((item, i) => {
      const next = pushed[i + 1] ?? 0;
      const photo = item.querySelector(".sc-photo");
      const y = (i ? (1 - pushed[i]) * 100 : 0) - next * 100;
      photo.style.transform = `translate(${i ? 0 : side}%, ${y}%)`;
      photo.style.visibility = y <= -100 || y >= 100 ? "hidden" : "visible";
      const show = (i ? between(pushed[i], 0.45, 1) : between(merge, 0.45, 1)) * (1 - between(next, 0, 0.45));
      const info = item.querySelector(".sc-info");
      info.style.opacity = show;
      info.style.transform = `translateX(${(1 - show) * -32}px)`;
    });
    peek.style.transform = `translateY(${(1 - entry) * 45}%)`;
    peek.style.visibility = merge >= 1 ? "hidden" : "visible";
    panel.style.opacity = merge;
  };
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(draw);
  };

  const set = () => {
    root.classList.toggle("pinned", able.matches);
    root.style.setProperty("--units", total);
    if (able.matches) return queue();
    for (const e of root.querySelectorAll(".sc-photo, .sc-info, .sc-peek, .sc-panel")) e.removeAttribute("style");
  };

  // Photos waiting below the frame would not lazy load in time, so fetch them as the showcase nears.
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
  wide.addEventListener("change", queue);
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  set();
}
