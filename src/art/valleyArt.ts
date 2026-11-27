import type Phaser from 'phaser';
import { TILE } from '../sim/constants';
import { parseMap, type MapDef } from '../sim/map/mapData';
import { VALLEY_H, VALLEY_LAND, VALLEY_STATUE, VALLEY_W, type TileBox } from '../sim/map/maps/valley';
import { TK } from '../sim/map/tiles';
import { hash2, PixelCanvas } from './canvas';
import { mix, P } from './palette';

// Valley of the End (map 'valley', v4 after the anime): a deep canyon of mossy green rock, two colossal armoured stone
// statues, and a massive waterfall that pours through a notch in the cliff BEHIND them, down to the river at their feet.
// The statues ARE the terrain: their cells are '#' tiles that the valley tileset leaves transparent ('#' and '-'
// paint nothing here), and this file paints them over exactly those cells into the world-sized scenery texture
// (arenaArt's bakeArenaScenery hands the 'valley' theme over to bakeValleyScenery). Same pixel rules as the
// fighters: whole pixels, flat tones, 1 px ink outline around the playable silhouette, banded/dithered gradients.
// render/ValleyFx.ts animates the falls, the foam cloud, the mist, the spray on the boulders and the river surface.

/** 'day' (default, like the anime), 'dusk', or 'rain' (the rainy grey-blue of the first fight): flips the sky palette. */
export const VALLEY_WEATHER: 'day' | 'dusk' | 'rain' = 'day';

const SKY = {
  day: { top: '#2d5fb4', mid: '#5b93d6', low: '#b3d6ec', sun: '#fff6dc', far: '#7095bb', far2: '#5a7d9e', haze: '#a9c6d8', clouds: '#f1f7fa' },
  dusk: { top: '#28304f', mid: '#6a5d80', low: '#d99877', sun: '#ffd49a', far: '#56607f', far2: '#434c6b', haze: '#9a8aa0', clouds: '#c7a0a0' },
  rain: { top: '#2c3646', mid: '#56677a', low: '#8ea1ad', sun: '#c8d6dc', far: '#4e5d6c', far2: '#3f4c5b', haze: '#8094a0', clouds: '#73828f' },
}[VALLEY_WEATHER];

/** Statue stone (weathered grey-green), canyon rock (mossy green), moss, water. */
const C = {
  s0: '#1b2622', s1: '#2d3d35', s2: '#44574a', s3: '#5d735f', s4: '#7d927a', s5: '#a1b398',
  r0: '#12201a', r1: '#1c3326', r2: '#294833', r3: '#3b6243', r4: '#578352',
  m0: '#24401e', m1: '#386127', m2: '#588b35', m3: '#85b350',
  w0: '#0f3445', w1: '#1b5666', w2: '#338995', w3: '#73c3c4', w4: '#b6e6e3', foam: '#eaf8f4',
};
const STONE = [C.s0, C.s1, C.s2, C.s3, C.s4];
const ROCK = [C.r0, C.r1, C.r2, C.r3, C.r4];

const W = VALLEY_W * TILE;
const LIP_Y = VALLEY_LAND.lip * TILE;
/** the waterfall (px): pours through the cliff notch, crest just above the lip, foot in the river */
export const FALLS = { x0: VALLEY_LAND.notchX0 * TILE, x1: (VALLEY_LAND.notchX1 + 1) * TILE, crest: LIP_Y - 4 };
/** river surface (px): fighters standing on the riverbed are this many px deep in the water */
export const RIVER = { y: VALLEY_LAND.riverBed * TILE - 8, x0: (VALLEY_LAND.cliffX + 1) * TILE, x1: W - (VALLEY_LAND.cliffX + 1) * TILE };

/** Deep river colour at world y: the surface teal darkening with depth (the bed and everything below the map are just deep water). */
export function waterAt(y: number): string {
  const d = Math.max(0, y - RIVER.y);
  const band = Math.floor(d / 6) * 6; // (6 px bands: no per-pixel noise, so no seams between the baked scenery and the fill below the map)
  return mix(mix(C.w1, C.w0, Math.min(1, band / 110)), '#0a1822', Math.min(0.75, band / 520));
}
/** how far the deep water is drawn below the map (px), so a zoomed-out camera never sees empty space under the river */
export const DEEP_BELOW = 1600;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bayer = (x: number, y: number) => BAYER[(y & 3) * 4 + (x & 3)] / 16;
const inBox = (b: TileBox, tx: number, ty: number) => tx >= b[0] && tx <= b[2] && ty >= b[1] && ty <= b[3];
const mirrorTx = (tx: number) => (tx < VALLEY_W / 2 ? tx : VALLEY_W - 1 - tx);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ tiles

type TilePainter = (pc: PixelCanvas, ox: number, oy: number, mask: number, seed: number) => void;

/** Hanging vine (the valley's ladders): two twisted strands with leaves. */
const vine: TilePainter = (pc, ox, oy, _m, seed) => {
  for (let y = 0; y < 16; y++) {
    const a = 6 + Math.round(Math.sin((y + seed) * 0.55) * 2);
    const b = 9 + Math.round(Math.sin((y + seed) * 0.55 + 2.4) * 2);
    pc.set(ox + a, oy + y, C.m0);
    pc.set(ox + a + 1, oy + y, C.m1);
    pc.set(ox + b, oy + y, C.m0);
    pc.set(ox + b + 1, oy + y, C.m1);
  }
  for (const [x, y] of [[3, 2], [11, 6], [4, 10], [12, 13]]) {
    pc.rect(ox + x, oy + y, 3, 2, C.m2);
    pc.set(ox + x + (x < 8 ? 0 : 2), oy + y, C.m3);
    pc.set(ox + x + 1, oy + y + 2, C.m0);
  }
};
const none: TilePainter = () => undefined;

/** Valley tile painters by tile kind: stone and ledges are painted by the scenery (transparent here). */
export const VALLEY_TILES: Record<number, TilePainter> = { [TK.CONCRETE]: none, [TK.PLAT_WOOD]: none, [TK.LADDER]: vine };

// ------------------------------------------------------------------ parallax backdrop (640x360, tileable)

const BW = 640;
const BH = 360;
const wrap = (x: number) => ((x % BW) + BW) % BW;

function bandSky(pc: PixelCanvas, stops: [number, string][]): void {
  for (let y = 0; y < BH; y++) {
    let i = 0;
    while (i < stops.length - 2 && y > stops[i + 1][0]) i++;
    const [y0, c0] = stops[i];
    const [y1, c1] = stops[i + 1];
    const t = Math.max(0, Math.min(1, (y - y0) / Math.max(1, y1 - y0))) * 10;
    const a = mix(c0, c1, Math.floor(t) / 10);
    const b = mix(c0, c1, Math.min(10, Math.floor(t) + 1) / 10);
    for (let x = 0; x < BW; x++) pc.set(x, y, t % 1 > bayer(x, y) ? b : a);
  }
}

function ridge(pc: PixelCanvas, base: number, amp: number, color: string, seed: number, freq: number, lit: string): void {
  for (let x = 0; x < BW; x++) {
    const a = (x / BW) * Math.PI * 2;
    const h = amp * (0.55 + 0.3 * Math.sin(a * freq + seed) + 0.15 * Math.sin(a * freq * 3 + seed * 2)) + Math.floor(hash2(x >> 3, 1, seed) * 3);
    const top = Math.floor(base - h);
    const a2 = ((x + 6) / BW) * Math.PI * 2;
    const next = amp * (0.55 + 0.3 * Math.sin(a2 * freq + seed) + 0.15 * Math.sin(a2 * freq * 3 + seed * 2));
    pc.rect(x, top, 1, BH - top, color);
    if (next > h) pc.rect(x, top, 1, Math.min(10, BH - top), lit);
    pc.set(x, top, mix(color, lit, 0.6));
  }
}

