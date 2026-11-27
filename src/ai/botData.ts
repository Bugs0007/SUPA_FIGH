// Bot tuning tables. Balance bot behavior by editing data here, not code in bot.ts.

export type Difficulty = 'easy' | 'normal' | 'hard' | 'expert';

export interface DifficultyDef {
  /** seconds between decisions */
  think: number;
  /** seconds before reacting to a newly seen enemy / incoming projectile */
  reaction: number;
  /** random aim offset (radians, re-rolled per shot) */
  aimError: number;
  /** fire when the aim is within this many radians of the target */
  aimTolerance: number;
  /** chance to dodge a projectile that would hit */
  dodge: number;
  /** throw landing error (px) */
  throwError: number;
  /** chance per decision to use a throwable when it makes sense */
  throwChance: number;
  /** view distance (px) */
  sight: number;
  // ---- close fights (bot.ts: hero moves at every range, blocking, beating a guard, making space)
  /** chance per tick to start a hero move that fits right now */
  heroMove: number;
  /** chance to cancel the recovery of a late combo hit (3rd / finisher) into a hero move, decided once per swing */
  comboCancel: number;
  /** chance to raise the guard against an attack seen coming (decided once per attack) */
  block: number;
  /** seconds between seeing the attack and pressing the guard */
  blockReact: number;
  /** chance to time the guard as a perfect block when the hit's arrival can be predicted */
  parry: number;
  /** hero bots: chance to make space after a close exchange (and to run from a super charging next to them) */
  disengage: number;
  /** chance per tick to grab an enemy guarding in reach (throws beat the guard) */
  guardGrab: number;
  /** Gear Fifth bots: chance to hold the guard up against an incoming shot so it is flung back (decided once per shot) */
  reflect: number;
  /** air launch heroes: chance to launch once two combo punches in a row land (decided once per swing) */
  airLaunch: number;
  /** chance to ask for an air guard when launched (decided once per launch; luck then decides the parry) */
  airGuard: number;
}

export const DIFFICULTIES: Record<Difficulty, DifficultyDef> = {
  easy: {
    think: 0.4, reaction: 0.45, aimError: 0.14, aimTolerance: 0.09, dodge: 0.05, throwError: 45, throwChance: 0.15, sight: 300,
    heroMove: 0.02, comboCancel: 0.1, block: 0.12, blockReact: 0.3, parry: 0, disengage: 0.2, guardGrab: 0.02, reflect: 0.4, airLaunch: 0.25, airGuard: 0.15,
  },
  normal: {
    think: 0.25, reaction: 0.28, aimError: 0.08, aimTolerance: 0.05, dodge: 0.25, throwError: 25, throwChance: 0.3, sight: 380,
    heroMove: 0.05, comboCancel: 0.3, block: 0.35, blockReact: 0.18, parry: 0.1, disengage: 0.4, guardGrab: 0.05, reflect: 0.65, airLaunch: 0.5, airGuard: 0.5,
  },
  hard: {
    think: 0.15, reaction: 0.16, aimError: 0.045, aimTolerance: 0.03, dodge: 0.5, throwError: 12, throwChance: 0.45, sight: 460,
    heroMove: 0.09, comboCancel: 0.55, block: 0.6, blockReact: 0.1, parry: 0.3, disengage: 0.6, guardGrab: 0.1, reflect: 0.85, airLaunch: 0.9, airGuard: 0.8,
  },
  expert: {
    think: 0.1, reaction: 0.08, aimError: 0.02, aimTolerance: 0.018, dodge: 0.8, throwError: 5, throwChance: 0.55, sight: 540,
    heroMove: 0.14, comboCancel: 0.75, block: 0.85, blockReact: 0.05, parry: 0.6, disengage: 0.75, guardGrab: 0.18, reflect: 0.95, airLaunch: 0.97, airGuard: 0.95,
  },
};

/**
 * Close fights, the same for every difficulty (the chances above scale how often each option is taken).
 * Distances in px, times in s.
 */
/**
 * Bot power-up (BLOCK + PUNCH, POWER_UP in sim/data/heroes.ts): used AS SOON AS it is ready. With an enemy within
 * `safeDist` px the bot first makes space with an escape move (once per `spaceWait` s), then powers up at once.
 * A failed try waits `retry` s.
 */
export const BOT_POWER_UP = { safeDist: 120, spaceWait: 4, retry: 1, ultHold: 4 };

/**
 * Bot escapes (bot.ts escape): a hero dashes / blinks away from a tight spot, aiming for ~`gain` px of space.
 * Triggers: `swarmCount`+ enemy shadow clones within `swarmDist`; health lost >= `hitLoss` (share) within `hitWindow` s
 * with an enemy within `hitDist`; health under `lowHp` with an enemy within `lowDist`; back to a wall (`wallDist`)
 * with an enemy within `cornerDist`. Reaction `reactMin`..`reactMax` s; `gap` s before the next escape unless health is
 * under `critical`.
 */
