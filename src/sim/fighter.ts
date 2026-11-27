import {
  AIR_JUMP_VEL,
  AIR_JUMPS,
  BLOCK,
  DROP_TAP_HOLD,
  DROP_TAP_WINDOW,
  SPRINT_COOLDOWN,
  SPRINT_MUL,
  SPRINT_RAMP,
  SPRINT_TAP_WINDOW,
  WALL_JUMP_LOCK,
  WALL_JUMP_VX,
  WALL_JUMP_VY,
  WALL_SLIDE_MAX,
  GHOST_COOLDOWN,
  GHOST_DELAY,
  GHOST_RADIUS,
  GHOST_SPEED,
  AIM_ACCEL,
  AIM_LIMIT,
  AIM_MAX_SPEED,
  AIM_MEMORY,
  AIR_ACCEL,
  AIR_DECEL,
  ARM_LONG,
  ARM_SHORT,
  CLIMB_SPEED,
  COYOTE_TIME,
  CRAWL_SPEED,
  DIVE_VX,
  DIVE_VY,
  DT,
  FIGHTER_CROUCH_H,
  FIGHTER_H,
  FIGHTER_ROLL_H,
  FIGHTER_W,
  GRAB_RANGE,
  GRAB_TIME_MAX,
  GRAVITY,
  GROUND_ACCEL,
  GROUND_DECEL,
  ITEM_PICKUP_RANGE,
  JUMP_BUFFER,
  JUMP_CUT,
  JUMP_VEL,
  KNOCKDOWN_TIME,
  LEDGE_CLIMB_TIME,
  HEALTH_MULT,
  MAX_FALL,
  CRASH,
  MAX_HP,
  ROLL_IFRAMES,
  ROLL_SPEED,
  ROLL_TIME,
  RUN_SPEED,
  SHOULDER_X,
  SHOULDER_Y_CROUCH,
  SHOULDER_Y_STAND,
  THROW_SPEED_X,
  THROW_SPEED_Y,
  TILE,
  FALL_DAMAGE_SPEED,
} from './constants';
import { applyHit, hitWasBlocked, killFighter, sameTeam } from './combat';
import {
  AIR_KICK,
  CARRY,
  FISTS,
  GRAB,
  KICK,
  KICK_COOLDOWN,
  SLOT,
  THROW_AIM,
  TOSS,
  weaponDef,
  type MeleeHit,
  type ThrowStats,
  type WeaponDef,
} from './data/weapons';
import { POWER_UP, AIR_LAUNCH, airLaunchOf, type AirFollow,
 airParryChance, LUFFY_ULT, formHpOf, ultCooldown, FORM_COMBO, SLING, BLINK_CHAIN, DRAGON_FIST, bombRange, bombSpeed, bombWindup, CLONE_SLINGSHOT, JET_BAZOOKA, KIRIN, gokuFormComboName, heroDef, heroHasFormCombo, HOLD_FLY, maxLevel, STAMINA, SUPER_WINDOW, superFistFor, type BaseAbility } from './data/heroes';
import { rosterSpecial } from './data/rosterSpecials';
import { beginRosterSpecial, stepRosterSpecial } from './rosterSpecial';
import { eyeForceStep } from './jirenMoves';
import {
  ability,
  baseAbility,
  beamHits,
  beamPower,
  blinkDestination,
  blinkStrike,
  endPower,
  beamNow,
  fireBomb,
  fireJutsu,
  fistShock,
  stretchFist,
  superGuard,
  usesAmaterasu,
  aimUltimate,
  incomingThreat,
  ultimateTarget,
  avatarShotAngle,
  meleeMuls,
  gatlingHit,
  grabProbe,
  gripTarget,
  holdFlies,
  canTakeOff,
  flightStamina,
  pistolHits,
  dashDir,
  rasenganHit,
  rasenganPoint,
  recallClones,
  secondAbility,
  stretchAt,
  summonClones,
  transformed,
  revealForm,
  powerUpReady,
  ultLevel,

  updatePower,
  type Grip,
} from './hero';
import { detonate } from './item';
import { fallKills, outOfWorld, throwIn } from './fall';
import { damageProp, onProp, pushProp, releaseProp, supportOnProps, type Prop } from './prop';
import { conveyorPush, useCannon } from './gimmicks';
import { copyIntent, emptyIntent, type Intent } from './intent';
import { hasHeadroom, moveBody, newMoveResult, onOneWayOnly, segmentAabb, type Body, type MoveResult } from './physics';
import type { World } from './world';
import { canTeamUlt, comboSlot, startTeamUlt, TEAM_ULT } from './teamUlt';
import { createPokemon, createTrainer, POKE_BALL, pokemonSpecies, TRAINER_HP, type PokemonSpecies, type PokemonState, type TrainerState } from './data/pokemon';
import { deployedPartner, selectedPartnerBall, stepPokemon, stepTrainer } from './pokemon';

export type FState =
  | 'normal'
  | 'crouch'
  | 'roll'
  | 'dive'
  | 'climb'
  | 'ledge'
  | 'ledgeClimb'
  | 'melee'
  | 'kick'
  | 'aim'
  | 'flinch'
  | 'knockdown'
  | 'grabbed'
  | 'grabbing'
  | 'special'
  | 'wallwalk'
  | 'block'
  | 'dead';

export interface InvItem {
  id: string;
  ammo: number;
  dur: number;
  /** The partner assigned to this particular Poké Ball. */
  pokemon?: PokemonSpecies;
}

/** Plain data (snapshot-able). All behavior lives in the functions below. */
export interface Fighter extends Body {
  id: number;
  name: string;
  team: number;
  isBot: boolean;
  /** Up is a full jump button (keyboard players) unless Up means something else right now (D50) */
  upJumps: boolean;
  /** Up is held but was used for climbing/aiming/etc.: it doesn't count as jump until released */
  upLatch: boolean;
  /** double-tap Down to drop through platforms: when Down was last pressed / last tapped (released quickly) */
  downPressTime: number;
  downTapTime: number;
  px: number;
  py: number;
  facing: 1 | -1;
  state: FState;
  stateTime: number;
  hp: number;
  /** 100 normally; more for juggernauts / bosses */
  maxHp: number;
  /** knockback taken multiplier (heavies shrug hits off) */
  knockMul: number;
  alive: boolean;
  /** removed from the world (fell off the map) */
  gone: boolean;
  invuln: number;
  flinchTime: number;
  coyote: number;
  jumpBuffer: number;
  jumping: boolean;
  dropTimer: number;
  /** air jumps left (double jump) */
  airJumps: number;
  /** side of the last wall jumped off (-1/1, 0 = none since landing): no climbing one wall forever */
  lastWallSide: number;
  /** reduced air control after a wall jump */
  wallLock: number;
  /** -1/1 while sliding down a wall (render) */
  wallSlide: number;
  /** sprint: direction (0 = not sprinting), time sprinting, double-tap tracking */
  sprintDir: number;
  sprintTime: number;
  sprintCooldown: number;
  lastTapDir: number;
  lastTapTime: number;
  /** flight: -1 / 1 while rushing straight up / down (double-tap Up / Down), double-tap tracking */
  flyRush: number;
  /** flight stamina (Gear Fourth): STAMINA.max when full; drains while flying, refills on the ground */
  stamina: number;
  lastVTapDir: number;
  lastVTapTime: number;
  /** last air jump time (render: flip) */
  airJumpTime: number;
  // aiming
  aimAngle: number;
  aimVel: number;
  aimHeld: boolean;
  aimEndTime: number;
  crouchAim: boolean;
  pendingShot: number;
  lastShotTime: number;
  // inventory
  inv: (InvItem | null)[];
  active: number;
  fireCooldown: number;
  kickCooldown: number;
  // melee
  combo: number;
  comboTimer: number;
  comboQueued: boolean;
  /** combo punches in a row that landed (not blocked) on `comboVictim`: two open the air launch (AIR_LAUNCH) */
  comboHits: number;
  comboVictim: number;
  // air launch combos (AIR_LAUNCH, specialKind 'airLaunch')
  /** seconds left hanging in the air without gravity (a launched fighter being hit, or the hero hitting it) */
  airT: number;
  /** seconds before this hero can launch again */
  airCd: number;
  /** seconds left of an air guard asked for with BLOCK while launched (luck decides if it parries the follow-up) */
  airGuardT: number;
  /** Ultra Instinct (UI_DODGE): seconds until the next dodge roll, seconds all hits are ignored after a dodge, counter time left */
  uiCd: number;
  /** Ichigo's Zangetsu Rush (PUNCH + KICK) cooldown */
  rushCd: number;
  uiDodgeT: number;
  uiCounterT: number;
  /** reversals so far in this air exchange (a launch after a parried follow-up) */
  airChain: number;
  /** a Chidori dash that is the follow-up of an air launch: aimed at `lockOn`, held to full length */
  airLock: boolean;
  /** Sasuke's air combo: this Chidori dash only carries him up to the launched enemy (no damage, the combo goes on) */
  airCarry: boolean;
  /** count of launches this fighter started (tells one sequence from the next) */
  airSeq: number;
  /** air combo hits landed in the current sequence */
  airHits: number;
  swingHit: number[];
  airKick: boolean;
  // grab
  grabTarget: number;
  grabbedBy: number;
  grabTimer: number;
  struggle: number;
  knees: number;
  thrownBy: number;
  thrownTime: number;
  // kill credit
  lastAttacker: number;
  lastWeapon: string;
  lastHitTime: number;
  // ladders / ledges
  ladderX: number;
  ledgeTx: number;
  ledgeTy: number;
  ledgeCooldown: number;
  lcFromX: number;
  lcFromY: number;
  lcToX: number;
  lcToY: number;
  // ragdoll
  rot: number;
  vrot: number;
  speedMul: number;
  // status
  /** seconds of burning left */
  burn: number;
  burnBy: number;
  burnAcc: number;
  burnStyle: 'fire' | 'amaterasu';
  speedBoost: number;
  strengthBoost: number;
  // throwables & gadgets
  /** >= 0: a cooked grenade's fuse in hand */
  cook: number;
  /** seconds attack has been held while aiming a throwable (throw power) */
  throwHold: number;
  /** jetpack firing this tick (render) */
  jetting: boolean;
  swingProps: number[];
  /** id of the prop held overhead (-1 = none) */
  carry: number;
  /** ghost (dead, Brawl): floating position, poltergeist cooldown */
  ghost: boolean;
  gx: number;
  gy: number;
  gvx: number;
  gvy: number;
  ghostCd: number;
  // hero (M9): '' = scrapyard fighter. Transformation state: see sim/hero.ts
  hero: string;
  /** Character art to show. Empty keeps the custom Brawlkai fighter body. */
  skinHero: string;
  /** power state: '' | 'hero' (transformed, see powerLevel) | 'boost' (generic boost from a power orb) */
  power: string;
  /** hero form level shown, 1..N while transformed (D58); 0 while the form is only banked */
  powerLevel: number;
  /**
   * form level banked by a start form or eaten orbs (its form health is already there): the form shows, and
   * powerLevel catches up, when the ultimate next fires (hero.ts revealForm)
   */
  formBank: number;
  /** seconds until the power-up is ready (POWER_UP in data/heroes.ts); it only matters while formBank > powerLevel */
  puCd: number;
  /** seconds left in which the second chord button still counts as pressed together with the first (BLOCK + PUNCH) */
  puWin: number;
  /** after a power-up: BLOCK stays released-until-let-go so the chord does not leave the fighter blocking */
  puLock: boolean;
  /** form health: stacked on top of hp, FORM_HP per level; the form ends at 0 (D61) */
  formHp: number;
  /** flying by holding Up (final forms): ends when Up is released */
  flyHold: boolean;
  powerTime: number;
  powerMax: number;
  /** the power matches the hero (full transformation) vs. the generic boost */
  powerFull: boolean;
  /** special attack cooldown */
  specialCd: number;
  formComboCd: number;
  /** slingshots thrown in this air sequence (0 on the ground), seconds a chain is still allowed after a sling ends in the air, the clash cooldown, a quick (chained / answering) wind-up */
  slingChain: number;
  slingGrace: number;
  slingClashCd: number;
  /** the current sling goes where a held direction pointed (no auto-lock, no orb search) */
  slingDir: boolean;
  /** Luffy ultimate: the player held Up / Down at the start (manual aim), else it auto-targets at the release */
  ultManual: boolean;
  /** the telegraph found a target (its aim point is anchorX / anchorY) */
  ultAimed: boolean;
  slingQuick: boolean;
  /** Goku: blinks in a row, and the seconds left to continue the chain */
  blinkChain: number;
  blinkChainT: number;
  cloneRecallHold: number;
  jetMode: '' | 'kick' | 'sling';
  jetAnchorX:number;
  jetAnchorY:number;
  /** seconds the special has been charged (-1 = not charging) */
  charge: number;
  /** 'special' state sub-kind (powered specials + hero base abilities, D51) */
  /** the enemy an ultimate is locked onto (-1 = none) */
  lockOn: number;
  specialKind: '' | 'ultCharge' | 'powerUp' | 'airLaunch' | 'formCombo' | 'dragonFist' | 'rosterSpecial' | 'cast' | 'rasengan' | 'pistol' | 'rocket' | 'swing' | 'beamCharge' | 'beam' | 'superCharge' | 'superBeam' | 'gatling' | 'bomb' | 'superFist' | 'blink' | 'fireball' | 'teamUlt';
  /** current stretched arm/leg reach in px (render + stretch hitbox), 0 = normal */
  stretchLen: number;
  /** stretched arm angle (0 = straight ahead, negative = up), right-facing local space */
  stretchAngle: number;
  /** Rasengan / Chidori aim, then locked dash direction: facing-local (0 = straight ahead, + = down, ±PI/2 = vertical) */
  dashAngle: number;
  /** base ability (ability 1) cooldown; secondCd = ability 2; specialCd = the super */
  baseCd: number;
  /** charged base abilities (Luffy's arm): charges spent, and seconds until the next one refills */
  baseUsed: number;
  baseRecharge: number;
  /** shadow clones: the master's form level, mirrored every tick for looks only (0 = base) */
  cloneForm: number;
  secondCd: number;
  /** seconds inside the current hero move (gatling pacing) */
  abilT: number;
  /** render: beam half-thickness / giant fist radius while firing (0 = none) */
  beamWidth: number;
  /** a stronger hero projectile is crossing this fighter's beam: px from the beam origin it reaches this tick (-1 = no cut) */
  beamCut: number;
  /** super input buffers: seconds left to press the other ability button */
  btnBuf1: number;
  btnBuf2: number;
  /** hold-Up flight (final forms): flying now, seconds since take-off */
  flying: boolean;
  flyTime: number;
  /** Gum-Gum grapple: anchor point (where the fist caught on), kind of grip, current arm reach (px past the body edge), arm coming back, swing rope length */
  anchorX: number;
  anchorY: number;
  grip: '' | Grip['kind'];
  armReach: number;
  armBack: boolean;
  ropeLen: number;
  /** time (s into the move) the dash / grapple switched to its recovery, 0 = not yet */
  recoverAt: number;
  /** shadow clones (Naruto): id of the fighter this clone belongs to (-1 = a normal fighter) and, for the master, how many clones are out */
  master: number;
  cloneCount: number;
  /** wall walking (Naruto): side (-1/1) of the wall being walked on while state === 'wallwalk' */
  wallDir: number;
  /** blocking (hold BLOCK, BLOCK in constants.ts): guard meter 0..BLOCK.max, seconds until it regenerates */
  guard: number;
  guardWait: number;
  /** seconds the guard is still held up by a blocked hit (blockstun: it cannot be dropped) */
  blockStun: number;
  /** seconds left of the perfect-block (parry) window */
  parryT: number;
  /** this press of BLOCK already raised the guard once (one parry window per press) */
  guardUsed: boolean;
  prev: Intent;
  trainer?: TrainerState;
  pokemon?: PokemonState;
}

export interface FighterSpawn {
  name: string;
  team: number;
  isBot: boolean;
  upJumps: boolean;
  /** hero id (data/heroes.ts), '' or undefined = scrapyard fighter */
  hero?: string;
  /** A Brawlkai fighter can retain its custom body while borrowing a hero move set. */
  abilityHero?: string;
  /**
   * power-up form the hero starts every life with (0 = base, capped at the hero's top form); ignored for non-heroes
   * and clones. Banked: base looks with that form's health, the form shows when the ultimate first fires.
   */
  startForm?: number;
  /** show the start form at once instead of banking it (tools, demos, balance runs - not matches) */
  showForm?: boolean;
  /** shadow clone slot (added by the World): fighter id of the master */
  master?: number;
  pokemon?: PokemonSpecies;
  pokemonTeam?: readonly PokemonSpecies[];
  companion?: PokemonSpecies;
  /** custom start spot (feet, map px) picked in Match Setup; snapped to the floor below, ignored if nothing is there */
  spawnAt?: { x: number; y: number };
}

export function createFighter(id: number, spec: FighterSpawn, x: number, y: number): Fighter {
  const hero = heroDef(spec.hero ?? spec.abilityHero);
  const trainer = spec.hero === 'ash' ? createTrainer(pokemonSpecies(spec.pokemon), spec.startForm, spec.pokemonTeam) : undefined;
  const hp = trainer ? TRAINER_HP : hero ? hero.stats.hp * HEALTH_MULT : MAX_HP;
  const startLevel = hero && hero.id !== 'ash' && spec.master === undefined ? Math.max(0, Math.min(maxLevel(hero.id), Math.floor(spec.startForm ?? 0))) : 0;
  return {
    id,
    trainer,
    pokemon: spec.companion ? createPokemon(spec.companion) : undefined,
    name: spec.name,
    team: spec.team,
    isBot: spec.isBot,
    upJumps: spec.upJumps,
    upLatch: false,
    downPressTime: -10,
    downTapTime: -10,
    x,
    y,
    px: x,
    py: y,
    vx: 0,
    vy: 0,
    w: FIGHTER_W,
    h: FIGHTER_H,
    grounded: false,
    facing: 1,
    state: 'normal',
    stateTime: 0,
    hp,
    maxHp: hp,
    knockMul: 1,
    alive: true,
    gone: false,
    invuln: 0,
    flinchTime: 0,
    coyote: 0,
    jumpBuffer: 0,
    jumping: false,
    dropTimer: 0,
    airJumps: AIR_JUMPS,
    lastWallSide: 0,
    wallLock: 0,
    wallSlide: 0,
    sprintDir: 0,
    sprintTime: 0,
    sprintCooldown: 0,
    lastTapDir: 0,
    lastTapTime: -10,
    flyRush: 0,
    stamina: STAMINA.max,
    lastVTapDir: 0,
    lastVTapTime: -10,
    airJumpTime: -10,
    aimAngle: 0,
    aimVel: 0,
    aimHeld: false,
    aimEndTime: -10,
    crouchAim: false,
    pendingShot: 0,
    lastShotTime: -10,
    inv: trainer ? [null, null, null, null, ...trainer.team.map(member => ({ id: POKE_BALL, pokemon: member.species, ammo: 0, dur: 1 }))]
      : [null, null, null, null, null],
    active: spec.hero === 'ash' ? SLOT.GADGET : SLOT.MELEE,
    fireCooldown: 0,
    kickCooldown: 0,
    combo: 0,
    comboHits: 0,
    comboVictim: -1,
    airT: 0,
    airCd: 0,
    airGuardT: 0,
    uiCd: 0,
    rushCd: 0,
    uiDodgeT: 0,
    uiCounterT: 0,
    airChain: 0,
    airLock: false,
    airCarry: false,
    airSeq: 0,
    airHits: 0,
    comboTimer: 0,
    comboQueued: false,
    swingHit: [],
    airKick: false,
    grabTarget: -1,
    grabbedBy: -1,
    grabTimer: 0,
    struggle: 0,
    knees: 0,
    thrownBy: -1,
    thrownTime: -10,
    lastAttacker: -1,
    lastWeapon: '',
    lastHitTime: -10,
    ladderX: 0,
    ledgeTx: 0,
    ledgeTy: 0,
    ledgeCooldown: 0,
    lcFromX: 0,
    lcFromY: 0,
    lcToX: 0,
    lcToY: 0,
    rot: 0,
    vrot: 0,
    speedMul: 1,
    burn: 0,
    burnBy: -1,
    burnAcc: 0,
    burnStyle: 'fire',
    speedBoost: 0,
    strengthBoost: 0,
    cook: -1,
    throwHold: 0,
    jetting: false,
    swingProps: [],
    carry: -1,
    ghost: false,
    gx: 0,
    gy: 0,
    gvx: 0,
    gvy: 0,
    ghostCd: 0,
    hero: hero ? hero.id : '',
    skinHero: spec.hero ? hero?.id ?? '' : '',
    // a START FORM (Match Setup) is banked: the hero starts in base form with that form's health, and transforms
    // when its ultimate first fires (the same state the orbs would give)
    power: startLevel > 0 ? 'hero' : '',
    powerLevel: spec.showForm ? startLevel : 0,
    formBank: startLevel,
    puCd: startLevel > 0 && !spec.showForm ? POWER_UP.charge : 0,
    puWin: 0,
    puLock: false,
    formHp: startLevel * formHpOf(hero?.id ?? ''),
    flyHold: false,
    powerTime: 0,
    powerMax: 0,
    powerFull: !!spec.showForm && startLevel > 0,

    // every hero's ultimate starts empty and charges from the start of the round
    specialCd: hero ? ultCooldown(hero) : 0,
    charge: -1,
    formComboCd: 0,
    slingChain: 0, slingGrace: 0, slingClashCd: 0, slingDir: false, ultManual: false, ultAimed: false, slingQuick: false, blinkChain: 0, blinkChainT: 0,
    cloneRecallHold: 0,
    jetMode:'',jetAnchorX:0,jetAnchorY:0,
    specialKind: '',
    lockOn: -1,
    stretchLen: 0,
    stretchAngle: 0,
    dashAngle: 0,
    baseCd: 0,
    baseUsed: 0,
    baseRecharge: 0,
    cloneForm: 0,
    secondCd: 0,
    abilT: 0,
    beamWidth: 0,
    beamCut: -1,
    btnBuf1: 0,
    btnBuf2: 0,
    flying: false,
    flyTime: 0,
    anchorX: 0,
    anchorY: 0,
    grip: '',
    armReach: 0,
    armBack: false,
    ropeLen: 0,
    recoverAt: 0,
    master: spec.master ?? -1,
    cloneCount: 0,
    wallDir: 0,
    guard: BLOCK.max,
    guardWait: 0,
    blockStun: 0,
    parryT: 0,
    guardUsed: false,
    prev: emptyIntent(),
  };
}

// ------------------------------------------------------------------ helpers

interface Edges {
  jumpP: boolean;
  attackP: boolean;
  kickP: boolean;
  interactP: boolean;
  cycleP: boolean;
  gadgetP: boolean;
  abilityP: boolean;
  upP: boolean;
  downP: boolean;
  leftP: boolean;
  rightP: boolean;
  anyP: boolean;
}

function edges(i: Intent, p: Intent): Edges {
  const upP = i.moveY < -0.5 && p.moveY >= -0.5;
  const downP = i.moveY > 0.5 && p.moveY <= 0.5;
  const jumpP = i.jump && !p.jump;
  const attackP = i.attack && !p.attack;
  const kickP = i.kick && !p.kick;
  const interactP = i.interact && !p.interact;
  const cycleP = i.cycle && !p.cycle;
  const gadgetP = i.gadget && !p.gadget;
  const abilityP = i.ability && !p.ability;
  const leftP = i.moveX < -0.5 && p.moveX >= -0.5;
  const rightP = i.moveX > 0.5 && p.moveX <= 0.5;
  return {
    jumpP,
    attackP,
    kickP,
    interactP,
    cycleP,
    gadgetP,
    abilityP,
    upP,
    downP,
    leftP,
    rightP,
    anyP: jumpP || attackP || kickP || interactP || upP || downP || leftP || rightP,
  };
}