/** A round-topped broadleaf tree (the anime's lush forest), wrapped horizontally. */
function bush(pc: PixelCanvas, cx: number, base: number, r: number, color: string, lit: string): void {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    if (x * x + y * y > r * r + r * 0.4) continue;
    pc.set(wrap(cx + x), base - r + y, x + y < -r * 0.6 ? lit : color);
  }
}

/** Far + near parallax layers for the valley (registered in backgroundArt PAINTERS). */
export function paintValleyBackground(pc: PixelCanvas, layer: 'far' | 'near'): void {
  if (layer === 'far') {
    bandSky(pc, [[0, SKY.top], [170, SKY.mid], [290, SKY.low], [360, SKY.low]]);
    if ((VALLEY_WEATHER as string) === 'dusk') {
      pc.bloom(430, 236, 200, 110, SKY.sun, 0.35);
      pc.circle(430, 238, 13, SKY.sun);
    }
    // soft cloud banks (flat tones, stacked puffs)
    for (let i = 0; i < 8; i++) {
      const cx = Math.floor(hash2(i, 0, 71) * BW);
      const cy = 50 + Math.floor(hash2(i, 1, 71) * 140);
      const n = 3 + Math.floor(hash2(i, 2, 71) * 4);
      for (let k = 0; k < n; k++) {
        const r = 6 + Math.floor(hash2(i, k + 3, 71) * 9);
        const px = cx + k * 11 - n * 5;
        for (let y = -r; y <= 0; y++) for (let x = -r; x <= r; x++) {
          if (x * x + y * y > r * r) continue;
          pc.set(wrap(px + x), cy + y, y < -r * 0.45 ? SKY.clouds : mix(SKY.clouds, SKY.mid, 0.3), 220);
        }
      }
      for (let x = -n * 7; x < n * 9; x++) pc.set(wrap(cx + x), cy + 1, mix(SKY.clouds, SKY.mid, 0.45), 200);
    }
    ridge(pc, 300, 105, SKY.far, 1.7, 2, mix(SKY.far, SKY.low, 0.4));
    ridge(pc, 326, 60, SKY.far2, 4.2, 3, mix(SKY.far2, SKY.low, 0.3));
  } else {
    // forested hills around the valley: hazy green, rounded tree crowns
    const hill = mix('#2f5a3e', SKY.haze, 0.45);
    const lit = mix('#4f8650', SKY.haze, 0.4);
    for (let i = 0; i < 7; i++) {
      const x = i * 95 + Math.floor(hash2(i, 0, 33) * 40);
      const w = 70 + Math.floor(hash2(i, 1, 33) * 60);
      const top = 262 + Math.floor(hash2(i, 2, 33) * 26);
      for (let k = 0; k < w; k++) {
        const bump = Math.round(Math.sin((k / w) * Math.PI) * 14);
        pc.rect(wrap(x + k), top - bump, 1, BH, hill);
      }
      for (let k = 4; k < w - 4; k += 7 + Math.floor(hash2(k, i, 9) * 5)) {
        const bump = Math.round(Math.sin((k / w) * Math.PI) * 14);
        bush(pc, x + k, top - bump + 4, 5 + Math.floor(hash2(k, i, 4) * 4), hill, lit);
      }
    }
    pc.rect(0, 300, BW, BH - 300, mix(hill, '#13261c', 0.35));
  }
}

// ------------------------------------------------------------------ the waterfall texture

/** One pixel of the falling water (period 128 px vertically). `streaks` = the fast bright layer only. */
function fallsPixel(x: number, y: number, width: number, streaks: boolean): string | null {
  const edge = Math.min(x, width - 1 - x);
  const rag = Math.floor(hash2(x, y >> 3, 17) * 3);
  if (edge < rag) return null;
  const col = x >> 1;
  const L = [8, 16, 32, 64][Math.floor(hash2(col, 3, 5) * 4)];
  const phase = Math.floor(hash2(col, 4, 5) * 128);
  const v = (y + phase) % 128;
  const seg = Math.floor(v / L);
  const into = v % L;
  const h = hash2(col, seg, 11);
  // 0 at the edges -> 1 in the middle: deep teal at the sides, pale cyan/white in the middle
  const centre = Math.min(1, edge / (width * 0.32));
  if (streaks) {
    const bright = h < 0.1 + centre * 0.16 && into < L * 0.7;
    return bright ? (hash2(x, seg, 3) < 0.2 + centre * 0.4 ? C.foam : C.w4) : null;
  }
  let b = centre < 0.06 ? 0 : centre < 0.22 ? 1 : centre < 0.5 ? 2 : 3;
  if (hash2(col, 9, 2) < 0.28) b--;
  if (h < 0.34 && into < L * 0.6) b++;
  return [C.w0, C.w1, C.w2, C.w3, C.w4][clamp(b, 0, 4)];
}

/** Bake the scrolling falls textures ('valley-falls-a' = body, 'valley-falls-b' = fast bright streaks). */
export function bakeValleyFalls(scene: Phaser.Scene): { body: string; streaks: string; w: number; h: number } {
  const w = FALLS.x1 - FALLS.x0;
  const h = 128;
  for (const [key, streaks] of [['valley-falls-a4', false], ['valley-falls-b4', true]] as const) {
    if (scene.textures.exists(key)) continue;
    const pc = new PixelCanvas(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const c = fallsPixel(x, y, w, streaks);
      if (c) pc.set(x, y, c, streaks ? 170 : 255);
    }
    scene.textures.addCanvas(key, pc.flush());
  }
  return { body: 'valley-falls-a4', streaks: 'valley-falls-b4', w, h };
}

// ------------------------------------------------------------------ rock

/**
 * Canyon / cliff / boulder rock: tall jointed facets (a jittered Voronoi stretched vertically), each lit from the
 * upper left, dark joints between them, moss on the lit facets, darker with depth in dithered steps.
 */
function rockPixel(x: number, y: number, o: { tones?: string[]; seed?: number; scale?: number; wet?: number; moss?: number; deep?: number } = {}): string {
  const tones = o.tones ?? ROCK;
  const seed = o.seed ?? 41;
  const scale = o.scale ?? 1;
  const gw = 22 * scale;
  const gh = 40 * scale;
  const cx = Math.floor(x / gw);
  const cy = Math.floor(y / gh);
  let d1 = 1e9;
  let d2 = 1e9;
  let sx = 0;
  let sy = 0;
  let id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const px = (cx + i) * gw + hash2(cx + i, cy + j, seed) * gw;
    const py = (cy + j) * gh + hash2(cx + i, cy + j, seed + 1) * gh;
    const d = Math.hypot((x - px) * 1.3, (y - py) * 0.55);
    if (d < d1) {
      d2 = d1;
      d1 = d;
      sx = px;
      sy = py;
      id = hash2(cx + i, cy + j, seed + 2);
    } else if (d < d2) d2 = d;
  }
  let c: string;
  if (d2 - d1 < 1.3) c = tones[0];
  else {
    let t = id < 0.3 ? 1 : id < 0.8 ? 2 : 3;
    const rel = (x - sx) * 0.8 + (y - sy) * 0.5;
    if (rel < -9) t++;
    else if (rel > 9) t--;
    if (d2 - d1 < 3 && rel > 0) t--;
    if (hash2(x, y, 3) < 0.025) t++;
    const deep = o.deep ?? 0;
    if (deep > 0 && deep > bayer(x, y) * 0.5 + 0.35) t--;
    c = tones[clamp(t, 0, 4)];
    // moss on the upper, lit part of a facet
    if ((o.moss ?? 0.5) > 0 && rel < -4 && y - sy < -6 && hash2(Math.floor(sx), Math.floor(sy), 7) < (o.moss ?? 0.5)) c = (x + y) % 5 ? C.m1 : C.m2;
  }
  if (o.wet) c = mix(c, C.w1, o.wet);
  return c;
}

// ------------------------------------------------------------------ the statues

/** Statue hair (darker than the stone so the silhouettes read: straight curtain vs spiky mane). */
const HAIR = ['#18221f', '#283531', '#3c4b45', '#55665d'];

