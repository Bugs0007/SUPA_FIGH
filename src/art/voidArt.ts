import type Phaser from 'phaser';
import { TILE } from '../sim/constants';
import { parseMap, type MapDef } from '../sim/map/mapData';
import { VOID_CHUNKS, VOID_H, VOID_STAGE, VOID_W } from '../sim/map/maps/void';
import { BG_H, BG_W, box, dot, disc, glow, hazeBand, skyGrad, twinkleStars } from './bgKit';
import { hash2, PixelCanvas } from './canvas';
import { mix } from './palette';
import type { BgLayer } from './backgroundArt';

// TOURNAMENT ARENA ('void'): pale carved stone floating in black, starry space.
// This file paints (1) the stone tile look (used by tileArt.ts), (2) the space backdrop layers (backgroundArt.ts),
// and (3) the world-sized scenery: the carved underside of the ring, the rock under each floating chunk and
// tiny rubble pieces that hover around (visual only, no collision).

export const VOID_STONE = {
  ink: '#1c1a26',
  s0: '#6c6a7c', s1: '#8f8da0', s2: '#b4b2c2', s3: '#d2d0dc', s4: '#ecebf2', s5: '#fbfaff',
};
const ST = VOID_STONE;

// ------------------------------------------------------------------ tiles

/** Solid ring stone: pale grey-white carved slabs, faint cracks, a bright polished top line. */
export function paintVoidStone(pc: PixelCanvas, ox: number, oy: number, up: boolean, right: boolean, down: boolean, left: boolean, seed: number): void {
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const n = hash2(x, y, seed);
      pc.set(ox + x, oy + y, n < 0.07 ? ST.s1 : n > 0.9 ? ST.s3 : ST.s2);
    }
  // carved inset panel: dark groove on the lower right, light edge on the upper left
  pc.rect(ox + 1, oy + 1, 14, 1, ST.s3);
  pc.rect(ox + 1, oy + 1, 1, 14, ST.s3);
  pc.rect(ox + 1, oy + 14, 14, 1, ST.s1);
  pc.rect(ox + 14, oy + 1, 1, 14, ST.s1);
  pc.rect(ox + 4, oy + 4, 8, 1, ST.s1);
  pc.rect(ox + 4, oy + 4, 1, 8, ST.s1);
  pc.rect(ox + 4, oy + 11, 8, 1, ST.s3);
  pc.rect(ox + 11, oy + 4, 1, 8, ST.s3);
  // a hairline crack on some tiles
  if (hash2(seed, 7) < 0.35) {
    const cx = 2 + Math.floor(hash2(seed, 8) * 10);
    pc.line(ox + cx, oy + 2, ox + cx + 3, oy + 7, ST.s0);
    pc.line(ox + cx + 3, oy + 7, ox + cx + 2, oy + 12, ST.s0);
  }
  if (!up) {
    pc.rect(ox, oy, 16, 1, ST.ink);
    pc.rect(ox, oy + 1, 16, 2, ST.s5);
    pc.rect(ox, oy + 3, 16, 1, ST.s4);
  }
  if (!down) {
    pc.rect(ox, oy + 15, 16, 1, ST.ink);
    pc.rect(ox, oy + 12, 16, 3, ST.s0);
  }
  if (!left) pc.rect(ox, oy, 1, 16, ST.ink);
  if (!right) {
    pc.rect(ox + 15, oy, 1, 16, ST.ink);
    pc.rect(ox + 13, oy + 1, 2, 14, ST.s1);
  }
}

/** One-way floating stone chunk: a slab 6 px thick with chipped ends (the rock under it is scenery). */
export function paintVoidChunk(pc: PixelCanvas, ox: number, oy: number, left: boolean, right: boolean, seed: number): void {
  pc.rect(ox, oy, 16, 6, ST.s2);
  pc.rect(ox, oy, 16, 1, ST.ink);
  pc.rect(ox, oy + 1, 16, 2, ST.s5);
  pc.rect(ox, oy + 3, 16, 1, ST.s3);
  pc.rect(ox, oy + 4, 16, 1, ST.s1);
  pc.rect(ox, oy + 5, 16, 1, ST.ink);
  for (let x = 0; x < 16; x++) if (hash2(x, seed, 5) < 0.2) pc.set(ox + x, oy + 3, ST.s1);
  if (!left) {
    pc.rect(ox, oy, 1, 6, ST.ink);
    pc.clearRect(ox, oy, 1, 1);
  }
  if (!right) {
    pc.rect(ox + 15, oy, 1, 6, ST.ink);
    pc.clearRect(ox + 15, oy, 1, 1);
  }
}

