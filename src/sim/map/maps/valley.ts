import type { MapDef } from '../mapData';

// Valley of the End (v4, after the anime): a deep, narrow canyon. Two colossal armoured stone statues face each other
// across the river: left = the Senju founder (long straight hair), right = the Uchiha (spiky mane). Each raises the
// arm nearest the falls in the two-finger seal; the other arm hangs and holds a sword hilt at the waist. Between them a
// massive waterfall pours through a notch in the cliff behind them and drops ~20 rows into the river at their feet.
// Their heads, fingers, fists, shoulder plates, back hair, elbows and the low rocks under their
// feet are the platforms; the lip of the falls (one-way) is the high fight floor and a few boulders stick out of the
// falling water. You stand on the river (no fall deaths). Vines hang on the canyon walls and beside the falls.
// The statue rows are built from the part boxes below (left half authored, right half mirrored), so the art
// (art/valleyArt.ts) paints the statues over these cells; decoration (hair, rounded plates, the robe hem) may hang outside
// them, but never over a standable top, so every surface you stand on is exactly where the art shows it.

export const VALLEY_W = 80;
export const VALLEY_H = 44;

/** Inclusive tile box [x0, y0, x1, y1] in the LEFT half; the right half mirrors it (x -> W - 1 - x). */
export type TileBox = readonly [number, number, number, number];

/** The left statue's body parts, top to bottom (all solid stone). The statue faces right, toward the falls. */
export const VALLEY_STATUE = {
  head: [13, 9, 16, 12],
  hairBack: [9, 10, 12, 13],
  fingers: [19, 9, 19, 10],
  hand: [18, 11, 19, 12],
  backPauldron: [9, 13, 12, 14],
  chest: [12, 13, 17, 20],
  frontPauldron: [17, 13, 20, 14],
  upperArm: [19, 15, 21, 18],
  backArm: [9, 15, 11, 21],
  tassets: [11, 21, 18, 23],
  robe: [11, 24, 18, 36],
  feet: [11, 37, 18, 38],
} as const satisfies Record<string, TileBox>;

/** Terrain landmarks (tile rows / columns) shared with the art. */
export const VALLEY_LAND = {
  /** the canyon walls at the map edges: solid columns 0..cliffX (mirrored) */
  cliffX: 3,
  /** riverbed top row: fighters walk on the water over it */
  riverBed: 40,
  /** the low rocks the statue's feet rest on, at the river edge (solid) */
  footRock: [8, 39, 21, 39] as TileBox,
  /** the lip of the waterfall: a one-way platform spanning the gap between the two statues (columns lipX0..lipX1) */
  lip: 18,
  lipX0: 23,
  lipX1: 56,
  /** the falling water pours through the cliff notch between these columns (inclusive); rock frames it outside */
  notchX0: 25,
  notchX1: 54,
  /** boulders sticking out of the falling water (absolute boxes, one-way, NOT mirrored: like the anime, one high, one low) */
  boulders: [[35, 23, 37, 23], [42, 28, 44, 28], [37, 33, 38, 33], [29, 31, 30, 31]] as TileBox[],
} as const;

function buildRows(): string[] {
  const W = VALLEY_W;
  const g = Array.from({ length: VALLEY_H }, () => Array<string>(W).fill('.'));
  const put = (x: number, y: number, c: string) => {
    g[y][x] = c;
    g[y][W - 1 - x] = c;
  };
  const box = ([x0, y0, x1, y1]: TileBox, c: string) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(x, y, c);
  };
  const { cliffX, riverBed, lip, lipX0 } = VALLEY_LAND;
  box([0, 0, cliffX, VALLEY_H - 1], '#'); // canyon walls at the map edges
  box([cliffX + 1, riverBed, W / 2 - 1, VALLEY_H - 1], '#'); // riverbed (fighters walk on the water over it)
  box(VALLEY_LAND.footRock, '#');
  for (const part of Object.values(VALLEY_STATUE)) box(part, '#');
  box([lipX0, lip, W / 2 - 1, lip], '-');
  for (const [x0, y0, x1, y1] of VALLEY_LAND.boulders) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y][x] = '-';
  // vines: on the canyon wall behind the statue, and on the cliff beside the falls (water -> lip -> raised fist)
  for (let y = 9; y < riverBed; y++) put(cliffX + 3, y, 'H');
  for (let y = VALLEY_STATUE.fingers[1]; y < riverBed; y++) put(lipX0 - 1, y, 'H');
  // spawns, in reading order (orderedSpawns): the two heads first, then the back hair, the fists, the lip, the river
  for (const [x, y] of [[14, 8], [18, 10], [10, 9], [30, lip - 1], [27, riverBed - 1]]) put(x, y, 'S');
  // weapons: both ends of the foot rock, the lip, the river
  for (const [x, y] of [[9, 38], [20, 38], [36, lip - 1], [33, riverBed - 1]]) put(x, y, 'w');
  // power orbs: on both heads and in the river at the foot of the falls
  put(15, 8, 'P');
  g[riverBed - 1][39] = 'P';
  return g.map((r) => r.join(''));
}

export const valleyOfTheEnd: MapDef = {
  id: 'valley',
  name: 'VALLEY OF THE END',
  theme: 'valley',
  blurb: 'Two stone giants face each other across a massive waterfall. Fight on their heads, on the lip of the falls, on the rocks in the water or on the river.',
  rows: buildRows(),
  gimmicks: [],
  fastRegenRows: [VALLEY_LAND.lip], // the waterfall lip reforms fast after a crash
  orderedSpawns: true, // P1 on the left head, P2 on the right head (the anime opening)
};
