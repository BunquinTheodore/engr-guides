// The footer name standing in water: a mirrored copy under the letters that wavers, with rings
// spreading where the pointer passes. Drawn once, then shifted a thin row at a time each frame.
import { PHONE, fitCanvas, whileVisible } from "./near.js";

const ROW = 2; // height of one wavering row, in CSS pixels
const RING_LIFE = 1.8; // seconds
const RING_SPEED = 90; // pixels a second
const RING_GAP = 0.14; // seconds between rings left by a moving pointer
const DRIP = 2.6; // a ring of its own this often, so the water is never quite still
const MAX_RINGS = 8;
const SETTLE = 8; // on tablets the water stills after this many seconds, to spare the battery
const FRAME = 1 / 30; // seconds; a slow wave needs no more

export async function initWater(mark) {
  const canvas = mark.querySelector("[data-foot-water]");
  const word = mark.querySelector(".foot-word");
  if (!canvas || !word) return;
  const still = matchMedia(`(prefers-reduced-motion: reduce), ${PHONE}`); // on phones the water is still
  await document.fonts.ready;

  const source = document.createElement("canvas");
  let g;
  let w = 0;
  let h = 0;
  const ratio = 1; // a soft reflection gains nothing from a sharper canvas, and costs four times as much
  let time = 0;
  let painted = 0;
  let until = SETTLE;
  const phone = matchMedia("(pointer: coarse)");
  let dripped = 0;
  let touched = 0;
  let rings = [];

  /** The letters of the lowest line, upside down, with their feet on the top edge. */
  const mirror = () => {
    const style = getComputedStyle(word);
    const size = parseFloat(style.fontSize);
    const letters = [...word.querySelectorAll(".foot-l")];
    const lowest = Math.max(...letters.map((l) => l.offsetTop));
    const row = letters.filter((l) => l.offsetTop > lowest - size / 2);
    source.width = canvas.width;
    source.height = canvas.height;
    const s = source.getContext("2d");
    s.setTransform(ratio, 0, 0, -ratio, 0, 0);
    s.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
    s.fillStyle = "#ffbc54"; // the letters above are solid yellow too
    for (const letter of row) s.fillText(letter.dataset.l, word.offsetLeft + letter.offsetLeft - canvas.offsetLeft, 0);
    // The canvas starts at the baseline: pull it up over the room the line leaves under the letters.
    const m = s.measureText("E");
    const baseline = (row[0].offsetHeight - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent;
    canvas.style.marginTop = `${baseline - row[0].offsetHeight}px`;
  };

  const paint = () => {
    g.clearRect(0, 0, w, h);
    for (let y = 0; y < h; y += ROW) {
      const depth = y / h;
      const sway = still.matches ? 0 : Math.sin(y * 0.16 - time * 2.4) * (0.6 + depth * 5) + Math.sin(y * 0.047 + time * 1.3) * depth * 4;
      g.globalAlpha = 0.5 * (1 - depth) ** 1.3;
      g.drawImage(source, 0, y * ratio, source.width, ROW * ratio, sway, y, w, ROW);
    }
    g.strokeStyle = "#fff3dc";
    g.lineWidth = 1.5;
    for (const ring of rings) {
      const age = (time - ring.born) / RING_LIFE;
      for (const lag of [0, 14]) {
        const r = (time - ring.born) * RING_SPEED - lag;
        if (r <= 0) continue;
        g.globalAlpha = 0.35 * (1 - age);
        g.beginPath();
        g.ellipse(ring.x, ring.y, r, r * 0.34, 0, 0, Math.PI * 2);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
  };

  const drop = (x, y) => {
    rings = [...rings.slice(1 - MAX_RINGS), { x, y, born: time }];
  };

  const size = () => {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    g = fitCanvas(canvas, w, h, ratio);
    mirror();
    paint();
  };

  const wake = whileVisible(
    canvas,
    (dt) => {
      time += dt;
      // No new drip that the water would settle around, or its ring would freeze there.
      if (time - dripped > DRIP && (!phone.matches || until - time > RING_LIFE)) {
        dripped = time;
        drop(w * (0.1 + Math.random() * 0.8), h * (0.1 + Math.random() * 0.4));
      }
      if (time - painted < FRAME) return;
      painted = time;
      rings = rings.filter((ring) => time - ring.born < RING_LIFE);
      paint();
    },
    () => !still.matches && (!phone.matches || time < until),
  );

  /** Stir it again: the reader has arrived at it or touched it. */
  const stir = () => {
    until = time + SETTLE;
    wake();
  };
  mark.addEventListener("pointerdown", stir);
  mark.addEventListener("pointermove", (event) => {
    stir();
    if (still.matches || time - touched < RING_GAP) return;
    touched = time;
    const box = canvas.getBoundingClientRect();
    drop(event.clientX - box.left, Math.max(4, Math.min(box.height * 0.6, event.clientY - box.top)));
  });

  size();
  new ResizeObserver(() => {
    if (canvas.clientWidth !== w || canvas.clientHeight !== h) size();
  }).observe(canvas);
  still.addEventListener("change", () => {
    rings = [];
    paint();
    wake();
  });
  new IntersectionObserver(([entry]) => entry.isIntersecting && stir()).observe(canvas);
}
