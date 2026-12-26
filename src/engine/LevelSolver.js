import { computeLightPaths, canFoldSheet, MAX_STEPS } from './RaycasterEngine.js';

/**
 * Encode a boolean[] into a compact bitmask. Sheet counts are kept small
 * (≤ 12) so a 32-bit integer is always enough.
 */
export function stateToBits(foldedStates) {
  let bits = 0;
  for (let i = 0; i < foldedStates.length; i++) {
    if (foldedStates[i]) bits |= (1 << i);
  }
  return bits;
}

export function bitsToState(bits, count) {
  const state = new Array(count);
  for (let i = 0; i < count; i++) state[i] = ((bits >>> i) & 1) === 1;
  return state;
}

/**
 * Breadth-first search over fold states. Every edge costs exactly one move,
 * so the first winning state dequeued is guaranteed to use the minimum number
 * of folds. Deterministic sheet order makes solutions stable and teachable.
 *
 * @param {object} level
 * @param {object} [options]
 * @param {number} [options.maxDepth=Infinity]
 * @param {int[]} [options.startBits] defaults to the level's initialFolded flags
 * @param {number} [options.maxStates=20000]
 * @returns {{solvable:boolean,minMoves:number|null,solutionPath:number[]|null,solutionStates:boolean[]|null,statesExplored:number}}
 */
export function solveLevel(level, options = {}) {
  const n = level.sheets.length;
  const maxDepth = options.maxDepth ?? Infinity;
  const maxStates = options.maxStates ?? 20000;
  const startBits = options.startBits ?? initialBits(level);

  const startKey = startBits;
  const visited = new Set([startKey]);
  const queueKeys = [startKey];
  const queueDepth = [0];
  const queueParent = [-1];
  const queueMove = [-1];
  let head = 0;

  let winIndex = -1;

  while (head < queueKeys.length) {
    const idx = head++;
    const bits = queueKeys[idx];
    const depth = queueDepth[idx];
    const states = bitsToState(bits, n);
    const result = computeLightPaths(level, states);

    if (result.win) {
      winIndex = idx;
      break;
    }
    if (depth >= maxDepth || visited.size >= maxStates) continue;

    for (let s = 0; s < n; s++) {
      if (!canFoldSheet(level, states, s)) continue;
      const nextBits = bits ^ (1 << s);
      if (visited.has(nextBits)) continue;
      visited.add(nextBits);
      queueKeys.push(nextBits);
      queueDepth.push(depth + 1);
      queueParent.push(idx);
      queueMove.push(s);
      if (visited.size >= maxStates) break;
    }
  }

  if (winIndex === -1) {
    return {
      solvable: false,
      minMoves: null,
      solutionPath: null,
      solutionStates: null,
      statesExplored: visited.size,
    };
  }

  const path = [];
  let cursor = winIndex;
  while (queueParent[cursor] !== -1) {
    path.push(queueMove[cursor]);
    cursor = queueParent[cursor];
  }
  path.reverse();

  return {
    solvable: true,
    minMoves: queueDepth[winIndex],
    solutionPath: path,
    solutionStates: bitsToState(queueKeys[winIndex], n),
    statesExplored: visited.size,
  };
}

export function initialBits(level) {
  let bits = 0;
  for (let i = 0; i < level.sheets.length; i++) {
    if (level.sheets[i].initialFolded) bits |= (1 << i);
  }
  return bits;
}

/**
 * Shortest route from any in-progress fold state to a win. Used by the
 * Firefly Hint and by Endless generation. Returns null if not solvable from
 * this state within the search guard.
 */
export function findHint(level, foldedStates, options = {}) {
  const maxDepth = options.maxDepth ?? 8;
  const maxStates = options.maxStates ?? 8000;
  const result = solveLevel(level, {
    startBits: stateToBits(foldedStates),
    maxDepth,
    maxStates,
  });
  return result.solvable ? result.solutionPath : null;
}

/**
 * How many sheets this level contributes at most to the search space.
 */
export const SOLVER_LIMITS = Object.freeze({
  maxSheets: 12,
  maxSteps: MAX_STEPS,
});

// ═══════════════════════════════════════════════════════════════════════════
//  ENDLESS ORIGAMI SANCTUARY - procedural level generation
//  Only imports RaycasterEngine. Every candidate is proven by solveLevel()
//  before it is allowed to leave this module.
// ═══════════════════════════════════════════════════════════════════════════