const px = (b: TileBox) => [b[0] * TILE, b[1] * TILE, (b[2] + 1) * TILE - 1, (b[3] + 1) * TILE - 1] as const;

/**
 * A statue, painted in left-statue local px (it faces right, toward the falls, in three-quarter view); `uchiha` mirrors
 * it to the right side. `solid` = inside the collision cells (with rounded corners). Decoration may hang outside the
 * cells where `canOver` allows it: never over a standable top, so what you stand on is exactly what you see.
 */
function paintStatue(pc: PixelCanvas, uchiha: boolean, solid: (lx: number, ly: number) => boolean, canOver: (lx: number, ly: number) => boolean): void {
  const X = (lx: number) => (uchiha ? W - 1 - lx : lx);
  type Plot = (lx: number, ly: number, c: string) => void;
  /** inside the collision cells only */
  const set: Plot = (lx, ly, c) => {
    if (solid(lx, ly)) pc.set(X(lx), ly, c);
  };
  /** inside the cells, or hanging outside them where nobody stands (hair, rounded plates, the robe hem, the nose) */
  const over: Plot = (lx, ly, c) => {
    if (solid(lx, ly) || canOver(lx, ly)) pc.set(X(lx), ly, c);
  };
  const shade = (lx: number, ly: number, c: string, a: number) => pc.light(X(lx), ly, c, a);
  const rect = (x: number, y: number, w: number, h: number, c: string, plot: Plot = set) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) plot(x + i, y + j, c);
  };
  const hline = (x0: number, x1: number, y: number, c: string, plot: Plot = set) => rect(x0, y, x1 - x0 + 1, 1, c, plot);
  const vline = (x: number, y0: number, y1: number, c: string, plot: Plot = set) => rect(x, y0, 1, y1 - y0 + 1, c, plot);
  const line = (x0: number, y0: number, x1: number, y1: number, c: string, plot: Plot = set) => {
    const n = Math.max(1, Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i++) plot(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), c);
  };
  const tri = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number, c: string, plot: Plot = set) => {
    const s = (px0: number, py0: number, qx: number, qy: number, rx: number, ry: number) => (px0 - rx) * (qy - ry) - (qx - rx) * (py0 - ry);
    for (let y = Math.floor(Math.min(ay, by, cy)); y <= Math.max(ay, by, cy); y++) for (let x = Math.floor(Math.min(ax, bx, cx)); x <= Math.max(ax, bx, cx); x++) {
      const d1 = s(x, y, ax, ay, bx, by);
      const d2 = s(x, y, bx, by, cx, cy);
      const d3 = s(x, y, cx, cy, ax, ay);
      if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) plot(x, y, c);
    }
  };
  /** cloth fold tone at (x, y): crease lines spreading out downward from cx; lit from the falls side (+x) */
  const foldTone = (x: number, y: number, y0: number, y1: number, cx: number, spacing: number, flare: number, seed: number) => {
    const sp = spacing * (1 + ((y - y0) / Math.max(1, y1 - y0)) * flare);
    const k = (x - cx) / sp + hash2(Math.floor((x - cx) / sp), seed, 3) * 0.25;
    const u = k - Math.round(k);
    if (Math.abs(u) < 0.08) return C.s0;
    if (Math.abs(u) < 0.15) return C.s1;
    if (u < -0.38) return C.s4;
    return u > 0 ? C.s2 : C.s3;
  };
  /** lamellar armour: horizontal rows of small laced scales (each row overlaps the one below) */
  const lames = (x0: number, y0: number, x1: number, y1: number, bh: number, seed: number, droop: (x: number) => number = () => 0, plot: Plot = set) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const yy = y - y0 - droop(x);
      if (yy < 0) continue;
      const v = yy % bh;
      const r = Math.floor(yy / bh);
      let c = hash2(r, seed, 4) < 0.35 ? C.s2 : C.s3;
      if (v === 0) c = C.s5;
      else if (v === 1) c = C.s4;
      else if (v === bh - 1) c = C.s0;
      else if (v === bh - 2) c = C.s1;
      else if (v > 2 && (x - x0 + r * 2) % 5 === 0) c = C.s1; // scale edges
      else if (v > 2 && v < bh - 3 && (x - x0 + r * 2) % 5 === 1) c = C.s4;
      plot(x, y, c);
    }
  };
  const castShadow = (x0: number, x1: number, y: number, h: number, a = 0.4) => {
    for (let j = 0; j < h; j++) for (let x = x0; x <= x1; x++) if (j < h - 2 || (x + j) % 2) shade(x, y + j, '#08120f', a * (1 - j / h));
  };
  /** round the light across a span: shade on the back side, light toward the falls */
  const cylinder = (x0: number, y0: number, x1: number, y1: number, back = 0.42, front = 0.2) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const t = (x - x0) / Math.max(1, x1 - x0);
      if (t < 0.3) shade(x, y, '#0b1719', back * (0.3 - t) / 0.3);
      else if (t > 0.72) shade(x, y, '#eef3dc', front * (t - 0.72) / 0.28);
    }
  };
  const strand = (x: number, y: number) => {
    const sheen = Math.abs(((y + (x >> 2) * 5) % 26) - 7) < 2;
    return x % 4 === 0 ? HAIR[0] : sheen ? HAIR[3] : x % 4 === 2 ? HAIR[2] : HAIR[1];
  };
  /** long straight hair combed back from the crown: strands fanning out from it, a soft sheen band */
  const flow = (x: number, y: number) => {
    const k = Math.floor((x + Math.floor((y - VALLEY_STATUE.head[1] * TILE) * 0.3)) / 3);
    if (k % 3 === 0) return HAIR[0];
    if (Math.abs(((y + (k % 5) * 3) % 44) - 18) < 3) return HAIR[3];
    return k % 3 === 1 ? HAIR[2] : HAIR[1];
  };

  const S = VALLEY_STATUE;
  const [hx0, hy0, hx1, hy1] = px(S.head);
  const [bx0, by0] = px(S.hairBack);
  const [cx0, cy0, cx1, cy1] = px(S.chest);
  const [tx0, ty0, tx1, ty1] = px(S.tassets);
  const [rx0, ry0, rx1, ry1] = px(S.robe);
  const [fx0, fy0, fx1, fy1] = px(S.feet);
  const [ax0, ay0, ax1, ay1] = px(S.backArm);
  const [ux0, uy0, ux1, uy1] = px(S.upperArm);
  const [kx0, ky0, kx1, ky1] = px(S.hand);
  const [gx0, gy0, gx1, gy1] = px(S.fingers);
  const mid = (rx0 + rx1 + 1) >> 1; // the body's centre line

  // base stone in every cell (nothing you stand on is ever left transparent)
  for (let ly = 8 * TILE; ly < 40 * TILE; ly++) for (let lx = 4 * TILE; lx < 24 * TILE; lx++) set(lx, ly, C.s2);

  // ---- 1. hair behind the body: a smooth curtain (Senju) or a huge spiky mane (Uchiha)
  if (!uchiha) {
    const end = ay0 + 64;
    for (let y = by0; y <= end + 14; y++) {
      const t = (y - by0) / (end - by0);
      const edge = Math.round(bx0 + 2 - Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.5) * 18 + Math.max(0, t - 0.7) * 50 + Math.sin(y * 0.11) * 4 + hash2(y >> 2, 6, 7) * 5); // falls from the crown, spreads, then tapers; ragged locks
      for (let x = edge; x <= hx0 + 20; x++) {
        const tip = end + Math.floor(hash2(x >> 1, 3, 7) * 14) - Math.max(0, x - bx0 - 40) - Math.max(0, bx0 - x) * 2;
        if (y <= tip) over(x, y, flow(x, y));
      }
      over(edge, y, HAIR[0]);
    }
  }

  // ---- 2. the hanging arm: a wide sleeve, the forearm bent at the waist, the fist on a sword hilt held against the hip
  {
    for (let y = ay0; y <= ay1; y++) {
      const flare = Math.floor(((y - ay0) / (ay1 - ay0)) * 8);
      for (let x = ax0 - flare; x <= ax1; x++) over(x, y, foldTone(x, y, ay0, ay1, ax0 + 20, 8, 0.7, 8));
    }
    // sleeve opening, forearm and fist low on the hip
    const hy = ay1 - 22;
    hline(ax0 - 8, ax1, hy - 18, C.s0, over);
    for (let y = hy - 17; y <= ay1; y++) for (let x = ax0 + 4; x <= ax1 + 8; x++) set(x, y, x < ax0 + 8 ? C.s2 : C.s3);
    for (let k = 0; k < 3; k++) {
      hline(ax0 + 22, ax1 + 8, hy - 4 + k * 7, C.s4);
      hline(ax0 + 22, ax1 + 8, hy + 1 + k * 7, C.s1);
    }
    vline(ax0 + 21, hy - 6, ay1 - 2, C.s1);
    // the hilt: grip angled up and back from the fist, pommel, guard against the waist (all inside the silhouette)
    for (let i = 0; i < 26; i++) {
      const x = ax0 + 20 - i;
      const y = hy - 2 - Math.floor(i * 0.9);
      for (let j = -3; j <= 3; j++) set(x, y + j, Math.abs(j) === 3 ? C.s0 : (i + j) % 4 < 2 ? C.s4 : C.s1);
    }
    rect(ax0 - 5, hy - 28, 6, 6, C.s4, over); // pommel
    for (let j = -7; j <= 7; j++) set(ax0 + 22, hy - 2 + j, C.s4); // guard
    vline(ax0 + 23, hy - 9, hy + 5, C.s0);
  }

  // ---- 3. the long robe: narrow at the waist, wide at the hem, deep folds, sandalled feet on the rocks
  {
    for (let y = ry0; y <= ry1; y++) {
      const t = (y - ry0) / (ry1 - ry0);
      const flare = Math.round(t * t * 22);
      for (let x = rx0 - flare; x <= rx1 + flare; x++) over(x, y, foldTone(x, y, ry0, ry1, mid - 4, 12, 0.7, 3));
      over(rx0 - flare, y, C.s1);
    }
    for (let y = ry0; y <= ry1; y++) {
      const x = mid + 8 + Math.round((y - ry0) * 0.12); // the front overlap
      set(x, y, C.s0);
      set(x + 1, y, C.s4);
      set(x - 1, y, C.s1);
    }
    for (let x = rx0 - 22; x <= rx1 + 22; x++) {
      const wave = Math.round(Math.sin(x * 0.19) * 2);
      for (let y = ry1 - 8 + wave; y <= ry1 + 2; y++) over(x, y, y === ry1 - 8 + wave ? C.s4 : y > ry1 - 1 ? C.s0 : C.s2);
    }
    // feet: dark under the hem, two big sandalled feet (the front one turned toward the falls)
    for (let y = fy0; y <= fy1; y++) for (let x = fx0; x <= fx1; x++) set(x, y, y < fy0 + 6 ? C.s0 : C.s1);
    for (const [fc, lead] of [[fx0 + 26, 0], [fx1 - 24, 4]] as const) {
      const top = fy0 + 4;
      for (let y = top; y <= fy1; y++) {
        const d = y - top;
        const half = d < 5 ? 9 : y > fy1 - 5 ? 22 : Math.round(Math.min(21, 11 + Math.sqrt((d - 4) * 24)));
        for (let x = fc - half; x <= fc + half + lead; x++) {
          const tt = (x - fc + half) / (half * 2 + lead);
          let c = tt > 0.7 ? C.s4 : tt < 0.25 ? C.s2 : C.s3;
          if (y > fy1 - 5) c = y === fy1 - 4 ? C.s4 : C.s1;
          set(x, y, c);
        }
      }
      for (let k = -2; k <= 2; k++) {
        vline(fc + lead + k * 7 + 3, fy1 - 10, fy1 - 6, C.s1);
        hline(fc + lead + k * 7 - 2, fc + lead + k * 7 + 2, fy1 - 10, C.s5);
      }
      hline(fc - 9, fc + 9, top + 4, C.s1); // sandal tie
      hline(fc - 9, fc + 9, top + 5, C.s4);
    }
  }

  // ---- 4. armour skirt (tassets): big laced plates flaring out over the robe, the belt and its knot
  {
    const n = 4;
    const pw = Math.floor((tx1 - tx0 + 1) / n);
    for (let i = 0; i < n; i++) {
      const out = i === 0 ? -1 : i === n - 1 ? 1 : 0;
      for (let y = ty0; y <= ty1 + 4; y++) {
        const fl = out * Math.floor(((y - ty0) / (ty1 - ty0)) * 7);
        const a = tx0 + i * pw + Math.min(0, fl);
        const b = tx0 + i * pw + pw - 1 + Math.max(0, fl);
        for (let x = a; x <= b; x++) {
          const v = (y - ty0) % 12;
          let c = i === 0 ? C.s2 : C.s3;
          if (y > ty1 + 2) c = C.s0;
          else if (v === 11) c = C.s0;
          else if (v === 10) c = C.s1;
          else if (v === 0) c = C.s5;
          else if (v === 1) c = C.s4;
          if (x === a) c = C.s0;
          else if (x === b) c = C.s4;
          if ((x - a === 8 || b - x === 8) && v > 2 && v < 8 && v % 2) c = C.s1; // lacing
          over(x, y, c);
        }
      }
    }
    rect(tx0 + 4, ty0 - 9, tx1 - tx0 - 8, 10, C.s1);
    hline(tx0 + 4, tx1 - 4, ty0 - 9, C.s3);
    hline(tx0 + 4, tx1 - 4, ty0, C.s0);
    rect(mid + 10, ty0 - 11, 16, 13, C.s3);
    hline(mid + 10, mid + 25, ty0 - 11, C.s4);
    vline(mid + 18, ty0 - 10, ty0 + 1, C.s1);
    for (let i = 0; i < 18; i++) {
      set(mid + 14 + (i >> 3), ty0 + 2 + i, i % 3 ? C.s4 : C.s1);
      set(mid + 22 + (i >> 2), ty0 + 2 + i, i % 3 ? C.s3 : C.s1);
    }
  }

  // ---- 5. chest: kimono collar, breastplate, rows of lamellar plates (turned three-quarter toward the falls)
  {
    lames(cx0, cy0 + 28, cx1, cy1 - 10, 10, 5);
    rect(cx0 + 1, cy0 + 12, cx1 - cx0 - 1, 16, C.s3);
    hline(cx0 + 1, cx1 - 1, cy0 + 12, C.s5);
    hline(cx0 + 1, cx1 - 1, cy0 + 13, C.s4);
    hline(cx0 + 1, cx1 - 1, cy0 + 27, C.s0);
    hline(cx0 + 1, cx1 - 1, cy0 + 26, C.s1);
    const nx = hx0 + 40; // the neck sits toward the falls (three-quarter view)
    vline(nx - 2, cy0 + 14, cy1 - 10, C.s1); // the breastbone line, off-centre
    tri(nx - 12, cy0, nx + 12, cy0, nx - 2, cy0 + 20, C.s1);
    rect(nx - 9, cy0, 18, 7, C.s3);
    hline(nx - 9, nx + 8, cy0, C.s0);
    for (let k = 0; k < 4; k++) {
      line(nx - 18 + k, cy0, nx - 2 + k, cy0 + 22, k === 3 ? C.s1 : C.s4);
      line(nx + 14 - k, cy0, nx - k, cy0 + 21, k === 0 ? C.s0 : C.s3);
    }
  }

  // ---- 6. shoulder plates (pauldrons): big curved stacks of lames bulging out and down; flat tops stay on the cells
  for (const [b, outLeft] of [[S.backPauldron, true], [S.frontPauldron, false]] as const) {
    const [x0, y0, x1, y1] = px(b);
    const bulge = (y: number) => Math.round(Math.sin(Math.min(1, (y - y0) / (y1 - y0 + 12)) * Math.PI) * 7);
    for (let y = y0; y <= y1 + 10; y++) {
      const e = bulge(y);
      const lo = outLeft ? x0 - e : x0;
      const hi = outLeft ? x1 : x1 + e;
      const droop = (x: number) => Math.floor((outLeft ? x1 - x : x - x0) / 9);
      for (let x = lo; x <= hi; x++) {
        const yy = y - y0 - droop(x);
        if (yy < 0) {
          set(x, y, C.s4);
          continue;
        }
        const v = yy % 10;
        const r = Math.floor(yy / 10);
        let c = r === 0 ? C.s4 : r === 1 ? C.s3 : C.s2;
        if (v === 0) c = C.s5;
        else if (v === 9) c = C.s0;
        else if (v === 8) c = C.s1;
        else if ((x - x0 + r * 5) % 12 === 6 && v === 4) c = C.s1; // rivet
        if (y > y1 && yy > 30) continue;
        over(x, y, c);
      }
      over(lo, y, C.s1);
    }
    hline(x0, x1, y0, C.s5);
  }
  if (!uchiha) {
    // long straight hair falling past the back shoulder, over the plate
    for (let x = bx0 - 6; x <= hx0 + 6; x++) {
      const end = ay0 + 30 + Math.floor(hash2(x >> 1, 9, 7) * 10) - Math.max(0, x - bx0 - 34);
      for (let y = by0 + 4; y <= end; y++) over(x, y, flow(x, y));
    }
  }

  // ---- 7. the raised arm: elbow out, big sleeve hanging from it, bracer up across the chest, fist + two-finger seal
  {
    // sleeve hanging down from the elbow
    for (let y = uy0; y <= uy1 + 54; y++) {
      const t = (y - uy0) / (uy1 + 54 - uy0);
      const a = ux0 - 16 + Math.round(t * 10); // the sleeve fills the gap between arm and chest
      const b = ux1 - Math.round(Math.max(0, t - 0.6) * 30);
      for (let x = a; x <= b; x++) over(x, y, foldTone(x, y, uy0, uy1 + 54, ux0 + 14, 8, 0.6, 12));
      over(a, y, C.s0);
    }
    for (let x = ux0 + 6; x <= ux1 - 12; x++) {
      const y = uy1 + 54 - Math.round((x - ux0) * 0.3);
      over(x, y, C.s4);
      over(x, y + 1, C.s0);
    }
    // the bracer: from the elbow up and in, to the wrist under the fist
    const ex = ux1 - 10;
    const ey = uy0 + 26;
    const wx = (kx0 + kx1) >> 1;
    const wy = ky1 + 2;
    for (let t = 0; t <= 1; t += 0.004) {
      const x = Math.round(ex + (wx - ex) * t);
      const y = Math.round(ey + (wy - ey) * t);
      for (let k = -8; k <= 8; k++) over(x + k, y, Math.abs(k) === 8 ? C.s0 : k > 4 ? C.s4 : k < -4 ? C.s1 : C.s3);
    }
    for (const t of [0.25, 0.5, 0.75]) {
      const x = Math.round(ex + (wx - ex) * t);
      const y = Math.round(ey + (wy - ey) * t);
      hline(x - 7, x + 7, y, C.s1, over);
      hline(x - 7, x + 7, y + 1, C.s4, over);
    }
    // the fist (knuckles toward the falls), thumb pressed on the curled fingers
    for (let y = ky0; y <= ky1; y++) for (let x = kx0; x <= kx1; x++) set(x, y, x < kx0 + 4 ? C.s2 : C.s3);
    for (let k = 0; k < 3; k++) {
      const y = ky0 + 4 + k * 9;
      hline(kx0 + 12, kx1, y, C.s4);
      hline(kx0 + 12, kx1, y + 7, C.s1);
      set(kx1, y + 3, C.s5);
    }
    vline(kx0 + 11, ky0 + 2, ky1 - 2, C.s1);
    line(kx0 + 3, ky0 + 22, kx0 + 18, ky0 + 6, C.s4);
    line(kx0 + 3, ky0 + 23, kx0 + 18, ky0 + 7, C.s4);
    line(kx0 + 3, ky0 + 24, kx0 + 18, ky0 + 8, C.s1);
    // index + middle finger raised together: rounded tips, a groove, knuckle creases
    rect(gx0 + 1, gy0, gx1 - gx0 - 1, gy1 - gy0 + 5, C.s3);
    const gm = (gx0 + gx1) >> 1;
    vline(gm, gy0 + 1, gy1 + 4, C.s0);
    vline(gx0 + 1, gy0 + 2, gy1 + 4, C.s2);
    vline(gm - 1, gy0 + 2, gy1 + 4, C.s4);
    vline(gx1 - 1, gy0 + 2, gy1 + 4, C.s5);
    for (const y of [gy0 + 10, gy0 + 20]) {
      hline(gx0 + 2, gm - 1, y, C.s1);
      hline(gm + 2, gx1 - 2, y, C.s1);
    }
  }

  // ---- 8. head, three-quarter view turned toward the falls: hair cap and back hair, face with brow, eyes, nose in profile
  {
    const hair = uchiha ? strand : flow;
    for (let y = hy0; y <= hy1; y++) for (let x = hx0; x <= hx1; x++) set(x, y, hair(x, y));
    const f0 = hx0 + 22; // the face starts here (the back third of the head is hair)
    const ft = hy0 + 14; // hairline
    for (let y = ft; y <= hy1; y++) {
      const jaw = Math.max(0, y - (hy1 - 14));
      const l = f0 + Math.floor(jaw * 1.4);
      for (let x = l; x <= hx1; x++) {
        const t = (x - f0) / (hx1 - f0);
        set(x, y, t < 0.22 ? C.s2 : t > 0.7 ? C.s4 : C.s3);
      }
      set(l, y, C.s1);
    }
    const ey = hy0 + 28;
    // brow ridge jutting out toward the falls (overhangs the head cell a little)
    for (let x = f0 + 4; x <= hx1 + 3; x++) {
      over(x, ey - 5, C.s4);
      over(x, ey - 4, C.s0);
    }
    hline(f0 + 6, hx1, ey - 3, C.s1);
    // near eye (looking across the falls) and the far eye, foreshortened
    rect(hx1 - 18, ey - 2, 14, 6, C.s1);
    hline(hx1 - 17, hx1 - 6, ey + 1, C.s0);
    rect(hx1 - 7, ey, 2, 2, C.s0);
    hline(hx1 - 17, hx1 - 6, ey - 1, C.s2);
    rect(f0 + 5, ey - 1, 7, 4, C.s1);
    hline(f0 + 6, f0 + 11, ey + 1, C.s0);
    // nose in profile, past the head cell
    for (let y = ey - 3; y <= ey + 11; y++) {
      const tip = hx1 + Math.min(5, Math.floor((y - ey + 3) * 0.45));
      for (let x = hx1 - 3; x <= tip; x++) over(x, y, x === tip ? C.s1 : y < ey + 2 ? C.s4 : C.s3);
    }
    hline(hx1 - 4, hx1 + 4, ey + 12, C.s0, over);
    // cheekbone, mouth, chin, jaw shadow, ear
    hline(hx1 - 22, hx1 - 10, ey + 8, C.s5);
    hline(hx1 - 12, hx1 + 1, ey + 18, C.s0, over);
    hline(hx1 - 10, hx1, ey + 19, C.s4);
    for (let y = hy1 - 7; y <= hy1; y++) over(hx1 + 1, y, C.s3);
    line(f0 + 2, ey + 6, hx1 - 14, hy1, C.s1);
    rect(f0 - 4, ey, 7, 12, C.s2);
    vline(f0 - 2, ey + 2, ey + 9, C.s0);
    if (uchiha) {
      line(hx1 - 16, ey + 4, hx1 - 10, ey + 8, C.s1); // the lines under his eyes
      // long jagged fringe over the face, hiding the far eye
      for (let k = 0; k < 4; k++) {
        const x = f0 - 4 + k * 9;
        tri(x + 4 + (k & 1) * 3, ft + 16 + (k % 2) * 9, x - 3, ft - 2, x + 10, ft - 2, HAIR[1]);
        line(x + 6, ft, x + 5 + (k & 1) * 3, ft + 12 + (k % 2) * 8, HAIR[3]);
      }
    } else {
      // straight fringe parted on the forehead, hair framing the face down to the jaw
      for (let x = f0; x <= hx1; x++) if (x % 6 < 4) set(x, ft, flow(x, ft));
      vline(f0 + 18, hy0 + 2, ft, HAIR[0]);
      for (let y = ft; y <= hy1; y++) for (let x = f0 - 6; x < f0 + 1; x++) set(x, y, flow(x, y));
    }
    // round the back of the skull into the hair (the flat top stays: it is a platform)
    for (let y = hy0; y <= hy0 + 8; y++) for (let x = hx0 - 6; x < hx0; x++) if ((x - hx0 + 6) * 2 > hy0 + 8 - y) over(x, y, hair(x, y));
  }

  // ---- 9. light and weather: cast shadows, rounded form, streaks, cracks with moss, a damp green tint near the river
  castShadow(hx0 - 8, hx1 + 4, hy1 + 1, 7, 0.45);
  castShadow(cx0 - 4, cx1 + 10, cy0 + 40, 6, 0.3);
  castShadow(kx0, kx1, ky1 + 1, 5, 0.4);
  castShadow(tx0, tx1, ty0 + 1, 4, 0.3);
  castShadow(tx0 - 8, tx1 + 8, ty1 + 5, 10, 0.5);
  castShadow(ux0, ux1, uy1 + 1, 6, 0.3);
  cylinder(cx0, cy0, cx1, cy1);
  cylinder(rx0 - 22, ry0, rx1 + 22, ry1);
  cylinder(tx0 - 7, ty0, tx1 + 7, ty1);
  cylinder(ax0 - 8, ay0, ax1 + 8, ay1);
  cylinder(hx0, hy0, hx1, hy1, 0.18, 0.1);
  if (uchiha) {
    // the Uchiha mane: a huge mass of jagged stone locks sweeping back and down from the head to mid-back.
    // Solid stone like the rest of the statue: a solid core first (no gaps between the roots), then each lock.
    const bottom = hy0 + 176;
    for (let y = by0; y <= bottom; y++) {
      const t = (y - by0) / (bottom - by0);
      const left = Math.round(bx0 - 6 - Math.sin(Math.min(1, t * 1.25) * Math.PI) * 20);
      const right = hx0 + 20 - Math.round(t * 34);
      for (let x = left; x <= right; x++) over(x, y, (x + y) % 9 === 0 ? C.s1 : C.s2);
    }
    const n = 12;
    for (let k = n - 1; k >= 0; k--) {
      const t = k / (n - 1);
      const a = 0.12 + t * 1.3 + (hash2(k, 3, 5) - 0.5) * 0.16; // angle below "straight back": back at the crown, down toward the waist
      const bxk = hx0 + 20 - t * 40;
      const byk = hy0 + 10 + t * 150;
      const len = 46 + Math.sin(Math.min(1, t * 1.3) * Math.PI) * 44 + hash2(k, 1, 5) * 20;
      const dx = -Math.cos(a);
      const dy = Math.sin(a);
      const w = 13 + hash2(k, 2, 5) * 7;
      const tipx = bxk + dx * len;
      const tipy = byk + dy * len;
      // body of the lock, its lit upper face, a bright edge, the dark crevice under it, a crease down the middle
      tri(tipx, tipy, bxk - dy * w, byk + dx * w, bxk + dy * w, byk - dx * w, k % 2 ? C.s2 : C.s3, over);
      tri(tipx, tipy, bxk + dy * (w - 5), byk - dx * (w - 5), bxk + dy * w, byk - dx * w, C.s4, over);
      line(tipx, tipy, bxk + dy * w, byk - dx * w, C.s5, over);
      line(tipx, tipy, bxk - dy * w, byk + dx * w, C.s0, over);
      line(tipx - dy, tipy + dx, bxk - dy * (w - 1), byk + dx * (w - 1), C.s0, over);
      line(tipx + dy * 2, tipy - dx * 2, bxk + dy * 1, byk - dx * 1, C.s1, over);
      // moss caught in the crevice near the root
      for (let i = 0; i < 6; i++) {
        const f = 0.55 + i * 0.07;
        const mx = Math.round(bxk - dy * (w - 2) + (tipx - bxk) * (1 - f));
        const my = Math.round(byk + dx * (w - 2) + (tipy - byk) * (1 - f));
        over(mx, my, i % 2 ? C.m1 : C.m2);
      }
    }
  }
  for (let i = 0; i < 70; i++) {
    const x = rx0 - 16 + Math.floor(hash2(i, 1, uchiha ? 91 : 19) * (rx1 - rx0 + 50));
    const y0 = hy1 + Math.floor(hash2(i, 2, 19) * (ry1 - hy1 - 40));
    const len = 14 + Math.floor(hash2(i, 3, 19) * 80);
    for (let y = y0; y < y0 + len; y++) shade(x, y, '#13241a', 0.32 * (1 - (y - y0) / len));
  }
  for (let i = 0; i < 12; i++) {
    let x = rx0 + Math.floor(hash2(i, 4, 23) * (rx1 - rx0));
    let y = cy0 + Math.floor(hash2(i, 5, 23) * (ry1 - cy0 - 40));
    for (let k = 0; k < 6; k++) {
      const nx = x + Math.floor(hash2(i, k, 29) * 9) - 4;
      const ny = y + 5 + Math.floor(hash2(k, i, 29) * 6);
      line(x, y, nx, ny, C.s0);
      set(nx + 1, ny, k % 2 ? C.m1 : C.m2);
      set(nx - 1, ny + 1, C.m0);
      x = nx;
      y = ny;
    }
  }
  for (let ly = ry1 - 90; ly < fy1 + 1; ly++) for (let lx = rx0 - 24; lx < rx1 + 24; lx++) {
    const t = (ly - (ry1 - 90)) / (fy1 - ry1 + 90);
    if (t > bayer(lx, ly) * 0.9) shade(lx, ly, C.m0, 0.22);
  }
}

