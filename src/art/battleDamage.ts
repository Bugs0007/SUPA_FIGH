import type Phaser from 'phaser';
import type { Appearance } from './appearance';
import { ARM_ANGLES, ARM_GUARD, BODY_FRAMES, bakeFighter, type FighterTextures } from './fighterArt';
import { JIREN_ARM_PATHS, JIREN_HEAD_FRAMES } from './jirenArt';

/**
 * Battle-damaged variants of a fighter's base look (visual only): the baked body / head / arm sheets are copied
 * and painted over pixel by pixel. Torn cloth shows skin (or an undershirt), the tear edges go dark, there are
 * bruises, dirt and a little blood on the face, and the hair gets stray strands. Severity 1 = below 30% hp,
 * 2 = below 15% hp (more and bigger tears). All marks come from a hash of the position relative to the cloth
 * (or skin / hair) box of each frame, so they stay put on the body from frame to frame and never flicker.
 */

export type DamageLevel = 1 | 2;

interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** per-hero tear style; every other look gets the generic one */
interface DamageStyle {
  /** chance of a tear per 2x2 cloth cell */
  tear: number;
  /** tear colour: skin (default) or an undershirt colour */
  under?: 'accent' | 'trim';
  /** the undershirt only shows in the top rows (Goku's torn shoulder) */
  shoulderOnly?: boolean;
  /** ragged sleeve ends on the arms (share of the sleeve torn off from the hand side) */
  sleeve: number;
  /** a ragged hem: the lowest cloth rows of the body frame lose pixels */
  hem: boolean;
  /** a bruise on the bare chest (open shirts) */
  chestBruise: boolean;
}

const STYLES: Record<string, DamageStyle> = {
  naruto: { tear: 0.1, sleeve: 0.55, hem: true, chestBruise: false },
  luffy: { tear: 0.14, sleeve: 0, hem: false, chestBruise: true },
  goku: { tear: 0.1, under: 'accent', shoulderOnly: true, sleeve: 0.3, hem: false, chestBruise: false },
  sasuke: { tear: 0.16, sleeve: 0.4, hem: true, chestBruise: true },
  ichigo: { tear: 0.12, sleeve: 0.45, hem: true, chestBruise: false },
};
const GENERIC: DamageStyle = { tear: 0.1, sleeve: 0.35, hem: false, chestBruise: false };

const BRUISE: Rgb = { r: 0x6a, g: 0x3a, b: 0x6e };
const DIRT: Rgb = { r: 0x5a, g: 0x44, b: 0x32 };
const BLOOD: Rgb = { r: 0xa8, g: 0x16, b: 0x1e };
const EDGE = 0.62;

const hash = (x: number, y: number, s: number) => {
  const v = Math.sin(x * 12.9898 + y * 78.233 + s * 37.719) * 43758.5453;
  return v - Math.floor(v);
};

const rgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
};

/** Is pixel p a (shaded) version of colour c? The shade factor k is fitted, then the leftover distance is tested. */
function shadeOf(p: Rgb, c: Rgb): number {
  const cc = c.r * c.r + c.g * c.g + c.b * c.b || 1;
  const k = Math.max(0.5, Math.min(1.35, (p.r * c.r + p.g * c.g + p.b * c.b) / cc));
  const d = Math.hypot(p.r - k * c.r, p.g - k * c.g, p.b - k * c.b);
  return d < 26 ? k : 0;
}

class Sheet {
  readonly data: Uint8ClampedArray;
  constructor(readonly canvas: HTMLCanvasElement, readonly ctx: CanvasRenderingContext2D, readonly img: ImageData) {
    this.data = img.data;
  }
  static copy(src: CanvasImageSource & { width: number; height: number }): Sheet {
    const canvas = document.createElement('canvas');
    canvas.width = src.width;
    canvas.height = src.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(src, 0, 0);
    return new Sheet(canvas, ctx, ctx.getImageData(0, 0, src.width, src.height));
  }
  i(x: number, y: number): number {
    return (y * this.canvas.width + x) * 4;
  }
  a(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.canvas.width || y >= this.canvas.height) return 0;
    return this.data[this.i(x, y) + 3];
  }
  get(x: number, y: number): Rgb {
    const i = this.i(x, y);
    return { r: this.data[i], g: this.data[i + 1], b: this.data[i + 2] };
  }
  set(x: number, y: number, c: Rgb, k = 1, alpha = 255): void {
    const i = this.i(x, y);
    this.data[i] = c.r * k;
    this.data[i + 1] = c.g * k;
    this.data[i + 2] = c.b * k;
    this.data[i + 3] = alpha;
  }
  mix(x: number, y: number, c: Rgb, t: number): void {
    const p = this.get(x, y);
    this.set(x, y, { r: p.r + (c.r - p.r) * t, g: p.g + (c.g - p.g) * t, b: p.b + (c.b - p.b) * t }, 1, this.a(x, y));
  }
  flush(): HTMLCanvasElement {
    this.ctx.putImageData(this.img, 0, 0);
    return this.canvas;
  }
}