export const BOT_ESCAPE = {
  gain: 300, swarmCount: 2, swarmDist: 90, hitLoss: 0.18, hitWindow: 2.5, hitDist: 140, lowHp: 0.35, lowDist: 110,
  cornerDist: 100, wallDist: 40, reactMin: 0.15, reactMax: 0.4, gap: 4, critical: 0.15, ultAfter: 3,
};

export const BOT_FIGHT = {

  /** comeback bias (bot.ts comeback): a health lead of `comebackRange` (share of full health) is the full effect, which scales the aggression chances by +-`comebackSwing` */
  comebackRange: 0.15,
  comebackSwing: 0.95,
  /** defence scales by 1 -+ this (block, dodge, parry, air guard) */
  comebackGuard: 0.9,

  /** a clone summoner calls no clones while its comeback factor (1 = even, < 1 = ahead) is below this */
  cloneLeadAggr: 0.95,
  /** the finale (bot.ts finaleHold): both heroes at or below this share of full health, or one this low (about to die), fire their long-range ultimates; held until then; no hold after `finaleMaxTime` s */
  finaleHp: 0.85,
  finaleDesperate: 0.12,
  /** the long-range ultimate waits at most this long (s) for the enemy's one to be ready as well */
  finaleFoeWait: 12,
  /** a ready bomb ultimate waits at most this long (s) for the free-for-all duel (bot.ts ultDuel) before it is used in the fight */
  duelHold: 8,
  finaleMaxTime: 110,
  /** the clones of a master whose comeback factor is below this stay back with it */

  cloneHoldAggr: 0.9,


  /** Prefer a recent aggressor; do not chase fragile clones at the expense of their master. */

  retaliationTime: 3,
  retaliationWeight: 2,
  cloneTargetPenalty: 0.8,
  /** Charge Kamehameha outside immediate punching range unless punishing a guard. */
  beamSafeNear: 42,
  /** Prefer Fireball when its blast clears a real cluster, including an incoming clone group. */
  fireballCrowdWeight: 0.75,
  fireballCrowdCap: 3,
  fireballCrowdPointBlank: true,
  /** Crawl backward before replanning when pinned under a low ceiling. */
  crawlEscapeTime: 0.7,
  unreachableLootIgnore: 15,
  /** an enemy this close in front (and about level) can start a combo on us any moment */
  meleeThreat: 34,
  level: 14,
  /** ... when it steps in faster than this (px/s) or is between combo hits; share of `block` used against such
   *  pressure (no attack started yet: the guard is a guess) */
  pressureSpeed: 30,
  pressure: 0.5,
  /** a Rasengan / Chidori aimed at us from this close is worth guarding (farther: it may stop short or be dodged) */
  dashThreat: 200,
  /** the longest guard, then it stays down at least `guardRest` */
  guardMax: 0.8,
  guardRest: 0.35,
  /** keep the guard up this long after the threat is over */
  guardLinger: 0.12,
  /** don't raise the guard with less meter than this (a break is coming): get away instead */
  guardLow: 25,
  /** a guarding enemy this close in front: no punching into it (grab it, use an ability, or wait) */
  guardWait: 44,
  /** a hero standing this close inside an enemy steps back when its Rasengan / Chidori is ready (room to dash) */
  overlap: 7,
  /** "close" for the exchange clock; after `exchange` s close up, maybe make space for `space` s */
  close: 36,
  exchange: [0.5, 1.4] as [number, number],
  space: [0.35, 0.75] as [number, number],
  /** stop backing off once this far away */
  spaceDist: 96,
  /** long-range ultimates (they cross the map, bot.ts ultStep): fired when the enemy is at least `ultMinDist` px away (horizontal) after a `ultReact` s beat */
  ultFarRange: 1000,
  ultMinDist: 250,
  ultReact: [0.03, 0.1] as [number, number],
  /** an enemy Rasengan / Chidori dash toward us: chance to dash back (the orbs clash), its range and height gap (px) */
  dashCounter: 0.9,
  dashCounterRange: 420,
  dashCounterLevel: 70,
  /** after making space: hero-move chance multiplier for `rangedWindow` s */
  rangedBoost: 4,
  rangedWindow: 0.9,
  /** hero-move chance multiplier against a guarding enemy, and with the super ready and an enemy within `close` */
  vsGuard: 3,
  closeSuper: 3,
  /** move weights when several fit: super, ability 1, ability 2 (the super x `vsGuardSuper` on a guard) */
  wSuper: 4,
  wBase: 3,
  wSecond: 2,
  wCombo: 4,
  ultPunish:3,
  ultFleeWeight:.3,
  evadeLookahead:.65,
  evadeHold:.45,
  dashEvadeRise:100,
  dashEvadeMargin:.08,
  vsGuardSuper: 2,
  /** Gear Fifth reflect: raise the guard when a shot is this many seconds away, keep it up this long after the
   *  last one passed; the longest hold, then it stays down at least `reflectRest` */
  reflectLead: 0.22,
  reflectLinger: 0.12,
  reflectMax: 1.2,
  reflectRest: 0.25,
  /** a Luffy bot that can launch (cooldown over) uses a hero move this share as often up close: it punches instead, to land two hits */
  luffyPunchFirst: 0.2,
  /** Goku's Kamehameha is this many times likelier against a Luffy who can bounce it (mid range) */
  vsLuffyBeam: 3,
  /** an ultimate-ready Naruto / Goku bot picks a visible Luffy as its target this often (per think), and fires the ultimate at him this much likelier */
  ultAtLuffy: 0.6, ultAtLuffyWeight: 2.5,
  /** a Luffy bot raises the guard against an incoming ultimate with at least this chance */
  ultReflect: 0.95,
  /** a base-form Naruto / Goku bot picks the chord move (clone slingshot / Vanish Strike) this share as often as a transformed one */
  baseCombo: 0.15,
  /** a Luffy bot puts the guard up when an enemy ultimate aimed at him has this many seconds of its gathering left */
  ultGuardLead: 0.5,

  /** an ultimate-ready Naruto / Goku fires at a visible Luffy at least this far away, per-tick chance */
  ultLuffyMin: 130, ultLuffyTick: 0.2,
  /** with a Luffy in the fight, a bot skips the ultimate duel (shots at each other) this often and fires at Luffy instead */
  duelSkipLuffy: 0.7,


  /** slingshot: per-tick chance to chain while a chain is possible; chance to answer an enemy sling (both x the difficulty skill) */
  slingChainTick: 0.12, slingCounter: 0.92,
  /** Goku: per-tick chance (x heroMove x 6) to start a flurry of blinks; chance to blink out of an enemy ultimate (x reflect skill) */
  blinkFlurry: 0.04, blinkDodge: 0.9,



};

