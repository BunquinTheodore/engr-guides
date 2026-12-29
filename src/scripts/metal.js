// Liquid metal for every button.
// A worker owns the single WebGL context and paints each button in turn; this
// file only decides what to paint and puts the finished bitmaps on screen, so
// the page stays responsive. Only what is on screen animates, and nothing runs
// in a hidden tab or under reduced motion. Without a worker, WebGL or a
// graphics chip the buttons keep their still CSS chrome.
//
// For checking by hand: ?metal=off keeps the CSS chrome, ?metal=force animates
// even on a software renderer.

const FRAME_MS = 1000 / 30;
const MAX_ANIMATED = 8;
const FADE_MS = 450; // a little longer than the --surface transition in the styles
const MAX_RATIO = 2;
const HOVER_SPEED = 2.2;
const LOOP_SECONDS = 20 * Math.PI;

/** A registered colour property as three numbers from 0 to 1, or null when it holds none. */
function colourOf(host, name) {
  const value = getComputedStyle(host).getPropertyValue(name);
  const parts = value.startsWith("rgb") ? value.match(/[\d.]+/g).slice(0, 3) : [];
  return parts.length === 3 ? parts.map((part) => part / 255) : null;
}
/** The colour the button sits on. Mid-fade it is the colour of that moment. */
const tintOf = (host) => colourOf(host, "--surface") ?? [1, 1, 1];

/** The button's own metal, dark and light end, when its styles name one (.mbtn.gold). */
function metalOf(host) {
  const deep = colourOf(host, "--metal-deep");
  const bright = colourOf(host, "--metal-bright");
  return deep && bright ? { deep, bright } : null;
}

function createSurface(host, id) {
  let canvas = host.querySelector(":scope > canvas.metal");
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.className = "metal";
    canvas.setAttribute("aria-hidden", "true");
    host.prepend(canvas);
  }
  return {
    id,
    host,
    canvas,
    context: canvas.getContext("bitmaprenderer"),
    // Rim only: the middle of a button keeps its CSS face.
    face: 0,
    rim: 2.5,
    radius: 12,
    // Each button starts at a different point of the loop so the rims do not pulse together.
    time: (host.getBoundingClientRect().left * 0.013 + host.offsetTop * 0.007) % LOOP_SECONDS,
    visible: false,
    painted: false,
  };
}

