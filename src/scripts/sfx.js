// Interface sounds synthesised on the spot, so there is nothing to download.
// Browsers only allow audio after the first tap or key press.

const STORE = "engr-sound";
const TONES = {
  key: [{ at: 0, freq: 1900, to: 700, length: 0.035, gain: 0.07, type: "square" }],
  tap: [{ at: 0, freq: 520, to: 260, length: 0.07, gain: 0.09, type: "sine" }],
  done: [
    { at: 0, freq: 880, to: 880, length: 0.09, gain: 0.06, type: "sine" },
    { at: 0.09, freq: 1320, to: 1320, length: 0.16, gain: 0.06, type: "sine" },
  ],
};

let context;
let enabled = read() !== "off";

function read() {
  try {
    return localStorage.getItem(STORE);
  } catch {
    return null; // storage is blocked, keep the default
  }
}

function remember(value) {
  try {
    localStorage.setItem(STORE, value);
  } catch {
    // storage is blocked, the choice lasts for this visit only
  }
}

export function play(name) {
  if (!enabled || !context || context.state !== "running") return;
  for (const tone of TONES[name] ?? TONES.tap) {
    const start = context.currentTime + tone.at;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = tone.type;
    osc.frequency.setValueAtTime(tone.freq, start);
    osc.frequency.exponentialRampToValueAtTime(tone.to, start + tone.length);
    gain.gain.setValueAtTime(tone.gain, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.length);
    osc.connect(gain).connect(context.destination);
    osc.start(start);
    osc.stop(start + tone.length);
  }
}

async function unlock() {
  if (!window.AudioContext) return;
  context ??= new AudioContext();
  if (context.state !== "running" && context.state !== "closed") await context.resume();
}

export function initSound() {
  const toggle = document.querySelector("[data-sound]");
  const paint = () => (toggle.textContent = enabled ? "Sound on" : "Sound off");
  paint();

  document.addEventListener("click", async (event) => {
    const target = event.target.closest("a, button");
    if (!target) return;
    if (target === toggle) {
      enabled = !enabled;
      remember(enabled ? "on" : "off");
      paint();
    }
    await unlock();
    play(target.dataset.sfx ?? (target.matches("button") ? "key" : "tap"));
  });
}