const GEN_COLS = 6;
const GEN_ROWS = 6;
const GEN_DX = Object.freeze([0, 1, 0, -1]);
const GEN_DY = Object.freeze([-1, 0, 1, 0]);
const GEN_MASK = Object.freeze({ white: 0, red: 1, yellow: 2, blue: 4 });
const GEN_PRIMARIES = Object.freeze([
  Object.freeze({ color: 'red', bit: 1 }),
  Object.freeze({ color: 'yellow', bit: 2 }),
  Object.freeze({ color: 'blue', bit: 4 }),
]);
const GEN_COLOR_NAMES = Object.freeze(['white', 'red', 'yellow', 'orange', 'blue', 'purple', 'green', 'white']);
const GEN_TITLES = Object.freeze([
  'Moss Lantern', 'Paper Tide', 'Quiet Glade', 'Crane Song', 'Ember Fold',
  'Dew Prism', 'Willow Shade', 'Moon Stitch', 'Fern Echo', 'Amber Grove',
  'Cloud Crease', 'Lantern Moth', 'Velvet Bough', 'Dusk Origami', 'Warm Static',
  'Thistle Light', 'Honey Drift', 'Pale Current', 'Soft Thunder', 'Moth Garden',
]);

/** Mirror orientation for an incoming/outgoing perpendicular pair. */
const GEN_MIRROR_AXIS = Object.freeze({
  0: { 1: 'D1', 3: 'D2' },
  1: { 0: 'D1', 2: 'D2' },
  2: { 1: 'D2', 3: 'D1' },
  3: { 0: 'D2', 2: 'D1' },
});

function genRng(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  return function next() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, n) {
  return Math.floor(rng() * n);
}

function shuffle(rng, array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    const tmp = array[i];
    array[i] = array[j];
    array[j] = tmp;
  }
  return array;
}

function inGrid(x, y) {
  return x >= 0 && x < GEN_COLS && y >= 0 && y < GEN_ROWS;
}

function cellKey(x, y) {
  return x + ',' + y;
}

function toCoordKey(cell) {
  return cell[0] + ',' + cell[1];
}

/**
 * Build a single-beam route with exactly `finalCount` active sheets
 * (mirrors + tints). Returns null when the random walk hits the board edge or
 * itself; the caller simply retries with a new sub-seed.
 */