const axis = (v: number) => (v > 0.25 ? 1 : v < -0.25 ? -1 : 0);
const approach = (v: number, target: number, delta: number) =>
  v < target ? Math.min(v + delta, target) : Math.max(v - delta, target);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export function setState(f: Fighter, s: FState): void {
  f.state = s;
  f.stateTime = 0;
}

export function activeWeapon(f: Fighter): WeaponDef {
  const it = f.inv[f.active];
  return it ? weaponDef(it.id) : FISTS;
}

export function activeItem(f: Fighter): InvItem | null {
  return f.inv[f.active];
}

export function shoulderY(f: Fighter): number {
  const crouched = f.crouchAim || f.state === 'crouch';
  return f.y - (crouched ? SHOULDER_Y_CROUCH : SHOULDER_Y_STAND);
}

/**
 * Gun geometry shared with the renderer. Computed in right-facing local space, then mirrored.
 * Returns shoulder, hand, muzzle (world px) and the bullet direction.
 */
export function gunGeometry(f: Fighter, def: WeaponDef) {
  const crouched = f.crouchAim || f.state === 'crouch';
  const sy = -(crouched ? SHOULDER_Y_CROUCH : SHOULDER_Y_STAND);
  const sx = SHOULDER_X;
  const handL = def.hold === 'pistol' ? ARM_LONG : ARM_SHORT;
  const c = Math.cos(f.aimAngle);
  const s = Math.sin(f.aimAngle);
  const hx = sx + c * handL;
  const hy = sy + s * handL;
  const m = def.muzzle ?? [8, 0];
  const mx = hx + c * m[0] - s * m[1];
  const my = hy + s * m[0] + c * m[1];
  return {
    shoulderX: f.x + f.facing * sx,
    shoulderY: f.y + sy,
    handX: f.x + f.facing * hx,
    handY: f.y + hy,
    muzzleX: f.x + f.facing * mx,
    muzzleY: f.y + my,
    dirX: c * f.facing,
    dirY: s,
  };
}

function restoreHeight(w: World, f: Fighter): void {
  if (hasHeadroom(w.map, f, FIGHTER_H)) {
    f.h = FIGHTER_H;
    if (f.state === 'crouch') setState(f, 'normal');
  } else {
    f.h = FIGHTER_CROUCH_H;
    if (f.grounded) setState(f, 'crouch');
  }
}

// ------------------------------------------------------------------ main update

const moveRes: MoveResult = newMoveResult();

export function updateFighter(w: World, f: Fighter, inp: Intent): void {
  f.px = f.x;
  f.py = f.y;
  if (f.pokemon) {
    stepPokemon(w, f, f.pokemon);
    return;
  }
  if (f.master >= 0 && !f.alive) {
    // a clone slot with nobody in it
    copyIntent(f.prev, inp);
    return;
  }
  if (f.gone && !w.settings.ghosts) return;
  if (!f.alive) {
    if (f.power) endPower(w, f);
    f.flying = false;
    if (!f.gone) updateCorpse(w, f);
    else f.stateTime += DT;
    if (w.settings.ghosts) updateGhost(w, f, inp);
    copyIntent(f.prev, inp);
    return;
  }
  inp = withUpJump(f, inp);
  const e = edges(inp, f.prev);
  const riding = f.trainer?.mounted ?? false;
  if (riding && stepTrainer(w, f, inp, e)) {
    copyIntent(f.prev, inp);
    return;
  }
  const dt = DT;

  f.stateTime += dt;
  if (f.invuln > 0) f.invuln -= dt;
  if (f.fireCooldown > 0) f.fireCooldown -= dt;
  if (f.kickCooldown > 0) f.kickCooldown -= dt;
  if (f.comboTimer > 0) f.comboTimer -= dt;
  if (f.airCd > 0) f.airCd -= dt;
  if (f.airGuardT > 0) f.airGuardT -= dt;
  if (f.uiCd > 0) f.uiCd -= dt;
  if (f.rushCd > 0) f.rushCd -= dt;
  if (f.uiDodgeT > 0) f.uiDodgeT -= dt;
  if (f.uiCounterT > 0) f.uiCounterT -= dt;
  // a launched fighter (in the air, reeling) can ask for an air guard against the follow-up hit
  if (inp.block && !f.prev.block && f.state === 'flinch' && !f.grounded && f.master < 0) f.airGuardT = AIR_LAUNCH.guardWindow;

  if (f.coyote > 0) f.coyote -= dt;
  if (f.jumpBuffer > 0) f.jumpBuffer -= dt;
  if (f.dropTimer > 0) f.dropTimer -= dt;
  if (f.ledgeCooldown > 0) f.ledgeCooldown -= dt;
  if (f.wallLock > 0) f.wallLock -= dt;
  if (f.sprintCooldown > 0) f.sprintCooldown -= dt;
  updateGuard(f, inp, dt);
  f.wallSlide = 0;
  updateSprint(w, f, inp, e, dt);
  doubleTapDrop(w, f, inp, e);
  if (e.jumpP) f.jumpBuffer = JUMP_BUFFER;
  if (f.speedBoost > 0) f.speedBoost -= dt;
  if (f.strengthBoost > 0) f.strengthBoost -= dt;
  f.jetting = false;
  f.stretchLen = 0;
  updatePower(w, f, dt);
  updateBaseAbility(w, f, dt);
  const ab = ability(f);
  f.speedMul = (activeWeapon(f).moveSpeedMul ?? 1) * (f.speedBoost > 0 ? (weaponDef('speed').powerup?.mult ?? 1) : 1);
  f.speedMul *= (ab?.speedMul ?? 1) * (heroDef(f.hero)?.stats.speed ?? 1);
  if (f.state !== 'special') f.charge = -1;
  if (f.state === 'wallwalk' && (e.abilityP || e.kickP)) {
    // using an ability lets go of the wall (facing away from it)
    f.facing = (-f.wallDir || f.facing) as 1 | -1;
    setState(f, 'normal');
  }
  if (f.trainer) {
    if (!riding && stepTrainer(w, f, inp, e)) {
      copyIntent(f.prev, inp);
      return;
    }
    if (f.trainer.active >= 0 && (f.state === 'aim' || f.state === 'melee' || f.state === 'kick')) {
      f.aimHeld = false;
      f.pendingShot = 0;
      setState(f, 'normal');
    }
  } else if (!powerUpChord(w, f, inp, e)) heroButtons(w, f, inp, e);
  if (f.carry >= 0) {
    f.speedMul *= CARRY.speedMul;
    // carrying: every action button throws the prop instead
    if ((e.attackP || e.interactP || e.kickP) && (f.state === 'normal' || f.state === 'crouch')) {
      throwProp(w, f, inp);
      e.attackP = e.interactP = e.kickP = false;
    }
  }
  // holding BLOCK raises the guard as soon as the fighter can act (any weapon in hand)
  if (!inp.block) f.puLock = false;
  if (f.state !== 'block' && inp.block && !f.puLock && readyToGuard(f)) enterBlock(w, f);

  switch (f.state) {
    case 'normal':
      stNormal(w, f, inp, e, dt);
      break;
    case 'crouch':
      stCrouch(w, f, inp, e, dt);
      break;
    case 'roll':
      stRoll(w, f, inp, dt);
      break;
    case 'dive':
      stDive(w, f, dt);
      break;
    case 'climb':
      stClimb(w, f, inp, e, dt);
      break;
    case 'ledge':
      stLedge(w, f, inp, e);
      break;
    case 'ledgeClimb':
      stLedgeClimb(w, f);
      break;
    case 'melee':
      stMelee(w, f, inp, e, dt);
      break;
    case 'kick':
      stKick(w, f, dt);
      break;
    case 'aim':
      stAim(w, f, inp, e, dt);
      break;
    case 'flinch':
      if (f.airT > 0) {
        // held up in the air while an air combo lands (no gravity)
        f.airT -= dt;
        f.vx = approach(f.vx, 0, AIR_DECEL * 3 * dt);
        f.vy = approach(f.vy, 0, 2000 * dt);
        integrate(w, f, dt, false);
      } else {
        f.vx = approach(f.vx, 0, GROUND_DECEL * 0.6 * dt);
        integrate(w, f, dt);
      }
      if (f.stateTime >= f.flinchTime && f.airT <= 0) setState(f, 'normal');
      break;
    case 'knockdown':
      stKnockdown(w, f, dt);
      break;
    case 'grabbing':
      stGrabbing(w, f, inp, e, dt);
      break;
    case 'special':
      stSpecial(w, f, inp, dt);
      break;
    case 'wallwalk':
      stWallWalk(w, f, inp, e, dt);
      break;
    case 'block':
      stBlock(w, f, inp, e, dt);
      break;
    case 'grabbed':
      if (e.anyP) f.struggle++;
      if (f.grabbedBy < 0 || !(w.fighters[f.grabbedBy]?.state === 'grabbing' || w.fighters[f.grabbedBy]?.pokemon?.holding || w.fighters[f.grabbedBy]?.state==='special'&&w.fighters[f.grabbedBy]?.hero==='luffy'&&w.fighters[f.grabbedBy]?.specialKind==='formCombo'&&w.fighters[f.grabbedBy]?.grabTarget===f.id)) {
        f.grabbedBy = -1;
        setState(f, 'normal');
      }
      break;
    case 'dead':
      break;
  }

  if (f.cook >= 0 && f.alive) {
    f.cook -= dt;
    // held it too long, or got knocked out of the throw: the grenade drops at your feet
    if (f.cook <= 0 || f.state !== 'aim' || !f.aimHeld) dropCooked(w, f);
  }

  if (f.alive && !superGuard(f) && outOfWorld(w, f) && !fallKills(w, f)) throwIn(w, f);
  if (f.alive && (f.state === 'normal' || f.state === 'crouch' || f.state === 'roll')) autoPickup(w, f);
  if(f.alive&&f.master<0&&!w.settings.noPickups&&(f.hero==='naruto'||f.hero==='sasuke'||f.hero==='luffy')&&f.state==='special'&&(f.specialKind==='rasengan'||(f.hero==='naruto'||f.hero==='luffy')&&f.specialKind==='formCombo')){
    for(const orb of w.items)if(orb.active&&orb.weaponId==='powerorb'&&!orb.live&&segmentAabb(f.px,f.py-f.h/2,f.x,f.y-f.h/2,orb.x-orb.w/2-f.w/2,orb.y-orb.h-f.h/2,orb.x+orb.w/2+f.w/2,orb.y+f.h/2)>=0)w.pickUp(f,orb,false);
  }
  copyIntent(f.prev, inp);
}

/** Gravity + collision + landing/fall-off bookkeeping. */
function integrate(w: World, f: Fighter, dt: number, gravity = true): MoveResult {
  // levitating: no gravity in any state (punching, aiming, kicking mid-air just hovers)
  if (gravity && !f.flying) f.vy = Math.min(f.vy + GRAVITY * w.gravityAt(f.x, f.y - f.h / 2) * dt, MAX_FALL);
  else if (f.flying && f.state !== 'normal') f.vy = approach(f.vy, 0, 700 * dt);
  const wasGrounded = f.grounded;
  const prevY = f.y;
  const thrown = f.state === 'knockdown' && f.thrownBy >= 0;
  // crash-through platforms (CRASH): a fighter in hit-stun that lands hard on a one-way platform smashes through it
  const crashing = (f.state === 'flinch' || f.state === 'knockdown') && f.vy >= CRASH.minVy;
  let crashRow = -1;
  let crashDamage = 0;
  moveBody(
    w.map,
    f,
    dt,
    {
      ignoreOneWay: f.dropTimer > 0 || f.state === 'climb',
      onOneWay: crashing
        ? (tx, ty, speed) => {
            if (speed < CRASH.minVy) return false;
            if (ty === crashRow) return true; // (the rest of the platform row he is already going through)
            crashRow = ty;
            const tiles = w.crashPlatform(tx, ty);
            if (tiles === 0) return false;
            f.vy *= CRASH.keepVy;
            crashDamage += CRASH.damage;
            w.emit({ t: 'crash', f: f.id, x: f.x, y: ty * TILE, tiles, speed });
            return true;
          }
        : undefined,
      onSolid: thrown
        ? (tx, ty, _axis, speed) => {
            if (Math.abs(speed) > 150 && w.map.def(tx, ty).breakable) {
              w.breakTile(tx, ty);
              return true;
            }
            return false;
          }
        : undefined,
    },
    moveRes,
  );
  if (crashDamage > 0) applyHit(w, f, { damage: crashDamage, kbX: 0, kbY: 0, attacker: -1, weapon: 'crash', kind: 'splat', ignoreInvuln: true });
  if (w.props.length > 0 || w.gimmicks.movers.length > 0) propContacts(w, f, prevY);
  if (f.grounded) conveyorPush(w, f);
  if (f.grounded) {
    f.coyote = COYOTE_TIME;
    f.airJumps = AIR_JUMPS;
    f.lastWallSide = 0;
    if (!wasGrounded) {
      f.jumping = false;
      if (moveRes.impactVy > 90) w.emit({ t: 'land', f: f.id, x: f.x, y: f.y, speed: moveRes.impactVy });
    }
  }
  checkOutOfWorld(w, f);
  return moveRes;
}

/** Stand on props, and shove them when walking into them. */
function propContacts(w: World, f: Fighter, prevY: number): void {
  if (!f.grounded && f.dropTimer <= 0 && f.state !== 'climb' && supportOnProps(w, f, prevY, -1)) {
    moveRes.landed = true;
    moveRes.impactVy = Math.max(moveRes.impactVy, 0);
    return;
  }
  if (f.grounded && f.vy >= 0 && onProp(w, f)) return;
  for (const p of w.props) {
    if (!p.active || (p.def.anchored && !p.released)) continue;
    if (f.y <= p.y - p.h + 2 || f.y - f.h >= p.y) continue;
    const gap = (f.w + p.w) / 2 - Math.abs(p.x - f.x);
    if (gap <= 0) continue;
    const dir = p.x >= f.x ? 1 : -1;
    if (Math.sign(f.vx) === dir) {
      const target = f.vx * 0.7;
      const pv = p.vx * p.def.mass;
      if (Math.abs(pv) < Math.abs(target)) pushProp(p, target - pv, 0);
    }
    const nx = f.x - dir * gap;
    if (!w.map.rectSolid(nx - f.w / 2, f.y - f.h, nx + f.w / 2, f.y)) f.x = nx;
  }
}

function checkOutOfWorld(w: World, f: Fighter): void {
  if (superGuard(f)) return;
  if (!f.alive) return;
  if (outOfWorld(w, f)) {
    // fall death off: thrown back in once its update is over (updateFighter)
    if (!fallKills(w, f)) return;
    killFighter(w, f, { damage: 999, kbX: 0, kbY: 0, attacker: -1, weapon: 'fall', kind: 'fall' });
    f.gone = true;
    return;
  }
  if (w.map.hazardAtPx(f.x, f.y - 3) === 'water') {
    killFighter(w, f, { damage: 999, kbX: 0, kbY: 0, attacker: -1, weapon: 'water', kind: 'water' });
  }
}

// ------------------------------------------------------------------ locomotion states

function doJump(w: World, f: Fighter): void {
  f.vy = -JUMP_VEL;
  f.grounded = false;
  f.coyote = 0;
  f.jumpBuffer = 0;
  f.jumping = true;
  w.emit({ t: 'jump', f: f.id, x: f.x, y: f.y });
}

function dropThrough(f: Fighter): void {
  f.dropTimer = 0.22;
  f.y += 1;
  f.vy = Math.max(f.vy, 40);
  f.grounded = false;
  f.jumpBuffer = 0;
  f.coyote = 0;
}

function onLadder(w: World, f: Fighter): boolean {
  return w.map.ladderAtPx(f.x, f.y - f.h / 2) || w.map.ladderAtPx(f.x, f.y - 2);
}

function ladderBelow(w: World, f: Fighter): boolean {
  return w.map.ladderAtPx(f.x, f.y + 2);
}

function startClimb(w: World, f: Fighter, down: boolean): void {
  setState(f, 'climb');
  f.ladderX = Math.floor(f.x / TILE) * TILE + TILE / 2;
  f.vx = 0;
  f.vy = 0;
  f.jumping = false;
  // the Up press that started the climb must not fire a buffered jump at the ladder top
  f.jumpBuffer = 0;
  f.h = FIGHTER_H;
  if (down) f.y += 3;
}

function horizontalControl(f: Fighter, mx: number, dt: number, speed: number): void {
  if (f.grounded) {
    const accel = mx !== 0 && (Math.sign(mx) === Math.sign(f.vx) || f.vx === 0) ? GROUND_ACCEL : GROUND_DECEL;
    f.vx = approach(f.vx, mx * speed, accel * dt);
  } else {
    f.vx = approach(f.vx, mx * speed, (mx !== 0 ? AIR_ACCEL : AIR_DECEL) * dt);
  }
}

/** Double-tap a direction to sprint; holding it keeps the sprint going. */
function updateSprint(w: World, f: Fighter, inp: Intent, e: Edges, dt: number): void {
  const tap = e.leftP ? -1 : e.rightP ? 1 : 0;
  if (tap !== 0) {
    if (tap === f.lastTapDir && w.time - f.lastTapTime < SPRINT_TAP_WINDOW && f.sprintCooldown <= 0 && f.sprintDir === 0) {
      f.sprintDir = tap;
      f.sprintTime = 0;
      w.emit({ t: 'sprint', f: f.id });
    }
    f.lastTapDir = tap;
    f.lastTapTime = w.time;
  }
  // flying: double-tap Up / Down for a straight vertical rush
  const vTap = e.upP ? -1 : e.downP ? 1 : 0;
  if (vTap !== 0 && f.flying) {
    if (vTap === f.lastVTapDir && w.time - f.lastVTapTime < SPRINT_TAP_WINDOW && f.flyRush === 0) f.flyRush = vTap;
    f.lastVTapDir = vTap;
    f.lastVTapTime = w.time;
  }
  if (f.flyRush !== 0 && (!f.flying || axis(inp.moveY) !== f.flyRush)) f.flyRush = 0;
  if (f.sprintDir !== 0) {
    const still = axis(inp.moveX) === f.sprintDir && (f.state === 'normal' || f.state === 'roll' || f.state === 'dive' || f.state === 'wallwalk');
    if (!still) {
      f.sprintDir = 0;
      f.sprintCooldown = SPRINT_COOLDOWN;
    } else f.sprintTime += dt;
  }
}

const upScratch = emptyIntent();

/**
 * Keyboard players: Up IS the jump button (ground jump, double jump, wall jump, variable height),
 * except while Up means something else: climbing a ladder, aiming (sweeps the angle), grabbing (lob),
 * hanging on a ledge, charging a special. Once Up was used for something else it stays "latched"
 * until released, so letting go of a gun's trigger while holding Up never fires off a jump.
 */
function withUpJump(f: Fighter, inp: Intent): Intent {
  if (!f.upJumps) return inp;
  if (inp.moveY >= -0.5) {
    f.upLatch = false;
    return inp;
  }
  const s = f.state;
  // (flying: Up flies up)
  if (s === 'climb' || s === 'aim' || s === 'grabbing' || s === 'grabbed' || s === 'ledge' || s === 'ledgeClimb' || s === 'special' || s === 'wallwalk' || f.flying) f.upLatch = true;
  if (f.trainer && f.trainer.active >= 0 && selectedPartnerBall(f) && inp.kick) f.upLatch = true;
  // holding Attack with a gun / throwable = aiming: Up sweeps the aim, even on the tick the aim starts
  if (inp.attack) {
    const d = activeWeapon(f);
    if (d.gun || d.throw) f.upLatch = true;
  }
  if (f.upLatch || inp.jump) return inp;
  copyIntent(upScratch, inp).jump = true;
  return upScratch;
}

/** Can the fighter fall through what it's standing on (one-way tiles, props, mover platforms)? */
function canDropThrough(w: World, f: Fighter): boolean {
  if (!f.grounded) return false;
  if (onOneWayOnly(w.map, f)) return true;
  return onProp(w, f) && !w.map.rectSolid(f.x - f.w / 2, f.y, f.x + f.w / 2, f.y + 1);
}

/** Double-tap Down: drop through the platform you're standing on (normal, crouching or rolling). */
function doubleTapDrop(w: World, f: Fighter, inp: Intent, e: Edges): void {
  const down = inp.moveY > 0.5;
  if (!down && f.prev.moveY > 0.5 && w.time - f.downPressTime <= DROP_TAP_HOLD) f.downTapTime = w.time;
  if (!e.downP) return;
  const double = w.time - f.downTapTime <= DROP_TAP_WINDOW;
  f.downPressTime = w.time;
  if (!double || (f.state !== 'normal' && f.state !== 'crouch' && f.state !== 'roll') || !canDropThrough(w, f)) return;
  f.downTapTime = -10;
  if (f.state !== 'normal') setState(f, 'normal');
  dropThrough(f);
  // the press is spent: no dive / crouch from it this tick
  e.downP = false;
  w.emit({ t: 'drop', f: f.id, x: f.x, y: f.y });
}

/** Current sprint multiplier on run speed (ramps up over SPRINT_RAMP). */
export function sprintMul(f: Fighter): number {
  if (f.sprintDir === 0) return 1;
  return 1 + (SPRINT_MUL - 1) * Math.min(1, f.sprintTime / SPRINT_RAMP);
}

/** Which side (-1/1) the fighter is touching a solid wall on, 0 = none. Prefers the pressed side. */
export function wallContact(w: World, f: Fighter, prefer: number): number {
  const t = f.y - f.h + 3;
  const b = f.y - 3;
  const touch = (side: number) => {
    const x = side > 0 ? f.x + f.w / 2 + 1 : f.x - f.w / 2 - 1;
    return w.map.rectSolid(x - 0.5, t, x + 0.5, b);
  };
  if (prefer !== 0 && touch(prefer)) return prefer;
  if (touch(1)) return 1;
  if (touch(-1)) return -1;
  return 0;
}

/** Jump pressed in the air: wall jump if touching a wall (not the same one twice), else double jump. */
function airJump(w: World, f: Fighter, mx: number): boolean {
  const side = wallContact(w, f, mx);
  if (side !== 0 && side !== f.lastWallSide) {
    f.vx = -side * WALL_JUMP_VX;
    f.vy = -WALL_JUMP_VY;
    f.facing = side > 0 ? -1 : 1;
    f.lastWallSide = side;
    f.airJumps = AIR_JUMPS;
    f.wallLock = WALL_JUMP_LOCK;
    f.jumping = true;
    f.jumpBuffer = 0;
    w.emit({ t: 'jump', f: f.id, x: f.x + side * 5, y: f.y - 8, wall: side });
    return true;
  }
  if (f.airJumps > 0) {
    f.airJumps--;
    f.vy = -AIR_JUMP_VEL;
    if (mx !== 0) f.vx = mx * Math.max(Math.abs(f.vx), RUN_SPEED * f.speedMul * 0.9);
    f.jumping = true;
    f.jumpBuffer = 0;
    f.airJumpTime = w.time;
    w.emit({ t: 'jump', f: f.id, x: f.x, y: f.y, air: true });
    return true;
  }
  return false;
}

