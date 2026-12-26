import {
  COLOR_MASKS,
  nameForMask,
  tintMaskFor,
} from './ColorMix.js';

/** Cardinal directions as unit vectors. Screen coordinates: +y is south. */
export const DIRECTIONS = Object.freeze({
  N: Object.freeze({ dx: 0, dy: -1 }),
  E: Object.freeze({ dx: 1, dy: 0 }),
  S: Object.freeze({ dx: 0, dy: 1 }),
  W: Object.freeze({ dx: -1, dy: 0 }),
});

/** Direction indices used by the hot trace loop. */
const DX = Object.freeze([0, 1, 0, -1]);
const DY = Object.freeze([-1, 0, 1, 0]);
const DIR_INDEX = Object.freeze({ N: 0, E: 1, S: 2, W: 3 });

/** 90° mirror reflection tables. D1 = "/" rising diagonal, D2 = "\\". */
const MIRROR_D1 = Object.freeze([1, 0, 3, 2]); // N→E, E→N, S→W, W→S
const MIRROR_D2 = Object.freeze([3, 2, 1, 0]); // N→W, E→S, S→E, W→N

export const MAX_STEPS = 64;
export const MAX_BEAMS = 64;

function mirrorTable(axis) {
  return axis === 'D1' ? MIRROR_D1 : MIRROR_D2;
}

/**
 * Return the two adjacent cells (anchor first) occupied by a sheet while it
 * lies unfolded. flapOffset is a unit cardinal vector.
 */
export function getSheetCells(sheet) {
  const ax = sheet.anchor[0];
  const ay = sheet.anchor[1];
  return [
    ax, ay,
    ax + sheet.flapOffset[0], ay + sheet.flapOffset[1],
  ];
}

export function getSheetFlapCell(sheet) {
  return [sheet.anchor[0] + sheet.flapOffset[0], sheet.anchor[1] + sheet.flapOffset[1]];
}

/**
 * Physical folding rule: unfolding is always possible, but folding a sheet is
 * blocked while any *other folded sheet's anchor cell* lies in this sheet's
 * two-cell landing footprint. Unfold the mound first, then fold this sheet.
 */
export function canFoldSheet(level, foldedStates, sheetIndex) {
  const sheet = level.sheets[sheetIndex];
  if (!sheet) return false;
  if (foldedStates[sheetIndex]) return true; // unfolding
  const cells = getSheetCells(sheet);
  const c0 = cells[0] + ',' + cells[1];
  const c1 = cells[2] + ',' + cells[3];
  for (let i = 0; i < level.sheets.length; i++) {
    if (i === sheetIndex || !foldedStates[i]) continue;
    const other = level.sheets[i];
    const key = other.anchor[0] + ',' + other.anchor[1];
    if (key === c0 || key === c1) return false;
  }
  return true;
}

/**
 * Pure deterministic light simulation.
 *
 * @param {object} level declarative level (see LevelCatalog)
 * @param {boolean[]} foldedStates one boolean per sheet (true = folded/active)
 * @returns {{
 *   beams: Array<{ points:number[], masks:number[], color:string }>,
 *   lanternsLit: boolean[],
 *   hazardsHit: boolean[],
 *   win: boolean,
 *   lanternCount: number,
 *   hazardCount: number
 * }}
 */
