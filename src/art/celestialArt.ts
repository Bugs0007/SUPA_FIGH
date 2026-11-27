import type Phaser from 'phaser';
import { TILE } from '../sim/constants';
import { parseMap, type MapDef } from '../sim/map/mapData';
import { CELESTIAL_H, CELESTIAL_LAND, CELESTIAL_SLABS, CELESTIAL_SOLID, CELESTIAL_W } from '../sim/map/maps/celestial';
import { TK } from '../sim/map/tiles';
import { hash2, PixelCanvas } from './canvas';
import { mix, P } from './palette';

// CELESTIAL COLOSSEUM (map 'celestial'): a floating tournament palace of ivory marble and gold above a sea of clouds
// at twilight. The setting sun is low on the right (warm gold light on right-facing faces), a huge moon hangs on the
// left (cool violet shade). The solid marble cells of the map are painted here into the world-sized scenery texture
// (the tileset leaves '#' transparent for this theme), with an ink outline around everything you can stand on.
// Behind the play: the rotunda dome, the grand arch under the sky bridge with three silk banners (orange swirl,
// red straw hat, blue star orb: one per fighter's world, original motifs), braziers, the halo ring and crystal finials.
// One-way slabs and golden chains come from the tileset (CELESTIAL_TILES), so a crashed slab vanishes with its tile.
// render/CelestialFx.ts animates the brazier flames, the drifting petals, the crystal glints and the emblem glow.

const W = CELESTIAL_W * TILE;
const H = CELESTIAL_H * TILE;
const CX = W / 2;

/** Marble (violet shade -> ivory -> warm white), gold, sky haze, silks. */
export const CEL = {
  m0: '#2a2142', m1: '#5b4f73', m2: '#8d82a0', m3: '#bdb3c4', m4: '#e2d8d8', m5: '#f7efe2', m6: '#fffaf0',
  g0: '#4a2a10', g1: '#8a5a1a', g2: '#c8902e', g3: '#efc35a', g4: '#ffe9a0', g5: '#fffbe0',
  haze: '#6a4a96', haze2: '#9a5f98', dusk: '#2a1d5c',
  orange: '#e8701e', orangeD: '#9a3a10', orangeL: '#ffa24a',
  red: '#c4263a', redD: '#7a1226', redL: '#f05a5a',
  blue: '#1f3c94', blueD: '#122260', blueL: '#3e68c8',
  ink: '#16121a', inkM: '#2a2230', inkL: '#433848', bone: '#f4f0ea', boneD: '#bdb6b4',
  crystal: '#bff4ff', crystalD: '#5ab4d8',
  fire: '#ffcf5a',
};
const MARBLE = [CEL.m0, CEL.m1, CEL.m2, CEL.m3, CEL.m4, CEL.m5, CEL.m6];
const GOLD = [CEL.g0, CEL.g1, CEL.g2, CEL.g3, CEL.g4, CEL.g5];

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bayer = (x: number, y: number) => BAYER[(y & 3) * 4 + (x & 3)] / 16;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Dithered pick from a tone ramp: t in [0, 1]. */
function ramp(tones: readonly string[], t: number, x: number, y: number): string {
  const f = clamp(t, 0, 1) * (tones.length - 1);
  const i = Math.floor(f);
  const r = f - i;
  // flat bands with a narrow dithered seam between them (wide dither reads as grain at this scale)
  const up = r > 0.68 || (r > 0.32 && (r - 0.32) / 0.36 > bayer(x, y));
  return tones[Math.min(tones.length - 1, up ? i + 1 : i)];
}

// ------------------------------------------------------------------ landmarks (px), shared with CelestialFx

const L = CELESTIAL_LAND;
export const STAGE_Y = L.stageRow * TILE;
export const BRIDGE_Y = L.bridgeRow * TILE;
export const TERRACE_Y = L.terraceRow * TILE;
/** the rotunda dome behind the sky bridge */
export const DOME = { cx: CX, base: 124, rx: 176, ry: 86 };
/** the grand arch under the bridge: pillar inner edges, springline, crown */
export const ARCH = { x0: 27 * TILE + 34, x1: W - 27 * TILE - 34, spring: 372, crown: 214, band: 16 };
/** the sun emblem on the stage's front face */
export const EMBLEM = { x: CX, y: STAGE_Y + 25, r: 19 };
/** brazier bowls (x = centre, y = the floor they stand on) */
export const BRAZIERS: readonly { x: number; y: number; big: boolean }[] = [
  { x: 14, y: L.towerTop * TILE, big: true },
  { x: W - 14, y: L.towerTop * TILE, big: true },
  { x: 27 * TILE + 6, y: BRIDGE_Y, big: false },
  { x: W - 27 * TILE - 6, y: BRIDGE_Y, big: false },
  { x: 20 * TILE + 8, y: STAGE_Y, big: true },
  { x: W - 20 * TILE - 8, y: STAGE_Y, big: true },
  { x: 7 * TILE, y: TERRACE_Y, big: false },
  { x: W - 7 * TILE, y: TERRACE_Y, big: false },
];
/** crystal drops under the floating slabs (px) */
export const CRYSTALS: { x: number; y: number }[] = [];
for (const [x0, x1, row] of CELESTIAL_SLABS) {
  if (x0 <= 8 || row === CELESTIAL_LAND.bridgeRow) continue; // balconies hang on the towers, the bridge has its arch
  const cx = ((x0 + x1 + 1) / 2) * TILE;
  for (const x of x1 === 41 ? [cx] : [cx, W - cx]) CRYSTALS.push({ x: x1 === 41 ? CX : x, y: row * TILE + 24 });
}
/** banners hanging in the grand arch: x centre, top, bottom, colour scheme */
export const BANNERS = [
  { x: CX - 136, kind: 'orange' as const },
  { x: CX, kind: 'red' as const },
  { x: CX + 136, kind: 'bleach' as const },
].map((b) => ({ ...b, top: archY(b.x) + ARCH.band - 2, bottom: archY(b.x) + ARCH.band + (b.x === CX ? 176 : 138) }));
/** the place of honour: a big medallion on the dome face above the three banners (blue star orb) */
export const HONOUR = { x: CX, y: DOME.base - 44, r: 27 };
type BannerKind = 'orange' | 'red' | 'blue' | 'bleach';

/** The arch intrados (inner curve) height at world x (px), or the springline outside it. */
export function archY(x: number): number {
  const rx = (ARCH.x1 - ARCH.x0) / 2;
  const t = (x - CX) / rx;
  if (Math.abs(t) >= 1) return ARCH.spring;
  return Math.round(ARCH.spring - (ARCH.spring - ARCH.crown) * Math.sqrt(1 - t * t));
}

// ------------------------------------------------------------------ tiles

type TilePainter = (pc: PixelCanvas, ox: number, oy: number, mask: number, seed: number) => void;

