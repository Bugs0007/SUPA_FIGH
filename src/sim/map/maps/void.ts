import type { MapDef } from '../mapData';

// TOURNAMENT ARENA ('void'): one wide, perfectly flat slab of pale carved stone floating in black, starry space.
// No walls, open sides: step off an edge or get knocked out and you fall into the void (ring-out).
// A few broken chunks of stone hover above and beside the ring as one-way platforms.
// art/voidArt.ts paints the space backdrop and the rock chunks under the platforms; the stone tiles come from tileArt.ts.

export const VOID_W = 80;
export const VOID_H = 38;

/** The ring: columns x0..x1, rows y0..y1 (top row is the flat fighting surface). */
export const VOID_STAGE = { x0: 20, x1: 59, y0: 26, y1: 28 } as const;

/** Floating one-way stone chunks: [x0, x1, row]. */
export const VOID_CHUNKS: readonly (readonly [number, number, number])[] = [
  [25, 29, 22], // low left chunk over the ring
  [44, 47, 22], // small low chunk, a step up to the high ones
  [50, 55, 18], // high right chunk
  [36, 41, 18], // high centre chunk
  [12, 16, 23], // broken piece off the left edge
  [63, 67, 23], // broken piece off the right edge
];

function buildRows(): string[] {
  const g = Array.from({ length: VOID_H }, () => Array<string>(VOID_W).fill('.'));
  const S = VOID_STAGE;
  for (let y = S.y0; y <= S.y1; y++) for (let x = S.x0; x <= S.x1; x++) g[y][x] = '#';
  for (const [x0, x1, y] of VOID_CHUNKS) for (let x = x0; x <= x1; x++) g[y][x] = '-';
  // 10 spawns: eight spread along the ring, two on the higher chunks
  for (const x of [22, 27, 32, 37, 42, 47, 52, 57]) g[S.y0 - 1][x] = 'S';
  g[21][27] = 'S';
  g[17][52] = 'S';
  // weapons: ring and the high chunk
  for (const [x, y] of [[24, 25], [35, 25], [45, 25], [56, 25], [53, 17]]) g[y][x] = 'w';
  // power orbs: ring centre and the high centre chunk
  g[25][40] = 'P';
  g[17][38] = 'P';
  return g.map((r) => r.join(''));
}

export const voidArena: MapDef = {
  id: 'void',
  name: 'TOURNAMENT ARENA',
  theme: 'void',
  blurb: 'A flat stone ring floating in starry space. No walls. Broken chunks hover around it. Fall off and you are gone.',
  killMargin: 48,
  rows: buildRows(),
  gimmicks: [],
};
