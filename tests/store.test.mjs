import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus.js';
import { EVENTS } from '../src/core/events.js';
import {
  GameStateStore, starsForMoves, createDefaultPersistent, sanitizePersistent,
  SUN_DROP_BASE_REWARD, SUN_DROP_THREE_STAR_BONUS, SAVE_VERSION,
} from '../src/core/GameStateStore.js';
import { LEVEL_CATALOG, cloneLevel } from '../src/data/LevelCatalog.js';
import { computeLightPaths } from '../src/engine/RaycasterEngine.js';
import { solveLevel } from '../src/engine/LevelSolver.js';

function fresh() {
  const bus = new EventBus();
  const store = new GameStateStore(bus, null);
  return { bus, store };
}

test('stars: 3★ at par, 2★ within two extra moves, else 1★', () => {
  assert.equal(starsForMoves(3, 3), 3);
  assert.equal(starsForMoves(4, 3), 2);
  assert.equal(starsForMoves(5, 3), 2);
  assert.equal(starsForMoves(6, 3), 1);
  assert.equal(starsForMoves(1, 1), 3);
});

test('default persistent save is clean and versioned', () => {
  const p = createDefaultPersistent();
  assert.deepEqual(p, { version: SAVE_VERSION, sunDrops: 0, highestUnlocked: 1, levels: {}, storybook: [], muted: false, daily: { date: null, completed: false, stars: 0, bestMoves: null }, theme: null });
  const { store } = fresh();
  assert.equal(store.getSnapshot().status, 'idle');
  assert.equal(store.getPersistent().highestUnlocked, 1);
  assert.equal(store.getPersistentRevision(), 0);
});

test('sanitizePersistent repairs hostile or corrupt saves', () => {
  assert.deepEqual(sanitizePersistent('garbage'), createDefaultPersistent());
  assert.deepEqual(sanitizePersistent(null), createDefaultPersistent());
  const clean = sanitizePersistent({
    version: 99,
    sunDrops: -500,
    highestUnlocked: 99999,
    levels: {
      0: { completed: true },
      2: { completed: true, stars: 77, bestMoves: -3, plays: 'x' },
      abc: { completed: true },
      4: { completed: 'yes', stars: 4 },
      '-1': { completed: true },
    },
    storybook: ['forest-fox', 'forest-fox', 42, null, 'temple-bell'],
    muted: 'true',
  });
  assert.equal(clean.version, SAVE_VERSION);
  assert.equal(clean.sunDrops, 0);
  assert.equal(clean.highestUnlocked, 999);
  assert.equal(clean.muted, false);
  assert.deepEqual(Object.keys(clean.levels).sort(), ['2', '4']);
  assert.deepEqual(clean.levels['2'], { completed: true, stars: 3, bestMoves: 0, plays: 0 });
  assert.deepEqual(clean.levels['4'], { completed: false, stars: 3, bestMoves: null, plays: 0 });
  assert.deepEqual(clean.storybook, ['forest-fox', 'temple-bell']);
});

test('startLevel resets the run but keeps persistent progress', () => {
  const { bus, store } = fresh();
  const loaded = [];
  bus.on(EVENTS.LEVEL_LOADED, (snap) => loaded.push(snap));
  store.startLevel(LEVEL_CATALOG[0]);
  store.foldSheet(0);
  store.startLevel(LEVEL_CATALOG[1]);
  const snap = store.getSnapshot();
  assert.equal(snap.levelNumber, 2);
  assert.equal(snap.status, 'playing');
  assert.equal(snap.moves, 0);
  assert.deepEqual(snap.folded, [false, false]);
  assert.equal(snap.hint, null);
  assert.equal(snap.reward, null);
  assert.equal(loaded.length, 2);
  assert.notEqual(loaded[0], loaded[1]);
});