/** Marble slab with a gold top rim, a carved groove and rounded gold-capped ends. 11 px thick. */
const slab: TilePainter = (pc, ox, oy, mask) => {
  const left = (mask & 8) === 0;
  const right = (mask & 2) === 0;
  for (let y = 0; y < 11; y++) for (let x = 0; x < 16; x++) {
    const ex = left ? x : right ? 15 - x : 9;
    if (ex < 3 && (y < 3 - ex || y > 7 + ex)) continue; // rounded ends
    let c: string;
    if (y === 0) c = CEL.g4;
    else if (y === 1) c = CEL.g3;
    else if (y === 2) c = CEL.g2;
    else if (y === 6) c = CEL.m3;
    else if (y === 7) c = (x & 3) === 1 ? CEL.g2 : CEL.m4; // gold studs in the groove
    else if (y >= 9) c = CEL.m2;
    else c = y === 3 ? CEL.m6 : CEL.m5;
    if (right && x > 12 && y > 2) c = mix(c, CEL.g3, 0.35); // sunset side
    if (left && x < 3 && y > 2) c = mix(c, CEL.m1, 0.35);
    pc.set(ox + x, oy + y, c);
  }
  // ink outline
  for (let x = 0; x < 16; x++) {
    const ex = left ? x : right ? 15 - x : 9;
    const top = ex < 3 ? 3 - ex : 0;
    const bot = ex < 3 ? 7 + ex : 10;
    pc.set(ox + x, oy + Math.max(0, top - 1), P.ink);
    pc.set(ox + x, oy + bot + 1, P.ink);
  }
  if (left) for (let y = 2; y <= 8; y++) pc.set(ox, oy + y, P.ink);
  if (right) for (let y = 2; y <= 8; y++) pc.set(ox + 15, oy + y, P.ink);
  // gold volute caps on the ends
  if (left) for (const [x, y] of [[1, 4], [2, 4], [2, 5], [1, 6], [2, 6]]) pc.set(ox + x, oy + y, CEL.g3);
  if (right) for (const [x, y] of [[14, 4], [13, 4], [13, 5], [14, 6], [13, 6]]) pc.set(ox + x, oy + y, CEL.g3);
};

/** Golden chain: alternating front links (rings) and side links (bars), lit from the right. */
const chain: TilePainter = (pc, ox, oy) => {
  for (let k = 0; k < 2; k++) {
    const y0 = oy + k * 8;
    // front link: a 5x7 ring
    for (const [x, y] of [[6, 0], [7, 0], [8, 0], [5, 1], [9, 1], [5, 2], [9, 2], [5, 3], [9, 3], [5, 4], [9, 4], [6, 5], [7, 5], [8, 5]]) {
      pc.set(ox + x, y0 + y, x >= 8 ? CEL.g4 : x === 5 ? CEL.g1 : CEL.g3);
    }
    pc.set(ox + 4, y0 + 2, P.ink);
    pc.set(ox + 10, y0 + 3, P.ink);
    // side link: a short thick bar through the ring gap
    pc.rect(ox + 7, y0 + 5, 1, 4, CEL.g2);
    pc.set(ox + 7, y0 + 6, CEL.g4);
  }
};
const none: TilePainter = () => undefined;

/** Celestial tile painters by kind: solid marble is painted by the scenery (transparent here). */
export const CELESTIAL_TILES: Record<number, TilePainter> = { [TK.CONCRETE]: none, [TK.PLAT_WOOD]: slab, [TK.LADDER]: chain };

// ------------------------------------------------------------------ scenery: the playable marble

const inBox = (b: readonly number[], tx: number, ty: number) => tx >= b[0] && tx <= b[2] && ty >= b[1] && ty <= b[3];
const mirror = (tx: number) => (tx < CELESTIAL_W / 2 ? tx : CELESTIAL_W - 1 - tx);
function partAt(tx: number, ty: number): string | null {
  const lx = mirror(tx);
  for (const [k, b] of Object.entries(CELESTIAL_SOLID)) if (inBox(b, lx, ty)) return k;
  return null;
}

/** Ashlar masonry: staggered blocks with dark joints and a soft per-block tone. Returns the marble tone index shift. */
function ashlar(x: number, y: number, bw: number, bh: number, seed: number): { joint: boolean; v: number } {
  const row = Math.floor(y / bh);
  const off = row & 1 ? bw / 2 : 0;
  const col = Math.floor((x + off) / bw);
  const jx = (x + off) % bw;
  const jy = y % bh;
  return { joint: jx === 0 || jy === 0, v: hash2(col, row, seed) };
}

function paintTower(pc: PixelCanvas, side: 0 | 1): void {
  const [, y0t, x1t] = CELESTIAL_SOLID.tower;
  const tw = (x1t + 1) * TILE;
  const top = y0t * TILE;
  // (above the lookout only the one-tile edge pylon is painted: 'edgeWall')
  for (let y = 0; y < H; y++) for (let lx = 0; lx < (y < top ? TILE : tw); lx++) {
    const x = side === 0 ? lx : W - 1 - lx;
    const yy = y - top + 1024; // (same masonry courses above and below the lookout)
    // the inner face (toward the arena) catches the light on the left tower (sunset on the right) and is shaded on the right
    const inner = tw - 1 - lx; // px from the inner face
    const depth = Math.max(0, y - top) / (H - top);
    let t = 0.78 - depth * 0.22 + (side === 0 ? 0.1 : -0.16) * Math.max(0, 1 - inner / 24);
    const a = ashlar(lx, yy, 32, 16, 7 + side);
    let c = mix(ramp(MARBLE, t, x, y), a.v < 0.5 ? CEL.m3 : CEL.m6, Math.abs(a.v - 0.5) * 0.3);
    if (a.joint) c = mix(c, CEL.m1, 0.55);
    else if (yy % 16 === 1 || (lx + (((yy >> 4) & 1) ? 16 : 0)) % 32 === 1) c = mix(c, CEL.m6, 0.35); // chiselled edge highlight
    // veins
    if (hash2((lx + y * 0.6) >> 2, side, 91) < 0.02) c = mix(c, CEL.m2, 0.5);
    // pilaster with flutes along the inner face
    if (inner >= 4 && inner < 20) {
      const f = (inner - 4) % 4;
      c = ramp(MARBLE, t + (f === 0 ? -0.18 : f === 1 ? 0.06 : 0), x, y);
    }
    pc.set(x, y, c);
  }
  // gold bands: under the lookout, at the balconies, at the terrace
  for (const by of [top + 4, 20 * TILE + 12, 31 * TILE + 12, TERRACE_Y - 4]) {
    for (let lx = 0; lx < tw; lx++) {
      const x = side === 0 ? lx : W - 1 - lx;
      for (let k = 0; k < 5; k++) pc.set(x, by + k, k === 0 ? CEL.g4 : k === 4 ? CEL.g1 : (lx + k) % 6 === 0 ? CEL.g1 : CEL.g3);
    }
  }
  // cap: a gold coping on the lookout
  for (let lx = 0; lx < tw; lx++) {
    const x = side === 0 ? lx : W - 1 - lx;
    pc.set(x, top, CEL.g4);
    pc.set(x, top + 1, CEL.g3);
    pc.set(x, top + 2, CEL.g2);
  }
  // a tall silk banner down the inner face (orange on the left tower, red on the right)
  const bx = side === 0 ? tw - 36 : W - tw + 6;
  paintBanner(pc, bx + 15, top + 28, 20 * TILE - 4, side === 0 ? 'orange' : 'bleach', 30);
  paintBanner(pc, bx + 15, 21 * TILE + 4, 31 * TILE - 2, side === 0 ? 'red' : 'blue', 30);
}

