import type Phaser from 'phaser';
import { heroDef } from '../sim/data/heroes';
import type { Fighter } from '../sim/fighter';
import { beamOrigin } from '../sim/hero';
import { EYE_FORCE } from '../sim/jirenMoves';
import { formLevel } from './formLevel';

/**
 * Jiren's own move effects (D111). Only fillStyle / fillRect are used, so the headless preview can draw them too.
 * Red-white energy (never the blue / gold Kamehameha look), shock rings and ground cracks.
 *   Eye Force       eyes flare, then distortion rings push out from his body (no projectile)
 *   Power Impact    a red-white sphere grows at the open palm, then flies out along the beam line and bursts
 *   Energy Wave     a thick red wave with a white core from the palm, the ground cracks under his feet
 *   4th combo hit   a shock ring at the fist
 */
type G = Pick<Phaser.GameObjects.Graphics, 'fillStyle' | 'fillRect'>;
export interface JirenFxFighter {
  hero: string; state: string; specialKind: string; stateTime: number; facing: number; stretchAngle: number;
  stretchLen: number; beamWidth: number; charge: number; combo: number; x: number; y: number; w: number;
  power: Fighter['power']; powerLevel: number; master: number; cloneForm: number; alive: boolean;
}

const RED = 0xe01818;
const RED_DARK = 0xa01010;
const PINK = 0xff7a6a;
const PALE = 0xffd8d0;
const WHITE = 0xffffff;
const TAU = Math.PI * 2;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const hash = (n: number) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

function px(g: G, x: number, y: number, s: number, c: number, a = 1): void {
  if (a <= 0.01) return;
  g.fillStyle(c, Math.min(1, a)).fillRect(Math.round(x - s / 2), Math.round(y - s / 2), Math.max(1, Math.round(s)), Math.max(1, Math.round(s)));
}

function disc(g: G, cx: number, cy: number, r: number, c: number, a = 1): void {
  if (r < 0.5 || a <= 0.01) return;
  g.fillStyle(c, Math.min(1, a));
  const n = Math.round(r);
  for (let dy = -n; dy <= n; dy++) {
    const half = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)) + 0.25);
    g.fillRect(Math.round(cx) - half, Math.round(cy) + dy, half * 2 + 1, 1);
  }
}

function ring(g: G, cx: number, cy: number, r: number, c: number, a: number, ry = 1, size = 1): void {
  if (r < 1 || a <= 0.01) return;
  const n = Math.max(12, Math.round(TAU * r / 1.6));
  for (let i = 0; i < n; i++) {
    const t = i / n * TAU;
    px(g, cx + Math.cos(t) * r, cy + Math.sin(t) * r * ry, size, c, a);
  }
}

/** A red-white energy sphere: red rim, pink body, white core, a few sparks around it. */
export function jirenSphere(g: G, x: number, y: number, r: number, time: number): void {
  disc(g, x, y, r + 1.5, RED, 0.35);
  disc(g, x, y, r, RED);
  disc(g, x, y, r * 0.72, PINK);
  disc(g, x, y, r * 0.42, WHITE);
  for (let i = 0; i < 6; i++) {
    const a = time * 9 + i * TAU / 6;
    px(g, x + Math.cos(a) * (r + 2.5), y + Math.sin(a) * (r + 2.5), 1 + (i % 2), i % 2 ? PALE : RED, 0.85);
  }
}

/** Jagged ground cracks out from the feet (deterministic per side). */
function cracks(g: G, x: number, feet: number, len: number, a: number): void {
  for (let i = 0; i < 4; i++) {
    const dir = i < 2 ? -1 : 1;
    const l = len * (0.6 + 0.4 * hash(i + 3));
    let cx = x;
    let cy = feet;
    for (let j = 1; j <= 6; j++) {
      const nx = x + dir * l * j / 6;
      const ny = feet - 1 + Math.round((hash(i * 7 + j) - 0.5) * 2);
      const steps = Math.max(1, Math.ceil(Math.abs(nx - cx)));
      for (let s = 0; s <= steps; s++) px(g, cx + (nx - cx) * s / steps, cy + (ny - cy) * s / steps, 1, 0x1a1418, a);
      cx = nx;
      cy = ny;
    }
  }
}