function start(worker) {
  const surfaces = [...document.querySelectorAll(".mbtn")].map(createSurface);
  // Flowing chrome needs a loop that never ends. Phones keep one still frame of it instead, which saves battery and lag.
  const still = matchMedia("(prefers-reduced-motion: reduce), (pointer: coarse)");
  const waiting = new Set(); // surfaces that need one frame, moving or not
  let handle = 0;
  let last = 0;
  let busy = false;

  const ratio = () => Math.min(devicePixelRatio || 1, MAX_RATIO);

  /** Ask the worker for one frame of each given surface. One request at a time. */
  const request = (list) => {
    const scale = ratio();
    const jobs = list
      .map((surface) => ({
        id: surface.id,
        width: Math.round(surface.host.offsetWidth * scale),
        height: Math.round(surface.host.offsetHeight * scale),
        time: surface.time,
        rim: surface.rim * scale,
        radius: surface.radius * scale,
        face: surface.face,
        tint: tintOf(surface.host),
        metal: metalOf(surface.host),
      }))
      .filter((job) => job.width > 0 && job.height > 0);
    if (!jobs.length) return;
    busy = true;
    worker.postMessage({ jobs });
  };
  const flushWaiting = () => {
    if (busy || !waiting.size) return;
    const list = [...waiting];
    waiting.clear();
    request(list);
  };

  /** The few visible surfaces closest to the middle of the screen. */
  const nearest = () => {
    const middle = innerHeight / 2;
    return surfaces
      .filter((surface) => surface.visible)
      .map((surface) => {
        const box = surface.host.getBoundingClientRect();
        return { surface, distance: Math.abs(box.top + box.height / 2 - middle) };
      })
      .sort((a, b) => a.distance - b.distance)
      .slice(0, MAX_ANIMATED)
      .map((entry) => entry.surface);
  };

  const frame = (now) => {
    handle = requestAnimationFrame(frame);
    if (busy || now - last < FRAME_MS) return;
    const step = Math.min(0.1, (now - last) / 1000);
    last = now;
    const moving = nearest();
    for (const surface of moving) surface.time = (surface.time + step * (surface.host.matches(":hover") ? HOVER_SPEED : 1)) % LOOP_SECONDS;
    const list = [...new Set([...moving, ...waiting])];
    waiting.clear();
    request(list);
  };
  const stop = () => {
    cancelAnimationFrame(handle);
    handle = 0;
  };
  const update = () => {
    const idle = document.hidden || still.matches || !surfaces.some((surface) => surface.visible);
    if (idle) {
      stop();
      // Under reduced motion each button still gets one frame, just no loop.
      return flushWaiting();
    }
    if (!handle) handle = requestAnimationFrame(frame);
  };

  /** A section named a new colour. The loop picks it up by itself; standing still, each needs a frame. */
  const repaint = () => {
    for (const surface of surfaces) if (surface.visible) waiting.add(surface);
    update();
  };
  let settled = 0;
  const recolour = () => {
    repaint();
    // With no loop running, the frame above catches the colour as the fade starts. Paint again when it has ended.
    if (!still.matches) return;
    clearTimeout(settled);
    settled = setTimeout(repaint, FADE_MS);
  };

  /** Context lost or the worker failed: take the canvases away and the CSS chrome shows again. */
  const giveUp = () => {
    busy = false;
    stop();
    seen.disconnect();
    sized.disconnect();
    document.removeEventListener("visibilitychange", update);
    document.removeEventListener("surfacechange", recolour);
    still.removeEventListener("change", update);
    waiting.clear();
    for (const surface of surfaces) {
      surface.canvas.remove();
      surface.host.classList.remove("has-metal");
    }
    surfaces.length = 0;
    worker.terminate();
  };
  worker.onerror = giveUp;
  worker.onmessageerror = giveUp;
  worker.onmessage = ({ data }) => {
    busy = false;
    if (data.lost) return giveUp();
    for (const { id, bitmap } of data.frames) {
      const surface = surfaces[id];
      if (!surface) continue;
      surface.context.transferFromImageBitmap(bitmap);
      surface.painted = true;
      surface.host.classList.add("has-metal");
    }
    if (!handle) flushWaiting();
  };

  const byHost = new Map(surfaces.map((surface) => [surface.host, surface]));
  const seen = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const surface = byHost.get(entry.target);
      if (!surface) continue;
      surface.visible = entry.isIntersecting;
      if (surface.visible && !surface.painted) waiting.add(surface);
    }
    update();
  });
  const sized = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const surface = byHost.get(entry.target);
      if (!surface) continue;
      surface.painted = false;
      if (surface.visible) waiting.add(surface);
    }
    update();
  });
  for (const surface of surfaces) {
    sized.observe(surface.host);
    seen.observe(surface.host);
  }
  document.addEventListener("visibilitychange", update);
  document.addEventListener("surfacechange", recolour);
  still.addEventListener("change", update);
}

export function initMetal() {
  const wish = new URLSearchParams(location.search).get("metal");
  const able = window.Worker && window.OffscreenCanvas && window.ImageBitmapRenderingContext;
  if (!able || wish === "off") return; // the CSS chrome stays

  const worker = new Worker(new URL("./metal-worker.js", import.meta.url), { type: "module" });
  worker.onerror = () => worker.terminate();
  worker.onmessage = ({ data }) => {
    if (data.ready) start(worker);
    else worker.terminate(); // no usable WebGL, the CSS chrome stays
  };
  worker.postMessage({ setup: true, force: wish === "force" });
}
