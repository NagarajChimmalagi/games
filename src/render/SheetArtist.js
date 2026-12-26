import { clamp, lerp, roundRectPath, rgba, TAU } from './canvasUtils.js';

/**
 * Procedural origami paper art + 2.5D fold geometry.
 * All drawing happens in a local frame whose +x axis points from the anchor
 * cell toward the unfolded flap cell. The anchor center is (0,0); the crease
 * sits at x = +half a cell; the flap's far edge starts at +3*half - inset.
 */

const TINT_STYLE = {
  red: { base: '#d94f4a', light: '#ff9586', deep: '#9e2f3a', line: '#6a1f2b', glow: '#ffb1a3' },
  yellow: { base: '#edc043', light: '#ffe98f', deep: '#c18a1e', line: '#7d5718', glow: '#fff2b0' },
  blue: { base: '#4f82dc', light: '#9cc2ff', deep: '#2b55a6', line: '#1d356e', glow: '#c3ddff' },
};

function tintStyle(sheet) {
  return TINT_STYLE[sheet.color] || TINT_STYLE.blue;
}

/** Screen-space "/" or "\" converted into the sheet's rotated local frame. */
function mirrorLocalDir(axis, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  if (axis === 'D1') return { x: c - s, y: -s - c }; // screen (1,-1) = "/"
  return { x: c + s, y: -s + c }; // screen (1,1) = "\"
}

function fillBodyGradient(ctx, sheet, x0, y0, w, h, alpha = 1) {
  const g = ctx.createLinearGradient(x0, y0, x0 + w * 0.35, y0 + h);
  if (sheet.type === 'tint') {
    const st = tintStyle(sheet);
    g.addColorStop(0, rgba(st.light, alpha));
    g.addColorStop(0.48, rgba(st.base, alpha));
    g.addColorStop(1, rgba(st.deep, alpha));
  } else if (sheet.type === 'mirror') {
    g.addColorStop(0, rgba('#ffffff', alpha));
    g.addColorStop(0.24, rgba('#e7edf4', alpha));
    g.addColorStop(0.52, rgba('#aebdcd', alpha));
    g.addColorStop(0.7, rgba('#eef3f8', alpha));
    g.addColorStop(1, rgba('#8395a9', alpha));
  } else if (sheet.type === 'opaque') {
    g.addColorStop(0, rgba('#34496a', alpha));
    g.addColorStop(0.55, rgba('#22324d', alpha));
    g.addColorStop(1, rgba('#162238', alpha));
  } else {
    // splitter: pearlescent lilac folded over a pale mint edge
    g.addColorStop(0, rgba('#fff7fd', alpha));
    g.addColorStop(0.32, rgba('#ecd9f4', alpha));
    g.addColorStop(0.64, rgba('#d8e5f6', alpha));
    g.addColorStop(1, rgba('#cbb8e6', alpha));
  }
  ctx.fillStyle = g;
}

function drawCornerTab(ctx, x, y, size, flipX = false) {
  ctx.save();
  const dir = flipX ? -1 : 1;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - size * dir, y);
  ctx.quadraticCurveTo(x - size * 0.42 * dir, y - size * 0.42, x, y - size);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,249,233,0.94)';
  ctx.shadowColor = 'rgba(30,18,10,0.38)';
  ctx.shadowBlur = size * 0.55;
  ctx.shadowOffsetX = dir * size * 0.12;
  ctx.shadowOffsetY = size * 0.16;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(70,45,30,0.32)';
  ctx.lineWidth = Math.max(0.8, size * 0.055);
  ctx.stroke();
  // tiny underside shadow wedge
  ctx.beginPath();
  ctx.moveTo(x - size * dir, y);
  ctx.quadraticCurveTo(x - size * 0.45 * dir, y - size * 0.38, x, y - size);
  ctx.strokeStyle = 'rgba(80,50,30,0.16)';
  ctx.stroke();
  ctx.restore();
}

function drawFibers(ctx, x0, y0, w, h, cell) {
  ctx.save();
  ctx.lineWidth = Math.max(0.6, cell * 0.008);
  for (let i = 0; i < 11; i++) {
    const fx = x0 + (((i * 37 + 11) % 23) / 23) * w;
    const fy = y0 + (((i * 53 + 5) % 19) / 19) * h;
    const len = cell * (0.12 + ((i * 7) % 5) * 0.045);
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,255,255,0.24)' : 'rgba(50,32,22,0.11)';
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.quadraticCurveTo(fx + len * 0.5, fy - cell * 0.025, fx + len, fy + cell * 0.01);
    ctx.stroke();
  }
  ctx.restore();
}

