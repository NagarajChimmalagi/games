import { EVENTS } from './events.js';

export const SAVE_VERSION = 1;
export const SUN_DROP_BASE_REWARD = 25;
export const SUN_DROP_THREE_STAR_BONUS = 5;
export const MAX_UNLOCKED_LEVEL = 999;

/**
 * Stars are awarded for efficient folding:
 *   3★ ≤ parMoves, 2★ ≤ parMoves + 2, otherwise 1★.
 */
export function starsForMoves(moves, parMoves) {
  if (moves <= parMoves) return 3;
  if (moves <= parMoves + 2) return 2;
  return 1;
}

export function createDefaultPersistent() {
  return {
    version: SAVE_VERSION,
    sunDrops: 0,
    highestUnlocked: 1,
    levels: {},
    storybook: [],
    muted: false,
    daily: { date: null, completed: false, stars: 0, bestMoves: null },
    theme: null,
  };
}

function toNonNegativeInt(value, fallback) {
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

/**
 * Accept only well-formed persistent data. This makes corrupt localStorage,
 * old versions and hostile cloud payloads harmless.
 */
export function sanitizePersistent(raw) {
  const clean = createDefaultPersistent();
  if (!raw || typeof raw !== 'object') return clean;

  clean.sunDrops = Math.min(9999999, toNonNegativeInt(raw.sunDrops, 0));
  clean.highestUnlocked = Math.max(1, Math.min(MAX_UNLOCKED_LEVEL, toNonNegativeInt(raw.highestUnlocked, 1)));
  clean.muted = raw.muted === true;
  clean.theme = typeof raw.theme === 'string' && raw.theme.length > 0 ? raw.theme : null;

  const dailyRaw = raw.daily && typeof raw.daily === 'object' ? raw.daily : null;
  if (dailyRaw) {
    clean.daily = {
      date: typeof dailyRaw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dailyRaw.date) ? dailyRaw.date : null,
      completed: dailyRaw.completed === true,
      stars: Math.max(0, Math.min(3, toNonNegativeInt(dailyRaw.stars, 0))),
      bestMoves: dailyRaw.bestMoves === null || dailyRaw.bestMoves === undefined
        ? null
        : Math.max(0, toNonNegativeInt(dailyRaw.bestMoves, 0)),
    };
  }

  if (Array.isArray(raw.storybook)) {
    const seen = new Set();
    for (const id of raw.storybook) {
      if (typeof id === 'string' && !seen.has(id)) {
        seen.add(id);
        clean.storybook.push(id);
      }
    }
  }

  if (raw.levels && typeof raw.levels === 'object') {
    for (const key of Object.keys(raw.levels)) {
      const n = Number(key);
      if (!Number.isInteger(n) || n < 1 || n > MAX_UNLOCKED_LEVEL) continue;
      const rec = raw.levels[key];
      if (!rec || typeof rec !== 'object') continue;
      clean.levels[String(n)] = {
        completed: rec.completed === true,
        stars: Math.max(0, Math.min(3, toNonNegativeInt(rec.stars, 0))),
        bestMoves: rec.bestMoves === null || rec.bestMoves === undefined
          ? null
          : Math.max(0, toNonNegativeInt(rec.bestMoves, 0)),
        plays: toNonNegativeInt(rec.plays, 0),
      };
    }
  }
  return clean;
}

function copyRecord(rec) {
  return { completed: rec.completed, stars: rec.stars, bestMoves: rec.bestMoves, plays: rec.plays };
}

/**
 * Single source of truth for both persistent progression and the current run.
 * It never touches the DOM, Canvas, AudioContext, or network. Every mutation
 * replaces the snapshot with a new frozen object and publishes via EventBus.
 */
