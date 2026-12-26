export const TAU = Math.PI * 2;

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Deterministic PRNG (Mulberry32) for static procedural textures. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rgb(hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

/** `rgba("#ffcc88", 0.4)` → `rgba(255,204,136,0.4)` */
export function rgba(hex, alpha) {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function mixHex(hexA, hexB, t) {
  const a = rgb(hexA);
  const b = rgb(hexB);
  const r = Math.round(lerp(a[0], b[0], t));
  const g = Math.round(lerp(a[1], b[1], t));
  const bl = Math.round(lerp(a[2], b[2], t));
  return `rgb(${r},${g},${bl})`;
}

/**
 * Rounded rectangle path. `radius` may be a number or [tl, tr, br, bl].
 * Uses explicit curves so it behaves identically across browsers.
 */
export function roundRectPath(ctx, x, y, w, h, radius) {
  let tl;
  let tr;
  let br;
  let bl;
  if (Array.isArray(radius)) {
    [tl, tr, br, bl] = radius;
  } else {
    tl = tr = br = bl = radius;
  }
  const maxR = Math.min(Math.abs(w), Math.abs(h)) / 2;
  tl = Math.min(tl, maxR);
  tr = Math.min(tr, maxR);
  br = Math.min(br, maxR);
  bl = Math.min(bl, maxR);
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
  ctx.lineTo(x + w, y + h - br);
  ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
  ctx.lineTo(x + bl, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
  ctx.lineTo(x, y + tl);
  ctx.quadraticCurveTo(x, y, x + tl, y);
  ctx.closePath();
}

/** Create a DPR-aware offscreen layer whose drawing coordinates are CSS px. */
export function makeLayer(widthCss, heightCss, dpr) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(widthCss * dpr));
  canvas.height = Math.max(1, Math.ceil(heightCss * dpr));
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { canvas, ctx, width: widthCss, height: heightCss };
}

/** Soft additive radial sprite used for halos, fireflies and motes. */
export function makeGlowSprite(hexCore, hexGlow, size = 160) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = size / 2;
  const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0, rgba(hexCore, 0.95));
  grad.addColorStop(0.18, rgba(hexCore, 0.72));
  grad.addColorStop(0.42, rgba(hexGlow, 0.38));
  grad.addColorStop(0.72, rgba(hexGlow, 0.11));
  grad.addColorStop(1, rgba(hexGlow, 0));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * Paper bounce easing: 300ms cubic-bezier(.22,.72,.30,1.10).
 * The y2 > 1 gives a tiny settle-bounce past the destination.
 */
export function foldEase(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const x1 = 0.22;
  const y1 = 0.72;
  const x2 = 0.3;
  const y2 = 1.1;
  const bez = (u, p1, p2) => {
    const v = 1 - u;
    return 3 * v * v * u * p1 + 3 * v * u * u * p2 + u * u * u;
  };
  const dbez = (u, p1, p2) => {
    const v = 1 - u;
    return 3 * v * v * p1 + 6 * v * u * (p2 - p1) + 3 * u * u * (1 - p2);
  };
  let u = t;
  for (let i = 0; i < 6; i++) {
    const x = bez(u, x1, x2) - t;
    if (Math.abs(x) < 1e-5) break;
    const d = dbez(u, x1, x2);
    if (Math.abs(d) < 1e-6) break;
    u = clamp(u - x / d, 0, 1);
  }
  return bez(u, y1, y2);
}

/** Mix a hex colour toward another hex colour and return rgba(). */
export function mixRgba(hexA, hexB, t, alpha) {
  const a = rgb(hexA);
  const b = rgb(hexB);
  const r = Math.round(lerp(a[0], b[0], t));
  const g = Math.round(lerp(a[1], b[1], t));
  const bl = Math.round(lerp(a[2], b[2], t));
  return `rgba(${r},${g},${bl},${alpha})`;
}
