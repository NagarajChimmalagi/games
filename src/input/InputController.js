import { EVENTS } from '../core/events.js';

/**
 * Translates mouse / pen / touch gestures on the board canvas into domain
 * intent (`SHEET_FOLD_REQUESTED`). It never mutates state or touches the
 * engine; the composition root validates and dispatches the fold.
 *
 * Both a tap/click and a short directional swipe over a paper toggle it once.
 */
export class InputController {
  /**
   * @param {import('../core/EventBus.js').EventBus} bus
   * @param {HTMLCanvasElement} canvas
   */
  constructor(bus, canvas) {
    this._bus = bus;
    this._canvas = canvas;
    this._snapshot = null;
    this._layout = null;
    this._drag = null; // { pointerId, sheetIndex, startX, startY, fired }

    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onPointerCancel = this._onPointerCancel.bind(this);

    canvas.addEventListener('pointerdown', this._onPointerDown);
    canvas.addEventListener('pointermove', this._onPointerMove);
    canvas.addEventListener('pointerup', this._onPointerUp);
    canvas.addEventListener('pointercancel', this._onPointerCancel);
    canvas.addEventListener('pointerleave', () => {
      if (!this._drag) canvas.style.cursor = 'default';
    });

    this._unsubscribers = [
      bus.on(EVENTS.STATE_UPDATED, (snapshot) => { this._snapshot = snapshot; }),
      bus.on(EVENTS.LAYOUT_CHANGED, (layout) => { this._layout = layout; }),
      bus.on(EVENTS.LEVEL_LOADED, () => { this._drag = null; canvas.style.cursor = 'default'; }),
      bus.on(EVENTS.RAYCAST_UPDATED, ({ snapshot } = {}) => {
        if (snapshot) this._snapshot = snapshot;
      }),
    ];
  }

  /** Screen point → [col,row] or null. Layout is in CSS pixels. */
  _cellAt(clientX, clientY) {
    const layout = this._layout;
    if (!layout) return null;
    const x = Math.floor((clientX - layout.boardX) / layout.cell);
    const y = Math.floor((clientY - layout.boardY) / layout.cell);
    if (x < 0 || y < 0 || x >= layout.cols || y >= layout.rows) return null;
    return [x, y];
  }

  /**
   * Folded sheets are picked by their anchor tile; unfolded sheets by either
   * tile of their footprint. Folded tops win over overlapping flat sheets.
   */
  _sheetAt(clientX, clientY) {
    const snapshot = this._snapshot;
    const level = snapshot?.level;
    if (!level || snapshot.status !== 'playing') return -1;
    const cell = this._cellAt(clientX, clientY);
    if (!cell) return -1;
    const cx = cell[0];
    const cy = cell[1];
    const sheets = level.sheets;
    const folded = snapshot.folded;

    for (let i = sheets.length - 1; i >= 0; i--) {
      const s = sheets[i];
      if (folded[i] && s.anchor[0] === cx && s.anchor[1] === cy) return i;
    }
    // Unfolded sheets: a sheet is picked by its own anchor cell first, so
    // overlapping flaps can never steal a neighbour's anchor. Flap cells are
    // only consulted when no unfolded anchor was clicked.
    for (let i = sheets.length - 1; i >= 0; i--) {
      const s = sheets[i];
      if (!folded[i] && s.anchor[0] === cx && s.anchor[1] === cy) return i;
    }
    for (let i = sheets.length - 1; i >= 0; i--) {
      const s = sheets[i];
      if (folded[i]) continue;
      if (s.anchor[0] + s.flapOffset[0] === cx && s.anchor[1] + s.flapOffset[1] === cy) return i;
    }
    return -1;
  }

  _onPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const index = this._sheetAt(event.clientX, event.clientY);
    if (index < 0) return;
    event.preventDefault();
    this._drag = {
      pointerId: event.pointerId,
      sheetIndex: index,
      startX: event.clientX,
      startY: event.clientY,
      fired: false,
    };
    try {
      this._canvas.setPointerCapture(event.pointerId);
    } catch { /* older browsers / synthetic events */ }
    this._canvas.style.cursor = 'grabbing';
  }

  _onPointerMove(event) {
    const drag = this._drag;
    if (!drag) {
      // Hover affordance on desktop.
      if (event.pointerType === 'mouse') {
        this._canvas.style.cursor = this._sheetAt(event.clientX, event.clientY) >= 0 ? 'pointer' : 'default';
      }
      return;
    }
    if (event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    const dist = Math.hypot(dx, dy);
    if (!drag.fired && dist >= 18) {
      drag.fired = true;
      this._emitFold(drag.sheetIndex);
      this._canvas.style.cursor = 'pointer';
    }
  }

  _onPointerUp(event) {
    const drag = this._drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    this._drag = null;
    try {
      this._canvas.releasePointerCapture(event.pointerId);
    } catch { /* already released */ }
    if (!drag.fired) {
      // A tap anywhere on the paper (anchor or flap) toggles it.
      const dist = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
      if (dist < 22) this._emitFold(drag.sheetIndex);
    }
    this._canvas.style.cursor = event.pointerType === 'mouse'
      ? (this._sheetAt(event.clientX, event.clientY) >= 0 ? 'pointer' : 'default')
      : 'default';
  }

  _onPointerCancel(event) {
    if (this._drag && event.pointerId === this._drag.pointerId) {
      this._drag = null;
      this._canvas.style.cursor = 'default';
    }
  }

  _emitFold(sheetIndex) {
    this._bus.emit(EVENTS.SHEET_FOLD_REQUESTED, { sheetIndex, source: 'board' });
  }

  dispose() {
    for (const off of this._unsubscribers) off();
    const c = this._canvas;
    c.removeEventListener('pointerdown', this._onPointerDown);
    c.removeEventListener('pointermove', this._onPointerMove);
    c.removeEventListener('pointerup', this._onPointerUp);
    c.removeEventListener('pointercancel', this._onPointerCancel);
  }
}