export class GameStateStore {
  /**
   * @param {import('./EventBus.js').EventBus} bus
   * @param {object|null} initialPersistent
   */
  constructor(bus, initialPersistent = null) {
    this._bus = bus;
    this._persistent = sanitizePersistent(initialPersistent);
    /** Increments only when persistent data changes. */
    this._revision = 0;

    this._snapshot = null;
    this._rebuildSnapshot({
      levelNumber: 1,
      level: null,
      status: 'idle',
      folded: [],
      moves: 0,
      hint: null,
      reward: null,
    });
  }

  // ── Read side ────────────────────────────────────────────────────────────

  getSnapshot() {
    return this._snapshot;
  }

  getPersistent() {
    const p = this._persistent;
    const levels = {};
    for (const key of Object.keys(p.levels)) levels[key] = copyRecord(p.levels[key]);
    return {
      version: SAVE_VERSION,
      sunDrops: p.sunDrops,
      highestUnlocked: p.highestUnlocked,
      levels,
      storybook: p.storybook.slice(),
      muted: p.muted,
      daily: { ...(p.daily || { date: null, completed: false, stars: 0, bestMoves: null }) },
      theme: typeof p.theme === 'string' ? p.theme : null,
    };
  }

  getPersistentRevision() {
    return this._revision;
  }

  // ── Level lifecycle ──────────────────────────────────────────────────────

  /**
   * Load a declarative level (handcrafted or generated) and reset run state.
   * @param {object} level
   */
  startLevel(level) {
    const folded = level.sheets.map((sheet) => sheet.initialFolded === true);
    this._run = {
      levelNumber: level.id,
      level,
      status: 'playing',
      folded,
      moves: 0,
      hint: null,
      reward: null,
    };
    this._rebuildSnapshot();
    this._bus.emit(EVENTS.STATE_UPDATED, this._snapshot);
    this._bus.emit(EVENTS.LEVEL_LOADED, this._snapshot);
    return this._snapshot;
  }

  /**
   * Toggle one sheet. Rule checking (overlap guard) happens upstream through
   * canFoldSheet(); this method is the atomic state transition only.
   * @param {number} sheetIndex
   */
  foldSheet(sheetIndex) {
    const run = this._run;
    if (!run || run.status !== 'playing') return false;
    if (!Number.isInteger(sheetIndex) || sheetIndex < 0 || sheetIndex >= run.folded.length) return false;

    const wasFolded = run.folded[sheetIndex];
    const nextFolded = run.folded.slice();
    nextFolded[sheetIndex] = !wasFolded;

    run.folded = nextFolded;
    run.moves += 1;
    run.hint = null;
    this._rebuildSnapshot();
    this._bus.emit(EVENTS.STATE_UPDATED, this._snapshot);
    const sheet = run.level.sheets[sheetIndex];
    this._bus.emit(wasFolded ? EVENTS.SHEET_UNFOLDED : EVENTS.SHEET_FOLDED, {
      sheetIndex,
      sheet,
      snapshot: this._snapshot,
    });
    return true;
  }

  /**
   * Finish the current level exactly once. Awards Sun Drops immediately,
   * records stars/best moves, and unlocks the next level (including 16+).
   * @param {object} raycast winning RaycastResult
   */
  completeLevel(raycast) {
    const run = this._run;
    if (!run || run.status !== 'playing') return null;

    const moves = run.moves;
    const stars = starsForMoves(moves, run.level.parMoves);
    const levelNumber = run.levelNumber;
    const key = String(levelNumber);
    const prior = this._persistent.levels[key];
    const firstClear = !(prior?.completed === true);
    const newThreeStar = stars === 3 && !((prior?.stars ?? 0) >= 3);
    const starBonus = newThreeStar ? SUN_DROP_THREE_STAR_BONUS : 0;
    const base = firstClear ? SUN_DROP_BASE_REWARD : 0;
    const earned = base + starBonus;

    run.status = 'won';
    this._persistent.levels[key] = {
      completed: true,
      stars: Math.max(prior?.stars ?? 0, stars),
      bestMoves: prior?.bestMoves === null || prior?.bestMoves === undefined
        ? moves
        : Math.min(prior.bestMoves, moves),
      plays: (prior?.plays ?? 0) + 1,
    };
    this._persistent.sunDrops = Math.min(9999999, this._persistent.sunDrops + earned);
    this._persistent.highestUnlocked = Math.max(
      this._persistent.highestUnlocked,
      Math.min(MAX_UNLOCKED_LEVEL, levelNumber + 1),
    );
    this._revision += 1;

    run.reward = {
      levelNumber,
      stars,
      moves,
      parMoves: run.level.parMoves,
      base,
      starBonus,
      earned,
      total: earned,
      doubled: false,
      firstClear,
      replay: !firstClear,
    };
    this._rebuildSnapshot();
    this._bus.emit(EVENTS.STATE_UPDATED, this._snapshot);
    this._bus.emit(EVENTS.LEVEL_COMPLETED, {
      snapshot: this._snapshot,
      reward: { ...run.reward },
      raycast,
    });
    this._emitSaveRequested();
    return run.reward;
  }