/**
 * Bots dodging charged ranged attacks (bot.ts dodgeCharged) and timing their own (ultTiming / committed). `lead`: start dodging when this
 * many seconds of the charge / flight are left; `reactMul` x the difficulty reaction time; `gap`: seconds between dodge moves.
 * `committedMul` / `freshMul`: weight of firing an ultimate at a committed / fresh enemy (blended by skill); `cluster`: enemies this close
 * together count as committed; `wall`: px from a wall = cornered; `pointBlank`: closer than this the timing rule does not apply.
 */
export const BOT_DODGE = { lead: 1.0, reactMul: 1.2, gap: 0.5, committedMul: 3, freshMul: 0.2, cluster: 130, wall: 60, pointBlank: 60 };

export interface Personality {

  name: string;
  /** desire to close in and fight (0..1) */
  aggression: number;
  /** desire to grab better gear (0..1) */
  greed: number;
  /** how early it flees from danger / heals (0..1) */
  caution: number;
  /** multiplier on preferred engagement distance */
  rangeBias: number;
  /** extra preference for melee weapons */
  meleeLove: number;
  /** multiplier on throwChance */
  throwLove: number;
}

export const PERSONALITIES: Personality[] = [
  { name: 'BRAWLER', aggression: 0.9, greed: 0.4, caution: 0.2, rangeBias: 0.8, meleeLove: 25, throwLove: 0.6 },
  { name: 'GUNNER', aggression: 0.65, greed: 0.7, caution: 0.4, rangeBias: 1, meleeLove: 0, throwLove: 1 },
  { name: 'SNIPER', aggression: 0.4, greed: 0.6, caution: 0.6, rangeBias: 1.5, meleeLove: -10, throwLove: 0.8 },
  { name: 'SCAVENGER', aggression: 0.5, greed: 1, caution: 0.5, rangeBias: 1.1, meleeLove: 5, throwLove: 1 },
  { name: 'MANIAC', aggression: 1, greed: 0.3, caution: 0, rangeBias: 0.9, meleeLove: 10, throwLove: 2 },
];

export type AiKind = 'melee' | 'gun' | 'explosive' | 'throw' | 'gadget' | 'powerup';

export interface WeaponAi {
  /** how much a bot wants it (0..100) */
  value: number;
  /** effective engagement distance band (px) */
  range: [number, number];
  kind: AiKind;
}