/** Corner rounding radius (px) per statue part. */
const ROUND: Record<string, number> = {
  head: 6, hairBack: 16, fingers: 5, hand: 5, backPauldron: 3, frontPauldron: 3, chest: 2, upperArm: 4, backArm: 4, tassets: 2, robe: 0, feet: 2,
};

// ------------------------------------------------------------------ boulders, lip, framing rock

/** A craggy boulder sticking out of the falling water: flat top (the one-way platform), rounded wet underside. */
function paintBoulder(pc: PixelCanvas, x0: number, x1: number, y: number, seed: number): void {
  const w = x1 - x0;
  const cx = (x0 + x1) / 2;
  for (let x = x0 - 4; x < x1 + 4; x++) {
    const t = (x - x0 + 4) / (w + 8);
    const depth = Math.round(10 + Math.sin(t * Math.PI) * (8 + w * 0.12)) + Math.floor(hash2(x >> 2, seed, 3) * 4);
    const top = x < x0 || x >= x1 ? y + 2 + Math.min(4, x < x0 ? x0 - x : x - x1 + 1) : y;
    for (let yy = top; yy < y + depth; yy++) {
      const nx = (x - cx) / (w / 2 + 4);
      const ny = (yy - y) / depth;
      let t2 = 3 - Math.round((nx + ny) * 1.3);
      if (hash2(x >> 1, yy >> 1, seed) < 0.18) t2--;
      if (yy === top) t2 = 4;
      let c = STONE[clamp(t2, 0, 4)];
      if (ny > 0.6) c = mix(c, C.w1, 0.35);
      pc.set(x, yy, c);
    }
  }
  for (let x = x0 + 3; x < x1 - 3; x += 7) for (let k = 0; k < 3; k++) pc.set(x + k, y + 5 + k, C.s1); // cracks
}