interface Kinds {
  cloth: Rgb;
  skin: Rgb;
  hair: Rgb;
  under: Rgb;
}

/** Damage one frame cell. `kind`: body, head or arm. */
function paintCell(s: Sheet, ox: number, oy: number, fw: number, fh: number, k: Kinds, st: DamageStyle, sev: DamageLevel, kind: 'body' | 'head' | 'arm', seed: number): void {
  // classify, and the box of the cloth / skin pixels (marks are placed relative to these boxes)
  const cls = new Int8Array(fw * fh); // 0 none, 1 cloth, 2 skin, 3 hair
  const shade = new Float32Array(fw * fh);
  let cx0 = fw, cy0 = fh, cx1 = -1, cy1 = -1;
  let sx0 = fw, sy0 = fh, sx1 = -1, sy1 = -1;
  for (let y = 0; y < fh; y++) {
    for (let x = 0; x < fw; x++) {
      if (s.a(ox + x, oy + y) < 200) continue;
      const p = s.get(ox + x, oy + y);
      let t = shadeOf(p, k.cloth);
      if (t) {
        cls[y * fw + x] = 1;
        shade[y * fw + x] = t;
        cx0 = Math.min(cx0, x); cy0 = Math.min(cy0, y); cx1 = Math.max(cx1, x); cy1 = Math.max(cy1, y);
        continue;
      }
      t = shadeOf(p, k.skin);
      if (t) {
        cls[y * fw + x] = 2;
        shade[y * fw + x] = t;
        sx0 = Math.min(sx0, x); sy0 = Math.min(sy0, y); sx1 = Math.max(sx1, x); sy1 = Math.max(sy1, y);
        continue;
      }
      if (shadeOf(p, k.hair)) cls[y * fw + x] = 3;
    }
  }
  const tearP = st.tear * (sev === 2 ? 1.9 : 1) * (kind === 'arm' ? 1.3 : 1);
  const torn = new Uint8Array(fw * fh);
  if (cx1 >= 0 && kind !== 'head') {
    const ch = cy1 - cy0 + 1;
    const cw = cx1 - cx0 + 1;
    for (let y = cy0; y <= cy1; y++) {
      for (let x = cx0; x <= cx1; x++) {
        const j = y * fw + x;
        if (cls[j] !== 1) continue;
        const rx = x - cx0, ry = y - cy0;
        let hole = hash(rx >> 1, ry >> 1, seed) < tearP;
        // Goku: the gi is ripped open at the shoulder, the undershirt shows
        if (st.shoulderOnly && kind === 'body' && ry < ch * (sev === 2 ? 0.42 : 0.3) && rx > cw * 0.35 && hash(rx >> 1, ry, seed + 9) < 0.7) hole = true;
        // a ragged hem: the bottom rows of the cloth lose pixels in a saw pattern
        if (st.hem && kind === 'body' && ry >= ch - (sev === 2 ? 3 : 2) && hash(rx, 0, seed + 4) < 0.55) {
          s.set(ox + x, oy + y, { r: 0, g: 0, b: 0 }, 1, 0);
          cls[j] = 0;
          continue;
        }
        // sleeves torn short: the hand-side end of the sleeve on the arm frames
        if (kind === 'arm' && st.sleeve > 0) {
          const d = Math.hypot(x - fw / 2, y - fh / 2);
          if (d > 6 - st.sleeve * 4 * sev && hash(x, y, seed + 2) < 0.5 + st.sleeve * 0.4) hole = true;
        }
        if (!hole) continue;
        torn[j] = 1;
        const under = st.under && (!st.shoulderOnly || kind !== 'arm') ? k.under : k.skin;
        s.set(ox + x, oy + y, under, shade[j]);
      }
    }
    // dark frayed edges around the tears, then dirt on the cloth
    for (let y = cy0; y <= cy1; y++) {
      for (let x = cx0; x <= cx1; x++) {
        const j = y * fw + x;
        if (cls[j] !== 1 || torn[j]) continue;
        const nearTear = (x > 0 && torn[j - 1]) || (x < fw - 1 && torn[j + 1]) || (y > 0 && torn[j - fw]) || (y < fh - 1 && torn[j + fw]);
        if (nearTear) s.set(ox + x, oy + y, s.get(ox + x, oy + y), EDGE);
        else if (hash(x - cx0, y - cy0, seed + 5) < 0.05 * sev) s.mix(ox + x, oy + y, DIRT, 0.45);
      }
    }
  }
  if (sx1 >= 0) {
    for (let y = sy0; y <= sy1; y++) {
      for (let x = sx0; x <= sx1; x++) {
        const j = y * fw + x;
        if (cls[j] !== 2) continue;
        const rx = x - sx0, ry = y - sy0;
        if (kind === 'head') {
          // face: dirt smudges, a cut with blood on the brow / mouth corner at the worse level
          if (hash(rx, ry, seed + 7) < 0.07 + 0.04 * sev) s.mix(ox + x, oy + y, DIRT, 0.5);
          if (sev === 2 && hash(rx, ry, seed + 8) < 0.06) s.mix(ox + x, oy + y, BLOOD, 0.85);
        } else if (hash(rx >> 1, ry >> 1, seed + 6) < 0.05 * sev) {
          s.mix(ox + x, oy + y, BRUISE, 0.55);
        }
      }
    }
    // an open-shirt chest bruise: a 3x2 patch in the middle of the bare skin
    if (st.chestBruise && kind === 'body') {
      const bx = Math.round((sx0 + sx1) / 2), by = Math.round(sy0 + (sy1 - sy0) * 0.35);
      for (let dy = 0; dy < 2; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = bx + dx, y = by + dy;
        if (x >= 0 && y >= 0 && x < fw && y < fh && cls[y * fw + x] === 2) s.mix(ox + x, oy + y, BRUISE, 0.6);
      }
    }
  }
  // messier hair: stray strands above the top edge of the hair
  if (kind === 'head') {
    for (let x = 0; x < fw; x++) {
      for (let y = 1; y < fh; y++) {
        if (cls[y * fw + x] !== 3) continue;
        if (s.a(ox + x, oy + y - 1) < 30 && hash(x, y, seed + 3) < 0.25 + 0.15 * sev) s.set(ox + x, oy + y - 1, k.hair, 0.8);
        break;
      }
    }
  }
}

