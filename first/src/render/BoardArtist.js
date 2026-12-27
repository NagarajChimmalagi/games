import { COLOR_MASKS, COLOR_PALETTE } from '../engine/ColorMix.js';
import { TAU, clamp, rgba, mixHex, roundRectPath, mulberry32 } from './canvasUtils.js';

/**
 * Procedural papercraft art for the static layers and board fixtures.
 * Every function draws with the Canvas 2D API only and allocates nothing
 * beyond native gradients/paths. The per-frame callers pass pre-computed
 * sprites and timestamps.
 */

export function paintBoard(ctx, level, layout) {
  const { matW, matH, pad, cell, cols, rows } = layout;
  const radius = Math.round(clamp(pad * 0.92, 8, 20));
  const rand = mulberry32((0xb0a4d + ((level?.id || 1) * 131)) >>> 0);

  ctx.save();
  ctx.translate(pad, pad); // grid origin: (0, 0), mat origin: (-pad, -pad)

  // Layered drop shadows + mat base.
  ctx.save();
  ctx.shadowColor = 'rgba(6,3,1,0.62)';
  ctx.shadowBlur = Math.max(18, pad * 1.5);
  ctx.shadowOffsetY = Math.max(8, pad * 0.55);
  roundRectPath(ctx, -pad, -pad, matW, matH, radius);
  ctx.fillStyle = '#d9c29c';
  ctx.fill();
  ctx.shadowColor = 'rgba(6,3,1,0.42)';
  ctx.shadowBlur = 9;
  ctx.shadowOffsetY = 3;
  roundRectPath(ctx, -pad, -pad, matW, matH, radius);
  ctx.fillStyle = '#e6d1ae';
  ctx.fill();
  ctx.restore();

  // ── Everything below is clipped to the rounded paper mat.
  ctx.save();
  roundRectPath(ctx, -pad, -pad, matW, matH, radius);
  ctx.clip();

  const mg = ctx.createLinearGradient(-pad, -pad, matW - pad, matH - pad);
  mg.addColorStop(0, '#f8ecd6');
  mg.addColorStop(0.5, '#efdec1');
  mg.addColorStop(1, '#e2caa4');
  ctx.fillStyle = mg;
  ctx.fillRect(-pad, -pad, matW, matH);

  const glow = ctx.createRadialGradient(0, 0, 8, 0, 0, Math.max(matW, matH) * 0.86);
  glow.addColorStop(0, 'rgba(255,246,224,0.4)');
  glow.addColorStop(1, 'rgba(255,246,224,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-pad, -pad, matW, matH);

  // Paper speckles + fibres.
  const dots = Math.min(560, Math.round((matW * matH) / 900));
  for (let i = 0; i < dots; i++) {
    const x = -pad + rand() * matW;
    const y = -pad + rand() * matH;
    ctx.fillStyle = rand() < 0.55
      ? 'rgba(96,66,36,' + (0.03 + rand() * 0.045).toFixed(3) + ')'
      : 'rgba(255,255,255,' + (0.05 + rand() * 0.08).toFixed(3) + ')';
    const s = 0.7 + rand() * 1.7;
    ctx.fillRect(x, y, s, s * 1.6);
  }
  for (let i = 0; i < 42; i++) {
    const x = -pad + rand() * matW;
    const y = -pad + rand() * matH;
    const l = 8 + rand() * 26;
    const a = rand() * TAU;
    ctx.strokeStyle = 'rgba(120,86,48,' + (0.05 + rand() * 0.05).toFixed(3) + ')';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(a) * l * 0.5 + (rand() - 0.5) * 5,
      y + Math.sin(a) * l * 0.5 + (rand() - 0.5) * 5,
      x + Math.cos(a) * l,
      y + Math.sin(a) * l,
    );
    ctx.stroke();
  }

  // Recessed paper tiles.
  const inset = Math.max(1.5, cell * 0.035);
  roundRectPath(ctx, -pad + inset, -pad + inset, matW - 2 * inset, matH - 2 * inset, radius);
  ctx.fillStyle = '#b58867';
  ctx.fill();
  ctx.strokeStyle = '#6b4a2e';
  ctx.lineWidth = 0.5;
  ctx.stroke();

  // Grid lines.
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(120,86,48,0.18)';
  for (let i = 0; i <= cols; i++) {
    const x = i * cell;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, rows * cell);
    ctx.stroke();
  }
  for (let i = 0; i <= rows; i++) {
    const y = i * cell;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(cols * cell, y);
    ctx.stroke();
  }

  // Soft inner edge shading.
  const edge = ctx.createLinearGradient(0, -pad, 0, matH - pad);
  edge.addColorStop(0, 'rgba(255,250,235,0.35)');
  edge.addColorStop(0.08, 'rgba(255,250,235,0)');
  edge.addColorStop(0.92, 'rgba(70,40,18,0)');
  edge.addColorStop(1, 'rgba(70,40,18,0.12)');
  ctx.fillStyle = edge;
  ctx.fillRect(-pad, -pad, matW, matH);

  ctx.restore(); // clip
  ctx.restore(); // translate
}

