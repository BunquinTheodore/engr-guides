// Scroll choreography for the photo showcase. One unit is about one screen of scrolling:
//   before 0   two photos come up with the page as one sheet, each calculator settling at its own pace
//   0.25 to 1  the first photo slides over the second and its text comes in
//   then       each further photo pushes the previous one up, with its own text
//   last       on wide screens the picture and the text trade sides instead
const MERGE = [0.25, 1.05];
const FIRST_PUSH = 1.65;
const PUSH = 0.8;
const EVERY = 1.5;
// How far above centre each calculator starts, in % of its own height: left, then right.
// Never further than the room above it, so no top is cut off; SHARE keeps the two apart.
const LAG = [16, 28];
const SHARE = [0.55, 1];
// Time constant of the glide that evens out wheel steps.
const EASE_MS = 90;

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
  const able = matchMedia("(prefers-reduced-motion: no-preference) and (min-height: 560px) and (min-width: 768px)");
  const wide = matchMedia("(min-width: 900px)");
  const arriving = [items[0].querySelector(".sc-stage"), peek.firstElementChild].map((stage) => stage.querySelector("img"));
  let queued = false;
  let at = null; // where the frame is drawn, trailing where it really is
  let last = 0;
  let drawn = ""; // what is on screen now, so scrolling elsewhere on the page costs nothing

  const draw = (now) => {
    queued = false;
    if (!root.classList.contains("pinned")) return;
    const box = root.getBoundingClientRect();
    const travel = box.height - pin.offsetHeight;
    const stick = parseFloat(getComputedStyle(pin).top) || 0;
    const seen = box.top < innerHeight && box.bottom > 0;
    const glide = 1 - Math.exp(-Math.min(now - last, 32) / EASE_MS);
    last = now;
    at = seen && at !== null && Math.abs(box.top - at) > 0.5 ? at + (box.top - at) * glide : box.top;
    if (at !== box.top) queue();
    const t = clamp((stick - at) / travel) * total;
    const { merge: merged, pushed } = frame(t, items.length);
    // Stacked screens have no second column, so the first text is there from the start.
    const merge = wide.matches ? merged : 1;
    // How far the frame has come up the screen, 0 at the bottom edge and 1 once it sticks.
    const entry = clamp((innerHeight - at) / (innerHeight - stick));
    const key = `${t} ${entry} ${innerWidth} ${innerHeight}`;
    if (key === drawn) return;
    drawn = key;
    const side = wide.matches ? (merge - 1) * 100 : 0;
    const final = items.length - 1;
    // How far the last two have traded sides: the picture goes left as the text goes right.
    const swap = wide.matches ? pushed[final] : 0;
    // The bar above wears the colour of the photo on show, once that photo has nearly come up to it.
    // The trade of sides is a fade, so there it changes halfway.
    const showing = pushed.findLastIndex((p, i) => p >= (wide.matches && i === final ? 0.5 : 0.85));
    const colour = items[showing].dataset.bar;
    if (root.dataset.bar !== colour) root.dataset.bar = colour;
    items.forEach((item, i) => {
      const arrives = wide.matches && i === final;
      const leaves = wide.matches && i === final - 1;
      const next = pushed[i + 1] ?? 0;
      const rise = leaves ? 0 : next;
      const photo = item.querySelector(".sc-photo");
      const x = arrives || leaves ? -100 * swap : i ? 0 : side;
      const y = (i && !arrives ? (1 - pushed[i]) * 100 : 0) - rise * 100;
      photo.style.transform = `translate(${x}%, ${y}%)`;
      // The close up develops over the picture while both are on the move.
      photo.style.opacity = arrives ? between(swap, 0.25, 0.75) : "";
      photo.style.visibility = y <= -100 || y >= 100 || (arrives && !swap) ? "hidden" : "visible";
      const into = arrives ? between(swap, 0.55, 1) : i ? between(pushed[i], 0.45, 1) : between(merge, 0.45, 1);
      const show = into * (1 - between(next, 0, 0.45));
      const info = item.querySelector(".sc-info");
      info.style.opacity = show;
      // The two texts of the trade cross the whole half; the others only slide in a little.
      info.style.transform = arrives ? `translateX(${(swap - 1) * 100}%)` : leaves && swap ? `translateX(${swap * 100}%)` : `translateX(${(1 - show) * -32}px)`;
    });
    arriving.forEach((photo, i) => {
      const lag = Math.min((photo.offsetHeight * LAG[i]) / 100, photo.offsetTop * SHARE[i]);
      photo.style.transform = `translateY(${(entry - 1) * lag}px)`;
    });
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
    drawn = "";
    if (able.matches) return queue();
    for (const e of [...root.querySelectorAll(".sc-photo, .sc-info, .sc-peek, .sc-panel"), ...arriving]) e.style.cssText = "";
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

  for (const photo of arriving) photo.addEventListener("load", () => ((drawn = ""), queue()), { once: true });
  able.addEventListener("change", set);
  wide.addEventListener("change", queue);
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  set();
}