function buildRouteDraft(rng, finalCount) {
  const side = randInt(rng, 4);
  let ex;
  let ey;
  let dir;
  if (side === 0) { ex = 0; ey = randInt(rng, GEN_ROWS); dir = 1; }
  else if (side === 1) { ex = GEN_COLS - 1; ey = randInt(rng, GEN_ROWS); dir = 3; }
  else if (side === 2) { ex = randInt(rng, GEN_COLS); ey = 0; dir = 2; }
  else { ex = randInt(rng, GEN_COLS); ey = GEN_ROWS - 1; dir = 0; }

  const emitterColors = ['white', 'white', 'red', 'yellow', 'blue'];
  const emitterColor = emitterColors[randInt(rng, emitterColors.length)];
  let mask = GEN_MASK[emitterColor];

  let kMax = Math.min(2, finalCount - 1);
  const tintCandidates = GEN_PRIMARIES.filter((p) => (mask & p.bit) === 0);
  kMax = Math.min(kMax, tintCandidates.length);
  let k = randInt(rng, kMax + 1);
  // Bias toward at least one tint when a route has room for one.
  if (k === 0 && kMax > 0 && rng() < 0.55) k = 1;
  const turns = finalCount - k;
  if (turns < 1 || turns > 4) return null;

  const shuffledTints = shuffle(rng, tintCandidates.slice());
  const pendingTints = shuffledTints.slice(0, k);
  let mirrorsLeft = turns;

  let x = ex;
  let y = ey;
  const path = [cellKey(ex, ey)];
  const visited = new Set(path);
  const draftSheets = [];
  let lantern = null;

  for (let guard = 0; guard < 40; guard++) {
    const nx = x + GEN_DX[dir];
    const ny = y + GEN_DY[dir];
    if (!inGrid(nx, ny)) return null;
    const nk = cellKey(nx, ny);
    if (visited.has(nk)) return null;
    x = nx;
    y = ny;
    visited.add(nk);
    path.push(nk);

    if (mirrorsLeft === 0 && pendingTints.length === 0) {
      lantern = { x, y, requiredColor: GEN_COLOR_NAMES[mask & 7] };
      break;
    }

    // Enumerate legal sheet placements on this tile.
    const options = [];
    if (pendingTints.length > 0) options.push('tint');
    if (mirrorsLeft > 0) {
      const turnDirs = [(dir + 1) & 3, (dir + 3) & 3];
      for (const nd of turnDirs) {
        const tx = x + GEN_DX[nd];
        const ty = y + GEN_DY[nd];
        if (inGrid(tx, ty) && !visited.has(cellKey(tx, ty))) {
          options.push('mirror:' + nd);
        }
      }
    }

    // If we're close to an edge and still owe sheets, force an action.
    let stepsToEdge = 0;
    let tx = x;
    let ty = y;
    while (true) {
      tx += GEN_DX[dir];
      ty += GEN_DY[dir];
      if (!inGrid(tx, ty)) break;
      stepsToEdge++;
    }
    const stillNeeded = mirrorsLeft + pendingTints.length;
    const mustAct = stepsToEdge <= stillNeeded && options.length > 0;
    if (options.length === 0) {
      if (mustAct) return null;
      continue;
    }
    if (!mustAct && rng() < 0.24) continue; // leave a breathing tile

    const choice = options[randInt(rng, options.length)];
    if (choice === 'tint') {
      const tint = pendingTints.pop();
      mask |= tint.bit;
      draftSheets.push({
        type: 'tint',
        color: tint.color,
        anchor: [x, y],
        foldAxis: rng() < 0.5 ? 'H' : 'V',
      });
    } else {
      const nd = Number(choice.slice(7));
      const axis = GEN_MIRROR_AXIS[dir][nd];
      draftSheets.push({ type: 'mirror', anchor: [x, y], foldAxis: axis });
      dir = nd;
      mirrorsLeft--;
    }
  }

  if (!lantern || mirrorsLeft !== 0 || pendingTints.length !== 0 || draftSheets.length !== finalCount) {
    return null;
  }

  const usedAnchors = new Set([cellKey(ex, ey), cellKey(lantern.x, lantern.y)]);
  for (const s of draftSheets) usedAnchors.add(toCoordKey(s.anchor));

  // Assign unfolded flap cells. They may sit on the beam path (that is the
  // point of an unfolded sheet), but never on another object's anchor tile.
  const sheetFlapCells = new Set();
  const sheets = [];
  for (let i = 0; i < draftSheets.length; i++) {
    const s = draftSheets[i];
    const candidates = [];
    for (let d = 0; d < 4; d++) {
      const fx = s.anchor[0] + GEN_DX[d];
      const fy = s.anchor[1] + GEN_DY[d];
      if (!inGrid(fx, fy)) continue;
      const fk = cellKey(fx, fy);
      if (usedAnchors.has(fk)) continue;
      candidates.push({ off: [GEN_DX[d], GEN_DY[d]], flap: fk });
    }
    if (candidates.length === 0) return null;
    const pick = candidates[randInt(rng, candidates.length)];
    sheetFlapCells.add(pick.flap);
    const sheet = {
      id: s.type + '-' + (i + 1),
      type: s.type,
      anchor: s.anchor.slice(),
      flapOffset: pick.off,
      foldAxis: s.foldAxis,
      initialFolded: false,
    };
    if (s.type === 'tint') sheet.color = s.color;
    sheets.push(sheet);
  }

  // Make ids unique and stable even if two sheets share a kind.
  const idCount = Object.create(null);
  for (const sheet of sheets) {
    const base = sheet.type;
    idCount[base] = (idCount[base] || 0) + 1;
    sheet.id = base + '-' + idCount[base];
  }

  return {
    emitter: { x: ex, y: ey, dir: ['N', 'E', 'S', 'W'][/* initial dir lost */ 0], color: emitterColor },
    initialDir: dir,
    emitterDir: side === 0 ? 'E' : side === 1 ? 'W' : side === 2 ? 'S' : 'N',
    lantern,
    sheets,
    path,
    anchors: usedAnchors,
    flaps: sheetFlapCells,
  };
}

/**
 * Try to add an independent "shadow moth" beam that must be stopped by a
 * folded opaque sheet. The danger line is kept clear of the main route.
 */
