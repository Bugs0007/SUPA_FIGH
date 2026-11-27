// Global simulation tunables. Units: px, seconds, radians. y grows downward.

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const TILE = 16;

export const GRAVITY = 1000;
export const MAX_FALL = 540;

/**
 * Crash-through platforms: a fighter in hit-stun (flinch / knockdown) that lands on a one-way platform with at least
 * `minVy` px/s downward speed smashes through it instead of stopping: the platform tiles under him (`halfWidth` tiles
 * either side) break, he keeps `keepVy` of his speed (so a big hit smashes several platforms), takes `damage` and a
 * 'crash' event fires. Broken platforms come back after `regen` s (`regenFast` s on a map's `fastRegenRows`).
 * Normal jumps, drops and falls (state 'normal' / 'dive') never break anything.
 */
export const CRASH = { minVy: 400, keepVy: 0.55, damage: 6, halfWidth: 1, regen: 10, regenFast: 4 };

// Fighter body
export const FIGHTER_W = 10;
export const FIGHTER_H = 22;
export const FIGHTER_CROUCH_H = 14;
export const FIGHTER_ROLL_H = 12;
/** Global health multiplier: base HP, hero HP, form layers, Pokemon and trainer HP. */
export const HEALTH_MULT = 2;
export const MAX_HP = 100 * HEALTH_MULT;

// Shoulder height above the feet (arm/weapon pivot). Must match the art frame metadata.
export const SHOULDER_Y_STAND = 15;
export const SHOULDER_Y_CROUCH = 7;
export const SHOULDER_X = 0;
export const ARM_LONG = 7;
export const ARM_SHORT = 5;

// Movement
export const RUN_SPEED = 118;
export const CRAWL_SPEED = 45;
export const GROUND_ACCEL = 1500;
export const GROUND_DECEL = 1900;
export const AIR_ACCEL = 950;
export const AIR_DECEL = 300;
export const JUMP_VEL = 335;
export const JUMP_CUT = 0.45; // vy multiplier when jump is released early
export const COYOTE_TIME = 0.09;
export const JUMP_BUFFER = 0.11;
export const CLIMB_SPEED = 82;
export const ROLL_SPEED = 200;
export const ROLL_TIME = 0.4;
export const ROLL_IFRAMES = 0.3;
export const DIVE_VX = 230;
export const DIVE_VY = -130;
export const LEDGE_CLIMB_TIME = 0.18;
// Double jump / wall jump / sprint
export const AIR_JUMPS = 1; // extra jumps while airborne (refreshed on landing and by wall jumps)
export const AIR_JUMP_VEL = 300;
export const WALL_JUMP_VX = 190;
export const WALL_JUMP_VY = 320;
export const WALL_JUMP_LOCK = 0.16; // seconds of reduced air control after a wall jump
export const WALL_SLIDE_MAX = 150; // max fall speed while pressing into a wall
export const SPRINT_TAP_WINDOW = 0.25; // double-tap a direction within this window to sprint
export const SPRINT_MUL = 1.45;
export const SPRINT_RAMP = 0.18; // seconds to reach full sprint speed
export const SPRINT_COOLDOWN = 0.35;
// Double-tap Down to drop through a platform: the first press must be a tap (released within HOLD),
// the second press must come within WINDOW of that release. Long crouches never drop you.
export const DROP_TAP_HOLD = 0.25;
export const DROP_TAP_WINDOW = 0.3;

// Aiming
export const AIM_MAX_SPEED = 2.7; // rad/s at full stick
export const AIM_ACCEL = 14; // how fast aim speed ramps (smoothness)
export const AIM_LIMIT = 1.45; // ~83 degrees up/down
export const AIM_MEMORY = 0.45; // re-aiming within this window keeps the previous angle

// Combat
export const HIT_FLINCH = 0.14;
export const KNOCKDOWN_TIME = 0.45;
export const GRAB_RANGE = 14;
export const GRAB_TIME_MAX = 1.6;
export const THROW_SPEED_X = 330;
export const THROW_SPEED_Y = -170;
export const FALL_DAMAGE_SPEED = 470; // vy above this on landing hurts (thrown bodies)

/**
 * Blocking: hold the BLOCK button (its own button, any weapon in hand) to raise a guard at once. Frontal blockable
 * hits deal chip damage, push back a little and drain the guard meter instead of stunning; an empty meter is a
 * guard break. Shadow clones never guard.
 */
