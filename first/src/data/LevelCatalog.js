/**
 * Handcrafted campaign - 15 levels, ordered as a wordless difficulty curve.
 *
 * Level schema
 * ------------
 * {
 *   id: number, title: string, gridSize: [cols, rows], parMoves: number,
 *   emitters: [{ x, y, dir: 'N'|'E'|'S'|'W', color: 'white'|'red'|'yellow'|'blue' }],
 *   lanterns: [{ x, y, requiredColor: 'white'|'red'|'yellow'|'orange'|'blue'|'purple'|'green' }],
 *   hazards: [{ x, y, type: 'shadowMoth' }],
 *   blocks: [{ x, y }],
 *   sheets: [{
 *     id, type: 'mirror'|'tint'|'opaque'|'splitter',
 *     color?: 'red'|'yellow'|'blue',                // tint only
 *     anchor: [x, y], flapOffset: [dx, dy],          // unit cardinal landing vector
 *     foldAxis: 'H'|'V'|'D1'|'D2',                   // mirrors: D1 "/" or D2 "\"; others: H|V
 *     initialFolded: boolean
 *   }]
 * }
 *
 * `flapOffset` also describes the unfolded two-tile footprint. Folding lands
 * the flap on `anchor`. A folded sheet's active effect lives on its anchor.
 */