function stNormal(w: World, f: Fighter, inp: Intent, e: Edges, dt: number): void {
  if (f.h !== FIGHTER_H) restoreHeight(w, f);
  if (f.state !== 'normal') return;
  if (f.flying) {
    stHoldFly(w, f, inp, e, dt);
    return;
  }
  const mx = axis(inp.moveX);
  // flying forms: jump once more after the double jump (all air jumps spent) to take off (D61)
  if (e.jumpP && !f.grounded && f.coyote <= 0 && f.dropTimer <= 0 && f.airJumps <= 0 && canTakeOff(f) && !onLadder(w, f) && wallContact(w, f, mx) === 0) {
    f.flying = true;
    f.flyHold = true;
    f.flyTime = 0;
    f.jumping = false;
    f.jumpBuffer = 0;
    f.vy = Math.min(f.vy, 0) - HOLD_FLY.liftoff;
    w.emit({ t: 'flyStart', f: f.id, x: f.x, y: f.y });
    stHoldFly(w, f, inp, e, dt);
    return;
  }
  const speed = RUN_SPEED * f.speedMul * sprintMul(f);
  if (f.wallLock > 0 && !f.grounded) f.vx = approach(f.vx, mx * speed, AIR_DECEL * dt);
  else horizontalControl(f, mx, dt, speed);
  if (mx !== 0) f.facing = mx > 0 ? 1 : -1;

  // ladders
  if (inp.moveY < -0.5 && !inp.attack && onLadder(w, f)) {
    startClimb(w, f, false);
    return;
  }
  if (f.grounded && inp.moveY > 0.5 && ladderBelow(w, f) && !inp.attack) {
    startClimb(w, f, true);
    return;
  }
  // Naruto: hold toward a wall + Up to walk up it
  if (mx !== 0 && inp.moveY < -0.5 && !inp.attack && f.carry < 0 && f.dropTimer <= 0 && heroDef(f.hero)?.wallWalk && wallContact(w, f, mx) === mx) {
    startWallWalk(w, f, mx);
    return;
  }

  if (f.jumpBuffer > 0 && (f.grounded || f.coyote > 0)) {
    doJump(w, f);
  } else if (e.jumpP && !f.grounded && f.coyote <= 0 && f.dropTimer <= 0) {
    airJump(w, f, mx);
  }
  if (f.jumping && f.vy < 0 && !inp.jump) {
    f.vy *= JUMP_CUT;
    f.jumping = false;
  }
  if (f.vy >= 0) f.jumping = false;

  if (f.grounded) {
    if (e.downP && mx !== 0 && Math.abs(f.vx) > speed * 0.5) {
      startRoll(w, f);
      return;
    }
    if (inp.moveY > 0.5 && !e.jumpP && f.dropTimer <= 0) {
      setState(f, 'crouch');
      f.h = FIGHTER_CROUCH_H;
    }
  } else {
    if (e.downP && mx !== 0 && !onLadder(w, f)) {
      startDive(w, f);
      return;
    }
    if (f.vy > 0 && mx === f.facing && tryLedgeGrab(w, f)) return;
    if (f.vy > WALL_SLIDE_MAX * 0.5 && mx !== 0 && wallContact(w, f, mx) === mx) {
      f.wallSlide = mx;
      f.vy = Math.min(f.vy, WALL_SLIDE_MAX - GRAVITY * w.gravityAt(f.x, f.y - f.h / 2) * dt); // integrate() adds one tick of gravity
    }
    jetpack(w, f, inp, dt);
  }

  if (commonActions(w, f, inp, e)) return;
  integrate(w, f, dt);
}

/** Hold jump in the air (after the jump's rise) to fly. Fuel lives in the item's ammo. */
function jetpack(w: World, f: Fighter, inp: Intent, dt: number): void {
  const jp = f.inv[SLOT.GADGET];
  if (!jp || jp.id !== 'jetpack' || !inp.jump || f.jumping) return;
  f.vy = approach(f.vy, -175, 2300 * dt);
  f.jetting = true;
  jp.ammo -= dt;
  if (jp.ammo <= 0) {
    f.inv[SLOT.GADGET] = null;
    w.emit({ t: 'weaponBreak', f: f.id, weapon: 'jetpack', x: f.x, y: f.y - 12 });
    selectBestSlot(f);
  }
}

// ------------------------------------------------------------------ wall walking (Naruto)

function startWallWalk(w: World, f: Fighter, side: number): void {
  setState(f, 'wallwalk');
  f.wallDir = side;
  f.facing = side > 0 ? 1 : -1;
  f.vx = side * 30;
  f.vy = Math.min(f.vy, 0);
  f.jumping = false;
  f.jumpBuffer = 0;
  f.grounded = false;
  f.coyote = 0;
  f.airJumps = AIR_JUMPS;
  f.sprintCooldown = 0;
  w.emit({ t: 'wallwalk', f: f.id, x: f.x + side * 5, y: f.y - 8, side });
}

/**
 * Chakra feet: stuck to a wall, Up / Down walk along it (double-tap toward the wall first to run),
 * release the direction to fall, Jump kicks off, and the top of the wall hops you over the edge.
 */
function stWallWalk(w: World, f: Fighter, inp: Intent, e: Edges, dt: number): void {
  const side = f.wallDir;
  const mx = axis(inp.moveX);
  const my = axis(inp.moveY);
  f.facing = side > 0 ? 1 : -1;
  f.airJumps = AIR_JUMPS;
  if (e.jumpP) {
    f.lastWallSide = 0;
    setState(f, 'normal');
    airJump(w, f, side);
    integrate(w, f, dt);
    return;
  }
  if (mx !== side || (f.grounded && my >= 0 && f.stateTime > 0.05)) {
    setState(f, 'normal');
    f.vx = 0;
    integrate(w, f, dt);
    return;
  }
  if (wallContact(w, f, side) !== side) {
    if (my < 0) {
      // over the top: a little hop onto whatever the wall ends in
      f.vy = -170;
      f.vx = side * 90;
      f.wallLock = 0.12;
      f.jumping = false;
    }
    setState(f, 'normal');
    integrate(w, f, dt);
    return;
  }
  const speed = RUN_SPEED * f.speedMul * sprintMul(f);
  f.vy = my * speed;
  f.vx = side * 40; // keeps pressing into the wall
  integrate(w, f, dt, false);
  if (f.grounded && my >= 0) f.vy = 0;
  if (commonActions(w, f, inp, e)) return;
}

function stCrouch(w: World, f: Fighter, inp: Intent, e: Edges, dt: number): void {
  f.h = FIGHTER_CROUCH_H;
  const mx = axis(inp.moveX);
  if (mx !== 0) f.facing = mx > 0 ? 1 : -1;
  f.vx = approach(f.vx, mx * CRAWL_SPEED, GROUND_DECEL * dt);

  // jumping from a crouch is a normal jump (dropping through is double-tap Down, D50)
  if (f.jumpBuffer > 0 && f.grounded) {
    if (hasHeadroom(w.map, f, FIGHTER_H)) {
      f.h = FIGHTER_H;
      setState(f, 'normal');
      doJump(w, f);
      integrate(w, f, dt);
      return;
    }
  }
  if ((inp.moveY <= 0.5 || !f.grounded) && hasHeadroom(w.map, f, FIGHTER_H)) {
    f.h = FIGHTER_H;
    setState(f, 'normal');
  }
  if (commonActions(w, f, inp, e)) return;
  integrate(w, f, dt);
}

function startRoll(w: World, f: Fighter): void {
  setState(f, 'roll');
  f.h = FIGHTER_ROLL_H;
  f.vx = f.facing * ROLL_SPEED;
  f.invuln = Math.max(f.invuln, ROLL_IFRAMES);
  w.emit({ t: 'roll', f: f.id });
}

function stRoll(w: World, f: Fighter, inp: Intent, dt: number): void {
  const t = f.stateTime;
  f.h = FIGHTER_ROLL_H;
  f.vx = f.facing * ROLL_SPEED * sprintMul(f) * (1 - (0.35 * t) / ROLL_TIME);
  if (t > 0.15 && f.jumpBuffer > 0 && f.grounded && hasHeadroom(w.map, f, FIGHTER_H)) {
    f.h = FIGHTER_H;
    setState(f, 'normal');
    doJump(w, f);
    integrate(w, f, dt);
    return;
  }
  const res = integrate(w, f, dt);
  if (t >= ROLL_TIME || (!f.grounded && t > 0.12) || res.wallX !== 0) {
    setState(f, inp.moveY > 0.5 && f.grounded ? 'crouch' : 'normal');
    restoreHeight(w, f);
  }
}

function startDive(w: World, f: Fighter): void {
  setState(f, 'dive');
  f.h = FIGHTER_ROLL_H;
  f.vx = f.facing * Math.max(DIVE_VX, Math.abs(f.vx));
  f.vy = Math.min(f.vy, DIVE_VY);
  f.jumping = false;
  w.emit({ t: 'dive', f: f.id });
}

function stDive(w: World, f: Fighter, dt: number): void {
  const res = integrate(w, f, dt);
  if (f.grounded) {
    startRoll(w, f);
    f.vx = f.facing * ROLL_SPEED;
    return;
  }
  if (res.wallX !== 0 || f.stateTime > 1.2) {
    setState(f, 'normal');
    restoreHeight(w, f);
  }
}

function stClimb(w: World, f: Fighter, inp: Intent, e: Edges, dt: number): void {
  f.x = approach(f.x, f.ladderX, 140 * dt);
  const my = Math.abs(inp.moveY) > 0.3 ? inp.moveY : 0;
  const mx = axis(inp.moveX);
  f.vx = 0;
  f.vy = my * CLIMB_SPEED;

  if (e.jumpP) {
    setState(f, 'normal');
    f.vy = -JUMP_VEL * 0.75;
    f.vx = mx * RUN_SPEED;
    f.jumping = true;
    w.emit({ t: 'jump', f: f.id, x: f.x, y: f.y });
    return;
  }
  if (mx !== 0 && my === 0 && Math.abs(inp.moveX) > 0.6) {
    setState(f, 'normal');
    f.vx = mx * RUN_SPEED * 0.6;
    f.facing = mx > 0 ? 1 : -1;
    return;
  }
  if (commonActionsLimited(w, f, e)) return;

  integrate(w, f, dt, false);
  const tx = Math.floor(f.x / TILE);
  const feetInLadder = w.map.isLadder(tx, Math.floor((f.y - 2) / TILE));
  const bodyInLadder = w.map.isLadder(tx, Math.floor((f.y - f.h / 2) / TILE));
  if (my < 0 && !feetInLadder && w.map.isLadder(tx, Math.floor((f.y + 3) / TILE))) {
    // popped out of the top: stand on the ladder top
    f.y = Math.floor((f.y + 3) / TILE) * TILE;
    f.vy = 0;
    f.grounded = true;
    setState(f, 'normal');
    return;
  }
  if (!feetInLadder && !bodyInLadder) {
    setState(f, 'normal');
    return;
  }
  if (my > 0 && moveRes.landed) setState(f, 'normal');
}

function tryLedgeGrab(w: World, f: Fighter): boolean {
  if (f.ledgeCooldown > 0 || f.h !== FIGHTER_H) return false;
  const handX = f.x + f.facing * (f.w / 2 + 2);
  const tx = Math.floor(handX / TILE);
  const handY = f.y - f.h + 3;
  const r0 = Math.floor((handY - 4) / TILE);
  const r1 = Math.floor((handY + 9) / TILE);
  for (let r = r0; r <= r1; r++) {
    const top = r * TILE;
    if (top < handY - 4 || top > handY + 9) continue;
    if (!w.map.isSolid(tx, r) || w.map.isSolid(tx, r - 1)) continue;
    // the fighter's own column must be free at the hang position
    const hangY = top + f.h - 3;
    const hangX = f.facing > 0 ? tx * TILE - f.w / 2 : (tx + 1) * TILE + f.w / 2;
    if (w.map.rectSolid(hangX - f.w / 2, hangY - f.h, hangX + f.w / 2, hangY)) continue;
    setState(f, 'ledge');
    f.x = hangX;
    f.y = hangY;
    f.vx = 0;
    f.vy = 0;
    f.ledgeTx = tx;
    f.ledgeTy = r;
    f.jumping = false;
    w.emit({ t: 'ledge', f: f.id });
    return true;
  }
  return false;
}

function stLedge(w: World, f: Fighter, inp: Intent, e: Edges): void {
  f.vx = 0;
  f.vy = 0;
  f.grounded = false;
  if (!w.map.isSolid(f.ledgeTx, f.ledgeTy)) {
    setState(f, 'normal');
    return;
  }
  const mx = axis(inp.moveX);
  if (e.jumpP || e.upP || (mx === f.facing && f.stateTime > 0.25)) {
    const top = f.ledgeTy * TILE;
    const toX = f.facing > 0 ? f.ledgeTx * TILE + f.w / 2 + 1 : (f.ledgeTx + 1) * TILE - f.w / 2 - 1;
    const probe = { ...f, x: toX, y: top };
    if (hasHeadroom(w.map, probe, FIGHTER_CROUCH_H)) {
      setState(f, 'ledgeClimb');
      f.lcFromX = f.x;
      f.lcFromY = f.y;
      f.lcToX = toX;
      f.lcToY = top;
      return;
    }
    // no room on top: hop up instead
    setState(f, 'normal');
    f.vy = -JUMP_VEL * 0.8;
    f.jumping = true;
    return;
  }
  if (e.downP) {
    setState(f, 'normal');
    f.ledgeCooldown = 0.35;
    return;
  }
  if (mx === -f.facing && e.jumpP === false && f.stateTime > 0.1 && Math.abs(inp.moveX) > 0.6) {
    setState(f, 'normal');
    f.vx = -f.facing * 70;
    f.ledgeCooldown = 0.35;
  }
}

function stLedgeClimb(w: World, f: Fighter): void {
  const t = Math.min(1, f.stateTime / LEDGE_CLIMB_TIME);
  // up first, then over
  const ty = Math.min(1, t * 1.6);
  const txp = Math.max(0, (t - 0.35) / 0.65);
  f.x = f.lcFromX + (f.lcToX - f.lcFromX) * txp;
  f.y = f.lcFromY + (f.lcToY - f.lcFromY) * ty;
  f.vx = 0;
  f.vy = 0;
  if (t >= 1) {
    f.x = f.lcToX;
    f.y = f.lcToY;
    f.grounded = true;
    setState(f, 'normal');
    restoreHeight(w, f);
  }
}

// ------------------------------------------------------------------ actions

function commonActions(w: World, f: Fighter, inp: Intent, e: Edges): boolean {
  if (e.attackP) {
    beginAttack(w, f, inp);
    return true;
  }
  if (e.kickP && f.kickCooldown <= 0) {
    startKick(w, f);
    return true;
  }
  if (e.interactP && interact(w, f)) return f.state !== 'normal' && f.state !== 'crouch';
  if (e.cycleP) cycleWeapon(w, f);
  if (e.gadgetP) quickGadget(w, f);
  return false;
}

/** Gadget button: use the gadget slot without switching to it (medkit). Passive gadgets ignore it. */
function quickGadget(w: World, f: Fighter): void {
  const g = f.inv[SLOT.GADGET];
  if (!g || weaponDef(g.id).gadget?.kind !== 'medkit') return;
  const prev = f.active;
  f.active = SLOT.GADGET;
  useMedkit(w, f);
  if (f.inv[prev] || prev === SLOT.MELEE) f.active = prev;
}

/** On ladders you can only cycle weapons / interact. */
function commonActionsLimited(w: World, f: Fighter, e: Edges): boolean {
  if (e.cycleP) cycleWeapon(w, f);
  if (e.interactP) interact(w, f);
  return false;
}

function beginAttack(w: World, f: Fighter, inp: Intent): void {
  if (f.carry >= 0) return;
  const def = activeWeapon(f);
  if (def.throw) {
    beginThrowable(w, f, def.throw, inp);
    return;
  }
  if (def.gadget?.kind === 'medkit') {
    useMedkit(w, f);
    return;
  }
  if (def.gun) {
    const item = activeItem(f);
    if (!item || item.ammo <= 0) {
      outOfAmmo(w, f);
      return;
    }
    enterAim(w, f, f.state === 'crouch' || (inp.moveY > 0.5 && f.grounded));
  } else {
    startMelee(w, f);
  }
}

function beginThrowable(w: World, f: Fighter, th: ThrowStats, inp: Intent): void {
  const item = activeItem(f)!;
  if (th.remote) {
    const live = w.items.filter((it) => it.active && it.live && it.thrownBy === f.id && it.weaponId === item.id);
    if (live.length > 0) {
      live.forEach((it, i) => (it.fuse = 0.02 + i * 0.06));
      w.emit({ t: 'pin', f: f.id, weapon: item.id });
      if (item.ammo <= 0) {
        f.inv[f.active] = null;
        selectBestSlot(f);
      }
      return;
    }
  }
  if (item.ammo <= 0) {
    f.inv[f.active] = null;
    selectBestSlot(f);
    return;
  }
  enterAim(w, f, f.state === 'crouch' || (inp.moveY > 0.5 && f.grounded));
}

function useMedkit(w: World, f: Fighter): void {
  const item = activeItem(f)!;
  if (f.hp >= f.maxHp) {
    w.emit({ t: 'empty', f: f.id });
    return;
  }
  const amount = Math.min(f.maxHp - f.hp, item.ammo);
  f.hp += amount;
  f.burn = 0;
  f.inv[f.active] = null;
  selectBestSlot(f);
  w.emit({ t: 'heal', f: f.id, amount });
}

/** Initial velocity of a throwable at the fighter's current aim and power. Shared with the arc preview. */
export function throwVelocity(f: Fighter, th: ThrowStats, power: number): { vx: number; vy: number } {
  const sp = th.speed * power;
  return {
    vx: Math.cos(f.aimAngle) * f.facing * sp + f.vx * 0.4,
    vy: Math.sin(f.aimAngle) * sp + Math.min(0, f.vy) * 0.3,
  };
}

export function throwPower(f: Fighter): number {
  return THROW_AIM.minPower + (1 - THROW_AIM.minPower) * Math.min(1, f.throwHold / THROW_AIM.rampTime);
}

/** Where a thrown object leaves the hand. */
export function throwOrigin(f: Fighter): { x: number; y: number } {
  const g = gunGeometry(f, activeWeapon(f));
  return { x: g.handX, y: g.handY + 2 };
}

function spawnLive(w: World, f: Fighter, id: string, x: number, y: number, vx: number, vy: number, fuse: number) {
  const it = w.spawnItem(id, 1, 1, x, y, vx, vy);
  it.live = true;
  it.thrownBy = f.id;
  it.fuse = fuse;
  it.vrot = f.facing * 12;
  it.noPickupTimer = 1e9;
  if (w.map.rectSolid(it.x - it.w / 2, it.y - it.h, it.x + it.w / 2, it.y)) {
    // don't spawn inside a wall: release from the body center instead
    it.x = f.x;
    it.y = f.y - 6;
  }
  return it;
}

function consumeThrowable(f: Fighter, slot: number): void {
  const inv = f.inv[slot];
  if (!inv) return;
  inv.ammo--;
  const th = weaponDef(inv.id).throw;
  if (inv.ammo <= 0 && !th?.remote) {
    f.inv[slot] = null;
    selectBestSlot(f);
  }
}

function throwIt(w: World, f: Fighter): void {
  const def = activeWeapon(f);
  const th = def.throw;
  const item = activeItem(f);
  if (!th || !item || item.ammo <= 0) return;
  const o = throwOrigin(f);
  let { vx, vy } = throwVelocity(f, th, throwPower(f));
  if (th.mine) {
    vx = f.facing * th.speed * 0.5 + f.vx * 0.3;
    vy = -60;
  }
  const fuse = th.cook ? Math.max(0.05, f.cook) : th.fuse > 0 ? th.fuse : -1;
  spawnLive(w, f, def.id, o.x, o.y, vx, vy, fuse);
  f.cook = -1;
  consumeThrowable(f, f.active);
  w.emit({ t: 'throwOut', f: f.id, weapon: def.id });
}

/** A cooked grenade leaves the hand without a throw (fuse ran out, knocked down, died). */
export function dropCooked(w: World, f: Fighter): void {
  const slot = SLOT.THROWABLE;
  const inv = f.inv[slot];
  const fuse = f.cook;
  f.cook = -1;
  if (!inv || inv.ammo <= 0) return;
  const it = spawnLive(w, f, inv.id, f.x + f.facing * 4, f.y - 8, f.vx * 0.5 + f.facing * 30, -80, Math.max(0, fuse));
  consumeThrowable(f, slot);
  if (fuse <= 0) detonate(w, it);
}

/** Transformed heroes replace the fist combo (weapons keep their own). */
function heroCombo(f: Fighter): MeleeHit[] | null {
  if (f.trainer || activeWeapon(f) !== FISTS) return null;
  return heroDef(f.hero)?.combo ?? null;
}

function meleeStats(f: Fighter) {
  const combo = heroCombo(f);
  if (combo) return { combo, durability: Infinity };
  return (activeWeapon(f).melee ?? FISTS.melee)!;
}

/** Weapon id credited for a melee hit (hero combos have their own kill-feed label). */
function meleeWeaponId(f: Fighter): string {
  return heroCombo(f) ? f.hero + ':combo' : activeWeapon(f).id;
}

function startMelee(w: World, f: Fighter): void {
  const m = meleeStats(f);
  const step = f.comboTimer > 0 && f.combo < m.combo.length - 1 ? f.combo + 1 : 0;
  if (f.h !== FIGHTER_H && hasHeadroom(w.map, f, FIGHTER_H)) f.h = FIGHTER_H;
  setState(f, 'melee');
  f.combo = step;
  f.comboQueued = false;
  f.swingHit.length = 0;
  f.swingProps.length = 0;
  const hit = m.combo[step];
  if (f.grounded) f.vx = f.facing * (hit.lunge ?? 40);
  w.emit({ t: 'swing', f: f.id, weapon: meleeWeaponId(f), step });
}

function stMelee(w: World, f: Fighter, inp: Intent, e: Edges, dt: number): void {
  const m = meleeStats(f);
  const hit = m.combo[Math.min(f.combo, m.combo.length - 1)];
  const t = f.stateTime;
  const activeEnd = hit.windup + hit.active;
  const end = activeEnd + hit.recover;
  if (e.attackP && t > hit.windup * 0.5) f.comboQueued = true;
  if (f.grounded) f.vx = approach(f.vx, 0, GROUND_DECEL * 0.5 * dt);
  else f.vx = approach(f.vx, axis(inp.moveX) * RUN_SPEED * 0.6, AIR_ACCEL * 0.4 * dt);

  if (t >= hit.windup && t < activeEnd) {
    if (hit.kick) meleeHitbox(w, f, hit, meleeWeaponId(f), 'kick', 15, 3);
    else meleeHitbox(w, f, hit, meleeWeaponId(f), 'melee', FIGHTER_H - 3, 6);
    if (hit.stretch) f.stretchLen = hit.range;
  }

  const last = f.combo >= m.combo.length - 1;
  if (t >= activeEnd && e.kickP && f.kickCooldown <= 0) {
    startKick(w, f);
    return;
  }
  if (f.comboQueued && !last && t >= activeEnd + hit.recover * 0.35) {
    f.comboTimer = 0.3;
    startMelee(w, f);
    return;
  }
  if (t >= end) {
    f.comboTimer = last ? 0 : 0.3;
    setState(f, 'normal');
    if (f.comboQueued && last) f.comboTimer = 0;
  }
  integrate(w, f, dt);
}

/**
 * Melee hitbox in front of the fighter. yTop/yBot = distance above the feet.
 */