function drawStar(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.34;
    const a = (i / 8) * TAU - Math.PI / 2;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/** Motif centred on one cell-sized area, in the sheet's local frame. */
function drawMotif(ctx, sheet, cx, cy, cell, angle, folded) {
  const h = cell * 0.32;
  ctx.save();
  ctx.translate(cx, cy);

  if (sheet.type === 'mirror') {
    const dir = mirrorLocalDir(sheet.foldAxis, angle);
    const len = Math.hypot(dir.x, dir.y) || 1;
    const ux = dir.x / len;
    const uy = dir.y / len;
    // Clip to the cell motif diamond so the reflection stripe never spills.
    ctx.save();
    ctx.rotate(Math.PI / 4);
    roundRectPath(ctx, -h * 1.06, -h * 1.06, h * 2.12, h * 2.12, h * 0.22);
    ctx.clip();
    ctx.rotate(-Math.PI / 4);
    const span = h * 2.7;
    const nx = -uy;
    const ny = ux;
    const stripe = ctx.createLinearGradient(-h, -h, h, h);
    stripe.addColorStop(0, 'rgba(255,255,255,0.2)');
    stripe.addColorStop(0.35, 'rgba(255,255,255,0.95)');
    stripe.addColorStop(0.6, 'rgba(189,221,255,0.75)');
    stripe.addColorStop(1, 'rgba(255,255,255,0.25)');
    ctx.fillStyle = stripe;
    ctx.beginPath();
    ctx.moveTo(ux * span + nx * h * 0.5, uy * span + ny * h * 0.5);
    ctx.lineTo(-ux * span + nx * h * 0.5, -uy * span + ny * h * 0.5);
    ctx.lineTo(-ux * span - nx * h * 0.5, -uy * span - ny * h * 0.5);
    ctx.lineTo(ux * span - nx * h * 0.5, uy * span - ny * h * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(78,104,134,0.5)';
    ctx.lineWidth = Math.max(1, cell * 0.018);
    ctx.beginPath();
    ctx.moveTo(ux * span, uy * span);
    ctx.lineTo(-ux * span, -uy * span);
    ctx.stroke();
    ctx.restore();

    // Arrow tips at both ends of the diagonal, hinting at reflection.
    ctx.fillStyle = 'rgba(68,91,118,0.72)';
    ctx.beginPath();
    ctx.arc(ux * h * 0.95, uy * h * 0.95, cell * 0.035, 0, TAU);
    ctx.arc(-ux * h * 0.95, -uy * h * 0.95, cell * 0.035, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = Math.max(1, cell * 0.014);
    ctx.stroke();
  } else if (sheet.type === 'tint') {
    const st = tintStyle(sheet);
    // Stained-glass leading: an arched window with a flame/drop of light.
    ctx.strokeStyle = rgba(st.line, 0.46);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = Math.max(1.2, cell * 0.024);
    ctx.beginPath();
    ctx.moveTo(-h * 0.86, h * 0.95);
    ctx.lineTo(-h * 0.86, -h * 0.15);
    ctx.quadraticCurveTo(-h * 0.86, -h * 1.02, 0, -h * 1.12);
    ctx.quadraticCurveTo(h * 0.86, -h * 1.02, h * 0.86, -h * 0.15);
    ctx.lineTo(h * 0.86, h * 0.95);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (sheet.color === 'red') {
      // flame
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.68);
      ctx.bezierCurveTo(h * 0.58, -h * 0.12, h * 0.52, h * 0.58, 0, h * 0.68);
      ctx.bezierCurveTo(-h * 0.52, h * 0.58, -h * 0.58, -h * 0.12, 0, -h * 0.68);
      ctx.closePath();
      ctx.fillStyle = rgba(st.light, 0.82);
      ctx.fill();
      ctx.strokeStyle = rgba(st.line, 0.4);
      ctx.lineWidth = Math.max(1, cell * 0.016);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.18);
      ctx.bezierCurveTo(h * 0.25, h * 0.14, h * 0.22, h * 0.46, 0, h * 0.5);
      ctx.bezierCurveTo(-h * 0.22, h * 0.46, -h * 0.25, h * 0.14, 0, -h * 0.18);
      ctx.fillStyle = 'rgba(255,245,220,0.8)';
      ctx.fill();
    } else if (sheet.color === 'yellow') {
      // paper sun
      ctx.fillStyle = rgba('#fff5c2', 0.86);
      ctx.beginPath();
      ctx.arc(0, h * 0.05, h * 0.36, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = rgba(st.line, 0.38);
      ctx.lineWidth = Math.max(1, cell * 0.015);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * h * 0.52, h * 0.05 + Math.sin(a) * h * 0.52);
        ctx.lineTo(Math.cos(a) * h * 0.76, h * 0.05 + Math.sin(a) * h * 0.76);
        ctx.strokeStyle = rgba('#fff3b8', 0.82);
        ctx.lineWidth = Math.max(1.2, cell * 0.02);
        ctx.stroke();
      }
    } else {
      // wave / crescent of blue glass
      ctx.beginPath();
      ctx.arc(0, h * 0.08, h * 0.56, Math.PI * 0.18, Math.PI * 1.26);
      ctx.strokeStyle = rgba('#d7e8ff', 0.9);
      ctx.lineWidth = Math.max(1.8, cell * 0.05);
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(h * 0.05, h * 0.02, h * 0.42, Math.PI * 1.12, Math.PI * 1.84);
      ctx.strokeStyle = rgba(st.line, 0.35);
      ctx.lineWidth = Math.max(1.2, cell * 0.022);
      ctx.stroke();
    }
    // leading dots
    ctx.fillStyle = rgba(st.line, 0.38);
    [-0.58, 0.58].forEach((sx) => {
      ctx.beginPath();
      ctx.arc(sx * h, h * 0.95, cell * 0.028, 0, TAU);
      ctx.fill();
    });
  } else if (sheet.type === 'opaque') {
    // navy cardstock with crescent moon + constellation
    ctx.fillStyle = 'rgba(255,224,150,0.9)';
    ctx.beginPath();
    ctx.arc(-h * 0.12, 0, h * 0.62, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#22324d';
    ctx.beginPath();
    ctx.arc(h * 0.08, -h * 0.16, h * 0.56, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,238,196,0.85)';
    const stars = [[0.55, -0.6, 0.1], [0.76, -0.12, 0.07], [0.5, 0.56, 0.08], [-0.68, -0.58, 0.06], [-0.58, 0.62, 0.09]];
    for (const [sx, sy, sr] of stars) {
      drawStar(ctx, sx * h, sy * h, cell * sr * 0.55);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,235,190,0.24)';
    ctx.lineWidth = Math.max(1, cell * 0.012);
    ctx.setLineDash([cell * 0.035, cell * 0.035]);
    ctx.beginPath();
    ctx.moveTo(-h * 0.5, 0);
    ctx.lineTo(h * 0.5, 0);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    // splitter: prism + two emerging beams
    const tri = h * 0.85;
    ctx.fillStyle = 'rgba(255,255,255,0.46)';
    ctx.strokeStyle = 'rgba(86,62,126,0.62)';
    ctx.lineWidth = Math.max(1.4, cell * 0.024);
    ctx.beginPath();
    ctx.moveTo(0, -tri * 0.92);
    ctx.lineTo(tri * 0.86, tri * 0.58);
    ctx.lineTo(-tri * 0.86, tri * 0.58);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // ghost inner triangle facets
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = Math.max(1, cell * 0.016);
    ctx.beginPath();
    ctx.moveTo(0, -tri * 0.92);
    ctx.lineTo(0, tri * 0.58);
    ctx.lineTo(-tri * 0.43, tri * 0.58);
    ctx.stroke();
    // incoming + split rays
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = Math.max(1.6, cell * 0.035);
    ctx.beginPath();
    ctx.moveTo(-h * 1.02, 0);
    ctx.lineTo(-tri * 0.46, 0);
    ctx.stroke();
    const rayColors = ['#ff8c7c', '#ffd66b', '#82a9ff'];
    rayColors.forEach((color, i) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.6, cell * 0.032);
      ctx.beginPath();
      ctx.moveTo(tri * 0.56, -tri * 0.02);
      ctx.lineTo(h * 0.9, -tri * (0.62 - i * 0.42));
      ctx.stroke();
    });
  }
  ctx.restore();
}