function drawFern(ctx, sx, sy, ang, len, color) {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(ang);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.5, len * 0.02);
  ctx.lineCap = 'round';
  // Stem follows the same spine curve as the leaflet bases so it stays centered.
  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (let i = 1; i <= 20; i++) {
    const u = i / 20;
    ctx.lineTo(len * u, -len * 0.12 * Math.sin(u * Math.PI) - len * 0.04 * u);
  }
  ctx.stroke();
  const n = 10;
  for (let i = 1; i <= n; i++) {
    const u = i / (n + 0.5);
    const px = len * u;
    const py = -len * 0.12 * Math.sin(u * Math.PI) - len * 0.04 * u;
    const l = len * 0.2 * (1 - u * 0.72);
    for (let side = -1; side <= 1; side += 2) {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(side * 1.02 - 0.22);
      ctx.beginPath();
      ctx.ellipse(l * 0.55, 0, l * 0.66, l * 0.2, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawPaperScrap(ctx, cx, cy, w, h, rot, fill) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 7;
  roundRectPath(ctx, -w / 2, -h / 2, w, h, 7);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(120,86,50,0.28)';
  ctx.lineWidth = 1;
  roundRectPath(ctx, -w / 2 + 5, -h / 2 + 5, w - 10, h - 10, 4);
  ctx.stroke();
  ctx.restore();
}

export function paintDesk(ctx, W, H) {
  // Warm wood/plaster desk base.
  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#5a3a24');
  base.addColorStop(0.45, '#3f2818');
  base.addColorStop(1, '#24140d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  // Soft warm pool of light in the center.
  const pool = ctx.createRadialGradient(W * 0.5, H * 0.46, 40, W * 0.5, H * 0.46, Math.max(W, H) * 0.62);
  pool.addColorStop(0, 'rgba(255,210,130,0.18)');
  pool.addColorStop(0.45, 'rgba(200,120,60,0.1)');
  pool.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = pool;
  ctx.fillRect(0, 0, W, H);

  // Subtle wood grain.
  ctx.save();
  ctx.globalAlpha = 0.08;
  for (let y = 0; y < H; y += 10) {
    const wob = Math.sin(y * 0.07) * 10;
    ctx.strokeStyle = y % 20 === 0 ? '#d9b07a' : '#1a0f08';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y + wob);
    ctx.bezierCurveTo(W * 0.25, y + wob + 6, W * 0.75, y + wob - 6, W, y + wob);
    ctx.stroke();
  }
  ctx.restore();

  // Dried fern fronds in opposite corners.
  drawFern(ctx, -12, H * 0.86, -0.58, Math.min(W * 0.22, 250), 'rgba(102,80,46,0.55)');
  drawFern(ctx, W + 10, H * 0.1, 2.42, Math.min(W * 0.2, 230), 'rgba(92,70,42,0.48)');

  // Paper scraps and a pencil resting on the desk (bottom-right).
  const scrapX = W - Math.min(W * 0.13, 190);
  const scrapY = H * 0.83;
  drawPaperScrap(ctx, scrapX, scrapY, 170, 116, -0.2, 'rgba(245,233,210,0.86)');
  drawPaperScrap(ctx, scrapX + 30, scrapY + 16, 146, 102, 0.1, 'rgba(233,215,184,0.82)');
  ctx.save();
  ctx.translate(scrapX + 30, scrapY + 16);
  ctx.rotate(0.1);
  ctx.strokeStyle = 'rgba(120,86,50,0.35)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(-52, -30);
  ctx.lineTo(52, -30);
  ctx.lineTo(0, 26);
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Pencil.
  ctx.save();
  ctx.translate(W * 0.16, H * 0.93);
  ctx.rotate(-0.08);
  ctx.fillStyle = 'rgba(8,5,3,0.38)';
  roundRectPath(ctx, -104, -1, 210, 16, 7);
  ctx.fill();
  const pg = ctx.createLinearGradient(0, -7, 0, 7);
  pg.addColorStop(0, '#e4ac4e');
  pg.addColorStop(0.5, '#b6782e');
  pg.addColorStop(1, '#7c4c1c');
  roundRectPath(ctx, -92, -7, 168, 14, 4);
  ctx.fillStyle = pg;
  ctx.fill();
  ctx.fillStyle = 'rgba(255,230,180,0.3)';
  ctx.fillRect(-86, -5.5, 154, 2);
  ctx.fillStyle = '#dab68c';
  ctx.beginPath();
  ctx.moveTo(76, -7);
  ctx.lineTo(103, 0);
  ctx.lineTo(76, 7);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2a1a12';
  ctx.beginPath();
  ctx.moveTo(96, -1.8);
  ctx.lineTo(103, 0);
  ctx.lineTo(96, 1.8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e9c9b2';
  roundRectPath(ctx, -109, -7, 19, 14, 5);
  ctx.fill();
  ctx.fillStyle = 'rgba(176,96,78,0.85)';
  ctx.fillRect(-101, -7, 4, 14);
  ctx.restore();

  // Soft vignette and HUD scrims.
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.32, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(5,3,2,0.66)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  const scrimH = Math.min(150, H * 0.24);
  const top = ctx.createLinearGradient(0, 0, 0, scrimH);
  top.addColorStop(0, 'rgba(8,5,3,0.6)');
  top.addColorStop(1, 'rgba(5,3,2,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, W, scrimH);

  const bottom = ctx.createLinearGradient(0, H, 0, H - scrimH);
  bottom.addColorStop(0, 'rgba(8,5,3,0.58)');
  bottom.addColorStop(1, 'rgba(5,3,2,0)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, H - scrimH, W, scrimH);
}

export function drawEmitter(ctx, e, x, y, cell, time, sprites, i) {
  const r = cell * 0.28;
  const pulse = 0.9 + 0.1 * Math.sin(time * 3 + i);
  // glow
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 2.2);
  g.addColorStop(0, 'rgba(255,245,210,0.95)');
  g.addColorStop(0.35, 'rgba(255,210,120,0.45)');
  g.addColorStop(1, 'rgba(255,180,80,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.2 * pulse, 0, TAU);
  ctx.fill();
  ctx.restore();

  // body
  ctx.save();
  ctx.fillStyle = '#fff6dc';
  ctx.strokeStyle = 'rgba(120,80,30,0.55)';
  ctx.lineWidth = Math.max(1, cell * 0.03);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // core
  ctx.fillStyle = '#ffe08a';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.45, 0, TAU);
  ctx.fill();
  // direction notch
  const dir = e?.dir || 'E';
  const ang = dir === 'E' ? 0 : dir === 'S' ? Math.PI / 2 : dir === 'W' ? Math.PI : -Math.PI / 2;
  ctx.strokeStyle = 'rgba(180,110,30,0.8)';
  ctx.lineWidth = Math.max(1.5, cell * 0.05);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + Math.cos(ang) * r * 0.2, y + Math.sin(ang) * r * 0.2);
  ctx.lineTo(x + Math.cos(ang) * r * 0.95, y + Math.sin(ang) * r * 0.95);
  ctx.stroke();
  ctx.restore();
}

export function drawLantern(ctx, l, x, y, cell, time, isLit, sprites, i) {
  const r = cell * 0.3;
  const req = l?.requiredColor || l?.color || 'white';
  const pal = {
    white: ['#fff7e6', '#ffe6a8', '#ffcf66'],
    red: ['#ffe6e0', '#ff9a8a', '#ff5a4a'],
    yellow: ['#fff8d8', '#ffe27a', '#ffc83a'],
    blue: ['#e6f2ff', '#9fc5ff', '#5a9dff'],
    orange: ['#fff0d8', '#ffbf7a', '#ff8f3a'],
    purple: ['#f3e8ff', '#d0a8ff', '#a86aff'],
    green: ['#eaffea', '#a8e8a0', '#5fcf6a'],
  }[req] || ['#fff7e6', '#ffe6a8', '#ffcf66'];

  if (isLit) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 2.8);
    glow.addColorStop(0, pal[0]);
    glow.addColorStop(0.3, pal[1]);
    glow.addColorStop(1, 'rgba(255,200,100,0)');
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.6 + Math.sin(time * 2.5 + i) * r * 0.15, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // paper lantern body
  ctx.save();
  const bob = Math.sin(time * 1.8 + i * 0.7) * cell * 0.02;
  ctx.translate(x, y + bob);
  ctx.fillStyle = isLit ? pal[1] : 'rgba(235,225,205,0.9)';
  ctx.strokeStyle = 'rgba(110,70,35,0.55)';
  ctx.lineWidth = Math.max(1, cell * 0.03);
  roundRectPath(ctx, -r, -r * 1.1, r * 2, r * 2.2, r * 0.45);
  ctx.fill();
  ctx.stroke();
  // ribs
  ctx.strokeStyle = 'rgba(120,80,40,0.25)';
  ctx.lineWidth = 1;
  for (let k = -1; k <= 1; k++) {
    ctx.beginPath();
    ctx.moveTo(k * r * 0.45, -r * 1.0);
    ctx.lineTo(k * r * 0.45, r * 1.0);
    ctx.stroke();
  }
  // top/bottom caps
  ctx.fillStyle = '#8a5a35';
  roundRectPath(ctx, -r * 0.55, -r * 1.25, r * 1.1, r * 0.28, 2);
  ctx.fill();
  roundRectPath(ctx, -r * 0.45, r * 0.98, r * 0.9, r * 0.22, 2);
  ctx.fill();
  // flame / core
  ctx.fillStyle = isLit ? '#fff6cf' : 'rgba(180,150,110,0.5)';
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.28, r * 0.42, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export function drawMoth(ctx, x, y, cell, time, isHit, i, sprites) {
  const r = cell * 0.28;
  const flap = Math.sin(time * 8 + i * 1.3) * 0.45;
  ctx.save();
  ctx.translate(x, y + Math.sin(time * 1.5 + i) * cell * 0.03);

  // danger glow when hit
  if (isHit) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 2.2);
    g.addColorStop(0, 'rgba(255,180,220,0.7)');
    g.addColorStop(1, 'rgba(180,80,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.2, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // wings
  ctx.fillStyle = isHit ? 'rgba(255,210,235,0.95)' : 'rgba(235,225,245,0.88)';
  ctx.strokeStyle = 'rgba(90,70,110,0.45)';
  ctx.lineWidth = 1;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.rotate(-0.2 + flap * 0.3);
    ctx.beginPath();
    ctx.ellipse(r * 0.7, -r * 0.1, r * 0.75, r * 0.45, -0.2, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(r * 0.55, r * 0.45, r * 0.5, r * 0.32, 0.25, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // body
  ctx.fillStyle = '#6a5a72';
  roundRectPath(ctx, -r * 0.16, -r * 0.55, r * 0.32, r * 1.1, r * 0.14);
  ctx.fill();
  // antennae
  ctx.strokeStyle = 'rgba(90,70,100,0.7)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-r * 0.08, -r * 0.45);
  ctx.quadraticCurveTo(-r * 0.35, -r * 0.9, -r * 0.2, -r * 1.0);
  ctx.moveTo(r * 0.08, -r * 0.45);
  ctx.quadraticCurveTo(r * 0.35, -r * 0.9, r * 0.2, -r * 1.0);
  ctx.stroke();
  ctx.restore();
}
