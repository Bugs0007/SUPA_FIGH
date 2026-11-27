import type { Fx } from './Fx';
import type { WorldRenderer } from './WorldRenderer';

// Big, readable air moments of the 3-way hero fights: the Luffy ultimate bounce, the slingshot chain and the slingshot clash.
// Visual only (the sim emits the events). Kept apart from Juice.ts.

/** A rubber guard throws an ultimate back: a huge ring burst and a streak of hot sparks along the way home. */
export function bigBounceFx(fx: Fx, r: WorldRenderer, x: number, y: number, dir: number): void {
  const gold = 0xffd05a;
  for (let i = 0; i < 5; i++) {
    fx.spawn({ frame: 'ring', x, y, life: 0.45 + i * 0.1, s0: 0.5, s1: 4 + i * 2.2, a0: 1, a1: 0, tint: i % 2 ? 0xffffff : i === 4 ? 0xff6a4a : gold, add: true, depth: 64 });
  }
  fx.glowDot(x, y, 0xffffff, 7);
  for (let i = 0; i < 34; i++) {
    fx.spawn({ frame: 'p1', x, y: y + (Math.random() - 0.5) * 16, vx: dir * (220 + Math.random() * 420), vy: (Math.random() - 0.5) * 220, life: 0.4 + Math.random() * 0.5, a0: 1, a1: 0, tint: i % 3 ? gold : 0xffffff, add: true, depth: 64 });
  }
  r.popText(x, y - 34, 'BACK AT YOU!', 0xffffff, 2.2, 1.6);
}

/** A new clone throws the hero again in mid-air (slingshot chain): a puff, a ring and the chain count. */
export function slingChainFx(fx: Fx, r: WorldRenderer, x: number, y: number, n: number): void {
  const c = n >= 3 ? 0xff6a4a : 0xffd05a;
  fx.flashRing(x, y, c);
  fx.glowDot(x, y, 0xffffff, 2.5);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    fx.spawn({ frame: 'p1', x, y, vx: Math.cos(a) * (90 + Math.random() * 90), vy: Math.sin(a) * (90 + Math.random() * 90), life: 0.25 + Math.random() * 0.2, a0: 1, a1: 0, tint: i % 2 ? 0xffffff : c, add: true, depth: 64 });
  }
  r.popText(x, y - 20, n >= 3 ? 'x3!' : 'x' + n + '!', c, 1.6, 0.8);
}

/** Two slingshots meet in the air: big shockwave rings, a spark burst and "CLASH!". */
export function slingClashFx(fx: Fx, r: WorldRenderer, x: number, y: number, n: number): void {
  const cols = [0xffffff, 0xffd05a, 0xff6a4a, 0x7fd8ff];
  for (let i = 0; i < 6; i++) {
    fx.spawn({ frame: 'ring', x, y, life: 0.4 + i * 0.08, s0: 0.4, s1: 3 + i * 2.4, a0: 1, a1: 0, tint: cols[i % cols.length], add: true, depth: 64 });
  }
  fx.glowDot(x, y, 0xffffff, 8);
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 120 + Math.random() * 420;
    fx.spawn({ frame: 'p1', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.3 + Math.random() * 0.4, a0: 1, a1: 0, tint: cols[i % cols.length], add: true, depth: 64 });
  }
  r.popText(x, y - 24, n > 1 ? 'CLASH! x' + n : 'CLASH!', 0xffffff, 3.4, 1.4);
}

/** Luffy's ultimate telegraph: steam and a ring when he jumps, a swelling flash half way, a burst on the release. A later art pass can polish it. */
export function ultChargeFx(fx: Fx, r: WorldRenderer, x: number, y: number, p: number, phase: 'start' | 'tick' | 'release'): void {
  const gold = 0xffd05a;
  const n = phase === 'start' ? 10 : phase === 'tick' ? 14 : 26;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = (phase === 'release' ? 160 : 70) + Math.random() * 120;
    fx.spawn({ frame: 'p1', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (phase === 'start' ? 90 : 0), life: 0.3 + Math.random() * 0.35, a0: 0.9, a1: 0, tint: i % 2 ? 0xffffff : gold, add: true, depth: 64 });
  }
  fx.flashRing(x, y, phase === 'release' ? 0xff6a4a : gold);
  if (phase !== 'start') fx.glowDot(x, y - 6, 0xffffff, phase === 'release' ? 5 : 3 + p * 2);
  if (phase === 'start') r.popText(x, y - 30, 'GEAR UP!', gold, 1.6, 0.9);
  if (phase === 'tick') r.popText(x, y - 30, 'CHARGING...', 0xffffff, 1.4, 0.7);
}
