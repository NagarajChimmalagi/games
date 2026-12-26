import { EVENTS } from '../core/events.js';
import { COLOR_PALETTE } from '../engine/ColorMix.js';
import {
  TAU,
  clamp,
  rgba,
  roundRectPath,
  makeLayer,
  makeGlowSprite,
  foldEase,
} from './canvasUtils.js';
import { drawSheetFlat, drawSheetFolded, drawSheetFolding } from './SheetArtist.js';
import { paintDesk, paintBoard, drawEmitter, drawLantern, drawMoth } from './BoardArtist.js';

const FOLD_SECONDS = 0.3;
const MAX_DPR = 2;
const MAX_PARTICLES = 340;
const AMBIENT_COUNT = 18;
const LANTERN_MASKS = Object.freeze({ white: 0, red: 1, yellow: 2, orange: 3, blue: 4, purple: 5, green: 6 });
const SHEET_FLECK_COLOR = Object.freeze({ mirror: 5, tint: 1, opaque: 3, splitter: 4 });
const TINT_FLECK_COLOR = Object.freeze({ red: 0, yellow: 1, blue: 2 });
const CONFETTI_COLORS = Object.freeze([
  '#ff6b5e', '#ffd166', '#6ea8ff', '#8be08f', '#c58bff', '#fff1dc', '#ff9ecb', '#f5b85c',
]);

// Pre-built paint tables - no string building inside the frame loop.
const BEAM_GLOW = COLOR_PALETTE.map((p) => rgba(p.glow, 1));
const BEAM_MID = COLOR_PALETTE.map((p) => rgba(p.glow, 1));
const BEAM_CORE = COLOR_PALETTE.map((p) => rgba(p.core, 1));

function makeParticle() {
  return {
    active: false, kind: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, grav: 0,
    age: 0, life: 1, size: 1, rot: 0, vrot: 0, color: 0, phase: 0, drift: 1, y0: 0,
  };
}

/**
 * 60 FPS 2.5D canvas renderer for Shadow Fold.
 *
 *  - Static wood desk, paper mat and grid are cached in offscreen canvases and
 *    rebuilt only on debounced resize (150 ms) or level load.
 *  - The requestAnimationFrame loop is allocation-free: pooled particles,
 *    pre-computed beam buffers and paint tables are reused every frame.
 *  - dt is clamped to 50 ms so 60 / 120 / 144 / 165 Hz screens play identically.
 *  - Communicates exclusively through the EventBus: reads snapshots/raycasts
 *    from events and publishes LAYOUT_CHANGED for input hit-testing.
 */
export class CanvasRenderer {
  /**
   * @param {import('../core/EventBus.js').EventBus} bus
   * @param {HTMLCanvasElement} canvas
   * @param {{windowRef?: Window}} [options]
   */
  constructor(bus, canvas, options = {}) {
    this._bus = bus;
    this._canvas = canvas;
    this._windowRef = options.windowRef || (typeof window !== 'undefined' ? window : null);
    this._ctx = canvas.getContext('2d', { alpha: false });
    this._disposed = false;

    // Viewport + layout
    this._width = 0;
    this._height = 0;
    this._dpr = 1;
    this._insets = { top: 96, right: 10, bottom: 84, left: 10 };
    this._layout = {
      boardX: 0, boardY: 0, cell: 60, cols: 6, rows: 6, pad: 16,
      matX: 0, matY: 0, matW: 0, matH: 0, totalW: 0, totalH: 0,
      width: 0, height: 0, dpr: 1,
    };
    this._desk = null;
    this._board = null;

    // Simulation clock (freezes while paused, e.g. during ads)
    this._time = 0;
    this._lastFrame = 0;
    this._raf = 0;
    this._paused = false;
    this._resizeTimer = 0;

    // World data received via events
    this._level = null;
    this._snapshot = null;
    this._raycast = null;
    this._hint = null;
    this._lanternsLit = [];
    this._hazardsHit = [];
    this._prevLit = [];

    // Render-only state
    this._anims = [];
    this._beams = [];
    this._beamAlpha = 0;
    this._rejectIndex = -1;
    this._rejectTime = -10;
    this._win = false;

    // Pooled particles + glow sprites
    this._particles = [];
    for (let i = 0; i < MAX_PARTICLES; i++) this._particles.push(makeParticle());
    this._cursor = 0;
    this._sprites = [];
    for (let i = 0; i < 8; i++) {
      this._sprites.push(makeGlowSprite(COLOR_PALETTE[i].core, COLOR_PALETTE[i].glow, 96));
    }
    this._dustSprite = makeGlowSprite('#fff0d0', '#ffbe78', 64);
    this._fireflySprite = makeGlowSprite('#fdffc4', '#c8ff5c', 96);
    this._fireflyHalo = makeGlowSprite('#fff7c0', '#ffd35a', 96);

    // Bound handlers
    this._frame = this._frame.bind(this);
    this._onResize = this._onResize.bind(this);
    this._onLevelLoaded = this._onLevelLoaded.bind(this);
    this._onStateUpdated = this._onStateUpdated.bind(this);
    this._onRaycast = this._onRaycast.bind(this);
    this._onRaycastUpdateEvent = (payload) => this._onRaycast(payload);
    this._onFolded = this._makeFoldHandler(true);
    this._onUnfolded = this._makeFoldHandler(false);
    this._onRejected = this._onRejected.bind(this);
    this._onCompleted = this._onCompleted.bind(this);
    this._onSafeArea = this._onSafeArea.bind(this);
    this._onAdStarted = () => this._pause();
    this._onAdEnded = () => this._resume();

    this._theme = null;
    this._unsubscribers = [
      bus.on(EVENTS.LEVEL_LOADED, this._onLevelLoaded),
      bus.on(EVENTS.STATE_UPDATED, this._onStateUpdated),
      bus.on(EVENTS.RAYCAST_UPDATED, this._onRaycastUpdateEvent),
      bus.on(EVENTS.SHEET_FOLDED, this._onFolded),
      bus.on(EVENTS.SHEET_UNFOLDED, this._onUnfolded),
      bus.on(EVENTS.SHEET_FOLD_REJECTED, this._onRejected),
      bus.on(EVENTS.LEVEL_COMPLETED, this._onCompleted),
      bus.on(EVENTS.SAFE_AREA_CHANGED, this._onSafeArea),
      bus.on(EVENTS.THEME_CHANGED, (p) => { this._theme = p?.theme ?? null; }),
      bus.on(EVENTS.AD_STARTED, this._onAdStarted),
      bus.on(EVENTS.AD_FINISHED, this._onAdEnded),
      bus.on(EVENTS.AD_FAILED, this._onAdEnded),
    ];

    if (this._windowRef?.addEventListener) this._windowRef.addEventListener('resize', this._onResize);
    this._windowRef?.visualViewport?.addEventListener?.('resize', this._onResize);

    // First synchronous paint setup, then start the clock.
    this._resizeNow();
    this._initAmbient();
    this._draw();
    this._raf = requestAnimationFrame(this._frame);
  }