export const BLOCK = {
  /** px of tolerance for "from the front" (attacker / hit point slightly behind the centre still counts) */
  frontTol: 2,
  /** chip damage fraction: ordinary hits / hero abilities, supers and explosions */
  chip: 0.15,
  chipHeavy: 0.3,
  /** knockback multiplier of a blocked hit (horizontal only: no vertical pop) */
  pushback: 0.25,
  /** blockstun: base + per point of damage, capped (the guard cannot be dropped meanwhile) */
  stunBase: 0.12,
  stunPerDamage: 0.006,
  stunMax: 0.35,
  /** guard meter */
  max: 100,
  /** meter cost per point of damage: ordinary / heavy (hero abilities, supers, explosions) / kicks */
  cost: 1,
  costHeavy: 1.8,
  costKick: 2,
  /** regeneration per second, once nothing was blocked for regenDelay seconds */
  regen: 25,
  regenDelay: 1,
  /** guard break: flinch seconds and the meter value it refills to */
  breakStun: 1.2,
  breakRefill: 50,
  /** perfect block: window after the guard came up, attacker stagger seconds and reach */
  parryWindow: 0.12,
  /** a perfect block is luck too: the share of guards raised in the parry window that really parry (else a normal block) */
  parryChance: 0.5,
  parryStagger: 0.45,

  parryRange: 40,
  /** horizontal decay (px/s^2) of a guard in the air, and of the pushback slide during blockstun */
  airDecel: 300,
  pushDecel: 600,
  /** the meter flashes red below this */
  low: 30,
} as const;

// Items
export const ITEM_PICKUP_RANGE = 12;
export const CORPSE_FRICTION = 0.86;

// Rounds
export const ROUND_END_CONFIRM = 0.9; // seconds after last kill before the round is decided
export const ROUND_END_TIME = 2.6; // banner time before the next round
export const MATCH_END_TIME = 9; // awards screen
export const LAST_HIT_CREDIT = 6;
// Modes
export const SUDDEN_DEATH_DRAIN_AFTER = 15; // seconds after sudden death starts until HP drains
export const SUDDEN_DEATH_DPS = 2;
export const RESPAWN_PROTECTION = 1.5;
/**
 * FALL DEATH off (a match rule): a fighter that falls out of the map is thrown back in from the top, over an open
 * column near where it fell (falling off the side: the nearest columns inside), instead of dying.
 */
export const THROW_IN = {
  /** HP lost per fall; never takes the fighter below 1 HP. Counts as the last attacker's damage, never as a kill. */
  damage: 10,
  /** seconds of invulnerability after coming back in */
  invuln: 1,
  /** launch: downward speed (px/s), sideways speed toward the middle of the map (px/s) */
  vy: 140,
  vx: 30,
  /** seconds of tumbling (no control) before the fighter can steer again */
  stun: 0.3,
  /** feet this many px above the top of the map when the column is open to the sky */
  above: 4,
  /** a column needs at least this many free tiles above the floor it drops onto (body + a visible drop) */
  minDrop: 3,
  /** solid rows at the top of a column (a roof) skipped to reach the open space under it, at most */
  maxRoof: 8,
} as const;
// Ghosts (Brawl): the dead haunt the living
export const GHOST_DELAY = 1.2; // seconds after death before the ghost rises
export const GHOST_SPEED = 110;
export const GHOST_COOLDOWN = 8; // poltergeist recharge
export const GHOST_RADIUS = 52; // environmental deaths within N seconds credit the last attacker

/** ONE recharge time (s) for every ultimate of every hero (Ash's partner ultimate too). Mean of the old per-hero values. */
export const ULT_COOLDOWN = 16.65;
/** ONE wind-up / hold-charge time (s) before every charged ultimate is released (gathered bombs, the beam supers, Luffy's rise + charge).
 *  Mean of the old per-hero values. Ultimates that fire on the input tick (centered blasts) have no wind-up. */
export const ULT_WINDUP = 1.55;

/**
 * Outnumbered rule (see `underdogMul` in combat.ts): per extra enemy in the biggest rival team, the smaller team deals
 * `deal` (x per extra enemy, added to 1) more damage and takes damage divided by (1 + `take` x extra). Only for uneven teams.
 */
export const UNDERDOG = { on: true, deal: 0.45, take: 0.7 };