function meleeHitbox(w: World, f: Fighter, hit: MeleeHit, weapon: string, kind: 'melee' | 'kick', yTop: number, yBot: number): void {
  const ab = ability(f);
  const near = f.x + f.facing * (f.w / 2 - 3);
  const far = f.x + f.facing * (f.w / 2 + hit.range + (ab?.reach ?? 0));
  const l = Math.min(near, far);
  const r = Math.max(near, far);
  const t = f.y - yTop;
  const b = f.y - yBot;
  const strength = f.strengthBoost > 0 ? (weaponDef('strength').powerup?.mult ?? 1) : 1;
  const mult = strength * (ab?.damageMul ?? 1);
  const knockMul = (1 + (strength - 1) * 0.5) * (ab?.knockMul ?? 1);
  for (const p of w.props) {
    if (!p.active || f.swingProps.includes(p.id)) continue;
    if (p.x + p.w / 2 < l || p.x - p.w / 2 > r || p.y - p.h > b || p.y < t) continue;
    f.swingProps.push(p.id);
    pushProp(p, f.facing * hit.knockX * 0.8 * knockMul, Math.min(hit.knockY, -60) * 0.6);
    damageProp(w, p, hit.damage * mult, f.id);
  }
  const inSwing = (o: Fighter): boolean => o !== f && !o.gone && !(o.state === 'grabbed' && o.grabbedBy === f.id)
    && o.x + o.w / 2 >= l && o.x - o.w / 2 <= r && o.y - o.h <= b && o.y >= t;
  for (const o of w.fighters) {
    if (f.swingHit.includes(o.id) || !inSwing(o)) continue;
    const primary = o.alive && deployedPartner(w, o);
    f.swingHit.push(o.id);
    if (primary && primary.master !== f.id && (w.settings.friendlyFire || !sameTeam(f, primary))
      && (f.swingHit.includes(primary.id) || primary.invuln <= 0 && inSwing(primary))) continue;
    const connected = applyHit(w, o, {
      damage: hit.damage * mult,
      kbX: f.facing * hit.knockX * knockMul,
      kbY: hit.knockY * knockMul,
      attacker: f.id,
      weapon,
      kind,
      stun: hit.stun,
      knockdown: hit.knockdown,
      x: f.x + f.facing * (f.w / 2 + hit.range * 0.6),
      y: (t + b) / 2,
    });
    if (connected) {
      // two combo punches in a row on the same enemy open the air launch (AIR_LAUNCH)
      if (kind === 'melee' && heroCombo(f) && o.alive && !hitWasBlocked()) {
        f.comboHits = f.combo > 0 && f.comboVictim === o.id ? f.comboHits + 1 : 1;
        f.comboVictim = o.id;
      }
      wearMelee(w, f);
      if (hit.fx || hit.heavy) w.emit({ t: 'heroFx', fx: hit.fx ?? 'ki', heavy: !!hit.heavy, x: f.x + f.facing * (f.w / 2 + hit.range * 0.6), y: (t + b) / 2 });
    }
  }
}

function wearMelee(w: World, f: Fighter): void {
  const it = f.inv[SLOT.MELEE];
  if (!it || f.active !== SLOT.MELEE) return;
  it.dur -= 1;
  if (it.dur <= 0) {
    f.inv[SLOT.MELEE] = null;
    w.emit({ t: 'weaponBreak', f: f.id, weapon: it.id, x: f.x + f.facing * 8, y: f.y - 14 });
  }
}

function startKick(w: World, f: Fighter): void {
  if (f.h !== FIGHTER_H && hasHeadroom(w.map, f, FIGHTER_H)) f.h = FIGHTER_H;
  setState(f, 'kick');
  f.swingHit.length = 0;
  f.swingProps.length = 0;
  f.kickCooldown = KICK_COOLDOWN;
  f.airKick = !f.grounded;
  if (f.airKick) {
    f.vx = f.facing * Math.max(Math.abs(f.vx), 170);
    f.vy = Math.max(f.vy, -40);
  } else {
    f.vx = f.facing * (KICK.lunge ?? 30);
  }
  w.emit({ t: 'kick', f: f.id, air: f.airKick });
}

// ------------------------------------------------------------------ blocking (hold BLOCK, BLOCK in constants.ts)

/** Per tick: guard meter regeneration, blockstun / parry timers, and the end of a BLOCK press. */
function updateGuard(f: Fighter, inp: Intent, dt: number): void {
  if(f.master>=0){
    f.parryT=f.blockStun=0;
    if(f.state==='block'){f.state='normal';f.stateTime=0;}
    return;
  }
  if (f.state !== 'block') {
    f.blockStun = 0;
    f.parryT = 0;
  } else {
    if (f.blockStun > 0) f.blockStun = Math.max(0, f.blockStun - dt);
    if (f.parryT > 0) f.parryT = Math.max(0, f.parryT - dt);
  }
  if (f.guardWait > 0) f.guardWait -= dt;
  else if (f.guard < BLOCK.max) f.guard = Math.min(BLOCK.max, f.guard + BLOCK.regen * dt);
  if (!inp.block) f.guardUsed = false;
}

/**
 * Free to raise the guard: standing / crouching / airborne, aiming (not while cooking a grenade), or in a swing's
 * windup (cancelled) or recovery. Never while carrying something, and never for a shadow clone (they cannot guard).
 */
function readyToGuard(f: Fighter): boolean {
  if (f.carry >= 0 || f.master >= 0) return false;
  if (f.state === 'normal' || f.state === 'crouch') return true;
  if (f.state === 'aim') return f.cook < 0;
  if (f.state === 'melee') {
    const m = meleeStats(f);
    const hit = m.combo[Math.min(f.combo, m.combo.length - 1)];
    // a swing already hitting plays out; one still winding up is cancelled (no hit)
    return f.stateTime < hit.windup || f.stateTime >= hit.windup + hit.active;
  }
  return false;
}

function enterBlock(w: World, f: Fighter): void {
  if (f.state === 'aim') {
    // the aim is dropped (nothing is fired or thrown): the weapon is lowered behind the guard
    f.aimHeld = false;
    f.aimEndTime = w.time;
    f.pendingShot = 0;
    f.crouchAim = false;
  }
  if (f.flying) {
    f.flying = false;
    f.flyHold = false;
    w.emit({ t: 'flyEnd', f: f.id, x: f.x, y: f.y, empty: false });
  }
  setState(f, 'block');
  f.comboQueued = false;
  f.stretchLen = 0;
  f.jumping = false;
  // the first guard of a press opens the perfect-block window
  if (!f.guardUsed) {
    f.guardUsed = true;
    f.parryT = BLOCK.parryWindow;
  }
}

function leaveBlock(w: World, f: Fighter): void {
  setState(f, 'normal');
  f.blockStun = 0;
  f.parryT = 0;
  restoreHeight(w, f);
}

/**
 * Guarding: no walking (left / right only turn around), Down crouches behind the guard, gravity still applies.
 * Letting go of BLOCK drops it at once (unless held in blockstun); PUNCH does nothing meanwhile; jump, kick and
 * interact act as from 'normal' (heroes' ability / ability 2 / super come through heroButtons + canAct).
 */
function stBlock(w: World, f: Fighter, inp: Intent, e: Edges, dt: number): void {
  const stunned = f.blockStun > 0;
  if (!stunned && (!inp.block || f.carry >= 0 || f.master >= 0)) {
    // let go: this tick is already a normal one (a punch pressed as BLOCK is released comes out at once)
    leaveBlock(w, f);
    stNormal(w, f, inp, e, dt);
    return;
  }
  if (!stunned) {
    const mx = axis(inp.moveX);
    if (mx !== 0) f.facing = mx > 0 ? 1 : -1;
    if (f.jumpBuffer > 0 && (f.grounded || f.coyote > 0) && hasHeadroom(w.map, f, FIGHTER_H)) {
      leaveBlock(w, f);
      f.h = FIGHTER_H;
      doJump(w, f);
      integrate(w, f, dt);
      return;
    }
    if (e.jumpP && !f.grounded && f.coyote <= 0 && airJump(w, f, mx)) {
      leaveBlock(w, f);
      integrate(w, f, dt);
      return;
    }
    if (e.kickP && f.kickCooldown <= 0) {
      leaveBlock(w, f);
      startKick(w, f);
      return;
    }
    if (e.interactP) {
      leaveBlock(w, f);
      if (interact(w, f) && f.state !== 'normal' && f.state !== 'crouch') return;
      integrate(w, f, dt);
      return;
    }
    if (e.cycleP) cycleWeapon(w, f);
    if (e.gadgetP) quickGadget(w, f);
  }
  // crouching guard: Down on the ground (stand back up only where there is room)
  if (f.grounded && inp.moveY > 0.5) f.h = FIGHTER_CROUCH_H;
  else if (f.h !== FIGHTER_H && hasHeadroom(w.map, f, FIGHTER_H)) f.h = FIGHTER_H;
  const decel = !f.grounded ? BLOCK.airDecel : stunned ? BLOCK.pushDecel : GROUND_DECEL;
  f.vx = approach(f.vx, 0, decel * dt);
  integrate(w, f, dt);
}

// ------------------------------------------------------------------ hero specials (sim/hero.ts)

// ------------------------------------------------------------------ hero buttons (D51, D58)

/** Can a hero start an ability now? Standing, crouching, climbing, or in a combo hit's recovery. */
function canAct(f: Fighter): boolean {
  if (f.carry >= 0) return false;
  if (f.state === 'normal' || f.state === 'crouch' || f.state === 'climb') return true;
  if (f.state === 'block') return f.blockStun <= 0; // guard-cancel into an ability (not during blockstun)
  if (f.state === 'melee') {
    const m = meleeStats(f);
    const hit = m.combo[Math.min(f.combo, m.combo.length - 1)];
    return f.stateTime >= hit.windup + hit.active;
  }
  return false;
}

/**
 * Heroes: ABILITY = ability 1, KICK = ability 2 (their kick lives in the combo), both together while
 * transformed = the super. While transformed a press waits SUPER_WINDOW for the other button before it
 * fires on its own, so "both at once" doesn't have to be frame-perfect.
 */
function heroButtons(w: World, f: Fighter, inp: Intent, e: Edges): void {
  f.slingGrace = Math.max(0, f.slingGrace - DT);
  f.slingClashCd = Math.max(0, f.slingClashCd - DT);
  f.blinkChainT = Math.max(0, f.blinkChainT - DT);
  if (f.blinkChainT <= 0) f.blinkChain = 0;
  if (f.grounded && !(f.state === 'special' && f.specialKind === 'formCombo')) f.slingChain = 0;
  if (f.carry >= 0) return;
  // Naruto: ULT + BLOCK together calls the team combo (every ally with an ultimate ready joins him)
  if (f.hero === 'naruto' && f.master < 0 && inp.ability && inp.kick && inp.block && (e.abilityP || e.kickP) && canAct(f) && canTeamUlt(w, f)) {
    e.abilityP = e.kickP = e.attackP = false;
    f.btnBuf1 = f.btnBuf2 = 0;
    startTeamUlt(w, f);
    return;
  }
  f.formComboCd = Math.max(0, f.formComboCd - DT);
  const special = rosterSpecial(f.hero);
  const attackAbility = inp.attack && inp.ability && !inp.kick && (e.attackP || e.abilityP);
  const openingPunch = f.state === 'aim' || (f.state === 'melee' && f.stateTime <= SUPER_WINDOW && f.swingHit.length === 0);
  if (special && f.master < 0 && attackAbility) {
    e.attackP = e.abilityP = false;
    f.btnBuf1 = f.btnBuf2 = 0;
    if (f.formComboCd <= 0 && (canAct(f) || openingPunch) && beginMove(w, f, inp, 'rosterSpecial')) {
      beginRosterSpecial(w, f, special);
    }
    return;
  }
  // Ichigo: PUNCH + KICK together = Zangetsu Rush (the old base lunge; the base slot is Shunpo)
  if (f.hero === 'ichigo' && f.master < 0 && inp.attack && inp.kick && !inp.ability && (e.attackP || e.kickP)) {
    const dash = baseAbility(f)?.dash;
    e.attackP = e.kickP = false;
    f.btnBuf1 = f.btnBuf2 = 0;
    if (dash && f.rushCd <= 0 && (canAct(f) || openingPunch) && beginMove(w, f, inp, 'rasengan')) {
      f.rushCd = 2.5;
      f.recoverAt = 0;
      aimDash(f, inp);
      w.emit({ t: 'rasengan', f: f.id, phase: 'form' });
    }
    return;
  }
  if (!f.hero) return;
  if(f.hero==='luffy'&&f.state==='special'&&e.abilityP&&(f.specialKind==='rocket'||f.specialKind==='swing'||f.specialKind==='pistol'&&f.armBack)){
    f.airJumps=AIR_JUMPS;f.jumping=false;f.btnBuf1=f.btnBuf2=0;
    e.abilityP=e.kickP=false;endSpecial(w,f);return;
  }
  if (f.hero === 'naruto' && f.master < 0 && f.cloneCount > 0 && inp.kick && !(f.state==='special'&&f.specialKind==='formCombo')) {
    f.cloneRecallHold += DT;
    if (f.cloneRecallHold >= FORM_COMBO.recallHold) {
      w.emit({ t: 'recall', f: f.id, n: recallClones(w, f) });
      f.cloneCount = 0;
    }
  } else f.cloneRecallHold = 0;
  if (f.state === 'block' && f.blockStun > 0) {
    // held in the guard by a blocked hit: no ability (and no kick) until the blockstun is over
    e.abilityP = e.kickP = false;
    return;
  }
  const a1 = e.abilityP;
  const a2 = e.kickP;
  // two combo punches landed, then the launch button: the air launch combo instead of the ability (AIR_LAUNCH)
  const air = airLaunchOf(f.hero);
  if (air && (air.button === 'second' ? a2 : a1) && airLaunchReady(w, f)) {
    e.abilityP = e.kickP = false;
    f.btnBuf1 = f.btnBuf2 = 0;
    startAirLaunch(w, f, w.fighters[f.comboVictim], 0);
    return;
  }
  const chord = f.hero === 'naruto'
    ? attackAbility || (inp.attack && inp.kick && (e.attackP || a2 || f.btnBuf2 > 0))
    : inp.attack && inp.ability && (e.attackP || a1 || a2 || f.btnBuf1 > 0 || f.btnBuf2 > 0);
  // a slingshot chain: thrown again in mid-air (no cooldown, a quick wind-up), at most SLING.max in one air sequence
  if (chord && slingChainReady(f) && (slingFoe(w, f) || slingDirHeld(f, inp))) {
    e.attackP = e.abilityP = e.kickP = false;
    f.btnBuf1 = f.btnBuf2 = 0;
    startFormCombo(w, f, inp, true);
    return;
  }
  // (the base form has the chord moves too: Naruto's clone slingshot, Goku's Vanish Strike)
  if (heroHasFormCombo(f.hero) && f.master < 0 && chord) {
    e.attackP = e.abilityP = e.kickP = false;
    f.btnBuf1 = f.btnBuf2 = 0;
    if (f.formComboCd <= 0 && (canAct(f) || openingPunch)) startFormCombo(w, f, inp);
    return;
  }
  e.abilityP = false;
  e.kickP = false;
  // no form shown and none banked: no ultimate, single presses go out at once
  if (ultLevel(f) === 0) {
    f.btnBuf1 = f.btnBuf2 = 0;
    if (a1) startBase(w, f, inp);
    if (a2) startSecond(w, f, inp);
    return;
  }
  if (a1) f.btnBuf1 = SUPER_WINDOW;
  if (a2) f.btnBuf2 = SUPER_WINDOW;
  if (f.btnBuf1 > 0 && f.btnBuf2 > 0) {
    f.btnBuf1 = f.btnBuf2 = 0;
    startSuper(w, f, inp);
    return;
  }
  if (f.btnBuf1 > 0 && (f.btnBuf1 -= DT) <= 0) startBase(w, f, inp);
  if (f.btnBuf2 > 0 && (f.btnBuf2 -= DT) <= 0) startSecond(w, f, inp);
}

/** Enter the 'special' state for a hero move (stand up first). False if there's no room. */
function beginMove(w: World, f: Fighter, inp: Intent, kind: Fighter['specialKind']): boolean {
  if (f.h !== FIGHTER_H) {
    if (!hasHeadroom(w.map, f, FIGHTER_H)) return false;
    f.h = FIGHTER_H;
  }
  setState(f, 'special');
  f.specialKind = kind;
  f.swingHit.length = 0;
  f.swingProps.length = 0;
  f.abilT = 0;
  f.stretchLen = 0;
  if (inp.moveX > 0.5) f.facing = 1;
  else if (inp.moveX < -0.5) f.facing = -1;
  return true;
}

/** ABILITY 2 (kick button): Kamehameha (hold to charge), shadow clone rush, gum-gum gatling. */
function startSecond(w: World, f: Fighter, inp: Intent): void {
  const s = secondAbility(f);
  if (!s || f.master >= 0) return; // (shadow clones only know the Rasengan)
  // A nearby clone throws Naruto; holding the button recalls the squad.
  if (s.kind === 'clones' && f.cloneCount > 0) {
    if (canAct(f) && f.formComboCd <= 0 && w.fighters.some(c => c.master === f.id && c.alive && !c.gone && Math.hypot(c.x-f.x,c.y-f.y) <= FORM_COMBO.cloneRange)) startFormCombo(w, f, inp);
    return;
  }
  if (f.secondCd > 0 || !canAct(f)) return;
  if (s.kind === 'beam') {
    if (!beginMove(w, f, inp, 'beamCharge')) return;
    f.charge = 0;
    w.emit({ t: 'chargeStart', f: f.id });
  } else if (s.kind === 'fireball') {
    if (!beginMove(w, f, inp, 'fireball')) return;
    f.charge = 0;
    f.stretchAngle = aimAngle(f, inp);
    f.secondCd = usesAmaterasu(f) ? s.amaterasu?.cooldown ?? s.cooldown : s.cooldown;
    w.emit({ t: 'chargeStart', f: f.id });
    if (usesAmaterasu(f) && !s.amaterasu?.windup) {
      // Amaterasu is instant: the black flames take their targets on the press
      fireJutsu(w, f);
      f.charge = -2;
    }
  } else if (s.kind === 'clones') {
    if (!beginMove(w, f, inp, 'cast')) return;
    if (summonClones(w, f) > 0) f.secondCd = s.cooldown; // (the cooldown only counts down once no clone is left)
  } else {
    if (!beginMove(w, f, inp, 'gatling')) return;
    f.secondCd = s.cooldown;
    w.emit({ t: 'stretch', f: f.id });
  }
}

/** Both abilities while transformed: Tailed Beast Bomb, giant fist, Spirit Bomb. */
function startSuper(w: World, f: Fighter, inp: Intent): void {
  const h = heroDef(f.hero);
  if (!h) return;
  if (f.specialCd > 0 || !canAct(f)) {
    // super still recharging: just do ability 1
    startBase(w, f, inp);
    return;
  }
  const sp = h.super;
  const kind = sp.kind === 'bomb' ? 'bomb' : sp.kind === 'fist' ? 'ultCharge' : 'superCharge';
  if (!beginMove(w, f, inp, kind)) return;
  // a banked form (start form / orbs) shows now: the hero transforms as its ultimate loads
  revealForm(w, f);
  f.specialCd = ultCooldown(h);

  if (sp.kind === 'beam') {
    f.charge = 0;
    f.stretchAngle = aimAngle(f, inp);
  }
  if (sp.kind === 'bomb') f.charge = 0; // Reset the idle sentinel so the charging orb is visible.
  if (sp.kind === 'fist') f.ultManual = !f.isBot && Math.abs(inp.moveY) > 0.5;
  if (sp.kind === 'fist') { f.lockOn = -1; f.ultAimed = false; }
  if (sp.kind === 'fist') f.stretchAngle = inp.moveY < -0.5 ? (sp.fist?.upAngle ?? -0.5) : inp.moveY > 0.5 && !f.grounded ? (sp.fist?.downAngle ?? 0.5) : 0;
  if (sp.kind === 'fist') {
    f.dashAngle = f.stretchAngle;
    w.emit({ t: 'ultCharge', f: f.id, x: f.x, y: f.y - f.h / 2, p: 0, phase: 'start' });
  }
  if (sp.kind === 'bomb') {
    if (sp.bomb?.centered) f.lockOn = -1;
    else aimUltimate(w, f, inp.moveY, sp.bomb?.kind, sp.bomb && f.hero === 'naruto' ? Math.max(550, bombRange(f.hero, sp.bomb, f.powerLevel)) : sp.bomb?.range ?? 550, 0.45);
  }
  w.emit({ t: 'superStart', f: f.id, name: sp.names[Math.max(0, f.powerLevel - 1)] ?? sp.names[0], level: f.powerLevel });
  if (sp.bomb?.centered) {
    f.charge = -2;
    fireBomb(w, f, sp.bomb, f.powerLevel);
  }
}

// ------------------------------------------------------------------ air launch combos (AIR_LAUNCH)

/** Two combo punches in a row just landed on an enemy still in reach, and the launch is off cooldown. */
export function airLaunchReady(w: World, f: Fighter): boolean {
  if (f.master >= 0 || f.airCd > 0 || f.comboHits < AIR_LAUNCH.hits || !airLaunchOf(f.hero)) return false;
  if (f.state !== 'melee' && !(f.state === 'normal' && f.comboTimer > 0)) return false;
  const v = w.fighters[f.comboVictim];
  const range = (airLaunchOf(f.hero) as { range?: number }).range ?? 60;
  return !!v && v.alive && !v.gone && !superGuard(v) && v.state !== 'roll' && Math.hypot(v.x - f.x, v.y - f.y) <= range;

}

/**
 * The launch: the enemy is thrown up (Naruto: a clone's uppercut, Sasuke: Almighty Push) and the hero follows
 * (stAirLaunch). `chain` counts reversals in this exchange (a launch after a parried follow-up).
 */
function startAirLaunch(w: World, f: Fighter, v: Fighter, chain: number): void {
  f.comboHits = 0;
  f.airCd = AIR_LAUNCH.cooldown;
  f.airChain = chain;
  f.airSeq++;
  f.airHits = 0;
  f.airT = 0;
  f.airLock = false;
  f.airCarry = false;
  f.abilT = 0;
  f.flying = false;
  f.facing = v.x >= f.x ? 1 : -1;
  setState(f, 'special');
  f.specialKind = 'airLaunch';
  f.lockOn = v.id;
  f.charge = 0;
  f.swingHit.length = 0;
  f.vx = 0;
  f.vy = Math.min(f.vy, 0);
  // where the enemy was thrown from (the clone's uppercut / the push is drawn there)
  f.anchorX = v.x;
  f.anchorY = v.y;
  const landed = applyHit(w, v, {
    damage: AIR_LAUNCH.damage * meleeMuls(f).dmg, kbX: 0, kbY: 0, attacker: f.id, weapon: f.hero + ':launch', kind: 'melee',
    stun: AIR_LAUNCH.stun, ignoreInvuln: true, x: v.x, y: v.y - v.h / 2,
  });
  if (!landed || hitWasBlocked() || !v.alive) {
    endSpecial(w, f);
    return;
  }
  w.releaseGrab(v);
  v.state = 'flinch';
  v.stateTime = 0;
  v.flinchTime = AIR_LAUNCH.stun;
  v.flying = false;
  v.grounded = false;
  v.airT = 0;
  v.airGuardT = 0;
  v.vx = f.facing * AIR_LAUNCH.driftVx;
  v.vy = AIR_LAUNCH.liftVy;
  w.emit({ t: 'airLaunch', f: f.id, victim: v.id, hero: f.hero, chain, x: v.x, y: v.y });
}

/**
 * The launched enemy's air guard against the follow-up hit: asked for with BLOCK (airGuardT), it parries on luck
 * alone (AIR_LAUNCH.parryChance). A parry turns the tables: the defender launches the attacker (up to maxChain
 * reversals), or (a hero without air launches) just knocks it off. Returns true when the follow-up was parried.
 */
function tryAirParry(w: World, v: Fighter, a: Fighter): boolean {
  if (!v.alive || v.gone || v.airGuardT <= 0) return false;
  v.airGuardT = 0;
  if (!w.rng.chance(airParryChance(a.airChain))) return false;
  w.emit({ t: 'parry', victim: v.id, attacker: a.id, x: (v.x + a.x) / 2, y: v.y - v.h / 2 });
  // the attacker is caught in the air, reeling
  const chain = a.airChain + 1;
  a.specialKind = '';
  a.lockOn = -1;
  a.airLock = false;
  a.airCarry = false;
  a.recoverAt = 0;
  a.stretchLen = 0;
  setState(a, 'flinch');
  a.flinchTime = BLOCK.parryStagger + 0.3;
  a.vx = a.vy = 0;
  a.airT = 0.25;
  setState(v, 'normal');
  v.airT = 0;
  v.flinchTime = 0;
  if (airLaunchOf(v.hero) && chain <= AIR_LAUNCH.maxChain) {
    w.emit({ t: 'airReverse', f: v.id, victim: a.id, x: v.x, y: v.y - v.h / 2 });
    startAirLaunch(w, v, a, chain);
  } else {
    // the exchange is over: both fighters wait out the launch cooldown
    a.airCd = Math.max(a.airCd, AIR_LAUNCH.cooldown);
    v.airCd = Math.max(v.airCd, AIR_LAUNCH.cooldown);
    a.vx = (a.x >= v.x ? 1 : -1) * 260;

    a.vy = 120;
    a.airT = 0;
  }
  return true;
}

