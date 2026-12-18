import { initNav } from "./nav.js";
import { initMotion } from "./motion.js";
import { initSound } from "./sfx.js";
import { initControls } from "./controls.js";
import { initPointer } from "./pointer.js";
import { initShowcase } from "./showcase.js";
import { initPrintline } from "./printline.js";
import { initFold } from "./fold.js";
import { initFoot } from "./foot.js";

initMotion();
initNav();
initSound();
initControls();
initPointer();
initShowcase();
initPrintline();
initFold();
initFoot();

// The buttons already wear still CSS chrome. The flowing metal is decoration,
// so it loads after the page and waits for an idle moment.
const startMetal = () => import("./metal.js").then((metal) => metal.initMetal());
const whenIdle = () => (window.requestIdleCallback ?? setTimeout)(startMetal);
if (document.readyState === "complete") whenIdle();
else addEventListener("load", whenIdle, { once: true });