test('foldSheet toggles, counts every toggle as a move, clears the hint, and ignores bad input', () => {
  const { bus, store } = fresh();
  const events = [];
  bus.on(EVENTS.SHEET_FOLDED, (p) => events.push(['folded', p.sheetIndex, p.sheet.id]));
  bus.on(EVENTS.SHEET_UNFOLDED, (p) => events.push(['unfolded', p.sheetIndex, p.sheet.id]));
  bus.on(EVENTS.STATE_UPDATED, (s) => events.push(['state', s.moves]));

  assert.equal(store.foldSheet(0), false, 'idle store ignores folds');
  store.startLevel(LEVEL_CATALOG[0]);
  store.setHint(0, 'hand');
  events.length = 0;

  assert.equal(store.foldSheet(0), true);
  let snap = store.getSnapshot();
  assert.deepEqual(snap.folded, [true]);
  assert.equal(snap.moves, 1);
  assert.equal(snap.hint, null);
  assert.equal(store.foldSheet(5), false);
  assert.equal(store.foldSheet(-1), false);
  assert.equal(store.foldSheet('0'), false);
  assert.equal(store.foldSheet(0), true);
  snap = store.getSnapshot();
  assert.deepEqual(snap.folded, [false]);
  assert.equal(snap.moves, 2);
  assert.deepEqual(events.map((e) => e[0]), ['state', 'folded', 'state', 'unfolded']);
  assert.equal(events[1][2], 'mirror-dawn');
});

test('completing at par awards 25 + 5 Sun Drops, 3★, and unlocks the next room', () => {
  const { bus, store } = fresh();
  const completed = [];
  const saves = [];
  bus.on(EVENTS.LEVEL_COMPLETED, (p) => completed.push(p));
  bus.on(EVENTS.SAVE_REQUESTED, (p) => saves.push(p));

  store.startLevel(LEVEL_CATALOG[0]);
  store.foldSheet(0);
  const raycast = computeLightPaths(LEVEL_CATALOG[0], store.getSnapshot().folded);
  assert.equal(raycast.win, true);
  const reward = store.completeLevel(raycast);

  assert.equal(reward.base, SUN_DROP_BASE_REWARD);
  assert.equal(reward.starBonus, SUN_DROP_THREE_STAR_BONUS);
  assert.equal(reward.earned, 30);
  assert.equal(reward.total, 30);
  assert.equal(reward.stars, 3);
  assert.equal(reward.doubled, false);
  assert.equal(completed.length, 1);
  assert.deepEqual(completed[0].reward, reward);
  assert.equal(saves.length, 1);

  const p = store.getPersistent();
  assert.equal(p.sunDrops, 30);
  assert.equal(p.highestUnlocked, 2);
  assert.deepEqual(p.levels['1'], { completed: true, stars: 3, bestMoves: 1, plays: 1 });

  // Completing twice is ignored (already won), and folds are locked after a win.
  assert.equal(store.completeLevel(raycast), null);
  assert.equal(store.foldSheet(0), false);
  assert.equal(store.getPersistent().sunDrops, 30);
});

test('sloppy wins earn fewer stars and no par bonus', () => {
  const { store } = fresh();
  store.startLevel(LEVEL_CATALOG[0]);
  store.foldSheet(0); // fold
  store.foldSheet(0); // unfold
  store.foldSheet(0); // fold → win at 3 moves, par 1
  const raycast = computeLightPaths(LEVEL_CATALOG[0], store.getSnapshot().folded);
  const reward = store.completeLevel(raycast);
  assert.equal(reward.moves, 3);
  assert.equal(reward.stars, 2, 'par 1 + 2 extra moves is still 2★');
  assert.equal(reward.starBonus, 0);
  assert.equal(reward.earned, 25);
  assert.equal(store.getPersistent().sunDrops, 25);
});

test('applyDoubleReward doubles once and is idempotent', () => {
  const { bus, store } = fresh();
  const doubled = [];
  bus.on(EVENTS.REWARD_DOUBLED, (p) => doubled.push(p));
  assert.equal(store.applyDoubleReward(), false, 'nothing to double before a win');

  store.startLevel(LEVEL_CATALOG[0]);
  store.foldSheet(0);
  store.completeLevel(computeLightPaths(LEVEL_CATALOG[0], store.getSnapshot().folded));
  assert.equal(store.applyDoubleReward(), true);
  assert.equal(store.applyDoubleReward(), false, 'second call must not pay again');
  assert.equal(doubled.length, 1);
  assert.equal(doubled[0].reward.total, 60);
  assert.equal(doubled[0].reward.doubled, true);
  assert.equal(store.getPersistent().sunDrops, 60);
  assert.equal(store.getSnapshot().sunDrops, 60);
  assert.equal(store.getSnapshot().reward.total, 60);

  // Starting the next room closes the reward window.
  store.startLevel(LEVEL_CATALOG[1]);
  assert.equal(store.applyDoubleReward(), false);
  assert.equal(store.getPersistent().sunDrops, 60);
});

