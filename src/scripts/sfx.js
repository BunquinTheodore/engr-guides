// Interface sounds synthesised on the spot, so there is nothing to download.
// They are short and quiet, start only after the first tap or key press,
// and stay silent while the video is playing.

const TONES = {
  key: [{ at: 0, freq: 1900, to: 700, length: 0.035, gain: 0.05, type: "square" }],
  tap: [{ at: 0, freq: 520, to: 260, length: 0.07, gain: 0.06, type: "sine" }],
  done: [
    { at: 0, freq: 880, to: 880, length: 0.09, gain: 0.04, type: "sine" },
    { at: 0.09, freq: 1320, to: 1320, length: 0.16, gain: 0.04, type: "sine" },
  ],
};

let context;

const videoPlaying = () => [...document.querySelectorAll("video")].some((video) => !video.paused && !video.ended);

export function play(name) {
  if (!context || context.state !== "running" || videoPlaying()) return;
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

/** Browsers only allow audio after a gesture, so the context is made inside the first one. */
async function unlock() {
  if (!window.AudioContext) return;
  context ??= new AudioContext();
  // Safari also uses "interrupted" after a call or Siri.
  if (context.state !== "running" && context.state !== "closed") await context.resume();
}

export function initSound() {
  document.addEventListener("click", async (event) => {
    const target = event.target.closest("a, button");
    await unlock();
    if (target) play(target.dataset.sfx ?? (target.matches("button") ? "key" : "tap"));
  });
  document.addEventListener("keydown", unlock, { once: true });
}