/** Aim a dash (Sasuke's follow-up Chidori) at where the target will be when the dash gets there. */
function aimDashAt(f: Fighter, v: Fighter, speed: number): void {
  const tx0 = v.x, ty0 = v.y - v.h / 2;
  const sy = f.y - SHOULDER_Y_STAND + 1;
  const eta = Math.min(0.5, Math.hypot(tx0 - f.x, ty0 - sy) / Math.max(1, speed));
  const tx = tx0 + v.vx * eta;
  const ty = ty0 + v.vy * eta + (v.airT > 0 ? 0 : 0.5 * GRAVITY * eta * eta);
  f.facing = tx >= f.x ? 1 : -1;
  f.dashAngle = Math.atan2(ty - sy, Math.max(1, Math.abs(tx - f.x)));
}

/** The air launch follow-up (Naruto: slingshot + 3-hit air combo; Sasuke: the push, then an aimed Chidori). */
function stAirLaunch(w: World, f: Fighter, dt: number): void {
  const v = f.lockOn >= 0 ? w.fighters[f.lockOn] : null;
  const t = f.stateTime;
  // (a third fighter's hit on the enemy breaks the combo: the enemy is let go and falls on its own)
  if (!v || !v.alive || v.gone || (v.lastAttacker !== f.id && v.lastAttacker >= 0)) {
    if (v && v.alive && !v.gone && v.state === 'flinch') v.airT = 0;
    endSpecial(w, f);
    integrate(w, f, dt);
    return;
  }
  if (f.hero === 'sasuke') {
    const s = AIR_LAUNCH.sasuke;
    if (f.charge === 0 || f.charge === 3) {
      // Almighty Push (the launch, then the second one): hold still, palm out, while the enemy flies up
      f.vx = approach(f.vx, 0, GROUND_DECEL * dt);
      if (!f.grounded) f.vy = Math.min(f.vy, 30);
      integrate(w, f, dt, f.grounded);
      f.abilT += dt;
      if (f.abilT < s.push) return;
      const d = baseAbility(f)?.dash;
      if (!d) return endSpecial(w, f);
      // the Chidori dash, aimed at the enemy: first only a carrier up to them (stRasengan, airCarry), the second time the hit
      f.specialKind = 'rasengan';
      f.stateTime = d.windup;
      f.recoverAt = 0;
      f.abilT = 0;
      f.airLock = true;
      f.airCarry = f.charge === 0;
      f.swingHit.length = 0;
      f.baseCd = Math.max(f.baseCd, baseAbility(f)?.cooldown ?? 0);
      aimDashAt(f, v, d.speed);
      w.emit({ t: 'rasengan', f: f.id, phase: 'dash' });
      return;
    }
    // the 2-hit air combo (charge 2): hanging beside the enemy; then the second launch (charge 3 = its push)
    f.abilT += dt;
    f.vx = f.vy = 0;
    f.x += (v.x - f.facing * 10 - f.x) * Math.min(1, dt * 18);
    f.y += (v.y - f.y) * Math.min(1, dt * 18);
    integrate(w, f, dt, false);
    const k = f.airHits;
    if (k < s.hits.length && f.abilT >= (k + 1) * s.gap) {
      f.airHits++;
      v.airT = Math.max(v.airT, s.gap * 1.5);
      applyHit(w, v, { damage: s.hits[k].damage * meleeMuls(f).dmg, kbX: 0, kbY: 0, attacker: f.id, weapon: 'sasuke:combo', kind: 'melee',
        stun: s.gap * 2 + 0.4, ignoreInvuln: true, x: v.x, y: v.y - v.h / 2 });
      w.emit({ t: 'swing', f: f.id, weapon: 'sasuke:combo', step: k });
    }
    if (f.airHits >= s.hits.length && f.abilT >= s.hits.length * s.gap + 0.1) {
      // the second air launch: thrown up again (still the same exchange, no new chain step), then the push and the Chidori hit
      const landed = applyHit(w, v, { damage: s.relaunchDamage * meleeMuls(f).dmg, kbX: 0, kbY: 0, attacker: f.id, weapon: 'sasuke:launch', kind: 'melee',
        stun: AIR_LAUNCH.stun, ignoreInvuln: true, x: v.x, y: v.y - v.h / 2 });
      if (!landed || !v.alive) return endSpecial(w, f);
      v.state = 'flinch';
      v.stateTime = 0;
      v.flinchTime = AIR_LAUNCH.stun;
      v.grounded = false;
      v.airT = 0;
      v.airGuardT = 0;
      v.vx = f.facing * AIR_LAUNCH.driftVx;
      // (never thrown out of the top of the map: the rise is limited to the room above him)
      const room = Math.max(0, v.y - v.h - 24);
      v.vy = -Math.min(-AIR_LAUNCH.liftVy, Math.sqrt(2 * GRAVITY * room));
      f.charge = 3;
      f.abilT = 0;
      f.airSeq++; // (a new launch for the enemy's air guard)
      w.emit({ t: 'airLaunch', f: f.id, victim: v.id, hero: f.hero, chain: f.airChain, x: v.x, y: v.y });
    }
    return;
  }
  // Naruto / Luffy / Goku: the wind-up, the way up to the enemy (slingshot / arm pull / blink), then the 3-hit air combo
  const n = airLaunchOf(f.hero) as AirFollow;
  if (f.charge === 0) {
    // a clone swings Naruto round / Luffy cocks his arm / Goku's knee follows through (drawn by the renderer)
    f.vx = f.vy = 0;
    integrate(w, f, dt, false);
    if (t >= n.swing) {
      f.charge = 1;
      f.grounded = false;
      w.emit({ t: 'stretch', f: f.id });
    }
    return;
  }
  const cx = v.x - f.facing * 10, cy = v.y;
  if (f.charge === 1 || f.charge === 4) {
    const el = t - n.swing;
    let caught = false;
    if (n.follow === 'blink') {
      // Instant Transmission: a short charge, then he is next to the enemy (charge 4), a beat later the first hit
      f.vx = f.vy = 0;
      f.facing = v.x >= f.x ? 1 : -1;
      integrate(w, f, dt, false);
      if (f.charge === 1 && el >= (n.blink ?? 0)) {
        airBlinkTo(w, f, v);
        f.charge = 4;
        f.abilT = 0;
      } else if (f.charge === 4) {
        f.abilT += dt;
        f.x += (cx - f.x) * Math.min(1, dt * 18);
        f.y += (cy - f.y) * Math.min(1, dt * 18);
        caught = f.abilT >= (n.arrive ?? 0);
      }
    } else {
      // the rubber arm shoots out and latches on, then reels Luffy in / homing on the enemy until the catch (slingshot)
      const dx = cx - f.x, dy = cy - f.y, len = Math.hypot(dx, dy) || 1;
      f.facing = v.x >= f.x ? 1 : -1;
      const latched = n.follow !== 'pull' || el >= (n.latch ?? 0);
      f.vx = latched ? (dx / len) * n.speed : 0;
      f.vy = latched ? (dy / len) * n.speed : 0;
      integrate(w, f, dt, false);
      if (n.follow === 'pull') {
        const sx = f.x + f.facing * 2, sy = f.y - SHOULDER_Y_STAND + 1;
        const ax = v.x - sx, ay = v.y - v.h / 2 - sy;
        f.stretchLen = Math.max(0, Math.hypot(ax, ay) * Math.min(1, el / Math.max(0.01, n.latch ?? 0.01)) - f.w / 2);
        f.stretchAngle = Math.atan2(ay, ax * f.facing);
      }
      caught = Math.hypot(v.x - f.x, v.y - f.y) <= n.reach;
      if (!caught && el > n.chase) endSpecial(w, f);
    }
    if (!caught) return;
    f.stretchLen = 0;
    if (tryAirParry(w, v, f)) return;
    f.charge = 2;
    f.abilT = 0;
    f.airT = n.hang;
    v.airT = n.hang;
    v.vx = v.vy = 0;
    v.flinchTime = Math.max(v.flinchTime - v.stateTime, n.hang + 0.3) + v.stateTime;
    applyHit(w, v, { damage: n.catchDamage * meleeMuls(f).dmg, kbX: 0, kbY: 0, attacker: f.id, weapon: f.hero + ':air', kind: 'melee',
      stun: n.hang + 0.3, ignoreInvuln: true, x: v.x, y: v.y - v.h / 2 });
    w.emit({ t: 'heroFx', fx: 'ki', heavy: true, x: v.x, y: v.y - v.h / 2 });
    return;
  }
  // the air combo: the hero hangs next to the enemy and lands three hits, the last one knocks them away (Goku: down)
  f.abilT += dt;
  f.vx = f.vy = 0;
  f.x += (cx - f.x) * Math.min(1, dt * 18);
  f.y += (cy - f.y) * Math.min(1, dt * 18);
  integrate(w, f, dt, false);
  const k = f.airHits;
  if (k < n.hits.length && f.abilT >= (k + 1) * n.gap) {
    const h = n.hits[k];
    const last = k === n.hits.length - 1;
    f.airHits++;
    v.airT = last ? 0 : Math.max(v.airT, n.gap * 1.5);
    const hx = h.kbX ?? 0, hy = h.kbY ?? 0;
    applyHit(w, v, { damage: h.damage * meleeMuls(f).dmg, kbX: f.facing * hx, kbY: hy, attacker: f.id, weapon: f.hero + ':combo', kind: last ? 'kick' : 'melee',
      stun: last ? 0.5 : n.gap * 2, knockdown: last, ignoreInvuln: true, x: v.x, y: v.y - v.h / 2 });
    w.emit({ t: 'swing', f: f.id, weapon: f.hero + ':combo', step: last ? 3 : k });
  }
  if (f.airHits >= n.hits.length && f.abilT >= n.hits.length * n.gap + 0.18) endSpecial(w, f);
}

/** Goku's Instant Transmission follow-up: appear beside (or above) the launched enemy, on the first free spot. */
function airBlinkTo(w: World, f: Fighter, v: Fighter): void {
  const side = v.x >= f.x ? 1 : -1;
  const spots = [[v.x - side * 12, v.y], [v.x + side * 12, v.y], [v.x, v.y - 12], [v.x - side * 12, v.y - 14]];
  let spot = spots[spots.length - 1];
  for (const s of spots) {
    if (!w.map.rectSolid(s[0] - f.w / 2, s[1] - f.h, s[0] + f.w / 2, s[1])) { spot = s; break; }
  }
  w.emit({ t: 'blink', f: f.id, fromX: f.x, fromY: f.y - 12, toX: spot[0], toY: spot[1] - 12 });
  f.x = f.px = spot[0];
  f.y = f.py = spot[1];
  f.facing = v.x >= f.x ? 1 : -1;
}

/** A player (not a bot) holds a direction with the movement controls: the slingshot goes that way instead of locking on. */
export function slingDirHeld(f: Fighter, inp: Intent): boolean {
  return !f.isBot && (f.hero === 'naruto' || f.hero === 'luffy') && (Math.abs(inp.moveX) > 0.5 || Math.abs(inp.moveY) > 0.5);
}

/** Naruto / Luffy in the flight of a slingshot (the wind-up is over, he is not the one grabbing). */
export function slingFlying(o: Fighter): boolean {
  return (o.hero === 'naruto' || o.hero === 'luffy') && o.master < 0 && o.state === 'special' && o.specialKind === 'formCombo' && o.jetMode !== 'kick' && o.charge === 1;
}

/** Another hero is winding up or flying a slingshot close by: a sling answering it is a quick one. */
export function rivalSling(w: World, f: Fighter): Fighter | null {
  for (const o of w.fighters) {
    if (o === f || !o.alive || o.gone || sameTeam(f, o) || (o.hero !== 'naruto' && o.hero !== 'luffy') || o.master >= 0) continue;
    if (o.state !== 'special' || o.specialKind !== 'formCombo' || o.jetMode === 'kick') continue;
    if (Math.hypot(o.x - f.x, o.y - f.y) <= SLING.counterRange && w.map.clearShot(f.x, f.y - f.h / 2, o.x, o.y - o.h / 2)) return o;
  }
  return null;
}

/** May this hero throw himself again right now (in the flight of a sling, or just after one ended in the air)? */
export function slingChainReady(f: Fighter): boolean {
  if (f.master >= 0 || (f.hero !== 'naruto' && f.hero !== 'luffy')) return false;
  if (f.slingChain < 1 || f.slingChain >= SLING.max || f.grounded) return false;
  if (f.state === 'special' && f.specialKind === 'formCombo') {
    const wu = f.hero === 'naruto' ? CLONE_SLINGSHOT.windup : JET_BAZOOKA.windup;
    return f.jetMode !== 'kick' && f.charge === 1 && f.stateTime >= (f.slingQuick ? SLING.quickWindup : wu) + SLING.minFlight;
  }
  return f.state === 'normal' && f.slingGrace > 0;
}

/** A visible enemy hero (not a clone) in the reach of the sling. */
export function slingFoe(w: World, f: Fighter): Fighter | null {
  const range = f.hero === 'luffy' ? JET_BAZOOKA.targetRange : FORM_COMBO.range;
  let best: Fighter | null = null;
  let bd = range;
  for (const o of w.fighters) {
    if (!o.alive || o.gone || o === f || sameTeam(f, o) || o.master === f.id || o.master >= 0) continue;
    const d = Math.hypot(o.x - f.x, o.y - f.y);
    if (d < bd && d > 24 && w.map.clearShot(f.x, f.y - f.h / 2, o.x, o.y - o.h / 2)) { bd = d; best = o; }
  }
  return best;
}

/** Two slingers met in the air: both bounce apart (up and away), ready to sling again (the chain count goes on). */
function slingClash(w: World, a: Fighter, b: Fighter): void {
  const dx = a.x - b.x;
  const len = Math.hypot(dx, a.y - b.y);
  const nx = Math.abs(dx) > 1 ? Math.sign(dx) : a.id < b.id ? -1 : 1;
  const n = Math.max(a.slingChain, b.slingChain);
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - 10;
  for (const [s, o, sgn] of [[a, b, 1], [b, a, -1]] as const) {
    endSpecial(w, s);
    s.slingGrace = SLING.grace;
    s.slingClashCd = SLING.clashCd;
    s.facing = o.x >= s.x ? 1 : -1;
    s.vx = sgn * nx * SLING.bounce;
    s.vy = -SLING.bounceUp;
    s.grounded = false;
    s.invuln = Math.max(s.invuln, 0.1);
  }
  void len;
  w.emit({ t: 'slingClash', a: a.id, b: b.id, x: mx, y: my, n });
}

/** Called each tick of a flying sling: meets another flying sling close by. True when they clashed. */
function slingClashCheck(w: World, f: Fighter): boolean {
  if (!slingFlying(f) || f.slingClashCd > 0) return false;
  for (const o of w.fighters) {
    if (o === f || !o.alive || o.gone || sameTeam(f, o) || !slingFlying(o) || o.slingClashCd > 0) continue;
    if (Math.hypot(o.x - f.x, o.y - f.y) <= SLING.clashRadius) {
      slingClash(w, f, o);
      return true;
    }
  }
  return false;
}

function startFormCombo(w: World, f: Fighter, inp: Intent, chain = false): void {
  const dragonFist = f.hero === 'goku' && f.powerLevel === DRAGON_FIST.level;
  if (!beginMove(w, f, inp, dragonFist ? 'dragonFist' : 'formCombo')) return;
  f.formComboCd=FORM_COMBO.cooldown;
  f.charge=0;
  f.lockOn=-1;
  const slinger = f.hero === 'naruto' || f.hero === 'luffy';
  const rival = slinger && !chain ? rivalSling(w, f) : null;
  const counter = !!rival;
  f.slingQuick = chain || counter;
  // (both slingers are quick when one answers the other: they fly at the same time and can meet)
  if (rival && rival.charge === 0) rival.slingQuick = true;

  if (slinger) f.slingChain = chain ? f.slingChain + 1 : 1;
  if (chain) w.emit({ t: 'slingChain', f: f.id, x: f.x, y: f.y - f.h / 2, n: f.slingChain });
  let nearest = f.hero === 'luffy' ? JET_BAZOOKA.targetRange : dragonFist ? DRAGON_FIST.range : FORM_COMBO.range;
  for(const o of w.fighters){
    if(!o.alive||o.gone||o===f||sameTeam(f,o)||o.master===f.id)continue;
    const dist=Math.hypot(o.x-f.x,o.y-f.y);
    if(dist<nearest&&w.map.clearShot(f.x,f.y-f.h/2,o.x,o.y-o.h/2)){nearest=dist;f.lockOn=o.id;}
  }
  f.slingDir = slingDirHeld(f, inp);
  // (Luffy with an enemy in grab range keeps the grab-kick; Up with a power orb in reach keeps the orb pull)
  if (f.slingDir && f.hero === 'luffy' && f.lockOn >= 0 && nearest <= JET_BAZOOKA.closeRange) f.slingDir = false;
  if (f.slingDir && inp.moveY < -0.5 && Math.abs(inp.moveX) <= 0.5 && w.items.some((i) => i.active && i.weaponId === 'powerorb' && Math.hypot(i.x - f.x, i.y - f.y) <= FORM_COMBO.range)) f.slingDir = false;
  if (f.slingDir) f.lockOn = -1; // (a held direction: no auto-lock)
  const target=f.lockOn>=0?w.fighters[f.lockOn]:null;
  f.anchorX=target?.x??f.x+f.facing*160;
  f.anchorY=target?.y??(dragonFist ? f.y : f.y-20);
  if (f.slingDir) {
    const dl = Math.hypot(inp.moveX, inp.moveY) || 1;
    const R = f.hero === 'luffy' ? JET_BAZOOKA.anchorRange + 120 : 320;
    f.anchorX = f.x + (inp.moveX / dl) * R;
    f.anchorY = f.y - 12 + (inp.moveY / dl) * R;
    if (Math.abs(inp.moveX) > 0.5) f.facing = inp.moveX > 0 ? 1 : -1;
  }
  if(f.hero==='naruto'){
    if(f.cloneCount===0)summonClones(w,f);
    // Up selects an orb for traversal; otherwise prefer the enemy, then the nearest orb.
    let orbDist=f.slingDir?0:target&&inp.moveY>=-.5?0:FORM_COMBO.range;
    for(const item of w.items)if(item.active&&item.weaponId==='powerorb'){
      const dist=Math.hypot(item.x-f.x,item.y-f.y);
      if(dist<orbDist){orbDist=dist;f.anchorX=item.x;f.anchorY=item.y;f.lockOn=-1;}
    }
  }
  if(f.anchorX!==f.x)f.facing=f.anchorX>f.x?1:-1;
  if(f.hero==='luffy'){
    f.jetMode='sling';
    f.stretchAngle=Math.abs(inp.moveY)>.5?Math.atan2(inp.moveY,Math.abs(inp.moveX)):0;
    if(target&&nearest<=JET_BAZOOKA.closeRange&&target.invuln<=0&&!superGuard(target)&&target.state!=='roll'){
      startGrab(w,f,target);setState(f,'special');f.specialKind='formCombo';f.jetMode='kick';
    }else{
      if(!f.slingDir)for(const orb of w.items)if(orb.active&&orb.weaponId==='powerorb'){
        const distance=Math.hypot(orb.x-f.x,orb.y-f.y);
        if(distance<nearest){nearest=distance;f.anchorX=orb.x;f.anchorY=orb.y;f.lockOn=-1;}
      }
      let grip:Grip|null=null;
      for(let i=0;i<16;i++){
        const found=grabProbe(w,f,-Math.PI+i*Math.PI/8,JET_BAZOOKA.anchorRange);
        if(found&&(!grip||found.len<grip.len))grip=found;
      }
      if((f.slingQuick&&target||f.slingDir)&&!grip){
        // a chained / answering sling in mid-air: the arm stretches back behind him (no wall needed)
        grip={x:f.x-f.facing*60,y:f.y-12,len:60} as unknown as Grip;
      }
      if(!grip||(!target&&!f.slingDir&&nearest===JET_BAZOOKA.targetRange)){
        f.formComboCd=0;endSpecial(w,f);return;
      }
      f.jetAnchorX=grip.x;f.jetAnchorY=grip.y;

      if(f.anchorX!==f.x)f.facing=f.anchorX>f.x?1:-1;
    }
  }
  w.emit({t:'superStart',f:f.id,name: f.hero==='sasuke'?'KIRIN':f.hero==='naruto'?'CLONE SLINGSHOT':f.hero==='luffy'?'JET BAZOOKA':gokuFormComboName(f.powerLevel),level:f.powerLevel});
}

function stDragonFist(w: World, f: Fighter, dt: number): void {
  const move = DRAGON_FIST;
  const time = f.stateTime;
  if (time < move.windup) {
    f.vx = f.vy = 0;
    integrate(w, f, dt, false);
    return;
  }
  if (f.charge === 0) {
    f.charge = 1;
    const target = w.fighters[f.lockOn];
    if (target?.alive && !target.gone) {
      f.anchorX = target.x;
      f.anchorY = target.y;
    }
    const dx = f.anchorX - f.x;
    if (dx !== 0) f.facing = dx > 0 ? 1 : -1;
    f.stretchAngle = Math.atan2(f.anchorY - f.y, Math.max(1, Math.abs(dx)));
  }
  if (f.charge === 1 && time < move.windup + move.active) {
    const dirX = Math.cos(f.stretchAngle) * f.facing;
    const dirY = Math.sin(f.stretchAngle);
    f.vx = dirX * move.speed;
    f.vy = dirY * move.speed;
    const contact = integrate(w, f, dt, false);
    const x = f.x + dirX * move.reach;
    const y = f.y - f.h / 2 + dirY * move.reach;
    const victim = w.fighters.find(o => o !== f && o.alive && !o.gone && o.invuln <= 0 && !sameTeam(f, o) && o.master !== f.id
      && (o.x - f.x) * f.facing >= -4 && Math.hypot(o.x - x, o.y - o.h / 2 - y) <= move.radius
      && w.map.clearShot(f.x, f.y - f.h / 2, o.x, o.y - o.h / 2));
    if (victim) {
      const m = meleeMuls(f);
      applyHit(w, victim, { damage: FORM_COMBO.damage * m.dmg, kbX: dirX * 300, kbY: -140 + dirY * 100,
        attacker: f.id, weapon: 'goku:dragonFist', kind: 'melee', stun: 0.3, x: victim.x, y: victim.y - victim.h / 2 });
    }
    if (victim || contact.wallX || contact.ceil) {
      f.charge = 2;
      f.vx *= 0.15;
      f.vy *= 0.15;
    }
  } else {
    if (f.charge === 1) {
      f.charge = 2;
      f.vx *= 0.15;
      f.vy *= 0.15;
    }
    holdStill(f, dt);
    integrate(w, f, dt);
  }
  if (time >= move.duration) endSpecial(w, f);
}

