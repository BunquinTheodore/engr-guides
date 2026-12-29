import { activeIndex } from "./lib.js";

export function initNav() {
  const links = [...document.querySelectorAll("[data-nav]")];
  // Every section counts, so the marker clears on those without a link.
  const sections = [...document.querySelectorAll("section[id], footer[id]")];
  const bar = document.querySelector(".nav nav");
  const line = document.querySelector(".nav-line");
  let current = "";
  let queued = false;

  const moveLine = () => {
    // Menu links only: at the top the brand is current, and a line under the logo looks stray.
    const link = bar.querySelector(`.nav-links [data-nav="${current}"]`);
    line.hidden = !link;
    if (!link || !link.offsetWidth) return;
    const x = link.getBoundingClientRect().left - bar.getBoundingClientRect().left - bar.clientLeft;
    line.style.transform = `translateX(${x}px) scaleX(${link.offsetWidth / line.offsetWidth})`;
  };

  const update = () => {
    queued = false;
    const atBottom = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
    // A section that is closed (About, until it is opened) has no place on the page.
    const shown = sections.filter((s) => s.getClientRects().length);
    const tops = shown.map((s) => s.getBoundingClientRect().top);
    const id = shown[activeIndex(tops, innerHeight, atBottom)]?.id;
    if (id === current) return;
    current = id;
    for (const link of links) {
      if (link.dataset.nav === id) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
    moveLine();
  };

  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(update);
  };

  addEventListener("scroll", queue, { passive: true });
  // Opening or closing About can swap what is on screen without any scroll.
  addEventListener("hashchange", queue);
  addEventListener("resize", () => {
    queue();
    moveLine();
  });
  document.fonts.ready.then(moveLine);
  queue();
}