/** Lower floor (terrace) and the round stage (dais) with steps. */
function paintFloors(pc: PixelCanvas): void {
  const solid = (tx: number, ty: number) => {
    const p = partAt(tx, ty);
    return p !== null && p !== 'tower' && p !== 'edgeWall';

  };
  for (let ty = 0; ty < CELESTIAL_H; ty++) for (let tx = 0; tx < CELESTIAL_W; tx++) {
    if (!solid(tx, ty)) continue;
    const part = partAt(tx, ty)!;
    for (let y = ty * TILE; y < ty * TILE + TILE; y++) for (let x = tx * TILE; x < tx * TILE + TILE; x++) {
      let c: string;
      if (part === 'terrace') {
        const d = y - TERRACE_Y;
        const a = ashlar(x, d, 48, 16, 31);
        const t = 0.66 - Math.floor(d / 16) * 0.07;
        if (d >= 7 && d < 17) {
          // Greek-key frieze in gold on a dark band
          const kx = x % 16;
          const ky = d - 7;
          const key = ky === 0 || ky === 9 || (kx === 0 && ky < 7) || (ky === 6 && kx < 10) || (kx === 10 && ky > 2 && ky < 7) || (ky === 3 && kx > 4 && kx <= 10) || (kx === 5 && ky >= 3 && ky < 6);
          c = key ? (ky === 0 ? CEL.g4 : CEL.g3) : mix(CEL.m1, CEL.dusk, 0.3);
        } else {
          c = mix(MARBLE[Math.round(t * 6)], a.v < 0.5 ? CEL.m2 : CEL.m5, Math.abs(a.v - 0.5) * 0.35);
          if (a.joint && d > 17) c = mix(c, CEL.m1, 0.6);
          else if (d > 17 && (d - 17) % 16 === 0) c = mix(c, CEL.m6, 0.4);
        }
      } else {
        c = stagePixel(x, y, part);
      }
      pc.set(x, y, c);
    }
  }
  // gold lips on every exposed floor top
  for (let x = 0; x < W; x++) {
    for (let y = STAGE_Y - 2 * TILE; y < H; y++) {
      if (!pc.alphaAt(x, y) || pc.alphaAt(x, y - 1)) continue;
      const tx = x >> 4;
      if (partAt(tx, y >> 4) === 'tower') continue;
      pc.set(x, y, CEL.g4);
      pc.set(x, y + 1, CEL.g3);
      pc.set(x, y + 2, CEL.g2);
      pc.set(x, y + 3, CEL.g1);
    }
  }
}

/** The dais front: ivory floor strip, a frieze of recessed panels with gold rosettes, a dentil plinth. */
function stagePixel(x: number, y: number, part: string): string {
  const d = y - STAGE_Y;
  if (part !== 'dais') {
    // steps: warm marble treads with a shaded riser
    const r = y % 16;
    return r < 6 ? CEL.m5 : r < 13 ? CEL.m4 : CEL.m3;
  }
  if (d < 10) {
    // the stage floor at a glance: ivory with a gold ring arc inlaid around the centre
    const rx = (x - CX) / 330;
    if (Math.abs(rx * rx * 9 + 4 - d) < 0.55 && Math.abs(rx) < 0.4) return CEL.g3;
    return d < 6 ? CEL.m6 : CEL.m5;
  }
  if (d === 10) return CEL.g3;
  if (d === 11) return CEL.g1;
  if (d >= 40) {
    // plinth with dentils
    const k = x % 8;
    if (d < 44) return k < 5 ? (k === 0 ? CEL.m4 : CEL.m3) : CEL.m1;
    return d === 44 ? CEL.g2 : CEL.m2;
  }
  if (d === 39) return CEL.g2;
  // recessed panels (32 px), skipped around the emblem
  const px = (x - CX + 16 * 64) % 32;
  const py = d - 12;
  const nearEmblem = Math.abs(x - CX) < 44;
  if (!nearEmblem && px >= 3 && px <= 28 && py >= 3 && py <= 23) {
    if (py === 3 || px === 3) return CEL.m2; // shadow on the upper / left lip
    if (py === 23 || px === 28) return CEL.m6; // sunlit lower / right lip
    const rx = px - 15.5;
    const ry = py - 13;
    const rr = rx * rx + ry * ry;
    if (rr < 5) return rr < 1.5 ? CEL.g5 : CEL.g3; // rosette
    if (rr < 11 && (Math.abs(rx) < 0.8 || Math.abs(ry) < 0.8)) return CEL.g2;
    return CEL.m3;
  }
  return py < 2 ? CEL.m4 : CEL.m5;
}

/** The sun emblem: a gold disc with a carved face ring and 16 rays (painted over the stage face). */
function paintEmblem(pc: PixelCanvas): void {
  const { x: ex, y: ey, r } = EMBLEM;
  for (let y = ey - r - 8; y <= ey + r + 8; y++) for (let x = ex - r - 12; x <= ex + r + 12; x++) {
    const dx = x - ex;
    const dy = y - ey;
    const d = Math.hypot(dx, dy);
    const a = Math.atan2(dy, dx);
    const ray = Math.cos(a * 16) > 0.55 && d < r + 8 && d > r - 2 && y > STAGE_Y + 11 && y < STAGE_Y + 39;
    if (d <= r - 4) {
      let c = d > r - 6 ? CEL.g1 : d > r - 8 ? CEL.g4 : ramp(GOLD, 0.62 + (dx / r) * 0.25 - (dy / r) * 0.1, x, y);
      if (Math.abs(d - (r - 12)) < 0.7) c = CEL.g1; // inner ring
      if (d < 3) c = CEL.g5;
      pc.set(x, y, c);
    } else if (ray) pc.set(x, y, Math.cos(a * 16) > 0.85 ? CEL.g4 : CEL.g2);
  }
}

/** Ink outline + light from the right (sunset) on a painted playable shape. */
function lightAndOutline(pc: PixelCanvas): void {
  const src = pc.px.slice();
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= pc.w || y >= pc.h || (src[y * pc.w + x] >>> 24) > 0;
  for (let y = 0; y < pc.h; y++) for (let x = 0; x < pc.w; x++) {
    if (!(src[y * pc.w + x] >>> 24)) continue;
    if (!at(x + 1, y) || !at(x + 2, y)) pc.light(x, y, '#ffd890', 0.3);
    else if (!at(x - 1, y) || !at(x - 2, y) || !at(x - 3, y)) pc.light(x, y, '#2a1a4a', 0.3);
    else if (!at(x, y + 1) || !at(x, y + 2)) pc.light(x, y, '#2a1a4a', 0.25);
  }
  const marks: number[] = [];
  for (let y = 0; y < pc.h; y++) for (let x = 0; x < pc.w; x++) {
    if (!(src[y * pc.w + x] >>> 24)) continue;
    // the map edges are not outlined (the towers continue off-map)
    const edge = (xx: number, yy: number) => xx >= 0 && xx < pc.w && yy >= 0 && yy < pc.h && !at(xx, yy);
    if (edge(x - 1, y) || edge(x + 1, y) || edge(x, y - 1) || edge(x, y + 1)) marks.push(y * pc.w + x);
  }
  for (const i of marks) pc.set(i % pc.w, Math.floor(i / pc.w), P.ink);
}