export const LEVEL_CATALOG = Object.freeze([
  // ───────────────────────────────────────────────────────────── 1 · onboarding
  {
    id: 1,
    title: 'First Crease',
    gridSize: [6, 6],
    parMoves: 1,
    emitters: [{ x: 0, y: 1, dir: 'E', color: 'white' }],
    lanterns: [{ x: 2, y: 0, requiredColor: 'white' }],
    hazards: [],
    blocks: [],
    sheets: [
      {
        id: 'mirror-dawn',
        type: 'mirror',
        anchor: [2, 1],
        flapOffset: [0, 1],
        foldAxis: 'D1',
        initialFolded: false,
      },
    ],
  },

  // ───────────────────────────────────────────────────────────── 2 · two mirrors
  {
    id: 2,
    title: 'Around Oak',
    gridSize: [6, 6],
    parMoves: 2,
    emitters: [{ x: 0, y: 3, dir: 'E', color: 'white' }],
    lanterns: [{ x: 3, y: 1, requiredColor: 'white' }],
    hazards: [],
    blocks: [{ x: 2, y: 3 }],
    sheets: [
      {
        id: 'mirror-elm',
        type: 'mirror',
        anchor: [1, 3],
        flapOffset: [0, 1],
        foldAxis: 'D1',
        initialFolded: false,
      },
      {
        id: 'mirror-oak',
        type: 'mirror',
        anchor: [1, 1],
        flapOffset: [0, -1],
        foldAxis: 'D1',
        initialFolded: false,
      },
    ],
  },

  // ───────────────────────────────────────────────────────────── 3 · red glass + bounces
  {
    id: 3,
    title: 'Rose Window',
    gridSize: [6, 6],
    parMoves: 3,
    emitters: [{ x: 0, y: 1, dir: 'E', color: 'white' }],
    lanterns: [{ x: 1, y: 4, requiredColor: 'red' }],
    hazards: [],
    blocks: [],
    sheets: [
      {
        id: 'mirror-glass',
        type: 'mirror',
        anchor: [2, 1],
        flapOffset: [0, -1],
        foldAxis: 'D2',
        initialFolded: false,
      },
      {
        id: 'glass-rose',
        type: 'tint',
        color: 'red',
        anchor: [2, 3],
        flapOffset: [-1, 0],
        foldAxis: 'H',
        initialFolded: false,
      },
      {
        id: 'mirror-sill',
        type: 'mirror',
        anchor: [2, 4],
        flapOffset: [1, 0],
        foldAxis: 'D1',
        initialFolded: false,
      },
    ],
  },

  // ───────────────────────────────────────────────────────────── 4 · first mix: red + yellow
  {
    id: 4,
    title: 'Amber Prism',
    gridSize: [6, 6],
    parMoves: 3,
    emitters: [{ x: 0, y: 0, dir: 'E', color: 'white' }],
    lanterns: [{ x: 2, y: 5, requiredColor: 'orange' }],
    hazards: [],
    blocks: [],
    sheets: [
      {
        id: 'mirror-crown',
        type: 'mirror',
        anchor: [2, 0],
        flapOffset: [1, 0],
        foldAxis: 'D2',
        initialFolded: false,
      },
      {
        id: 'glass-ember',
        type: 'tint',
        color: 'red',
        anchor: [2, 2],
        flapOffset: [1, 0],
        foldAxis: 'H',
        initialFolded: false,
      },
      {
        id: 'glass-saffron',
        type: 'tint',
        color: 'yellow',
        anchor: [2, 3],
        flapOffset: [-1, 0],
        foldAxis: 'V',
        initialFolded: false,
      },
    ],
  },

  // ───────────────────────────────────────────────────────────── 5 · two independent beams
  {
    id: 5,
    title: 'Twin Lanterns',
    gridSize: [6, 6],
    parMoves: 3,
    emitters: [
      { x: 0, y: 0, dir: 'E', color: 'white' },
      { x: 5, y: 5, dir: 'N', color: 'blue' },
    ],
    lanterns: [
      { x: 2, y: 2, requiredColor: 'white' },
      { x: 3, y: 1, requiredColor: 'blue' },
    ],
    hazards: [],
    blocks: [],
    sheets: [
      {
        id: 'mirror-north',
        type: 'mirror',
        anchor: [2, 0],
        flapOffset: [1, 0],
        foldAxis: 'D2',
        initialFolded: false,
      },
      {
        id: 'mirror-east',
        type: 'mirror',
        anchor: [5, 4],
        flapOffset: [-1, 0],
        foldAxis: 'D2',
        initialFolded: false,
      },
      {
        id: 'mirror-bend',
        type: 'mirror',
        anchor: [3, 4],
        flapOffset: [0, -1],
        foldAxis: 'D2',
        initialFolded: false,
      },
    ],
  },

  // ───────────────────────────────────────────────────────────── 6 · blue + yellow = green
  {
    id: 6,
    title: 'Fern Glade',
    gridSize: [6, 6],
    parMoves: 3,
    emitters: [{ x: 5, y: 0, dir: 'S', color: 'blue' }],
    lanterns: [{ x: 3, y: 2, requiredColor: 'green' }],
    hazards: [],
    blocks: [],
    sheets: [
      {
        id: 'glass-sunleaf',
        type: 'tint',
        color: 'yellow',
        anchor: [5, 2],
        flapOffset: [-1, 0],
        foldAxis: 'V',
        initialFolded: false,
      },
      {
        id: 'mirror-fern',
        type: 'mirror',
        anchor: [5, 4],
        flapOffset: [-1, 0],
        foldAxis: 'D1',
        initialFolded: false,
      },
      {
        id: 'mirror-bracken',
        type: 'mirror',
        anchor: [3, 4],
        flapOffset: [0, -1],
        foldAxis: 'D2',
        initialFolded: false,
      },
    ],
  },

  // ───────────────────────────────────────────────────────────── 7 · opaque cardstock + shadow moth
  {
    id: 7,
    title: 'Moth Watch',
    gridSize: [6, 6],
    parMoves: 3,
    emitters: [
      { x: 0, y: 5, dir: 'E', color: 'white' },
      { x: 0, y: 0, dir: 'E', color: 'white' },
    ],
    lanterns: [{ x: 1, y: 3, requiredColor: 'white' }],
    hazards: [{ x: 5, y: 5, type: 'shadowMoth' }],
    blocks: [],
    sheets: [
      {
        id: 'card-night',
        type: 'opaque',
        anchor: [4, 5],
        flapOffset: [0, -1],
        foldAxis: 'H',
        initialFolded: false,
      },
      {
        id: 'mirror-moth',
        type: 'mirror',
        anchor: [2, 0],
        flapOffset: [1, 0],
        foldAxis: 'D2',
        initialFolded: false,
      },
      {
        id: 'mirror-lantern',
        type: 'mirror',
        anchor: [2, 3],
        flapOffset: [1, 0],
        foldAxis: 'D1',
        initialFolded: false,
      },
    ],
  },

  // ───────────────────────────────────────────────────────────── 8 · first overlap (unfold before fold)
  {
    id: 8,
    title: 'Layered Secret',
    gridSize: [6, 6],
    parMoves: 3,
    emitters: [{ x: 0, y: 2, dir: 'E', color: 'white' }],
    lanterns: [{ x: 4, y: 0, requiredColor: 'white' }],
    hazards: [{ x: 4, y: 2, type: 'shadowMoth' }],
    blocks: [],
    sheets: [
      {
        id: 'mirror-rise',
        type: 'mirror',
        anchor: [2, 2],
        flapOffset: [1, 0],
        foldAxis: 'D1',
        initialFolded: false,
      },
      {
        id: 'card-veil',
        type: 'opaque',
        anchor: [3, 2],
        flapOffset: [0, 1],
        foldAxis: 'H',
        initialFolded: true,
      },
      {
        id: 'mirror-crest',
        type: 'mirror',
        anchor: [2, 0],
        flapOffset: [-1, 0],
        foldAxis: 'D1',
        initialFolded: false,
      },
    ],
  },

  // ───────────────────────────────────────────────────────────── 9 · prism colours: purple & orange
  {
    id: 9,
    title: 'Dusk Prism',
    gridSize: [6, 6],
    parMoves: 3,
    emitters: [
      { x: 0, y: 2, dir: 'E', color: 'blue' },
      { x: 5, y: 5, dir: 'N', color: 'red' },
    ],
    lanterns: [
      { x: 5, y: 2, requiredColor: 'purple' },
      { x: 2, y: 1, requiredColor: 'orange' },
    ],
    hazards: [{ x: 5, y: 0, type: 'shadowMoth' }],
    blocks: [],
    sheets: [
      {
        id: 'glass-violet',
        type: 'tint',
        color: 'red',
        anchor: [2, 2],
        flapOffset: [0, 1],
        foldAxis: 'H',
        initialFolded: false,
      },
      {
        id: 'glass-amber',
        type: 'tint',
        color: 'yellow',
        anchor: [5, 3],
        flapOffset: [-1, 0],
        foldAxis: 'V',
        initialFolded: false,
      },
      {
        id: 'mirror-dusk',
        type: 'mirror',
        anchor: [5, 1],
        flapOffset: [0, -1],
        foldAxis: 'D2',
        initialFolded: false,
      },
      {
        // A shutter that must stay open: folding it swallows the orange beam
        // before it can reach the orange lantern at (2,1).
        id: 'shutter-dusk',
        type: 'opaque',
        anchor: [4, 1],
        flapOffset: [-1, 0],
        foldAxis: 'V',
        initialFolded: false,
      },
    ],
  },

  // ───────────────────────────────────────────────────────────── 10 · introduce prism splitter
  {
    id: 10,
    title: 'Prism Dawn',
    gridSize: [6, 6],
    parMoves: 3,
    emitters: [{ x: 0, y: 3, dir: 'E', color: 'white' }],
    lanterns: [
      { x: 4, y: 1, requiredColor: 'white' },
      { x: 4, y: 4, requiredColor: 'white' },
    ],
    hazards: [],
    blocks: [],
    sheets: [
      {
        id: 'splitter-dawn',
        type: 'splitter',
        anchor: [2, 3],
        flapOffset: [-1, 0],
        foldAxis: 'V',
        initialFolded: false,
      },
      {
        id: 'mirror-petal',
        type: 'mirror',
        anchor: [2, 1],
        flapOffset: [0, -1],
        foldAxis: 'D1',
        initialFolded: false,
      },
      {
        id: 'mirror-bough',
        type: 'mirror',
        anchor: [2, 4],
        flapOffset: [-1, 0],
        foldAxis: 'D2',
        initialFolded: false,
      },
    ],
  },

  // ───────────────────────────────────────────────────────────── 11 · splitter + two tint filters
  {
    id: 11,
    title: 'Twin Rivers',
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
      {
        id: 'splitter-river',
        type: 'splitter',
        anchor: [2, 3],
        flapOffset: [-1, 0],
        foldAxis: 'V',
        initialFolded: false,
      },
      {
        id: 'glass-lemon',
        type: 'tint',
        color: 'yellow',
        anchor: [2, 1],
        flapOffset: [1, 0],
        foldAxis: 'H',
        initialFolded: false,
      },
      {
        id: 'glass-plum',
        type: 'tint',
        color: 'red',
        anchor: [2, 4],
        flapOffset: [0, 1],
        foldAxis: 'V',
        initialFolded: false,
      },
    ],
  },

  // ───────────────────────────────────────────────────────────── 12 · prism tree, 3 lanterns
  {
    id: 12,
    title: 'Triad Beacon',
    gridSize: [6, 6],
    parMoves: 4,
    emitters: [{ x: 0, y: 2, dir: 'E', color: 'yellow' }],
    lanterns: [
      { x: 2, y: 0, requiredColor: 'green' },
      { x: 0, y: 4, requiredColor: 'orange' },
      { x: 4, y: 4, requiredColor: 'orange' },
    ],
    hazards: [],
    blocks: [],
    sheets: [
      {
        id: 'splitter-crown',
        type: 'splitter',
        anchor: [2, 2],
        flapOffset: [-1, 0],
        foldAxis: 'V',
        initialFolded: false,
      },
      {
        id: 'glass-gold',
        type: 'tint',
        color: 'blue',
        anchor: [2, 1],
        flapOffset: [1, 0],
        foldAxis: 'H',
        initialFolded: false,
      },
      {
        id: 'glass-coral',
        type: 'tint',
        color: 'red',
        anchor: [2, 3],
        flapOffset: [-1, 0],
        foldAxis: 'V',
        initialFolded: false,
      },
      {
        id: 'splitter-hearth',
        type: 'splitter',
        anchor: [2, 4],
        flapOffset: [0, 1],
        foldAxis: 'H',
        initialFolded: false,
      },
    ],
  },

  // ───────────────────────────────────────────────────────────── 13 · overlap: unfold the blocker, then mix
  {
    id: 13,
    title: 'Nesting Cranes',
    gridSize: [6, 6],
    parMoves: 4,
    emitters: [{ x: 0, y: 0, dir: 'E', color: 'white' }],
    lanterns: [{ x: 2, y: 4, requiredColor: 'orange' }],
    hazards: [],
    blocks: [],
    sheets: [
      {
        id: 'mirror-arch',
        type: 'mirror',
        anchor: [2, 0],
        flapOffset: [1, 0],
        foldAxis: 'D2',
        initialFolded: false,
      },
      {
        id: 'card-veil-a',
        type: 'opaque',
        anchor: [3, 0],
        flapOffset: [0, 1],
        foldAxis: 'H',
        initialFolded: true,
      },
      {
        id: 'glass-ember',
        type: 'tint',
        color: 'red',
        anchor: [2, 2],
        flapOffset: [-1, 0],
        foldAxis: 'V',
        initialFolded: false,
      },
      {
        id: 'glass-saffron',
        type: 'tint',
        color: 'yellow',
        anchor: [2, 3],
        flapOffset: [1, 0],
        foldAxis: 'H',
        initialFolded: false,
      },
    ],
  },

  // ───────────────────────────────────────────────────────────── 14 · double-layer overlap + prism
  {
    id: 14,
    title: 'Folded Echo',
    gridSize: [6, 6],
    parMoves: 5,
    emitters: [{ x: 0, y: 3, dir: 'E', color: 'blue' }],
    lanterns: [
      { x: 2, y: 0, requiredColor: 'green' },
      { x: 2, y: 5, requiredColor: 'purple' },
    ],
    hazards: [],
    blocks: [],
    sheets: [
      {
        id: 'splitter-echo',
        type: 'splitter',
        anchor: [2, 3],
        flapOffset: [-1, 0],
        foldAxis: 'V',
        initialFolded: false,
      },
      {
        id: 'card-veil-one',
        type: 'opaque',
        anchor: [1, 3],
        flapOffset: [0, -1],
        foldAxis: 'H',
        initialFolded: true,
      },
      {
        id: 'glass-fern',
        type: 'tint',
        color: 'yellow',
        anchor: [2, 1],
        flapOffset: [1, 0],
        foldAxis: 'H',
        initialFolded: false,
      },
      {
        id: 'glass-plum',
        type: 'tint',
        color: 'red',
        anchor: [2, 4],
        flapOffset: [-1, 0],
        foldAxis: 'V',
        initialFolded: false,
      },
      {
        id: 'card-veil-two',
        type: 'opaque',
        anchor: [1, 4],
        flapOffset: [1, 0],
        foldAxis: 'H',
        initialFolded: true,
      },
    ],
  },

  // ───────────────────────────────────────────────────────────── 15 · master puzzle: overlap + splitter + mix + shadow
  {
    id: 15,
    title: 'Shadow Mastery',
    gridSize: [6, 6],
    parMoves: 6,
    emitters: [
      { x: 0, y: 0, dir: 'E', color: 'blue' },
      { x: 0, y: 5, dir: 'E', color: 'white' },
    ],
    lanterns: [
      { x: 0, y: 2, requiredColor: 'green' },
      { x: 5, y: 2, requiredColor: 'purple' },
    ],
    hazards: [{ x: 5, y: 5, type: 'shadowMoth' }],
    blocks: [],
    sheets: [
      {
        id: 'mirror-heron',
        type: 'mirror',
        anchor: [2, 0],
        flapOffset: [1, 0],
        foldAxis: 'D2',
        initialFolded: false,
      },
      {
        id: 'card-veil',
        type: 'opaque',
        anchor: [3, 0],
        flapOffset: [0, 1],
        foldAxis: 'V',
        initialFolded: true,
      },
      {
        id: 'splitter-moon',
        type: 'splitter',
        anchor: [2, 2],
        flapOffset: [0, -1],
        foldAxis: 'V',
        initialFolded: false,
      },
      {
        id: 'glass-moss',
        type: 'tint',
        color: 'yellow',
        anchor: [1, 2],
        flapOffset: [0, -1],
        foldAxis: 'H',
        initialFolded: false,
      },
      {
        id: 'glass-orchid',
        type: 'tint',
        color: 'red',
        anchor: [4, 2],
        flapOffset: [0, 1],
        foldAxis: 'V',
        initialFolded: false,
      },
      {
        id: 'card-night',
        type: 'opaque',
        anchor: [4, 5],
        flapOffset: [0, -1],
        foldAxis: 'H',
        initialFolded: false,
      },
    ],
  },

  // ─────────────────────────────────────────────────────── 16 · master: split around danger
  {
    id: 16,
    title: 'Moth Prism',
    gridSize: [7, 7],
    parMoves: 3,
    emitters: [{ x: 0, y: 3, dir: 'E', color: 'white' }],
    lanterns: [
      { x: 5, y: 1, requiredColor: 'white' },
      { x: 5, y: 5, requiredColor: 'white' },
    ],
    hazards: [{ x: 3, y: 3, type: 'shadowMoth' }],
    blocks: [],
    sheets: [
      { id: 'splitter-master', type: 'splitter', anchor: [2, 3], flapOffset: [0, -1], foldAxis: 'V', initialFolded: false },
      { id: 'mirror-m1', type: 'mirror', anchor: [2, 1], flapOffset: [-1, 0], foldAxis: 'D1', initialFolded: false },
      { id: 'mirror-m2', type: 'mirror', anchor: [2, 5], flapOffset: [-1, 0], foldAxis: 'D2', initialFolded: false },
      { id: 'card-m1', type: 'opaque', anchor: [4, 3], flapOffset: [0, -1], foldAxis: 'H', initialFolded: true },
    ],
  },

  // ─────────────────────────────────────────────────────── 17 · master: colour discipline
  {
    id: 17,
    title: 'Poisoned Orchard',
    gridSize: [6, 6],
    parMoves: 6,
    emitters: [
      { x: 0, y: 0, dir: 'S', color: 'white' },
      { x: 5, y: 5, dir: 'N', color: 'red' }
    ],
    lanterns: [{ x: 2, y: 4, requiredColor: 'blue' }],
    hazards: [{ x: 5, y: 1, type: 'shadowMoth' }],
    blocks: [],
    sheets: [
      { id: 'mirror-1', type: 'mirror', anchor: [0, 1], flapOffset: [0, 1], foldAxis: 'D2', initialFolded: false },
      { id: 'mirror-2', type: 'mirror', anchor: [1, 1], flapOffset: [0, -1], foldAxis: 'D2', initialFolded: false },
      { id: 'tint-1', type: 'tint', anchor: [1, 2], flapOffset: [-1, 0], foldAxis: 'V', initialFolded: false, color: 'blue' },
      { id: 'mirror-3', type: 'mirror', anchor: [1, 4], flapOffset: [0, 1], foldAxis: 'D2', initialFolded: false },
      { id: 'opaque-shield', type: 'opaque', anchor: [5, 3], flapOffset: [-1, 0], foldAxis: 'H', initialFolded: false },
      { id: 'opaque-veil', type: 'opaque', anchor: [1, 5], flapOffset: [1, 0], foldAxis: 'H', initialFolded: true }
    ]
  },

  // ─────────────────────────────────────────────────────── 18 · master: hidden route
  {
    id: 18,
    title: 'Twin Braziers',
    gridSize: [6, 6],
    parMoves: 6,
    emitters: [
      { x: 5, y: 0, dir: 'S', color: 'red' },
      { x: 0, y: 5, dir: 'E', color: 'white' }
    ],
    lanterns: [{ x: 3, y: 2, requiredColor: 'white' }],
    hazards: [{ x: 4, y: 5, type: 'shadowMoth' }],
    blocks: [],
    sheets: [
      { id: 'tint-1', type: 'tint', anchor: [5, 1], flapOffset: [-1, 0], foldAxis: 'V', initialFolded: false, color: 'blue' },
      { id: 'tint-2', type: 'tint', anchor: [5, 2], flapOffset: [-1, 0], foldAxis: 'H', initialFolded: false, color: 'yellow' },
      { id: 'mirror-1', type: 'mirror', anchor: [5, 3], flapOffset: [0, 1], foldAxis: 'D1', initialFolded: false },
      { id: 'mirror-2', type: 'mirror', anchor: [3, 3], flapOffset: [0, 1], foldAxis: 'D2', initialFolded: false },
      { id: 'opaque-shield', type: 'opaque', anchor: [2, 5], flapOffset: [0, -1], foldAxis: 'V', initialFolded: false },
      { id: 'opaque-veil', type: 'opaque', anchor: [5, 4], flapOffset: [0, 1], foldAxis: 'H', initialFolded: true }
    ]
  },

  // ─────────────────────────────────────────────────────── 19 · master: locked route
  {
    id: 19,
    title: 'The Locked Gate',
    gridSize: [6, 6],
    parMoves: 6,
    emitters: [
      { x: 0, y: 3, dir: 'E', color: 'blue' },
      { x: 5, y: 2, dir: 'W', color: 'red' }
    ],
    lanterns: [{ x: 5, y: 4, requiredColor: 'white' }],
    hazards: [{ x: 1, y: 2, type: 'shadowMoth' }],
    blocks: [],
    sheets: [
      { id: 'mirror-1', type: 'mirror', anchor: [1, 3], flapOffset: [1, 0], foldAxis: 'D2', initialFolded: false },
      { id: 'mirror-2', type: 'mirror', anchor: [1, 4], flapOffset: [1, 0], foldAxis: 'D2', initialFolded: false },
      { id: 'tint-1', type: 'tint', anchor: [3, 4], flapOffset: [0, 1], foldAxis: 'H', initialFolded: false, color: 'yellow' },
      { id: 'tint-2', type: 'tint', anchor: [4, 4], flapOffset: [0, -1], foldAxis: 'V', initialFolded: false, color: 'red' },
      { id: 'opaque-shield', type: 'opaque', anchor: [2, 2], flapOffset: [0, -1], foldAxis: 'H', initialFolded: false },
      { id: 'opaque-veil', type: 'opaque', anchor: [2, 1], flapOffset: [0, -1], foldAxis: 'V', initialFolded: true }
    ]
  },

  // ─────────────────────────────────────────────────────── 20 · master: grand finale
  {
    id: 20,
    title: 'The Grand Orrery',
    gridSize: [6, 6],
    parMoves: 6,
    emitters: [
      { x: 4, y: 5, dir: 'N', color: 'red' },
      { x: 0, y: 2, dir: 'E', color: 'white' }
    ],
    lanterns: [{ x: 1, y: 3, requiredColor: 'purple' }],
    hazards: [{ x: 4, y: 2, type: 'shadowMoth' }],
    blocks: [],
    sheets: [
      { id: 'mirror-1', type: 'mirror', anchor: [4, 4], flapOffset: [0, -1], foldAxis: 'D2', initialFolded: false },
      { id: 'mirror-2', type: 'mirror', anchor: [3, 4], flapOffset: [-1, 0], foldAxis: 'D2', initialFolded: false },
      { id: 'mirror-3', type: 'mirror', anchor: [3, 3], flapOffset: [1, 0], foldAxis: 'D2', initialFolded: false },
      { id: 'tint-1', type: 'tint', anchor: [2, 3], flapOffset: [0, 1], foldAxis: 'H', initialFolded: false, color: 'blue' },
      { id: 'opaque-shield', type: 'opaque', anchor: [2, 2], flapOffset: [0, -1], foldAxis: 'V', initialFolded: false },
      { id: 'opaque-veil', type: 'opaque', anchor: [2, 1], flapOffset: [0, -1], foldAxis: 'H', initialFolded: true }
    ]
  },
]);

