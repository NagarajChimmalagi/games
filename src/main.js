import { EVENTS } from './core/events.js';
import { EventBus } from './core/EventBus.js';
import { GameStateStore, createDefaultPersistent, sanitizePersistent } from './core/GameStateStore.js';
import { CAMPAIGN_LEVEL_COUNT, getCatalogLevel } from './data/LevelCatalog.js';
import { STORYBOOK_BY_ID } from './data/StorybookCatalog.js';
import { computeLightPaths, canFoldSheet } from './engine/RaycasterEngine.js';
import { generateProceduralLevel, tierForLevelNumber, findHint } from './engine/LevelSolver.js';
import { PlatformBridge } from './services/PlatformBridge.js';
import { SynthAudioEngine } from './audio/SynthAudioEngine.js';
import { CanvasRenderer } from './render/CanvasRenderer.js';
import { StorybookRenderer } from './render/StorybookRenderer.js';
import { InputController } from './input/InputController.js';
import { UiController } from './ui/UiController.js';

/**
 * Composition root - the only module that wires systems together.
 *
 *   InputController ──SHEET_FOLD_REQUESTED──▶ (here: canFoldSheet)
 *        └▶ GameStateStore.foldSheet ──▶ computeLightPaths ──▶ RAYCAST_UPDATED
 *        └▶ LANTERN_IGNITED / HAZARD_TOUCHED ──▶ audio, particles
 *        └▶ win? GameStateStore.completeLevel ──▶ LEVEL_COMPLETED ──▶ victory UI
 *   UI ──HINT_REQUESTED / REWARD_REQUESTED / NEXT_LEVEL_REQUESTED──▶ PlatformBridge ads
 *   PlatformBridge ──AD_REWARD_GRANTED──▶ GameStateStore (hint / double reward)
 *
 * Every other module talks only through the EventBus.
 */