  /**
   * Rewarded-ad bonus: doubles the Sun Drops of the win currently on screen.
   * Idempotent - calling it twice can never pay twice.
   * @returns {boolean} true when the reward was doubled
   */
  applyDoubleReward() {
    const run = this._run;
    if (!run || run.status !== 'won' || !run.reward || run.reward.doubled) return false;

    const extra = run.reward.earned;
    run.reward.total = run.reward.earned * 2;
    run.reward.doubled = true;
    this._persistent.sunDrops = Math.min(9999999, this._persistent.sunDrops + extra);
    this._revision += 1;
    this._rebuildSnapshot();
    this._bus.emit(EVENTS.STATE_UPDATED, this._snapshot);
    this._bus.emit(EVENTS.REWARD_DOUBLED, {
      snapshot: this._snapshot,
      reward: { ...run.reward },
    });
    this._emitSaveRequested();
    return true;
  }

  // ── Hints ────────────────────────────────────────────────────────────────

  /**
   * @param {number} sheetIndex
   * @param {'hand'|'firefly'} kind
   */
  setHint(sheetIndex, kind) {
    const run = this._run;
    if (!run || run.status !== 'playing') return false;
    if (kind !== 'hand' && kind !== 'firefly') return false;
    if (!Number.isInteger(sheetIndex) || sheetIndex < 0 || sheetIndex >= run.level.sheets.length) return false;
    run.hint = { sheetIndex, kind };
    this._rebuildSnapshot();
    this._bus.emit(EVENTS.STATE_UPDATED, this._snapshot);
    this._bus.emit(EVENTS.HINT_CHANGED, run.hint);
    return true;
  }

  clearHint() {
    const run = this._run;
    if (!run || !run.hint) return;
    run.hint = null;
    this._rebuildSnapshot();
    this._bus.emit(EVENTS.STATE_UPDATED, this._snapshot);
    this._bus.emit(EVENTS.HINT_CHANGED, null);
  }

  // ── Meta progression ─────────────────────────────────────────────────────

  toggleMute() {
    this._persistent.muted = !this._persistent.muted;
    this._revision += 1;
    this._rebuildSnapshot();
    this._bus.emit(EVENTS.STATE_UPDATED, this._snapshot);
    this._bus.emit(EVENTS.AUDIO_MUTE_CHANGED, this._persistent.muted);
    this._emitSaveRequested();
    return this._persistent.muted;
  }

  setTheme(themeId) {
    const next = (typeof themeId === 'string' && themeId.length > 0) ? themeId : null;
    if (next && !this._persistent.storybook.includes(next)) return false;
    if (this._persistent.theme === next) return true;
    this._persistent.theme = next;
    this._revision += 1;
    this._rebuildSnapshot();
    this._bus.emit(EVENTS.STATE_UPDATED, this._snapshot);
    this._bus.emit(EVENTS.THEME_CHANGED, { theme: next });
    this._emitSaveRequested();
    return true;
  }

