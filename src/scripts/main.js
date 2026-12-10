import { initNav } from "./nav.js";
import { initMotion } from "./motion.js";
import { initSound } from "./sfx.js";
import { initControls } from "./controls.js";
import { initPointer } from "./pointer.js";

initMotion();
initNav();
initSound();
initControls();
initPointer();

// The liquid metal rim is decoration for phones, so it waits for an idle moment.
if (matchMedia("(max-width: 767px)").matches) {
  const start = () => import("./metal.js").then((m) => m.initMetal(document.querySelector(".metal")));
  addEventListener("load", () => (window.requestIdleCallback ?? setTimeout)(start), { once: true });
}
