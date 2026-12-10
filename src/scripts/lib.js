// Pure helpers shared by the page scripts.

const READING_LINE = 0.45;

/** Index of the section being read, given each section's top in viewport pixels. */
export function activeIndex(tops, viewportHeight, atBottom) {
  if (atBottom) return tops.length - 1;
  const line = viewportHeight * READING_LINE;
  return Math.max(0, tops.findLastIndex((top) => top <= line));
}

/** Count-up value for a progress of 0 to 1, with an ease out curve. */
export function countAt(progress, target) {
  const t = Math.min(1, Math.max(0, progress));
  return Math.round((1 - (1 - t) ** 3) * target);
}

export function formatCount(value, target) {
  const text = value.toLocaleString("en-US");
  return value >= target ? `${text}+` : text;
}