function paintTerrain(): PixelCanvas {
  const pc = new PixelCanvas(W, H);
  paintTower(pc, 0);
  paintTower(pc, 1);
  paintFloors(pc);
  paintEmblem(pc);
  lightAndOutline(pc);
  return pc;
}

// ------------------------------------------------------------------ scenery: behind the play (no collision)

/** A silk banner: rod, cloth with a fold shade, gold fringe, swallowtail, and its motif. */
function paintBanner(pc: PixelCanvas, cx: number, top: number, bottom: number, kind: BannerKind, w = 34, plain = false): void {
  const col =
    kind === 'orange' ? [CEL.orangeD, CEL.orange, CEL.orangeL] : kind === 'red' ? [CEL.redD, CEL.red, CEL.redL] : kind === 'blue' ? [CEL.blueD, CEL.blue, CEL.blueL] : [CEL.ink, CEL.inkM, CEL.inkL];
  const trim = kind === 'bleach' ? CEL.red : CEL.g3;
  const x0 = Math.round(cx - w / 2);
  const tail = Math.round(w * 0.45);
  for (let y = top; y < bottom; y++) {
    const fromEnd = bottom - y;
    for (let k = 0; k < w; k++) {
      // swallowtail: a V notch cut into the bottom
      if (fromEnd < tail && Math.abs(k - (w - 1) / 2) < tail - fromEnd) continue;
      const sway = Math.sin(y * 0.05) * 0.5;
      const fold = (k / w + sway * 0.1) % 1;
      let c = fold < 0.2 ? col[0] : fold > 0.72 ? col[2] : col[1];
      if (k === 0 || k === w - 1) c = col[0];
      if (k === 2 || k === w - 3) c = trim; // border stripes (gold; red on the black banner)
      if (fromEnd < tail + 2 && fromEnd >= tail && Math.abs(k - (w - 1) / 2) >= tail - fromEnd - 1) c = trim;
      pc.set(x0 + k, y, c);
    }
  }
  // rod with gold finials
  pc.rect(x0 - 4, top - 3, w + 8, 3, CEL.g2);
  pc.rect(x0 - 4, top - 3, w + 8, 1, CEL.g4);
  pc.rect(x0 - 6, top - 4, 3, 5, CEL.g3);
  pc.rect(x0 + w + 3, top - 4, 3, 5, CEL.g3);
  // tassels on the tail points
  for (const tx of [x0 + 1, x0 + w - 2]) for (let k = 0; k < 6; k++) pc.set(tx, bottom + k, kind === 'bleach' ? (k % 2 ? CEL.redD : CEL.red) : k % 2 ? CEL.g2 : CEL.g3);
  if (plain) return;
  // the motif, centred in the upper part
  const my = top + Math.min(kind === 'red' ? 52 : 40, Math.round((bottom - top) * 0.32));
  const R = Math.round(w * 0.32);
  const ink = col[0];
  if (kind === 'orange') {
    // a spiral swirl (whirlpool), dark on a pale disc
    for (let y = -R - 1; y <= R + 1; y++) for (let x = -R - 1; x <= R + 1; x++) if (x * x + y * y <= (R + 1) * (R + 1)) pc.set(cx + x, my + y, '#ffe2b0');
    for (let t = 0; t < 6.2 * 2.2; t += 0.04) {
      const rr = (t / (6.2 * 2.2)) * R;
      pc.set(Math.round(cx + Math.cos(t) * rr), Math.round(my + Math.sin(t) * rr), ink);
      pc.set(Math.round(cx + Math.cos(t) * rr + 0.6), Math.round(my + Math.sin(t) * rr), ink);
    }
  } else if (kind === 'red') {
    // a straw hat seen from the side: a round crown, a red band, a wide brim, all with a dark outline
    const straw = '#f0c860';
    const strawD = '#b88a30';
    const cr = R - 1;
    const ch = R - 2;
    for (let y = -ch - 1; y <= 3; y++) for (let x = -cr - 6; x <= cr + 6; x++) {
      const inCrown = y <= 0 && (x * x) / (cr * cr) + (y * y) / (ch * ch) <= 1;
      const inBrim = y >= 1 && y <= 2 && Math.abs(x) <= cr + 4 - (y === 2 ? 1 : 0);
      if (inCrown) pc.set(cx + x, my + y, y >= -3 && y <= -2 ? CEL.redD : x > cr / 3 ? strawD : straw);
      else if (inBrim) pc.set(cx + x, my + y, y === 2 ? strawD : straw);
    }
    // outline: any empty-of-hat pixel touching the hat turns ink
    const hat = (x: number, y: number) => (y <= 0 && (x * x) / (cr * cr) + (y * y) / (ch * ch) <= 1) || (y >= 1 && y <= 2 && Math.abs(x) <= cr + 4 - (y === 2 ? 1 : 0));
    for (let y = -ch - 2; y <= 4; y++) for (let x = -cr - 6; x <= cr + 6; x++) {
      if (hat(x, y)) continue;
      if (hat(x - 1, y) || hat(x + 1, y) || hat(x, y - 1) || hat(x, y + 1)) pc.set(cx + x, my + y, ink);
    }
  } else if (kind === 'bleach') {
    // a white hollow mask: an oval face, dark eye slits, a row of teeth and two red marks over one eye
    const rx = R - 1;
    const ry = R + 2;
    for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) {
      const e = (x * x) / (rx * rx) + (y * y) / (ry * ry);
      if (e > 1) continue;
      let c = e > 0.82 ? CEL.boneD : x > rx * 0.35 ? CEL.boneD : CEL.bone;
      const eye = Math.abs(y + 2) <= 1 && Math.abs(Math.abs(x) - rx * 0.45) <= rx * 0.28 && !(y === -3 && Math.abs(Math.abs(x) - rx * 0.45) > rx * 0.18);
      if (eye) c = CEL.ink;
      if (y === Math.round(ry * 0.5) && Math.abs(x) <= rx * 0.55) c = CEL.ink; // the mouth line
      if (y > Math.round(ry * 0.5) - 3 && y < Math.round(ry * 0.5) + 3 && Math.abs(x) <= rx * 0.55 && (x & 1) === 0 && y !== Math.round(ry * 0.5)) c = CEL.boneD; // teeth
      if ((x === -Math.round(rx * 0.55) || x === -Math.round(rx * 0.3)) && y < -3) c = CEL.red; // red marks on the brow
      pc.set(cx + x, my + y, c);
    }
    // a thin crescent behind the mask (the moon over the blade)
    for (let a = -1.1; a < 1.1; a += 0.03) {
      const x = Math.round(cx + Math.sin(a) * (R + 5));
      const y = Math.round(my - Math.cos(a) * (R + 5) * 0.4 - R - 4);
      pc.set(x, y, CEL.bone);
    }
  } else {
    // an orange orb with a star inside, gold ring
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const d = Math.hypot(x, y);
      if (d > R) continue;
      pc.set(cx + x, my + y, d > R - 1.2 ? CEL.g3 : x + y < -R * 0.6 ? '#ffd28a' : '#f39a2a');
    }
    for (let i = 0; i < 5; i++) {
      for (let t = 0; t < 1; t += 0.08) {
        const a0 = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
        const a1 = a0 + (2 * Math.PI) / 5 * 2;
        const r = R * 0.6;
        const x = cx + Math.cos(a0) * r * (1 - t) + Math.cos(a1) * r * t;
        const y = my + Math.sin(a0) * r * (1 - t) + Math.sin(a1) * r * t;
        pc.set(Math.round(x), Math.round(y), '#c8281e');
      }
    }
  }
}

