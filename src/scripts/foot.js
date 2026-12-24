// The footer wordmark. A pale light follows the pointer across the letters.
const FOLLOW_MS = 45; // how quickly the light closes in on the pointer, at any frame rate

export function initFoot() {
  const mark = document.querySelector("[data-foot-mark]");
  if (!mark) return;
  const word = mark.querySelector(".foot-word");
  const letters = [...word.querySelectorAll(".foot-l")];
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let box = null;
  let frame = 0;
  let pointer = null;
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
    if (!pointer) return;
    box = word.getBoundingClientRect();
    const tx = pointer.x - box.left;
    const ty = pointer.y - box.top;
    // Arriving, the light appears where the pointer is; after that it glides.
    const pull = word.style.getPropertyValue("--mx") ? 1 - Math.exp(-Math.min(50, now - last) / FOLLOW_MS) : 1;
    last = now;
    x += (tx - x) * pull;
    y += (ty - y) * pull;
    word.style.setProperty("--mx", x.toFixed(1) + "px");
    word.style.setProperty("--my", y.toFixed(1) + "px");
    if (Math.abs(tx - x) + Math.abs(ty - y) > 0.5) frame = requestAnimationFrame(draw);
  };

  const aim = (event) => {
    pointer = { x: event.clientX, y: event.clientY };
    if (!still.matches && !frame) frame = requestAnimationFrame(draw);
  };
  mark.addEventListener("pointermove", aim);
  mark.addEventListener("pointerdown", aim);
  const leave = () => {
    pointer = null;
    word.style.removeProperty("--mx");
    word.style.removeProperty("--my");
  };
  for (const type of ["pointerleave", "pointercancel"]) mark.addEventListener(type, leave);

  if (!still.matches) mark.classList.add("waiting");
  still.addEventListener("change", () => still.matches && mark.classList.remove("waiting"));
  addEventListener("resize", measure);
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    measure();
    mark.classList.remove("waiting");
  }, { threshold: 0.15 }).observe(mark);
}
