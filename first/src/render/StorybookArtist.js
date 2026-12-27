import { TAU } from './canvasUtils.js';

const LOGICAL_W = 1000;
const LOGICAL_H = 520;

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

function glow(ctx, x, y, r, c0, c1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, c0);
  g.addColorStop(1, c1);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

export function drawForestBackground(ctx, t) {
  // Night sky gradient.
  const gradient = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
  gradient.addColorStop(0, '#0f1730');
  gradient.addColorStop(0.55, '#1a2542');
  gradient.addColorStop(1, '#24160f');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

  // Stars.
  for (let i = 0; i < 70; i++) {
    const sx = ((i * 137.5) % LOGICAL_W);
    const sy = ((i * 89.3) % 260) + 10;
    const tw = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 1.5 + i * 0.7));
    ctx.save();
    ctx.globalAlpha = 0.25 + tw * 0.55;
    ctx.fillStyle = '#fff6cf';
    ctx.beginPath();
    ctx.arc(sx, sy, 1 + (i % 3) * 0.6, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // Moon.
  const mx = 760, my = 110, mr = 44;
  ctx.save();
  glow(ctx, mx, my, mr * 2.4, 'rgba(255,244,200,0.35)', 'rgba(255,244,200,0)');
  ctx.fillStyle = '#f6efcf';
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#d8d2b8';
  ctx.beginPath();
  ctx.arc(mx + 16, my - 8, mr * 0.82, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Distant hills/trees silhouette.
  ctx.fillStyle = '#162016';
  ctx.beginPath();
  ctx.moveTo(0, 340);
  for (let x = 0; x <= LOGICAL_W; x += 40) {
    const y = 300 + Math.sin(x * 0.02) * 18 + Math.sin(x * 0.05 + 1) * 10;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(LOGICAL_W, LOGICAL_H);
  ctx.lineTo(0, LOGICAL_H);
  ctx.closePath();
  ctx.fill();

  // Ground.
  const ground = ctx.createLinearGradient(0, 360, 0, LOGICAL_H);
  ground.addColorStop(0, '#3a2a1a');
  ground.addColorStop(1, '#1d140d');
  ctx.fillStyle = ground;
  ctx.fillRect(0, 380, LOGICAL_W, LOGICAL_H - 380);

  // Soft foreground bushes.
  ctx.fillStyle = 'rgba(30,45,28,0.75)';
  for (const [bx, by, br] of [[80,430,70],[240,445,55],[520,438,75],[780,445,65],[940,430,80]]) {
    ctx.beginPath();
    ctx.ellipse(bx, by, br, br * 0.45, 0, 0, TAU);
    ctx.fill();
  }
}

export function drawTempleBackground(ctx, t) {
  const gradient = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
  gradient.addColorStop(0, '#1a1030');
  gradient.addColorStop(0.55, '#2a1a3a');
  gradient.addColorStop(1, '#22140e');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

  // Stars.
  for (let i = 0; i < 60; i++) {
    const sx = ((i * 151.7) % LOGICAL_W);
    const sy = ((i * 83.1) % 240) + 10;
    const tw = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 1.2 + i));
    ctx.save();
    ctx.globalAlpha = 0.2 + tw * 0.5;
    ctx.fillStyle = '#ffe9c0';
    ctx.beginPath();
    ctx.arc(sx, sy, 1 + (i % 3) * 0.5, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // Moon glow.
  glow(ctx, 820, 120, 90, 'rgba(255,220,160,0.22)', 'rgba(255,220,160,0)');

  // Distant temple roof silhouette.
  ctx.fillStyle = '#1a1220';
  ctx.beginPath();
  ctx.moveTo(0, 360);
  ctx.lineTo(150, 320); ctx.lineTo(300, 350); ctx.lineTo(450, 290); ctx.lineTo(600, 340);
  ctx.lineTo(750, 300); ctx.lineTo(900, 340); ctx.lineTo(LOGICAL_W, 320);
  ctx.lineTo(LOGICAL_W, LOGICAL_H); ctx.lineTo(0, LOGICAL_H);
  ctx.closePath();
  ctx.fill();

  // Ground.
  const ground = ctx.createLinearGradient(0, 380, 0, LOGICAL_H);
  ground.addColorStop(0, '#3b2a1e');
  ground.addColorStop(1, '#1a120d');
  ctx.fillStyle = ground;
  ctx.fillRect(0, 390, LOGICAL_W, LOGICAL_H - 390);
}

function drawMushrooms(ctx, t) {
  const colors = ['#ff8a5a', '#ffd06a', '#ffb36a'];
  for (let i = 0; i < 3; i++) {
    const x = -40 + i * 45;
    const y = -10 - (i % 2) * 10;
    const s = 0.8 + (i % 2) * 0.2;
    // stem
    ctx.fillStyle = '#f4ead8';
    ctx.fillRect(x - 6 * s, y, 12 * s, 28 * s);
    // cap
    ctx.fillStyle = colors[i];
    ctx.beginPath();
    ctx.ellipse(x, y, 18 * s, 14 * s, 0, Math.PI, 0);
    ctx.fill();
    // spots
    ctx.fillStyle = 'rgba(255,255,240,0.85)';
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.arc(x - 8 + k * 8, y - 6 + (k % 2) * 3, 2.2, 0, TAU);
      ctx.fill();
    }
    // glow
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, x, y + 8, 26 * s, 'rgba(255,180,100,0.25)', 'rgba(255,120,60,0)');
    ctx.restore();
  }
}