/** Haze a colour toward the evening air (distance). */
const far = (c: string, k = 0.3) => mix(c, CEL.haze, k);

function paintDome(pc: PixelCanvas): void {
  const { cx, base, rx, ry } = DOME;
  // drum: a ring of small columns with warm lit windows, between the dome and the bridge
  const d0 = base;
  const d1 = BRIDGE_Y - 2;
  const dw = rx - 14;
  for (let y = d0; y < d1; y++) for (let x = cx - dw; x <= cx + dw; x++) {
    const k = (x - (cx - dw)) % 22;
    const win = k > 5 && k < 18 && y > d0 + 10 && y < d1 - 6;
    let c: string;
    if (win) {
      const arch = y < d0 + 16 && Math.abs(k - 11.5) > (y - d0 - 10) + 1;
      c = arch ? far(CEL.m3, 0.25) : y > d1 - 12 ? '#ffb85a' : '#ffd88a';
    } else c = far(ramp(MARBLE, 0.6 + ((x - cx) / dw) * 0.25, x, y), 0.25);
    if (y === d0 || y === d0 + 1 || y === d1 - 2) c = far(CEL.g3, 0.2);
    pc.set(x, y, c);
  }
  // the dome: banded marble shading lit from the right, gold ribs and a cornice
  for (let y = base - ry; y < base; y++) {
    const hw = rx * Math.sqrt(1 - ((base - y) / ry) ** 2);
    for (let x = Math.floor(cx - hw); x <= cx + hw; x++) {
      const t = (x - cx) / Math.max(1, hw);
      const lit = 0.52 + t * 0.32 - ((base - y) / ry) * 0.05;
      let c = far(ramp(MARBLE, lit, x, y), 0.22);
      for (let k = -3; k <= 3; k++) {
        const rib = cx + hw * Math.sin((k * Math.PI) / 8);
        if (Math.abs(x - rib) < 0.8) c = far(k > 0 ? CEL.g3 : CEL.g2, 0.2);
      }
      if (Math.abs(x - cx - hw) < 1 || Math.abs(x - cx + hw) < 1) c = far(P.ink, 0.35);
      pc.set(x, y, c);
    }
  }
  for (let x = cx - rx - 4; x <= cx + rx + 4; x++) for (let k = 0; k < 6; k++) pc.set(x, base - 2 + k, k < 2 ? far(CEL.g4, 0.2) : k < 4 ? far(CEL.g2, 0.2) : far(CEL.m2, 0.3));
  // the lantern cupola with a glowing star orb on the spire (all inside the map: top - 34 >= 0)
  const top = base - ry;
  for (let y = top - 13; y < top + 2; y++) for (let x = cx - 12; x <= cx + 12; x++) {
    const k = (x - cx + 12) % 6;
    pc.set(x, y, k === 2 || k === 3 ? (y > top - 10 ? '#ffd88a' : far(CEL.m4, 0.2)) : far(ramp(MARBLE, 0.55 + (x - cx) / 40, x, y), 0.2));
  }
  for (let x = cx - 14; x <= cx + 14; x++) pc.set(x, top - 14, far(CEL.g3, 0.15));
  for (let y = top - 21; y < top - 14; y++) {
    const hw = 13 * Math.sqrt(1 - ((top - 14 - y) / 7) ** 2);
    for (let x = Math.floor(cx - hw); x <= cx + hw; x++) pc.set(x, y, far(x > cx ? CEL.g4 : CEL.g2, 0.15));
  }
  for (let y = top - 29; y < top - 21; y++) pc.set(cx, y, far(CEL.g3, 0.1));
  for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (x * x + y * y <= 17) pc.set(cx + x, top - 32 + y, Math.abs(x) + Math.abs(y) < 3 ? CEL.g5 : CEL.g4);
}

function paintArch(pc: PixelCanvas): void {
  const { x0, x1, spring, band } = ARCH;
  // spandrel wall between the bridge and the arch, with gold medallions
  for (let x = 27 * TILE; x < W - 27 * TILE; x++) {
    const iy = archY(x);
    for (let y = BRIDGE_Y + 8; y < iy; y++) {
      let c = far(ramp(MARBLE, 0.5 + ((x - CX) / 420) * 0.3, x, y), 0.3);
      const a = ashlar(x, y - BRIDGE_Y, 40, 14, 5);
      if (a.joint) c = far(CEL.m2, 0.35);
      pc.set(x, y, c);
    }
  }
  // a gold dentil frieze under the bridge deck
  for (let x = 27 * TILE; x < W - 27 * TILE; x++) for (let k = 0; k < 9; k++) {
    const y = BRIDGE_Y + 10 + k;
    const c = k === 0 ? CEL.g4 : k === 1 ? CEL.g2 : k < 6 ? (x % 6 < 4 ? CEL.g3 : CEL.g0) : k === 6 ? CEL.g1 : CEL.m2;
    pc.set(x, y, far(c, 0.12));
  }
  for (const mx of [CX - 196, CX + 196]) {
    for (let y = -11; y <= 11; y++) for (let x = -11; x <= 11; x++) {
      const d = Math.hypot(x, y);
      if (d <= 11) pc.set(mx + x, BRIDGE_Y + 40 + y, d > 9.5 ? far(CEL.g1, 0.2) : d > 7 ? far(CEL.g3, 0.15) : far(x > 0 ? CEL.m5 : CEL.m3, 0.2));
    }
  }
  // archivolt: voussoirs with a gold rim, a keystone with a small sun
  for (let x = x0 - band; x <= x1 + band; x++) {
    const iy = archY(x);
    for (let k = 0; k < band; k++) {
      const y = iy - k;
      const vous = Math.floor(Math.atan2(iy - spring, x - CX) * 14);
      let c = far(ramp(MARBLE, 0.68 + (vous & 1 ? 0.06 : -0.06) + ((x - CX) / 500) * 0.2, x, y), 0.18);
      if (k === 0) c = far(CEL.g2, 0.15);
      if (k === 1) c = far(CEL.g4, 0.12);
      if (k === band - 1) c = far(CEL.g3, 0.15);
      pc.set(x, y + band - 1, c);
    }
  }
  const ky = ARCH.crown;
  for (let y = ky - 6; y < ky + band + 10; y++) for (let x = CX - 12; x <= CX + 12; x++) {
    const w = 8 + (y - ky + 6) * 0.25;
    if (Math.abs(x - CX) > w) continue;
    pc.set(x, y, Math.abs(x - CX) > w - 1.5 ? far(CEL.g1, 0.1) : far(x > CX ? CEL.g4 : CEL.g3, 0.1));
  }
  // pillars: from the bridge down to the stage, fluted, with gold capitals at the springline and bases on the stage
  for (const [pl, pr] of [[27 * TILE, x0], [x1, W - 27 * TILE]] as const) {
    for (let y = BRIDGE_Y + 8; y < STAGE_Y; y++) for (let x = pl; x < pr; x++) {
      if (y < archY(x) + band) continue;
      const k = (x - pl) % 6;
      const t = 0.5 + ((x - pl) / (pr - pl) - 0.5) * 0.5 + (pl < CX ? 0.06 : -0.08);
      let c = far(ramp(MARBLE, t + (k === 0 ? -0.16 : 0), x, y), 0.32);
      if (y > STAGE_Y - 10) c = far(y > STAGE_Y - 4 ? CEL.g2 : CEL.m3, 0.25);
      pc.set(x, y, c);
    }
    for (let y = spring + band - 4; y < spring + band + 8; y++) for (let x = pl - 4; x < pr + 4; x++) pc.set(x, y, far(y < spring + band ? CEL.g4 : y < spring + band + 4 ? CEL.g3 : CEL.g1, 0.15));
  }
}

