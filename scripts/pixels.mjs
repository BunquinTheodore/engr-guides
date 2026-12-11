// Pure pixel helpers for the asset step. Each returns a new RGBA image.

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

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
    for (const [dx, dy] of NEIGHBOURS) visit(x + dx, y + dy);
  }
  return { data: out, width, height };
}

/** Keep only the largest connected group of visible pixels, so stray specks of a poster go. */
export function largestBlob({ data, width, height }) {
  const label = new Int32Array(width * height);
  let best = 0;
  let bestSize = 0;
  let next = 0;
  for (let start = 0; start < label.length; start += 1) {
    if (label[start] || data[start * 4 + 3] === 0) continue;
    next += 1;
    label[start] = next;
    const stack = [start];
    let size = 0;
    while (stack.length) {
      const p = stack.pop();
      size += 1;
      const x = p % width;
      const y = (p - x) / width;
      for (const [dx, dy] of NEIGHBOURS) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const q = ny * width + nx;
        if (label[q] || data[q * 4 + 3] === 0) continue;
        label[q] = next;
        stack.push(q);
      }
    }
    if (size > bestSize) {
      bestSize = size;
      best = next;
    }
  }
  const out = Buffer.from(data);
  for (let p = 0; p < label.length; p += 1) if (label[p] !== best) out[p * 4 + 3] = 0;
  return { data: out, width, height };
}

/** Clear visible pixels that touch a transparent one. Removes a one pixel fringe of background colour. */
export function shaveFringe({ data, width, height }) {
  const out = Buffer.from(data);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const p = y * width + x;
      if (data[p * 4 + 3] === 0) continue;
      const touches = NEIGHBOURS.some(([dx, dy]) => {
        const nx = x + dx;
        const ny = y + dy;
        return nx >= 0 && ny >= 0 && nx < width && ny < height && data[(ny * width + nx) * 4 + 3] === 0;
      });
      if (touches) out[p * 4 + 3] = 0;
    }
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
