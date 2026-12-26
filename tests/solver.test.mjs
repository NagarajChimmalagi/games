import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVEL_CATALOG, cloneLevel } from '../src/data/LevelCatalog.js';
import {
  solveLevel, findHint, generateProceduralLevel, tierForLevelNumber,
  stateToBits, bitsToState, initialBits, clearGeneratorCache, SOLVER_LIMITS,
} from '../src/engine/LevelSolver.js';
import { computeLightPaths, canFoldSheet } from '../src/engine/RaycasterEngine.js';
import { validateLevel } from '../src/data/LevelCatalog.js';

test('bit helpers round-trip', () => {
  const states = [true, false, true, true, false, false, true, false];
  assert.equal(bitsToState(stateToBits(states), states.length).join(), states.join());
});

test('every campaign level is solvable at exactly its par, with a legal path', () => {
  for (const level of LEVEL_CATALOG) {
    const result = solveLevel(level);
    assert.equal(result.solvable, true, `level ${level.id}`);
    assert.equal(result.minMoves, level.parMoves, `level ${level.id} par`);
    assert.equal(result.solutionPath.length, level.parMoves);

    // Replay the path through the real rules and the real raycaster.
    let folded = level.sheets.map((s) => s.initialFolded === true);
    for (const idx of result.solutionPath) {
      assert.equal(canFoldSheet(level, folded, idx), true, `level ${level.id}: illegal move ${idx}`);
      folded[idx] = !folded[idx];
    }
    const rc = computeLightPaths(level, folded);
    assert.equal(rc.win, true, `level ${level.id} ends won`);
  }
});

test('par is tight: one fewer move than par can never win', () => {
  for (const level of LEVEL_CATALOG) {
    if (level.parMoves <= 1) continue;
    const shallow = solveLevel(level, { maxDepth: level.parMoves - 1 });
    assert.equal(shallow.solvable, false, `level ${level.id} should need ${level.parMoves} moves`);
  }
});

test('initial state does not already win any campaign level', () => {
  for (const level of LEVEL_CATALOG) {
    const folded = level.sheets.map((s) => s.initialFolded === true);
    assert.equal(computeLightPaths(level, folded).win, false, `level ${level.id}`);
  }
});

test('findHint returns the first step of a shortest win from any reachable state', () => {
  for (const level of LEVEL_CATALOG) {
    const folded = level.sheets.map((s) => s.initialFolded === true);
    const hint = findHint(level, folded, { maxDepth: 10 });
    assert.ok(Array.isArray(hint) && hint.length === level.parMoves, `level ${level.id}`);
    assert.equal(canFoldSheet(level, folded, hint[0]), true);
    // Applying the hint must leave a winnable state (or win immediately).
    folded[hint[0]] = !folded[hint[0]];
    if (hint.length === 1) assert.equal(computeLightPaths(level, folded).win, true);
    else {
      const rest = findHint(level, folded, { maxDepth: 10 });
      assert.ok(rest, `level ${level.id} remains solvable after hint`);
      assert.equal(rest.length, hint.length - 1);
    }
  }
});

test('findHint returns null when no fold can ever win', () => {
  const dead = {
    id: 99, title: 'dead', gridSize: [5, 5], parMoves: 1,
    emitters: [{ x: 0, y: 2, dir: 'E', color: 'white' }],
    lanterns: [{ x: 4, y: 4, requiredColor: 'white' }],
    hazards: [], blocks: [],
    sheets: [{ id: 'm', type: 'mirror', anchor: [2, 2], flapOffset: [0, 1], foldAxis: 'D1', initialFolded: false }],
  };
  assert.equal(findHint(dead, [false], { maxDepth: 4 }), null);
  assert.equal(findHint(dead, [true], { maxDepth: 4 }), null);
  // Sanity: a live state does return a path.
  assert.deepEqual(findHint(LEVEL_CATALOG[0], [false], { maxDepth: 4 }), [0]);
});

test('tierForLevelNumber grows every two endless rooms', () => {
  assert.equal(tierForLevelNumber(16), 0);
  assert.equal(tierForLevelNumber(17), 0);
  assert.equal(tierForLevelNumber(18), 1);
  assert.equal(tierForLevelNumber(19), 1);
  assert.equal(tierForLevelNumber(20), 2);
});

test('procedural Endless rooms 16–45 are valid, deterministic and solver-proven', () => {
  clearGeneratorCache();
  for (let n = 16; n <= 45; n++) {
    const tier = tierForLevelNumber(n);
    const level = generateProceduralLevel(tier, n, 0);
    assert.equal(level.id, n);
    assert.ok(Number.isInteger(level.parMoves) && level.parMoves >= 2, `room ${n} par ${level.parMoves}`);
    assert.ok(level.parMoves <= 12, `room ${n} par within solver guard`);
    assert.ok(level.sheets.length >= 2 && level.sheets.length <= SOLVER_LIMITS.maxSheets);
    assert.equal(level.hazards.length, tier >= 5 ? 1 : level.hazards.length); // hazard from tier 5 up
    const report = validateLevel(level);
    assert.deepEqual(report.errors, [], `room ${n} structural validation`);
    const solved = solveLevel(level);
    assert.equal(solved.solvable, true, `room ${n} solvable`);
    assert.equal(solved.minMoves, level.parMoves, `room ${n} par equals BFS optimum`);

    if (n <= 20) {
      const again = generateProceduralLevel(tier, n, 0);
      assert.deepEqual(again, level, `room ${n} deterministic`);
    }
  }
});

test('different seeds produce different Endless rooms', () => {
  clearGeneratorCache();
  const a = generateProceduralLevel(1, 18, 11);
  const b = generateProceduralLevel(1, 18, 12);
  assert.notDeepEqual(a.sheets, b.sheets);
});