export const CAMPAIGN_CORE_COUNT = 15;
export const MASTER_LEVEL_COUNT = 5;
export const CAMPAIGN_LEVEL_COUNT = LEVEL_CATALOG.length; // 20 handcrafted total (15 core + 5 master)


/**
 * Structural validation. Pure data in, report out - no browser APIs.
 * @returns {{valid:boolean, errors:string[]}}
 */
export function validateLevel(level) {
  const errors = [];
  const need = (cond, msg) => { if (!cond) errors.push(msg); };

  need(level && typeof level === 'object', 'Level must be an object');
  if (!level || typeof level !== 'object') return { valid: false, errors };

  need(Number.isInteger(level.id) && level.id > 0, 'id must be a positive integer');
  need(typeof level.title === 'string' && level.title.trim().length > 0, 'title is required');
  need(Array.isArray(level.gridSize) && level.gridSize.length === 2, 'gridSize must be [cols, rows]');
  const cols = level.gridSize?.[0];
  const rows = level.gridSize?.[1];
  need(Number.isInteger(cols) && cols >= 5 && cols <= 8, 'gridSize cols must be 5-8');
  need(Number.isInteger(rows) && rows >= 5 && rows <= 8, 'gridSize rows must be 5-8');
  need(Number.isInteger(level.parMoves) && level.parMoves >= 0, 'parMoves must be a non-negative integer');

  const inBounds = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < cols && y >= 0 && y < rows;
  const key = (x, y) => x + ',' + y;
  const occupiedAnchors = new Set();
  const kindsAtAnchor = new Map();

  for (const field of ['emitters', 'lanterns', 'hazards', 'blocks', 'sheets']) {
    need(Array.isArray(level[field]), `${field} must be an array`);
  }
  if (errors.length) return { valid: false, errors };

  need(level.emitters.length >= 1, 'at least one emitter is required');
  need(level.lanterns.length >= 1, 'at least one lantern is required');
  need(level.sheets.length <= 12, 'at most 12 sheets fit the BFS solver');

  const DIRS = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
  const EMITTER_COLORS = new Set(['white', 'red', 'yellow', 'blue']);
  const LANTERN_COLORS = new Set(['white', 'red', 'yellow', 'blue', 'orange', 'green', 'purple']);
  const TINT_COLORS = new Set(['red', 'yellow', 'blue']);

  level.emitters.forEach((e, i) => {
    need(inBounds(e.x, e.y), `emitter[${i}] out of bounds`);
    need(Object.hasOwn(DIRS, e.dir), `emitter[${i}] has invalid dir`);
    need(EMITTER_COLORS.has(e.color), `emitter[${i}] has invalid color`);
    const k = key(e.x, e.y);
    need(!occupiedAnchors.has(k), `cell ${k} has more than one fixture/sheet anchor`);
    occupiedAnchors.add(k);
    kindsAtAnchor.set(k, 'emitter');
  });

  level.lanterns.forEach((l, i) => {
    need(inBounds(l.x, l.y), `lantern[${i}] out of bounds`);
    need(LANTERN_COLORS.has(l.requiredColor), `lantern[${i}] has invalid requiredColor`);
    const k = key(l.x, l.y);
    need(!occupiedAnchors.has(k), `cell ${k} has more than one fixture/sheet anchor`);
    occupiedAnchors.add(k);
    kindsAtAnchor.set(k, 'lantern');
  });

  level.hazards.forEach((h, i) => {
    need(inBounds(h.x, h.y), `hazard[${i}] out of bounds`);
    need(h.type === 'shadowMoth', `hazard[${i}] must be type shadowMoth`);
    const k = key(h.x, h.y);
    need(!occupiedAnchors.has(k), `cell ${k} has more than one fixture/sheet anchor`);
    occupiedAnchors.add(k);
    kindsAtAnchor.set(k, 'hazard');
  });

  const blockSet = new Set();
  level.blocks.forEach((b, i) => {
    need(inBounds(b.x, b.y), `block[${i}] out of bounds`);
    const k = key(b.x, b.y);
    need(!occupiedAnchors.has(k), `cell ${k} has more than one fixture/sheet anchor`);
    occupiedAnchors.add(k);
    kindsAtAnchor.set(k, 'block');
    blockSet.add(k);
  });

  const sheetIds = new Set();
  const footprints = [];
  level.sheets.forEach((s, i) => {
    const label = `sheet[${i}] "${s.id}"`;
    need(typeof s.id === 'string' && s.id.length > 0, `sheet[${i}] needs an id`);
    need(!sheetIds.has(s.id), `${label} id is duplicated`);
    sheetIds.add(s.id);
    need(['mirror', 'tint', 'opaque', 'splitter'].includes(s.type), `${label} has invalid type`);
    need(Array.isArray(s.anchor) && inBounds(s.anchor[0], s.anchor[1]), `${label} anchor out of bounds`);
    need(Array.isArray(s.flapOffset) && s.flapOffset.length === 2, `${label} flapOffset must be [dx, dy]`);
    const off = DIRS[Object.keys(DIRS).find((d) => s.flapOffset && s.flapOffset[0] === DIRS[d][0] && s.flapOffset[1] === DIRS[d][1])];
    need(!!off, `${label} flapOffset must be a unit cardinal vector`);
    need(typeof s.initialFolded === 'boolean', `${label} initialFolded must be boolean`);
    if ((s.type === 'mirror')) {
      need(s.foldAxis === 'D1' || s.foldAxis === 'D2', `${label} mirror needs foldAxis D1 or D2`);
    } else {
      need(s.foldAxis === 'H' || s.foldAxis === 'V', `${label} needs foldAxis H or V`);
    }
    if (s.type === 'tint') need(TINT_COLORS.has(s.color), `${label} needs a red/yellow/blue tint colour`);
    if (!s.anchor || !off) return;
    const k = key(s.anchor[0], s.anchor[1]);
    need(!occupiedAnchors.has(k), `cell ${k} has more than one fixture/sheet anchor`);
    occupiedAnchors.add(k);
    kindsAtAnchor.set(k, 'sheet');
    const fx = s.anchor[0] + s.flapOffset[0];
    const fy = s.anchor[1] + s.flapOffset[1];
    need(inBounds(fx, fy), `${label} flap cell out of bounds`);
    const fk = key(fx, fy);
    need(!blockSet.has(fk), `${label} flap cannot rest on a wooden block at ${fk}`);
    footprints.push({ anchor: k, flap: fk, id: s.id, i });
  });

  // Overlapping flap landing zones are intentional; overlapping anchors are not.
  return { valid: errors.length === 0, errors };
}

/**
 * Basic set-level validation incl. duplicate ids and mirror-anchor collisions.
 */
export function validateCatalog(levels) {
  const errors = [];
  const ids = new Set();
  levels.forEach((level, index) => {
    if (ids.has(level.id)) errors.push(`catalog: duplicate level id ${level.id}`);
    ids.add(level.id);
    if (level.id !== index + 1) errors.push(`catalog: expected level id ${index + 1} at index ${index}`);
    const report = validateLevel(level);
    for (const e of report.errors) errors.push(`level ${level.id}: ${e}`);
  });
  return { valid: errors.length === 0, errors };
}

export function getCatalogLevel(levelNumber) {
  return LEVEL_CATALOG[levelNumber - 1] ?? null;
}

export function cloneLevel(level) {
  return JSON.parse(JSON.stringify(level));
}