  // ═══════════════════════════════════════════════════════════════ Events ══

  _onLevelLoaded(snapshot) {
    if (!snapshot?.level) return;
    if (this._level !== snapshot.level) this._adoptLevel(snapshot.level);
    this._snapshot = snapshot;
    this._hint = snapshot.hint ?? null;
    this._raycast = null;
    this._beams = [];
    this._beamAlpha = 0;
    this._lanternsLit = [];
    this._hazardsHit = [];
    this._prevLit = [];
    this._anims.length = 0;
    this._rejectIndex = -1;
    this._win = false;
  }

  _onStateUpdated(snapshot) {
    if (!snapshot) return;
    if (snapshot.level && snapshot.level !== this._level) this._adoptLevel(snapshot.level);
    this._snapshot = snapshot;
    this._hint = snapshot.hint ?? null;
  }

  _onRaycast(payload) {
    const raycast = payload?.raycast;
    if (!raycast) return;
    const snapshot = payload.snapshot;
    if (snapshot) {
      if (snapshot.level && snapshot.level !== this._level) this._adoptLevel(snapshot.level);
      this._snapshot = snapshot;
      this._hint = snapshot.hint ?? null;
    }
    this._raycast = raycast;
    const lit = raycast.lanternsLit || [];
    const level = this._level;
    for (let i = 0; i < lit.length; i++) {
      if (lit[i] && !this._prevLit[i] && level?.lanterns?.[i]) this._burstLantern(level.lanterns[i], i);
    }
    this._prevLit = lit.slice();
    this._lanternsLit = lit.slice();
    this._hazardsHit = (raycast.hazardsHit || []).slice();
    this._win = raycast.win === true;
    this._rebuildBeams();
    if (this._beamAlpha > 0.35) this._beamAlpha = 0.35; // soft re-ignite on each fold
  }

  _makeFoldHandler(folding) {
    return (payload) => {
      const index = payload?.sheetIndex;
      if (!Number.isInteger(index)) return;
      this._removeAnim(index);
      this._anims.push({ index, folding, start: this._time, dur: FOLD_SECONDS });
      const sheet = payload.sheet || this._level?.sheets?.[index];
      const L = this._layout;
      if (sheet && L.cell > 0) {
        // Paper flecks pop from the crease as the flap lands/lifts.
        const hx = L.boardX + (sheet.anchor[0] + 0.5 + sheet.flapOffset[0] * 0.5) * L.cell;
        const hy = L.boardY + (sheet.anchor[1] + 0.5 + sheet.flapOffset[1] * 0.5) * L.cell;
        const color = sheet.type === 'tint'
          ? (TINT_FLECK_COLOR[sheet.color] ?? 1)
          : (SHEET_FLECK_COLOR[sheet.type] ?? 5);
        this._fleck(hx, hy, L.cell, color, 6);
      }
    };
  }

  _onRejected(payload) {
    if (!Number.isInteger(payload?.sheetIndex)) return;
    this._rejectIndex = payload.sheetIndex;
    this._rejectTime = this._time;
  }

  _onCompleted() {
    this._win = true;
    this._celebrate();
    this._beamAlpha = 1;
  }

  _onSafeArea(insets) {
    if (!insets) return;
    this._insets = {
      top: Math.max(0, Number(insets.top) || 0),
      right: Math.max(0, Number(insets.right) || 0),
      bottom: Math.max(0, Number(insets.bottom) || 0),
      left: Math.max(0, Number(insets.left) || 0),
    };
    this._recomputeLayout(false);
  }

  _adoptLevel(level) {
    this._level = level;
    this._anims.length = 0;
    this._rejectIndex = -1;
    this._raycast = null;
    this._beams = [];
    this._beamAlpha = 0;
    this._lanternsLit = [];
    this._hazardsHit = [];
    this._prevLit = [];
    this._win = false;
    this._recomputeLayout(true);
  }

  _removeAnim(index) {
    for (let i = this._anims.length - 1; i >= 0; i--) {
      if (this._anims[i].index === index) this._anims.splice(i, 1);
    }
  }

  // ══════════════════════════════════════════════════════════ Layout + cache ══

  _onResize() {
    if (this._resizeTimer) clearTimeout(this._resizeTimer);
    this._resizeTimer = setTimeout(() => {
      this._resizeTimer = 0;
      this._resizeNow();
    }, 150);
  }

  _resizeNow() {
    const win = this._windowRef;
    const W = Math.max(1, win?.innerWidth || 1);
    const H = Math.max(1, win?.innerHeight || 1);
    const dpr = clamp(win?.devicePixelRatio || 1, 1, MAX_DPR);
    if (W === this._width && H === this._height && dpr === this._dpr && this._desk) return;

    this._width = W;
    this._height = H;
    this._dpr = dpr;
    this._canvas.width = Math.round(W * dpr);
    this._canvas.height = Math.round(H * dpr);
    this._ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._buildDesk();
    this._recomputeLayout(false);
    this._draw();
  }

  _buildDesk() {
    const layer = makeLayer(this._width, this._height, this._dpr);
    paintDesk(layer.ctx, this._width, this._height);
    this._desk = layer;
  }

