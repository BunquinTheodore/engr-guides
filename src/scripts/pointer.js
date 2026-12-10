// Mouse only: a ring that trails the cursor and a slight lean on the hero products.

export function initPointer() {
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const ring = document.querySelector(".ring");
  const products = document.querySelector("[data-tilt]");
  const target = { x: 0, y: 0 };
  let position = null;
  let running = false;

  const frame = () => {
    position = { x: position.x + (target.x - position.x) * 0.22, y: position.y + (target.y - position.y) * 0.22 };
    ring.style.translate = `${position.x}px ${position.y}px`;
    running = Math.abs(target.x - position.x) + Math.abs(target.y - position.y) > 0.2;
    if (running) requestAnimationFrame(frame);
  };

  addEventListener(
    "pointermove",
    (event) => {
      target.x = event.clientX;
      target.y = event.clientY;
      position ??= { ...target };
      ring.classList.add("on");
      ring.classList.toggle("over", Boolean(event.target.closest("a, button, .shelf > li")));
      products.style.setProperty("--mx", `${(event.clientX / innerWidth - 0.5) * 14}px`);
      products.style.setProperty("--my", `${(event.clientY / innerHeight - 0.5) * 10}px`);
      if (running) return;
      running = true;
      requestAnimationFrame(frame);
    },
    { passive: true },
  );
  document.documentElement.addEventListener("pointerleave", () => ring.classList.remove("on"));
}