test('best stars / best moves only ever improve, and plays accumulate', () => {
  const { store } = fresh();
  // Room 2 requires 2 folds; first win in 4 moves (2★), later replay in 2 (3★).
  store.startLevel(LEVEL_CATALOG[1]);
  store.foldSheet(0);
  store.foldSheet(0);
  store.foldSheet(1);
  store.foldSheet(0);
  let raycast = computeLightPaths(LEVEL_CATALOG[1], store.getSnapshot().folded);
  let reward = store.completeLevel(raycast);
  assert.equal(reward.stars, 2, '4 moves vs par 2 is 2★');
  assert.equal(store.getPersistent().levels['2'].bestMoves, 4);

  store.startLevel(LEVEL_CATALOG[1]);
  store.foldSheet(0);
  store.foldSheet(1);
  raycast = computeLightPaths(LEVEL_CATALOG[1], store.getSnapshot().folded);
  reward = store.completeLevel(raycast);
  assert.equal(reward.stars, 3);
  assert.deepEqual(store.getPersistent().levels['2'], { completed: true, stars: 3, bestMoves: 2, plays: 2 });

  // A worse replay keeps the 3★/2-move record.
  store.startLevel(LEVEL_CATALOG[1]);
  store.foldSheet(1);
  store.foldSheet(1);
  store.foldSheet(0);
  store.foldSheet(1);
  store.foldSheet(1);
  store.foldSheet(0);
  store.foldSheet(0);
  store.foldSheet(1);
  raycast = computeLightPaths(LEVEL_CATALOG[1], store.getSnapshot().folded);
  reward = store.completeLevel(raycast);
  assert.equal(reward.stars, 1);
  assert.deepEqual(store.getPersistent().levels['2'], { completed: true, stars: 3, bestMoves: 2, plays: 3 });
});

test('hints: hand on registration, firefly from solver, cleared by a fold', () => {
  const { bus, store } = fresh();
  const seen = [];
  bus.on(EVENTS.HINT_CHANGED, (h) => seen.push(h));
  store.startLevel(LEVEL_CATALOG[0]);
  assert.equal(store.setHint(0, 'hand'), true);
  assert.deepEqual(store.getSnapshot().hint, { sheetIndex: 0, kind: 'hand' });
  assert.equal(store.setHint(9, 'firefly'), false);
  assert.equal(store.setHint(0, 'bogus'), false, 'unknown hint kind rejected');
  assert.equal(store.setHint(0, 'firefly'), true);
  assert.deepEqual(store.getSnapshot().hint, { sheetIndex: 0, kind: 'firefly' });
  store.clearHint();
  assert.equal(store.getSnapshot().hint, null);
  store.clearHint(); // no-op
  assert.equal(seen.length, 3);
  assert.equal(seen[0].kind, 'hand');
  assert.equal(seen[1].kind, 'firefly');
  assert.equal(seen[2], null);
});

test('toggleMute flips the persisted preference and notifies', () => {
  const { bus, store } = fresh();
  const audioEvents = [];
  bus.on(EVENTS.AUDIO_MUTE_CHANGED, (m) => audioEvents.push(m));
  assert.equal(store.toggleMute(), true);
  assert.equal(store.getSnapshot().muted, true);
  assert.equal(store.getPersistent().muted, true);
  assert.equal(store.toggleMute(), false);
  assert.deepEqual(audioEvents, [true, false]);
});

test('storybook unlocks spend Sun Drops once and enforce the balance', () => {
  const { bus, store } = fresh();
  const unlocked = [];
  bus.on(EVENTS.STORYBOOK_UNLOCKED, (p) => unlocked.push(p.id));
  assert.equal(store.unlockStorybookItem('forest-fox', 65), 'insufficient');
  assert.equal(store.unlockStorybookItem('', 10), 'invalid');
  assert.equal(store.unlockStorybookItem('x', -1), 'invalid');

  // Win one room at par → 25 + 5 = 30 Sun Drops.
  store.startLevel(LEVEL_CATALOG[0]);
  store.foldSheet(0);
  store.completeLevel(computeLightPaths(LEVEL_CATALOG[0], store.getSnapshot().folded));
  assert.equal(store.getSnapshot().sunDrops, 30);

  assert.equal(store.unlockStorybookItem('forest-mushrooms', 20), 'unlocked');
  assert.equal(store.getSnapshot().sunDrops, 10);
  assert.deepEqual(store.getSnapshot().storybook, ['forest-mushrooms']);
  assert.equal(store.unlockStorybookItem('forest-mushrooms', 0), 'owned', 'owned items are not charged again');
  assert.equal(store.getSnapshot().sunDrops, 10);
  assert.equal(store.unlockStorybookItem('forest-fox', 65), 'insufficient');
  assert.equal(store.getSnapshot().sunDrops, 10);
  assert.deepEqual(unlocked, ['forest-mushrooms']);
});