function stJetBazooka(w:World,f:Fighter,inp:Intent,dt:number):void{
  const data0=JET_BAZOOKA,t=f.stateTime;
  const wu0=f.slingQuick?SLING.quickWindup:data0.windup;
  const data={...data0,windup:wu0,duration:data0.duration-data0.windup+wu0};
  if(f.jetMode==='sling'&&f.charge===1&&slingClashCheck(w,f))return;
  if(f.jetMode==='kick'){
    const victim=w.fighters[f.grabTarget];
    if(f.charge===0){
      if(!victim?.alive||victim.gone||victim.grabbedBy!==f.id||victim.struggle>=GRAB.struggleToEscape)return endSpecial(w,f);
      holdStill(f,dt);integrate(w,f,dt);
      const holdX=f.x+f.facing*18;
      victim.x=w.map.rectSolid(holdX-victim.w/2,f.y-victim.h,holdX+victim.w/2,f.y)?f.x:holdX;
      victim.y=f.y;victim.vx=victim.vy=0;
      if(Math.abs(inp.moveX)>.5)f.facing=inp.moveX>0?1:-1;
      if(Math.abs(inp.moveX)>.5||Math.abs(inp.moveY)>.5)f.stretchAngle=Math.atan2(inp.moveY,Math.abs(inp.moveX));
      if(t>=data.windup){
        f.charge=1;const m=meleeMuls(f),dx=f.facing*Math.cos(f.stretchAngle),dy=Math.sin(f.stretchAngle);
        w.releaseGrab(f);
        applyHit(w,victim,{damage:data.kickDamage*m.dmg,kbX:dx*data.kickKnock*m.knock,kbY:(Math.abs(dy)<.1?data.kickLift:dy*data.kickKnock)*m.knock,attacker:f.id,weapon:'luffy:jetKick',kind:'throw',stun:data.kickStun,knockdown:true,x:victim.x,y:victim.y-victim.h/2});
        victim.thrownBy=f.id;victim.thrownTime=w.time;victim.vrot=f.facing*14;victim.grounded=false;
        w.emit({t:'kick',f:f.id,air:!f.grounded});w.emit({t:'throw',f:f.id,victim:victim.id});
        f.vx=-dx*90;f.vy=-dy*60;
      }
    }else{
      f.vx=approach(f.vx,0,GROUND_DECEL*dt);integrate(w,f,dt);
    }
    if(t>=data.windup+.3)endSpecial(w,f);
    return;
  }
  if(t<data.windup){holdStill(f,dt);integrate(w,f,dt);return;}
  if(f.charge===0){
    f.charge=1;
    const target=f.lockOn>=0?w.fighters[f.lockOn]:null;
    if(target?.alive&&!target.gone){f.anchorX=target.x;f.anchorY=target.y;}
    else if(!f.slingDir){
      const orb=w.items.filter(i=>i.active&&i.weaponId==='powerorb').sort(
(a,b)=>Math.hypot(a.x-f.anchorX,a.y-f.anchorY)-Math.hypot(b.x-f.anchorX,b.y-f.anchorY))[0];
      if(orb){f.anchorX=orb.x;f.anchorY=orb.y;}
    }
    const dx=f.anchorX-f.x,dy=f.anchorY-f.y,len=Math.hypot(dx,dy)||1;
    f.facing=dx>=0?1:-1;f.vx=dx/len*data.speed;f.vy=dy/len*data.speed-.5*GRAVITY*w.gravityScale*(len/data.speed);f.grounded=false;
  }
  const res=integrate(w,f,dt);
  for(const o of w.fighters)if(o!==f&&o.alive&&!o.gone&&!sameTeam(f,o)&&!slingFlying(o)&&!f.swingHit.includes(o.id)&&Math.hypot(o.x-f.x,o.y-f.y)<data.hitRadius){
    f.swingHit.push(o.id);applyHit(w,o,{damage:data.damage*meleeMuls(f).dmg,kbX:f.facing*400,kbY:-140,attacker:f.id,weapon:'luffy:formCombo',kind:'melee',stun:.3,x:o.x,y:o.y-o.h/2});
  }
  if(t>=data.duration||res.wallX!==0||res.ceil||res.landed||Math.hypot(f.x-f.anchorX,f.y-f.anchorY)<12)endSpecial(w,f);
}

/**
 * POWER-UP chord: BLOCK + PUNCH pressed together (the second press within POWER_UP.chordWindow of the first, or on the
 * same tick). Only works for a hero with a ready power-up (powerUpReady); otherwise nothing changes and BLOCK / PUNCH act
 * as normal. A block raised by the first press is dropped and a punch just started is cancelled, so the chord leaves
 * neither a guard nor a swing behind. Bots and pads set the same two Intent buttons. Returns true when it starts.
 */
function powerUpChord(w: World, f: Fighter, inp: Intent, e: Edges): boolean {
  if (f.puWin > 0) f.puWin = Math.max(0, f.puWin - DT);
  const blockP = inp.block && !f.prev.block;
  if (!blockP && !e.attackP) return false;
  const both = inp.block && inp.attack;
  if (!both) {
    f.puWin = POWER_UP.chordWindow; // the first press opens the window
    return false;
  }
  if (!(f.puWin > 0 || (blockP && e.attackP)) || !powerUpReady(f) || f.carry >= 0 || f.flying) return false;
  const st = f.state;
  const free = st === 'normal' || st === 'crouch' || st === 'block' || st === 'aim' ||
    (st === 'melee' && f.swingHit.length === 0);
  if (!free || (st === 'block' && f.blockStun > 0)) return false;
  if (!beginMove(w, f, inp, 'powerUp')) return false;
  e.attackP = false;
  f.btnBuf1 = f.btnBuf2 = 0;
  f.aimHeld = false;
  f.pendingShot = 0;
  f.comboQueued = false;
  f.blockStun = 0;
  f.parryT = 0;
  f.puWin = 0;
  f.puLock = true;
  f.vx *= 0.3;
  w.emit({ t: 'powerUp', f: f.id, hero: f.hero, level: f.formBank, phase: 'start', x: f.x, y: f.y });
  return true;
}

/** The power-up move: a short windup (immune, see superGuard), then reveal the highest banked level and blast the area. */
function stPowerUp(w: World, f: Fighter, dt: number): void {
  const t = f.stateTime;
  holdStill(f, dt);
  integrate(w, f, dt);
  if (t >= POWER_UP.windup && t - dt < POWER_UP.windup) {
    revealForm(w, f, false); // ALL banked levels at once (form health is already there); no giant spirit, only the ultimate shows it

    f.puCd = 0;
    const cx = f.x, cy = f.y - f.h / 2;
    w.emit({ t: 'powerUp', f: f.id, hero: f.hero, level: f.powerLevel, phase: 'burst', x: f.x, y: f.y });
    for (const o of w.fighters) {
      if (o === f || !o.alive || o.gone || o.master === f.id || (f.master >= 0 && o.master === f.master) || (!w.settings.friendlyFire && sameTeam(f, o))) continue;
      const d = Math.hypot(o.x - cx, o.y - o.h / 2 - cy);
      if (d > POWER_UP.radius) continue;
      const fall = 1 - 0.5 * (d / POWER_UP.radius);
      const dir = o.x === f.x ? f.facing : o.x > f.x ? 1 : -1;
      applyHit(w, o, { damage: POWER_UP.damage, kbX: dir * POWER_UP.knock * fall, kbY: -POWER_UP.knockUp * fall, attacker: f.id,
        weapon: 'powerUp', kind: 'explosion', stun: 0.35, x: o.x, y: o.y - o.h / 2 });
    }
  }
  if (t >= POWER_UP.windup + POWER_UP.recover) endSpecial(w, f);
}

function stSpecial(w: World, f: Fighter, inp: Intent, dt: number): void {

  if (f.specialKind === 'powerUp') return stPowerUp(w, f, dt);
  if (f.specialKind === 'dragonFist') return stDragonFist(w, f, dt);
  if (f.specialKind === 'rosterSpecial') {
    const spec = rosterSpecial(f.hero);
    const done = spec && stepRosterSpecial(w, f, spec, dt);
    integrate(w, f, dt);
    if (!spec || done) endSpecial(w, f);
    return;
  }
  if (f.specialKind === 'airLaunch') return stAirLaunch(w, f, dt);
  if (f.specialKind === 'formCombo') {
    if(f.hero==='luffy')return stJetBazooka(w,f,inp,dt);

    const t = f.stateTime;
    const timing0=f.hero==='naruto'?CLONE_SLINGSHOT:FORM_COMBO;
    // (a chained / answering sling winds up quickly; the flight keeps its length)
    const wu0=f.slingQuick&&f.hero==='naruto'?SLING.quickWindup:timing0.windup;
    const timing={...timing0,windup:wu0,duration:timing0.duration-timing0.windup+wu0};
    if (f.charge === 1 && slingClashCheck(w, f)) return;
    if (t >= timing.windup && f.charge === 0) {
      f.charge = 1;
      if (f.hero === 'sasuke') w.emit({ t: 'kirinStrike', f: f.id, x: f.anchorX, y: f.anchorY - 11, level: f.powerLevel });
      const target = f.lockOn >= 0 ? w.fighters[f.lockOn] : null;
      if (target?.alive && !target.gone && f.hero === 'sasuke') {
        const radius=KIRIN.radius+KIRIN.radiusPerForm*(f.powerLevel-1);
        for(const o of w.fighters)if(o.alive&&!o.gone&&o!==f&&o.master!==f.id&&!sameTeam(f,o)&&Math.hypot(o.x-f.anchorX,o.y-o.h/2-(f.anchorY-target.h/2))<=radius)
          applyHit(w, o, { damage: FORM_COMBO.damage * meleeMuls(f).dmg, kbX: 0, kbY: 0, attacker: f.id, weapon: 'kirin', kind: 'melee', stun: KIRIN.stun, x: o.x, y: o.y-o.h/2 });
      } else if (f.hero !== 'sasuke') {
        if (f.hero === 'goku') {
          const b = baseAbility(f)?.blink;
          const dest = b && blinkDestination(w, f, { ...b, range: FORM_COMBO.range }, f.anchorX-f.x, f.anchorY-f.y);
          if (dest) {
            w.emit({t:'blink',f:f.id,fromX:f.x,fromY:f.y-12,toX:dest.x,toY:dest.y-12});
            f.x = f.px = dest.x;
            f.y = f.py = dest.y;
            if (dest.target >= 0) f.facing = w.fighters[dest.target].x >= dest.x ? 1 : -1;
            blinkStrike(w, f, b!);
          }
        } else {
          if(f.hero==='naruto'&&target?.alive&&!target.gone){f.anchorX=target.x;f.anchorY=target.y;}
          if(f.hero==='naruto'&&f.lockOn<0&&!f.slingDir){
            const orb=w.items.filter(i=>i.active&&i.weaponId==='powerorb')
              .sort((a,b)=>Math.hypot(a.x-f.anchorX,a.y-f.anchorY)-Math.hypot(b.x-f.anchorX,b.y-f.anchorY))[0];
            if(orb){f.anchorX=orb.x;f.anchorY=orb.y;}
          }
          const dx=f.anchorX-f.x, dy=f.anchorY-f.y, len=Math.hypot(dx,dy)||1;
          const speed=f.hero==='naruto'?CLONE_SLINGSHOT.speed:FORM_COMBO.speed;
          f.vx=dx/len*speed; f.vy=dy/len*speed;
          if(f.hero==='naruto')f.vy-=.5*GRAVITY*w.settings.gravityScale*(len/speed);
          f.grounded=false;
        }
      }
    }
    if (t >= timing.windup && f.hero !== 'sasuke') {
      for (const o of w.fighters) if (o.alive && !o.gone && o!==f && !sameTeam(f,o) && o.master!==f.id && !f.swingHit.includes(o.id) && !(f.hero==='naruto'&&slingFlying(o)) && Math.hypot(o.x-f.x,o.y-f.y)<FORM_COMBO.radius) {
        f.swingHit.push(o.id);
        applyHit(w,o,{damage:FORM_COMBO.damage*meleeMuls(f).dmg,kbX:f.facing*300,kbY:-140,attacker:f.id,weapon:f.hero+':formCombo',kind:'melee',stun:.3,x:o.x,y:o.y-o.h/2});
      }
    } else { f.vx=0; f.vy=0; }
    integrate(w,f,dt);
    if(t>=timing.duration)endSpecial(w,f);
    return;
  }
  f.abilT += dt;
  switch (f.specialKind) {
    case 'rasengan':
      return stRasengan(w, f, inp, dt);
    case 'pistol':
      return stPistol(w, f, inp, dt);
    case 'rocket':
      return stRocket(w, f, inp, dt);
    case 'swing':
      return stSwing(w, f, inp, dt);
    case 'blink':
      return stBlink(w, f, dt);
    case 'beamCharge':
      return stBeamCharge(w, f, inp, dt);
    case 'beam':
      return stBeam(w, f, dt, false);
    case 'superCharge':
      return stSuperCharge(w, f, dt);
    case 'superBeam':
      return stBeam(w, f, dt, true);
    case 'gatling':
      return stGatling(w, f, dt);
    case 'bomb':
      return stBomb(w, f, dt);
    case 'fireball':
      return stFireball(w, f, dt);
    case 'ultCharge':
      return stUltCharge(w, f, dt);
    case 'superFist':
      return stSuperFist(w, f, dt);
    case 'teamUlt':
      return stTeamUlt(w, f, inp, dt);
    default:
      // 'cast' (shadow clones) and anything left over: a short recovery
      f.vx = approach(f.vx, 0, (f.grounded ? GROUND_DECEL : AIR_DECEL) * dt);
      integrate(w, f, dt);
      if (f.stateTime >= 0.22) endSpecial(w, f);
  }
}

/** Hang in the air while a move plays (and slow down on the ground). */
function holdStill(f: Fighter, dt: number): void {
  f.vx = approach(f.vx, 0, (f.grounded ? GROUND_DECEL : AIR_DECEL * 3) * dt);
  if (!f.grounded) f.vy = Math.min(f.vy, 30);
}

/** Beam angle from the stick: up / down (in the air) / straight. */
function aimAngle(f: Fighter, inp: Intent): number {
  return inp.moveY < -0.5 ? -0.45 : inp.moveY > 0.5 && !f.grounded ? 0.45 : 0;
}

function stBeamCharge(w: World, f: Fighter, inp: Intent, dt: number): void {
  const b = secondAbility(f)?.beam;
  if (!b) return endSpecial(w, f);
  f.charge += dt;
  holdStill(f, dt);
  integrate(w, f, dt);
  const release = !inp.kick && f.charge >= b.minCharge;
  if (release || f.charge >= b.maxCharge + 0.6) {
    f.stretchAngle = aimAngle(f, inp);
    f.specialKind = 'beam';
    f.stateTime = 0;
    f.abilT = 0;
    f.secondCd = secondAbility(f)!.cooldown;
    w.emit({ t: 'beam', f: f.id, power: beamPower(b, f.charge), super: false });
  }
}

function stSuperCharge(w: World, f: Fighter, dt: number): void {
  const b = heroDef(f.hero)?.super.beam;
  if (!b || !transformed(f)) return endSpecial(w, f);
  f.charge = Math.max(0, f.charge) + dt;
  holdStill(f, dt);
  integrate(w, f, dt);
  if (f.stateTime >= b.minCharge) {
    f.specialKind = 'superBeam';
    f.stateTime = 0;
    f.abilT = 0;
    w.emit({ t: 'beam', f: f.id, power: 1, super: true });
  }
}

/** A beam grows out, holds (hitting everything on it once) and fades. */
function stBeam(w: World, f: Fighter, dt: number, isSuper: boolean): void {
  const now = beamNow(f);
  if (!now) return endSpecial(w, f);
  const { b, half, dmg, knock, len } = now;
  const t = f.stateTime;
  // the beam pins its user in place (no gravity) and pushes back a little
  f.vx = approach(f.vx, -f.facing * 20, GROUND_DECEL * dt);
  f.vy = 0;
  integrate(w, f, dt, false);
  const fade = 0.12;
  if (t < b.grow + b.hold) {
    // a stronger hero projectile crossing the beam stops it there while it passes (sim/clash.ts)
    const reach = f.beamCut >= 0 ? Math.min(len, f.beamCut) : len;
    f.stretchLen = beamHits(w, f, f.stretchAngle, reach, half, dmg, knock, f.hero + (isSuper ? ':super' : ':second'), !!b.breakTiles, b.crowdDamageByLevel?.[f.power === 'hero' ? f.powerLevel : 0] ?? 1, !isSuper && b.launch && beamPower(b, f.charge) >= b.launch.at ? b.launch.speed : 0);
    f.beamWidth = half;
  } else {
    f.beamWidth = half * Math.max(0, 1 - (t - b.grow - b.hold) / fade);
    f.stretchLen = f.beamWidth > 0.3 ? f.stretchLen || len : 0;
  }
  if (t >= b.grow + b.hold + fade) {
    f.beamWidth = 0;
    f.charge = -1;
    endSpecial(w, f);
  }
}

function stGatling(w: World, f: Fighter, dt: number): void {
  const g = secondAbility(f)?.gatling;
  if (!g) return endSpecial(w, f);
  const t = f.stateTime;
  holdStill(f, dt);
  integrate(w, f, dt);
  // targets can be punched again every `rehit` seconds
  if (Math.floor(t / g.rehit) !== Math.floor((t - dt) / g.rehit)) {
    f.swingHit.length = 0;
    f.swingProps.length = 0;
  }
  const finalAt = g.time - g.every;
  if (t >= finalAt && t - dt < finalAt) {
    // The last punch has its own hit window; a recent flurry hit must not suppress it.
    f.swingHit.length = 0;
    f.swingProps.length = 0;
    gatlingHit(w, f, g, true);
  } else if (t < finalAt && f.abilT >= g.every) {
    f.abilT = 0;
    gatlingHit(w, f, g, false);
  }
  if (t >= g.time + 0.15) endSpecial(w, f);
}

function stBomb(w: World, f: Fighter, dt: number): void {
  const target = f.lockOn >= 0 ? w.fighters[f.lockOn] : null;
  if (f.charge >= 0 && target?.alive && !target.gone) f.facing = target.x >= f.x ? 1 : -1;
  if (f.hero !== 'naruto' && !transformed(f)) return endSpecial(w, f);
  const b = heroDef(f.hero)?.super.bomb;
  if (!b) return endSpecial(w, f);
  const windup = bombWindup(b);
  if(f.charge>=0&&target?.alive&&!target.gone){
    const archer=f.hero==='sasuke'&&f.powerLevel>=3;
    if(archer||f.hero==='naruto'&&f.powerLevel===4)f.stretchAngle=avatarShotAngle(f,target,bombSpeed(f.hero,b,f.powerLevel));
  }
  // lost its target (dead / gone) while gathering: lock onto the next enemy in sight
  if (f.charge >= 0 && f.lockOn >= 0 && !(target?.alive && !target.gone) && ((f.hero === 'sasuke' && f.powerLevel >= 3) || (f.hero === 'naruto' && f.powerLevel === 4))) {
    const next = ultimateTarget(w, f, bombRange(f.hero, b, f.powerLevel));
    if (next) f.lockOn = next.id;
  }
  holdStill(f, dt);
  // hover in the air until the shot is away (no slow sinking while it gathers)
  if (!f.grounded) f.vy = 0;
  integrate(w, f, dt, f.grounded);
  // f.charge = orb size 0..1 (render) until it flies
  if (f.charge !== -2) f.charge = windup > 0 ? Math.min(1, f.stateTime / windup) : 1;
  if (f.stateTime >= windup && f.charge !== -2) {
    fireBomb(w, f, b, f.powerLevel);
    f.charge = -2;
  }
  if (f.stateTime >= windup + 0.3) {
    f.charge = -1;
    endSpecial(w, f);
  }
}

/**
 * The team combo (sim/teamUlt.ts). The leader stands (hovers) and charges; a called ally flies to its place in the stack at its hero's
 * fastest speed, then hangs there facing the same way. The leader's hands decide the release (he lets go of ULT).
 */
function stTeamUlt(w: World, f: Fighter, inp: Intent, dt: number): void {
  const c = w.combo;
  const idx = c ? c.members.indexOf(f.id) : -1;
  if (!c || idx < 0) return endSpecial(w, f);
  if (idx === 0) {
    holdStill(f, dt);
    if (!f.grounded) f.vy = 0;
    integrate(w, f, dt, f.grounded);
    if (!(inp.ability && inp.kick)) c.release = true;
    f.charge = c.phase === 'charge' ? Math.min(1, c.t / TEAM_ULT.chargeMax) : 0;
    return;
  }
  const L = w.fighters[c.members[0]];
  f.facing = L.facing;
  const slot = comboSlot(w, c, idx);
  f.charge = c.phase === 'charge' ? Math.min(1, c.t / TEAM_ULT.chargeMax) : 0;
  if (c.arrived[idx]) {
    f.x = slot.x;
    f.y = slot.y;
    f.vx = f.vy = 0;
    f.grounded = false;
    return;
  }
  const dx = slot.x - f.x;
  const dy = slot.y - f.y;
  const d = Math.hypot(dx, dy);
  const speed = TEAM_ULT.joinSpeed[f.hero] ?? TEAM_ULT.joinSpeedDefault;
  if (d <= TEAM_ULT.arrive + speed * dt * 0.5) {
    f.x = slot.x;
    f.y = slot.y;
    f.vx = f.vy = 0;
    f.grounded = false;
    c.arrived[idx] = true;
    return;
  }
  f.vx = (dx / d) * speed;
  f.vy = (dy / d) * speed;
  f.grounded = false;
  integrate(w, f, dt, false);
}

function stFireball(w: World, f: Fighter, dt: number): void {
  const def = secondAbility(f);
  const s = usesAmaterasu(f) ? def?.amaterasu : def?.fireball;
  if (!s) return endSpecial(w, f);
  holdStill(f, dt);
  integrate(w, f, dt);
  if (f.stateTime >= s.windup && f.charge !== -2) {
    fireJutsu(w, f);
    f.charge = -2;
  }
  if (f.stateTime >= s.windup + s.recover) endSpecial(w, f);
}

/**
 * Luffy's ultimate aims like Sasuke's arrow: an enemy ultimate in flight is met (so the two clash), else the locked enemy,
 * else the real enemy (never a shadow clone while a real one is in reach) found by ultimateTarget (also behind him).
 * Sets facing and the aim point (anchorX / anchorY); false when there is nothing to aim at.
 */
export function aimFist(w: World, f: Fighter, range: number): boolean {
  // an enemy ultimate in flight toward him and within the fist's reach (the soonest one), whatever height: the fist goes at it
  let threat: ReturnType<typeof incomingThreat> = incomingThreat(w, f, true);
  if (!threat || threat.tier !== 2) {
    threat = null;
    for (const b of w.bullets) {
      if (!b.active || b.tier !== 2 || Math.abs(b.vx) < 1 || (f.x - b.x) * b.vx <= 0) continue;
      const o = w.fighters[b.owner];
      if (!o || o === f || o.master === f.id || f.master === o.id || sameTeam(o, f) || Math.abs(b.x - f.x) > range + 40) continue;
      if (!threat || Math.abs(b.x - f.x) < Math.abs(threat.x - f.x)) threat = b;
    }
  }
  let tx = 0, ty = 0, found = false;
  if (threat) {
    tx = threat.x; ty = threat.y; found = true;
  } else {
    let target = f.lockOn >= 0 ? w.fighters[f.lockOn] : null;
    if (!target || !target.alive || target.gone || target.master >= 0) target = ultimateTarget(w, f, range);
    if (!target) {
      f.facing = f.facing === 1 ? -1 : 1;
      target = ultimateTarget(w, f, range);
      if (!target) f.facing = f.facing === 1 ? -1 : 1;
    }
    if (target) { f.lockOn = target.id; tx = target.x; ty = target.y - target.h / 2; found = true; }
  }
  if (!found) return false;
  f.anchorX = tx;
  f.anchorY = ty;
  f.facing = tx >= f.x ? 1 : -1;
  return true;
}

