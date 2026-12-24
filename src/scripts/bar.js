// The bar at the top, and the dock on phones, wear the colour of whatever is under it. Anything on the page can name its
// colour with data-bar; the pinned scenes change theirs as they play. CSS fades between them.

const LIGHT_TEXT_BELOW = 0.3;

/** Relative luminance of a #rgb or #rrggbb colour, from 0 for black to 1 for white. */
export function luminance(hex) {
  const digits = hex.slice(1);
  const full = digits.length === 3 ? [...digits].map((d) => d + d).join("") : digits;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(full.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The colour of the last, so the innermost, zone that spans the given line. */
export function colourAt(zones, line) {
  return zones.findLast((zone) => zone.top <= line && zone.bottom > line)?.colour ?? "#ffffff";
}

/** Tells the still metal rims to repaint; the moving ones follow anyway (see metal.js). */
const announceSurface = () => document.dispatchEvent(new Event("surfacechange"));

export function initBar() {
  const bar = document.querySelector(".nav");
  const dock = document.querySelector(".dock");
  const browser = document.querySelector('meta[name="theme-color"]');
  const marked = [...document.querySelectorAll("[data-bar]")];
  let queued = false;

  const wear = (element, colour) => {
    if (element.dataset.worn === colour) return;
    element.dataset.worn = colour;
    element.style.setProperty("--surface", colour);
    element.classList.toggle("on-dark", luminance(colour) < LIGHT_TEXT_BELOW);
    announceSurface();
  };
  const update = () => {
    queued = false;
    const zones = marked
      .filter((e) => !e.parentElement.closest(".pinned[data-bar]")) // a playing scene speaks for its parts
      .map((e) => {
        const { top, bottom } = e.getBoundingClientRect();
        return { top, bottom, colour: e.dataset.bar };
      });
    // The bar takes what touches it from below: one pixel in, so a scene pinned right under it counts.
    const top = colourAt(zones, bar.offsetHeight + 1);
    wear(bar, top);
    browser?.setAttribute("content", top);
    // The phone dock takes what lies behind its middle.
    if (dock.offsetHeight) wear(dock, colourAt(zones, dock.offsetTop + dock.offsetHeight / 2));
  };
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(update);
  };

  // A scene names a new colour while it is under the bar, sometimes after the scroll has ended.
  const changed = new MutationObserver(queue);
  for (const e of marked) changed.observe(e, { attributes: true, attributeFilter: ["data-bar"] });
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  update();
}