function tryAddHazard(level, rng, reserved) {
  const dirs = shuffle(rng, [0, 1, 2, 3]);
  for (let attempt = 0; attempt < 90; attempt++) {
    const dir = dirs[attempt % 4];
    const horizontal = dir === 1 || dir === 3;
    const line = randInt(rng, horizontal ? GEN_ROWS : GEN_COLS);
    const lineCells = [];
    if (dir === 1) { for (let x = 0; x < GEN_COLS; x++) lineCells.push([x, line]); }
    else if (dir === 3) { for (let x = GEN_COLS - 1; x >= 0; x--) lineCells.push([x, line]); }
    else if (dir === 2) { for (let y = 0; y < GEN_ROWS; y++) lineCells.push([line, y]); }
    else { for (let y = GEN_ROWS - 1; y >= 0; y--) lineCells.push([line, y]); }
    if (lineCells.length < 4) continue;

    // Choose a hazard index and an opaque anchor before it, at least one tile
    // after the emitter so the beam visibly travels before being absorbed.
    const hazardIndex = lineCells.length - 1 - randInt(rng, 2); // near far edge
    if (hazardIndex < 2) continue;
    const shieldIndex = 1 + randInt(rng, hazardIndex - 1);
    const lineUsed = [];
    let clear = true;
    for (let i = 0; i <= hazardIndex; i++) {
      const k = cellKey(lineCells[i][0], lineCells[i][1]);
      lineUsed.push(k);
      if (reserved.has(k)) { clear = false; break; }
    }
    if (!clear) continue;

    const shieldCell = lineCells[shieldIndex];
    const hazardCell = lineCells[hazardIndex];
    const localReserved = new Set(reserved);
    for (const k of lineUsed) localReserved.add(k);

    // Opaque sheet must be foldable beside already folded main sheets.
    let placed = null;
    const dirsOff = shuffle(rng, [0, 1, 2, 3]);
    for (const od of dirsOff) {
      const fx = shieldCell[0] + GEN_DX[od];
      const fy = shieldCell[1] + GEN_DY[od];
      if (!inGrid(fx, fy)) continue;
      const fk = cellKey(fx, fy);
      if (localReserved.has(fk)) continue;
      // Folding this sheet must not land on a folded anchor (main sheets or
      // hazard emitter) inside its footprint.
      let blocked = false;
      for (const anchorKey of level._foldedAnchors) {
        if (anchorKey === cellKey(shieldCell[0], shieldCell[1]) || anchorKey === fk) { blocked = true; break; }
      }
      if (blocked) continue;
      // Flap must not lie beyond the board; also do not use the hazard cell.
      placed = { off: [GEN_DX[od], GEN_DY[od]], flap: fk };
      break;
    }
    if (!placed) continue;

    const opaque = {
      id: 'opaque-shield',
      type: 'opaque',
      anchor: [shieldCell[0], shieldCell[1]],
      flapOffset: placed.off,
      foldAxis: rng() < 0.5 ? 'H' : 'V',
      initialFolded: false,
    };
    level.hazards.push({ x: hazardCell[0], y: hazardCell[1], type: 'shadowMoth' });
    level.emitters.push({
      x: lineCells[0][0], y: lineCells[0][1],
      dir: ['N', 'E', 'S', 'W'][dir],
      color: rng() < 0.5 ? 'white' : 'red',
    });
    level.sheets.push(opaque);
    level._foldedAnchors.add(cellKey(shieldCell[0], shieldCell[1]));
    for (const k of lineUsed) reserved.add(k);
    reserved.add(placed.flap);
    return true;
  }
  return false;
}

/**
 * Add an initially-folded opaque veil on the unfolded landing cell of one
 * required sheet. It blocks that sheet's fold until the veil is unfolded,
 * adding exactly one mandatory move (one layer of overlap).
 */
function tryAddBlocker(level, rng) {
  const candidates = [];
  for (let i = 0; i < level.sheets.length; i++) {
    const s = level.sheets[i];
    if (s.initialFolded) continue;
    const flap = [s.anchor[0] + s.flapOffset[0], s.anchor[1] + s.flapOffset[1]];
    if (!inGrid(flap[0], flap[1])) continue;
    candidates.push({ index: i, flap });
  }
  shuffle(rng, candidates);
  for (const cand of candidates) {
    const usedAnchors = new Set(level._usedAnchors);
    const usedFlaps = new Set(level._usedFlaps);
    const occupied = new Set(level._hazardReserved);
    for (const k of usedAnchors) occupied.add(k);
    for (const k of usedFlaps) occupied.add(k);
    for (const k of level._hazardReserved) occupied.add(k);

    const offsets = shuffle(rng, [0, 1, 2, 3]);
    for (const od of offsets) {
      const fx = cand.flap[0] + GEN_DX[od];
      const fy = cand.flap[1] + GEN_DY[od];
      if (!inGrid(fx, fy)) continue;
      const fk = cellKey(fx, fy);
      if (occupied.has(fk)) continue;
      const veil = {
        id: 'opaque-veil',
        type: 'opaque',
        anchor: [cand.flap[0], cand.flap[1]],
        flapOffset: [GEN_DX[od], GEN_DY[od]],
        foldAxis: rng() < 0.5 ? 'H' : 'V',
        initialFolded: true,
      };
      // Don't let the new veil sit on a folded anchor footprint.
      level.sheets.push(veil);
      level._usedAnchors.add(cellKey(cand.flap[0], cand.flap[1]));
      level._foldedAnchors.add(cellKey(cand.flap[0], cand.flap[1])); // initial mound
      level._usedFlaps.add(fk);
      return true;
    }
  }
  return false;
}