export function computeLightPaths(level, foldedStates) {
  const cols = level.gridSize[0];
  const rows = level.gridSize[1];
  const cellCount = cols * rows;

  // --- Static cell lookups (tiny grids; indexed typed arrays avoid Map churn).
  const blocks = new Uint8Array(cellCount);
  for (let i = 0; i < (level.blocks?.length ?? 0); i++) {
    const b = level.blocks[i];
    blocks[b.y * cols + b.x] = 1;
  }

  const hazardAt = new Int16Array(cellCount).fill(-1);
  const hazardCount = level.hazards?.length ?? 0;
  for (let i = 0; i < hazardCount; i++) {
    const h = level.hazards[i];
    hazardAt[h.y * cols + h.x] = i;
  }

  const lanternAt = new Int16Array(cellCount).fill(-1);
  const lanternCount = level.lanterns?.length ?? 0;
  for (let i = 0; i < lanternCount; i++) {
    const l = level.lanterns[i];
    lanternAt[l.y * cols + l.x] = i;
  }

  // Folded sheets indexed by anchor cell. Each entry is a linked list head
  // into `nextSheet` (keeps this function allocation-light and order-stable).
  const sheetHead = new Int16Array(cellCount).fill(-1);
  const nextSheet = new Int16Array(level.sheets.length).fill(-1);
  for (let i = level.sheets.length - 1; i >= 0; i--) {
    if (!foldedStates[i]) continue;
    const a = level.sheets[i].anchor;
    const idx = a[1] * cols + a[0];
    nextSheet[i] = sheetHead[idx];
    sheetHead[idx] = i;
  }

  const lanternsLit = new Array(lanternCount).fill(false);
  const hazardsHit = new Array(hazardCount).fill(false);
  const beams = [];

  // Fixed-size trace queue: each entry is a branch in flight. Reused across
  // emitters to avoid GC pressure during 60 FPS hint scrubbing.
  const queue = [];
  for (let i = 0; i < MAX_BEAMS; i++) {
    queue.push({ x: 0, y: 0, dir: 0, mask: 0, points: [], masks: [], seen: new Set(), steps: 0 });
  }
  let beamBudget = MAX_BEAMS;

  for (let e = 0; e < level.emitters.length; e++) {
    const emitter = level.emitters[e];
    const startMask = COLOR_MASKS[emitter.color] ?? 0;
    const startDir = DIR_INDEX[emitter.dir];
    const startX = emitter.x;
    const startY = emitter.y;

    queue[0].x = startX;
    queue[0].y = startY;
    queue[0].dir = startDir;
    queue[0].mask = startMask;
    queue[0].points.length = 0;
    queue[0].masks.length = 0;
    queue[0].points.push(startX + 0.5, startY + 0.5);
    queue[0].masks.push(startMask);
    queue[0].seen.clear();
    queue[0].steps = 0;
    let qHead = 0;
    let qTail = 1;

    while (qHead < qTail) {
      const branch = queue[qHead++];
      let x = branch.x;
      let y = branch.y;
      let dir = branch.dir;
      let mask = branch.mask;
      const points = branch.points;
      const masks = branch.masks;
      const seen = branch.seen;
      let steps = branch.steps;
      let stopped = false;

      while (!stopped) {
        if (steps >= MAX_STEPS) break;
        const key = x + ',' + y + ',' + dir + ',' + mask;
        if (seen.has(key)) break;
        seen.add(key);
        steps++;

        const nx = x + DX[dir];
        const ny = y + DY[dir];

        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) {
          // End exactly on the board edge instead of stopping mid-tile.
          points.push(x + 0.5 + DX[dir] * 0.5, y + 0.5 + DY[dir] * 0.5);
          masks.push(mask);
          break;
        }

        x = nx;
        y = ny;
        points.push(x + 0.5, y + 0.5);
        masks.push(mask);

        const idx = y * cols + x;

        if (blocks[idx]) {
          stopped = true;
          break;
        }

        // Apply every folded sheet anchored on this tile in sheet order.
        let outDirs = null; // null → continue in `dir`; array → splitter branches
        let opaque = false;
        for (let s = sheetHead[idx]; s !== -1; s = nextSheet[s]) {
          const sheet = level.sheets[s];
          if (sheet.type === 'mirror') {
            dir = mirrorTable(sheet.foldAxis)[dir];
          } else if (sheet.type === 'tint') {
            mask = (mask | tintMaskFor(sheet.color)) & 7;
          } else if (sheet.type === 'opaque') {
            opaque = true;
            break;
          } else if (sheet.type === 'splitter') {
            // T-junction prism: incoming beam leaves as two perpendicular beams.
            outDirs = [(dir + 1) & 3, (dir + 3) & 3];
          }
        }

        if (!opaque) {
          const litIdx = lanternAt[idx];
          if (litIdx !== -1 && nameForMask(mask) === level.lanterns[litIdx].requiredColor) {
            lanternsLit[litIdx] = true;
          }
          const hzIdx = hazardAt[idx];
          if (hzIdx !== -1) hazardsHit[hzIdx] = true;
        }

        // Update the freshly appended point's outgoing colour (the previous
        // segment keeps the colour it had while crossing into this tile).
        masks[masks.length - 1] = mask;

        if (opaque) {
          stopped = true;
          break;
        }

        if (outDirs) {
          const before = points.length;
          let forked = false;

          // First branch continues inline; extra branches are queued.
          if (beamBudget <= 0 || qTail >= MAX_BEAMS) {
            stopped = true;
            break;
          }
          for (let d = 0; d < outDirs.length; d++) {
            if (d === 0) {
              dir = outDirs[0];
              continue;
            }
            const slot = queue[qTail++];
            slot.x = x;
            slot.y = y;
            slot.dir = outDirs[d];
            slot.mask = mask;
            slot.points.length = 0;
            slot.masks.length = 0;
            for (let p = 0; p < before; p++) {
              slot.points.push(points[p]);
            }
            for (let p = 0; p < masks.length; p++) {
              slot.masks.push(masks[p]);
            }
            slot.seen.clear();
            for (const seenKey of seen) slot.seen.add(seenKey);
            slot.steps = steps;
            beamBudget--;
            forked = true;
          }
          if (!forked) {
            // only one output (defensive; splitter always yields two)
            dir = outDirs[0];
          }
        }
      }

      beams.push({
        points: points.slice(),
        masks: masks.slice(),
        color: nameForMask(mask),
        origin: emitter.color,
      });
    }
  }

  let allLit = true;
  for (let i = 0; i < lanternsLit.length; i++) {
    if (!lanternsLit[i]) { allLit = false; break; }
  }
  let anyHazard = false;
  for (let i = 0; i < hazardsHit.length; i++) {
    if (hazardsHit[i]) { anyHazard = true; break; }
  }

  return {
    beams,
    lanternsLit,
    hazardsHit,
    win: lanternCount > 0 && allLit && !anyHazard,
    lanternCount,
    hazardCount,
  };
}

export function directionToIndex(dir) {
  return DIR_INDEX[dir] ?? 0;
}

export function indexToVector(index) {
  return { dx: DX[index & 3], dy: DY[index & 3] };
}