/** Ink outline + key light for a painted, playable shape (only the pixels in `mask`). */
function lightAndOutline(pc: PixelCanvas): void {
  const src = pc.px.slice();
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= pc.w || y >= pc.h || (src[y * pc.w + x] >>> 24) > 0;
  for (let y = 0; y < pc.h; y++) for (let x = 0; x < pc.w; x++) {
    if (!(src[y * pc.w + x] >>> 24)) continue;
    if (!at(x - 1, y) || !at(x - 2, y)) pc.light(x, y, '#f1eed4', 0.18);
    else if (!at(x + 1, y) || !at(x + 2, y) || !at(x + 3, y)) pc.light(x, y, '#0c1a1c', 0.24);
    else if (!at(x, y + 1) || !at(x, y + 2)) pc.light(x, y, '#0c1a1c', 0.2);
  }
  const marks: number[] = [];
  for (let y = 0; y < pc.h; y++) for (let x = 0; x < pc.w; x++) {
    if (!(src[y * pc.w + x] >>> 24)) continue;
    if (!at(x - 1, y) || !at(x + 1, y) || !at(x, y - 1) || !at(x, y + 1)) marks.push(y * pc.w + x);
  }
  for (const i of marks) pc.set(i % pc.w, Math.floor(i / pc.w), P.ink);
}

