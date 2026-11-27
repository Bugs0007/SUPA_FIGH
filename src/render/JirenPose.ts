import { ARM_LENGTHS, BF, JIREN_ARM } from '../art/fighterArt';
import { JIREN_HEAD } from '../art/jirenArt';
import { heroDef } from '../sim/data/heroes';
import type { Fighter } from '../sim/fighter';
import { EYE_FORCE } from '../sim/jirenMoves';
import { formLevel } from './formLevel';

/**
 * Jiren's own body language (D111), read by FighterView (and the headless preview): stoic, upright, feet planted,
 * very little motion. Returns null for the states where the shared rig is fine (running, jumping, hurt...).
 * Angles: 0 = forward, +down (pi/2 = the arm hangs straight down). Lengths index ARM_LENGTHS.
 */
export interface JirenPose {
  frame: number;
  front: number;
  back: number;
  frontLen: number;
  backLen: number;
  /** explicit arm frames (JIREN_ARM) instead of a straight arm at an angle */
  frontArm?: number;
  backArm?: number;
  head?: number;
  lean: number;
  /** px the whole rig floats up (meditation) */
  lift?: number;
}

const DOWN = Math.PI / 2;
/** side view: the arms hang straight down at his sides, the near arm a touch forward */
const SIDE_F = DOWN - 0.22;
const SIDE_B = DOWN + 0.1;
const LONG = ARM_LENGTHS.length - 1;

function idle(f: Fighter, time: number): JirenPose {
  // a slow, heavy breath (about 3 s): the chest rises 1 px; no sway, no bounce
  const breath = Math.sin(time * 2.1 + f.id * 0.9);
  return {
    frame: breath > 0.35 ? BF.IDLE1 : BF.IDLE0, front: SIDE_F, back: SIDE_B, frontLen: LONG, backLen: LONG, lean: 0,
    // form 1 (MEDITATION): standing meditation, the eyes stay shut while he stands still
    head: formLevel(f) === 1 ? JIREN_HEAD.CLOSED : undefined,
  };
}

/** Straight piston punches at shoulder height, rear foot planted; the 4th hit is one heavy straight punch. */
function combo(f: Fighter): JirenPose | null {
  const h = heroDef(f.hero);
  if (!h) return null;
  const step = Math.min(f.combo, h.combo.length - 1);
  const hit = h.combo[step];
  const t = f.stateTime;
  const wind = t < hit.windup;
  const active = !wind && t < hit.windup + hit.active;
  const recoil = !wind && !active && t < hit.windup + hit.active + hit.recover * 0.45;
  if (step === h.combo.length - 1) {
    // heavy straight: the fist cocks back past the hip, then drives straight out from a planted lunge
    if (wind) return { frame: BF.WINDUP, front: 2.5, back: DOWN, frontLen: 0, backLen: 0, backArm: JIREN_ARM.HIP, lean: -0.06 };
    if (active || recoil) return { frame: BF.KICK, front: 0, back: DOWN, frontLen: LONG, backLen: 0, backArm: JIREN_ARM.HIP, lean: active ? 0.08 : 0.04 };
    return { frame: BF.IDLE0, front: SIDE_F, back: SIDE_B, frontLen: LONG, backLen: LONG, lean: 0 };
  }
  // steps 0 and 2: front fist; step 1: rear fist. The other fist stays chambered at the chest.
  const rear = step === 1;
  const frame = wind ? BF.WINDUP : active || recoil ? (step === 0 ? BF.PUNCH : step === 1 ? BF.CROSS : BF.UPPER) : BF.IDLE0;
  // windup: the fist pulls back 1 step; active: the arm is straight at shoulder height; recoil: it snaps back short
  const strike = wind ? 0.95 : 0;
  const len = active ? LONG : 0;
  const guard = 1.15;
  if (!wind && !active && !recoil) return { frame, front: SIDE_F, back: SIDE_B, frontLen: LONG, backLen: LONG, lean: 0 };
  return rear
    ? { frame, front: guard, back: strike, frontLen: 0, backLen: len, lean: active ? 0.03 : 0 }
    : { frame, front: strike, back: guard, frontLen: len, backLen: 0, lean: active ? 0.03 : 0 };
}

export function jirenPose(f: Fighter, time: number): JirenPose | null {
  if (!f.alive) return null;
  if (f.state === 'normal') return f.grounded && Math.abs(f.vx) < 8 && f.carry < 0 ? idle(f, time) : null;
  if (f.state === 'melee') return combo(f);
  if (f.state !== 'special') return null;
  const t = f.stateTime;
  const flat = Math.abs(f.stretchAngle) < 0.04;
  switch (f.specialKind) {
    case 'rasengan': {
      // EYE FORCE: freeze and glare (eyes wide), then the arms snap out as the shockwave goes off
      if (t < EYE_FORCE.windup) return { frame: BF.IDLE0, front: DOWN - 0.3, back: DOWN + 0.3, frontLen: LONG, backLen: LONG, head: JIREN_HEAD.EYE_FORCE, lean: -0.02 };
      if (t < EYE_FORCE.windup + EYE_FORCE.active + 0.12) return { frame: BF.AIM, front: 0.75, back: 2.4, frontLen: LONG, backLen: LONG, head: JIREN_HEAD.EYE_FORCE, lean: 0 };
      return { frame: BF.IDLE0, front: SIDE_F, back: SIDE_B, frontLen: LONG, backLen: LONG, lean: 0 };
    }
    case 'beamCharge':
    case 'beam':
      // POWER IMPACT: one open palm thrust forward at chest height, the other fist at the hip
      return {
        frame: BF.AIM, front: f.stretchAngle, back: DOWN, frontLen: LONG, backLen: 0,
        frontArm: flat ? JIREN_ARM.PALM : undefined, backArm: JIREN_ARM.HIP, lean: f.specialKind === 'beam' ? 0.05 : -0.02,
      };
    case 'superCharge':
    case 'superBeam':
      // FULL POWER ENERGY WAVE: palm forward, the other arm braced across the chest, legs wide
      return {
        frame: BF.AIM, front: f.stretchAngle, back: 0.4, frontLen: LONG, backLen: 0,
        frontArm: flat ? JIREN_ARM.PALM : undefined, backArm: JIREN_ARM.BRACE, lean: f.specialKind === 'superBeam' ? 0.04 : 0,
      };
    case 'powerUp':
      // the first form is MEDITATION: he floats cross-legged, hands low, eyes shut; later forms stand and strain
      if (formLevel(f) === 0) return { frame: BF.HOVER, front: 1.0, back: 1.15, frontLen: 0, backLen: 0, head: JIREN_HEAD.CLOSED, lean: 0, lift: 4 };
      return { frame: BF.GUARD, front: DOWN - 0.35, back: DOWN + 0.35, frontLen: LONG, backLen: LONG, lean: 0, head: t > 0.6 ? JIREN_HEAD.EYE_FORCE : undefined };
    default:
      return null;
  }
}
