import { activeIndex } from "./lib.js";

export function initNav() {
  // The phone menu closes once a place has been chosen.
  const menu = document.querySelector("[data-phone-menu]");
  menu?.addEventListener("click", (event) => {
    if (event.target.closest("a")) menu.open = false;
  });
  // And on Escape or a press anywhere else.
  addEventListener("keydown", (event) => {
    if (menu?.open && event.key === "Escape") {
      menu.open = false;
      menu.querySelector("summary").focus();
    }
  });
  addEventListener("pointerdown", (event) => {
    if (menu?.open && !menu.contains(event.target)) menu.open = false;
  });

  const links = [...document.querySelectorAll("[data-nav]")];
  // Every section counts, so the marker clears on those without a link.
  const sections = [...document.querySelectorAll("section[id], footer[id]")];
  const ids = sections.map((s) => s.id);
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
    const tops = sections.map((s) => s.getBoundingClientRect().top);
    const id = ids[activeIndex(tops, innerHeight, atBottom)];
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
  addEventListener("resize", () => {
    queue();
    moveLine();
  });
  document.fonts.ready.then(moveLine);
  queue();
}