function boot() {
  const bus = new EventBus();
  const bridge = new PlatformBridge(bus, {});

  // Instant first paint from the localStorage mirror; cloud hydration may follow.
  const localRaw = bridge.readLocalSync();
  const store = new GameStateStore(bus, localRaw ?? createDefaultPersistent());

  const audio = new SynthAudioEngine(bus, { muted: store.getPersistent().muted });

  const stage = document.getElementById('stage');
  const storyCanvas = document.getElementById('storybook-canvas');

  const renderer = new CanvasRenderer(bus, stage);
  const storybook = new StorybookRenderer(bus, storyCanvas);
  const input = new InputController(bus, stage);
  const ui = new UiController(bus, {});

  const context = { bus, bridge, store, audio, renderer, storybook, input, ui };
  void audio;

  // ── Local orchestration state ───────────────────────────────────────────
  let currentLevelNumber = 1;
  let prevLit = [];
  let prevHazards = [];
  let adBusy = false; // a rewarded / midgame ad flow is in flight
  let transitionBusy = false; // Next Level (possibly through a midgame ad) is in flight
  let dailyMode = null; // { key, alreadyCompleted } when playing daily challenge

  const playingSnapshot = () => {
    const snap = store.getSnapshot();
    return snap && snap.status === 'playing' ? snap : null;
  };

  function resolveLevel(levelNumber) {
    if (levelNumber <= CAMPAIGN_LEVEL_COUNT) return getCatalogLevel(levelNumber);
    return generateProceduralLevel(tierForLevelNumber(levelNumber), levelNumber, 0);
  }

  function signalRaycast(level, raycast) {
    const lit = raycast.lanternsLit || [];
    for (let i = 0; i < lit.length; i++) {
      if (lit[i] === true && prevLit[i] !== true) {
        bus.emit(EVENTS.LANTERN_IGNITED, { index: i, color: level.lanterns[i]?.requiredColor });
      }
    }
    const hit = raycast.hazardsHit || [];
    for (let i = 0; i < hit.length; i++) {
      if (hit[i] === true && prevHazards[i] !== true) {
        bus.emit(EVENTS.HAZARD_TOUCHED, { index: i });
      }
    }
    prevLit = lit.slice();
    prevHazards = hit.slice();
  }

  function dailyDateKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function totalStarsFromSnap(snap) {
    const levels = snap?.levels || {};
    let total = 0;
    for (const k of Object.keys(levels)) {
      const r = levels[k];
      if (r && r.completed) total += Math.max(1, Math.min(3, Number(r.stars) || 1));
    }
    return total;
  }

  function starGateForLevel(n) {
    if (n <= 15) return 0;
    if (n <= 20) return 30 + (n - 16) * 3; // 30,33,36,39,42
    return 45; // endless 21+
  }

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function loadDailyChallenge() {
    const key = dailyDateKey();
    const snap = store.getSnapshot();
    const daily = snap.daily || {};
    const done = daily.date === key && daily.completed === true;
    const seed = hashString('daily-' + key);
    let level;
    try {
      level = generateProceduralLevel(4, 9000, seed);
      level = { ...level, id: 9000, title: 'Daily Challenge', parMoves: Math.max(3, level.parMoves), dailyKey: key };
    } catch (error) {
      console.error('[ShadowFold] Daily challenge generation failed', error);
      bus.emit(EVENTS.TOAST, { message: 'Could not fold today\'s challenge. Try again in a moment.', tone: 'error' });
      return false;
    }
    dailyMode = { key, alreadyCompleted: done };
    return loadLevelObject(level, 9000);
  }

  function loadLevelObject(level, levelNumber) {
    currentLevelNumber = levelNumber;
    prevLit = [];
    prevHazards = [];
    store.startLevel(level);
    const snapshot = store.getSnapshot();
    const raycast = computeLightPaths(level, snapshot.folded);
    bus.emit(EVENTS.RAYCAST_UPDATED, { raycast, snapshot });
    signalRaycast(level, raycast);
    if (level.id === 1) store.setHint(0, 'hand');
    return true;
  }

  function loadLevel(levelNumber) {
    dailyMode = null;
    let level;
    try {
      level = resolveLevel(levelNumber);
    } catch (error) {
      console.error('[ShadowFold] Could not create level', levelNumber, error);
      bus.emit(EVENTS.TOAST, { message: 'That room could not be unfolded. Try the next one!', tone: 'error' });
      return false;
    }
    if (!level) return false;
    return loadLevelObject(level, levelNumber);
  }

  // ── Board: fold intent → rules → state → light ──────────────────────────

  bus.on(EVENTS.SHEET_FOLD_REQUESTED, (payload = {}) => {
    if (adBusy || transitionBusy) return;
    const snap = playingSnapshot();
    if (!snap || !snap.level) return;
    const level = snap.level;
    const { sheetIndex } = payload;
    if (!Number.isInteger(sheetIndex) || sheetIndex < 0 || sheetIndex >= level.sheets.length) return;

    if (!canFoldSheet(level, snap.folded, sheetIndex)) {
      bus.emit(EVENTS.SHEET_FOLD_REJECTED, { sheetIndex, reason: 'overlap' });
      return;
    }
    if (!store.foldSheet(sheetIndex)) return;

    const after = store.getSnapshot();
    const raycast = computeLightPaths(after.level, after.folded);
    bus.emit(EVENTS.RAYCAST_UPDATED, { raycast, snapshot: after });
    signalRaycast(after.level, raycast);

    if (raycast.win) {
      const reward = store.completeLevel(raycast);
      if (reward && dailyMode && dailyMode.key) {
        const first = store.markDailyCompleted(dailyMode.key, reward.stars, reward.moves);
        if (first) bus.emit(EVENTS.TOAST, { message: 'Daily Challenge cleared! +25 bonus Sun Drops.', tone: 'reward' });
        else bus.emit(EVENTS.TOAST, { message: 'Daily Challenge cleared again. Come back tomorrow for a new room.', tone: 'info' });
      }
    }
  });

  // ── Telemetry hooks ─────────────────────────────────────────────────────

  bus.on(EVENTS.LEVEL_LOADED, () => {
    bridge.trackGameplay(true);
  });

  bus.on(EVENTS.LEVEL_COMPLETED, () => {
    bridge.trackGameplay(false);
  });

  // ── Navigation ──────────────────────────────────────────────────────────

  bus.on(EVENTS.LEVEL_RESTART_REQUESTED, () => {
    if (adBusy || transitionBusy) return;
    loadLevel(currentLevelNumber);
  });

  bus.on(EVENTS.REPLAY_REQUESTED, () => {
    if (adBusy || transitionBusy) return;
    loadLevel(currentLevelNumber);
  });

  bus.on(EVENTS.LEVEL_REQUESTED, (payload = {}) => {
    if (adBusy || transitionBusy) return;
    if (payload?.daily === true) {
      loadDailyChallenge();
      return;
    }
    const levelNumber = Number(payload.levelNumber);
    if (!Number.isInteger(levelNumber) || levelNumber < 1) return;
    const snap = store.getSnapshot();
    if (levelNumber > snap.highestUnlocked) {
      bus.emit(EVENTS.PROGRESS_REJECTED, { levelNumber });
      bus.emit(EVENTS.TOAST, { message: 'Win the earlier rooms to unlock Level ' + levelNumber + '.', tone: 'warn' });
      return;
    }
    const stars = totalStarsFromSnap(snap);
    const need = starGateForLevel(levelNumber);
    if (stars < need) {
      bus.emit(EVENTS.PROGRESS_REJECTED, { levelNumber, stars, need });
      bus.emit(EVENTS.TOAST, { message: 'Need ' + need + ' stars to unlock this room (' + stars + '/' + need + '). Replay levels for 3-star clears.', tone: 'warn' });
      return;
    }
    loadLevel(levelNumber);
  });

  bus.on(EVENTS.NEXT_LEVEL_REQUESTED, async () => {
    if (adBusy || transitionBusy) return;
    const snap = store.getSnapshot();
    if (!snap || snap.status !== 'won') return;
    const won = snap.levelNumber;
    if (won === 9000) {
      const resume = firstPlayableFrom(snap.highestUnlocked);
      loadLevel(resume);
      return;
    }
    const next = won + 1;
    const stars = totalStarsFromSnap(snap);
    const need = starGateForLevel(next);
    if (stars < need) {
      bus.emit(EVENTS.TOAST, { message: 'Need ' + need + ' stars to unlock the next room (' + stars + '/' + need + '). Replay earlier rooms for 3-star clears.', tone: 'warn' });
      return;
    }

    transitionBusy = true;
    try {
      // Interstitial-style midgame ad after every third room's Next Level.
      // Whether it fills, fails or is blocked, the next room always opens.
      if (won % 3 === 0) {
        adBusy = true;
        try {
          await bridge.showMidgameAd();
        } finally {
          adBusy = false;
        }
      }
      loadLevel(next);
    } finally {
      transitionBusy = false;
    }
  });

  // ── Rewarded ads: Firefly Hint + Double Sun Drops ───────────────────────

  bus.on(EVENTS.HINT_REQUESTED, async () => {
    if (adBusy) return;
    const snap = playingSnapshot();
    if (!snap || !snap.level) return;
    const level = snap.level;

    if (snap.hint) {
      bus.emit(EVENTS.TOAST, {
        message: snap.hint.kind === 'hand'
          ? 'Tap the pulsing paper sheet to fold it.'
          : 'Follow the firefly - it circles the sheet to fold next.',
        tone: 'info',
      });
      return;
    }
    if (level.id === 1) {
      store.setHint(0, 'hand');
      return;
    }
    if (bridge.adblockDetected) {
      bus.emit(EVENTS.TOAST, {
        message: 'Firefly hints need ads, which seem to be blocked here. Every room is solvable without them!',
        tone: 'info',
      });
      return;
    }

    adBusy = true;
    try {
      await bridge.requestRewardedAd('fireflyHint');
    } finally {
      adBusy = false;
    }
  });

  bus.on(EVENTS.REWARD_REQUESTED, async () => {
    if (adBusy || transitionBusy) return;
    const snap = store.getSnapshot();
    if (!snap || snap.status !== 'won' || !snap.reward || snap.reward.doubled) return;
    if (bridge.adblockDetected) {
      bus.emit(EVENTS.TOAST, {
        message: 'Ads are blocked here, so the doubling bonus isn’t available - your Sun Drops are safe.',
        tone: 'info',
      });
      return;
    }
    adBusy = true;
    try {
      await bridge.requestRewardedAd('doubleSunDrops');
    } finally {
      adBusy = false;
    }
  });

  // Only emitted after a clean `adFinished`. Everything else fails without reward.
  bus.on(EVENTS.AD_REWARD_GRANTED, (payload = {}) => {
    const rewardType = payload.rewardType;
    if (rewardType === 'fireflyHint') {
      const snap = playingSnapshot();
      if (!snap || !snap.level) return;
      const path = findHint(snap.level, snap.folded, { maxDepth: 12, maxStates: 12000 });
      if (path && path.length > 0) {
        store.setHint(path[0], 'firefly');
      } else {
        bus.emit(EVENTS.TOAST, {
          message: 'No fold from here can light the rest - try Restart for a fresh route.',
          tone: 'warn',
        });
      }
    } else if (rewardType === 'doubleSunDrops') {
      // Idempotent: grants the bonus once, only for the win on screen.
      store.applyDoubleReward();
    }
  });

  // ── Storybook ───────────────────────────────────────────────────────────

  bus.on(EVENTS.THEME_SELECTED, (payload = {}) => {
    const id = payload?.id ?? null;
    const current = store.getSnapshot().theme;
    const next = (current && current === id) ? null : id;
    if (!store.setTheme(next)) {
      bus.emit(EVENTS.TOAST, { message: 'Unlock this storybook first to use its theme.', tone: 'warn' });
      return;
    }
    bus.emit(EVENTS.TOAST, { message: next ? 'Theme applied.' : 'Back to default theme.', tone: 'info' });
  });

  bus.on(EVENTS.STORYBOOK_UNLOCK_REQUESTED, (payload = {}) => {
    const item = STORYBOOK_BY_ID[payload.id];
    if (!item) return;
    const result = store.unlockStorybookItem(item.id, item.cost);
    if (result === 'unlocked') {
      bus.emit(EVENTS.TOAST, { message: item.name + ' unfolded! Look at the pop-up scene above - it’s there now.', tone: 'reward' });
      return;
    }
    let message = 'That landmark could not be unfolded.';
    if (result === 'insufficient') {
      const need = item.cost - store.getSnapshot().sunDrops;
      message = 'Need ' + need + ' more Sun Drops to unfold ' + item.name + '.';
    } else if (result === 'owned') {
      message = item.name + ' is already unfolded in the scene above.';
    }
    bus.emit(EVENTS.TOAST, { message, tone: result === 'insufficient' ? 'warn' : 'info' });
  });

  // ── Player sound preference ─────────────────────────────────────────────

  bus.on(EVENTS.AUDIO_MUTE_TOGGLED, () => {
    if (bridge.portalMuteLocked) return; // forced by URL or the CrazyGames mute setting
    store.toggleMute();
  });

  // ── Viewport input isolation ────────────────────────────────────────────

  installInputGuards(window, document);

  // Apply saved theme on boot.
  if (store.getSnapshot().theme) {
    bus.emit(EVENTS.THEME_CHANGED, { theme: store.getSnapshot().theme });
  }

  // ── Go! Resume at the furthest unlocked playable room ──

  function firstPlayableFrom(target) {
    const snap = store.getSnapshot();
    const stars = totalStarsFromSnap(snap);
    let n = Math.max(1, Math.floor(Number(target) || 1));
    while (n > 1 && stars < starGateForLevel(n)) n -= 1;
    return n;
  }

  const startLevelNumber = firstPlayableFrom(store.getSnapshot().highestUnlocked);
  if (!loadLevel(startLevelNumber)) loadLevel(1);

  // SDK handshake, ad-block probe and cloud hydration happen behind gameplay.
  bridge.init()
    .then(async () => {
      if (bridge.mode !== 'sdk') return;
      const remoteRaw = await bridge.loadRemoteProgress();
      if (!remoteRaw) {
        // First session in the cloud: seed it with the local mirror.
        bus.emit(EVENTS.SAVE_REQUESTED, store.getPersistent());
        return;
      }
      const remote = sanitizePersistent(remoteRaw);
      const local = store.getPersistent();
      const remoteRooms = Object.keys(remote.levels).length;
      const localRooms = Object.keys(local.levels).length;
      const remoteBetter = remote.sunDrops > local.sunDrops
        || remote.highestUnlocked > local.highestUnlocked
        || (remote.sunDrops === local.sunDrops && remoteRooms > localRooms)
        || (remote.sunDrops === local.sunDrops && remoteRooms === localRooms && remote.storybook.length > local.storybook.length);
      if (remoteBetter) store.hydratePersistent(remote);
      // Mirror the winning merge (remote or local) back to storage + cloud.
      bus.emit(EVENTS.SAVE_REQUESTED, store.getPersistent());
    })
    .catch((error) => {
      console.warn('[ShadowFold] Platform init failed; local saves stay active.', error);
    });

  // Optional teardown hook for hosts that embed the game in an iframe.
  window.addEventListener('pagehide', () => {
    void bridge.flushSave();
  }, { once: true });
  void context;
}

/**
 * Keep keyboard and wheel input inside the game:
 *  - Arrow keys and Space never scroll the host page.
 *  - The mouse wheel never scrolls the page behind the board, while modals
 *    keep their own wheel scrolling.
 *  - Pinch-zoom gestures and the canvas context menu are suppressed.
 */
function installInputGuards(win, doc) {
  win.addEventListener('keydown', (event) => {
    const key = event.key;
    const isArrow = key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight';
    const isSpace = key === ' ' || key === 'Spacebar' || event.code === 'Space';
    if (!isArrow && !isSpace) return;
    if (isSpace) {
      // Let keyboard users activate the focused button with Space.
      const target = event.target;
      const tag = target && target.tagName;
      if (tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
    }
    event.preventDefault();
  }, { passive: false });

  win.addEventListener('wheel', (event) => {
    const target = event.target;
    if (target && typeof target.closest === 'function' && target.closest('.modal')) return;
    event.preventDefault();
  }, { passive: false });

  win.addEventListener('gesturestart', (event) => event.preventDefault());
  win.addEventListener('gesturechange', (event) => event.preventDefault());
  doc.addEventListener('contextmenu', (event) => {
    if (event.target && event.target.id === 'stage') event.preventDefault();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
