import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLightPaths, canFoldSheet, getSheetCells, MAX_STEPS, MAX_BEAMS,
} from '../src/engine/RaycasterEngine.js';

function level(partial) {
  return {
    id: 1, title: 'test', gridSize: [5, 5], parMoves: 1,
    emitters: [], lanterns: [], hazards: [], blocks: [], sheets: [],
    ...partial,
  };
}
const mirror = (x, y, foldAxis = 'D1', extra = {}) => ({
  id: 'm' + x + y, type: 'mirror', anchor: [x, y], flapOffset: [0, 1], foldAxis, initialFolded: false, ...extra,
});
const folded = (...states) => states;

test('straight beam lights a matching lantern and wins', () => {
  const lv = level({
    emitters: [{ x: 0, y: 2, dir: 'E', color: 'white' }],
    lanterns: [{ x: 3, y: 2, requiredColor: 'white' }],
  });
  const rc = computeLightPaths(lv, []);
  assert.deepEqual(rc.lanternsLit, [true]);
  assert.equal(rc.win, true);
  assert.equal(rc.beams.length, 1);
  assert.equal(rc.beams[0].points.length % 2, 0);
  assert.equal(rc.beams[0].color, 'white');
});

test('wrong colour leaves the lantern dark', () => {
  const lv = level({
    emitters: [{ x: 0, y: 2, dir: 'E', color: 'white' }],
    lanterns: [{ x: 3, y: 2, requiredColor: 'red' }],
  });
  const rc = computeLightPaths(lv, []);
  assert.deepEqual(rc.lanternsLit, [false]);
  assert.equal(rc.win, false);
});

test('D1 "/" mirror bends E → N, D2 "\\" bends E → S, only when folded', () => {
  const d1 = level({
    emitters: [{ x: 0, y: 2, dir: 'E', color: 'white' }],
    lanterns: [{ x: 2, y: 0, requiredColor: 'white' }],
    sheets: [mirror(2, 2, 'D1')],
  });
  assert.equal(computeLightPaths(d1, folded(false)).win, false);
  assert.equal(computeLightPaths(d1, folded(true)).win, true);

  const d2 = level({
    emitters: [{ x: 0, y: 0, dir: 'E', color: 'white' }],
    lanterns: [{ x: 2, y: 4, requiredColor: 'white' }],
    sheets: [mirror(2, 0, 'D2')],
  });
  assert.equal(computeLightPaths(d2, folded(false)).win, false);
  assert.equal(computeLightPaths(d2, folded(true)).win, true);
});

test('tint sheets OR their primary into the beam', () => {
  const lv = level({
    emitters: [{ x: 0, y: 2, dir: 'E', color: 'white' }],
    lanterns: [
      { x: 1, y: 2, requiredColor: 'red' },
      { x: 4, y: 2, requiredColor: 'red' },
      { x: 0, y: 0, requiredColor: 'white' },
    ],
    sheets: [{ id: 'tint-red', type: 'tint', color: 'red', anchor: [2, 2], flapOffset: [0, 1], foldAxis: 'H', initialFolded: false }],
  });
  // Lantern at (1,2) sits before the tint: white ≠ red. (2,2) is red after the tint.
  const unfolded = computeLightPaths(lv, folded(false));
  assert.deepEqual(unfolded.lanternsLit, [false, false, false]);
  // Folded: beam becomes red on (2,2), so (4,2) is red, but (1,2) still isn't.
  const foldedState = computeLightPaths(lv, folded(true));
  assert.deepEqual(foldedState.lanternsLit, [false, true, false]);
  assert.equal(foldedState.beams[0].color, 'red');
  // White lantern requires mask 0 ("white") or 7 ("sun white"), never 0|1.
  assert.equal(computeLightPaths(level({
    emitters: [{ x: 0, y: 2, dir: 'E', color: 'white' }],
    lanterns: [{ x: 3, y: 2, requiredColor: 'white' }],
    sheets: [{ id: 't', type: 'tint', color: 'red', anchor: [1, 2], flapOffset: [0, 1], foldAxis: 'H', initialFolded: false }],
  }), folded(true)).win, false);
});

