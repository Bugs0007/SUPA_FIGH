import type { MapDef } from '../mapData';

// CELESTIAL COLOSSEUM: a floating tournament palace of white marble and gold above a sea of clouds at twilight.
// Built for the three-way hero fight (Naruto vs Luffy vs Goku): two tall marble towers frame the arena, a sky bridge
// hangs under the rotunda, tiered balconies and floating slabs climb the middle, and a raised round stage with an
// inlaid sun emblem is the main brawl floor. Long clear lines at every level for ultimates and ki blasts.
// Rows are built from the boxes below (left half authored, right half mirrored). art/celestialArt.ts paints the solid
// marble over exactly these cells (the tileset leaves '#' transparent), so every surface you stand on is where the art
// shows it. One-way slabs and the golden chains are drawn by the tileset, so a crashed slab disappears with its tile.

export const CELESTIAL_W = 84;
export const CELESTIAL_H = 44;

/** Inclusive tile box [x0, y0, x1, y1] in the LEFT half; the right half mirrors it (x -> W - 1 - x). */
export type CBox = readonly [number, number, number, number];

/** Solid marble (left half, mirrored). */
export const CELESTIAL_SOLID = {
  /** the tower at the map edge: top row 8 is a lookout (spawn), the inner face is sheer */
  tower: [0, 8, 3, 43],
  /** a one-tile marble pylon on the map edge above the tower, so knockback and flight cannot leave the map sideways */
  edgeWall: [0, 0, 0, 7],

  /** the terrace: the lowest floor, wall to wall */
  terrace: [4, 40, 41, 43],
  /** the round stage (dais), three rows high, plus two steps at each end */
  dais: [20, 37, 41, 39],
  step1: [18, 38, 19, 39],
  step2: [16, 39, 17, 39],
} as const satisfies Record<string, CBox>;

/** One-way marble slabs (left half, mirrored except where noted): [x0, x1, row]. */
export const CELESTIAL_SLABS: readonly (readonly [number, number, number])[] = [
  [5, 8, 8], // tower lookout lip
  [27, 41, 11], // the sky bridge (mirrored: cols 27..56)
  [18, 25, 15], // high floating slabs
  [5, 15, 20], // grand balconies on the towers
  [37, 41, 24], // the halo ring in the middle (cols 37..46), between the chains
  [13, 21, 28], // middle floating slabs
  [5, 10, 31], // low balconies
  [24, 31, 33], // low floating slabs over the stage
];

/** Landmarks shared with the art. */
export const CELESTIAL_LAND = {
  /** golden chain beside the tower (mirrored): tower top -> terrace */
  ladderX: 4,
  ladderY0: 8,
  ladderY1: 39,
  /** two golden chains hanging from the sky bridge through the ring down to the stage (mirrored) */
  chainX: 36,
  chainY0: 12,
  chainY1: 36,
  bridgeRow: 11,
  stageRow: 37,
  terraceRow: 40,
  towerTop: 8,
} as const;

function buildRows(): string[] {
  const W = CELESTIAL_W;
  const g = Array.from({ length: CELESTIAL_H }, () => Array<string>(W).fill('.'));
  const put = (x: number, y: number, c: string) => {
    g[y][x] = c;
    g[y][W - 1 - x] = c;
  };
  for (const [x0, y0, x1, y1] of Object.values(CELESTIAL_SOLID)) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(x, y, '#');
  for (const [x0, x1, y] of CELESTIAL_SLABS) for (let x = x0; x <= x1; x++) put(x, y, '-');
  const L = CELESTIAL_LAND;
  for (let y = L.ladderY0; y <= L.ladderY1; y++) put(L.ladderX, y, 'H');
  for (let y = L.chainY0; y <= L.chainY1; y++) put(L.chainX, y, 'H');
  // spawns in reading order (orderedSpawns): P1 the left tower, P2 the right tower, P3 the sky bridge, then the rest
  for (const [x, y] of [[2, 7], [41, 10], [21, 14], [9, 19], [41, 23], [27, 36]]) {
    g[y][x] = 'S';
    if (x !== 41) g[y][W - 1 - x] = 'S';
  }
  // weapons: the terrace, the stage, the low balconies
  for (const [x, y] of [[10, 39], [31, 36], [7, 30]]) put(x, y, 'w');
  // power orbs: the middle of the stage and both middle slabs
  g[36][41] = 'P';
  put(17, 27, 'P');
  return g.map((r) => r.join(''));
}

export const celestialColosseum: MapDef = {
  id: 'celestial',
  name: 'CELESTIAL COLOSSEUM',
  theme: 'celestial',
  blurb: 'A floating marble palace above the clouds at twilight. Towers, a sky bridge and a round sun stage, with long clear lines for ultimates.',
  killMargin: 48,
  rows: buildRows(),
  gimmicks: [],
  orderedSpawns: true, // P1 on the left tower, P2 on the right tower, P3 on the sky bridge
};
