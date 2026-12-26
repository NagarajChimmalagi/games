import { EVENTS } from '../core/events.js';
import { STORYBOOK_SCENES } from '../data/StorybookCatalog.js';
import { clamp, TAU } from './canvasUtils.js';
import {
  drawForestBackground,
  drawTempleBackground,
  drawLandmark,
  drawLockedBud,
} from './StorybookArtist.js';

const LOGICAL_W = 1000;
const LOGICAL_H = 520;
const SLOT_X = Object.freeze([170, 390, 610, 830]);
const BASE_Y = Object.freeze({ forest: 462, temple: 462 });
const MAX_DPR = 2;

// Under-damped spring per landmark: kick → overshoot → settle.
const SPRING_K = 210;
const SPRING_C = 13.5;

function makeSpring() {
  return { value: 1, velocity: 0, target: 1, delay: 0, kick: 0 };
}

/**
 * Renders the interactive pop-up storybook diorama on its own canvas.
 *
 *  - Purely event-driven: listens for STORYBOOK_SCENE_SHOWN / _HIDDEN,
 *    STORYBOOK_UNLOCKED and STATE_UPDATED (to know which landmarks are owned).
 *  - Landmarks spring up like real paper pop-ups; locked ones stay folded
 *    "paper buds" until the player spends Sun Drops on them.
 *  - The animation loop only runs while a scene is on screen and the
 *    document is visible.
 */