test('snapshots are frozen and never alias mutable store state', () => {
  const { store } = fresh();
  store.startLevel(LEVEL_CATALOG[0]);
  const snap = store.getSnapshot();
  assert.equal(Object.isFrozen(snap), true);
  assert.equal(Object.isFrozen(snap.folded), true);
  assert.throws(() => { snap.folded[0] = true; }, TypeError);
  store.foldSheet(0);
  assert.equal(snap.folded[0], false, 'old snapshot keeps its own values');
  assert.equal(store.getSnapshot().folded[0], true);
});

test('hydratePersistent replaces progress without disturbing the current run', () => {
  const { bus, store } = fresh();
  const muteEvents = [];
  bus.on(EVENTS.AUDIO_MUTE_CHANGED, (m) => muteEvents.push(m));
  store.startLevel(LEVEL_CATALOG[2]);
  store.foldSheet(0);
  store.foldSheet(0); // progress on the active board that is not a win
  store.startLevel(LEVEL_CATALOG[1]);
  store.foldSheet(0);
  const remote = {
    sunDrops: 400, highestUnlocked: 9, muted: true, storybook: ['forest-fox'],
    levels: { '1': { completed: true, stars: 3, bestMoves: 1, plays: 1 }, '2': { completed: true, stars: 2, bestMoves: 4, plays: 2 } },
  };
  const snap = store.hydratePersistent(remote);
  assert.equal(snap.levelNumber, 2);
  assert.equal(snap.status, 'playing');
  assert.deepEqual(snap.folded, [true, false]);
  assert.equal(snap.moves, 1);
  assert.equal(snap.sunDrops, 400);
  assert.equal(snap.highestUnlocked, 9);
  assert.equal(snap.muted, true);
  assert.deepEqual(snap.storybook, ['forest-fox']);
  assert.deepEqual(muteEvents, [true]);
  // The returned snapshot is internally consistent (frozen snapshot from store).
  const again = store.getSnapshot();
  assert.equal(again.sunDrops, 400);
  assert.deepEqual(store.getPersistent(), {
    version: SAVE_VERSION, sunDrops: 400, highestUnlocked: 9, muted: true, storybook: ['forest-fox'],
    levels: {
      1: { completed: true, stars: 3, bestMoves: 1, plays: 1 },
      2: { completed: true, stars: 2, bestMoves: 4, plays: 2 },
    },
    daily: { date: null, completed: false, stars: 0, bestMoves: null },
    theme: null,
  });
});

test('campaign progression reaches level 16 (Endless entrance) and beyond', () => {
  const { store } = fresh();
  for (let n = 1; n <= 15; n++) {
    const level = cloneLevel(LEVEL_CATALOG[n - 1]);
    const solved = solveLevel(level);
    assert.equal(solved.solvable, true, `room ${n} solvable`);
    store.startLevel(level);
    for (const idx of solved.solutionPath) store.foldSheet(idx);
    const raycast = computeLightPaths(level, store.getSnapshot().folded);
    assert.equal(raycast.win, true, `room ${n} wins`);
    const reward = store.completeLevel(raycast);
    assert.equal(reward.stars, 3, `room ${n} at par earns 3★`);
    assert.equal(store.getSnapshot().highestUnlocked, n + 1);
  }
  assert.equal(store.getPersistent().highestUnlocked, 16);
  assert.equal(store.getPersistent().sunDrops, 15 * 30, '15 perfect rooms = 450 Sun Drops');

  // Endless room 16 can be started and won as well.
  const endless = { ...cloneLevel(LEVEL_CATALOG[0]), id: 16, title: 'Endless Room 16', parMoves: 1 };
  store.startLevel(endless);
  store.foldSheet(0);
  const reward = store.completeLevel(computeLightPaths(endless, store.getSnapshot().folded));
  assert.equal(reward.levelNumber, 16);
  assert.equal(reward.stars, 3);
  assert.equal(store.getSnapshot().highestUnlocked, 17);
});
