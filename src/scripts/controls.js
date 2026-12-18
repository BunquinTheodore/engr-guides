// Colour pickers.

function initSwap(root) {
  const buttons = [...root.querySelectorAll("[data-pick]")];
  const items = [...root.querySelectorAll("[data-key]")];
  for (const button of buttons) {
    button.addEventListener("click", () => {
      for (const other of buttons) other.setAttribute("aria-pressed", String(other === button));
      for (const item of items) item.hidden = item.dataset.key !== button.dataset.pick;
    });
  }
}

export function initControls() {
  document.querySelectorAll("[data-swap]").forEach(initSwap);
}