function drawFox(ctx, t) {
  ctx.save();
  // tail
  ctx.fillStyle = '#e07a45';
  ctx.beginPath();
  ctx.ellipse(38, -18, 34, 14, 0.4, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#f4e6d2';
  ctx.beginPath();
  ctx.ellipse(58, -10, 12, 7, 0.4, 0, TAU);
  ctx.fill();
  // body
  ctx.fillStyle = '#e07a45';
  ctx.beginPath();
  ctx.ellipse(0, -10, 34, 22, 0, 0, TAU);
  ctx.fill();
  // head
  ctx.beginPath();
  ctx.ellipse(-28, -34, 20, 16, 0, 0, TAU);
  ctx.fill();
  // ears
  ctx.beginPath();
  ctx.moveTo(-42, -46); ctx.lineTo(-34, -68); ctx.lineTo(-24, -48); ctx.closePath();
  ctx.moveTo(-20, -48); ctx.lineTo(-10, -68); ctx.lineTo(-2, -46); ctx.closePath();
  ctx.fill();
  // face
  ctx.fillStyle = '#f6ead8';
  ctx.beginPath();
  ctx.ellipse(-28, -28, 10, 8, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#3a2a22';
  ctx.beginPath(); ctx.arc(-32, -36, 2, 0, TAU); ctx.arc(-22, -36, 2, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(-27, -30, 2.2, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawBridge(ctx, t) {
  ctx.save();
  ctx.strokeStyle = '#8a5a3a';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-70, 0); ctx.quadraticCurveTo(0, -50, 70, 0);
  ctx.stroke();
  // planks
  ctx.strokeStyle = '#c89a68';
  ctx.lineWidth = 5;
  for (let i = -5; i <= 5; i++) {
    const x = i * 12;
    const y = -Math.pow(i/5,2) * 42;
    ctx.beginPath();
    ctx.moveTo(x, y - 6); ctx.lineTo(x, y + 10);
    ctx.stroke();
  }
  // rails
  ctx.strokeStyle = '#a06a42';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-70, -8); ctx.quadraticCurveTo(0, -62, 70, -8);
  ctx.stroke();
  ctx.restore();
}

function drawPond(ctx, t) {
  ctx.save();
  // water
  const g = ctx.createRadialGradient(0, -10, 5, 0, -10, 80);
  g.addColorStop(0, '#9fd7ff');
  g.addColorStop(1, '#3a7fc0');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, 85, 32, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(0, -2, 20 + i * 18, 6 + i * 5, 0, 0, TAU);
    ctx.stroke();
  }
  // moon reflection
  ctx.fillStyle = 'rgba(255,245,200,0.35)';
  ctx.beginPath();
  ctx.ellipse(10, -10, 10, 18, 0, 0, TAU);
  ctx.fill();
  // reeds
  ctx.strokeStyle = '#5a7a45';
  ctx.lineWidth = 3;
  for (const sx of [-70, -55, 60, 75]) {
    ctx.beginPath();
    ctx.moveTo(sx, 10); ctx.quadraticCurveTo(sx + 6, -25, sx + 2, -55);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTree(ctx, t) {
  ctx.save();
  // trunk
  ctx.fillStyle = '#7a4a2a';
  ctx.fillRect(-12, -20, 24, 70);
  // canopy layers
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = ['#3f8a4a', '#4fa35a', '#66b86a', '#7fca7a'][i];
    ctx.beginPath();
    ctx.ellipse(0, -55 - i * 28, 58 - i * 10, 28, 0, 0, TAU);
    ctx.fill();
  }
  // stars/lights
  for (let i = 0; i < 8; i++) {
    const a = t * 0.8 + i * 0.9;
    const x = Math.cos(a * 1.3) * (20 + (i%3)*12);
    const y = -50 - (i * 12);
    ctx.save();
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 2 + i);
    ctx.fillStyle = '#ffe68a';
    star(ctx, x, y, 5, 5, 0.45);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawGate(ctx, t) {
  ctx.save();
  // posts
  ctx.fillStyle = '#b04a3a';
  ctx.fillRect(-60, -120, 18, 140);
  ctx.fillRect(42, -120, 18, 140);
  // top beam
  ctx.fillStyle = '#8a2f28';
  ctx.fillRect(-85, -135, 170, 20);
  ctx.fillRect(-70, -115, 140, 14);
  // lanterns
  for (const sx of [-45, 45]) {
    ctx.strokeStyle = '#6a4a30';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(sx, -100); ctx.lineTo(sx, -78); ctx.stroke();
    ctx.fillStyle = '#ffcc77';
    ctx.beginPath();
    ctx.ellipse(sx, -62, 12, 16, 0, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, sx, -62, 28, 'rgba(255,200,100,0.45)', 'rgba(255,150,60,0)');
    ctx.restore();
  }
  ctx.restore();
}

function drawBell(ctx, t) {
  ctx.save();
  // beam
  ctx.fillStyle = '#8a5a38';
  ctx.fillRect(-70, -130, 140, 14);
  ctx.fillRect(-60, -130, 12, 80);
  ctx.fillRect(48, -130, 12, 80);
  // rope
  ctx.strokeStyle = '#c8b090';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, -116); ctx.lineTo(0, -70); ctx.stroke();
  // bell
  ctx.fillStyle = '#d4a24a';
  ctx.beginPath();
  ctx.moveTo(-28, -70);
  ctx.quadraticCurveTo(-34, -20, -40, 0);
  ctx.lineTo(40, 0);
  ctx.quadraticCurveTo(34, -20, 28, -70);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f0cf7a';
  ctx.fillRect(-30, -76, 60, 10);
  ctx.fillStyle = '#8a5a20';
  ctx.beginPath(); ctx.arc(0, 6, 7, 0, TAU); ctx.fill();
  // clapper motion hint
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, 0, -30, 34, 'rgba(255,230,150,0.18)', 'rgba(255,200,80,0)');
  ctx.restore();
  ctx.restore();
}

function drawCranes(ctx, t) {
  ctx.save();
  const colors = ['#f4efe8', '#ffd7df', '#f7f0ff'];
  for (let i = 0; i < 3; i++) {
    const x = -45 + i * 45;
    const y = -30 - (i === 1 ? 25 : 0);
    const bob = Math.sin(t * 1.6 + i) * 4;
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.rotate((i - 1) * 0.12);
    ctx.fillStyle = colors[i];
    // wings
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(-34, -10); ctx.lineTo(-10, 6); ctx.closePath();
    ctx.moveTo(0, 0); ctx.lineTo(34, -10); ctx.lineTo(10, 6); ctx.closePath();
    ctx.fill();
    // body
    ctx.beginPath();
    ctx.ellipse(0, 4, 7, 16, 0, 0, TAU);
    ctx.fill();
    // head
    ctx.beginPath(); ctx.arc(0, -14, 4, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#d8a070';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(4, -22); ctx.stroke();
    ctx.restore();
    // string
    ctx.strokeStyle = 'rgba(255,240,220,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, -120); ctx.lineTo(x, y + bob - 10); ctx.stroke();
  }
  ctx.restore();
}

export function drawLandmark(ctx, id, t) {
  switch (id) {
    case 'forest-mushrooms': return drawMushrooms(ctx, t);
    case 'forest-fox': return drawFox(ctx, t);
    case 'forest-bridge': return drawBridge(ctx, t);
    case 'forest-pond': return drawPond(ctx, t);
    case 'temple-tree': return drawTree(ctx, t);
    case 'temple-gate': return drawGate(ctx, t);
    case 'temple-bell': return drawBell(ctx, t);
    case 'temple-cranes': return drawCranes(ctx, t);
    default: {
      ctx.fillStyle = '#e8d8b8';
      ctx.beginPath(); ctx.arc(0, -20, 18, 0, TAU); ctx.fill();
    }
  }
}

export function drawLockedBud(ctx, x, y, t, slotIndex) {
  const bob = Math.sin(t * 1.4 + slotIndex) * 2;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.fillStyle = 'rgba(255,245,225,0.88)';
  ctx.strokeStyle = 'rgba(120,86,50,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-18, 8);
  ctx.quadraticCurveTo(-22, -18, 0, -30);
  ctx.quadraticCurveTo(22, -18, 18, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // fold line
  ctx.strokeStyle = 'rgba(140,100,60,0.25)';
  ctx.beginPath();
  ctx.moveTo(0, -26); ctx.lineTo(0, 6);
  ctx.stroke();
  // question mark
  ctx.fillStyle = 'rgba(140,100,60,0.45)';
  ctx.font = '700 18px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, -8);
  ctx.restore();
}