function cloneGenerated(level) {
  const clean = {
    id: level.id,
    title: level.title,
    gridSize: level.gridSize.slice(),
    parMoves: level.parMoves,
    emitters: level.emitters.map((e) => ({ ...e })),
    lanterns: level.lanterns.map((l) => ({ ...l })),
    hazards: level.hazards.map((h) => ({ ...h })),
    blocks: level.blocks.map((b) => ({ ...b })),
    sheets: level.sheets.map((s) => {
      const copy = {
        id: s.id,
        type: s.type,
        anchor: s.anchor.slice(),
        flapOffset: s.flapOffset.slice(),
        foldAxis: s.foldAxis,
        initialFolded: s.initialFolded,
      };
      if (s.color) copy.color = s.color;
      return copy;
    }),
  };
  return clean;
}

function buildGeneratedCandidate(seed, targetMoves, wanted) {
  const rng = genRng(seed);
  let hazardWanted = false;
  let blockerWanted = false;

  if (targetMoves === 3) {
    // Pure route: 3 active sheets.
  } else if (targetMoves === 4) {
    if (rng() < 0.55) hazardWanted = true;
    if (rng() < 0.45) blockerWanted = true;
    if (hazardWanted && blockerWanted && rng() < 0.35) hazardWanted = false;
  } else if (targetMoves === 5) {
    hazardWanted = true;
    blockerWanted = true;
    if (rng() < 0.45) hazardWanted = false;
    if (!hazardWanted) blockerWanted = true;
  } else {
    hazardWanted = wanted.hazard && true;
    blockerWanted = wanted.blocker && true;
  }

  const routeFinal = targetMoves - (hazardWanted ? 1 : 0) - (blockerWanted ? 1 : 0);
  if (routeFinal < 2 || routeFinal > 4) return null;

  const draft = buildRouteDraft(rng, routeFinal);
  if (!draft) return null;

  const level = {
    id: 0,
    title: GEN_TITLES[randInt(rng, GEN_TITLES.length)],
    gridSize: [GEN_COLS, GEN_ROWS],
    parMoves: targetMoves,
    emitters: [{
      x: draft.emitter.x,
      y: draft.emitter.y,
      dir: draft.emitterDir,
      color: draft.emitter.color,
    }],
    lanterns: [draft.lantern],
    hazards: [],
    blocks: [],
    sheets: draft.sheets,
  };

  // Internal bookkeeping (stripped by cloneGenerated).
  const usedAnchors = new Set(draft.anchors);
  const usedFlaps = new Set(draft.flaps);
  const hazardReserved = new Set();
  for (const k of draft.path) hazardReserved.add(k);
  for (const s of level.sheets) {
    hazardReserved.add(toCoordKey(s.anchor));
    hazardReserved.add(cellKey(s.anchor[0] + s.flapOffset[0], s.anchor[1] + s.flapOffset[1]));
  }
  level._usedAnchors = usedAnchors;
  level._usedFlaps = usedFlaps;
  level._foldedAnchors = new Set();
  for (const s of level.sheets) level._foldedAnchors.add(toCoordKey(s.anchor));
  // A blocker anchor sits on a main flap; keep it out of hazard lines.
  for (const fk of usedFlaps) hazardReserved.add(fk);
  level._hazardReserved = hazardReserved;

  if (hazardWanted) {
    if (!tryAddHazard(level, rng, hazardReserved)) return null;
  }
  if (blockerWanted) {
    if (!tryAddBlocker(level, rng)) return null;
  }

  return level;
}

/**
 * Fallback puzzle, itself a valid generator product. It is used only if a
 * particular seed exhausts every randomized attempt.
 */
