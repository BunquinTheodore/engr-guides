// The footer wordmark. Yellow pools in the letters around the pointer, wanders a little when
// nobody is steering, and rises from the bottom as the page runs out.
const DRIFT_FOR = 8000;
const SWEEP_MS = 5000; // one trip of the light across the name and back
const BOB_MS = 3300; // and up and down
// How quickly the light closes in on where it should be, at any frame rate.
const FOLLOW_MS = 45; // on the pointer
const WANDER_MS = 110; // by itself, so it glides off when the pointer leaves
const TURN = Math.PI * 2;

export function initFoot() {
  const mark = document.querySelector("[data-foot-mark]");
  if (!mark) return;
  const word = mark.querySelector(".foot-word");
  const letters = [...word.querySelectorAll(".foot-l")];
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let box = null;
  let frame = 0;
  let pointer = null;
  let until = 0;
  let x = 0, y = 0;
  let last = 0;

  const measure = () => {
    box = word.getBoundingClientRect();
    for (const letter of letters) {
      const at = letter.getBoundingClientRect();
      letter.style.setProperty("--ox", (at.left - box.left).toFixed(1) + "px");
      letter.style.setProperty("--oy", (at.top - box.top).toFixed(1) + "px");
    }
  };
  const draw = (now) => {
    frame = 0;
    box = word.getBoundingClientRect();
    let tx, ty;
    if (pointer) {
      tx = pointer.x - box.left;
      ty = pointer.y - box.top;
    } else {
      tx = box.width * (0.5 + Math.sin((now / SWEEP_MS) * TURN) * 0.44);
      ty = box.height * (0.6 + Math.sin((now / BOB_MS) * TURN) * 0.16);
    }
    const pull = 1 - Math.exp(-Math.min(50, now - last) / (pointer ? FOLLOW_MS : WANDER_MS));
    last = now;
    x += (tx - x) * pull;
    y += (ty - y) * pull;
    word.style.setProperty("--mx", x.toFixed(1) + "px");
    word.style.setProperty("--my", y.toFixed(1) + "px");
    if (now < until) frame = requestAnimationFrame(draw);
  };
  const wake = () => {
    if (still.matches) return;
    until = performance.now() + DRIFT_FOR;
    if (!frame) frame = requestAnimationFrame(draw);
  };
  const level = () => {
    const at = mark.getBoundingClientRect();
    const share = Math.min(1, Math.max(0, (innerHeight - at.top) / at.height));
    word.style.setProperty("--level", (share * 30).toFixed(1) + "%");
  };

  const aim = (event) => {
    pointer = { x: event.clientX, y: event.clientY };
    wake();
  };
  mark.addEventListener("pointermove", aim);
  mark.addEventListener("pointerdown", aim);
  for (const type of ["pointerleave", "pointercancel"]) mark.addEventListener(type, () => (pointer = null));

  if (!still.matches) mark.classList.add("waiting");
  still.addEventListener("change", () => still.matches && mark.classList.remove("waiting"));
  let watching = false;
  const onScroll = () => watching && level();
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", measure);
  new IntersectionObserver(([entry]) => {
    watching = entry.isIntersecting;
    if (!watching) return;
    measure();
    level();
    mark.classList.remove("waiting");
    wake();
  }, { threshold: 0.15 }).observe(mark);
}