type Role = 'none' | 'rock' | 'statue' | 'ledge' | 'river';

function cellRole(def: MapDef, kinds: Uint8Array, mw: number, tx: number, ty: number): Role {
  if (tx < 0 || ty < 0 || tx >= mw || ty >= def.rows.length) return 'rock';
  const k = kinds[ty * mw + tx];
  if (k === TK.PLAT_WOOD) return 'ledge';
  if (k !== TK.CONCRETE) return 'none';
  const lx = mirrorTx(tx);
  for (const b of Object.values(VALLEY_STATUE)) if (inBox(b, lx, ty)) return 'statue';
  if (ty >= VALLEY_LAND.riverBed && lx > VALLEY_LAND.cliffX) return 'river';
  return 'rock';
}

/** How far (px) the framing rock juts into the water sheet at world y, on one side (seeded per side). */
function frameJut(y: number, side: number): number {
  const k = Math.floor((y - FALLS.crest) / 10);
  const a = hash2(k, side, 61);
  const b = hash2(k + 1, side, 61);
  const t = ((y - FALLS.crest) % 10) / 10;
  let j = 3 + (a * (1 - t) + b * t) * 12;
  if (y < FALLS.crest + 26) j += (FALLS.crest + 26 - y) * 0.7; // big rocks frame the top of the notch
  if (y > RIVER.y - 30) j += (y - (RIVER.y - 30)) * 0.5; // and the foot
  return Math.round(j);
}