function paintUnfoldedArt(ctx, sheet, left, top, right, bottom, cell, half, angle, opaqueBack = false) {
  const w = right - left;
  const h = bottom - top;
  const alpha = sheet.type === 'tint' ? 0.92 : 0.985;
  fillBodyGradient(ctx, sheet, left, top, w, h, alpha);

  // Large soft gloss/glow sweep.
  const gloss = ctx.createLinearGradient(left, top, right, bottom);
  gloss.addColorStop(0, 'rgba(255,255,255,0.24)');
  gloss.addColorStop(0.35, 'rgba(255,255,255,0.02)');
  gloss.addColorStop(0.68, 'rgba(255,255,255,0.15)');
  gloss.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gloss;
  ctx.fillRect(left, top, w, h);

  // Stitched inner frame around the whole unfolded sheet.
  ctx.strokeStyle = sheet.type === 'opaque' || sheet.type === 'tint'
    ? 'rgba(255,245,225,0.32)'
    : 'rgba(255,255,255,0.56)';
  ctx.lineWidth = Math.max(1, cell * 0.015);
  roundRectPath(ctx, left + cell * 0.065, top + cell * 0.065, w - cell * 0.13, h - cell * 0.13, Math.min(cell * 0.07, 9));
  ctx.stroke();

  // Crease guide runs through the real hinge at +half.
  ctx.strokeStyle = 'rgba(50,32,22,0.2)';
  ctx.lineWidth = Math.max(1, cell * 0.016);
  ctx.setLineDash([cell * 0.07, cell * 0.055]);
  ctx.beginPath();
  ctx.moveTo(half, top + cell * 0.055);
  ctx.lineTo(half, bottom - cell * 0.055);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = Math.max(0.8, cell * 0.009);
  ctx.beginPath();
  ctx.moveTo(half + cell * 0.018, top + cell * 0.055);
  ctx.lineTo(half + cell * 0.018, bottom - cell * 0.055);
  ctx.stroke();
  ctx.setLineDash([]);

  // Decorative motifs on both cell halves.
  drawMotif(ctx, sheet, 0, 0, cell, angle, false);
  drawMotif(ctx, sheet, cell, 0, cell, angle, false);

  drawFibers(ctx, left, top, w, h, cell);

  if (opaqueBack) {
    ctx.fillStyle = 'rgba(255,247,230,0.35)';
    ctx.fillRect(left, top, w, h);
    drawFibers(ctx, left, top, w, h, cell);
  }

  // Raised corner tab at the outer flap edge.
  drawCornerTab(ctx, right, bottom, Math.min(cell * 0.2, 15));
}