/** Low arcade behind the terrace sides: columns and round arches, the sky showing through. */
function paintArcade(pc: PixelCanvas): void {
  const top = TERRACE_Y - 120;
  for (const side of [0, 1]) {
    for (let i = 0; i < 4; i++) {
      const lx = 4 * TILE + 8 + i * 52;
      const x0 = side === 0 ? lx : W - lx - 10;
      for (let y = top; y < TERRACE_Y; y++) for (let x = x0; x < x0 + 10; x++) pc.set(x, y, far(ramp(MARBLE, 0.45 + (x - x0) / 30, x, y), 0.45));
      for (let x = x0 - 3; x < x0 + 13; x++) for (let k = 0; k < 4; k++) pc.set(x, top + k, far(k < 2 ? CEL.g3 : CEL.g1, 0.35));
      if (i < 3) {
        // arch to the next column
        const ax = side === 0 ? x0 + 10 : x0 - 42;
        for (let x = ax; x < ax + 42; x++) {
          const t = (x - ax - 21) / 21;
          const ay = top - Math.round(Math.sqrt(Math.max(0, 1 - t * t)) * 16);
          for (let y = ay - 5; y < ay; y++) pc.set(x, y, far(CEL.m3, 0.45));
          pc.set(x, ay - 6, far(CEL.g2, 0.35));
        }
      }
    }
    // entablature on top
    const ex0 = side === 0 ? 4 * TILE : W - 4 * TILE - 176;
    for (let x = ex0; x < ex0 + 176; x++) for (let y = top - 30; y < top - 20; y++) pc.set(x, y, far(y === top - 30 ? CEL.g4 : y < top - 27 ? CEL.g2 : ramp(MARBLE, 0.55, x, y), 0.4));
  }
}

/** Halo: a thin glowing gold ellipse behind the ring platform. */
function paintHalo(pc: PixelCanvas): void {
  const y0 = 24 * TILE + 4;
  for (let a = 0; a < Math.PI * 2; a += 0.0015) {
    const x = Math.round(CX + Math.cos(a) * 118);
    const y = Math.round(y0 + Math.sin(a) * 24);
    const front = Math.sin(a) > 0;
    if (!front) {
      if (!pc.alphaAt(x, y)) pc.set(x, y, mix(CEL.g2, CEL.haze, 0.35)); // the back half, fainter
      continue;
    }
    pc.set(x, y - 1, CEL.g5);
    pc.set(x, y, CEL.g4);
    pc.set(x, y + 1, CEL.g3);
    pc.set(x, y + 2, CEL.g1);
  }
}

/** Gold finials and crystal drops under the floating slabs. */
function paintFinials(pc: PixelCanvas): void {
  for (const c of CRYSTALS) {
    const y0 = c.y - 13;
    for (let k = 0; k < 9; k++) for (let x = -(4 - (k >> 1)); x <= 4 - (k >> 1); x++) pc.set(c.x + x, y0 + k, x > 0 ? CEL.g4 : x < -1 ? CEL.g1 : CEL.g3);
    for (let k = 0; k < 9; k++) {
      const hw = k < 3 ? k : 8 - k > 2 ? 2 : 8 - k;
      for (let x = -hw; x <= hw; x++) pc.set(c.x + x, c.y - 4 + k, x >= 0 ? CEL.crystal : CEL.crystalD);
    }
  }
}

function paintBrazierStands(pc: PixelCanvas): void {
  for (const b of BRAZIERS) {
    const h = b.big ? 14 : 9;
    const bw = b.big ? 9 : 6;
    // tripod legs
    for (let k = 0; k < h; k++) {
      const y = b.y - 1 - k;
      const spread = Math.round((h - k) * 0.35);
      pc.set(b.x - spread, y, CEL.g1);
      pc.set(b.x + spread, y, CEL.g2);
      pc.set(b.x, y, CEL.g2);
    }
    // bowl
    const by = b.y - h;
    for (let y = 0; y < 5; y++) for (let x = -bw + y; x <= bw - y; x++) pc.set(b.x + x, by - 4 + y, y === 0 ? CEL.g4 : x > 1 ? CEL.g3 : CEL.g2);
    for (let x = -bw; x <= bw; x++) pc.set(b.x + x, by - 5, P.ink);
    for (let x = -bw + 1; x <= bw - 1; x++) pc.set(b.x + x, by - 5, '#ff9a3a'); // coals
  }
}

/** Where a brazier's flame sits (px). */
export const flameAt = (b: { x: number; y: number; big: boolean }) => ({ x: b.x, y: b.y - (b.big ? 14 : 9) - 5 });

