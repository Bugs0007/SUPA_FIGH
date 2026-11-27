import type { HeroDefinition } from './heroes';
import { ULT_WINDUP } from '../constants';

/**
 * Jiren (Dragon Ball Super). Slower and heavier than Goku, with straight punches that hit hard.
 * Forms are his held-back power: MEDITATION first, then the release up to FULL POWER.
 */
export const JIREN: HeroDefinition = {
  id: 'jiren',
  name: 'JIREN',
  anime: 'dragon-ball',
  blurb: 'PRIDE TROOPER / STRAIGHT PUNCHES / EYE FORCE',
  stats: { speed: 1.05, hp: 110 },
  alwaysFlies: false,
  base: {
    // Eye Force (sim/jirenMoves.ts): no dash. The dash numbers are the shockwave's damage, knockback and stun.
    kind: 'rasengan', name: "JIREN'S EYE FORCE", weapon: 'jiren:eyeforce', desc: 'STAND STILL, GLARE, AND A SHOCKWAVE PUSHES EVERY CLOSE RIVAL AWAY.', cooldown: 2.6,
    dash: { windup: 0.16, time: 0.2, maxTime: 0.46, speed: 300, recover: 0.26, damage: 18, knockX: 270, knockY: -70, stun: 0.34, radius: 8 },
  },
  second: {
    kind: 'beam', name: 'POWER IMPACT', desc: 'PALM OUT: HOLD TO GROW A RED ENERGY SPHERE, LET GO TO THROW IT FORWARD.', cooldown: 4.2,
    beam: { minCharge: 0.2, maxCharge: 0.9, range: 270, grow: 0.1, hold: 0.28, width: [6, 10], damage: [40, 70], knock: [210, 380], crowdDamageByLevel: [0.75] },
  },
  super: {
    kind: 'beam', names: ['FULL POWER ENERGY WAVE', 'FULL POWER ENERGY WAVE II', 'FULL POWER ENERGY WAVE III', 'FULL POWER ENERGY WAVE: LIMIT BREAK'],
    desc: 'PLANT THE FEET, ONE PALM FORWARD, THEN SWEEP THE AIM LINE WITH A HUGE RED WAVE.', cooldown: 13,
    beam: { minCharge: ULT_WINDUP, maxCharge: ULT_WINDUP, range: 300, grow: 0.24, hold: 0.42, width: [8, 10], widthPerLevel: 2, damage: [43, 47], damagePerLevel: 6, knock: [290, 330], breakTiles: true, crowdDamageByLevel: [1, 0.85, 0.82, 0.79, 0.76] },
  },
  forms: [
    { name: 'MEDITATION', speedMul: 1.06, damageMul: 1.15, knockMul: 1.1, reach: 1 },
    { name: 'POWER RELEASE', speedMul: 1.12, damageMul: 1.27, knockMul: 1.2, reach: 2 },
    { name: 'FULL POWER', speedMul: 1.18, damageMul: 1.4, knockMul: 1.3, reach: 3 },
    { name: 'FULL POWER BURST', speedMul: 1.24, damageMul: 1.55, knockMul: 1.42, reach: 4 },
  ],
  comboName: 'STRAIGHT PUNCH BARRAGE',
  combo: [
    { windup: 0.08, active: 0.07, recover: 0.14, damage: 22, range: 13, knockX: 70, knockY: -14, stun: 0.17 },
    { windup: 0.09, active: 0.07, recover: 0.15, damage: 25, range: 14, knockX: 80, knockY: -25, stun: 0.19 },
    { windup: 0.11, active: 0.08, recover: 0.18, damage: 32, range: 15, knockX: 105, knockY: -55, stun: 0.25 },
    // (the engine's 4th hit is a kick: low hitbox, 'kick' hits. Jiren draws it as one heavy straight punch: render/JirenPose.ts)
    { windup: 0.16, active: 0.09, recover: 0.3, damage: 48, range: 17, knockX: 250, knockY: -105, stun: 0.44, kick: true, knockdown: true },
  ],
};