/** The playable stone (statues, canyon walls, foot rocks, boulders, lip), outlined and lit, plus the framing rock. */
function paintTerrain(def: MapDef): PixelCanvas {
  const map = parseMap(def);
  const mw = map.w;
  const pc = new PixelCanvas(map.w * TILE, map.h * TILE);
  const role = (tx: number, ty: number) => cellRole(def, map.tiles, mw, tx, ty);
  for (let ty = 0; ty < map.h; ty++) for (let tx = 0; tx < mw; tx++) {
    if (role(tx, ty) !== 'rock') continue;
    const foot = ty === VALLEY_LAND.footRock[1];
    if (!foot) continue; // the canyon walls are painted after the outline pass, seamless with the cliff behind
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const wx = tx * TILE + x;
      const wy = ty * TILE + y;
      pc.set(wx, wy, foot ? rockPixel(wx, wy, { scale: 0.45, seed: 53, wet: y > 9 ? 0.35 : 0, moss: 0.3 }) : rockPixel(wx, wy, { moss: 0.6 }));
    }
  }
  // foot rocks: a rounded, irregular top edge where they meet the open water (sides only)
  const statueCell = (tx: number, ty: number) => tx >= 0 && ty >= 0 && Object.values(VALLEY_STATUE).some((b) => inBox(b, tx, ty));
  const partAt = (tx: number, ty: number): string | null => {
    if (tx < 0 || ty < 0) return null;
    for (const [k, b] of Object.entries(VALLEY_STATUE)) if (inBox(b, tx, ty)) return k;
    return null;
  };
  const solid = (lx: number, ly: number) => {
    const tx = lx >> 4;
    const ty = ly >> 4;
    const part = partAt(tx, ty);
    if (!part) return false;
    const r = ROUND[part] ?? 3;
    const x = lx & 15;
    const y = ly & 15;
    const below = (tty: number) => statueCell(tx, tty) || tty >= VALLEY_LAND.footRock[1];
    const cut = (ex: boolean, ey: boolean, dx: number, dy: number) => !ex && !ey && dx < r && dy < r && (r - dx - 0.5) ** 2 + (r - dy - 0.5) ** 2 > r * r;
    const l = statueCell(tx - 1, ty);
    const rt = statueCell(tx + 1, ty);
    const u = statueCell(tx, ty - 1);
    const d = below(ty + 1);
    return !(cut(l, u, x, y) || cut(rt, u, 15 - x, y) || cut(l, d, x, 15 - y) || cut(rt, d, 15 - x, 15 - y));
  };
  // decoration may hang outside the cells, but not within a fighter's height above anything you can stand on,
  // and not over the vines (canyon wall, beside the falls)
  const standCell = (tx: number, ty: number) => statueCell(tx, ty) || inBox(VALLEY_LAND.footRock, tx, ty) || ty >= VALLEY_LAND.riverBed;
  const canOver = (lx: number, ly: number) => {
    if (lx < (VALLEY_LAND.cliffX + 4) * TILE || lx >= (VALLEY_LAND.lipX0 - 1) * TILE || ly < 0) return false;
    const tx = lx >> 4;
    if (standCell(tx, ly >> 4)) return false;
    for (let ty = (ly >> 4) + 1; ty < VALLEY_H; ty++) if (standCell(tx, ty)) return ty * TILE - ly > 26;
    return true;
  };
  paintStatue(pc, false, solid, canOver);
  paintStatue(pc, true, solid, canOver);
  // moss on every exposed top, with a few drips (before the boulders: they stay bare stone)
  const opaque = (x: number, y: number) => x < 0 || y < 0 || x >= pc.w || y >= pc.h || pc.alphaAt(x, y) > 0;
  const tops: [number, number][] = [];
  for (let y = 0; y < pc.h; y++) for (let x = 0; x < pc.w; x++) if (pc.alphaAt(x, y) && !opaque(x, y - 1)) tops.push([x, y]);
  for (const [x, y] of tops) {
    const t = 1 + Math.floor(hash2(x >> 2, y, 13) * 3);
    for (let j = 0; j < t; j++) if (pc.alphaAt(x, y + j)) pc.set(x, y + j, j === 0 ? C.m3 : C.m2);
    if (hash2(x, y, 29) < 0.06) {
      const len = 3 + Math.floor(hash2(x, y, 31) * 9);
      for (let j = t; j < t + len; j += 1 + (j & 1)) if (pc.alphaAt(x, y + j)) pc.set(x, y + j, C.m1);
    }
  }
  VALLEY_LAND.boulders.forEach(([x0, y0, x1], i) => paintBoulder(pc, x0 * TILE, (x1 + 1) * TILE, y0 * TILE, 11 + i));
  lightAndOutline(pc);
  for (let ty = 0; ty < map.h; ty++) for (let tx = 0; tx < mw; tx++) {
    if (role(tx, ty) !== 'rock' || ty === VALLEY_LAND.footRock[1]) continue;
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) pc.set(tx * TILE + x, ty * TILE + y, backRock(tx * TILE + x, ty * TILE + y));
  }

  // ---- framing rock (not playable, no outline): the notch edges jut into the water sheet, so the falls pour out
  // of the cliff instead of hanging in the air; the water hugs the rock with a bright edge
  for (let y = FALLS.crest - 10; y < RIVER.y + 4; y++) {
    for (const side of [0, 1]) {
      const j = frameJut(y, side);
      for (let k = -2; k < j; k++) {
        const x = side === 0 ? FALLS.x0 + k : FALLS.x1 - 1 - k;
        if (pc.alphaAt(x, y)) continue;
        if (y < FALLS.crest) continue;
        pc.set(x, y, rockPixel(x, y, { seed: 83, scale: 0.6, wet: 0.25, moss: 0.35, deep: (y - LIP_Y) / 420 }));
      }
      const ex = side === 0 ? FALLS.x0 + j : FALLS.x1 - 1 - j;
      if (y >= FALLS.crest && !pc.alphaAt(ex, y)) pc.set(ex, y, (y >> 1) % 3 ? C.w3 : C.foam);
    }
  }
  // the water curling over the lip: surface, bright roll, then the sheet
  const jl = frameJut(LIP_Y, 0);
  const jr = frameJut(LIP_Y, 1);
  for (let x = FALLS.x0 + jl - 6; x < FALLS.x1 - jr + 6; x++) {
    const yy = FALLS.crest;
    const rows: [number, string][] = [[-4, C.w2], [-3, C.w3], [-2, x % 5 ? C.w3 : C.w4], [-1, C.w4], [0, C.foam], [1, x % 3 ? C.foam : C.w4], [2, C.w4], [3, x % 2 ? C.w3 : C.w4], [4, C.w3]];
    for (const [dy, c] of rows) if (!pc.alphaAt(x, yy + dy)) pc.set(x, yy + dy, c);
    if (hash2(x, 1, 5) < 0.25) pc.set(x, yy - 5, C.w3);
  }
  return pc;
}