  _recomputeLayout(force) {
    const W = this._width;
    const H = this._height;
    if (!W || !H) return;
    const level = this._level;
    const cols = level?.gridSize?.[0] ?? 6;
    const rows = level?.gridSize?.[1] ?? 6;
    const ins = this._insets;
    const availW = Math.max(140, W - ins.left - ins.right);
    const availH = Math.max(140, H - ins.top - ins.bottom);

    // Reserve ~26% of a cell on each side for the paper mat border.
    let cell = Math.floor(Math.min(availW / (cols + 0.52), availH / (rows + 0.52)));
    cell = clamp(cell, 26, 108);
    let pad = Math.round(clamp(cell * 0.26, 8, 22));
    if (cols * cell + pad * 2 > availW || rows * cell + pad * 2 > availH) {
      cell = Math.max(22, Math.floor(Math.min((availW - 16) / cols, (availH - 16) / rows)));
      pad = 8;
    }
    const matW = cols * cell + pad * 2;
    const matH = rows * cell + pad * 2;
    const matX = Math.round(ins.left + (availW - matW) / 2);
    const matY = Math.round(ins.top + (availH - matH) / 2);
    const boardX = matX + pad;
    const boardY = matY + pad;

    const L = this._layout;
    const changed = force
      || L.boardX !== boardX || L.boardY !== boardY || L.cell !== cell
      || L.cols !== cols || L.rows !== rows || L.pad !== pad
      || L.width !== W || L.height !== H || L.dpr !== this._dpr;
    if (!changed) return;

    L.boardX = boardX;
    L.boardY = boardY;
    L.cell = cell;
    L.cols = cols;
    L.rows = rows;
    L.pad = pad;
    L.matX = matX;
    L.matY = matY;
    L.matW = matW;
    L.matH = matH;
    L.totalW = matW;
    L.totalH = matH;
    L.width = W;
    L.height = H;
    L.dpr = this._dpr;

    if (level && cell * cols > 0) {
      const layer = makeLayer(matW, matH, this._dpr);
      paintBoard(layer.ctx, level, L);
      this._board = layer;
    } else {
      this._board = null;
    }
    this._rebuildBeams();
    this._bus.emit(EVENTS.LAYOUT_CHANGED, {
      boardX, boardY, cell, cols, rows, pad,
      matX, matY, matW, matH, width: W, height: H, dpr: this._dpr,
    });
  }

  _rebuildBeams() {
    const rc = this._raycast;
    const L = this._layout;
    const cell = L.cell;
    const rawBeams = rc?.beams;
    if (!rawBeams || !rawBeams.length || !cell) {
      this._beams = [];
      return;
    }
    const out = [];
    for (let b = 0; b < rawBeams.length; b++) {
      const raw = rawBeams[b];
      const pts = raw.points;
      const rawMasks = raw.masks;
      const n = Math.min((pts.length / 2) | 0, rawMasks.length);
      const segCount = n - 1;
      if (segCount < 1) continue;
      const segs = new Float32Array(segCount * 4);
      const masks = new Uint8Array(segCount);
      const lens = new Float32Array(segCount);
      const cum = new Float32Array(segCount);
      let totalLen = 0;
      for (let i = 0; i < segCount; i++) {
        const x0 = L.boardX + pts[i * 2] * cell;
        const y0 = L.boardY + pts[i * 2 + 1] * cell;
        const x1 = L.boardX + pts[i * 2 + 2] * cell;
        const y1 = L.boardY + pts[i * 2 + 3] * cell;
        const o = i * 4;
        segs[o] = x0;
        segs[o + 1] = y0;
        segs[o + 2] = x1;
        segs[o + 3] = y1;
        masks[i] = rawMasks[i] & 7;
        const len = Math.hypot(x1 - x0, y1 - y0) || 0.001;
        lens[i] = len;
        cum[i] = totalLen;
        totalLen += len;
      }
      out.push({ segs, masks, lens, cum, segCount, totalLen });
    }
    this._beams = out;
  }

  // ═══════════════════════════════════════════════════════════ Frame loop ══

  _frame(now) {
    this._raf = 0;
    if (this._disposed || this._paused) return;
    this._raf = requestAnimationFrame(this._frame);
    if (!this._lastFrame) this._lastFrame = now;
    let dt = (now - this._lastFrame) / 1000;
    this._lastFrame = now;
    if (dt > 0.05) dt = 0.05;
    else if (dt < 0) dt = 0;
    this._time += dt;

    this._update(dt);
    this._draw();
  }

  _pause() {
    if (this._paused || this._disposed) return;
    this._paused = true;
    if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
  }

  _resume() {
    if (!this._paused || this._disposed) return;
    this._paused = false;
    this._lastFrame = 0;
    if (!this._raf) this._raf = requestAnimationFrame(this._frame);
  }

  _update(dt) {
    // Retire finished fold animations.
    for (let i = this._anims.length - 1; i >= 0; i--) {
      const a = this._anims[i];
      if (this._time - a.start >= a.dur) this._anims.splice(i, 1);
    }
    if (this._beamAlpha < 1) this._beamAlpha = Math.min(1, this._beamAlpha + dt * 5.5);
    if (this._rejectIndex >= 0 && this._time - this._rejectTime > 0.5) this._rejectIndex = -1;

    this._emitParticles(dt);
    this._updateParticles(dt);
  }

  // ═══════════════════════════════════════════════════════════════ Particles ══

  _initAmbient() {
    for (let i = 0; i < AMBIENT_COUNT; i++) {
      const p = this._particles[i];
      p.kind = 0;
      this._resetDust(p, true);
    }
    this._cursor = AMBIENT_COUNT;
  }

  _resetDust(p, initial) {
    const L = this._layout;
    const cell = L.cell || 60;
    const W = this._width || 1;
    const H = this._height || 1;
    const spanW = L.matW > 0 ? L.matW + cell * 5 : W;
    const startX = L.matW > 0 ? L.matX - cell * 2.5 : 0;
    p.kind = 0;
    p.active = true;
    p.age = 0;
    p.life = 5 + Math.random() * 6;
    p.size = cell * (0.2 + Math.random() * 0.34);
    p.x = startX + Math.random() * spanW;
    p.y = initial ? Math.random() * H : H * (0.55 + Math.random() * 0.45);
    p.vx = (Math.random() - 0.5) * cell * 0.16;
    p.vy = cell * (0.07 + Math.random() * 0.2);
    p.drift = Math.random() * TAU;
    p.color = 0;
    p.phase = 0.6 + Math.random() * 0.8;
  }

  _spawn(kind) {
    const items = this._particles;
    for (let n = 0; n < MAX_PARTICLES; n++) {
      const i = (this._cursor + n) % MAX_PARTICLES;
      if (!items[i].active) {
        this._cursor = (i + 1) % MAX_PARTICLES;
        const p = items[i];
        p.active = true;
        p.kind = kind;
        p.age = 0;
        p.z = 0;
        p.vz = 0;
        p.grav = 0;
        p.rot = 0;
        p.vrot = 0;
        return p;
      }
    }
    return null;
  }