/** Distortion rings: thin broken arcs that wobble, like air pushed by a glare. */
function distortion(g: G, x: number, y: number, r: number, a: number, time: number): void {
  const n = Math.max(16, Math.round(TAU * r / 2));
  for (let i = 0; i < n; i++) {
    if (i % 5 === 4) continue; // broken, so it reads as warped air, not a solid ring
    const t = i / n * TAU;
    const wob = Math.sin(t * 5 + time * 30) * 1.2;
    px(g, x + Math.cos(t) * (r + wob), y + Math.sin(t) * (r + wob) * 0.85, 1, i % 3 ? WHITE : PALE, a);
  }
}

/**
 * Draws Jiren's move effects. `hand` is the front hand in world space (null in a sheet), `x`, `y` the feet.
 * Returns true when the shared hero effects must be skipped for this fighter.
 */
export function drawJirenFighter(back: G, front: G, f: JirenFxFighter, x: number, y: number, hand: { x: number; y: number } | null, time: number): boolean {
  if (f.hero !== 'jiren' || !f.alive) return false;
  const h = heroDef('jiren')!;
  const t = f.stateTime;
  const face = f.facing;
  const lv = formLevel(f as unknown as Fighter);
  const palm = hand ? { x: hand.x + face * 2, y: hand.y } : { x: x + face * 13, y: y - 14 };
  if (f.state === 'melee') {
    const last = h.combo.length - 1;
    const hit = h.combo[Math.min(f.combo, last)];
    const p = (t - hit.windup) / 0.2;
    if (f.combo >= last && p >= 0 && p < 1) {
      // the heavy straight: a shock ring bursts off the fist
      const fx = palm.x + face * 2;
      ring(front, fx, palm.y, 3 + 11 * p, WHITE, 1 - p, 1.15);
      ring(back, fx, palm.y, 2 + 8 * p, RED, 0.8 * (1 - p), 1.15, 2);
      for (let i = -2; i <= 2; i++) px(front, fx + face * (4 + 10 * p), palm.y + i * 3, 1, PALE, 1 - p);
    }
    return false;
  }
  if (f.state !== 'special') return false;
  const cy = y - 12;
  switch (f.specialKind) {
    case 'rasengan': {
      if (t < EYE_FORCE.windup) {
        // the glare: a tiny red-white flare at the one visible eye (profile), the air starts to bend
        const k = t / EYE_FORCE.windup;
        const ex = x + face * 2;
        px(front, ex, y - 24, 1 + Math.round(k), WHITE, 0.6 + 0.4 * k);
        px(front, ex + face * (2 + k * 3), y - 24, 1, PINK, k);
        distortion(back, x, cy, 18 - 8 * k, 0.25 + 0.3 * k, time);
        return true;
      }
      const p = (t - EYE_FORCE.windup) / 0.28;
      if (p < 1) {
        // the invisible shockwave: warped rings out past the hit radius, no projectile
        const reach = EYE_FORCE.radius + 12;
        distortion(front, x, cy, 6 + reach * p, 0.9 * (1 - p), time);
        if (p > 0.15) distortion(back, x, cy, 4 + reach * (p - 0.15), 0.6 * (1 - p), time + 0.5);
        ring(back, x, y - 1, 6 + reach * p, PALE, 0.55 * (1 - p), 0.22, 2);
      }
      return true;
    }
    case 'beamCharge': {
      // POWER IMPACT: a sphere grows on the open palm
      const k = clamp01(f.charge / (h.second.beam!.maxCharge));
      const r = 1.8 + 4.2 * k + Math.sin(time * 30) * 0.2;
      const sx = palm.x + face * (r + 1);
      for (let i = 0; i < 6; i++) {
        const a = i * TAU / 6 + time * 5;
        const d = r + 3 + (1 - (time * 3.5 + i * 0.17) % 1) * 9;
        px(back, sx + Math.cos(a) * d, palm.y + Math.sin(a) * d, 1, i % 2 ? RED : PALE, 0.4 + 0.5 * k);
      }
      if (k > 0.5) ring(back, sx, palm.y, r + 3 + ((time * 8) % 1) * 4, RED, 0.5, 1);
      jirenSphere(front, sx, palm.y, r, time);
      return true;
    }
    case 'beam': {
      // the sphere is thrown: it rides the front of the beam's hit line and bursts there
      if (f.beamWidth <= 0.2 || f.stretchLen <= 0) return true;
      const o = beamOrigin({ ...(f as unknown as Fighter), x, y });
      const dx = Math.cos(f.stretchAngle) * face;
      const dy = Math.sin(f.stretchAngle);
      const len = f.stretchLen;
      for (let d = 4; d < len - 4; d += 3) {
        const fade = d / len;
        px(back, o.x + dx * d, o.y + dy * d, 2, d % 2 ? RED : PINK, 0.25 + 0.4 * fade);
      }
      const r = f.beamWidth * 0.95;
      const tx = o.x + dx * len;
      const ty = o.y + dy * len;
      jirenSphere(front, tx, ty, r, time);
      const burst = clamp01(t / 0.12);
      if (burst < 1) ring(front, palm.x, palm.y, 3 + 8 * burst, WHITE, 1 - burst, 1.1);
      ring(back, tx, ty, r + 3 + ((time * 10) % 1) * 5, PALE, 0.6, 1);
      return true;
    }
    case 'superCharge': {
      // FULL POWER: the stance plants, the ground cracks, pebbles lift, a big sphere forms on the palm
      const k = clamp01(f.charge / h.super.beam!.minCharge);
      cracks(back, x, y, 10 + 34 * k, 0.8);
      for (let i = 0; i < 8; i++) {
        const lift = ((time * 0.8 + hash(i)) % 1) * 26 * k;
        px(back, x + (hash(i * 3) - 0.5) * 60, y - 1 - lift, 1 + (i % 2), i % 3 ? 0x7a6e66 : 0xa09488, 1 - lift / 30);
      }
      const r = 2 + 6 * k + lv * 0.6;
      jirenSphere(front, palm.x + face * (r + 1), palm.y, r, time);
      ring(back, x, cy, 10 + 14 * (1 - ((time * 2) % 1)), RED, 0.35 * k, 1.3);
      return true;
    }
    case 'superBeam': {
      if (f.beamWidth <= 0.2 || f.stretchLen <= 0) return true;
      const o = beamOrigin({ ...(f as unknown as Fighter), x, y });
      const dx = Math.cos(f.stretchAngle) * face;
      const dy = Math.sin(f.stretchAngle);
      const len = f.stretchLen;
      const half = f.beamWidth;
      cracks(back, x, y, 40 + lv * 6, 0.9);
      for (let d = 0; d <= len; d += 2) {
        const taper = d < 8 ? 0.55 + d / 18 : 1;
        const wob = Math.sin(time * 38 + d * 0.27) * 0.8;
        const w = half * taper + wob;
        const cx = o.x + dx * d;
        const cyy = o.y + dy * d;
        for (const [k, c, a] of [[1.45, RED_DARK, 0.35], [1.15, RED, 1], [0.78, PINK, 1], [0.4, WHITE, 1]] as const) {
          const ww = Math.max(1, w * k);
          for (let n = -ww; n <= ww; n += 1.5) px(front, cx - dy * n, cyy + dx * n, 2, c, a);
        }
        // ragged red edge
        if (d % 6 === 0) for (const side of [-1, 1]) px(back, cx - dy * side * (w * 1.45 + 2 + hash(d + side) * 3), cyy + dx * side * (w * 1.45 + 2), 2, RED, 0.7);
      }
      jirenSphere(front, o.x + dx * len, o.y + dy * len, half * 1.1, time);
      return true;
    }
    case 'powerUp':
      return false; // PowerUpFx draws the power-up (style 'jiren')
    default:
      return false;
  }
}