function paintFoldedArt(ctx, sheet, left, top, right, bottom, cell, angle) {
  const w = right - left;
  const h = bottom - top;
  fillBodyGradient(ctx, sheet, left, top, right, bottom, sheet.type === 'tint' ? 0.95 : 0.995);

  const gloss = ctx.createLinearGradient(left, top, right, bottom);
  gloss.addColorStop(0, 'rgba(255,255,255,0.32)');
  gloss.addColorStop(0.42, 'rgba(255,255,255,0.03)');
  gloss.addColorStop(1, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = gloss;
  ctx.fillRect(left, top, w, h);

  // Embossed border, brighter when active.
  ctx.strokeStyle = sheet.type === 'opaque' ? 'rgba(255,224,160,0.48)' : 'rgba(255,255,255,0.68)';
  ctx.lineWidth = Math.max(1.2, cell * 0.018);
  roundRectPath(ctx, left + cell * 0.055, top + cell * 0.055, w - cell * 0.11, h - cell * 0.11, Math.min(cell * 0.075, 10));
  ctx.stroke();

  drawMotif(ctx, sheet, (left + right) / 2, (top + bottom) / 2, cell, angle, true);
  drawFibers(ctx, left, top, w, h, cell);

  // A warm active inner glow that separates folded sheets from flat ones.
  ctx.save();
  const glow = ctx.createRadialGradient((left + right) / 2, (top + bottom) / 2, cell * 0.05, (left + right) / 2, (top + bottom) / 2, cell * 0.55);
  glow.addColorStop(0, sheet.type === 'opaque' ? 'rgba(255,214,140,0.12)' : 'rgba(255,255,255,0.2)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(left, top, w, h);
  ctx.restore();

  drawCornerTab(ctx, right, bottom, Math.min(cell * 0.2, 15));
}

/**
 * Draw a flat, unfolded sheet (draped over both cells).
 */
export function drawSheetFlat(ctx, sheet, anchorX, anchorY, angle, cell) {
  const half = cell / 2;
  const inset = Math.max(1.5, Math.min(3.5, cell * 0.032));
  const left = -half + inset;
  const right = cell + half - inset;
  const top = -half + inset;
  const bottom = half - inset;
  const radius = Math.min(cell * 0.085, 9);

  ctx.save();
  ctx.translate(anchorX, anchorY);
  ctx.rotate(angle);

  ctx.save();
  ctx.shadowColor = 'rgba(38,22,12,0.3)';
  ctx.shadowBlur = cell * 0.11;
  ctx.shadowOffsetX = cell * 0.025;
  ctx.shadowOffsetY = cell * 0.065;
  roundRectPath(ctx, left, top, right - left, bottom - top, radius);
  ctx.fillStyle = sheet.type === 'tint' ? rgba(tintStyle(sheet).deep, 0.9) : '#e9dcc5';
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundRectPath(ctx, left, top, right - left, bottom - top, radius);
  ctx.clip();
  paintUnfoldedArt(ctx, sheet, left, top, right, bottom, cell, half, angle, false);
  ctx.restore();

  ctx.strokeStyle = 'rgba(66,42,28,0.3)';
  ctx.lineWidth = Math.max(1, cell * 0.012);
  roundRectPath(ctx, left, top, right - left, bottom - top, radius);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw a settled folded sheet on its anchor cell.
 */
export function drawSheetFolded(ctx, sheet, anchorX, anchorY, angle, cell, glowPulse = 0) {
  const half = cell / 2;
  const inset = Math.max(1.5, Math.min(3.5, cell * 0.032));
  const left = -half + inset;
  const right = half - inset * 0.25;
  const top = -half + inset;
  const bottom = half - inset;
  const radius = [Math.min(cell * 0.085, 9), Math.min(cell * 0.035, 4), Math.min(cell * 0.085, 9), Math.min(cell * 0.035, 4)];

  ctx.save();
  ctx.translate(anchorX, anchorY);
  ctx.rotate(angle);

  // Layered drop shadow with a soft breathing glow for active paper.
  ctx.save();
  ctx.shadowColor = sheet.type === 'tint' ? rgba(tintStyle(sheet).glow, 0.42 + glowPulse * 0.18) : 'rgba(30,18,10,0.4)';
  ctx.shadowBlur = cell * (0.13 + glowPulse * 0.035);
  ctx.shadowOffsetX = cell * 0.035;
  ctx.shadowOffsetY = cell * 0.08;
  roundRectPath(ctx, left, top, right - left, bottom - top, radius);
  ctx.fillStyle = sheet.type === 'tint' ? tintStyle(sheet).base : '#d8c9b1';
  ctx.fill();
  ctx.restore();

  // A slightly larger back layer peeks out at the crease, selling folded depth.
  ctx.save();
  roundRectPath(ctx, left - cell * 0.018, top + cell * 0.02, right - left, bottom - top, radius);
  ctx.fillStyle = 'rgba(250,241,224,0.72)';
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundRectPath(ctx, left, top, right - left, bottom - top, radius);
  ctx.clip();
  paintFoldedArt(ctx, sheet, left, top, right, bottom, cell, angle);
  ctx.restore();

  ctx.strokeStyle = 'rgba(56,36,24,0.36)';
  ctx.lineWidth = Math.max(1, cell * 0.014);
  roundRectPath(ctx, left, top, right - left, bottom - top, radius);
  ctx.stroke();
  ctx.restore();
}

/**
 * 2.5D transition frame. `t` is the eased fold amount (0 flat, 1 folded);
 * the bezier easing may overshoot slightly for a papery settle-bounce.
 */
export function drawSheetFolding(ctx, sheet, anchorX, anchorY, angle, cell, t) {
  const tc = clamp(t, 0, 1.045);
  const half = cell / 2;
  const inset = Math.max(1.5, Math.min(3.5, cell * 0.032));
  const left = -half + inset;
  const right = cell + half - inset;
  const top = -half + inset;
  const bottom = half - inset;
  const creaseX = half;
  const flapLen = right - creaseX;
  const radius = Math.min(cell * 0.085, 9);

  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const theta = Math.PI * tc;
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const xFar = creaseX + flapLen * cosT;
  const lift = Math.max(0, sinT) * cell * 0.25;
  // local-space vector that points screen-up
  const liftX = -lift * sinA;
  const liftY = -lift * cosA;

  ctx.save();
  ctx.translate(anchorX, anchorY);
  ctx.rotate(angle);

  const pCtop = [creaseX, top];
  const pBot = [creaseX, bottom];
  const pFarBot = [xFar + liftX, bottom + liftY];
  const pFarTop = [xFar + liftX, top + liftY];

  // 1. Dynamic shadow cast by the lifted flap. It widens and drifts as the
  //    paper rises off the desk, then tightens as it settles.
  const shadowScreenX = cell * (0.025 + 0.05 * sinT);
  const shadowScreenY = cell * (0.055 + 0.115 * sinT);
  const shadowLocalX = shadowScreenX * cosA + shadowScreenY * sinA;
  const shadowLocalY = -shadowScreenX * sinA + shadowScreenY * cosA;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pCtop[0] + shadowLocalX, pCtop[1] + shadowLocalY);
  ctx.lineTo(pBot[0] + shadowLocalX, pBot[1] + shadowLocalY);
  ctx.lineTo(pFarBot[0] + shadowLocalX, pFarBot[1] + shadowLocalY);
  ctx.lineTo(pFarTop[0] + shadowLocalX, pFarTop[1] + shadowLocalY);
  ctx.closePath();
  ctx.fillStyle = `rgba(30,18,9,${0.16 + 0.14 * Math.max(0, sinT)})`;
  ctx.shadowColor = 'rgba(24,14,8,0.38)';
  ctx.shadowBlur = cell * (0.06 + 0.12 * Math.max(0, sinT));
  ctx.fill();
  ctx.restore();

  // 2. Fixed anchor half + clipped full-height art (left half of the sheet).
  ctx.save();
  roundRectPath(ctx, left, top, creaseX - left, bottom - top, [radius, 0, 0, radius]);
  ctx.clip();
  paintUnfoldedArt(ctx, sheet, left, top, right, bottom, cell, half, angle, false);
  ctx.restore();
  ctx.strokeStyle = 'rgba(60,38,24,0.28)';
  ctx.lineWidth = Math.max(1, cell * 0.012);
  ctx.beginPath();
  ctx.moveTo(left, top + radius * 0.3);
  ctx.quadraticCurveTo(left, top, left + radius, top);
  ctx.lineTo(creaseX, top);
  ctx.stroke();

  // 3. The rotating flap: clip to the moving quad, paint the corresponding
  //    part of the sheet, then add back-face lightening once it turns over.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pCtop[0], pCtop[1]);
  ctx.lineTo(pFarTop[0], pFarTop[1]);
  ctx.lineTo(pFarBot[0], pFarBot[1]);
  ctx.lineTo(pBot[0], pBot[1]);
  ctx.closePath();
  ctx.clip();
  paintUnfoldedArt(ctx, sheet, left, top, right, bottom, cell, half, angle, cosT < 0);
  if (cosT < 0) {
    // back side lightening and faint mirrored crease
    ctx.fillStyle = `rgba(255,246,228,${0.18 * -cosT})`;
    ctx.fillRect(left - cell, top - cell, cell * 4, cell * 3);
  }
  // Moving highlight band along the far edge.
  ctx.strokeStyle = `rgba(255,255,255,${0.25 + 0.3 * Math.abs(sinT)})`;
  ctx.lineWidth = Math.max(1, cell * 0.03);
  ctx.beginPath();
  ctx.moveTo(pFarTop[0], pFarTop[1]);
  ctx.lineTo(pFarBot[0], pFarBot[1]);
  ctx.stroke();
  ctx.restore();

  // Outline of the moving flap for crispness.
  ctx.strokeStyle = 'rgba(58,37,24,0.35)';
  ctx.lineWidth = Math.max(1, cell * 0.012);
  ctx.beginPath();
  ctx.moveTo(pCtop[0], pCtop[1]);
  ctx.lineTo(pFarTop[0], pFarTop[1]);
  ctx.lineTo(pFarBot[0], pFarBot[1]);
  ctx.lineTo(pBot[0], pBot[1]);
  ctx.stroke();

  // 4. Crease highlight last so it stays visible during the whole flip.
  ctx.strokeStyle = 'rgba(255,250,235,0.72)';
  ctx.lineWidth = Math.max(1, cell * 0.02);
  ctx.beginPath();
  ctx.moveTo(creaseX, top);
  ctx.lineTo(creaseX, bottom);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(45,28,18,0.26)';
  ctx.lineWidth = Math.max(1, cell * 0.01);
  ctx.beginPath();
  ctx.moveTo(creaseX + cell * 0.016, top);
  ctx.lineTo(creaseX + cell * 0.016, bottom);
  ctx.stroke();

  ctx.restore();
}