export class StorybookRenderer {
  /**
   * @param {import('../core/EventBus.js').EventBus} bus
   * @param {HTMLCanvasElement} canvas
   * @param {{windowRef?: Window, documentRef?: Document}} [options]
   */
  constructor(bus, canvas, options = {}) {
    this._bus = bus;
    this._canvas = canvas;
    this._ctx = canvas.getContext('2d');
    this._win = options.windowRef || (typeof window !== 'undefined' ? window : null);
    this._doc = options.documentRef || this._win?.document || null;

    this._sceneId = STORYBOOK_SCENES[0].id;
    this._active = false;
    this._disposed = false;
    this._raf = 0;
    this._last = 0;
    this._time = 0;
    this._dpr = 1;
    this._cssW = 0;
    this._cssH = 0;
    this._owned = new Set();
    this._springs = new Map();
    for (const scene of STORYBOOK_SCENES) {
      for (const item of scene.items) {
        this._springs.set(item.id, makeSpring());
      }
    }

    this._frame = this._frame.bind(this);
    this._onVisibility = this._onVisibility.bind(this);
    this._onResize = this._onResize.bind(this);
    this._onSceneShown = this._onSceneShown.bind(this);
    this._onSceneHidden = this._onSceneHidden.bind(this);
    this._onState = this._onState.bind(this);
    this._onUnlocked = this._onUnlocked.bind(this);

    this._unsubscribers = [
      bus.on(EVENTS.STORYBOOK_SCENE_SHOWN, this._onSceneShown),
      bus.on(EVENTS.STORYBOOK_SCENE_HIDDEN, this._onSceneHidden),
      bus.on(EVENTS.STORYBOOK_UNLOCKED, this._onUnlocked),
      bus.on(EVENTS.STATE_UPDATED, this._onState),
      bus.on(EVENTS.LEVEL_LOADED, this._onState),
    ];

    if (this._win?.addEventListener) this._win.addEventListener('resize', this._onResize);
    this._doc?.addEventListener('visibilitychange', this._onVisibility);
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      this._ro = new ResizeObserver(this._onResize);
      this._ro.observe(canvas);
    }
  }

  // ═══════════════════════════════════════════════════════════════ Events ══

  _onState(snapshot) {
    const list = snapshot?.storybook;
    if (!Array.isArray(list)) return;
    const next = new Set(list);
    let gained = false;
    for (const id of next) {
      if (!this._owned.has(id)) {
        gained = true;
        if (this._springs.has(id)) {
          const s = this._springs.get(id);
          s.value = 0.16;
          s.velocity = 4.6; // an eager flick as the paper unfolds
          s.target = 1;
          s.delay = 0;
        }
      }
    }
    this._owned = next;
    if (gained && this._active) this._start();
  }

  _onUnlocked(payload) {
    // STATE_UPDATED normally kicks the spring already; this is a safety net
    // for observers that emit the unlock before the snapshot.
    const id = payload?.id;
    if (!id || !this._springs.has(id)) return;
    const existed = this._owned.has(id);
    this._owned.add(id);
    if (!existed || this._active) {
      const s = this._springs.get(id);
      if (s.value >= 1 && Math.abs(s.velocity) < 0.05) {
        s.value = 0.16;
        s.velocity = 4.6;
      }
      if (this._active) this._start();
    }
  }

  _onSceneShown(payload) {
    const id = payload?.sceneId;
    if (id && this._sceneId !== id) this._sceneId = id;
    else if (id) this._sceneId = id;
    this._active = true;
    this._resetSprings();
    this._resize(true);
    this._start();
  }

  _onSceneHidden() {
    this._active = false;
    if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
  }

  _onVisibility() {
    if (this._doc?.visibilityState === 'hidden') {
      if (this._raf) {
        cancelAnimationFrame(this._raf);
        this._raf = 0;
      }
    } else if (this._active) {
      this._last = 0;
      this._start();
    }
  }

  _onResize() {
    this._resize(false);
  }

  _resetSprings() {
    const scene = this._scene();
    for (let i = 0; i < scene.items.length; i++) {
      const s = this._springs.get(scene.items[i].id);
      s.target = 1;
      s.velocity = 0;
      // Already-owned landmarks should be immediately visible; newly bought
      // ones get the pop animation from _onState/_onUnlocked.
      if (this._owned.has(scene.items[i].id)) {
        s.delay = 0;
        s.value = 1;
      } else {
        s.delay = i * 0.05;
        s.value = 0.82;
      }
    }
  }

  _start() {
    if (this._disposed || this._raf || !this._active) return;
    this._last = 0;
    this._raf = requestAnimationFrame(this._frame);
  }

  _scene() {
    return STORYBOOK_SCENES.find((s) => s.id === this._sceneId) ?? STORYBOOK_SCENES[0];
  }

  // ═══════════════════════════════════════════════════════════════ Sizing ══

  _resize(force) {
    const rect = this._canvas.getBoundingClientRect();
    const cssW = Math.max(120, Math.round(rect.width) || this._canvas.clientWidth || 640);
    const cssH = Math.max(62, Math.round(cssW * (LOGICAL_H / LOGICAL_W)));
    const dpr = clamp(this._win?.devicePixelRatio || 1, 1, MAX_DPR);
    if (!force && cssW === this._cssW && cssH === this._cssH && dpr === this._dpr) return;
    this._cssW = cssW;
    this._cssH = cssH;
    this._dpr = dpr;
    this._canvas.width = Math.round(cssW * dpr);
    this._canvas.height = Math.round(cssH * dpr);
    if (!this._raf) this._draw();
  }

  // ════════════════════════════════════════════════════════════════ Frame ══

  _frame(now) {
    this._raf = 0;
    if (this._disposed || !this._active) return;
    if (this._doc?.visibilityState === 'hidden') return;
    if (!this._last) this._last = now;
    let dt = (now - this._last) / 1000;
    this._last = now;
    if (dt > 0.05) dt = 0.05;
    else if (dt < 0) dt = 0;

    this._time += dt;
    this._updateSprings(dt);
    if (this._canvas.width <= 1) this._resize(true);
    this._draw();
    this._raf = requestAnimationFrame(this._frame);
  }

  _updateSprings(dt) {
    const scene = this._scene();
    for (let i = 0; i < scene.items.length; i++) {
      const s = this._springs.get(scene.items[i].id);
      if (s.delay > 0) {
        s.delay -= dt;
        continue;
      }
      // Semi-implicit Euler in two substeps keeps the spring stable at 60 Hz.
      const h = dt * 0.5;
      for (let k = 0; k < 2; k++) {
        const accel = -SPRING_K * (s.value - s.target) - SPRING_C * s.velocity;
        s.velocity += accel * h;
        s.value += s.velocity * h;
      }
      if (s.value > 1.24) {
        s.value = 1.24;
        if (s.velocity > 0) s.velocity = 0;
      } else if (s.value < 0.04) {
        s.value = 0.04;
        if (s.velocity < 0) s.velocity = 0;
      }
      if (Math.abs(s.value - s.target) < 0.0008 && Math.abs(s.velocity) < 0.002) {
        s.value = s.target;
        s.velocity = 0;
      }
    }
  }

  // ═════════════════════════════════════════════════════════════════ Draw ══

  _draw() {
    const ctx = this._ctx;
    const cw = this._canvas.width;
    const ch = this._canvas.height;
    if (!ctx || cw <= 1 || ch <= 1) return;
    const t = this._time;
    const scene = this._scene();

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    const sx = cw / LOGICAL_W;
    const sy = ch / LOGICAL_H;
    ctx.setTransform(sx, 0, 0, sy, 0, 0);

    if (scene.id === 'temple') drawTempleBackground(ctx, t);
    else drawForestBackground(ctx, t);

    const baseY = BASE_Y[scene.id] ?? BASE_Y.forest;

    // Warm footlight pooling under each landmark slot (behind the paper).
    for (let i = 0; i < scene.items.length; i++) {
      const item = scene.items[i];
      const owned = this._owned.has(item.id);
      const s = this._springs.get(item.id);
      const pop = s ? clamp(s.value, 0, 1.24) : 1;
      if (!owned) continue;
      const x = SLOT_X[i];
      const glowR = 150 * pop;
      const g = ctx.createRadialGradient(x, baseY - 4, 4, x, baseY - 4, glowR);
      const [c0] = item.palette;
      g.addColorStop(0, this._alpha(c0, 0.26));
      g.addColorStop(0.55, this._alpha(c0, 0.09));
      g.addColorStop(1, this._alpha(c0, 0));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, baseY - 2, glowR, glowR * 0.34, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // Landmarks, back to front by slot order.
    for (let i = 0; i < scene.items.length; i++) {
      const item = scene.items[i];
      const owned = this._owned.has(item.id);
      const s = this._springs.get(item.id);
      const pop = s ? clamp(s.value, 0.04, 1.24) : 1;
      const x = SLOT_X[i];

      if (!owned) {
        // Locked: a gently bobbing paper bud waiting to be unfolded.
        ctx.save();
        ctx.translate(x, baseY);
        ctx.scale(pop, pop);
        drawLockedBud(ctx, 0, -10, t, i);
        ctx.restore();
        continue;
      }

      ctx.save();
      // Pop-up transform: scale from the ground line with a tiny lift and lean.
      const lean = (1 - Math.min(1, pop)) * (i % 2 === 0 ? -0.06 : 0.06);
      ctx.translate(x, baseY);
      ctx.rotate(lean);
      ctx.scale(pop, pop);

      // Soft contact shadow that grows as the paper stands up (local coords).
      ctx.save();
      ctx.globalAlpha = clamp(0.34 * pop, 0, 0.4);
      ctx.fillStyle = 'rgba(6,4,10,1)';
      ctx.beginPath();
      ctx.ellipse(8, 5, 104, 17, 0, 0, TAU);
      ctx.fill();
      ctx.restore();

      drawLandmark(ctx, item.id, t);
      ctx.restore();
    }

    // Paper-fold border lighting to seat the diorama inside its frame.
    const edge = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
    edge.addColorStop(0, 'rgba(8,6,14,0.34)');
    edge.addColorStop(0.08, 'rgba(8,6,14,0)');
    edge.addColorStop(0.9, 'rgba(8,6,14,0)');
    edge.addColorStop(1, 'rgba(8,6,14,0.4)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
  }

  /** #rrggbb + alpha → rgba() string (only for owned-item halo gradients). */
  _alpha(hex, alpha) {
    const h = String(hex || '#ffd27a').replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    const n = parseInt(full, 16);
    if (!Number.isFinite(n)) return 'rgba(255,210,122,' + alpha + ')';
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }

  dispose() {
    this._disposed = true;
    this._active = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    for (const off of this._unsubscribers) off();
    if (this._win?.removeEventListener) this._win.removeEventListener('resize', this._onResize);
    this._doc?.removeEventListener('visibilitychange', this._onVisibility);
    this._ro?.disconnect();
  }
}
