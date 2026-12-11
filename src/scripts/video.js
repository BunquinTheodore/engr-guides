// The video plays while it is on screen and pauses when it leaves. Browsers only
// allow autoplay without sound, so it starts muted; the controls turn sound on.

const VISIBLE_SHARE = 0.5;

export function initVideo() {
  const video = document.querySelector("video[data-autoplay]");
  if (!video || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  // A pause the visitor asked for must stick, so remember which pauses were ours.
  let pausedByScroll = false;
  let stoppedByVisitor = false;
  video.addEventListener("pause", () => {
    stoppedByVisitor = !pausedByScroll && !video.ended;
    pausedByScroll = false;
  });
  video.addEventListener("play", () => (stoppedByVisitor = false));

  const play = () => {
    if (stoppedByVisitor || video.ended || !video.paused) return;
    // Refused autoplay (data saver, low power) leaves the poster and controls.
    // AbortError only means we paused it again before it started.
    video.play().catch((error) => {
      if (error.name !== "AbortError") console.info("Autoplay not allowed:", error.name);
    });
  };

  video.muted = true;
  new IntersectionObserver(
    ([entry]) => {
      if (entry.intersectionRatio >= VISIBLE_SHARE) return play();
      if (video.paused) return;
      pausedByScroll = true;
      video.pause();
    },
    { threshold: [0, VISIBLE_SHARE] },
  ).observe(video);
}
