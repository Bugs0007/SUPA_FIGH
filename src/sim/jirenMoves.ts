// Jiren's own move logic (D111). Pure sim: no Phaser, no Math.random, plain data on the Fighter.
//
// JIREN'S EYE FORCE (ability 1) runs on the shared base-ability slot (kind 'rasengan', its `dash` numbers give the
// damage, knockback, stun and cooldown), but Jiren never dashes: fighter.ts sends his 'rasengan' state here.
// He stands still and widens his eyes (windup), then an invisible shockwave pushes every enemy near him away (one
// hit each), then a short recovery. Same numbers as the old PRIDE RUSH punch, so the balance stays in range.

import { applyHit } from './combat';
import { GROUND_DECEL } from './constants';
import { baseWeaponId, type BaseAbility } from './data/heroes';
import type { Fighter } from './fighter';
import { baseAbility, meleeMuls } from './hero';
import type { World } from './world';

type DashStats = NonNullable<BaseAbility['dash']>;

/** Eye Force timing (s) and shockwave radius (px, from the body centre to the victim's body box). */
export const EYE_FORCE = { windup: 0.2, active: 0.06, recover: 0.3, radius: 30 } as const;

/** Total length of the move (s). */
export const EYE_FORCE_TIME = EYE_FORCE.windup + EYE_FORCE.active + EYE_FORCE.recover;

/** Does a circle touch a fighter's body box? */
function touches(cx: number, cy: number, r: number, o: Fighter): boolean {
  const nx = Math.max(o.x - o.w / 2, Math.min(cx, o.x + o.w / 2));
  const ny = Math.max(o.y - o.h, Math.min(cy, o.y));
  return (nx - cx) ** 2 + (ny - cy) ** 2 <= r * r;
}

/** The shockwave: every fighter in the radius is pushed straight away from Jiren (each one is hit once). */
function eyeForceHits(w: World, f: Fighter, d: DashStats): void {
  const cx = f.x;
  const cy = f.y - f.h / 2;
  const m = meleeMuls(f);
  for (const o of w.fighters) {
    if (o === f || o.gone || !o.alive || f.swingHit.includes(o.id)) continue;
    if (!touches(cx, cy, EYE_FORCE.radius, o)) continue;
    f.swingHit.push(o.id);
    const side = o.x === f.x ? f.facing : Math.sign(o.x - f.x);
    applyHit(w, o, {
      damage: d.damage * m.dmg,
      kbX: side * d.knockX * m.knock,
      kbY: d.knockY * m.knock,
      attacker: f.id,
      weapon: baseWeaponId(baseAbility(f)!),
      kind: 'melee',
      stun: d.stun,
      knockdown: d.stun < 1,
      x: o.x,
      y: o.y - o.h / 2,
    });
  }
}

/**
 * One tick of Eye Force. Jiren stays planted (he brakes hard and does not turn), the shockwave goes off once
 * after the windup. Returns true when the move is over. The caller moves the body (integrate) and ends the move.
 */
export function eyeForceStep(w: World, f: Fighter, d: DashStats, dt: number): boolean {
  const t = f.stateTime;
  const brake = GROUND_DECEL * 3 * dt;
  f.vx = Math.abs(f.vx) <= brake ? 0 : f.vx - Math.sign(f.vx) * brake;
  if (!f.grounded) f.vy = Math.min(f.vy, 30);
  if (t >= EYE_FORCE.windup && f.recoverAt === 0) {
    f.recoverAt = EYE_FORCE.windup;
    w.emit({ t: 'special', f: f.id, power: f.hero, x: f.x, y: f.y - f.h / 2, scale: 0.6 });
  }
  if (t >= EYE_FORCE.windup && t < EYE_FORCE.windup + EYE_FORCE.active) eyeForceHits(w, f, d);
  return t >= EYE_FORCE_TIME;
}