/** The telegraph of Luffy's ultimate: he jumps up, the left hand goes over the right shoulder (the arm stretches back, the fist grows), then the fist is released (stSuperFist). */
function stUltCharge(w: World, f: Fighter, dt: number): void {
  const s = superFistFor(f.hero, f.powerLevel);
  if (!s) return endSpecial(w, f);
  const T = LUFFY_ULT;
  const t = f.stateTime;
  f.vx = approach(f.vx, 0, AIR_DECEL * 3 * dt);
  if (t < T.rise) { f.vy = T.riseVy; f.grounded = false; } else f.vy = 0;
  integrate(w, f, dt, false);
  const p = Math.max(0, Math.min(1, (t - T.rise) / T.charge));
  f.charge = p;
  // (the aim follows the enemy only until `freeze` of the charge: a late step aside is a dodge)
  if (!f.ultManual && p < T.freeze) f.ultAimed = aimFist(w, f, s.range + 80);
  const aimed = !f.ultManual && f.ultAimed;
  // (the pose: the arm stretched up and back over the shoulder, the fist swelling)
  f.stretchAngle = -2.5;
  f.stretchLen = 4 + 30 * p;
  f.beamWidth = (s.fist ?? 4) * (0.3 + 0.7 * p);
  if (t - dt < T.rise + T.charge * 0.5 && t >= T.rise + T.charge * 0.5) w.emit({ t: 'ultCharge', f: f.id, x: f.x, y: f.y - f.h / 2, p: 0.5, phase: 'tick' });
  if (t < T.rise + T.charge) return;
  // release: aim from where he is now, then the fist goes out at its own speed
  const sy = f.y - SHOULDER_Y_STAND - 3;
  if (f.ultManual || !aimed) f.stretchAngle = f.dashAngle;
  else f.stretchAngle = Math.abs(f.anchorY - sy) < 24 ? 0 : Math.max(-1.3, Math.min(1.3, Math.atan2(f.anchorY - sy, Math.max(1, Math.abs(f.anchorX - f.x))))); // (about level: the arm goes straight and sweeps the whole row)
  f.specialKind = 'superFist';
  f.stateTime = 0;
  f.charge = -1;
  f.stretchLen = 0;
  f.swingHit.length = 0;
  w.emit({ t: 'ultCharge', f: f.id, x: f.x, y: f.y - f.h / 2, p: 1, phase: 'release' });
}

function stSuperFist(w: World, f: Fighter, dt: number): void {
  const s = superFistFor(f.hero, f.powerLevel);
  if (!s) return endSpecial(w, f);
  holdStill(f, dt);
  integrate(w, f, dt);
  const reach = stretchAt(s, f.stateTime);
  const fist = s.fist ?? 4;
  if (reach > 0) {
    const r = pistolHits(w, f, s, f.stretchAngle, reach, { weapon: f.hero + ':super', damage: s.damage, fist });
    f.stretchLen = Math.max(0, r.len - f.w / 2);
    // the fist lands (fully out, or against the wall that stopped it): a shockwave around it
    if (f.stateTime - dt < s.out && f.stateTime >= s.out) {
      const { x0, y0 } = stretchFist(f, f.stretchAngle, 0);
      fistShock(w, f, s, x0 + Math.cos(f.stretchAngle) * f.facing * r.len, y0 + Math.sin(f.stretchAngle) * r.len, s.shock, f.hero + ':super');
    }
  }
  f.beamWidth = fist;
  if (f.stateTime >= s.out + s.hold + s.back) {
    f.beamWidth = 0;
    endSpecial(w, f);
  }
}

function stKick(w: World, f: Fighter, dt: number): void {
  const k = f.airKick ? AIR_KICK : KICK;
  const t = f.stateTime;
  if (!f.airKick) {
    f.vx = approach(f.vx, 0, GROUND_DECEL * 0.7 * dt);
    if (t >= k.windup && t < k.windup + k.active) {
      meleeHitbox(w, f, k, 'kick', 'kick', 15, 3);
      if (k.stretch) f.stretchLen = k.range;
    }
    integrate(w, f, dt);
    if (t >= k.windup + k.active + k.recover) setState(f, 'normal');
    return;
  }
  // flying kick: active until landing
  if (t >= k.windup && t < k.windup + k.active) meleeHitbox(w, f, k, 'kick', 'kick', 12, -2);
  integrate(w, f, dt);
  if (f.grounded || t > k.windup + k.active + 0.3) {
    setState(f, 'flinch');
    f.flinchTime = k.recover;
  }
}

// ------------------------------------------------------------------ hero base abilities (D51)

/** Per tick: base cooldown, hold-Up flight bookkeeping (the final forms fly while Up is held). */
function updateBaseAbility(w: World, f: Fighter, dt: number): void {
  if (f.baseCd > 0) f.baseCd -= dt;
  const ch = baseAbility(f)?.charges;
  if (ch && f.baseUsed > 0) {
    f.baseRecharge -= dt;
    if (f.baseRecharge <= 0) {
      f.baseUsed--;
      f.baseRecharge = f.baseUsed > 0 ? ch.recharge : 0;
    }
  }
  if (f.flyHold && f.flying && holdFlies(f)) {
    if (f.state !== 'normal') {
      f.flying = false;
      f.flyHold = false;
      w.emit({ t: 'flyEnd', f: f.id, x: f.x, y: f.y, empty: false });
    } else {
      f.flyTime += dt;
      // a metered flight (Gear Fourth) burns stamina, faster in a rush; empty = down you go
      const st = flightStamina(f);
      if (st) {
        f.stamina = Math.max(0, f.stamina - (f.sprintDir !== 0 || f.flyRush !== 0 ? st.rushDrain : st.drain) * dt);
        if (f.stamina <= 0) {
          f.flying = false;
          f.flyHold = false;
          f.flyRush = 0;
          w.emit({ t: 'flyEnd', f: f.id, x: f.x, y: f.y, empty: true });
        }
      }
    }
  } else {
    f.flying = false;
    f.flyHold = false;
  }
  if (!f.flying && f.grounded && f.stamina < STAMINA.max) f.stamina = Math.min(STAMINA.max, f.stamina + STAMINA.regen * dt);
}

/**
 * Flight mode of the flying forms: Up / jump climbs, Down descends, nothing hovers; a sprint is the fast level glide.
 * It lasts until the fighter lands (or is knocked out of it).
 */
function stHoldFly(w: World, f: Fighter, inp: Intent, e: Edges, dt: number): void {
  const mx = axis(inp.moveX);
  if (f.grounded && f.flyTime > 0.15) {
    f.flying = false;
    f.flyHold = false;
    w.emit({ t: 'flyEnd', f: f.id, x: f.x, y: f.y, empty: false });
    integrate(w, f, dt);
    return;
  }
  const rush = f.sprintDir !== 0 && mx === f.sprintDir;
  const sp = HOLD_FLY.speed * f.speedMul * (rush ? HOLD_FLY.sprint : 1);
  f.vx = approach(f.vx, mx * sp, HOLD_FLY.accel * dt);
  const climb = HOLD_FLY.speed * f.speedMul * 0.75 * (f.flyRush !== 0 ? HOLD_FLY.sprint : 1);
  const up = inp.moveY < -0.5 || inp.jump;
  const down = inp.moveY > 0.5;
  // (a rush glides level unless steered)
  f.vy = approach(f.vy, up && !down ? -climb : down && !up ? climb : 0, HOLD_FLY.accel * dt);
  if (mx !== 0) f.facing = mx > 0 ? 1 : -1;
  if (commonActions(w, f, inp, e)) return;
  integrate(w, f, dt, false);
  if (f.y - f.h < 2) {
    f.y = 2 + f.h;
    f.vy = Math.max(0, f.vy);
  }
}

/** ABILITY in base form (or with another hero's generic boost). */
function startBase(w: World, f: Fighter, inp: Intent): void {
  const b = baseAbility(f);
  // (like ability 2 and the super: never out of hitstun, a knockdown or another move)
  if (!b || f.baseCd > 0 || (b.charges && f.baseUsed >= b.charges.max) || !canAct(f)) return;
  if (f.h !== FIGHTER_H) {
    if (!hasHeadroom(w.map, f, FIGHTER_H)) return;
    f.h = FIGHTER_H;
  }
  if (b.kind === 'blink') {
    startBlink(w, f, inp, b.blink!);
    return;
  }
  setState(f, 'special');
  f.swingHit.length = 0;
  f.swingProps.length = 0;
  f.abilT = 0;
  if (inp.moveX > 0.5) f.facing = 1;
  else if (inp.moveX < -0.5) f.facing = -1;
  useBaseCharge(f, b);
  f.recoverAt = 0;
  if (b.kind === 'rasengan') {
    f.specialKind = 'rasengan';
    aimDash(f, inp);
    w.emit({ t: 'rasengan', f: f.id, phase: 'form' });
  } else {
    const s = b.stretch!;
    f.specialKind = 'pistol';
    // straight up (ceilings / platforms above), up-forward, down-forward (air) or straight ahead
    f.stretchAngle = inp.moveY < -0.5 ? (Math.abs(inp.moveX) > 0.5 ? s.upAngle : -Math.PI / 2 + 0.05) : inp.moveY > 0.5 && !f.grounded ? s.downAngle : 0;
    f.armReach = 0;
    f.armBack = false;
    f.grip = '';
    f.ropeLen = 0; // while extending: distance of the last selectable anchor
    w.emit({ t: 'stretch', f: f.id });
  }
}

function useBaseCharge(f: Fighter, b: BaseAbility): void {
  f.baseCd = b.cooldown;
  if (b.charges) {
    if (f.baseUsed === 0) f.baseRecharge = b.charges.recharge;
    f.baseUsed++;
  }
}

/** Reposition behind a locked enemy without an arrival attack. */
function startBlink(w: World, f: Fighter, inp: Intent, b: NonNullable<ReturnType<typeof baseAbility>>['blink'] & object): void {
  const mx = axis(inp.moveX);
  const my = axis(inp.moveY);
  const dx = mx === 0 && my === 0 ? f.facing : mx;
  const dest = blinkDestination(w, f, b, dx, my);
  if (!dest) {
    // nowhere to go: a short fizzle, no cooldown
    w.emit({ t: 'empty', f: f.id });
    return;
  }
  const fx = f.x;
  const fy = f.y;
  f.blinkChain = f.blinkChainT > 0 ? f.blinkChain + 1 : 1;
  f.blinkChainT = BLINK_CHAIN.window;
  w.emit({ t: 'blink', f: f.id, fromX: fx, fromY: fy - 12, toX: dest.x, toY: dest.y - 12, chain: f.blinkChain });
  f.x = f.px = dest.x;
  f.y = f.py = dest.y;
  f.vx = f.vy = 0;

  f.grounded = false;
  f.coyote = 0;
  f.jumping = false;
  if (dest.target >= 0) f.facing = w.fighters[dest.target].x >= dest.x ? 1 : -1;
  else if (dx !== 0) f.facing = dx > 0 ? 1 : -1;
  useBaseCharge(f, baseAbility(f)!);
  f.invuln = Math.max(f.invuln, b.iframes);
  f.airJumps = AIR_JUMPS;
  setState(f, 'special');
  f.specialKind = 'blink';
  f.swingHit.length = 0;
  f.swingProps.length = 0;
  f.abilT = 0;
}

function stBlink(w: World, f: Fighter, dt: number): void {
  // a beat of recovery in place, then back to normal
  holdStill(f, dt);
  integrate(w, f, dt);
  if (f.stateTime >= (baseAbility(f)?.blink?.recover ?? 0.16)) endSpecial(w, f);
}

/** A beam / giant fist stopped by a clash in the air (sim/clash.ts): the move ends at once. */
export function cancelMove(w: World, f: Fighter): void {
  if (f.state !== 'special') return;
  f.beamWidth = 0;
  f.beamCut = -1;
  if (f.specialKind === 'beam' || f.specialKind === 'superBeam') f.charge = -1;
  endSpecial(w, f);
}

function endSpecial(w: World, f: Fighter): void {
  if(f.jetMode==='kick')w.releaseGrab(f);
  if(f.specialKind==='formCombo'&&f.slingChain>0&&f.jetMode!=='kick')f.slingGrace=SLING.grace; // (a chain may go on from the air)
  if(f.specialKind==='formCombo'&&(f.hero==='naruto'||f.hero==='luffy')&&f.jetMode!=='kick'){f.vx*=.3;f.vy*=.3;} // (the throw is over: no more sliding on at full speed, off the map)
  f.jetMode='';
  f.airLock = false;
  f.airCarry = false;
  f.airT = 0;

  f.specialKind = '';
  f.lockOn = -1;
  f.stretchLen = 0;
  f.grip = '';
  f.armReach = 0;
  f.recoverAt = 0;
  setState(f, 'normal');
  restoreHeight(w, f);
}

/**
 * Aim the Rasengan / Chidori from the stick: 8 directions, neutral = straight ahead. On the ground a downward aim
 * goes straight ahead instead (no digging into the floor). Facing follows the horizontal part.
 */
function aimDash(f: Fighter, inp: Intent): void {
  const mx = axis(inp.moveX);
  const my = f.grounded ? Math.min(0, axis(inp.moveY)) : axis(inp.moveY);
  if (mx !== 0) f.facing = mx;
  f.dashAngle = mx === 0 && my === 0 ? 0 : Math.atan2(my, Math.abs(mx));
}

/**
 * Rasengan: the orb forms (hang in place, aim with the stick), then a gravity-free dash in the direction held as
 * it starts (8 directions, the same speed in each). A tap dashes for `time`; holding the ability button keeps
 * the dash going (up to `maxTime`) until it hits somebody, a wall, the floor or a ceiling, or the button is let
 * go. Then a short recovery. Two orbs meeting clash (resolveOrbClashes, after every fighter has moved).
 */
function stRasengan(w: World, f: Fighter, inp: Intent, dt: number): void {
  const d = baseAbility(f)?.dash;
  if (!d) {
    endSpecial(w, f);
    integrate(w, f, dt);
    return;
  }
  if (f.hero === 'jiren') {
    // Jiren's Eye Force uses this slot's numbers but never dashes (sim/jirenMoves.ts)
    const done = eyeForceStep(w, f, d, dt);
    integrate(w, f, dt);
    if (done) endSpecial(w, f);
    return;
  }
  const t = f.stateTime;
  if (t < d.windup && f.recoverAt === 0) {
    aimDash(f, inp);

    f.vx = approach(f.vx, 0, GROUND_DECEL * dt);
    if (!f.grounded) f.vy = Math.min(f.vy, 30);
    integrate(w, f, dt);
    return;
  }
  if (f.recoverAt === 0) {
    // dashing: ends at `time` unless the button is still held (never later than `maxTime`)
    // (an air launch's follow-up Chidori is held to full length)
    if (t < d.windup + (inp.ability || (f.hero === 'ichigo' && inp.kick) || f.airLock ? d.maxTime : d.time)) {

      if (t - dt < d.windup) {
        // the direction held as the dash starts wins; it stays locked for the whole dash
        aimDash(f, inp);
        w.emit({ t: 'rasengan', f: f.id, phase: 'dash' });
      }
      if (f.airCarry && f.lockOn >= 0) aimDashAt(f, w.fighters[f.lockOn], d.speed); // (homing)
      const dir = dashDir(f);
      f.vx = dir.x * d.speed;
      f.vy = dir.y * d.speed;
      const from=rasenganPoint(f);
      const res = integrate(w, f, dt, false);
      let solid = res.wallX !== 0 || (res.landed && dir.y > 0) || (res.ceil && dir.y < 0);
      if (dir.y < 0 && f.y - f.h < 2) {
        // the top of the world counts as a ceiling
        f.y = 2 + f.h;
        solid = true;
      }
      const target = f.airLock && f.lockOn >= 0 ? w.fighters[f.lockOn] : null;
      if (f.airCarry) {
        // only a carrier: no damage, nobody is hit. Arrived beside the enemy: the air combo starts (stAirLaunch, charge 2)
        if (!target || !target.alive || target.gone) {
          endSpecial(w, f);
          return;
        }
        const an = AIR_LAUNCH.sasuke;
        if (Math.hypot(target.x - f.x, target.y - target.h / 2 - (f.y - f.h / 2)) <= an.reach) {
          if (tryAirParry(w, target, f)) return;
          f.airCarry = false;
          f.airLock = false;
          f.specialKind = 'airLaunch';
          f.charge = 2;
          f.abilT = 0;
          f.airHits = 0;
          f.recoverAt = 0;
          f.vx = f.vy = 0;
          target.airT = an.hang;
          target.vx = target.vy = 0;
          target.flinchTime = Math.max(target.flinchTime - target.stateTime, an.hang + 0.3) + target.stateTime;
          w.emit({ t: 'heroFx', fx: 'ki', heavy: true, x: target.x, y: target.y - target.h / 2 });
        } else if (solid || t >= d.windup + d.maxTime) endSpecial(w, f);
        return;
      }
      const hit = rasenganHit(w, f, d, from, target ? (o) => o === target && tryAirParry(w, o, f) : undefined);
      if (f.state !== 'special') return; // (parried: the tables turned)
      if (hit && target && f.swingHit.includes(target.id) && target.alive) {
        // the follow-up Chidori throws the enemy up again: the end of this air launch
        target.airT = 0;
        target.vy = Math.min(target.vy, AIR_LAUNCH.sasuke.relaunchVy);
        target.grounded = false;
      }

      if (hit || solid) {
        // straight into the recovery (a hit bounces back a little)
        f.recoverAt = t;
        f.vx *= hit ? -0.3 : 0;
        f.vy *= hit ? -0.3 : 0;
        if (!hit) {
          const o = rasenganPoint(f);
          w.emit({ t: 'heroFx', fx: 'rasengan', heavy: false, x: o.x, y: o.y });
        }
      }
      return;
    }
    f.recoverAt = t;
  }
  // brake hard: a released / finished dash should stop, not slide on for ages
  f.vx = approach(f.vx, 0, (f.grounded ? GROUND_DECEL * 3 : AIR_DECEL * 2) * dt);
  integrate(w, f, dt);
  if (t >= f.recoverAt + d.recover) endSpecial(w, f);
}

/**
 * Gum-Gum Pistol (grapple): the arm stretches out while the ability button is held (a tap reaches `range`),
 * hits the first fighter / prop it touches and then comes back. Ladders and platforms are selectable pass-through
 * anchors: release to commit the last one passed, or hold to full extension. Solids stop the hand immediately.
 */
function stPistol(w: World, f: Fighter, inp: Intent, dt: number): void {
  const s = baseAbility(f)?.stretch;
  if (!s) {
    endSpecial(w, f);
    integrate(w, f, dt);
    return;
  }
  f.vx = approach(f.vx, 0, (f.grounded ? GROUND_DECEL : AIR_DECEL) * dt);
  if (!f.grounded) f.vy = Math.min(f.vy, 80);
  const held = inp.ability;
  const released=!held&&f.prev.ability;
  const maxR = s.maxRange ?? s.range;
  // a tap (released almost at once) snaps straight to the nearest ladder / platform / wall on the aim line
  if (released && !f.armBack && !f.grip && s.tap && f.stateTime <= s.tap) {
    const near = grabProbe(w, f, f.stretchAngle, maxR);
    if (near) f.armReach = Math.max(f.armReach, near.len);
  }
  if (!f.armBack) {
    if(!released&&(held||!f.grip))f.armReach = Math.min(maxR, f.armReach + (s.extendSpeed ?? 700) * dt);
  } else {
    f.armReach = Math.max(0, f.armReach - (s.retractSpeed ?? 1000) * dt);
  }
  if (f.armReach > 0) {
    const grip = f.armBack ? null : grabProbe(w, f, f.stretchAngle, f.armReach,true);
    const solid=grip&&grip.kind!=='ladder'&&grip.kind!=='platform';
    const reach = solid ? Math.max(0, grip.len - f.w / 2) : f.armReach;
    const hitsBefore = f.swingHit.length + f.swingProps.length;
    const r = pistolHits(w, f, s, f.stretchAngle, reach);
    f.stretchLen = Math.max(0, r.len - f.w / 2);
    if (f.swingHit.length + f.swingProps.length > hitsBefore){f.armBack=true;f.grip='';}
    if(!f.armBack){
      if(grip&&(held||released)&&grip.len>=(grip.kind==='ladder'?6:16)&&(solid||grip.len>=f.ropeLen)){
        f.grip=grip.kind;
        // Keep the stored contact inside its tile even after LAN snapshot rounding.
        f.anchorX=Math.max(grip.tx*TILE+.1,Math.min((grip.tx+1)*TILE-.1,grip.x));
        f.anchorY=Math.max(grip.ty*TILE+.1,Math.min((grip.ty+1)*TILE-.1,grip.y));f.ropeLen=grip.len;
      }
      if((!held||f.armReach>=maxR||solid&&held)&&f.grip){
        const tx=Math.floor(f.anchorX/TILE),ty=Math.floor(f.anchorY/TILE),tile=w.map.def(tx,ty);
        const valid=f.grip==='ladder'?tile.ladder:f.grip==='platform'?tile.oneWay:tile.solid;
        if(valid){
          startGrip(w,f,{kind:f.grip,len:f.ropeLen,x:f.anchorX,y:f.anchorY,tx,ty});
          integrate(w,f,dt);return;
        }
        f.grip='';
      }
      if((!held&&f.armReach>=s.range)||f.armReach>=maxR||solid)f.armBack=true;
    }
  }
  integrate(w, f, dt);
  if (f.armBack && f.armReach <= 0) endSpecial(w, f);
}

/** The fist caught on something while the button is held: pull in (wall / floor / platform / ladder) or swing (ceiling). */
function startGrip(w: World, f: Fighter, g: Grip): void {
  f.grip = g.kind;
  f.jumping = false;
  setState(f, 'special');
  f.abilT = 0;
  f.recoverAt = 0;
  if (g.kind === 'ceiling') {
    f.anchorX = g.x;
    f.anchorY = g.y;
    f.specialKind = 'swing';
    f.ropeLen = Math.max(24, Math.hypot(g.x - (f.x + f.facing * 2), g.y - (f.y - SHOULDER_Y_STAND + 1)));
    w.emit({ t: 'rocket', f: f.id, x: g.x, y: g.y });
    return;
  }
  const t = gripTarget(g);
  f.anchorX = t.x;
  f.anchorY = t.y;
  f.specialKind = 'rocket';
  w.emit({ t: 'rocket', f: f.id, x: g.x, y: g.y });
}

/** Where the arm points while attached (render): length past the body edge and the angle in right-facing space. */
function aimAtAnchor(f: Fighter): number {
  const sx = f.x + f.facing * 2;
  const sy = f.y - SHOULDER_Y_STAND + 1;
  const dx = f.anchorX - sx;
  const dy = f.anchorY - sy;
  f.stretchLen = Math.max(0, Math.hypot(dx, dy) - f.w / 2);
  f.stretchAngle = Math.atan2(dy, dx * f.facing);
  return Math.hypot(dx, dy);
}

/** Gum-Gum Rocket: pull automatically after committing an anchor; another ability press cancels. */
function stRocket(w: World, f: Fighter, inp: Intent, dt: number): void {
  const s = baseAbility(f)?.stretch;
  const sx = f.x + f.facing * 2;
  const sy = f.y - SHOULDER_Y_STAND + 1;
  const dx = f.anchorX - sx;
  const dy = f.anchorY - sy;
  const dist = Math.hypot(dx, dy);
  const arrive = f.grip === 'ladder' ? 8 : f.grip === 'platform' ? 10 : f.grip === 'floor' ? 18 : 12;
  if (!s || dist < arrive || f.stateTime > s.rocketTime) {
    f.airJumps = AIR_JUMPS;
    f.jumping = false;
    const arrived = !!s && dist < arrive;
    if (f.grip === 'ladder' && arrived) {
      f.vx = f.vy = 0;
      f.x = f.anchorX;
      endSpecial(w, f);
      if (onLadder(w, f)) startClimb(w, f, false);
      else integrate(w, f, dt);
      return;
    }
    if (arrived) {
      // got there: settle (on a platform the feet end up on top of it)
      f.vx *= 0.3;
      f.vy = f.grip === 'platform' ? 0 : f.vy * 0.3;
    } else f.vx *= 0.85;
    endSpecial(w, f);
    integrate(w, f, dt);
    return;
  }
  f.vx = (dx / dist) * s.rocketSpeed;
  f.vy = (dy / dist) * s.rocketSpeed;
  aimAtAnchor(f);
  const res = integrate(w, f, dt, false);
  if (res.ceil || (res.landed && dy > 0)) f.stateTime = s.rocketTime + 1;
  // a wall stops the body before the fist point: count that as arriving
  if (f.grip === 'wall' && (res.wallX !== 0 || (Math.abs(f.vx) < 20 && Math.abs(f.vy) < 20))) f.stateTime = s.rocketTime + 1;
}

