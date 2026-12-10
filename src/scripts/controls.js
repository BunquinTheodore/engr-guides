// Colour pickers and the copy buttons.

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

function initCopy(button, status) {
  const label = button.textContent;
  let timer;
  button.addEventListener("click", async () => {
    const name = button.dataset.copy;
    try {
      await navigator.clipboard.writeText(name);
      button.textContent = "Copied";
      status.textContent = `${name} copied`;
    } catch {
      button.textContent = "Copy failed";
      status.textContent = `Could not copy. The name is ${name}.`;
    }
    clearTimeout(timer);
    timer = setTimeout(() => (button.textContent = label), 1800);
  });
}

export function initControls() {
  document.querySelectorAll("[data-swap]").forEach(initSwap);
  const status = document.querySelector("[data-status]");
  document.querySelectorAll("[data-copy]").forEach((button) => initCopy(button, status));
}