/** The place of honour: a big blue-and-gold medallion with the star orb, on the dome face over the arch, with ribbons. */
function paintHonour(pc: PixelCanvas): void {
  const { x: hx, y: hy, r } = HONOUR;
  // two blue ribbons falling from behind the medallion to the cornice, swallow-tailed
  for (const side of [-1, 1]) {
    for (let y = hy; y < DOME.base + 18; y++) {
      const t = (y - hy) / (DOME.base + 18 - hy);
      const xc = hx + side * (r * 0.55 + t * 18);
      for (let k = -5; k <= 5; k++) {
        if (y > DOME.base + 10 && Math.abs(k) < DOME.base + 18 - y - 3) continue; // swallowtail
        pc.set(Math.round(xc + k), y, k === -5 || k === 5 ? CEL.g3 : k * side > 1 ? CEL.blueL : k * side < -2 ? CEL.blueD : CEL.blue);
      }
    }
  }
  // gold sunburst behind the disc
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const len = r + (i % 2 ? 7 : 12);
    for (let d = r - 2; d < len; d++) pc.set(Math.round(hx + Math.cos(a) * d), Math.round(hy + Math.sin(a) * d), i % 2 ? CEL.g2 : CEL.g4);
  }
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    const d = Math.hypot(x, y);
    if (d > r) continue;
    let c: string;
    if (d > r - 1.2) c = P.ink;
    else if (d > r - 4) c = x + y < 0 ? CEL.g4 : CEL.g2; // gold rim
    else if (d > r - 5) c = CEL.g1;
    else c = d > r * 0.62 ? (x - y > 0 ? CEL.blueL : CEL.blue) : CEL.blueD; // deep blue field
    pc.set(hx + x, hy + y, c);
  }
  // the orange orb with four red stars (an original star-orb motif), centre of the medallion
  const or = Math.round(r * 0.58);
  for (let y = -or; y <= or; y++) for (let x = -or; x <= or; x++) {
    const d = Math.hypot(x, y);
    if (d > or) continue;
    pc.set(hx + x, hy + y, d > or - 1.2 ? CEL.g1 : x + y < -or * 0.7 ? '#fff0c8' : x + y < -or * 0.2 ? '#ffc26a' : '#f39a2a');
  }
  const star = (sx: number, sy: number, sr: number) => {
    for (let i = 0; i < 5; i++) {
      const a0 = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      const a1 = a0 + (4 * Math.PI) / 5;
      for (let t = 0; t <= 1; t += 0.1) pc.set(Math.round(sx + Math.cos(a0) * sr * (1 - t) + Math.cos(a1) * sr * t), Math.round(sy + Math.sin(a0) * sr * (1 - t) + Math.sin(a1) * sr * t), '#c8281e');
    }
  };
  star(hx - 5, hy - 4, 4);
  star(hx + 5, hy - 4, 4);
  star(hx - 5, hy + 5, 4);
  star(hx + 5, hy + 5, 4);
}

function paintBackdrop(pc: PixelCanvas): void {
  paintDome(pc);
  paintHonour(pc);
  paintArcade(pc);
  paintArch(pc);
  for (const b of BANNERS) paintBanner(pc, b.x, b.top, b.bottom, b.kind, b.x === CX ? 40 : 34);
  paintHalo(pc);
  paintFinials(pc);
  paintBrazierStands(pc);
}

/** World-sized celestial scenery: backdrop architecture + the playable marble. */
export function bakeCelestialScenery(scene: Phaser.Scene, def: MapDef): string {
  const key = 'arena-scenery-' + def.id;
  if (scene.textures.exists(key)) return key;
  parseMap(def); // validates the rows (and keeps the art tied to this map)
  const terrain = paintTerrain();
  const pc = new PixelCanvas(W, H);
  paintBackdrop(pc);
  for (let i = 0; i < pc.px.length; i++) if (terrain.px[i] >>> 24) pc.px[i] = terrain.px[i];
  scene.textures.addCanvas(key, pc.flush());
  return key;
}

// ------------------------------------------------------------------ parallax backdrop (640x360, tileable)

const BW = 640;
const BH = 360;
const wrap = (x: number) => ((x % BW) + BW) % BW;

/** Twilight sky stops (y, colour): deep indigo at the top, violet, rose, then gold at the horizon. */
const SKY: [number, string][] = [[0, '#0c0824'], [70, '#1c1450'], [140, '#3a2476'], [200, '#6a3488'], [245, '#b04e86'], [280, '#e8805e'], [310, '#f8bf6c'], [360, '#ffe3a0']];
export const CELESTIAL_SKY = SKY[0][1];

function bandSky(pc: PixelCanvas): void {
  for (let y = 0; y < BH; y++) {
    let i = 0;
    while (i < SKY.length - 2 && y > SKY[i + 1][0]) i++;
    const [y0, c0] = SKY[i];
    const [y1, c1] = SKY[i + 1];
    const t = clamp((y - y0) / Math.max(1, y1 - y0), 0, 1) * 8;
    const a = mix(c0, c1, Math.floor(t) / 8);
    const b = mix(c0, c1, Math.min(8, Math.floor(t) + 1) / 8);
    for (let x = 0; x < BW; x++) pc.set(x, y, t % 1 > bayer(x, y) ? b : a);
  }
}

function skyStars(pc: PixelCanvas, frame: number, frames: number, twinkleOnly: boolean): void {
  for (let i = 0; i < 260; i++) {
    const x = Math.floor(hash2(i, 0, 17) * BW);
    const y = Math.floor(hash2(i, 1, 17) ** 1.7 * 190);
    const b = hash2(i, 2, 17);
    const ph = (hash2(i, 3, 17) * frames) | 0;
    const on = (frame + ph) % frames;
    if (twinkleOnly) {
      if (b < 0.9) continue;
      if (on === 0) {
        pc.set(x, y, '#ffffff');
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) pc.set(wrap(x + dx), y + dy, '#d8d0ff', 200);
      } else if (on === 1) pc.set(x, y, '#fff4d0');
      continue;
    }
    const fade = 1 - y / 200;
    pc.light(x, y, b > 0.7 ? '#fff6e0' : '#b8b0f0', (0.35 + b * 0.6) * fade);
  }
}

/** Aurora ribbons: curtains of light swaying across the upper sky (teal into rose). */
function aurora(pc: PixelCanvas): void {
  for (const [base, amp, ph, col, top, k] of [[70, 16, 0.6, '#5ff0c8', '#c070e0', 0.32], [104, 12, 2.4, '#7ad8ff', '#f080c0', 0.22]] as const) {
    for (let x = 0; x < BW; x++) {
      const a = (x / BW) * Math.PI * 2;
      const y0 = base + Math.sin(a * 2 + ph) * amp + Math.sin(a * 5 + ph * 2) * 4;
      const len = 26 + Math.sin(a * 7 + ph) * 10 + hash2(x >> 1, 4, 9) * 8;
      const str = (0.55 + 0.45 * Math.sin(a * 3 + ph * 3)) * k;
      if (str <= 0.03) continue;
      for (let j = 0; j < len; j++) {
        const t = j / len; // 0 = top of the curtain
        const amt = str * (t < 0.75 ? t / 0.75 : (1 - t) / 0.25) * ((x & 1) && j % 3 === 0 ? 0.6 : 1);
        pc.light(x, Math.round(y0 - len + j), mix(top, col, t), amt);
      }
    }
  }
}

