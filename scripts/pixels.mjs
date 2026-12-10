// Pure pixel helpers for the asset step. Both return a new RGBA image.

/**
 * Make the background transparent by flood filling inward from the edges.
 * Pixels that match but are enclosed by the product are left alone.
 */
export function cutout({ data, width, height }, isBackground) {
  const out = Buffer.from(data);
  const seen = new Uint8Array(width * height);
  const stack = [];
  const visit = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const p = y * width + x;
    if (seen[p]) return;
    seen[p] = 1;
    const i = p * 4;
    if (data[i + 3] !== 0 && !isBackground(data[i], data[i + 1], data[i + 2])) return;
    out[i + 3] = 0;
    stack.push(p);
  };

  for (let x = 0; x < width; x += 1) {
    visit(x, 0);
    visit(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    visit(0, y);
    visit(width - 1, y);
  }
  while (stack.length) {
    const p = stack.pop();
    const x = p % width;
    const y = (p - x) / width;
    visit(x + 1, y);
    visit(x - 1, y);
    visit(x, y + 1);
    visit(x, y - 1);
  }
  return { data: out, width, height };
}

/** Black artwork whose alpha says how much each pixel belongs to the logo. */
export function inkMask({ data, width, height }, inkStrength) {
  const out = Buffer.alloc(width * height * 4);
  for (let i = 0; i < out.length; i += 4) {
    const strength = inkStrength(data[i], data[i + 1], data[i + 2]);
    out[i + 3] = Math.max(0, Math.min(255, Math.round(strength)));
  }
  return { data: out, width, height };
}