const melee = (value: number, reach = 20): WeaponAi => ({ value, range: [0, reach], kind: 'melee' });
const gun = (value: number, min: number, max: number): WeaponAi => ({ value, range: [min, max], kind: 'gun' });

export const WEAPON_AI: Record<string, WeaponAi> = {
  fists: melee(0, 16),
  knife: melee(20),
  machete: melee(30, 22),
  katana: melee(38, 24),
  bat: melee(28, 22),
  pipe: melee(26, 22),
  chair: melee(24, 22),
  sledge: melee(34, 24),
  pistol: gun(35, 0, 420),
  revolver: gun(45, 0, 460),
  uzi: gun(42, 0, 260),
  flaregun: gun(34, 40, 380),
  shotgun: gun(55, 0, 140),
  smg: gun(55, 0, 330),
  rifle: gun(62, 0, 520),
  sniper: gun(60, 90, 900),
  minigun: gun(70, 0, 380),
  flamer: gun(50, 0, 95),
  bazooka: { value: 65, range: [80, 600], kind: 'explosive' },
  grenade: { value: 40, range: [70, 240], kind: 'throw' },
  molotov: { value: 32, range: [60, 220], kind: 'throw' },
  c4: { value: 30, range: [60, 200], kind: 'throw' },
  mine: { value: 22, range: [20, 140], kind: 'throw' },
  medkit: { value: 30, range: [0, 0], kind: 'gadget' },
  jetpack: { value: 12, range: [0, 0], kind: 'gadget' },
  speed: { value: 30, range: [0, 0], kind: 'powerup' },
  strength: { value: 32, range: [0, 0], kind: 'powerup' },
  bullettime: { value: 45, range: [0, 0], kind: 'powerup' },
  // hero power-ups (M9): anyone wants them; the matching hero even more (bot.ts)
  powerorb: { value: 60, range: [0, 0], kind: 'powerup' },
};

export function weaponAi(id: string): WeaponAi {
  return WEAPON_AI[id] ?? { value: 10, range: [0, 300], kind: 'gun' };
}

/** The team combo ultimate (sim/teamUlt.ts): Naruto's bot calls it, his allies' bots just follow. */
export const BOT_TEAM = {
  /** an enemy hero at least this far away (px, horizontal) makes Naruto call his team, with this chance per tick */
  far: 260, chance: 0.2,
  /** the heroes of a team that could answer the call keep their own ultimate for at most this many seconds (so the combo is not stolen) */
  wait: 3,
  /** the leader holds the charge at least `minHold` s and lets go as soon as an enemy ultimate is loading or in flight, else after `hold` s */
  minHold: 0.6, hold: 1.4,
  /** s the volley arrives after the loading enemy ultimate has left its hands (they meet in the air) */
  meetLead: 0.45,
  /** a living Luffy on the team whose ultimate is at most this many seconds from ready: Naruto waits for him (a 2-member combo is rare) */
  luffyWait: 8,
};

/** Goku against several enemies (3 against 1): isolate one, blink out of a cluster, throw the ultimate at a cluster. */
export const BOT_GOKU = {
  /** target score bonus per other enemy within `isolateDist` px of the candidate (negative: avoid crowds) */
  isolatePenalty: 1.4, isolateDist: 150,
  /** chance per tick to blink away when `crowd` or more enemies are within `crowdDist`, and the seconds between two such blinks */
  separate: 0.05, crowd: 2, crowdDist: 95, separateGap: 1.3,
  /** chance per tick to start the ultimate when two enemies are within `clusterDist` of each other and the nearest is at least `clusterMin` away */
  clusterUlt: 0.05, clusterDist: 130, clusterMin: 110,
  /**
   * The signature moment: with both ultimates ready, a fully charged Kamehameha throws the enemy across the map (`launch` in
   * data/heroes.ts), and Goku starts his Spirit Bomb at once while the enemy answers with its own (counterUltimate): the
   * two meet in the ult-clash blast. `launchWeight` = how much the full-charge Kamehameha is preferred (times the normal
   * second-ability weight) while both ultimates are ready; `launchFar` = the enemy is at least this far (px) after the throw;
   * `launchWindow` = seconds after the beam in which the ultimate follows.
   */
  launchWeight: 12, launchFar: 220, launchWindow: 2.2, soon: 1.5,
  /** chance per tick to start the full-charge Kamehameha on purpose when both ultimates are (nearly) ready and an enemy hero is in reach */
  launchStart: 0.6,
  /** Goku keeps the ultimate for this long (s) while an enemy hero with an ultimate nearly ready is within `launchHoldDist` px */
  /** the enemy needs this much free room behind him (px) to be thrown far */
  launchRoom: 440,
  /** target score bonus for Naruto while the throw + team combo moment is possible */
  launchTargetBonus: 14,
  launchHold: 4, launchHoldDist: 520,
};
