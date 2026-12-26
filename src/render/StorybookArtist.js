// ────────────────────────────────────────────────────────────── Artist ──────────────────────────────────────────────────────────────

import { TAU } from './canvasUtils.js';

const LOGICAL_W = 1000;
const LOGICAL_H = 520;

/**
 * Pure canvas drawing: no setTimeout, no requestAnimationFrame,
 * no modules that allocate, no dom access. All numbers are
 * deterministic given (ctx, t).  The caller (StorybookRenderer) drives
 * the animation loop.
 */

function star(ctx, x, y, outerR, points, innerRatio) {
  const step = Math.PI / points;
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : outerR * innerRatio;
    const a = -Math.PI / 2 + i * step;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function drawBackground(ctx, t) {
  // Night sky gradient.
  const gradient = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
  gradient.addColorStop(0, '#1a0a2e');
  gradient.addColorStop(1, '#0f051f');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

  // Distant constellation dots.
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  const starCount = 60;
  for (let i = 0; i < starCount; i++) {
    const sx = (Math.sin(t * 0.01 + i) * 480 + 520) / 2;
    const sy = (Math.cos(t * 0.008 + i * 1.3) * 240 + 260) / 2;
    const r = 1 + Math.sin(t * 0.02 + i) * 0.5;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, TAU);
    ctx.fill();
  }

  // Moon.
  ctx.fillStyle = '#f3e8e1';
  const moonX = (Math.sin(t * 0.005) * 300 + 520) / 2;
  const moonY = (Math.cos(t * 0.003) * 180 + 150) / 2;
  const moonR = 25 + Math.sin(t * 0.01) * 3;
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR, 0, TAU);
  ctx.fill();

  // Warm glow around moon.
  ctx.fillStyle = 'rgba(255,223,150,0.15)';
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR + 12, 0, TAU);
  ctx.fill();

  // Ground / forest floor.
  ctx.fillStyle = '#2a1a0e';
  ctx.fillRect(0, 380, LOGICAL_W, 140);

  // Tree trunks.
  ctx.fillStyle = '#1a0d08';
  [100, 300, 550, 750, 880].forEach(tx => {
    ctx.beginPath();
    ctx.rect(tx, 350, 30, 80);
    ctx.fill();
  });

  // Ivy / climbing plants.
  ctx.fillStyle = 'rgba(34, 51, 31, 0.4)';
  for (let i = 0; i < 15; i++) {
    const x = (Math.sin(t * 0.02 + i) * 400 + 520) / 2;
    const y = (Math.cos(t * 0.017 + i * 1.1) * 200 + 400) / 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 20, y + 30, x + 40, y + 10);
    ctx.quadraticCurveTo(x + 20, y + 10, x, y + 5);
    ctx.closePath();
    ctx.fill();
  }

  // Star leaves.
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.globalCompositeOperation = 'lighter';
  const leaves = [
    [-58, -156, 9], [-22, -206, 10], [14, -224, 8], [52, -186, 10], [62, -140, 8],
    [-2, -170, 7], [-34, -136, 7], [28, -156, 8], [-70, -128, 6], [82, -160, 6],
  ];
  for (let i = 0; i < leaves.length; i++) {
    const [x, y, r] = leaves[i];
    const tw = 0.65 + 0.35 * Math.sin(t * 2.2 + i * 1.3);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.45 * tw;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = tw;
    ctx.fillStyle = '#ffe89c';
    star(ctx, x, y, r, 5, 0.45);
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,100,30,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  // Hanging wish charms.
  ctx.fillStyle = 'rgba(255,255,200,0.25)';
  for (let i = 0; i < 3; i++) {
    const hx = [-28, 20, 58][i];
    const hy = [-104, -112, -112][i];
    ctx.save();
    ctx.globalAlpha = 0.4;
    ctx.beginPath();
    ctx.arc(hx, hy, 6, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

export function drawForestBackground(ctx, t) {
  drawBackground(ctx, t);
  // Additional forest-specific elements could go here
}

export function drawTempleBackground(ctx, t) {
  // Temple background - different from forest
  ctx.fillStyle = '#0d1a2e';
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
  // Simple stars for temple
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 40; i++) {
    const x = (Math.sin(t * 0.01 + i) * 480 + 520) / 2;
    const y = (Math.cos(t * 0.008 + i * 1.3) * 240 + 260) / 2;
    ctx.beginPath();
    ctx.arc(x, y, 2, 0, TAU);
    ctx.fill();
  }
}

export function drawLandmark(ctx, id, t) {
  // Landmark art is loaded from the storybook catalog assets.
  // This is a placeholder that draws a simple shape.
  const items = storybookCatalog.items.find(i => i.id === id);
  if (!items) return;

  const palette = items.palette;
  const [c0] = palette;
  ctx.fillStyle = c0;
  ctx.beginPath();
  ctx.arc(50, 50, 18, 0, TAU);
  ctx.fill();

  // Stem.
  ctx.strokeStyle = '#6b3e24';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(50, 70);
  ctx.lineTo(50, 90);
  ctx.stroke();
}

export function drawLockedBud(ctx, x, y, t, slotIndex) {
  // Draw a locked/closed paper bud at the given slot position
  ctx.fillStyle = '#ffe8c3';
  ctx.beginPath();
  ctx.arc(x, y, 14, 0, TAU);
  ctx.fill();
  
  // Lines suggesting a folded bud
  ctx.strokeStyle = '#6b4a2e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 10, y - 6);
  ctx.lineTo(x + 10, y - 6);
  ctx.moveTo(x, y - 14);
  ctx.lineTo(x, y + 6);
  ctx.stroke();
  
  // Add some decorative lines like a bud pattern
  ctx.fillStyle = '#d4a8a0';
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI / 3) - Math.PI / 6;
    const r = 3;
    ctx.beginPath();
    ctx.arc(x + Math.cos(angle) * 5, y + Math.sin(angle) * 5, r, 0, TAU);
    ctx.fill();
  }
}