// ------------------------------------------------------------------ power-up (PowerUpFx style 'jiren')

type Spawn = (o: { frame: string; x: number; y: number; vx?: number; vy?: number; drag?: number; life: number; s0?: number; a0?: number; a1?: number; tint?: number; vr?: number; depth?: number; g?: number; collide?: boolean; bounce?: number }) => void;

/** Windup: he stands still; a grey-white aura (first form) or a red-white aura rises; the ground cracks; pebbles lift. */
export function jirenPowerUpWindup(back: G, front: G, spawn: Spawn | null, level: number, x: number, feet: number, k: number, dt: number, time: number): void {
  const c0 = level <= 1 ? 0x9c98b4 : RED;
  const c1 = level <= 1 ? 0xf2f0fa : PALE;
  cracks(back, x, feet, 10 + 40 * k, 0.75);
  // a tall, calm aura column (no flare, no golden hair)
  for (let i = 0; i < 14; i++) {
    const hgt = (20 + 26 * k) * (0.7 + 0.3 * Math.sin(time * 6 + i));
    const sx = x + (i - 6.5) * 1.6;
    for (let yy = 0; yy < hgt; yy += 2) px(back, sx + Math.sin(time * 4 + yy * 0.2 + i) * 1.2, feet - yy, 2, yy > hgt * 0.6 ? c1 : c0, (0.25 + 0.4 * k) * (1 - yy / hgt));
  }
  for (let i = 0; i < 10; i++) {
    const rise = ((time * 0.9 + hash(i)) % 1);
    px(front, x + (hash(i * 5) - 0.5) * 30, feet - 4 - rise * 40, 1, c1, 0.7 * (1 - rise) * k);
  }
  if (spawn && dt > 0 && Math.random() < dt * (6 + 14 * k)) {
    const sx = x + (Math.random() < 0.5 ? -1 : 1) * (8 + Math.random() * 50);
    spawn({ frame: Math.random() < 0.6 ? 'p3' : 'p2', x: sx, y: feet - 1, vx: (Math.random() - 0.5) * 10, vy: -(20 + Math.random() * 40) * (0.6 + k), drag: 0.8, life: 0.9, s0: 1 + Math.random() * 1.2, a0: 1, a1: 0, tint: [0x8a7a6a, 0x6a625a, 0xb0a090][Math.floor(Math.random() * 3)], vr: (Math.random() - 0.5) * 6, depth: 63 });
  }
  // lightning only for the last form
  if (level >= 4 && k > 0.3) {
    const seed = Math.floor(time * 20);
    for (let i = 0; i < 3; i++) {
      if (hash(seed + i * 5) < 0.4) continue;
      let bx = x + (hash(seed + i) - 0.5) * 30;
      let by = feet - 6 - hash(seed * 3 + i) * 30;
      for (let s = 0; s < 5; s++) {
        const nx = bx + (hash(seed + i * 7 + s) - 0.5) * 6;
        const ny = by - 3;
        px(front, nx, ny, 1, s % 2 ? WHITE : PINK, 0.95);
        bx = nx;
        by = ny;
      }
    }
  }
}

/** Burst: a red-white flare and ring along the ground; the aura then settles. */
export function jirenPowerUpRelease(back: G, front: G, level: number, x: number, feet: number, t: number, time: number): void {
  const c0 = level <= 1 ? 0x9c98b4 : RED;
  const c1 = level <= 1 ? 0xf2f0fa : PALE;
  const fade = clamp01(1 - t / 0.7);
  cracks(back, x, feet, 50 * fade + 10, fade);
  ring(back, x, feet - 1, 10 + 90 * clamp01(t / 0.5), c1, fade, 0.22, 2);
  for (let i = 0; i < 16; i++) {
    const hgt = (40 + 30 * fade) * (0.7 + 0.3 * Math.sin(time * 7 + i));
    const sx = x + (i - 7.5) * 1.8;
    for (let yy = 0; yy < hgt; yy += 2) px(back, sx, feet - yy, 2, yy > hgt * 0.5 ? c1 : c0, 0.5 * fade * (1 - yy / hgt));
  }
  if (level >= 4 && t < 0.6) jirenPowerUpWindup(back, front, null, level, x, feet, 1, 0, time);
}
