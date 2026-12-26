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
  const rand = mulberry32((0xb0a4d + level.id * 131) >>> 0);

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
    const x = -pad + i * cell;
    ctx.beginPath();
    ctx.moveTo(x, -pad);
    ctx.lineTo(x, -pad + matH);
    ctx.stroke();
  }
  for (let i = 0; i <= rows; i++) {
    const y = -pad + i * cell;
    ctx.beginPath();
    ctx.moveTo(-pad, y);
    ctx.lineTo(-pad + matW, y);
    ctx.stroke();
  }

  // Tile numbers.
  ctx.fillStyle = '#4a2e1a';
  ctx.font = '700 21px/1.05 var(--display)';
  ctx.textBaseline = 'middle';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cellX = -pad + c * cell + cell / 2;
      const cellY = -pad + r * cell + cell / 2;
      if (level && level.id === (r * cols + c + 1).toString()) {
        ctx.fillStyle = '#f2a02a';
        ctx.shadowColor = 'rgba(140,76,12,0.35)';
        ctx.shadowBlur = 2;
      } else {
        ctx.fillStyle = '#4a2e1a';
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
      }
      ctx.fillText((r * cols + c + 1).toString(), cellX, cellY);
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
    }
  }

  // Level title.
  ctx.fillStyle = '#3a2617';
  ctx.font = '700 17px/1.2 var(--display)';
  ctx.textBaseline = 'top';
  ctx.shadowColor = 'rgba(8,5,3,0.38)';
  ctx.shadowBlur = 6;
  if (level && level.title) {
    const titleX = -pad;
    const titleY = -pad - 22;
    ctx.fillText(level.title, titleX, titleY);
  }
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;

  // Mirrors.
  if (level && level.mirrors) {
    for (const m of level.mirrors) {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      ctx.strokeStyle = m.direction === 'd1' ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-15, -15);
      ctx.lineTo(15, 15);
      ctx.moveTo(15, -15);
      ctx.lineTo(-15, 15);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Tints.
  if (level && level.tints) {
    for (const t of level.tints) {
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.fillStyle = t.color === 'red' ? 'rgba(255,80,80,0.4)' : t.color === 'yellow' ? 'rgba(255,223,80,0.4)' : 'rgba(80,150,255,0.4)';
      ctx.globalAlpha = 0.4;
      ctx.fillRect(-20, -20, 40, 40);
      ctx.restore();
    }
  }

  // Splitters.
  if (level && level.splitters) {
    for (const s of level.splitters) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.strokeStyle = 'rgba(255,215,0,0.6)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(20, 0);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Opaque.
  if (level && level.opaque) {
    for (const o of level.opaque) {
      ctx.save();
      ctx.translate(o.x, o.y);
      ctx.fillStyle = 'rgba(80,40,20,0.7)';
      ctx.fillRect(-20, -20, 40, 40);
      ctx.restore();
    }
  }

  // Moth hazards.
  if (level && level.moths) {
    for (const m of level.moths) {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.arc(0, 0, 20, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  // Lanterns.
  if (level && level.lanterns) {
    for (const l of level.lanterns) {
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.fillStyle = '#ffe8c3';
      ctx.arc(0, 0, 18, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  // Firefly hints.
  if (level && level.fireflies) {
    for (const f of level.fireflies) {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.fillStyle = 'rgba(255,255,100,0.6)';
      ctx.arc(0, 0, 8, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  // Star gate.
  if (level && level.starGate) {
    ctx.save();
    ctx.translate(starGate.x, starGate.y);
    ctx.fillStyle = 'gold';
    ctx.font = 'bold 14px sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', 0, 0);
    ctx.restore();
  }

  ctx.restore();
}

function drawFern(ctx, sx, sy, ang, len, color) {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(ang);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.5, len * 0.02);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.5, -len * 0.14, len, -len * 0.06);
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
  ctx.fillRect(0, 0, W, H);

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
}

export function drawEmitter(ctx, e, x, y, cell, time, sprites, i) {
  // Emitter drawing code
}

export function drawLantern(ctx, x, y) {
  ctx.fillStyle = '#ffe8c3';
  ctx.arc(x, y, 18, 0, Math.PI * 2);
  ctx.fill();
}

export function drawMoth(ctx, x, y) {
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.arc(x, y, 20, 0, Math.PI * 2);
  ctx.fill();
}