/** The cliff / canyon wall rock behind everything (the playable canyon walls use it too, so they join seamlessly). */
const backRock = (x: number, y: number) => mix(rockPixel(x, y, { seed: 29, moss: 0.55, deep: (y - 420) / 300 }), '#0b1d16', 0.18);

/** Cliff top (world y) behind the statues at world x: canyon walls at the edges, mossy humps, the notch at the lip. */
function cliffTop(x: number): number {
  const m = Math.min(x, W - 1 - x); // distance from the nearest map edge
  const side = x < W / 2 ? 0 : 1;
  const n = hash2(Math.floor(m / 22), side, 47) * 14 + Math.sin(m * 0.045 + side) * 10;
  const lipEnd = VALLEY_LAND.lipX0 * TILE; // the lip ends on the cliff's own edge (one-way, flush with the rock top)
  if (m < 84) return -1;
  if (m < 140) return Math.round(-1 + ((m - 84) / 56) ** 1.6 * (LIP_Y - 50) + n * 0.5);
  const hump = LIP_Y - 50;
  if (m < lipEnd - 44) return Math.round(hump + n);
  if (m < lipEnd) return Math.round(hump + n + ((m - (lipEnd - 44)) / 44) ** 0.7 * (LIP_Y - hump - n));
  return LIP_Y;
}

/** Everything behind the playable stone: distant forest, upstream river, the cliff, the falls (first frame), the river. */
function paintBackdrop(pc: PixelCanvas): void {
  const H = pc.h;
  const haze = SKY.haze;
  // forest beyond the lip (round crowns, hazier = farther)
  for (const [base, color, lit, seed] of [[LIP_Y - 24, mix('#3a6a48', haze, 0.5), mix('#5d935a', haze, 0.45), 3], [LIP_Y - 6, mix('#2d5639', haze, 0.3), mix('#4f8650', haze, 0.25), 8]] as const) {
    for (let x = 60; x < W - 60; x += 7 + Math.floor(hash2(x, seed, 2) * 6)) {
      const r = 7 + Math.floor(hash2(x, seed, 5) * 8);
      for (let y = -r; y <= r; y++) for (let k = -r; k <= r; k++) if (k * k + y * y <= r * r) pc.set(x + k, base - r + y, k + y < -r * 0.5 ? lit : color);
    }
    pc.rect(60, base, W - 120, LIP_Y + 20 - base, color);
  }
  // the upstream river running to the lip
  for (let y = FALLS.crest - 12; y < FALLS.crest; y++) for (let x = FALLS.x0 - 20; x < FALLS.x1 + 20; x++) {
    const glint = hash2(x >> 3, y, 9) < 0.18;
    pc.set(x, y, y === FALLS.crest - 12 ? C.w3 : glint ? C.w3 : y < FALLS.crest - 6 ? C.w2 : C.w1);
  }
  // the cliff behind the statues and the canyon walls: mossy green rock, a little hazier than the statues in front
  for (let x = 0; x < W; x++) {
    const top = cliffTop(x);
    for (let y = Math.max(0, top); y < RIVER.y + 8; y++) {
      let c = backRock(x, y);
      if (y - top < 3) c = y - top === 0 ? C.m3 : C.m2;
      else if (y - top < 6 && hash2(x >> 1, 7, 3) < 0.6) c = C.m1;
      pc.set(x, y, c);
    }
  }
  // the falls (static first frame; ValleyFx scrolls the same textures on top)
  const fw = FALLS.x1 - FALLS.x0;
  for (let y = FALLS.crest; y < RIVER.y; y++) for (let x = 0; x < fw; x++) {
    const c = fallsPixel(x, (y - FALLS.crest) % 128, fw, false);
    if (c) pc.set(FALLS.x0 + x, y, c);
    const s = fallsPixel(x, (y - FALLS.crest) % 128, fw, true);
    if (s && c) pc.set(FALLS.x0 + x, y, mix(c, s, 0.6));
  }
  // spray at the foot
  for (let y = RIVER.y - 30; y < RIVER.y; y++) for (let x = FALLS.x0 - 16; x < FALLS.x1 + 16; x++) {
    const t = (y - (RIVER.y - 30)) / 30;
    if (hash2(x >> 1, y >> 1, 77) < t * 0.85) pc.set(x, y, t > 0.55 ? C.foam : C.w4);
  }
  // the river (static); ValleyFx draws the moving surface in front of the fighters
  for (let y = RIVER.y; y < H; y++) for (let x = RIVER.x0; x < RIVER.x1; x++) {
    let c = waterAt(y);
    if (y < RIVER.y + 2) c = C.w2;
    if (x > FALLS.x0 && x < FALLS.x1 && (x * 7 + y * 3) % 19 < 2) c = C.w2; // the falls' reflection
    pc.set(x, y, c);
  }
}

/** World-sized valley scenery: backdrop + playable stone. Also bakes 'valley-terrain-<id>' (stone only). */
export function bakeValleyScenery(scene: Phaser.Scene, def: MapDef): string {
  const key = 'arena-scenery-' + def.id;
  const terrainKey = valleyTerrainKey(def);
  if (scene.textures.exists(key) && scene.textures.exists(terrainKey)) return key;
  const terrain = paintTerrain(def);
  const pc = new PixelCanvas(terrain.w, terrain.h);
  paintBackdrop(pc);
  for (let i = 0; i < pc.px.length; i++) if (terrain.px[i] >>> 24) pc.px[i] = terrain.px[i];
  if (!scene.textures.exists(key)) scene.textures.addCanvas(key, pc.flush());
  if (!scene.textures.exists(terrainKey)) scene.textures.addCanvas(terrainKey, terrain.flush());
  return key;
}

export const valleyTerrainKey = (def: MapDef) => 'valley-terrain-' + def.id;

export const VALLEY_COLORS = C;