  _emitParticles(dt) {
    const L = this._layout;
    const cell = L.cell;
    if (!cell) return;

    // Rising sparks from lit lanterns and angry embers from struck moths.
    const lit = this._lanternsLit;
    for (let i = 0; i < lit.length; i++) {
      if (lit[i] && Math.random() < dt * 5.2) {
        const lan = this._level.lanterns[i];
        if (!lan) continue;
        const p = this._spawn(1);
        if (!p) continue;
        p.x = L.boardX + (lan.x + 0.5) * cell + (Math.random() - 0.5) * cell * 0.36;
        p.y = L.boardY + (lan.y + 0.5) * cell + (Math.random() - 0.5) * cell * 0.26;
        p.vx = (Math.random() - 0.5) * cell * 0.4;
        p.vy = -cell * (0.34 + Math.random() * 0.5);
        p.life = 0.75 + Math.random() * 0.95;
        p.size = cell * (0.2 + Math.random() * 0.34);
        p.color = LANTERN_MASKS[lan.requiredColor] ?? 0;
        p.phase = Math.random() * TAU;
      }
    }
    const hz = this._hazardsHit;
    for (let i = 0; i < hz.length; i++) {
      if (hz[i] && Math.random() < dt * 8) {
        const h = this._level?.hazards?.[i];
        if (!h) continue;
        const p = this._spawn(1);
        if (!p) continue;
        p.x = L.boardX + (h.x + 0.5) * cell + (Math.random() - 0.5) * cell * 0.4;
        p.y = L.boardY + (h.y + 0.5) * cell + (Math.random() - 0.5) * cell * 0.3;
        p.vx = (Math.random() - 0.5) * cell * 0.7;
        p.vy = -cell * (0.2 + Math.random() * 0.4);
        p.life = 0.4 + Math.random() * 0.5;
        p.size = cell * (0.18 + Math.random() * 0.24);
        p.color = 1;
        p.phase = Math.random() * TAU;
      }
    }

    // Light motes drifting along every beam segment.
    const beams = this._beams;
    for (let b = 0; b < beams.length; b++) {
      if (Math.random() >= dt * 4.4) continue;
      const beam = beams[b];
      if (beam.totalLen <= 0) continue;
      const target = Math.random() * beam.totalLen;
      let seg = 0;
      while (seg < beam.segCount - 1 && beam.cum[seg + 1] <= target) seg++;
      const o = seg * 4;
      const dx = (beam.segs[o + 2] - beam.segs[o]) / beam.lens[seg];
      const dy = (beam.segs[o + 3] - beam.segs[o + 1]) / beam.lens[seg];
      const along = target - beam.cum[seg];
      const p = this._spawn(2);
      if (!p) continue;
      p.x = beam.segs[o] + dx * along;
      p.y = beam.segs[o + 1] + dy * along;
      const speed = cell * (0.8 + Math.random() * 0.9);
      p.vx = dx * speed;
      p.vy = dy * speed;
      p.life = 0.3 + Math.random() * 0.42;
      p.size = cell * (0.2 + Math.random() * 0.2);
      p.color = beam.masks[seg];
      p.phase = Math.random() * TAU;
    }
  }