  markDailyCompleted(dateKey, stars = 1, bestMoves = null) {
    if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
    const d = this._persistent.daily || { date: null, completed: false, stars: 0, bestMoves: null };
    const firstToday = !(d.date === dateKey && d.completed);
    const next = {
      date: dateKey,
      completed: true,
      stars: Math.max(d.date === dateKey ? (d.stars || 0) : 0, Math.max(1, Math.min(3, Math.floor(Number(stars) || 1)))),
      bestMoves: (() => {
        const m = bestMoves === null || bestMoves === undefined ? null : Math.max(0, Math.floor(Number(bestMoves) || 0));
        if (m === null) return d.date === dateKey ? d.bestMoves : null;
        if (d.date === dateKey && d.bestMoves !== null) return Math.min(d.bestMoves, m);
        return m;
      })(),
    };
    this._persistent.daily = next;
    if (firstToday) this._persistent.sunDrops = Math.min(9999999, this._persistent.sunDrops + 25);
    this._revision += 1;
    this._rebuildSnapshot();
    this._bus.emit(EVENTS.STATE_UPDATED, this._snapshot);
    this._emitSaveRequested();
    return firstToday;
  }

  /**
   * Spend Sun Drops on a storybook landmark. Caller validates the price from
   * the catalog; the store enforces balance and uniqueness.
   * @param {string} id
   * @param {number} cost
   * @returns {'unlocked'|'insufficient'|'owned'|'invalid'}
   */
  unlockStorybookItem(id, cost) {
    if (typeof id !== 'string' || id.length === 0 || !Number.isFinite(cost) || cost < 0) return 'invalid';
    if (this._persistent.storybook.includes(id)) return 'owned';
    if (this._persistent.sunDrops < cost) return 'insufficient';
    this._persistent.sunDrops -= Math.floor(cost);
    this._persistent.storybook.push(id);
    this._revision += 1;
    this._rebuildSnapshot();
    this._bus.emit(EVENTS.STATE_UPDATED, this._snapshot);
    this._bus.emit(EVENTS.STORYBOOK_UNLOCKED, { id, snapshot: this._snapshot });
    this._emitSaveRequested();
    return 'unlocked';
  }

  /**
   * Replace persistent progress (cloud hydration). Never disturbs the active
   * board, so it is safe to call while Level 1 is already on screen.
   * @param {object} raw
   */
  hydratePersistent(raw) {
    this._persistent = sanitizePersistent(raw);
    this._revision += 1;
    this._rebuildSnapshot();
    this._bus.emit(EVENTS.STATE_UPDATED, this._snapshot);
    this._bus.emit(EVENTS.AUDIO_MUTE_CHANGED, this._persistent.muted);
    return this._snapshot;
  }

  // ── Internal ─────────────────────────────────────────────────────────────

  _emitSaveRequested() {
    this._bus.emit(EVENTS.SAVE_REQUESTED, this.getPersistent());
  }

  _rebuildSnapshot() {
    const run = this._run ?? {
      levelNumber: 1, level: null, status: 'idle', folded: [], moves: 0, hint: null, reward: null,
    };
    const p = this._persistent;
    this._snapshot = Object.freeze({
      levelNumber: run.levelNumber,
      level: run.level,
      status: run.status,
      folded: Object.freeze(run.folded.slice()),
      moves: run.moves,
      hint: run.hint ? Object.freeze({ sheetIndex: run.hint.sheetIndex, kind: run.hint.kind }) : null,
      reward: run.reward ? Object.freeze({ ...run.reward }) : null,
      sunDrops: p.sunDrops,
      highestUnlocked: p.highestUnlocked,
      levels: p.levels,
      storybook: p.storybook,
      muted: p.muted,
      theme: p.theme ?? null,
      daily: p.daily ? { ...p.daily } : { date: null, completed: false, stars: 0, bestMoves: null },
      revision: this._revision,
    });
  }
}