// ------------------------------------------------------------------ scenery (world sized)

const W = VOID_W * TILE;
const H = VOID_H * TILE;

/** A jagged hanging rock, `w` px wide at the top, `depth` px deep, tip biased by `lean`. */
function hangingRock(pc: PixelCanvas, x0: number, y0: number, w: number, depth: number, seed: number, lean = 0): void {
  for (let r = 0; r < depth; r++) {
    const t = r / depth;
    const wob = (hash2(r >> 1, seed, 3) - 0.5) * 3;
    const half = Math.max(0, (w / 2) * Math.pow(1 - t, 0.8) + wob);
    const cx = x0 + w / 2 + lean * t * w * 0.3;
    const a = Math.round(cx - half);
    const b = Math.round(cx + half);
    if (b <= a) continue;
    pc.rect(a, y0 + r, b - a, 1, t < 0.3 ? ST.s1 : ST.s0);
    pc.set(a, y0 + r, ST.ink);
    pc.set(b - 1, y0 + r, ST.ink);
    if (r % 7 === 4) pc.rect(a + 2, y0 + r, Math.max(0, Math.round((b - a) * 0.45)), 1, ST.s3); // stratum highlight
  }
}

/** A tiny floating rubble piece: a chunky polygon blob with a lit top and dark bottom. */
function rubble(pc: PixelCanvas, cx: number, cy: number, r: number, seed: number): void {
  for (let y = -r; y <= r; y++)
    for (let x = -r - 1; x <= r + 1; x++) {
      const d = (x * x) / ((r + 1) * (r + 1)) + (y * y) / (r * r);
      const j = hash2(x + 9, y + 9, seed) * 0.35;
      if (d + j > 1.1) continue;
      const edge = d + j > 0.78;
      pc.set(cx + x, cy + y, edge ? ST.ink : y < -r * 0.3 ? ST.s3 : y > r * 0.3 ? ST.s0 : ST.s1);
    }
}

/** World-sized scenery for the 'void' theme (drawn behind the tiles, in front of the backdrop). */
export function bakeVoidScenery(scene: Phaser.Scene, def: MapDef): string {
  const key = 'arena-scenery-' + def.id;
  if (scene.textures.exists(key)) return key;
  parseMap(def);
  const pc = new PixelCanvas(W, H);
  const S = VOID_STAGE;
  // the ring's underside: carved steps narrowing downward, then a broken root of rock
  const x0 = S.x0 * TILE, x1 = (S.x1 + 1) * TILE;
  const top = (S.y1 + 1) * TILE;
  for (let step = 0; step < 4; step++) {
    const inset = 10 + step * 22;
    pc.rect(x0 + inset, top + step * 6, x1 - x0 - inset * 2, 6, step % 2 ? ST.s0 : ST.s1);
    pc.rect(x0 + inset, top + step * 6, x1 - x0 - inset * 2, 1, ST.s2);
    pc.rect(x0 + inset, top + step * 6 + 5, x1 - x0 - inset * 2, 1, ST.ink);
  }
  const rootW = (x1 - x0) * 0.42;
  hangingRock(pc, x0 + ((x1 - x0) - rootW) / 2, top + 24, rootW, 22, 11, 0.1);
  hangingRock(pc, x0 + 40, top + 18, 60, 14, 12, -0.2);
  hangingRock(pc, x1 - 100, top + 18, 60, 16, 13, 0.25);
  // rock under every floating chunk
  VOID_CHUNKS.forEach(([c0, c1, row], i) => {
    const w = (c1 - c0 + 1) * TILE;
    hangingRock(pc, c0 * TILE + 4, row * TILE + 6, w - 8, 8 + w * 0.12, 20 + i, i % 2 ? 0.3 : -0.3);
    hangingRock(pc, c0 * TILE + 10, row * TILE + 6, Math.max(12, w * 0.3), 8 + (i % 3) * 3, 40 + i, 0);
  });
  // rubble hovering around the ring (visual only)
  const bits: [number, number, number][] = [
    [8, 14, 3], [16, 10, 2], [10, 30, 4], [5, 24, 2], [71, 12, 3], [75, 22, 2], [70, 31, 4], [62, 12, 2],
    [33, 9, 2], [47, 8, 3], [20, 17, 2], [58, 15, 3], [30, 33, 3], [52, 34, 2], [14, 35, 2], [66, 35, 3], [3, 33, 2],
  ];
  bits.forEach(([tx, ty, r], i) => rubble(pc, tx * TILE, ty * TILE, r + 1, 60 + i));
  scene.textures.addCanvas(key, pc.flush());
  return key;
}