  _updateParticles(dt) {
    const items = this._particles;
    const W = this._width;
    const H = this._height;
    const t = this._time;
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.kind === 0) {
        if (p.age >= p.life) {
          this._resetDust(p, false);
          continue;
        }
        p.x += (p.vx + Math.sin(t * 0.45 + p.drift) * p.phase * 4) * dt;
        p.y -= p.vy * dt;
        if (p.y < -30) {
          p.y = H + 24;
          p.x = Math.random() * W;
        } else if (p.x < -40) {
          p.x = W + 30;
        } else if (p.x > W + 40) {
          p.x = -30;
        }
        continue;
      }
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }
      if (p.kind === 1) {
        p.vy *= 1 - Math.min(1, dt * 1.4);
        p.vx *= 1 - Math.min(1, dt * 0.7);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      } else if (p.kind === 2) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      } else {
        // Confetti: 2.5D paper flutter with a soft landing at z = 0.
        if (p.z > 0 || p.vz > 0) {
          p.vz -= p.grav * dt;
          p.z += p.vz * dt;
          if (p.z <= 0) {
            p.z = 0;
            p.vz = 0;
            p.vx *= 0.2;
            p.vy *= 0.2;
            p.vrot *= 0.15;
          }
        }
        p.x += (p.vx + Math.sin(p.age * p.drift * 4 + p.phase) * p.size * 2.2) * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
      }
    }
  }

  _fleck(x, y, cell, color, count) {
    for (let n = 0; n < count; n++) {
      const p = this._spawn(3);
      if (!p) return;
      p.x = x + (Math.random() - 0.5) * cell * 0.4;
      p.y = y + (Math.random() - 0.5) * cell * 0.24;
      p.z = cell * 0.14;
      p.vz = cell * (1.2 + Math.random() * 1.7);
      p.vx = (Math.random() - 0.5) * cell * 2.8;
      p.vy = (Math.random() - 0.5) * cell * 1.9;
      p.grav = cell * 8.5;
      p.life = 0.5 + Math.random() * 0.4;
      p.size = cell * (0.038 + Math.random() * 0.032);
      p.rot = Math.random() * TAU;
      p.vrot = (Math.random() - 0.5) * 15;
      p.color = color;
      p.phase = Math.random() * TAU;
      p.drift = 0.7 + Math.random() * 0.7;
    }
  }

  _burstLantern(lantern, index) {
    const L = this._layout;
    const cell = L.cell;
    if (!cell) return;
    const x = L.boardX + (lantern.x + 0.5) * cell;
    const y = L.boardY + (lantern.y + 0.5) * cell;
    const color = LANTERN_MASKS[lantern.requiredColor] ?? 0;
    for (let n = 0; n < 10; n++) {
      const p = this._spawn(1);
      if (!p) return;
      const a = (n / 10) * TAU + Math.random() * 0.5;
      const sp = cell * (0.6 + Math.random() * 1.1);
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp - cell * 0.5;
      p.life = 0.6 + Math.random() * 0.6;
      p.size = cell * (0.24 + Math.random() * 0.3);
      p.color = color;
      p.phase = index + Math.random() * TAU;
    }
  }

  _celebrate() {
    const L = this._layout;
    const cell = L.cell;
    if (!cell) return;
    const spanW = L.cols * cell;
    const spanH = L.rows * cell;
    for (let n = 0; n < 150; n++) {
      const p = this._spawn(3);
      if (!p) return;
      p.x = L.boardX + Math.random() * spanW;
      p.y = L.boardY + spanH * (0.2 + Math.random() * 0.68);
      p.z = cell * (0.2 + Math.random() * 1.1);
      p.vz = cell * (4.6 + Math.random() * 5.8);
      p.vx = (Math.random() - 0.5) * cell * 4.8;
      p.vy = (Math.random() - 0.5) * cell * 3.2 - cell * 0.7;
      p.grav = cell * 11.5;
      p.life = 2.3 + Math.random() * 1.2;
      p.size = cell * (0.085 + Math.random() * 0.075);
      p.rot = Math.random() * TAU;
      p.vrot = (Math.random() - 0.5) * 16;
      p.color = Math.floor(Math.random() * 8);
      p.phase = Math.random() * TAU;
      p.drift = 0.6 + Math.random() * 1.2;
    }
  }

  // ══════════════════════════════════════════════════════════════════ Draw ══

  _draw() {
    const ctx = this._ctx;
    const W = this._width;
    const H = this._height;
    if (!W || !H) return;

    ctx.setTransform(this._dpr, 0, 0, this._dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    if (this._desk) {
      ctx.drawImage(this._desk.canvas, 0, 0, W, H);
    } else {
      ctx.fillStyle = '#1b110b';
      ctx.fillRect(0, 0, W, H);
    }
    // Storybook theme tint (code-only, no assets)
    const themeTint = {
      'forest-mushrooms': { wash:'rgba(255,120,40,0.34)', edge:'rgba(120,40,0,0.38)', glow:'rgba(255,170,80,0.22)' },
      'forest-fox': { wash:'rgba(255,90,40,0.30)', edge:'rgba(90,30,10,0.34)', glow:'rgba(255,140,90,0.20)' },
      'forest-bridge': { wash:'rgba(60,170,140,0.28)', edge:'rgba(10,60,45,0.34)', glow:'rgba(140,220,190,0.18)' },
      'forest-pond': { wash:'rgba(50,130,240,0.32)', edge:'rgba(5,25,80,0.38)', glow:'rgba(120,190,255,0.20)' },
      'temple-tree': { wash:'rgba(90,180,70,0.30)', edge:'rgba(15,55,10,0.34)', glow:'rgba(170,230,120,0.18)' },
      'temple-gate': { wash:'rgba(230,70,60,0.30)', edge:'rgba(80,10,10,0.36)', glow:'rgba(255,150,120,0.18)' },
      'temple-bell': { wash:'rgba(255,200,70,0.34)', edge:'rgba(90,55,0,0.32)', glow:'rgba(255,230,140,0.20)' },
      'temple-cranes': { wash:'rgba(245,150,160,0.28)', edge:'rgba(70,20,35,0.32)', glow:'rgba(255,210,210,0.18)' },
    }[this._theme];
    if (themeTint) {
      ctx.save();
      ctx.fillStyle = themeTint.wash;
      ctx.fillRect(0, 0, W, H);
      const vg = ctx.createRadialGradient(W*0.5, H*0.45, Math.min(W,H)*0.15, W*0.5, H*0.5, Math.max(W,H)*0.75);
      vg.addColorStop(0, themeTint.glow);
      vg.addColorStop(1, themeTint.edge);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    const level = this._level;
    const L = this._layout;
    if (!level || !L.cell) return;

    if (this._board) ctx.drawImage(this._board.canvas, L.matX, L.matY, L.matW, L.matH);

    this._drawAuras(ctx);
    this._drawFlatSheets(ctx);
    this._drawBeams(ctx);
    this._drawEmitters(ctx);
    this._drawMoths(ctx);
    this._drawActiveSheets(ctx);
    this._drawOverlapPeeks(ctx);
    this._drawLanterns(ctx);
    this._drawParticles(ctx);
    this._drawThemeAmbient(ctx);
    this._drawHint(ctx);
    this._drawReject(ctx);
  }

  _drawThemeAmbient(ctx) {
    const t = this._theme;
    if (!t) return;
    const W = this._width, H = this._height;
    const time = this._time || 0;
    ctx.save();
    const cfg = {
      'forest-mushrooms': { n: 18, color: '255,180,90', r: 3.5, vy: -18, vx: 10, glow: true },
      'forest-fox':        { n: 14, color: '255,150,90', r: 2.5, vy: -14, vx: 18, glow: true },
      'forest-bridge':     { n: 16, color: '140,230,180', r: 2.8, vy: -12, vx: 8, glow: true },
      'forest-pond':       { n: 12, color: '120,200,255', r: 10, vy: -10, vx: 6, glow: false, ring: true },
      'temple-tree':       { n: 16, color: '180,255,140', r: 3.2, vy: 16, vx: 14, glow: true },
      'temple-gate':       { n: 16, color: '255,120,100', r: 3.0, vy: -22, vx: 8, glow: true },
      'temple-bell':       { n: 10, color: '255,220,120', r: 18, vy: -8, vx: 0, glow: false, ring: true },
      'temple-cranes':     { n: 18, color: '255,190,200', r: 3.5, vy: 14, vx: 20, glow: false, petal: true },
    }[t];
    if (!cfg) { ctx.restore(); return; }
    for (let i = 0; i < cfg.n; i++) {
      const seed = i * 97.13;
      const px = ((seed * 37) % W + (time * cfg.vx * (0.4 + (i % 5) * 0.15)) + W) % W;
      const py = ((seed * 53) % H + (time * cfg.vy * (0.3 + (i % 4) * 0.2)) + H * 2) % H;
      const pulse = 0.45 + 0.35 * Math.sin(time * 1.8 + i);
      if (cfg.ring) {
        ctx.strokeStyle = `rgba(${cfg.color},${0.10 + pulse * 0.10})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px, py, cfg.r * (0.7 + 0.5 * Math.sin(time + i)), 0, Math.PI * 2);
        ctx.stroke();
      } else if (cfg.petal) {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(time * 0.4 + i);
        ctx.fillStyle = `rgba(${cfg.color},${0.18 + pulse * 0.12})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, cfg.r * 1.8, cfg.r * 0.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        if (cfg.glow) {
          const g = ctx.createRadialGradient(px, py, 0, px, py, cfg.r * 4);
          g.addColorStop(0, `rgba(${cfg.color},${0.20 + pulse * 0.15})`);
          g.addColorStop(1, `rgba(${cfg.color},0)`);
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(px, py, cfg.r * 4, 0, Math.PI*2); ctx.fill();
        }
        ctx.fillStyle = `rgba(${cfg.color},${0.35 + pulse * 0.25})`;
        ctx.beginPath(); ctx.arc(px, py, cfg.r, 0, Math.PI*2); ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawAuras(ctx) {
    const L = this._layout;
    const level = this._level;
    const cell = L.cell;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < level.lanterns.length; i++) {
      const l = level.lanterns[i];
      const pi = (LANTERN_MASKS[l.requiredColor] ?? 0) & 7;
      const x = L.boardX + (l.x + 0.5) * cell;
      const y = L.boardY + (l.y + 0.5) * cell;
      const lit = this._lanternsLit[i] === true;
      const s = cell * (lit ? 2.4 : 1.1);
      ctx.globalAlpha = lit ? 0.24 + 0.05 * Math.sin(this._time * 2 + i) : 0.1;
      ctx.drawImage(this._sprites[pi], x - s / 2, y - s / 2, s, s);
    }
    ctx.restore();
  }

  _drawFlatSheets(ctx) {
    const level = this._level;
    const L = this._layout;
    const cell = L.cell;
    const folded = this._snapshot?.folded || [];
    const anims = this._anims;
    for (let i = 0; i < level.sheets.length; i++) {
      if (folded[i] === true) continue;
      let animating = false;
      for (let a = 0; a < anims.length; a++) {
        if (anims[a].index === i) { animating = true; break; }
      }
      if (animating) continue;
      const s = level.sheets[i];
      const ax = L.boardX + (s.anchor[0] + 0.5) * cell;
      const ay = L.boardY + (s.anchor[1] + 0.5) * cell;
      drawSheetFlat(ctx, s, ax, ay, Math.atan2(s.flapOffset[1], s.flapOffset[0]), cell);
    }
  }

  _drawActiveSheets(ctx) {
    const level = this._level;
    const L = this._layout;
    const cell = L.cell;
    const folded = this._snapshot?.folded || [];
    const anims = this._anims;
    const t = this._time;
    for (let i = 0; i < level.sheets.length; i++) {
      const s = level.sheets[i];
      const ax = L.boardX + (s.anchor[0] + 0.5) * cell;
      const ay = L.boardY + (s.anchor[1] + 0.5) * cell;
      const angle = Math.atan2(s.flapOffset[1], s.flapOffset[0]);
      let anim = null;
      for (let a = 0; a < anims.length; a++) {
        if (anims[a].index === i) { anim = anims[a]; break; }
      }
      if (anim) {
        const p = clamp((t - anim.start) / anim.dur, 0, 1);
        const e = foldEase(p);
        const tt = anim.folding ? e : 1 - e;
        drawSheetFolding(ctx, s, ax, ay, angle, cell, tt);
      } else if (folded[i] === true) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + i * 0.9);
        drawSheetFolded(ctx, s, ax, ay, angle, cell, pulse);
      }
    }
  }

  /**
   * When an unfolded sheet's flap/anchor is tucked under a folded sheet,
   * draw a small colour peek on the folded sheet's edge so the hidden paper
   * is still readable (common in overlap puzzles like L13-15).
   */
  _drawOverlapPeeks(ctx) {
    const level = this._level;
    const L = this._layout;
    const cell = L.cell;
    const folded = this._snapshot?.folded || [];
    const anims = this._anims;
    if (!level || !cell) return;
    const animating = new Set();
    for (let a = 0; a < anims.length; a++) animating.add(anims[a].index);

    const colorFor = (sheet) => {
      if (!sheet) return '#d8c9b1';
      if (sheet.type === 'tint') {
        return ({ red: '#e06a63', yellow: '#f0cc57', blue: '#6ea0ee' })[sheet.color] || '#d8c9b1';
      }
      if (sheet.type === 'opaque') return '#4a648a';
      if (sheet.type === 'mirror') return '#d7e3ef';
      if (sheet.type === 'splitter') return '#dfc9ee';
      return '#d8c9b1';
    };

    for (let u = 0; u < level.sheets.length; u++) {
      if (folded[u] === true || animating.has(u)) continue;
      const us = level.sheets[u];
      const footprint = [
        [us.anchor[0], us.anchor[1]],
        [us.anchor[0] + us.flapOffset[0], us.anchor[1] + us.flapOffset[1]],
      ];
      for (let f = 0; f < level.sheets.length; f++) {
        if (folded[f] !== true || animating.has(f)) continue;
        const fs = level.sheets[f];
        const fx = fs.anchor[0];
        const fy = fs.anchor[1];
        // Which cell of the unfolded sheet is hidden under this folded sheet?
        let hidden = -1;
        for (let c = 0; c < footprint.length; c++) {
          if (footprint[c][0] === fx && footprint[c][1] === fy) { hidden = c; break; }
        }
        if (hidden < 0) continue;

        // Draw a peek tab on the edge of the folded cell, pointing toward the
        // visible part of the hidden sheet.
        const visible = footprint[1 - hidden];
        const vx = visible[0] - fx;
        const vy = visible[1] - fy;
        const cx = L.boardX + (fx + 0.5) * cell;
        const cy = L.boardY + (fy + 0.5) * cell;
        const size = cell * 0.34;
        const inset = cell * 0.08;
        const nx = vx === 0 ? 0 : (vx > 0 ? 1 : -1);
        const ny = vy === 0 ? 0 : (vy > 0 ? 1 : -1);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.beginPath();
        if (nx !== 0) {
          // Peek on left/right edge.
          const sx = nx * (cell * 0.5 - inset);
          const sy0 = -size * 0.55;
          const sy1 = size * 0.55;
          ctx.moveTo(sx, sy0);
          ctx.lineTo(sx, sy1);
          ctx.lineTo(sx - nx * size, 0);
          ctx.closePath();
        } else {
          // Peek on top/bottom edge.
          const sy = ny * (cell * 0.5 - inset);
          const sx0 = -size * 0.55;
          const sx1 = size * 0.55;
          ctx.moveTo(sx0, sy);
          ctx.lineTo(sx1, sy);
          ctx.lineTo(0, sy - ny * size);
          ctx.closePath();
        }
        ctx.fillStyle = colorFor(us);
        ctx.shadowColor = 'rgba(30,18,10,0.35)';
        ctx.shadowBlur = cell * 0.06;
        ctx.shadowOffsetX = nx * cell * 0.02;
        ctx.shadowOffsetY = ny * cell * 0.02;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = 'rgba(255,248,236,0.85)';
        ctx.lineWidth = Math.max(1, cell * 0.025);
        ctx.stroke();
        ctx.restore();

        // Small label dot to signal "paper underneath" (helps colourblind/readability).
        ctx.save();
        ctx.translate(cx + nx * (cell * 0.5 - inset - size * 0.32), cy + ny * (cell * 0.5 - inset - size * 0.32));
        ctx.fillStyle = 'rgba(255,251,242,0.92)';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(2.5, cell * 0.055), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(60,38,24,0.25)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  _drawBeams(ctx) {
    const beams = this._beams;
    if (!beams.length) return;
    const cell = this._layout.cell;
    const alpha = this._beamAlpha;
    if (alpha <= 0.01) return;
    const t = this._time;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Pass 1 - wide soft glow.
    ctx.lineWidth = cell * 0.42;
    ctx.globalAlpha = alpha * 0.2;
    for (let b = 0; b < beams.length; b++) {
      const beam = beams[b];
      for (let i = 0; i < beam.segCount; i++) {
        const o = i * 4;
        ctx.strokeStyle = BEAM_GLOW[beam.masks[i]];
        ctx.beginPath();
        ctx.moveTo(beam.segs[o], beam.segs[o + 1]);
        ctx.lineTo(beam.segs[o + 2], beam.segs[o + 3]);
        ctx.stroke();
      }
    }
    // Pass 2 - coloured body.
    ctx.lineWidth = cell * 0.145;
    ctx.globalAlpha = alpha * 0.42;
    for (let b = 0; b < beams.length; b++) {
      const beam = beams[b];
      for (let i = 0; i < beam.segCount; i++) {
        const o = i * 4;
        ctx.strokeStyle = BEAM_MID[beam.masks[i]];
        ctx.beginPath();
        ctx.moveTo(beam.segs[o], beam.segs[o + 1]);
        ctx.lineTo(beam.segs[o + 2], beam.segs[o + 3]);
        ctx.stroke();
      }
    }
    // Pass 3 - white-hot core.
    ctx.lineWidth = Math.max(1.6, cell * 0.062);
    ctx.globalAlpha = alpha * 0.92;
    for (let b = 0; b < beams.length; b++) {
      const beam = beams[b];
      for (let i = 0; i < beam.segCount; i++) {
        const o = i * 4;
        ctx.strokeStyle = BEAM_CORE[beam.masks[i]];
        ctx.beginPath();
        ctx.moveTo(beam.segs[o], beam.segs[o + 1]);
        ctx.lineTo(beam.segs[o + 2], beam.segs[o + 3]);
        ctx.stroke();
      }
    }

    // Travelling light pulse along each beam (additive glow sprite).
    const sprites = this._sprites;
    const pulseSize = cell * 1.02;
    ctx.globalAlpha = alpha * 0.8;
    for (let b = 0; b < beams.length; b++) {
      const beam = beams[b];
      if (beam.totalLen <= 0) continue;
      const u = ((t * 0.34 + b * 0.27) % 1) * beam.totalLen;
      let seg = 0;
      while (seg < beam.segCount - 1 && beam.cum[seg + 1] <= u) seg++;
      const o = seg * 4;
      const along = (u - beam.cum[seg]) / beam.lens[seg];
      const px = beam.segs[o] + (beam.segs[o + 2] - beam.segs[o]) * along;
      const py = beam.segs[o + 1] + (beam.segs[o + 3] - beam.segs[o + 1]) * along;
      ctx.drawImage(sprites[beam.masks[seg]], px - pulseSize / 2, py - pulseSize / 2, pulseSize, pulseSize);
    }
    ctx.restore();
  }

  _drawEmitters(ctx) {
    const L = this._layout;
    const cell = L.cell;
    const emitters = this._level.emitters;
    const sprites = this._sprites;
    for (let i = 0; i < emitters.length; i++) {
      const e = emitters[i];
      drawEmitter(ctx, e, L.boardX + (e.x + 0.5) * cell, L.boardY + (e.y + 0.5) * cell, cell, this._time, sprites, i);
    }
  }

  _drawLanterns(ctx) {
    const L = this._layout;
    const cell = L.cell;
    const lanterns = this._level.lanterns;
    const sprites = this._sprites;
    for (let i = 0; i < lanterns.length; i++) {
      const l = lanterns[i];
      drawLantern(
        ctx, l, L.boardX + (l.x + 0.5) * cell, L.boardY + (l.y + 0.5) * cell,
        cell, this._time, this._lanternsLit[i] === true, sprites, i,
      );
    }
  }

  _drawMoths(ctx) {
    const L = this._layout;
    const cell = L.cell;
    const hazards = this._level.hazards;
    const sprites = this._sprites;
    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i];
      drawMoth(
        ctx, L.boardX + (h.x + 0.5) * cell, L.boardY + (h.y + 0.5) * cell,
        cell, this._time, this._hazardsHit[i] === true, i, sprites,
      );
    }
  }

  _drawParticles(ctx) {
    const items = this._particles;
    const sprites = this._sprites;
    const dust = this._dustSprite;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      if (!p.active || p.kind === 3) continue;
      let alpha;
      let size;
      let sprite;
      if (p.kind === 0) {
        const env = Math.min(1, p.age * 0.7, (p.life - p.age) * 0.7);
        alpha = (0.16 + 0.1 * (0.5 + 0.5 * Math.sin(p.age * 1.1 + p.drift))) * env;
        size = p.size * (1 + 0.25 * Math.sin(p.age * 0.8 + p.drift));
        sprite = dust;
      } else {
        const rem = 1 - p.age / p.life;
        alpha = (p.kind === 1 ? 0.72 : 0.5) * rem;
        size = p.kind === 1 ? p.size * (0.55 + 0.45 * rem) : p.size;
        sprite = sprites[p.color & 7];
      }
      ctx.globalAlpha = alpha;
      ctx.drawImage(sprite, p.x - size / 2, p.y - size / 2, size, size);
    }
    ctx.restore();

    // Paper confetti keeps normal compositing so the colours stay crisp.
    ctx.save();
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      if (!p.active || p.kind !== 3) continue;
      const rem = p.life - p.age;
      if (rem <= 0) continue;
      ctx.globalAlpha = rem < 0.45 ? rem * 2.22 : 1;
      ctx.fillStyle = CONFETTI_COLORS[p.color & 7];
      const s = p.size;
      const flip = Math.abs(Math.cos(p.age * p.drift * 5 + p.phase));
      ctx.save();
      ctx.translate(p.x, p.y - p.z);
      ctx.rotate(p.rot);
      ctx.scale(1, 0.25 + flip * 0.75);
      ctx.beginPath();
      const shape = p.color % 3;
      if (shape === 0) {
        ctx.rect(-s, -s * 0.62, s * 2, s * 1.24);
      } else if (shape === 1) {
        ctx.moveTo(0, -s * 1.05);
        ctx.lineTo(s * 0.95, s * 0.8);
        ctx.lineTo(-s * 0.95, s * 0.8);
        ctx.closePath();
      } else {
        ctx.moveTo(0, -s * 1.1);
        ctx.lineTo(s * 0.72, 0);
        ctx.lineTo(0, s * 1.1);
        ctx.lineTo(-s * 0.72, 0);
        ctx.closePath();
      }
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawHint(ctx) {
    const hint = this._hint;
    const level = this._level;
    const L = this._layout;
    if (!hint || !level) return;
    const sheet = level.sheets[hint.sheetIndex];
    if (!sheet) return;
    const cell = L.cell;
    const folded = this._snapshot?.folded?.[hint.sheetIndex] === true;
    const gx = folded ? sheet.anchor[0] : sheet.anchor[0] + sheet.flapOffset[0];
    const gy = folded ? sheet.anchor[1] : sheet.anchor[1] + sheet.flapOffset[1];
    const tx = L.boardX + (gx + 0.5) * cell;
    const ty = L.boardY + (gy + 0.5) * cell;
    const t = this._time;

    // Expanding pulse ring on the target tile.
    const ripple = (t * 1.05) % 1;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(hint.kind === 'hand' ? '#ffe2a6' : '#f2ff9a', 0.62 * (1 - ripple));
    ctx.lineWidth = Math.max(2, cell * 0.036);
    ctx.beginPath();
    ctx.arc(tx, ty, cell * (0.2 + 0.3 * ripple), 0, TAU);
    ctx.stroke();
    ctx.restore();

    if (hint.kind === 'hand') {
      this._drawHand(ctx, tx, ty, cell, t);
    } else {
      this._drawFirefly(ctx, tx, ty, cell, t);
    }
  }

  _drawHand(ctx, tx, ty, cell, t) {
    const beat = 0.5 + 0.5 * Math.sin(t * 5.2);
    const press = (1 - beat) * cell * 0.14;
    const s = cell;
    const w = s * 0.105;

    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(-0.36);
    ctx.translate(0, press + s * 0.06);

    ctx.shadowColor = 'rgba(12,7,4,0.5)';
    ctx.shadowBlur = s * 0.12;
    ctx.shadowOffsetY = s * 0.08;
    ctx.shadowOffsetX = s * 0.03;
    ctx.fillStyle = '#fff2df';
    ctx.strokeStyle = 'rgba(74,46,28,0.74)';
    ctx.lineWidth = Math.max(1.2, s * 0.022);
    ctx.lineJoin = 'round';

    // Palm.
    roundRectPath(ctx, -w * 0.55, s * 0.2, s * 0.31, s * 0.25, s * 0.09);
    ctx.fill();
    ctx.stroke();
    // Curled fingers.
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.arc(s * (0.035 + k * 0.075), s * 0.235, w * 0.52, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
    // Extended index finger.
    roundRectPath(ctx, -w * 0.5, -s * 0.03, w, s * 0.31, w * 0.5);
    ctx.fill();
    ctx.stroke();

    // Soft crease lines (no shadow on fine details).
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(150,104,70,0.42)';
    ctx.lineWidth = Math.max(1, s * 0.014);
    ctx.beginPath();
    ctx.moveTo(-w * 0.3, s * 0.11);
    ctx.lineTo(w * 0.3, s * 0.11);
    ctx.moveTo(-w * 0.3, s * 0.17);
    ctx.lineTo(w * 0.3, s * 0.17);
    ctx.stroke();

    // Thumb.
    ctx.save();
    ctx.translate(-w * 0.5, s * 0.3);
    ctx.rotate(-0.5);
    ctx.fillStyle = '#fff2df';
    ctx.strokeStyle = 'rgba(74,46,28,0.74)';
    ctx.beginPath();
    ctx.ellipse(s * 0.02, 0, s * 0.1, s * 0.045, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Storybook cuff.
    ctx.fillStyle = '#7c3b3d';
    roundRectPath(ctx, -w * 0.62, s * 0.43, s * 0.36, s * 0.1, s * 0.035);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,20,14,0.6)';
    ctx.stroke();
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(-w * 0.62 + s * 0.02, s * 0.435, s * 0.035, s * 0.09);
    ctx.restore();
  }

  _drawFirefly(ctx, tx, ty, cell, t) {
    const a = t * 2.35;
    const rx = cell * 0.3;
    const ry = cell * 0.2;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Warm wish-light pooling on the target tile.
    const hs = cell * 1.25;
    ctx.globalAlpha = 0.24 + 0.1 * Math.sin(t * 3.1);
    ctx.drawImage(this._fireflyHalo, tx - hs / 2, ty - hs / 2, hs, hs);

    // Luminous trail.
    for (let k = 0; k < 6; k++) {
      const aa = a - k * 0.16;
      const px = tx + Math.cos(aa) * rx;
      const py = ty + Math.sin(aa * 1.7) * ry;
      const ss = cell * (0.46 - k * 0.055);
      ctx.globalAlpha = Math.max(0.04, 0.44 - k * 0.065);
      ctx.drawImage(this._fireflySprite, px - ss / 2, py - ss / 2, ss, ss);
    }

    // The firefly itself.
    const fx = tx + Math.cos(a) * rx;
    const fy = ty + Math.sin(a * 1.7) * ry;
    const fs = cell * 0.62;
    ctx.globalAlpha = 0.95;
    ctx.drawImage(this._fireflySprite, fx - fs / 2, fy - fs / 2, fs, fs);
    ctx.restore();

    ctx.save();
    ctx.fillStyle = '#fffbd8';
    ctx.beginPath();
    ctx.arc(fx, fy, Math.max(1.6, cell * 0.034), 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  _drawReject(ctx) {
    const idx = this._rejectIndex;
    if (idx < 0) return;
    const sheet = this._level?.sheets?.[idx];
    if (!sheet) return;
    const age = this._time - this._rejectTime;
    if (age > 0.5) return;
    const L = this._layout;
    const cell = L.cell;
    const p = clamp(age / 0.5, 0, 1);
    const shake = Math.sin(age * 64) * cell * 0.055 * (1 - p);
    const cx = L.boardX + (sheet.anchor[0] + 0.5) * cell + shake;
    const cy = L.boardY + (sheet.anchor[1] + 0.5) * cell;
    const size = cell * 0.86;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba('#ff8f78', 0.9 * (1 - p));
    ctx.lineWidth = Math.max(2, cell * 0.036);
    roundRectPath(ctx, cx - size / 2, cy - size / 2, size, size, cell * 0.14);
    ctx.stroke();
    ctx.strokeStyle = rgba('#ffd0a0', 0.5 * (1 - p));
    ctx.lineWidth = Math.max(4, cell * 0.07);
    roundRectPath(ctx, cx - size / 2 + 1, cy - size / 2 + 1, size - 2, size - 2, cell * 0.14);
    ctx.stroke();
    ctx.restore();
  }

  // ═══════════════════════════════════════════════════════════════ Teardown ══

  dispose() {
    this._disposed = true;
    if (this._raf) cancelAnimationFrame(this._raf);
    if (this._resizeTimer) clearTimeout(this._resizeTimer);
    for (const off of this._unsubscribers) off();
    this._windowRef?.removeEventListener('resize', this._onResize);
    this._windowRef?.visualViewport?.removeEventListener?.('resize', this._onResize);
    this._desk = null;
    this._board = null;
  }
}