/** Swinging from a ceiling grip: a pendulum on a rope you can pump (left/right) and reel (up/down). */
function stSwing(w: World, f: Fighter, inp: Intent, dt: number): void {
  const sw = baseAbility(f)?.stretch?.swing;
  if (!sw) {
    endSpecial(w, f);
    integrate(w, f, dt);
    return;
  }
  const mx = axis(inp.moveX);
  const my = axis(inp.moveY);
  if (my < 0) f.ropeLen = Math.max(24, f.ropeLen - sw.reel * dt);
  else if (my > 0) f.ropeLen = Math.min(260, f.ropeLen + sw.reel * dt);
  f.vy = Math.min(f.vy + GRAVITY * w.gravityAt(f.x, f.y - f.h / 2) * dt, MAX_FALL);
  f.vx += mx * sw.pump * dt;
  // rope: no stretching beyond ropeLen (remove outward speed, ease the body back onto the circle)
  const cx = f.x;
  const cy = f.y - SHOULDER_Y_STAND + 1;
  let rx = cx - f.anchorX;
  let ry = cy - f.anchorY;
  const dist = Math.hypot(rx, ry) || 1;
  rx /= dist;
  ry /= dist;
  if (Math.hypot(cx + f.vx * dt - f.anchorX, cy + f.vy * dt - f.anchorY) > f.ropeLen) {
    const vr = f.vx * rx + f.vy * ry;
    if (vr > 0) {
      f.vx -= vr * rx;
      f.vy -= vr * ry;
    }
    const over = Math.max(0, dist - f.ropeLen);
    f.vx -= rx * over * 14;
    f.vy -= ry * over * 14;
  }
  if (Math.abs(f.vx) > 15) f.facing = f.vx > 0 ? 1 : -1;
  integrate(w, f, dt, false);
  aimAtAnchor(f);
  const jumpP = inp.jump && !f.prev.jump;
  if (jumpP || f.stateTime > sw.maxTime) {
    f.airJumps = AIR_JUMPS;
    f.jumping = false;
    if (jumpP) f.vy = Math.min(f.vy, 0) - 150;
    endSpecial(w, f);
  }
}

function enterAim(w: World, f: Fighter, crouched: boolean): void {
  const wasAimRecently = w.time - f.aimEndTime < AIM_MEMORY;
  setState(f, 'aim');
  f.aimHeld = true;
  f.crouchAim = crouched;
  f.h = crouched ? FIGHTER_CROUCH_H : FIGHTER_H;
  const def = activeWeapon(f);
  if (!wasAimRecently) f.aimAngle = def.throw && !def.throw.mine ? THROW_AIM.defaultAngle : 0;
  f.aimVel = 0;
  f.pendingShot = 0;
  f.throwHold = 0;
  if (def.throw?.cook && f.cook < 0) {
    f.cook = def.throw.fuse;
    w.emit({ t: 'pin', f: f.id, weapon: def.id });
  }
  if (def.gun?.spinUp) {
    f.fireCooldown = Math.max(f.fireCooldown, def.gun.spinUp);
    w.emit({ t: 'spinUp', f: f.id });
  }
  if (def.gun?.auto && f.fireCooldown <= 0) fire(w, f);
}

function stAim(w: World, f: Fighter, inp: Intent, e: Edges, dt: number): void {
  const def = activeWeapon(f);
  const g = def.gun;
  const th = def.throw;
  if (!g && !th) {
    setState(f, 'normal');
    return;
  }
  const mx = axis(inp.moveX);
  f.h = f.crouchAim ? FIGHTER_CROUCH_H : FIGHTER_H;

  if (f.aimHeld) {
    if (mx !== 0 && mx !== f.facing) f.facing = mx > 0 ? 1 : -1;
    const my = Math.abs(inp.moveY) > 0.2 ? inp.moveY : 0;
    f.aimVel += (my * AIM_MAX_SPEED - f.aimVel) * Math.min(1, AIM_ACCEL * dt);
    f.aimAngle = clamp(f.aimAngle + f.aimVel * dt, -AIM_LIMIT, AIM_LIMIT);
    f.throwHold += dt;
    if (!inp.attack) {
      f.aimHeld = false;
      f.aimEndTime = w.time;
      f.stateTime = 0;
      if (th) throwIt(w, f);
      else if (g && !g.auto) {
        if (f.fireCooldown <= 0) fire(w, f);
        else f.pendingShot = 0.22;
      }
    } else if (g?.auto && f.fireCooldown <= 0) {
      fire(w, f);
    }
  } else {
    if (e.attackP) {
      enterAim(w, f, f.crouchAim);
      return;
    }
    if (f.pendingShot > 0) {
      f.pendingShot -= dt;
      if (f.fireCooldown <= 0) {
        fire(w, f);
        f.pendingShot = 0;
      }
    } else if (mx !== 0 || f.stateTime > 0.2 || e.jumpP) {
      setState(f, f.crouchAim && f.grounded && inp.moveY > 0.5 ? 'crouch' : 'normal');
      f.crouchAim = false;
      restoreHeight(w, f);
      if (e.jumpP && f.grounded && f.h === FIGHTER_H) doJump(w, f);
      integrate(w, f, dt);
      return;
    }
  }
  if (f.state !== 'aim') return;

  if (f.grounded) f.vx = approach(f.vx, 0, GROUND_DECEL * dt);
  else f.vx = approach(f.vx, 0, AIR_DECEL * dt);
  if (f.jumpBuffer > 0 && (f.grounded || f.coyote > 0) && !f.crouchAim) doJump(w, f);
  if (e.kickP && f.kickCooldown <= 0) {
    f.aimEndTime = w.time;
    startKick(w, f);
    return;
  }
  if (e.interactP) interact(w, f);
  integrate(w, f, dt);
}

export function fire(w: World, f: Fighter): void {
  const def = activeWeapon(f);
  const item = activeItem(f);
  const g = def.gun;
  if (!g || !item) return;
  if (item.ammo <= 0) {
    outOfAmmo(w, f);
    return;
  }
  item.ammo--;
  f.fireCooldown = 1 / g.fireRate;
  f.lastShotTime = w.time;
  const geo = gunGeometry(f, def);
  for (let i = 0; i < g.pellets; i++) {
    const a = f.aimAngle + (g.spread > 0 ? w.rng.range(-g.spread, g.spread) : 0);
    const spd = g.bulletSpeed * (g.pellets > 1 ? w.rng.range(0.85, 1.1) : 1);
    w.spawnBullet({
      x: geo.shoulderX,
      y: geo.shoulderY,
      vx: Math.cos(a) * f.facing * spd,
      vy: Math.sin(a) * spd,
      ox: geo.muzzleX,
      oy: geo.muzzleY,
      owner: f.id,
      weapon: def.id,
      damage: g.damage,
      range: g.range,
      falloff: g.falloff,
      knock: g.knockback,
      ricochet: g.ricochet,
      pierce: g.pierce,
      kind: g.projectile,
      gravity: g.gravity ?? 0,
      explosion: g.explosion ?? null,
      ignite: g.ignite ?? 0,
    });
  }
  f.vx -= geo.dirX * g.recoil;
  if (!f.grounded) f.vy -= geo.dirY * g.recoil * 0.6;
  w.emit({ t: 'shot', f: f.id, weapon: def.id, x: geo.muzzleX, y: geo.muzzleY, angle: Math.atan2(geo.dirY, geo.dirX) });
}

function outOfAmmo(w: World, f: Fighter): void {
  w.emit({ t: 'empty', f: f.id });
  tossWeapon(w, f, f.active, TOSS.speed * 0.8);
  if (f.state === 'aim') {
    f.aimEndTime = w.time;
    setState(f, 'normal');
    restoreHeight(w, f);
  }
}

/** Throw the weapon in a slot as a damaging projectile item. */
export function tossWeapon(w: World, f: Fighter, slot: number, speed: number): void {
  const it = f.inv[slot];
  if (!it || it.id === POKE_BALL) return;
  f.inv[slot] = null;
  const item = w.spawnItem(it.id, it.ammo, it.dur, f.x + f.facing * 6, f.y - 14, f.facing * speed + f.vx * 0.5, -90);
  item.thrownBy = f.id;
  item.thrownDmg = speed > 150 ? TOSS.damage : 0;
  item.noPickupBy = f.id;
  item.noPickupTimer = 0.6;
  item.vrot = f.facing * 18;
  w.emit({ t: 'toss', f: f.id, weapon: it.id });
  selectBestSlot(f);
}

export function selectBestSlot(f: Fighter): void {
  if (f.inv[f.active]) return;
  const order = [SLOT.HEAVY, SLOT.SIDEARM, SLOT.MELEE];
  for (const s of order) {
    if (f.inv[s]) {
      f.active = s;
      return;
    }
  }
  f.active = SLOT.MELEE;
}

export function cycleWeapon(w: World, f: Fighter): void {
  for (let k = 1; k <= f.inv.length; k++) {
    const s = (f.active + k) % f.inv.length;
    if (s === SLOT.MELEE || f.inv[s]) {
      f.active = s;
      break;
    }
  }
  w.emit({ t: 'cycle', f: f.id, weapon: f.inv[f.active]?.id ?? FISTS.id });
}

// ------------------------------------------------------------------ interact / pickup / grab

function interact(w: World, f: Fighter): boolean {
  if (w.gimmicks.cannons.length > 0 && f.grounded && useCannon(w, f)) return true;
  const item = w.findItemNear(f, ITEM_PICKUP_RANGE, f.id);
  if (item) {
    w.pickUp(f, item, true);
    return true;
  }
  if ((f.state === 'normal' || f.state === 'crouch') && f.grounded) {
    const p = findLiftableProp(w, f);
    if (p) {
      liftProp(w, f, p);
      return true;
    }
  }
  if (f.state === 'normal' || f.state === 'crouch') {
    const target = findGrabTarget(w, f);
    if (target) {
      startGrab(w, f, target);
      return true;
    }
  }
  // nothing to pick up or grab: throw the active weapon
  if (f.inv[f.active] && !selectedPartnerBall(f)) {
    tossWeapon(w, f, f.active, TOSS.speed);
    return true;
  }
  return false;
}

function findLiftableProp(w: World, f: Fighter): Prop | null {
  let best: Prop | null = null;
  let bestD = Infinity;
  for (const p of w.props) {
    if (!p.active || p.carriedBy >= 0 || p.fuse >= 0 || p.def.noCarry) continue;
    const dx = p.x - f.x;
    if (Math.abs(dx) > (f.w + p.w) / 2 + 6) continue;
    if (Math.abs(p.y - f.y) > 4) continue; // standing next to it, on the same floor
    if (Math.sign(dx) !== f.facing && Math.abs(dx) > 3) continue;
    if (Math.abs(dx) < bestD) {
      bestD = Math.abs(dx);
      best = p;
    }
  }
  return best;
}

function liftProp(w: World, f: Fighter, p: Prop): void {
  // need room overhead for the prop
  if (w.map.rectSolid(f.x - p.w / 2, f.y - FIGHTER_H - 1 - p.h, f.x + p.w / 2, f.y - FIGHTER_H - 1)) return;
  if (f.h !== FIGHTER_H) {
    if (!hasHeadroom(w.map, f, FIGHTER_H)) return;
    f.h = FIGHTER_H;
    setState(f, 'normal');
  }
  f.carry = p.id;
  p.carriedBy = f.id;
  p.thrownBy = -1;
  w.emit({ t: 'grab', f: f.id, victim: -1 });
}

function throwProp(w: World, f: Fighter, inp: Intent): void {
  const p = w.props.find((q) => q.id === f.carry);
  f.carry = -1;
  if (!p || !p.active) return;
  releaseProp(w, p);
  const up = inp.moveY < -0.5;
  const down = inp.moveY > 0.5;
  p.vx = f.facing * CARRY.throwX * (up ? 0.55 : down ? 0.35 : 1) + f.vx * 0.5;
  p.vy = up ? -330 : down ? -40 : CARRY.throwY;
  p.vrot = f.facing * 9;
  p.thrownBy = f.id;
  p.thrownT = w.time;
  p.lastBy = f.id;
  w.emit({ t: 'throw', f: f.id, victim: -1 });
}

function autoPickup(w: World, f: Fighter): void {
  const item = w.findItemNear(f, 2, f.id, true);
  if (item) w.pickUp(f, item, false);
}

function findGrabTarget(w: World, f: Fighter): Fighter | null {
  let best: Fighter | null = null;
  let bestD = Infinity;
  for (const o of w.fighters) {
    if (o === f || !o.alive || o.gone || o.trainer?.mounted || o.pokemon?.mounted) continue;
    if (o.state === 'grabbed' || o.state === 'roll' || o.state === 'dive' || o.state === 'ledgeClimb' || o.invuln > 0 || superGuard(o)) continue;
    if (!w.settings.friendlyFire && sameTeam(o, f)) continue;
    const dx = o.x - f.x;
    if (Math.abs(o.y - f.y) > 10) continue;
    if (Math.abs(dx) > GRAB_RANGE + o.w / 2) continue;
    if (Math.sign(dx) !== f.facing && Math.abs(dx) > 4) continue;
    if (Math.abs(dx) < bestD) {
      bestD = Math.abs(dx);
      best = o;
    }
  }
  return best;
}

function startGrab(w: World, f: Fighter, v: Fighter): void {
  w.releaseGrab(v);
  setState(f, 'grabbing');
  f.grabTarget = v.id;
  f.grabTimer = 0;
  f.knees = 0;
  f.h = FIGHTER_H;
  setState(v, 'grabbed');
  v.grabbedBy = f.id;
  v.struggle = 0;
  v.aimHeld = false;
  v.h = FIGHTER_H;
  w.emit({ t: 'grab', f: f.id, victim: v.id });
}

function stGrabbing(w: World, f: Fighter, inp: Intent, e: Edges, dt: number): void {
  const v = w.fighters[f.grabTarget];
  if (!v || !v.alive || v.state !== 'grabbed' || v.grabbedBy !== f.id) {
    f.grabTarget = -1;
    setState(f, 'normal');
    return;
  }
  f.grabTimer += dt;
  const mx = axis(inp.moveX);
  if (mx !== 0) f.facing = mx > 0 ? 1 : -1;
  f.vx = approach(f.vx, mx * 45, GROUND_ACCEL * dt);
  integrate(w, f, dt);
  if (!f.alive || f.state !== 'grabbing') return;

  // carry the victim in front
  let vx = f.x + f.facing * 9;
  const vy = f.y - 3;
  if (w.map.rectSolid(vx - v.w / 2, vy - v.h, vx + v.w / 2, vy)) vx = f.x;
  v.px = v.x;
  v.py = v.y;
  v.x = vx;
  v.y = vy;
  v.vx = f.vx;
  v.vy = 0;
  v.facing = f.facing > 0 ? -1 : 1;

  if ((e.attackP || e.interactP) && f.grabTimer > 0.08) {
    throwGrabbed(w, f, v, inp);
  } else if (e.kickP) {
    applyHit(w, v, { damage: GRAB.kneeDamage, kbX: 0, kbY: 0, attacker: f.id, weapon: 'knee', kind: 'melee' });
    f.knees++;
    w.emit({ t: 'kick', f: f.id, air: false });
    if (v.alive && f.knees >= GRAB.maxKnees) throwGrabbed(w, f, v, inp);
  } else if (f.grabTimer > GRAB_TIME_MAX || v.struggle >= GRAB.struggleToEscape) {
    w.releaseGrab(f);
    v.vx = f.facing * 120;
    f.vx = -f.facing * 90;
    w.emit({ t: 'escape', f: v.id });
  }
}

function throwGrabbed(w: World, f: Fighter, v: Fighter, inp: Intent): void {
  const up = inp.moveY < -0.5;
  const down = inp.moveY > 0.5;
  f.grabTarget = -1;
  setState(f, 'normal');
  v.grabbedBy = -1;
  setState(v, 'knockdown');
  v.thrownBy = f.id;
  v.thrownTime = w.time;
  v.lastAttacker = f.id;
  v.lastWeapon = 'throw';
  v.lastHitTime = w.time;
  v.vx = f.facing * THROW_SPEED_X * (up ? 0.55 : 1) + f.vx * 0.5;
  v.vy = up ? -360 : down ? 160 : THROW_SPEED_Y;
  v.grounded = false;
  v.vrot = f.facing * 14;
  applyHit(w, v, { damage: GRAB.throwDamage, kbX: 0, kbY: 0, attacker: f.id, weapon: 'throw', kind: 'throw' });
  w.emit({ t: 'throw', f: f.id, victim: v.id });
}

function stKnockdown(w: World, f: Fighter, dt: number): void {
  f.h = FIGHTER_ROLL_H;
  const thrown = f.thrownBy >= 0 && w.time - f.thrownTime < 1.5;
  if (!f.grounded) f.rot += f.vrot * dt;
  const res = integrate(w, f, dt);
  if (!f.alive) return;

  if (thrown && Math.abs(f.vx) + Math.abs(f.vy) > 200) {
    for (const o of w.fighters) {
      if (o === f || o.id === f.thrownBy || !o.alive || o.gone || f.swingHit.includes(o.id)) continue;
      if (Math.abs(o.x - f.x) > (o.w + f.w) / 2 || o.y - o.h > f.y || o.y < f.y - f.h) continue;
      f.swingHit.push(o.id);
      applyHit(w, o, {
        damage: GRAB.bodyslamDamage,
        kbX: Math.sign(f.vx) * 200,
        kbY: -140,
        attacker: f.thrownBy,
        weapon: 'bodyslam',
        kind: 'bodyslam',
        knockdown: true,
      });
      f.vx *= 0.4;
    }
  }
  if (res.wallX !== 0 && Math.abs(res.impactVx) > GRAB.wallSplatSpeed) {
    const dmg = (Math.abs(res.impactVx) - GRAB.wallSplatSpeed) * GRAB.wallSplatMul + 3;
    w.emit({ t: 'splat', f: f.id, x: f.x + res.wallX * 5, y: f.y - 10, speed: Math.abs(res.impactVx) });
    f.vx = -res.impactVx * 0.3;
    applyHit(w, f, { damage: dmg, kbX: 0, kbY: 0, attacker: -1, weapon: 'wall', kind: 'splat', ignoreInvuln: true });
    if (!f.alive) return;
  }
  if (res.landed) {
    if (res.impactVy > FALL_DAMAGE_SPEED) {
      const dmg = (res.impactVy - FALL_DAMAGE_SPEED) * 0.08 + 4;
      w.emit({ t: 'splat', f: f.id, x: f.x, y: f.y, speed: res.impactVy });
      applyHit(w, f, { damage: dmg, kbX: 0, kbY: 0, attacker: -1, weapon: 'floor', kind: 'splat', ignoreInvuln: true });
      if (!f.alive) return;
    }
    if (res.impactVy > 240) f.vy = -res.impactVy * 0.25;
  }
  if (f.grounded) {
    f.vx *= 0.84;
    f.rot = 0;
    if (f.stateTime > KNOCKDOWN_TIME && Math.abs(f.vx) < 30) {
      f.thrownBy = -1;
      f.swingHit.length = 0;
      setState(f, 'normal');
      f.invuln = Math.max(f.invuln, 0.25);
      restoreHeight(w, f);
    }
  }
}

// ------------------------------------------------------------------ ghosts

function updateGhost(w: World, f: Fighter, inp: Intent): void {
  if (!f.ghost) {
    if (f.stateTime < GHOST_DELAY) return;
    f.ghost = true;
    f.gx = clamp(f.x, TILE, w.map.pxW - TILE);
    f.gy = clamp(f.y - 14, TILE, w.map.pxH - TILE * 2);
    f.gvx = 0;
    f.gvy = -40;
    f.ghostCd = 2;
  }
  const dt = DT;
  if (f.ghostCd > 0) f.ghostCd -= dt;
  const mx = Math.abs(inp.moveX) > 0.25 ? inp.moveX : 0;
  const my = Math.abs(inp.moveY) > 0.25 ? inp.moveY : 0;
  f.gvx = approach(f.gvx, mx * GHOST_SPEED, 500 * dt);
  f.gvy = approach(f.gvy, my * GHOST_SPEED, 500 * dt);
  f.gx = clamp(f.gx + f.gvx * dt, 4, w.map.pxW - 4);
  f.gy = clamp(f.gy + f.gvy * dt, 8, w.map.pxH - 4);
  if (mx !== 0) f.facing = mx > 0 ? 1 : -1;
  const pressed = (inp.attack && !f.prev.attack) || (inp.kick && !f.prev.kick) || (inp.interact && !f.prev.interact);
  if (pressed && f.ghostCd <= 0) poltergeist(w, f);
}

/** BOO: shove everything near the ghost away from it. */
function poltergeist(w: World, f: Fighter): void {
  f.ghostCd = GHOST_COOLDOWN;
  const R = GHOST_RADIUS;
  const push = (x: number, y: number, k: number) => {
    const dx = x - f.gx;
    const dy = y - f.gy;
    const d = Math.hypot(dx, dy);
    if (d > R) return null;
    const s = (1 - d / R) * 0.6 + 0.4;
    return { vx: (Math.sign(dx) || f.facing) * k * s, vy: -k * 0.7 * s };
  };
  for (const p of w.props) {
    if (!p.active) continue;
    const v = push(p.x, p.y - p.h / 2, 240);
    if (v) {
      pushProp(p, v.vx, v.vy);
      if (p.def.anchored && !p.released) damageProp(w, p, 999, -1); // shake the chandelier loose
    }
  }
  for (const it of w.items) {
    if (!it.active) continue;
    const v = push(it.x, it.y, 220);
    if (v) {
      it.vx += v.vx;
      it.vy += v.vy;
      it.grounded = false;
      it.vrot += f.facing * 14;
    }
  }
  for (const o of w.fighters) {
    if (o === f || o.gone) continue;
    const v = push(o.x, o.y - o.h / 2, o.alive ? 140 : 220);
    if (!v) continue;
    o.vx += v.vx;
    o.vy += v.vy;
    o.grounded = false;
  }
  w.emit({ t: 'poltergeist', f: f.id, x: f.gx, y: f.gy });
}

// ------------------------------------------------------------------ corpses

function updateCorpse(w: World, f: Fighter): void {
  const dt = DT;
  f.stateTime += dt;
  f.vy = Math.min(f.vy + GRAVITY * w.gravityAt(f.x, f.y - f.h / 2) * dt, MAX_FALL);
  if (!f.grounded) f.rot += f.vrot * dt;
  moveBody(w.map, f, dt, {}, moveRes);
  conveyorPush(w, f);
  if (moveRes.wallX !== 0) {
    f.vx = -moveRes.impactVx * 0.35;
    f.vrot *= -0.5;
  }
  if (moveRes.landed) {
    if (moveRes.impactVy > 170) {
      f.vy = -moveRes.impactVy * 0.3;
      f.vrot *= 0.6;
      f.grounded = false;
      w.emit({ t: 'corpseLand', x: f.x, y: f.y, speed: moveRes.impactVy });
    }
  }
  if (f.grounded) {
    f.vx *= 0.86;
    // settle lying on the side we were spinning toward
    const target = Math.sin(f.rot) >= 0 ? Math.PI / 2 : -Math.PI / 2;
    const cur = Math.atan2(Math.sin(f.rot), Math.cos(f.rot));
    f.rot = cur + (target - cur) * 0.3;
    f.vrot = 0;
  }
  if (f.y > w.killY + 200) f.gone = true;
}