// ------------------------------------------------------------------ backdrop (640x360, tileable)

const SPACE = ['#020106', '#06030f', '#0c0620', '#120a2e'];

function farRock(pc: PixelCanvas, cx: number, cy: number, r: number, seed: number, body: string, lit: string): void {
  for (let y = -r; y <= r; y++)
    for (let x = -r - 2; x <= r + 2; x++) {
      const d = (x * x) / ((r + 2) * (r + 2)) + (y * y) / (r * r);
      if (d + hash2(x + 40, y + 40, seed) * 0.4 > 1.05) continue;
      dot(pc, cx + x, cy + y, y < -r * 0.35 && x < r * 0.4 ? lit : body);
    }
}

/** Space layers. far = black-violet sky, faint nebula, dim stars; clouds = drifting nebula; mid = brighter stars,
 *  soft glow stars, distant rocks; near = a few big dark rocks; fx = twinkling stars. */
export function paintVoidBackground(pc: PixelCanvas, layer: BgLayer, frame: number, frames: number): void {
  if (layer === 'far') {
    skyGrad(pc, SPACE, 0, BG_H, 6);
    glow(pc, 150, 90, 190, 80, '#1a2a6a', 0.4, 4);
    glow(pc, 470, 230, 210, 90, '#3a1a6a', 0.38, 4);
    glow(pc, 330, 150, 120, 60, '#16205a', 0.3, 3);
    hazeBand(pc, 250, BG_H, '#1a1050', 0.22, 4);
    for (let i = 0; i < 230; i++) {
      const x = Math.floor(hash2(i, 1, 201) * BG_W);
      const y = Math.floor(hash2(i, 2, 201) * BG_H);
      const b = hash2(i, 3, 201);
      dot(pc, x, y, b < 0.1 ? '#e8e8ff' : b < 0.4 ? '#8a8ac8' : '#4a4a80');
    }
    for (const [x, y, r] of [[96, 70, 5], [520, 110, 4], [300, 290, 6], [590, 300, 3], [40, 250, 3]] as const) farRock(pc, x, y, r, x, '#1a1830', '#2e2c4c');
  } else if (layer === 'clouds') {
    for (let i = 0; i < 5; i++) {
      const cx = (i * 140 + hash2(i, 0, 211) * 60) % BG_W;
      const cy = 40 + hash2(i, 1, 211) * 270;
      glow(pc, cx, cy, 110, 34, i % 2 ? '#24206e' : '#321a64', 0.22, 3);
    }
  } else if (layer === 'mid') {
    for (let i = 0; i < 90; i++) {
      const x = Math.floor(hash2(i, 1, 221) * BG_W);
      const y = Math.floor(hash2(i, 2, 221) * BG_H);
      const b = hash2(i, 3, 221);
      dot(pc, x, y, b < 0.25 ? '#ffffff' : '#b0b0ec');
      if (b < 0.12) {
        dot(pc, x - 1, y, '#8a8ae0', 170);
        dot(pc, x + 1, y, '#8a8ae0', 170);
        dot(pc, x, y - 1, '#8a8ae0', 170);
        dot(pc, x, y + 1, '#8a8ae0', 170);
      }
    }
    for (const [x, y] of [[70, 60], [250, 120], [410, 40], [560, 190], [170, 270], [360, 310]] as const) {
      glow(pc, x, y, 16, 16, '#aab0ff', 0.45, 3);
      disc(pc, x, y, 1, '#ffffff');
    }
    for (const [x, y, r] of [[200, 190, 7], [455, 275, 8], [590, 70, 5], [30, 150, 6]] as const) farRock(pc, x, y, r, y, '#22203c', '#3c3a60');
  } else if (layer === 'near') {
    for (const [x, y, r] of [[120, 310, 12], [520, 40, 10], [330, 335, 9]] as const) {
      farRock(pc, x, y, r, x + y, '#12101e', '#26243c');
      box(pc, x - r, y + r - 1, r * 2, 1, '#0a0812');
    }
  } else if (layer === 'fx') {
    twinkleStars(pc, 120, BG_H, 231, frame, frames, '#ffffff');
  }
  void mix;
}