function bigMoon(pc: PixelCanvas): void {
  const cx = 150, cy = 96, r = 40;
  pc.bloom(cx, cy, 120, 100, '#c8b8ff', 0.22);
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    const d = Math.hypot(x, y);
    if (d > r) continue;
    const lit = 0.75 - (x + y) / (r * 3.2);
    let c = mix('#e8e2ff', '#fff8ea', clamp(lit, 0, 1));
    if (d > r - 1.5) c = '#d8ccff';
    // maria and craters: soft round patches with a darker rim
    for (const [mx, my, mr] of [[12, -8, 9], [-14, 14, 6], [-6, -18, 5], [20, 12, 4], [-22, -2, 3.5], [4, 22, 3]] as const) {
      const dd = Math.hypot(x - mx, y - my);
      if (dd < mr) c = mix(c, '#b4acd8', dd > mr - 1.2 ? 0.55 : 0.35);
    }
    // a soft violet shadow on the lower left (lit by the sunset from the right)
    if (x - y * 0.3 < -r * 0.55) c = mix(c, '#8a7ac8', 0.35);
    pc.set(cx + x, cy + y, c);
  }
}

function settingSun(pc: PixelCanvas): void {
  const cx = 470, cy = 300, r = 34;
  pc.bloom(cx, cy, 280, 120, '#ffd890', 0.35);
  pc.bloom(cx, cy, 120, 70, '#fff0c0', 0.4);
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    if (x * x + y * y > r * r) continue;
    const band = (cy + y) % 7 === 0 && y > 4; // heat bands near the horizon
    pc.set(cx + x, cy + y, band ? '#ffd27a' : y < -r * 0.4 ? '#fffbe6' : '#fff0c0');
  }
}

/** A floating island: grassy top, an inverted rock cone, a tiny temple and a thread of waterfall. */
function floatIsland(pc: PixelCanvas, x: number, y: number, w: number, seed: number, haze: number, fallLen: number): void {
  const rock = mix('#5a4a7a', CEL.haze, haze);
  const rockD = mix('#3a2e5a', CEL.haze, haze);
  const rockL = mix('#c88a7a', CEL.haze, haze);
  const grass = mix('#7aa86a', CEL.haze2, haze);
  const depth = w * 0.8;
  for (let r = 0; r < depth; r++) {
    const t = r / depth;
    const half = (w / 2) * (1 - t) ** 1.25 * (0.88 + hash2(r >> 2, 1, seed) * 0.24);
    for (let k = -half; k <= half; k++) {
      const xx = wrap(Math.round(x + k));
      pc.set(xx, y + r, k > half * 0.35 ? rockL : k < -half * 0.3 ? rockD : rock);
    }
  }
  for (let k = -w / 2 - 1; k <= w / 2 + 1; k++) {
    pc.set(wrap(Math.round(x + k)), y - 1, grass);
    pc.set(wrap(Math.round(x + k)), y, mix(grass, rock, 0.4));
    if (hash2(k | 0, 3, seed) < 0.4) pc.set(wrap(Math.round(x + k)), y - 2, grass);
  }
  // tiny temple: three columns and a roof
  const tx = Math.round(x - w * 0.15);
  const stone = mix('#f0e4d8', CEL.haze, haze);
  const gold = mix(CEL.g3, CEL.haze, haze * 0.8);
  const th = Math.max(5, Math.round(w * 0.16));
  for (let i = 0; i < 3; i++) for (let k = 0; k < th; k++) pc.set(wrap(tx + i * 4), y - 2 - k, stone);
  for (let k = -2; k <= 10; k++) pc.set(wrap(tx + k), y - 3 - th, gold);
  for (let k = 0; k <= 5; k++) pc.set(wrap(tx + 4 - 0 + (k - 2)), y - 4 - th - (k < 3 ? k : 5 - k), stone);
  // waterfall off the edge into the clouds
  const fx = Math.round(x + w * 0.38);
  for (let k = 0; k < fallLen; k++) {
    const a = 1 - k / fallLen;
    pc.light(wrap(fx), y + k, '#e8f4ff', 0.8 * a);
    pc.light(wrap(fx + 1), y + k, '#a8c8f0', 0.6 * a);
    if (k % 4 === 0) pc.light(wrap(fx + (k % 8 ? -1 : 2)), y + k, '#ffffff', 0.4 * a);
  }
}

/** Puffy cloud sea: stacked round puffs, gold-lit tops, rose bodies, violet bellies. */
function cloudSea(pc: PixelCanvas, base: number, n: number, seed: number, rMin: number, rMax: number, tones: [string, string, string, string]): void {
  for (let i = 0; i < n; i++) {
    const cx = Math.floor((i / n) * BW + hash2(i, 0, seed) * 30);
    const r = rMin + Math.floor(hash2(i, 1, seed) * (rMax - rMin));
    const cy = base + Math.floor(hash2(i, 2, seed) * 14) - r * 0.3;
    for (let y = -r; y <= BH - cy; y++) for (let x = -r; x <= r; x++) {
      if (y < 0 && x * x + y * y > r * r) continue;
      if (y >= 0 && Math.abs(x) > r) continue;
      const lit = -(y / r) + x / (r * 2.2);
      const c = lit > 0.62 ? tones[0] : lit > 0.25 ? tones[1] : lit > -0.25 ? tones[2] : tones[3];
      pc.set(wrap(cx + x), Math.round(cy + y), c);
    }
  }
}

/** Celestial parallax layers (registered in backgroundArt PAINTERS). */
export function paintCelestialBackground(pc: PixelCanvas, layer: 'far' | 'clouds' | 'mid' | 'near' | 'fx', frame = 0, frames = 1): void {
  if (layer === 'far') {
    bandSky(pc);
    skyStars(pc, 0, 1, false);
    aurora(pc);
    bigMoon(pc);
    settingSun(pc);
    // the distant cloud horizon
    cloudSea(pc, 300, 22, 5, 10, 22, [mix('#ffe6b0', '#f8bf6c', 0.3), '#f2a878', '#d27a8a', '#9a5a92']);
  } else if (layer === 'clouds') {
    // long thin wisps catching the sunset on their undersides
    for (let i = 0; i < 9; i++) {
      const cx = Math.floor(hash2(i, 0, 41) * BW);
      const cy = 150 + Math.floor(hash2(i, 1, 41) * 110);
      const len = 70 + Math.floor(hash2(i, 2, 41) * 110);
      const th = 3 + Math.floor(hash2(i, 3, 41) * 4);
      for (let k = 0; k < len; k++) {
        const t = k / len;
        const h = Math.round(th * Math.sin(t * Math.PI) + (hash2(k >> 3, i, 7) - 0.5) * 2);
        for (let y = 0; y < h; y++) pc.set(wrap(cx + k), cy - y, y === 0 ? '#ffc890' : y === 1 ? '#e89a9a' : '#b07aa8', 235);
      }
    }
  } else if (layer === 'mid') {
    floatIsland(pc, 70, 196, 46, 3, 0.55, 90);
    floatIsland(pc, 300, 150, 30, 7, 0.65, 120);
    floatIsland(pc, 545, 214, 62, 11, 0.45, 70);
    floatIsland(pc, 410, 236, 22, 13, 0.6, 50);
  } else if (layer === 'near') {
    cloudSea(pc, 322, 16, 9, 18, 34, ['#fff0c8', '#f6b890', '#d0809a', '#7a4a8a']);
    cloudSea(pc, 344, 20, 23, 12, 24, ['#ffe0b0', '#e8a090', '#b46a92', '#5a3a78']);
  } else {
    skyStars(pc, frame, frames, true);
  }
}