test('red + yellow + blue = sun white, which lights a white lantern', () => {
  const lv = level({
    gridSize: [8, 5],
    emitters: [{ x: 0, y: 2, dir: 'E', color: 'white' }],
    lanterns: [{ x: 7, y: 2, requiredColor: 'white' }],
    sheets: [
      { id: 'r', type: 'tint', color: 'red', anchor: [1, 2], flapOffset: [0, 1], foldAxis: 'H', initialFolded: false },
      { id: 'y', type: 'tint', color: 'yellow', anchor: [3, 2], flapOffset: [0, 1], foldAxis: 'H', initialFolded: false },
      { id: 'b', type: 'tint', color: 'blue', anchor: [5, 2], flapOffset: [0, 1], foldAxis: 'H', initialFolded: false },
    ],
  });
  assert.equal(computeLightPaths(lv, folded(true, true, false)).win, false);
  const rc = computeLightPaths(lv, folded(true, true, true));
  assert.equal(rc.win, true);
});

test('opaque paper absorbs the beam and folded-only', () => {
  const lv = level({
    emitters: [{ x: 0, y: 2, dir: 'E', color: 'white' }],
    lanterns: [{ x: 4, y: 2, requiredColor: 'white' }],
    sheets: [{ id: 'o', type: 'opaque', anchor: [2, 2], flapOffset: [0, 1], foldAxis: 'H', initialFolded: false }],
  });
  assert.equal(computeLightPaths(lv, folded(false)).win, true);
  const rc = computeLightPaths(lv, folded(true));
  assert.equal(rc.win, false);
  // Beam stops at the opaque tile.
  const pts = rc.beams[0].points;
  assert.deepEqual(pts.slice(-2), [2.5, 2.5]);
});

test('splitter consumes the incoming beam and emits two perpendicular branches', () => {
  const lv = level({
    emitters: [{ x: 0, y: 2, dir: 'E', color: 'white' }],
    lanterns: [
      { x: 2, y: 0, requiredColor: 'white' },
      { x: 2, y: 4, requiredColor: 'white' },
      { x: 4, y: 2, requiredColor: 'white' }, // straight ahead: must stay dark
    ],
    sheets: [{ id: 's', type: 'splitter', anchor: [2, 2], flapOffset: [0, 1], foldAxis: 'V', initialFolded: false }],
  });
  const open = computeLightPaths(lv, folded(false));
  assert.equal(open.win, false);
  const rc = computeLightPaths(lv, folded(true));
  assert.deepEqual(rc.lanternsLit, [true, true, false]);
  assert.equal(rc.win, false);
  // Every emitted beam carries one colour mask per point.
  for (const beam of rc.beams) {
    assert.equal(beam.masks.length, beam.points.length / 2);
    assert.ok(beam.masks.every((m) => Number.isInteger(m)));
  }

  // Without the third lantern, the two branches alone complete the room.
  const lv2 = level({
    ...lv,
    lanterns: lv.lanterns.slice(0, 2),
  });
  assert.equal(computeLightPaths(lv2, folded(true)).win, true);
});

test('a splitter branch can carry a split colour into its own lantern', () => {
  const lv = level({
    gridSize: [6, 6],
    emitters: [{ x: 0, y: 2, dir: 'E', color: 'white' }],
    lanterns: [
      { x: 2, y: 0, requiredColor: 'yellow' },
      { x: 4, y: 0, requiredColor: 'white' },
    ],
    sheets: [
      { id: 'tint-y', type: 'tint', color: 'yellow', anchor: [1, 2], flapOffset: [0, 1], foldAxis: 'H', initialFolded: false },
      { id: 'split', type: 'splitter', anchor: [2, 2], flapOffset: [0, 1], foldAxis: 'V', initialFolded: false },
      mirror(4, 0, 'D2'),
    ],
  });
  // E enters splitter → branches N and S. N hits D2 → E toward (4,0) as yellow;
  // white lantern at (4,0) should not accept yellow; (2,0) yellow is hit before the mirror.
  const rc = computeLightPaths(lv, folded(true, true, true));
  assert.deepEqual(rc.lanternsLit, [true, false]);
});

test('touching a Moon Moth fails the win even when every lantern is lit', () => {
  const base = {
    emitters: [{ x: 0, y: 2, dir: 'E', color: 'white' }],
    lanterns: [{ x: 2, y: 0, requiredColor: 'white' }],
    hazards: [{ x: 2, y: 1, type: 'shadowMoth' }],
    sheets: [mirror(2, 2, 'D1')],
  };
  const withMoth = computeLightPaths(level(base), folded(true));
  assert.deepEqual(withMoth.lanternsLit, [true]);
  assert.deepEqual(withMoth.hazardsHit, [true]);
  assert.equal(withMoth.win, false);

  const safe = computeLightPaths(level({ ...base, hazards: [] }), folded(true));
  assert.equal(safe.win, true);
});