function buildSafeEndlessFallback(levelNumber, tier) {
  const base = {
    id: levelNumber,
    title: GEN_TITLES[(levelNumber * 7) % GEN_TITLES.length],
    gridSize: [6, 6],
    parMoves: 3,
    emitters: [{ x: 0, y: 3, dir: 'E', color: 'blue' }],
    lanterns: [
      { x: 2, y: 0, requiredColor: 'green' },
      { x: 2, y: 5, requiredColor: 'purple' },
    ],
    hazards: [],
    blocks: [],
    sheets: [
      { id: 'splitter-river', type: 'splitter', anchor: [2, 3], flapOffset: [-1, 0], foldAxis: 'V', initialFolded: false },
      { id: 'tint-1', type: 'tint', color: 'yellow', anchor: [2, 1], flapOffset: [1, 0], foldAxis: 'H', initialFolded: false },
      { id: 'tint-2', type: 'tint', color: 'red', anchor: [2, 4], flapOffset: [0, 1], foldAxis: 'V', initialFolded: false },
    ],
  };
  base.parMoves = base.sheets.length;
  return base;
}

const GENERATED_CACHE = new Map();

/**
 * Build and prove a fresh Endless Origami Sanctuary level.
 *
 * @param {number} difficultyTier 0 → 3 folds, 1 → 4 folds, 2 → 5 folds, 3+ → 6 folds
 * @param {number} [levelNumber] level number (also the id); defaults from tier
 * @param {number} [seed] optional override for reproducible daily/seed runs
 * @returns {object} declarative level with solver-proven parMoves
 */
export function generateProceduralLevel(difficultyTier = 0, levelNumber = 16 + Math.max(0, difficultyTier) * 2, seed = 0) {
  const tier = Math.max(0, Math.floor(difficultyTier));
  const id = Math.max(16, Math.floor(levelNumber));
  const targetMoves = Math.min(6, 3 + tier);
  const mixedSeed = ((id * 2654435761) ^ (tier * 40503) ^ (seed * 97) ^ 0x5f3759df) >>> 0;
  const cacheKey = id + ':' + tier + ':' + seed;

  if (GENERATED_CACHE.has(cacheKey)) return cloneGenerated(GENERATED_CACHE.get(cacheKey));

  const maxAttempts = 220;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const attemptSeed = (mixedSeed + Math.imul(attempt + 1, 0x9e3779b1)) >>> 0;
    const wanted = {
      hazard: (attempt & 1) === 0,
      blocker: (attempt & 2) === 0,
    };
    const level = buildGeneratedCandidate(attemptSeed, targetMoves, wanted);
    if (!level) continue;

    level.id = id;
    level.parMoves = level.sheets.length;
    const solved = solveLevel(level, { maxStates: 4096 });
    if (!solved.solvable) continue;
    // Every sheet must be essential: no redundant folds, no shorter path.
    if (solved.minMoves !== level.sheets.length) continue;
    if (solved.minMoves !== targetMoves) continue;
    // Initial state must not already be a win.
    const startResult = computeLightPaths(level, level.sheets.map((s) => s.initialFolded));
    if (startResult.win) continue;
    // Trim any long-unused seeds: keep one hazard per level at most.
    if (level.hazards.length > 1) continue;

    // Re-number ids defensively (veil/shield names are unique by construction).
    const seenIds = new Set();
    for (const s of level.sheets) {
      let candidate = s.id;
      let suffix = 2;
      while (seenIds.has(candidate)) candidate = s.id + '-' + suffix++;
      s.id = candidate;
      seenIds.add(candidate);
    }

    const clean = cloneGenerated(level);
    clean.parMoves = targetMoves;
    GENERATED_CACHE.set(cacheKey, clean);
    return cloneGenerated(clean);
  }

  // Last-resort room: deterministic, already proven by the solver below.
  const fallback = buildSafeEndlessFallback(id, tier);
  const check = solveLevel(fallback, { maxStates: 1024 });
  if (!check.solvable) throw new Error('Endless fallback failed its own solver check');
  GENERATED_CACHE.set(cacheKey, fallback);
  return cloneGenerated(fallback);
}

/** Level 16, 18, 20, 22… map to tiers 0, 1, 2, 3. */
export function tierForLevelNumber(levelNumber) {
  return Math.max(0, Math.floor((levelNumber - 16) / 2));
}

/** Clear memoized generated levels (used by tests). */
export function clearGeneratorCache() {
  GENERATED_CACHE.clear();
}
