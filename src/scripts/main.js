import { initNav } from "./nav.js";
import { initBar } from "./bar.js";
import { initMotion } from "./motion.js";
import { initSound } from "./sfx.js";
import { initPointer } from "./pointer.js";
import { initShowcase } from "./showcase.js";
import { initTools } from "./tools.js";
import { initWhenNear } from "./near.js";
import { initFold } from "./fold.js";
import { initFoot } from "./foot.js";

initMotion();
initNav();
initSound();
initPointer();
initShowcase();
initTools();
initWhenNear("[data-printline]", async () => (await import("./printline.js")).initPrintline());
initWhenNear("[data-foot-mark]", async (root) => (await import("./water.js")).initWater(root));
initWhenNear("[data-ribbon]", async (root) => (await import("./ribbon.js")).initRibbon(root));
initWhenNear("[data-making]", async (root) => {
  try {
    (await import("./making.js")).initMaking(root);
  } catch (error) {
    root.classList.add("failed"); // phones then list every printing step (phone.css)
    throw error;
  }
});
initFold();
initFoot();
// After the scenes, which name the colours the bar follows.
initBar();

// The buttons already wear still CSS chrome. The flowing metal is decoration,
// so it loads after the page and waits for an idle moment.
const startMetal = () => import("./metal.js").then((metal) => metal.initMetal());
const whenIdle = () => (window.requestIdleCallback ?? setTimeout)(startMetal);
if (document.readyState === "complete") whenIdle();
else addEventListener("load", whenIdle, { once: true });