test('unfolded sheets are optically inert, folded effect lives on their anchor', () => {
  const lv = level({
    emitters: [{ x: 0, y: 2, dir: 'E', color: 'white' }],
    lanterns: [{ x: 4, y: 2, requiredColor: 'white' }],
    sheets: [mirror(1, 2, 'D1')], // unfolded footprint covers (1,2) and its flap cell
  });
  const rc = computeLightPaths(lv, folded(false));
  assert.equal(rc.win, true);
  // Unfolded sheet's anchor does not bend anything.
  assert.equal(rc.beams.length, 1);
});

test('canFoldSheet blocks a fold when another folded anchor lands on the footprint, and unfolding is always allowed', () => {
  // A anchor (1,1) flap → footprint (1,1),(2,1). B anchor (2,1) sits in A's footprint.
  const lv = level({
    sheets: [
      { id: 'A', type: 'mirror', anchor: [1, 1], flapOffset: [1, 0], foldAxis: 'D1', initialFolded: false },
      { id: 'B', type: 'mirror', anchor: [2, 1], flapOffset: [1, 0], foldAxis: 'D1', initialFolded: false },
    ],
  });
  assert.equal(canFoldSheet(lv, [false, false], 0), true);
  assert.equal(canFoldSheet(lv, [false, true], 0), false, 'B folded blocks A');
  assert.equal(canFoldSheet(lv, [true, false], 0), true, 'unfolding A always allowed');
  assert.equal(canFoldSheet(lv, [true, true], 0), true, 'unfolding A allowed even while B folded');
  assert.equal(canFoldSheet(lv, [true, false], 1), true, 'A anchor (1,1) is not in B footprint');
  assert.equal(canFoldSheet(lv, [false, true], 1), true, 'unfolding B always allowed');
  assert.equal(canFoldSheet(lv, [false, false], 5), false, 'out-of-range index');
  assert.deepEqual(getSheetCells(lv.sheets[0]), [1, 1, 2, 1]);
});

test('three-sheet chain can only be folded from the free end', () => {
  const lv = level({
    gridSize: [6, 5],
    sheets: [
      { id: 'A', type: 'mirror', anchor: [1, 1], flapOffset: [1, 0], foldAxis: 'D1', initialFolded: false },
      { id: 'B', type: 'mirror', anchor: [2, 1], flapOffset: [1, 0], foldAxis: 'D1', initialFolded: false },
      { id: 'C', type: 'mirror', anchor: [3, 1], flapOffset: [1, 0], foldAxis: 'D1', initialFolded: false },
    ],
  });
  // Fold C first: A and B footprints do not contain (3,1) yet.
  assert.equal(canFoldSheet(lv, [false, false, false], 2), true);
  assert.equal(canFoldSheet(lv, [false, false, true], 1), false, 'C folded blocks B');
  assert.equal(canFoldSheet(lv, [false, true, true], 0), false, 'B folded blocks A');
  // Unfold C, then B, then fold A.
  assert.equal(canFoldSheet(lv, [false, true, true], 2), true);
  assert.equal(canFoldSheet(lv, [false, true, false], 1), true);
  assert.equal(canFoldSheet(lv, [false, false, false], 0), true);
});

test('pathological splitter maze stops under the beam and step guards', () => {
  const sheets = [];
  for (let y = 1; y <= 2; y++) {
    for (let x = 1; x <= 2; x++) {
      sheets.push({ id: 's' + x + y, type: 'splitter', anchor: [x, y], flapOffset: [1, 0], foldAxis: 'V', initialFolded: false });
    }
  }
  const lv = level({
    gridSize: [4, 4],
    emitters: [{ x: 0, y: 1, dir: 'E', color: 'white' }],
    sheets,
  });
  const started = Date.now();
  const rc = computeLightPaths(lv, sheets.map(() => true));
  assert.ok(Date.now() - started < 500, 'must resolve quickly');
  assert.ok(rc.beams.length <= MAX_BEAMS + 1);
  for (const beam of rc.beams) {
    assert.ok(beam.points.length / 2 <= MAX_STEPS + 2, 'beam respects trace guard');
  }
  assert.equal(rc.win, false, 'no lanterns → cannot win');
});

test('determinism: identical inputs give identical output', () => {
  const lv = level({
    gridSize: [6, 6],
    emitters: [{ x: 0, y: 2, dir: 'E', color: 'white' }],
    lanterns: [{ x: 2, y: 0, requiredColor: 'yellow' }, { x: 5, y: 0, requiredColor: 'orange' }],
    sheets: [mirror(2, 2, 'D1'), mirror(2, 0, 'D2')],
  });
  const a = JSON.stringify(computeLightPaths(lv, folded(true, true)));
  const b = JSON.stringify(computeLightPaths(lv, folded(true, true)));
  assert.equal(a, b);
});
