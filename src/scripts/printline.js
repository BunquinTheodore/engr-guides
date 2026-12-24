// The line of calculator prints. Scrolling is native; this adds the run from right to left while
// the page scrolls down past them (and back on the way up), the slow drift from right to left
// (held while hovered, focused or touched), mouse dragging, the arrows, the swing of the prints
// (a damped spring driven by scroll speed) and the backdrop.
const DRIFT = 0.045; // pixels per millisecond
const PULL = 0.6; // how far the line runs for each pixel the page scrolls
const PAGE_REST = 350; // how long the drift waits after the page stops scrolling
const REST = 2500; // how long it waits after a touch or an arrow before drifting again
const MAX_SWING = 9;
const SWING_PER_SPEED = 3.2;
const STIFFNESS = 70;
const DAMPING = 5.5;

import { PHONE } from "./near.js";

export function initPrintline() {
  const root = document.querySelector("[data-printline]");
  if (!root) return;
  const track = root.querySelector("[data-pl-track]");
  const originals = [...track.children];
  // A copy of the set on each side, so the line never runs out in either direction.
  const copies = () =>
    originals.map((card) => {
      const copy = card.cloneNode(true);
      copy.setAttribute("aria-hidden", "true");
      return copy;
    });
  track.prepend(...copies());
  track.append(...copies());
  const cards = [...track.children];
  const name = root.querySelector("[data-pl-name]");
  const back = root.querySelector("[data-pl-back]");
  // No drift, swing or page pull on phones or under reduced motion: the line moves only when swiped.
  const still = matchMedia(`(prefers-reduced-motion: reduce), ${PHONE}`);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  // Positions are measured once per size. Reading them on every frame costs a layout each time.
  let lefts = [];
  const measure = () => {
    lefts = cards.map((card) => card.offsetLeft + card.offsetWidth / 2 - track.clientWidth / 2);
  };
  measure();
  new ResizeObserver(measure).observe(track);
  const leftOf = (card) => lefts[cards.indexOf(card)];
  const nearest = () => {
    const at = track.scrollLeft;
    return lefts.reduce((best, left, i) => (Math.abs(left - at) < Math.abs(lefts[best] - at) ? i : best), 0);
  };
  const factors = cards.map((card) => parseFloat(card.style.getPropertyValue("--f")) || 1);
  // The swing goes on the few prints in view, each on its own. Set on the line, it would restyle all of them every frame.
  const tilt = (angle) => {
    const at = track.scrollLeft;
    const reach = track.clientWidth;
    cards.forEach((card, i) => {
      const value = angle && Math.abs(lefts[i] - at) < reach ? (angle * factors[i]).toFixed(2) + "deg" : "";
      if (card.style.rotate !== value) card.style.rotate = value;
    });
  };
  // The glow behind the line is the current photo drawn very small and stretched, which is
  // blurry for free. A live CSS blur this size is redrawn as the prints move over it.
  const glow = back.getContext("2d");
  let painted = "";
  const paint = (img) => {
    if (!glow || !img.complete || !img.naturalWidth || img.currentSrc === painted) return;
    painted = img.currentSrc;
    const { width, height } = back;
    const h = height * 0.7;
    const w = Math.min(width * 0.7, (h * img.naturalWidth) / img.naturalHeight);
    glow.clearRect(0, 0, width, height);
    glow.drawImage(img, (width - w) / 2, (height - h) / 2, w, h);
  };
  let glideUntil = 0;
  let glideTimer = 0;
  let restUntil = 0;
  // Jump by one whole set when the middle strays off the originals. The sets are identical, so it is not seen.
  const wrap = () => {
    if (grab || performance.now() < glideUntil) return;
    const period = leftOf(originals[0]) - leftOf(cards[0]);
    const middle = (leftOf(originals[0]) + leftOf(originals.at(-1))) / 2;
    const shift = track.scrollLeft < middle - period / 2 ? period : track.scrollLeft > middle + period / 2 ? -period : 0;
    if (!shift) return;
    track.scrollLeft += shift;
    lastLeft += shift;
  };
  const go = (index) => {
    glideUntil = performance.now() + 700;
    // The glide usually ends inside that window with no scroll event left to wrap on.
    clearTimeout(glideTimer);
    glideTimer = setTimeout(() => {
      wrap();
      show();
    }, 720);
    const card = cards[Math.min(cards.length - 1, Math.max(0, index))];
    track.scrollTo({ left: leftOf(card), behavior: calm.matches ? "instant" : "smooth" });
  };

  let grab = null;
  let current = -1;
  const show = () => {
    const index = nearest();
    const img = cards[index].querySelector("img");
    paint(img);
    if (index === current) return;
    current = index;
    name.textContent = cards[index].querySelector("h3").textContent.trim().split(" ")[0].toUpperCase();
  };

  let angle = 0;
  let spin = 0;
  let last = 0;
  let lastLeft = 0;
  let frame = 0;
  const swing = (now) => {
    const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000));
    const speed = (track.scrollLeft - lastLeft) / (dt * 1000);
    last = now;
    lastLeft = track.scrollLeft;
    const target = Math.max(-MAX_SWING, Math.min(MAX_SWING, -speed * SWING_PER_SPEED));
    spin += (STIFFNESS * (target - angle) - DAMPING * spin) * dt;
    angle += spin * dt;
    if (Math.abs(angle) < 0.03 && Math.abs(spin) < 0.1 && Math.abs(speed) < 0.01) {
      angle = spin = frame = 0;
      tilt(0);
      return;
    }
    tilt(angle);
    frame = requestAnimationFrame(swing);
  };

  track.addEventListener(
    "scroll",
    () => {
      wrap();
      show();
      if (frame || still.matches) return;
      last = performance.now();
      frame = requestAnimationFrame(swing);
    },
    { passive: true },
  );

  // Touch and trackpads scroll by themselves. A mouse gets grab and pull.
  track.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    grab = { x: event.clientX, left: track.scrollLeft };
    track.setPointerCapture(event.pointerId);
    track.classList.add("dragging");
    event.preventDefault();
  });
  track.addEventListener("pointermove", (event) => {
    if (grab) track.scrollLeft = grab.left - (event.clientX - grab.x);
  });
  const drop = () => {
    if (!grab) return;
    grab = null;
    restUntil = performance.now() + REST;
    go(nearest());
    // Snapping comes back once the glide to the nearest print has had time to finish.
    setTimeout(() => !grab && track.classList.remove("dragging"), 600);
  };
  track.addEventListener("pointerup", drop);
  track.addEventListener("pointercancel", drop);
  track.addEventListener("lostpointercapture", drop);

  track.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    glideUntil = 0;
    wrap();
    go(nearest() + step);
  });

  let hovered = false;
  let focused = false;
  let onScreen = false;
  track.addEventListener("pointerenter", (event) => (hovered = event.pointerType === "mouse"));
  track.addEventListener("pointerleave", () => (hovered = false));
  root.addEventListener("focusin", (event) => (focused = event.target.matches(":focus-visible")));
  root.addEventListener("focusout", () => (focused = false));
  const rest = () => (restUntil = performance.now() + REST);
  for (const type of ["touchstart", "touchmove", "touchend", "wheel"]) track.addEventListener(type, rest, { passive: true });
  root.addEventListener("click", rest);

  let pageY = scrollY;
  let pageUntil = 0;
  addEventListener(
    "scroll",
    () => {
      const moved = scrollY - pageY;
      pageY = scrollY;
      if (!moved || !onScreen || still.matches || grab || "plHold" in root.dataset) return;
      const now = performance.now();
      if (now < glideUntil) return;
      pageUntil = now + PAGE_REST;
      track.classList.add("drifting");
      track.scrollLeft += moved * PULL;
    },
    { passive: true },
  );

  let at = null;
  let before = 0;
  let loop = 0;
  const drift = (now) => {
    const dt = Math.min(50, now - before);
    before = now;
    loop = requestAnimationFrame(drift);
    const held = !onScreen || still.matches || hovered || focused || grab || now < restUntil || now < glideUntil || "plHold" in root.dataset;
    const pulled = now < pageUntil;
    track.classList.toggle("drifting", !held || pulled);
    if (held || pulled) return void (at = null);
    // Kept as a fraction here, since scrollLeft rounds and would swallow steps this small.
    if (at === null || Math.abs(at - track.scrollLeft) > 2) at = track.scrollLeft;
    at += DRIFT * dt;
    track.scrollLeft = at;
  };
  // The loop only runs while the line is on screen and motion is allowed.
  const run = () => {
    cancelAnimationFrame(loop);
    loop = 0;
    at = null;
    if (!onScreen || still.matches) return track.classList.remove("drifting");
    before = performance.now();
    loop = requestAnimationFrame(drift);
  };
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    run();
  }).observe(track);
  still.addEventListener("change", run);

  // Prints off to the side would not lazy load before they are dragged in.
  const near = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      for (const img of track.querySelectorAll("img")) {
        img.addEventListener("load", show, { once: true });
        img.loading = "eager";
      }
      show();
      near.disconnect();
    },
    { rootMargin: "100% 0px" },
  );
  near.observe(root);
  root.classList.add("ready");
  // Open on the second print, so there is one on each side and it is plain the line moves.
  track.scrollTo({ left: leftOf(originals[1]), behavior: "instant" });
}