const cache = new Map<string, FighterTextures>();

function addFrames(tex: Phaser.Textures.Texture, count: number, fw: number, fh: number, cols: number): void {
  for (let i = 0; i < count; i++) tex.add(i, 0, (i % cols) * fw, Math.floor(i / cols) * fh, fw, fh);
}

/** The battle-damaged textures of a base look (baked once per look and level, then cached). */
export function bakeDamaged(scene: Phaser.Scene, a: Appearance, level: DamageLevel): FighterTextures {
  const base = bakeFighter(scene, a);
  const names: FighterTextures = { body: `${base.body}_dmg${level}`, head: `${base.head}_dmg${level}`, arm: `${base.arm}_dmg${level}` };
  const hit = cache.get(names.body);
  if (hit && scene.textures.exists(hit.body)) return hit;
  const st = (a.design && STYLES[a.design]) || GENERIC;
  const kinds: Kinds = {
    cloth: rgb(a.topColor),
    skin: rgb(a.skin),
    hair: rgb(a.hairColor),
    under: rgb((st.under === 'trim' ? a.trim : a.accentColor) ?? a.accentColor),
  };
  const sheet = (key: string) => Sheet.copy(scene.textures.get(key).getSourceImage() as HTMLCanvasElement);

  const body = sheet(base.body);
  for (let i = 0; i < BODY_FRAMES; i++) paintCell(body, (i % 5) * 32, Math.floor(i / 5) * 32, 32, 32, kinds, st, level, 'body', 11);
  addFrames(scene.textures.addCanvas(names.body, body.flush())!, BODY_FRAMES, 32, 32, 5);

  const head = sheet(base.head);
  const headFrames = a.design === 'jiren' ? JIREN_HEAD_FRAMES : 3; // (Jiren bakes 2 extra head frames)
  for (let m = 0; m < headFrames; m++) paintCell(head, m * 16, 0, 16, 16, kinds, st, level, 'head', 23);
  addFrames(scene.textures.addCanvas(names.head, head.flush())!, headFrames, 16, 16, headFrames);

  const arm = sheet(base.arm);
  const armFrames = ARM_GUARD + 2 + (a.design === 'jiren' ? JIREN_ARM_PATHS.length : 0);
  for (let i = 0; i < armFrames; i++) paintCell(arm, (i % ARM_ANGLES) * 17, Math.floor(i / ARM_ANGLES) * 17, 17, 17, kinds, st, level, 'arm', 31);
  addFrames(scene.textures.addCanvas(names.arm, arm.flush())!, armFrames, 17, 17, ARM_ANGLES);

  cache.set(names.body, names);
  return names;
}
