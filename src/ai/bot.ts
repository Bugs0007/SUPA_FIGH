// Bot = a Controller that reads the (pure) sim state and outputs an Intent, exactly like a human.
//
//   perceive  — what enemies it can see/hear (line of sight via the tilemap, no wallhacks), memory
//   think     — every `think` seconds pick a goal by utility: fight / loot / heal / flee / roam
//   act       — per tick: navigation motor (path following, scripted jumps), aiming, throwing,
//               melee, dodging, weapon switching, stuck recovery
// Deterministic given its seed (own Rng), so headless balance sims are reproducible.

import type { Controller } from '../input/controllers';
import { sameTeam, underdogMul } from '../sim/combat';
import { AIM_LIMIT, BLOCK, DT, FIGHTER_H, GRAB_RANGE, GRAVITY, HEALTH_MULT, SHOULDER_Y_STAND, TILE } from '../sim/constants';
import { FISTS, KICK, SLOT, THROW_AIM, weaponDef, type MeleeHit, type ThrowStats } from '../sim/data/weapons';
import { POKE_BALL, pokemonStage, type PokemonSpecies } from '../sim/data/pokemon';
import { pokemonAttack, pokemonMelee } from '../sim/data/pokemonAttacks';
import { activeWeapon, airLaunchReady, gunGeometry, rivalSling, slingChainReady, slingFoe, throwOrigin, throwVelocity, type Fighter } from '../sim/fighter';
import { hazardNear } from '../sim/gimmicks';
import { airLaunchOf, REFLECT, LUFFY_ULT, heroDef,
 heroHasFormCombo, bombRange, bombWindup, FORM_COMBO, CLONE_SLINGSHOT, DRAGON_FIST, POWER_ORB, SUPER_WINDOW, superFistFor, type BaseAbility, type HeroDefinition } from '../sim/data/heroes';
import { rosterSpecial } from '../sim/data/rosterSpecials';
import { hasBankedLevels, powerUpReady, amaterasuReach, baseAbility, canReflect, dashDir, canTakeOff, flightFuel, gatlingReach, holdFlies, incomingThreat, superGuard, transformed, ultLevel, ultReady, usesAmaterasu } from '../sim/hero';
import { emptyIntent, type Intent } from '../sim/intent';
import { type Item } from '../sim/item';
import { deployedPartner } from '../sim/pokemon';
import { Rng } from '../sim/rng';
import type { World } from '../sim/world';
import { BOT_DODGE, BOT_ESCAPE, BOT_FIGHT, BOT_GOKU, BOT_POWER_UP, BOT_TEAM, DIFFICULTIES, PERSONALITIES, weaponAi, type Difficulty, type DifficultyDef, type Personality } from './botData';
import { canTeamUlt, comboAllies, TEAM_ULT } from '../sim/teamUlt';
import { HeroMobility, clearHeroLane, dashRoute } from './heroMove';
import { MANEUVERS, navFor, type NavEdge, type NavGraph, type NavNode } from './nav';
import { EYE_FORCE } from '../sim/jirenMoves';

export interface BotOptions {
  difficulty?: Difficulty;
  personality?: Personality;
  seed?: number;
  /** Naruto's shadow clone: only fights (Rasengan), never loots or heals, follows its master */
  clone?: boolean;
}

type Goal =
  | { t: 'fight'; target: number }
  | { t: 'loot'; item: number }
  | { t: 'heal' }
  | { t: 'flee'; x: number; y: number }
  | { t: 'roam'; node: number };

interface Memory {
  x: number;
  y: number;
  t: number;
  seen: boolean;
  /** first time seen in the current sighting (reaction delay) */
  since: number;
}

type Btn = 'jump' | 'attack' | 'kick' | 'interact' | 'cycle' | 'ability';

/** An attack the bot sees coming at it (guard / get away). `eta` = seconds until it lands (rough). */
interface Threat {
  e: Fighter;
  kind: 'melee' | 'pressure' | 'ability' | 'shot' | 'super';
  eta: number;
  /** one decision per attack: same key = same attack */
  key: string;
}

/** A hero move the bot can start right now: which buttons, for how long, and the stick held meanwhile. */
interface HeroPick {
  combo?: boolean;
  hold: 'attack' | 'ability' | 'kick' | 'both';
  ticks: number;
  mx: number;
  my: number;
  weight: number;
}

type DashStats = NonNullable<BaseAbility['dash']>;

/** A hero whose ultimate (at the form it fires at) is a bomb / arrow that flies across the whole map (Kurama Bijudama, Indra's Arrow). */
function farUlt(f: Fighter): boolean {
  const h = heroDef(f.hero);
  const bomb = h?.super.kind === 'bomb' ? h.super.bomb : undefined;
  const lv = ultLevel(f);
  return !!bomb && !bomb.centered && lv > 0 && bombRange(f.hero, bomb, lv) >= BOT_FIGHT.ultFarRange;
}

/** Same as farUlt, but for a hero whose ultimate is not charged yet (it is the kind of ultimate that counts, not the charge). */
function farUltHero(f: Fighter): boolean {
  const h = heroDef(f.hero);
  const bomb = h?.super.kind === 'bomb' ? h.super.bomb : undefined;
  const lv = Math.max(1, ultLevel(f), f.powerLevel, h?.forms.length ?? 0);
  return !!bomb && !bomb.centered && bombRange(f.hero, bomb, lv) >= BOT_FIGHT.ultFarRange;
}

/** Reach (px) of a flying bomb ultimate (Bijudama, Spirit Bomb, Indra's Arrow) at the form it fires at; 0 = no such ultimate. */
function bombUltReach(f: Fighter): number {
  const h = heroDef(f.hero);
  const bomb = h?.super.kind === 'bomb' ? h.super.bomb : undefined;
  const lv = ultLevel(f);
  return bomb && !bomb.centered && lv > 0 ? bombRange(f.hero, bomb, lv) : 0;
}

/** An ultimate that is ready, or will be within `BOT_GOKU.soon` s. */
function ultSoon(f: Fighter): boolean {
  return ultLevel(f) > 0 && f.specialCd <= BOT_GOKU.soon;
}

/** A hero whose ultimate is a flying bomb (whatever its form / charge). */
function o2bomb(f: Fighter): NonNullable<NonNullable<ReturnType<typeof heroDef>>['super']['bomb']> | undefined {
  const h = heroDef(f.hero);
  return h?.super.kind === 'bomb' && f.specialKind === 'bomb' ? h.super.bomb : undefined;
}

function bombHero(f: Fighter): boolean {
  const s = heroDef(f.hero)?.super;
  return s?.kind === 'bomb' && !!s.bomb && !s.bomb.centered;
}

const STUCK_TIME = 1.1;
/** Up / Down stick aim of the fireball / Amaterasu (fighter.ts aimAngle) */
const SECOND_AIM = 0.45;
/** widest angle off straight ahead at which an ultimate locks on (hero.ts ultimateTarget, a little inside it) */
const LOCK_CONE = 0.9;
/** 8-direction stick: past 22.5 deg it is a diagonal, past 67.5 deg straight up / down */
const DIAG = 0.39;
const STEEP = 1.18;

export class BotController implements Controller {
  readonly label: string;
  /** this bot's own copy of its difficulty: the comeback bias nudges a few aggression fields every tick */
  readonly diff: DifficultyDef;
  private readonly baseDiff: DifficultyDef;
  /** the most health (health + form health) each fighter has had: the comeback bias compares shares of it */
  private peakHp = new Map<number, number>();
  /** comeback bias: > 1 = behind (punches faster), < 1 = ahead (slower) */
  private aggr = 1;
  readonly persona: Personality;
  private out = emptyIntent();
  private prev = emptyIntent();
  private rng: Rng;
  private world: World | null = null;
  private graph: NavGraph | null = null;
  private now = 0;
  private nextThink = 0;
  private goal: Goal = { t: 'roam', node: -1 };
  private mem = new Map<number, Memory>();
  private taps = new Set<Btn>();
  // navigation
  private path: { from: number; edge: NavEdge }[] = [];
  private pathIdx = 0;
  private pathGoal = -1;
  private replanAt = 0;
  private script: { edge: NavEdge; from: number; t: number; air: boolean } | null = null;
  private penalties = new Map<string, number>();
  private progressX = 0;
  private progressY = 0;
  private progressT = 0;
  private stuckLevel = 0;
  // combat
  private aimOffset = 0;
  private aimStart = 0;
  private holdTicks = 0;
  private throwAngle: number | null = null;
  private dodged = new WeakMap<object,number>();
  private crouchUntil = 0;
  private meleeNext = 0;
  /** loot goal bookkeeping: give up on items we can't get */
  private lootSince = 0;
  private lootId = -1;
  private ignoreItems = new Map<number, number>();
  /** ticks left to hold ABILITY (charging a ki blast) */
  private chargeTicks = 0;
  private hold: HeroPick['hold'] = 'ability';
  private comboHold = false;
  private evadeUntil=0;
  private evadeDir=1;
  private readonly isClone: boolean;
  /** consecutive ticks the bot sent no input at all while it should be doing something (watchdog) */
  private idleTicks = 0;
  private readonly mobility = new HeroMobility();
  private noPathUntil = 0;
  private unstickUntil = 0;
  private unstickDir = 1;
  // close fights (BOT_FIGHT): stick held while a hero move starts, combo cancels, the guard, making space
  private aimX = 0;
  private aimY = 0;
  private aimTicks = 0;
  private cancelKey = '';
  /** the swing the air launch was last decided for, and the enemy launch the air guard was last decided for */
  private launchKey = '';
  // slingshot chains / counters and Goku's blink flurry
  private slingTicks = 0;
  private slingDir = 1;
  private slingKey = '';
  private flurryLeft = 0;
  private separateAt = 0;
  /**
   * Is `e` committed (cannot dodge a charged ranged attack now)? In hitstun / a knockdown / a move, mid-combo, in the air with no
   * mobility left, cornered at a wall, with every escape tool on cooldown, or crowded by another enemy.
   */
  committed(w: World, f: Fighter, e: Fighter): boolean {
    if (e.state === 'flinch' || e.state === 'knockdown' || e.state === 'grabbed' || e.state === 'special' || e.state === 'melee') return true;
    if (!e.grounded && !e.flying && e.airJumps <= 0) return true;
    if (e.x < BOT_DODGE.wall || e.x > w.map.pxW - BOT_DODGE.wall) return true;
    const b = baseAbility(e);
    const base = !b || e.baseCd > 0 || (!!b.charges && e.baseUsed >= b.charges.max);
    if (base && e.formComboCd > 0 && e.hero) return true;
    for (const o of w.fighters) if (o !== e && o !== f && o.alive && !o.gone && o.master < 0 && !sameTeam(o, e) && Math.hypot(o.x - e.x, o.y - e.y) < BOT_DODGE.cluster) return true;
    return false;
  }

  /** Weight of firing a big ranged attack (an ultimate) at `e` now: much likelier when `e` is committed, unlikely at a fresh enemy who will just dodge. */
  ultTiming(w: World, f: Fighter, e: Fighter): number {
    const skill = this.diff.reflect;
    if (Math.abs(e.x - f.x) < BOT_DODGE.pointBlank) return 1;
    const m = this.committed(w, f, e) ? BOT_DODGE.committedMul : BOT_DODGE.freshMul;
    return 1 + (m - 1) * skill;
  }

  /**
   * A charged ranged attack is coming at us (an ultimate gathering, a Luffy ultimate telegraph, a Kamehameha charging, or an ultimate
   * already flying): get out of the way with whatever the hero has (blink chain, dash, slingshot, run + jump), decided once per attack
   * by difficulty. The charge time is the warning.
   */
  private dodgeCharged(w: World, f: Fighter): boolean {
    if (this.isClone || f.trainer || f.carry >= 0 || this.chargeTicks > 0 || !this.canMove(f)) return false;
    let src: Fighter | null = null;
    let eta = Infinity;
    let key = '';
    for (const o of w.fighters) {
      if (o === f || !o.alive || o.gone || o.master >= 0 || sameTeam(o, f) || o.state !== 'special') continue;
      let left = Infinity, reach = 0;
      if (o.specialKind === 'bomb' && o.charge >= 0) {
        const bomb = heroDef(o.hero)?.super.bomb;
        if (!bomb || bomb.centered) continue;
        left = bombWindup(bomb) - o.stateTime; reach = 700;
      } else if (o.specialKind === 'ultCharge') {
        left = LUFFY_ULT.rise + LUFFY_ULT.charge - o.stateTime; reach = (superFistFor(o.hero, o.powerLevel)?.range ?? 150) + 90;
      } else if (o.specialKind === 'beamCharge' || o.specialKind === 'superCharge') {
        left = 0.3; reach = 420;
      } else continue;
      const aimed = o.lockOn === f.id || (f.x - o.x) * o.facing > 0;
      if (!aimed || Math.abs(o.x - f.x) > reach || Math.abs(o.y - f.y) > 200 || left > BOT_DODGE.lead) continue;
      if (left < eta) { eta = left; src = o; key = o.id + ':' + o.specialKind + ':' + Math.round((w.time - o.stateTime) * 60); }
    }
    // an ultimate already flying at us
    if (!src) {
      const th = incomingThreat(w, f);
      if (th && th.tier === 2 && w.fighters[th.owner]) {
        const t = Math.abs((f.x - th.x) / (th.vx || 1));
        if (t < BOT_DODGE.lead) { src = w.fighters[th.owner]; eta = t; key = 'b' + th.serial; }
      }
    }
    if (!src) return false;
    if (key !== this.dodgeKey) {
      this.dodgeKey = key;
      this.dodgeTake = this.rng.chance(this.diff.reflect);
      this.dodgeAt = this.now + this.diff.reaction * BOT_DODGE.reactMul * this.rng.range(0.5, 1);
    }
    if (!this.dodgeTake || this.now < this.dodgeAt || this.now < this.dodgeCool) return false;
    if (f.hero === 'luffy' && canReflect(f) && src.specialKind !== 'ultCharge') return false; // (the guard does it: reflectStep)
    this.dodgeCool = this.now + BOT_DODGE.gap;
    const away = Math.sign(f.x - src.x) || -f.facing;
    const b = baseAbility(f);
    // Goku: blink out of the line (up and away), then on again
    if (b?.blink && b.charges && f.baseCd <= 0 && f.baseUsed < b.charges.max) {
      this.startMove(f, { hold: 'ability', ticks: 1, mx: away, my: -1, weight: 1 });
      this.flurryLeft = Math.min(1, b.charges.max - f.baseUsed - 1);
      this.flurryAt = this.now + 0.12;
      return true;
    }
    // Sasuke / Naruto Rasengan dash: away
    if (b?.dash && this.dashReady(f)) return this.escapeMove(w, f, src, 'ult');
    // Naruto / Luffy: a slingshot closes the distance (auto-lock on the caster)
    if ((f.hero === 'naruto' || f.hero === 'luffy') && f.formComboCd <= 0 && Math.abs(src.x - f.x) > 90) {
      this.startMove(f, { hold: f.hero === 'naruto' ? 'kick' : 'ability', combo: true, ticks: 2, mx: src.x >= f.x ? 1 : -1, my: 0, weight: 1 });
      return true;
    }
    // everyone: run out of the line and jump (or drop through)
    this.evadeUntil = this.now + 0.5;
    this.evadeDir = away;
    if (f.x < 40) this.evadeDir = 1; else if (f.x > w.map.pxW - 40) this.evadeDir = -1;
    this.out.moveX = this.evadeDir;
    this.out.jump = f.grounded;
    return true;
  }

  private dodgeKey = '';
  private dodgeTake = false;
  private dodgeAt = 0;
  private dodgeCool = 0;

  /** an enemy ultimate is flying or gathering (any enemy tier 2 bullet, or a bomb windup) */
  private ultComing(w: World, f: Fighter): boolean {
    for (const b of w.bullets) if (b.active && b.tier === 2 && b.owner !== f.id && !sameTeam(w.fighters[b.owner] ?? f, f)) return true;
    return w.fighters.some((o) => o !== f && o.alive && o.state === 'special' && o.specialKind === 'bomb' && !sameTeam(o, f));
  }
  private duelSkipWorld: World | null = null;

  private duelSkip = false;
  private ultWindKey = '';

  private ultWindTake = false;

  private flurryAt = 0;
  private airGuardKey = '';
  private cancelOk = false;
  private guardOn = false;
  private guardFrom = 0;
  private guardSeen = 0;
  private guardRest = 0;
  private guardSrc = -1;
  // Gear Fifth: guard up to throw shots back (reflectStep)
  private reflectOn = false;
  private reflectFrom = 0;
  private reflectSeen = 0;
  private reflectRest = 0;
  private reflectFace = 1;
  private reflectPick = new WeakMap<object, number>();
  private beamKey = '';
  private beamTake = false;

  private threatKey = '';
  private threatGo = false;
  private threatAt = 0;
  private threatParry = false;
  /** first swing of each enemy's current combo (tick): one guard decision per combo */
  private comboStart = new Map<number, number>();
  private closeT = 0;
  private exchangeLen = 0;
  private spaceUntil = 0;
  private spaceFrom = -1;
  private spaceNode = -1;
  private spaceRolled = false;
  private rangedUntil = 0;
  private trainerCommandAt = 0;
  private trainerGuardUntil = 0;
  private trainerGuardRest = 0;
  private trainerGuardSource = -1;
  private trainerEscapeAt = 0;
  private trainerEscapeNode = -1;
  private trainerMountUntil = 0;
  // long-range ultimate timing (ultStep): since when it is ready / the enemy is far, and the short reaction beat
  private ultReadySince = -1;
  /** since when a ready bomb ultimate waits for the free-for-all duel (ultDuel) */
  private duelSince = -1;
  private farSince = -1;
  private farDelay = 0;
  private dashCounterKey = '';
  // power-up (BLOCK + PUNCH): when the natural delay ends, and the earliest next try after a press
  private puSpaceAt = 0;
  private puRetry = 0;
  // escape moves (escape / escapeMove): health lost recently, next allowed time, reaction timer; `escapes` counts them (tests / balance)
  private readonly hitLog: { t: number; d: number }[] = [];
  private lastShare = 1;
  private escapeAt = 0;
  private escReact = -1;
  private lastEscapeT = -99;
  escapes = 0;
  escapeWhy = '';

  constructor(
    private getWorld: () => World,
    readonly id: number,
    opts: BotOptions = {},
  ) {
    this.baseDiff = DIFFICULTIES[opts.difficulty ?? 'normal'];
    this.diff = { ...this.baseDiff };
    this.rng = new Rng((opts.seed ?? 1) * 7919 + id * 104729 + 13);
    this.persona = opts.personality ?? PERSONALITIES[this.rng.int(0, PERSONALITIES.length - 1)];
    this.label = 'BOT';
    this.isClone = !!opts.clone;
  }

  // ------------------------------------------------------------------ main

  poll(): Intent {
    const w = this.getWorld();
    if (w !== this.world) this.reset(w);
    const o = this.out;
    o.moveX = 0;
    o.moveY = 0;
    o.jump = false;
    o.attack = false;
    o.kick = false;
    o.interact = false;
    o.cycle = false;
    o.gadget = false;
    o.ability = false;
    o.block = false;
    const f = w.fighters[this.id];
    if (f && f.alive && !f.gone) {
      this.now = w.time;
      this.perceive(w, f);
      this.trackPressure(f);
      this.comeback(w, f);
      if (!f.trainer && f.hero === 'luffy' && !this.isClone && this.ultComing(w, f) && this.reflectStep(w, f)) {
        // (the rubber guard first: a power-up / escape never walks into an incoming ultimate)
      } else if (!f.trainer && this.counterUltimate(w, f)) {

        // (answered an enemy ultimate with ours this tick)
      } else if (!f.trainer && this.teamUltStep(w, f)) {
        // (the team combo: Naruto calls his allies / holds the charge, the allies wait in the stack)
      } else if (!f.trainer && this.powerUp(w, f)) {
        // (pressed BLOCK + PUNCH: the banked form comes now, or an escape move made space first)
      } else if (!f.trainer && this.escape(w, f)) {
        // (pressured: a dash / blink away; the power-up, a far ultimate or a new attack follows)
      } else if (!f.trainer && this.counterDash(w, f)) {
        // (an enemy Rasengan / Chidori is coming: ours goes out to meet it, the orbs clash)
      } else if (!f.trainer && this.dodgeCharged(w, f)) {
        // (a charged ranged attack is coming: out of the way)
      } else if (!f.trainer && this.ultAtLuffy(w, f)) {
        // (the ultimate goes at Luffy across the room: he bounces it back)
      } else if (!f.trainer && this.slingStep(w, f)) {

        // (a slingshot chain, or a slingshot answering an enemy slingshot)
      } else if (!f.trainer && this.kameLaunch(w, f)) {
        // (Goku threw an enemy far away with the Kamehameha: the Spirit Bomb goes at once, the enemy answers with its own)
      } else if (!f.trainer && this.gokuVsMany(w, f)) {
        // (Goku against several enemies: out of a cluster, or the ultimate into one)
      } else if (!f.trainer && this.blinkFlurry(w, f)) {
        // (Goku: a flicker of instant transmissions around an enemy, or out of an ultimate's way)
      } else if (!f.trainer && this.airLaunch(w, f)) {
        // (two punches landed: launched the enemy)
      } else {
        if (!f.trainer && this.now >= this.nextThink) {
          this.nextThink = this.now + this.diff.think * this.rng.range(0.8, 1.2);
          this.think(w, f);
        }
        if (f.trainer) this.actTrainer(w, f);
        else this.act(w, f);
        if (!f.trainer) this.airGuard(w, f);
      }
      this.applyTaps();
      if (f.flying && !this.mobility.active && o.moveY === 0) o.moveY = 1; // flight only ends on landing: sink when nothing else steers
      this.watchdog(w, f);
    } else if (f && f.ghost) {
      this.haunt(w, f);
      this.applyTaps();
    }
    this.prev.moveX = o.moveX;
    this.prev.moveY = o.moveY;
    this.prev.jump = o.jump;
    this.prev.attack = o.attack;
    this.prev.kick = o.kick;
    this.prev.interact = o.interact;
    this.prev.cycle = o.cycle;
    this.prev.gadget = o.gadget;
    this.prev.ability = o.ability;
    this.prev.block = o.block;
    return o;
  }

  /** Health + form health of a fighter as a share of the most it has had. */
  private hpShare(f: Fighter): number {
    const total = f.hp + f.formHp;
    const peak = Math.max(this.peakHp.get(f.id) ?? 0, total, 1);
    this.peakHp.set(f.id, peak);
    return Math.max(0, total) / peak;
  }

  /**
   * Comeback bias (hero duels, bots only): the bot that is clearly ahead in health plays a bit less aggressively, the
   * one behind a bit more, so a duel stays close. Mild and deterministic (no dice): it only scales a few chances.
   */
  private comeback(w: World, f: Fighter): void {
    const b = this.baseDiff;
    const d = this.diff;
    let lead = 0;
    // (a shadow clone follows its master's lead: the clones are most of a summoner's extra damage)
    const ref = f.master >= 0 ? w.fighters[f.master] : f;
    if (ref?.hero && ref.alive && !ref.pokemon && !f.trainer) {
      let e: Fighter | null = null;
      for (const o of w.fighters) if (o !== ref && o.alive && !o.gone && o.master < 0 && o.hero && !sameTeam(o, ref) && (!e || Math.hypot(o.x - ref.x, o.y - ref.y) < Math.hypot(e.x - ref.x, e.y - ref.y))) e = o;
      if (e) lead = this.hpShare(ref) - this.hpShare(e);
    }

    const k = Math.max(-1, Math.min(1, lead / BOT_FIGHT.comebackRange));
    const m = 1 - BOT_FIGHT.comebackSwing * k; // ahead: < 1, behind: > 1
    this.aggr = m;

    d.heroMove = Math.min(0.9, b.heroMove * m);
    d.airLaunch = Math.min(0.97, b.airLaunch * m);
    d.comboCancel = Math.min(0.97, b.comboCancel * m);
    d.throwChance = Math.min(0.97, b.throwChance * m);
    d.disengage = Math.min(0.97, b.disengage / m); // (ahead: backs off more often)
    // defence goes the other way: a leader guards and dodges a bit less, the one behind a bit more
    const g = 1 + BOT_FIGHT.comebackGuard * -k;
    d.block = Math.min(0.97, b.block * g);
    d.dodge = Math.min(0.97, b.dodge * g);
    d.parry = Math.min(0.97, b.parry * g);
    d.airGuard = Math.min(0.97, b.airGuard * g);

  }

  /**
   * Last line of defense against a frozen bot
 (two fighters standing inside each other, a state we never
   * handled...): if it sends no input for 1.5 s while alive and free to act, walk/jump somewhere random for
   * a moment and pick a new goal.
   */
  private watchdog(w: World, f: Fighter): void {
    const o = this.out;
    const free = f.state === 'normal' || f.state === 'crouch' || f.state === 'climb';
    const quiet = !o.moveX && !o.moveY && !o.jump && !o.attack && !o.kick && !o.ability && !o.interact && !o.cycle && !o.gadget && !o.block;
    if (!free || !quiet || this.taps.size > 0 || this.chargeTicks > 0 || this.now < this.unstickUntil) {
      this.idleTicks = 0;
      return;
    }
    if (++this.idleTicks < 90) return;
    this.idleTicks = 0;
    this.unstickUntil = this.now + 0.7;
    this.unstickDir = this.rng.sign();
    this.goal = { t: 'roam', node: -1 };
    this.nextThink = this.now;
    this.script = null;
    this.path = [];
    void w;
  }

  private reset(w: World): void {
    this.world = w;
    this.puSpaceAt = 0;
    this.puRetry = 0;
    this.hitLog.length = 0;
    this.lastShare = 1;
    this.escapeAt = 0;
    this.escReact = -1;
    this.lastEscapeT = -99;
    this.graph = navFor(w.def);
    this.mem.clear();
    this.taps.clear();
    this.path = [];
    this.pathGoal = -1;
    this.script = null;
    this.penalties.clear();
    this.goal = { t: 'roam', node: -1 };
    this.nextThink = 0;
    this.throwAngle = null;
    this.holdTicks = 0;
    // Every timestamp below is in world time, which restarts at 0 each round: a value left over from the
    // previous round (e.g. crouchUntil = 18 s) would freeze the bot (crouching / unable to melee) for ages.
    this.now = 0;
    this.pathIdx = 0;
    this.replanAt = 0;
    this.progressX = 0;
    this.progressY = 0;
    this.progressT = 0;
    this.stuckLevel = 0;
    this.aimOffset = 0;
    this.aimStart = 0;
    this.crouchUntil = 0;
    this.meleeNext = 0;
    this.lootSince = 0;
    this.lootId = -1;
    this.ignoreItems.clear();
    this.chargeTicks = 0;
    this.comboHold = false;
    this.evadeUntil=0;
    this.hazardNodes.clear();
    this.prev = emptyIntent();
    this.idleTicks = 0;
    this.unstickUntil = 0;
    this.mobility.reset();
    this.noPathUntil = 0;
    this.aimTicks = 0;
    this.cancelKey = '';
    this.guardOn = false;
    this.guardFrom = this.guardSeen = this.guardRest = 0;
    this.guardSrc = -1;
    this.reflectOn = false;
    this.reflectFrom = this.reflectSeen = this.reflectRest = 0;
    this.threatKey = '';
    this.threatGo = false;
    this.threatAt = 0;
    this.comboStart.clear();
    this.closeT = 0;
    this.exchangeLen = 0;
    this.spaceUntil = 0;
    this.spaceFrom = -1;
    this.rangedUntil = 0;
    this.trainerCommandAt = this.trainerGuardUntil = this.trainerGuardRest = this.trainerEscapeAt = 0;
    this.trainerEscapeNode = -1;
    this.trainerMountUntil = 0;
    this.trainerGuardSource = -1;
    this.ultReadySince = -1;
    this.duelSince = -1;
    this.farSince = -1;

  }

  /** Request a button press; it's delivered as a clean edge (released the tick before if needed). */
  private tap(b: Btn): void {
    this.taps.add(b);
  }

  private applyTaps(): void {
    for (const b of this.taps) {
      if (this.prev[b]) {
        this.out[b] = false; // release first, press next tick
      } else {
        this.out[b] = true;
        this.taps.delete(b);
      }
    }
  }

  /** Dead bot in Brawl: drift toward the nearest living enemy and BOO them when it's charged. */
  private haunt(w: World, f: Fighter): void {
    let best: Fighter | null = null;
    let bestD = Infinity;
    for (const e of w.fighters) {
      if (!e.alive || e.gone || sameTeam(e, f)) continue;
      const d = Math.hypot(e.x - f.gx, e.y - 10 - f.gy);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    if (!best) return;
    const dx = best.x - f.gx;
    const dy = best.y - 12 - f.gy;
    this.out.moveX = Math.abs(dx) > 8 ? Math.sign(dx) : 0;
    this.out.moveY = Math.abs(dy) > 8 ? Math.sign(dy) : 0;
    if (bestD < 36 && f.ghostCd <= 0 && this.rng.chance(0.05)) this.tap('attack');
  }

  // ------------------------------------------------------------------ perception

  private perceive(w: World, f: Fighter): void {
    const eyeY = f.y - f.h + 4;
    for (const e of w.fighters) {
      if (e === f || !e.alive || e.gone || e.trainer?.mounted || e.pokemon?.move === 'recall' || sameTeam(e, f)) {
        this.mem.delete(e.id);
        continue;
      }
      const dx = e.x - f.x;
      const dy = e.y - e.h / 2 - eyeY;
      const d = Math.hypot(dx, dy);
      let sees = d < 70; // close enough to hear/feel
      if (!sees && d < this.diff.sight && (this.now * 60 + e.id) % 4 < 1) {
        sees = w.map.clearShot(f.x, eyeY, e.x, e.y - e.h / 2);
      } else if (!sees && d < this.diff.sight) {
        const m = this.mem.get(e.id);
        sees = !!m && m.seen && this.now - m.t < 0.1; // keep last tick's result between checks
      }
      if (!sees && d < 650 && w.time - e.lastShotTime < 0.25) sees = true; // heard a shot
      if (w.suddenDeath > 0) sees = true; // sudden death reveals everyone
      const m = this.mem.get(e.id);
      if (sees) {
        this.mem.set(e.id, { x: e.x, y: e.y, t: this.now, seen: true, since: m && m.seen ? m.since : this.now });
      } else if (m) {
        m.seen = false;
        if (this.now - m.t > 5) this.mem.delete(e.id);
      }
    }
  }

  private visible(id: number): boolean {
    const m = this.mem.get(id);
    return !!m && m.seen && this.now - m.since >= this.diff.reaction;
  }

  // ------------------------------------------------------------------ decisions

  private think(w: World, f: Fighter): void {
    const g = this.graph!;
    const here = g.nearest(f.x, f.y);
    if (!here) return;
    this.refreshBlocked(w);
    const costs = g.costsFrom(here.id, 20, this.edgeCost);

    // danger first
    const danger = this.danger(w, f);
    if (danger) {
      this.goal = { t: 'flee', x: danger.x, y: danger.y };
      return;
    }

    // heal
    const kit = f.inv[SLOT.GADGET];
    if (!this.isClone && kit?.id === 'medkit' && f.hp < (35 + 30 * this.persona.caution) * HEALTH_MULT) {
      this.goal = { t: 'heal' };
      return;
    }

    // best target: known enemies, closer & weaker & visible preferred
    let target = -1;
    let targetScore = -Infinity;
    for (const [id, m] of this.mem) {
      const e = w.fighters[id];
      if (!e || !e.alive) continue;
      const node = g.nearest(m.x, m.y);
      const travel = node ? costs[node.id] : Infinity;
      const dist = Math.hypot(m.x - f.x, m.y - f.y);
      const crowded = f.hero === 'goku' && !this.isClone && e.master < 0 && underdogMul(w, f, 'deal') > 1 ? w.fighters.filter((o) => o !== e && o !== f && o.alive && !o.gone && o.master < 0 && !sameTeam(o, f) && Math.hypot(o.x - e.x, o.y - e.y) <= BOT_GOKU.isolateDist).length : 0;
      // (Goku goes for Naruto when the Kamehameha throw and the team combo are both possible: the signature moment)
      const launchBonus = f.hero === 'goku' && !this.isClone && e.hero === 'naruto' && e.master < 0 && f.secondCd <= BOT_GOKU.soon && ultSoon(f) && ultSoon(e)
        && w.fighters.some((a) => a !== e && a.alive && !a.gone && a.master < 0 && !!a.hero && sameTeam(a, e) && ultSoon(a)) ? BOT_GOKU.launchTargetBonus : 0;
      const score = launchBonus - crowded * BOT_GOKU.isolatePenalty - dist / 100 - Math.min(travel, 20) * 0.5 + (m.seen ? 2 : 0) - e.hp * (3 / HEALTH_MULT) / 50
 - (e.master >= 0 && !e.pokemon ? BOT_FIGHT.cloneTargetPenalty : 0) + (f.lastAttacker === id && w.time-f.lastHitTime < BOT_FIGHT.retaliationTime ? BOT_FIGHT.retaliationWeight : 0) - (this.now - m.t);
      if (score > targetScore) {
        targetScore = score;
        target = id;
      }
    }

    // best item: value gain over what we'd replace, divided by travel time
    let item = -1;
    let itemScore = 0;
    const mine = this.bestWeaponValue(f);
    for (let i = 0; i < w.items.length && !this.isClone; i++) {
      const it = w.items[i];
      if (!it.active || it.live || it.thrownDmg > 0) continue;
      if ((this.ignoreItems.get(it.id) ?? -1) > this.now) continue;
      const def = weaponDef(it.weaponId);
      if (def.gun && it.ammo <= 0) continue;
      const node = g.nearest(it.x, it.y);
      let travel=node?costs[node.id]:Infinity;
      if(it.weaponId===POWER_ORB){
        const shortcut=dashRoute(w,f,it.x,it.y,true);
        if(shortcut)travel=Math.min(travel,shortcut.seconds+(ultLevel(f)>0?SUPER_WINDOW:0));
        if(f.hero==='naruto'&&transformed(f)&&f.formComboCd<=0&&Math.hypot(it.x-f.x,it.y-f.y)<=FORM_COMBO.range&&clearHeroLane(w,f,it.x,it.y))travel=Math.min(travel,CLONE_SLINGSHOT.windup+Math.hypot(it.x-f.x,it.y-f.y)/CLONE_SLINGSHOT.speed);
      }
      if(!Number.isFinite(travel))continue;
      const ai = weaponAi(it.weaponId);
      const cur = f.inv[def.slot];
      let gain = ai.value - (cur ? weaponAi(cur.id).value : 0);
      if (def.powerup) gain = ai.value;
      // power orbs: heroes want every one (each is another form level); anyone else still takes them (and denies them)
      if (it.weaponId === POWER_ORB) gain = f.hero ? ai.value + 30 : ai.value;
      if (def.gadget?.kind === 'medkit') gain += (100 - f.hp) * 0.4;
      if (ai.kind === 'melee') gain += this.persona.meleeLove;
      if (gain <= 3) continue;
      const score = (gain * (0.4 + this.persona.greed)) / (1 + travel * 1.5);
      if (score > itemScore) {
        itemScore = score;
        item = i;
      }
    }

    // a Naruto / Goku with a ready ultimate often picks the Luffy who can bounce it (the bounce is the show)
    if (!this.isClone && ultReady(f) && (f.hero === 'naruto' || f.hero === 'goku') && this.rng.chance(BOT_FIGHT.ultAtLuffy)) {
      const lf = w.fighters.find((o) => o.hero === 'luffy' && o.alive && !o.gone && o.master < 0 && !sameTeam(o, f) && this.visible(o.id));
      if (lf) target = lf.id;
    }
    const primary = target >= 0 ? deployedPartner(w, w.fighters[target]) : undefined;

    if (primary && this.visible(primary.id)) target = primary.id;
    let fightScore = target >= 0 ? (8 + mine * 0.25) * (0.4 + this.persona.aggression) * (this.visible(target) ? 1.5 : 1) : 0;
    // comeback bias: the clones of a clearly leading master hang back with it
    if (this.isClone && this.aggr < BOT_FIGHT.cloneHoldAggr) fightScore = 0;

    // mode objective (King of the Hill): get on it and stay on it
    const obj = w.objective;
    if (obj) {
      const inside = f.x >= obj.x && f.x <= obj.x + obj.w && f.y - f.h / 2 >= obj.y && f.y - f.h / 2 <= obj.y + obj.h;
      const closeFight = target >= 0 && this.visible(target) && Math.hypot((this.mem.get(target)?.x ?? 0) - f.x, (this.mem.get(target)?.y ?? 0) - f.y) < 120;
      if (!closeFight && (!inside || target < 0 || this.rng.chance(0.7))) {
        const n = g.nearest(obj.x + obj.w / 2, obj.y + obj.h);
        if (n) {
          this.goal = { t: 'roam', node: n.id };
          return;
        }
      }
    }
    // unarmed bots want a weapon badly (unless the enemy is right here)
    const close = target >= 0 && Math.hypot((this.mem.get(target)?.x ?? 0) - f.x, (this.mem.get(target)?.y ?? 0) - f.y) < 40;
    const lootScore = item >= 0 ? itemScore * (mine === 0 && !close ? 4 : mine < 30 ? 2 : 1) : 0;

    if (target >= 0 && fightScore >= lootScore) this.goal = { t: 'fight', target };
    else if (item >= 0) {
      const id = w.items[item].id;
      if (id !== this.lootId) {
        this.lootId = id;
        this.lootSince = this.now;
      } else if (this.now - this.lootSince > 8) {
        // can't get it (unreachable since the map changed, someone camping it...): forget it a while
        this.ignoreItems.set(id, this.now + 15);
        this.lootId = -1;
        this.goal = { t: 'roam', node: -1 };
        return;
      }
      this.goal = { t: 'loot', item: id };
    }
    else if (this.isClone) {
      // no enemy in mind: stay with the master
      const m = w.fighters[f.master];
      const n = m && m.alive ? g.nearest(m.x, m.y) : null;
      this.goal = { t: 'roam', node: n ? n.id : -1 };
    } else if (this.goal.t !== 'roam' || this.goal.node < 0 || this.atNode(f, this.goal.node)) {
      // roam toward weapon spawns and random reachable spots
      const pts = w.parsed.weaponSpawns;
      let node: NavNode | null = null;
      if (pts.length > 0 && this.rng.chance(0.6)) {
        const p = pts[this.rng.int(0, pts.length - 1)];
        node = g.nearest(p.x, p.y);
      }
      if (!node) {
        const cands = g.nodes.filter((n) => n.stand && costs[n.id] < 20);
        node = cands.length ? cands[this.rng.int(0, cands.length - 1)] : null;
      }
      this.goal = { t: 'roam', node: node ? node.id : -1 };
    }
  }

  private bestWeaponValue(f: Fighter): number {
    let best = 0;
    for (const it of f.inv) {
      if (!it) continue;
      const def = weaponDef(it.id);
      if (def.gun && it.ammo <= 0) continue;
      best = Math.max(best, weaponAi(it.id).value);
    }
    return best;
  }

  /** Something about to explode / burn next to us: returns its position. */
  private danger(w: World, f: Fighter): { x: number; y: number } | null {
    const cy = f.y - f.h / 2;
    const hz = hazardNear(w, f);
    if (hz) return { x: hz.x + hz.w / 2, y: hz.y + hz.h / 2 };
    for (const it of w.items) {
      if (!it.active || !it.live) continue;
      const th = weaponDef(it.weaponId).throw;
      if (!th) continue;
      const r = (th.explosion?.radius ?? 30) + 12;
      const d = Math.hypot(it.x - f.x, it.y - cy);
      if (d > r) continue;
      if (it.fuse >= 0 && it.fuse < 2.2) return { x: it.x, y: it.y };
      if (th.impact && it.thrownBy !== f.id && !it.grounded) return { x: it.x, y: it.y };
    }
    for (const p of w.props) {
      if (p.active && p.fuse >= 0 && Math.hypot(p.x - f.x, p.y - f.y) < (p.def.explosion?.radius ?? 40) + 10) return { x: p.x, y: p.y };
    }
    if (f.burn <= 0) {
      for (const p of w.fires) if (p.active && Math.abs(p.x - f.x) < 14 && Math.abs(p.y - f.y) < 14) return { x: p.x, y: p.y };
    }
    return null;
  }

  private atNode(f: Fighter, node: number): boolean {
    const n = this.graph!.nodeUnder(f.x, f.y, f.w / 2);
    return !!n && n.id === node;
  }

  /** Nodes currently occupied by props (refreshed each decision): passable, but awkward. */
  private blocked = new Set<number>();
  private hazardNodes = new Set<number>();

  private refreshBlocked(w: World): void {
    this.blocked.clear();
    const g = this.graph!;
    // hazard footprints (whole sweep) are always expensive: timing is hard to predict
    for (const h of w.gimmicks.hazards) {
      const d = h.def;
      for (let ty = Math.floor(d.y); ty < Math.ceil(d.y + d.h) + 1; ty++) {
        for (let tx = Math.floor(d.x); tx < Math.ceil(d.x + d.w + (d.sweep ?? 0)); tx++) {
          const n = g.at(tx, ty);
          if (n) this.hazardNodes.add(n.id);
        }
      }
    }
    for (const p of w.props) {
      if (!p.active || p.carriedBy >= 0 || !p.grounded) continue;
      const n = g.nodeUnder(p.x, p.y, p.w / 2);
      if (n) this.blocked.add(n.id);
    }
  }

  /** Path cost additions: edges that failed before, and cells blocked by props. */
  private edgeCost = (from: number, e: NavEdge): number => {
    return (this.penalties.get(from + ':' + e.to) ?? 0) + (this.blocked.has(e.to) ? 1.5 : 0) + (this.hazardNodes.has(e.to) ? 3 : 0);
  };

  // ------------------------------------------------------------------ per-tick behavior

  /** Ash stays behind the fight and sends commands; he never falls through to the brawler controller. */
  private actTrainer(w: World, f: Fighter): void {
    const o = this.out;
    const t = f.trainer!;
    if (f.state === 'grabbed') {
      if (w.tick % 2 === 0) this.tap('jump');
      else this.tap('attack');
      return;
    }
    if (f.state === 'ledge') {
      o.moveX = f.facing;
      return;
    }
    if (f.carry >= 0) {
      this.tap('attack');
      return;
    }
    const deployed = w.fighters[t.active];
    const partner = deployed?.alive && !deployed.gone && deployed.pokemon?.move !== 'recall' ? deployed : undefined;
    const target = this.trainerTarget(w, f);
    if (!partner) {
      // A defeated team gives Ash no offensive plan. Use cover and escape routes while a ball recovers.
      this.trainerRun(w, f, target);
      const ready = (t.team ?? [t]).filter(member => member.cooldown <= 0);
      const selected = ready.find(member => member.species === t.species) ?? ready[0];
      if (selected && this.canMove(f)) {
        const ball = this.trainerBall(f, selected.species);
        if (ball >= 0 && this.select(w, f, ball)) this.tap('attack');
      }
      return;
    }

    const p = partner.pokemon!;
    const ball = this.trainerBall(f, p.species);
    if (ball >= 0 && f.active !== ball) {
      this.select(w, f, ball);
      this.trainerRun(w, f, target);
      return;
    }
    if (p.recalling) {
      const source = w.fighters[this.trainerGuardSource] ?? target;
      const face = source ? Math.sign(source.x - f.x) || f.facing : f.facing;
      o.moveX = f.facing !== face ? face : 0;
    } else if (t.mounted) {
      const goal = target ?? this.trainerOrb(w, f, partner);
      if (goal) {
        const dx = goal.x - partner.x;
        o.moveX = Math.abs(dx) > 180 ? Math.sign(dx) : Math.abs(dx) < 90 ? -Math.sign(dx) : 0;
        o.moveY = pokemonStage(p.species, p.stage).flies ? Math.max(-1, Math.min(1, (goal.y - partner.y) / 60)) : 0;
      }
    } else if (target) {
      const distance = Math.hypot(target.x - f.x, target.y - f.y);
      if (distance < 125) this.trainerRun(w, f, target);
      else if (distance > 285 || !this.mem.get(target.id)?.seen) {
        const standOff = target.x + Math.sign(f.x - target.x || -f.facing) * 195;
        this.navigate(w, f, standOff, target.y, false);
      }
    } else this.trainerExplore(w, f);

    if (!this.canMove(f)) return;
    const danger = this.threat(w, f) ?? this.threat(w, partner);
    const stage = pokemonStage(p.species, p.stage);
    // A large flying partner can carry Ash to a fight on another level; small partners never enter this plan.
    if (!t.mounted && stage.rideable && stage.flies && target && this.visible(target.id)
      && target.y < f.y - 70 && Math.abs(target.x - f.x) > 80 && !danger
      && this.now >= this.trainerMountUntil && (p.move === 'follow' || p.move === 'guard') && !p.recalling) {
      this.trainerMountUntil = this.now + 2.4;
    }
    if (!t.mounted && this.now < this.trainerMountUntil && !danger) {
      o.block = true;
      return;
    }
    if (t.mounted || danger) this.trainerMountUntil = 0;
    if (this.now < this.trainerGuardUntil) {
      o.block = true;
      const source = w.fighters[this.trainerGuardSource] ?? danger?.e ?? target;
      const face = source ? Math.sign(source.x - f.x) || f.facing : f.facing;
      o.moveX = f.facing !== face ? face : 0;
      return;
    }
    // A short guard command makes the partner physically return. It cannot accidentally become a mount hold.
    if (danger && danger.eta < 0.3 && this.now >= this.trainerGuardRest && !p.recalling
      && p.move !== 'release' && p.move !== 'evolve' && this.rng.chance(this.diff.block)) {
      this.trainerGuardUntil = this.now + 0.14;
      this.trainerGuardRest = this.now + 1.1;
      this.trainerGuardSource = danger.e.id;
      o.block = true;
      const face = Math.sign(danger.e.x - f.x) || f.facing;
      o.moveX = f.facing !== face ? face : 0;
      return;
    }
    if (p.recalling || p.move === 'release' || p.move === 'evolve' || p.move === 'mount') return;
    if (p.move === 'punch' && p.fired && partner.combo < 2 && target?.alive
      && Math.abs(target.x - partner.x) < (partner.w + target.w) / 2 + pokemonMelee(p.species, p.stage, false).reach + 14
      && this.now >= this.trainerCommandAt) {
      this.tap('attack');
      this.trainerCommandAt = this.now + 0.12;
      return;
    }
    if (p.move !== 'follow' && p.move !== 'guard' && p.move !== 'carry') return;
    if (this.now < this.trainerCommandAt) return;

    const orb = this.trainerOrb(w, f, partner);
    if (orb && t.dashCd <= 0 && (p.stage < pokemonStage(p.species, p.stage).maxStage || partner.hp < partner.maxHp * 0.75)) {
      o.moveY = -1;
      this.tap('kick');
      this.trainerCommandAt = this.now + Math.max(0.2, this.diff.think);
      return;
    }
    if (!target || !this.visible(target.id)) return;
    if (target.invuln > 0.35) return;
    const sy = partner.y - partner.h * 0.55;
    const ty = target.y - target.h * 0.5;
    const distance = Math.hypot(target.x - partner.x, ty - sy);
    const clear = w.map.clearShot(partner.x, sy, target.x, ty)
      && w.map.clearShot(f.x, f.y - f.h * 0.55, target.x, ty);
    const guard = this.facesGuard(partner, target);
    const choices: { button: 'attack' | 'ability' | 'kick' | 'both'; weight: number }[] = [];
    const shot = pokemonAttack(p.species, p.stage, 'shot');
    const ultimate = pokemonAttack(p.species, p.stage, 'ultimate');
    const toss = p.species === 'charmander' && p.stage === 2;
    const skyClear = ultimate.kind !== 'thunder' && ultimate.kind !== 'meteor'
      || w.map.clearShot(target.x, Math.max(1, ty - 120), target.x, ty);
    if (t.ultimateCd <= 0 && clear && distance <= (toss ? 135 : ultimate.range)
      && skyClear && (!toss || !guard) && (ultimate.kind !== 'ground' || target.grounded)) {
      choices.push({ button: 'both', weight: guard ? 6 : 3.6 });
    }
    if (t.shotCd <= 0 && clear && distance <= shot.range) {
      choices.push({ button: 'ability', weight: distance > 80 ? 3 : 1.3 });
    }
    if (t.dashCd <= 0 && distance < 225 && (!guard || p.species === 'squirtle')) {
      choices.push({ button: 'kick', weight: 2 });
    }
    // Main attack sends the Pokémon to the enemy even when its ranged moves cannot reach yet.
    choices.push({ button: 'attack', weight: distance < 70 ? 3 : choices.length ? 0.8 : 4 });
    let pick = this.rng.range(0, choices.reduce((sum, choice) => sum + choice.weight, 0));
    const chosen = choices.find(choice => (pick -= choice.weight) <= 0) ?? choices[choices.length - 1];
    if (chosen.button === 'both') {
      this.tap('ability');
      this.tap('kick');
    } else this.tap(chosen.button);
    this.trainerCommandAt = this.now + Math.max(0.12, this.diff.think * this.rng.range(0.8, 1.2));
  }

  private trainerBall(f: Fighter, species: PokemonSpecies): number {
    return f.inv.findIndex(item => item?.id === POKE_BALL && (item.pokemon ?? f.trainer?.species) === species);
  }

  private trainerTarget(w: World, f: Fighter): Fighter | undefined {
    let result: Fighter | undefined;
    let score = Infinity;
    for (const [id, memory] of this.mem) {
      const enemy = w.fighters[id];
      if (!enemy?.alive || enemy.gone || this.now - memory.t > 2.5) continue;
      const primary = deployedPartner(w, enemy);
      if (primary && this.mem.get(primary.id)?.seen) continue;
      const distance = Math.hypot(memory.x - f.x, memory.y - f.y) + (memory.seen ? 0 : 100);
      if (distance < score) { score = distance; result = enemy; }
    }
    return result;
  }

  private trainerOrb(w: World, f: Fighter, partner: Fighter): Item | undefined {
    if (w.settings.noPickups) return undefined;
    let result: Item | undefined;
    let distance = 350;
    for (const item of w.items) {
      if (!item.active || item.weaponId !== POWER_ORB) continue;
      const d = Math.hypot(item.x - partner.x, item.y - partner.y);
      if (d >= distance || !w.map.clearShot(partner.x, partner.y - partner.h / 2, item.x, item.y - item.h / 2)) continue;
      if (this.mem.size && this.trainerTarget(w, f) && Math.abs(item.x - f.x) < 12 && Math.abs(item.y - f.y) < 12) continue;
      distance = d;
      result = item;
    }
    return result;
  }

  /** Reachable escape nodes value distance from every known enemy and cover over a direct charge. */
  private trainerRun(w: World, f: Fighter, enemy?: Fighter): void {
    this.taps.delete('attack');
    this.taps.delete('ability');
    this.taps.delete('kick');
    this.chargeTicks = this.aimTicks = 0;
    this.mobility.cancel(this.now);
    const g = this.graph!;
    const here = g.nearest(f.x, f.y);
    if (!here) return;
    const danger = this.danger(w, f);
    if (this.now >= this.trainerEscapeAt || this.trainerEscapeNode < 0 || this.atNode(f, this.trainerEscapeNode)) {
      this.refreshBlocked(w);
      const costs = g.costsFrom(here.id, 5, this.edgeCost);
      const threats = [...this.mem].filter(([, m]) => this.now - m.t < 2.5).map(([id, m]) => ({
        fighter: w.fighters[id], x: m.x, y: m.y,
      }));
      let best = -Infinity;
      this.trainerEscapeNode = here.id;
      for (const node of g.nodes) {
        if (!node.stand || !Number.isFinite(costs[node.id]) || this.hazardNodes.has(node.id)) continue;
        let separation = threats.length ? Infinity : 140;
        let covered = 0;
        for (const threat of threats) {
          separation = Math.min(separation, Math.hypot(node.x - threat.x, node.y - threat.y));
          if (threat.fighter && !w.map.clearShot(threat.x, threat.y - threat.fighter.h / 2, node.x, node.y - f.h / 2)) covered += 36;
        }
        const edge = Math.min(node.x, w.map.pxW - node.x);
        const hazard = danger ? Math.min(180, Math.hypot(node.x - danger.x, node.y - danger.y)) : 0;
        const score = Math.min(650, separation) + Math.min(72, covered) + hazard
          - costs[node.id] * 28 - Math.max(0, 36 - edge) * 3;
        if (score > best) { best = score; this.trainerEscapeNode = node.id; }
      }
      this.trainerEscapeAt = this.now + 0.35;
    }
    const refuge = g.nodes[this.trainerEscapeNode];
    if (refuge) this.navigate(w, f, refuge.x, refuge.y, false);
    if (enemy) this.goal = { t: 'flee', x: enemy.x, y: enemy.y };
    this.dodge(w, f);
  }

  private trainerExplore(w: World, f: Fighter): void {
    const orb = !w.settings.noPickups && w.items.find(item => item.active && item.weaponId === POWER_ORB);
    if (orb) { this.navigate(w, f, orb.x, orb.y, false); return; }
    const g = this.graph!;
    if (this.goal.t !== 'roam' || this.goal.node < 0 || this.atNode(f, this.goal.node)) {
      const here = g.nearest(f.x, f.y);
      if (!here) return;
      const costs = g.costsFrom(here.id, 4, this.edgeCost);
      const nodes = g.nodes.filter(node => node.stand && costs[node.id] < 4 && Math.abs(node.x - f.x) > 45);
      this.goal = { t: 'roam', node: nodes.length ? nodes[this.rng.int(0, nodes.length - 1)].id : here.id };
    }
    if (this.goal.t === 'roam') {
      const node = g.nodes[this.goal.node];
      if (node) this.navigate(w, f, node.x, node.y, false);
    }
  }

  private act(w: World, f: Fighter): void {
    // states we must react to regardless of goals
    if (f.state === 'grabbed') {
      // mash to break free
      if (w.tick % 2 === 0) this.out.attack = true;
      else this.out.jump = true;
      return;
    }
    if (f.state === 'grabbing') {
      if (f.grabTimer > 0.15 + this.rng.next() * 0.3) {
        this.out.moveY = this.rng.chance(0.4) ? -1 : 0;
        this.tap('attack');
      }
      return;
    }
    if (f.carry >= 0) {
      this.tap('attack'); // throw whatever we picked up
      return;
    }
    if (f.state === 'ledge' && !this.script) {
      this.out.moveX = f.facing;
      return;
    }
    if (f.burn > 0 && f.grounded && f.state === 'normal' && this.rng.chance(0.08)) {
      // stop, drop and roll
      this.out.moveX = f.facing;
      this.out.moveY = 1;
      return;
    }
    // (the rubber guard comes before a flight / grapple: a shot on its way is answered even then)
    if (this.reflectStep(w, f)) return;
    if (this.mobility.active) {
      // flying toward the target: strike from the air as soon as a move fits
      if (this.mobility.flying && this.goal.t === 'fight') {
        const e = w.fighters[this.goal.target];
        if (e && e.alive && this.useSpecial(w, f, e, this.visible(e.id))) {
          this.mobility.cancel(this.now);
          return;
        }
      }
      // a hero traversal move (fly / wall walk / dash / grapple) owns the inputs until it ends
      if (this.mobility.step(w, f, this.out, this.now)) {
        this.progressT = this.now;
        this.progressX = f.x;
        this.progressY = f.y;
        return;
      }
    }
    if (this.now < this.unstickUntil) {
      // watchdog: shake loose (walk, hop, step off ladders)
      this.out.moveX = this.unstickDir;
      if (f.state === 'climb' || (f.grounded && (this.now * 60) % 20 < 1)) this.tap('jump');
      return;
    }
    if (this.dodge(w,f))return;

    if (this.chargeTicks <= 0 && this.aimTicks <= 0 && f.state !== 'special' && this.guardStep(w, f)) return;
    if (this.spaceStep(w, f)) return;
    if (this.ultStep(w, f)) return;
    if (this.ultDuel(w, f)) return;

    switch (this.goal.t) {
      case 'fight':
        this.fight(w, f, this.goal.target);
        break;
      case 'loot': {
        const id = this.goal.item;
        const it = w.items.find((i) => i.id === id && i.active);
        if (!it) {
          this.nextThink = this.now;
          break;
        }
        this.loot(w, f, it);
        break;
      }
      case 'heal':
        this.heal(f);
        break;
      case 'flee':
        this.flee(f, this.goal.x, this.goal.y);
        break;
      case 'roam': {
        const n = this.goal.node >= 0 ? this.graph!.nodes[this.goal.node] : null;
        if (n) this.navigate(w, f, n.x, n.y);
        break;
      }
    }
  }

  // ------------------------------------------------------------------ combat

  private fight(w: World, f: Fighter, targetId: number): void {
    const target = w.fighters[targetId];
    const primary = target && deployedPartner(w, target);
    if (primary && this.visible(primary.id)) targetId = primary.id;
    const e = w.fighters[targetId];
    const m = this.mem.get(targetId);
    if (!e || !e.alive || !m) {
      this.nextThink = this.now;
      return;
    }
    const seen = this.visible(targetId);
    const tx = seen ? e.x : m.x;
    const ty = seen ? e.y : m.y;
    const dx = tx - f.x;
    const dist = Math.hypot(dx, ty - f.y);

    // live C4 near the target: blow it
    const c4 = f.inv[SLOT.THROWABLE];
    if (c4?.id === 'c4' && seen) {
      const near = w.items.some((it) => it.active && it.live && it.weaponId === 'c4' && it.thrownBy === f.id && Math.hypot(it.x - e.x, it.y - e.y) < 45);
      const meClose = w.items.some((it) => it.active && it.live && it.weaponId === 'c4' && it.thrownBy === f.id && Math.hypot(it.x - f.x, it.y - f.y) < 70);
      if (near && !meClose) {
        if (this.select(w, f, SLOT.THROWABLE)) this.tap('attack');
        return;
      }
    }

    // hero moves at every range: point-blank, from the air, as combo enders, on a guard
    if (this.useSpecial(w, f, e, seen)) return;
    // heroes don't trade fists forever: after a short exchange, make space (then a ranged move fits)
    if (f.hero && !this.isClone && seen && this.exchangeClock(w, f, e, dist)) return;

    // halfway up/down a ladder: guns and throws can't start here, so finish the climb instead of hanging
    if (f.state === 'climb') {
      this.navigate(w, f, tx, ty);
      return;
    }

    // keep throwing if we're mid-throw
    const act = activeWeapon(f);
    if (act.throw && f.state === 'aim' && f.aimHeld) {
      this.throwAt(w, f, act.throw, e);
      return;
    }

    const slot = this.chooseSlot(w, f, dist, seen, e);
    if (slot !== f.active) {
      if (f.state === 'aim' && f.aimHeld) {
        this.out.attack = false; // let go first
        return;
      }
      this.select(w, f, slot);
      this.navigate(w, f, tx, ty);
      return;
    }

    const def = activeWeapon(f);
    const ai = weaponAi(def.id);
    const want = ai.range[1] * 0.6 * this.persona.rangeBias;
    if (def.throw && seen) {
      this.throwAt(w, f, def.throw, e);
      return;
    }
    if (def.gun && seen && dist <= ai.range[1] * 1.1 && dist >= ai.range[0] * 0.7) {
      this.shoot(w, f, e);
      return;
    }
    if (f.state === 'aim' && f.aimHeld) {
      this.out.attack = false;
      return;
    }
    if (!def.gun && !def.throw) {
      // melee (or fists)
      const reach = ai.range[1];
      const close = Math.abs(dx) < reach + 4 && Math.abs(e.y - f.y) < 14 && seen;
      if (close) {
        const face = dx >= 0 ? 1 : -1;
        if (f.facing !== face) this.out.moveX = face;
        if (this.facesGuard(f, e)) {
          this.beatGuard(f, e, face);
          return;
        }
        if (f.hero && !this.isClone && f.state === 'normal' && f.grounded && Math.abs(dx) < BOT_FIGHT.overlap && this.dashReady(f)) {
          // standing inside them: a step back makes room for the Rasengan / Chidori (the orb would pass them by)
          this.out.moveX = -face;
          return;
        }
        if (this.now >= this.meleeNext && f.state === 'normal') {
          this.meleeNext = this.now + this.rng.range(0.08, 0.22) / this.aggr + this.diff.reaction * 0.3;
          const r = this.rng.next();
          if (r < 0.12 && f.kickCooldown <= 0 && !f.hero) this.tap('kick'); // (a hero's kick button is ability 2)
          else if (r < 0.2 && def.id === 'fists' && e.state === 'normal') this.tap('interact');
          else this.tap('attack');
        }
        return;
      }
      this.navigate(w, f, tx, ty);
      return;
    }
    // gun but out of range / not visible: move closer (or to a spot at the preferred distance)
    if (seen && dist < want * 0.5 && ai.range[0] > 0) {
      this.flee(f, e.x, e.y);
      return;
    }
    this.navigate(w, f, tx, ty);
  }

  /**
   * Hero moves (D51, D58) at every range: the super (both buttons, transformed), ability 2 (kick button) and
   * ability 1, from the ground or the air, point-blank or far - whichever fit right now (target in the move's reach
   * and aim, line of sight), picked at random by weight. Also as a combo ender (the recovery of a late combo hit is
   * cancelled into the move) and against a guard. Returns true while busy.
   */
  private useSpecial(w: World, f: Fighter, e: Fighter, seen: boolean): boolean {
    const face = e.x >= f.x ? 1 : -1;
    if (this.chargeTicks > 0 || this.aimTicks > 0) {
      if (this.chargeTicks > 0) {
        this.chargeTicks--;
        const on = this.chargeTicks > 0;
        this.out.ability = on && (this.hold === 'ability' || this.hold === 'both');
        this.out.kick = on && (this.hold === 'kick' || this.hold === 'both');
        this.out.attack = on && (this.comboHold || this.hold === 'attack');
      }
      if (this.aimTicks > 0) {
        // the stick aims the move until it has started (transformed heroes' single presses wait SUPER_WINDOW)
        this.aimTicks--;
        this.out.moveX = this.aimX;
        this.out.moveY = this.aimY;
      } else if (f.state === 'special' && f.facing !== face) this.out.moveX = face;
      return true;
    }
    if (f.state === 'special') return true;
    const h = heroDef(f.hero);
    if (!h || !seen || f.carry >= 0 || !this.canMove(f)) return false;

    if (e.state === 'roll' || e.invuln > 0.15 || superGuard(e)) return false;
    if (this.isClone) return this.useBase(w, f, e);
    // two combo punches open the air launch: keep punching (a Luffy with the launch ready does not spend the combo on a hero move)
    const launchRoute = f.hero === 'luffy' && f.airCd <= 0 && Math.hypot(e.x - f.x, e.y - f.y) < 110;
    if (launchRoute && f.comboHits >= 1 && f.comboVictim === e.id) return false;
    const guard = this.facesGuard(f, e);
    let p = this.diff.heroMove * (this.now < this.rangedUntil ? BOT_FIGHT.rangedBoost : 1) * (guard ? BOT_FIGHT.vsGuard : 1) * (launchRoute ? BOT_FIGHT.luffyPunchFirst : 1);
    // an enemy crowding a hero whose super is ready: the super goes off on them at once (and the windup can't be hit)
    if (ultReady(f) && Math.abs(e.x - f.x) < BOT_FIGHT.close && Math.abs(e.y - f.y) < BOT_FIGHT.level) p *= BOT_FIGHT.closeSuper;
    if (f.state === 'melee') {
      // combo ender: decided once per swing, only on the late hits (the enemy is still reeling from the early ones)
      const key = f.combo + ':' + Math.round((w.time - f.stateTime) * 60);
      if (key !== this.cancelKey) {
        this.cancelKey = key;
        this.cancelOk = f.combo >= 2 && this.rng.chance(this.diff.comboCancel);
      }
      if (!this.cancelOk) return false;
      p = 1;
    }
    if (!this.rng.chance(p)) return false;
    const pick = this.pickMove(w, f, e, h, guard);
    if (!pick) return false;
    if (f.state === 'melee') this.cancelOk = false;
    this.startMove(f, pick);
    return true;
  }

  /**
   * Ultimate vs ultimate (Bijudama vs Indra's Arrow): an enemy starts loading an ultimate while ours is charged -
   * answer at once, facing them, before any other decision (a giant spirit forming is hard to miss).
   */
  /**
   * Power up AS SOON AS it is ready (BLOCK + PUNCH on the same tick). When an enemy is too close to finish the windup in
   * peace (`safeDist`), the bot first makes space with an escape move (once: `puSpaceAt`), then powers up at once.
   * True on the tick the chord is pressed (or an escape starts).
   */
  private powerUp(w: World, f: Fighter): boolean {
    if (this.isClone || !powerUpReady(f) || this.now < this.puRetry) return false;
    if (f.state !== 'normal' && f.state !== 'crouch' && !(f.state === 'block' && f.blockStun <= 0)) return false;
    if (this.chargeTicks > 0) return false;
    const [foe, near] = this.nearestThreat(w, f);
    if (foe && near < BOT_POWER_UP.safeDist && this.now >= this.puSpaceAt && this.escapeMove(w, f, foe, 'space')) {
      this.puSpaceAt = this.now + BOT_POWER_UP.spaceWait; // (one try to gain space; after that, power up even when close)
      return true;
    }
    this.puRetry = this.now + BOT_POWER_UP.retry;
    this.out.block = true;
    this.out.attack = true;
    return true;
  }

  /** Nearest living enemy (clones count) and its distance. */
  private nearestThreat(w: World, f: Fighter): [Fighter | null, number] {
    let foe: Fighter | null = null;
    let near = Infinity;
    for (const o of w.fighters) {
      if (o === f || !o.alive || o.gone || o.pokemon || o.master === f.id || sameTeam(o, f)) continue;
      const d = Math.hypot(o.x - f.x, o.y - f.y);
      if (d < near) { near = d; foe = o; }
    }
    return [foe, near];
  }

  /** Keep a short log of health lost, to notice "several hits in a short window". */
  private trackPressure(f: Fighter): void {
    const share = this.hpShare(f);
    const log = this.hitLog;
    while (log.length && this.now - log[0].t > BOT_ESCAPE.hitWindow) log.shift();
    if (share < this.lastShare - 0.002) log.push({ t: this.now, d: this.lastShare - share });
    this.lastShare = share;
  }

  /** Why the bot wants out of this spot right now ('' = it does not). */
  private pressure(w: World, f: Fighter, foe: Fighter | null, near: number): string {
    let clones = 0;
    for (const o of w.fighters) {
      if (o.master >= 0 && !o.pokemon && o.alive && !o.gone && !sameTeam(o, f) && Math.hypot(o.x - f.x, o.y - f.y) < BOT_ESCAPE.swarmDist) clones++;
    }
    if (clones >= BOT_ESCAPE.swarmCount) return 'swarm';
    const lost = this.hitLog.reduce((a, h) => a + h.d, 0);
    if (foe && near < BOT_ESCAPE.hitDist && lost >= BOT_ESCAPE.hitLoss) return 'hits';
    if (foe && near < BOT_ESCAPE.lowDist && this.hpShare(f) < BOT_ESCAPE.lowHp) return 'low';
    if (foe && near < BOT_ESCAPE.cornerDist && (f.x < BOT_ESCAPE.wallDist || f.x > w.map.pxW - BOT_ESCAPE.wallDist) && Math.sign(foe.x - f.x) === (f.x < w.map.pxW / 2 ? 1 : -1)) return 'cornered';
    return '';
  }

  /**
   * Escape a tight spot with the hero's own fast move: a dash (Chidori / Rasengan dash) or Goku's blink, away from `foe`
   * (to the side with room), ~BOT_ESCAPE.gain px. True when the move starts.
   */
  private escapeMove(w: World, f: Fighter, foe: Fighter, why: string): boolean {
    if (this.isClone || !f.hero || f.trainer || f.carry >= 0 || this.chargeTicks > 0 || !this.canMove(f)) return false;
    const b = baseAbility(f);
    if (!b || f.baseCd > 0 || (b.charges && f.baseUsed >= b.charges.max)) return false;
    let away = Math.sign(f.x - foe.x) || -f.facing;
    const room = (d: number) => clearHeroLane(w, f, f.x + d * BOT_ESCAPE.gain * 0.6, f.y);
    if (!room(away) && room(-away)) away = -away;
    if (b.dash) {
      const secs = Math.min(b.dash.maxTime, b.dash.windup + BOT_ESCAPE.gain / b.dash.speed);
      this.startMove(f, { hold: 'ability', ticks: Math.ceil(secs / DT), mx: away, my: 0, weight: 1 });
    } else if (b.blink) {
      this.startMove(f, { hold: 'ability', ticks: 2, mx: away, my: 0, weight: 1 });
    } else return false;
    this.escapes++;
    this.lastEscapeT = this.now;
    this.escapeWhy = why;
    this.escapeAt = this.now + BOT_ESCAPE.gap;
    return true;
  }

  /**
   * Escape when pressured (swarmed by clones, several hits in a short window, low health with an enemy close, cornered).
   * A short reaction first (`reactMin`..`reactMax`), then a gap of `gap` s before the next one unless health is critical.
   * The follow-up (power-up if ready, a far ultimate in ultStep, else re-engage) happens in the next ticks as usual.
   */
  private escape(w: World, f: Fighter): boolean {
    if (this.isClone || !f.hero || f.trainer) return false;
    const [foe, near] = this.nearestThreat(w, f);
    const why = foe ? this.pressure(w, f, foe, near) : '';
    if (!why) { this.escReact = -1; return false; }
    const critical = this.hpShare(f) < BOT_ESCAPE.critical;
    if (this.now < this.escapeAt && !critical) return false;
    if (this.escReact < 0) this.escReact = this.now + this.rng.range(BOT_ESCAPE.reactMin, BOT_ESCAPE.reactMax);
    if (this.now < this.escReact) return false;
    this.escReact = -1;
    return this.escapeMove(w, f, foe!, why);
  }

  private counterUltimate(w: World, f: Fighter): boolean {

    if (this.isClone || f.carry >= 0 || this.chargeTicks > 0 || !ultReady(f) || !this.canMove(f)) return false;
    // (Naruto with allies that can join answers an enemy ultimate with the team combo, not alone: teamUltStep)
    if (f.hero === 'naruto' && canTeamUlt(w, f)) return false;
    let e: Fighter | null = null;
    for (const o of w.fighters) {
      if (o === f || !o.alive || o.gone || sameTeam(o, f) || !superGuard(o) || o.specialKind === 'powerUp') continue; // (a power-up is not an ultimate)
      if (!e || Math.hypot(o.x - f.x, o.y - f.y) < Math.hypot(e.x - f.x, e.y - f.y)) e = o;
    }
    // (an enemy ultimate already in flight at us is answered the same way, whoever it was fired by: the sim aims ours at it)
    // (an enemy ultimate still LOADING while Naruto is about to call the team: the allies keep theirs for the combo; one already in flight is answered)
    if (e && this.holdForCombo(w, f)) e = null;
    const threat = e ? null : incomingThreat(w, f);
    if (!e && threat?.tier !== 2) return false;
    const side = e ? e.x : threat!.x;
    this.startMove(f, { hold: 'both', ticks: 4, mx: side >= f.x ? 1 : -1, my: 0, weight: 1 });
    return true;
  }

  /**
   * A long-range ultimate (Kurama Bijudama, Indra's Arrow: they fly across the whole map) is fired when the distance is
   * ALREADY large for a natural reason (thrown apart by a clash blast or a launch, after a knockdown, landing apart after an
   * air exchange): a short beat (`ultReact`) after that, it goes. No walking to a perch, no backing off, no waiting. Close up it
   * is held (the fight goes on) for at most `ultCloseHold` s after it is ready. An enemy already loading its ultimate is
   * answered at once (counterUltimate), and the finale (finaleHold) decides when low-health heroes let them go.
   */
  private ultStep(w: World, f: Fighter): boolean {
    if (this.isClone || f.trainer || f.carry >= 0) return false;
    if (!farUlt(f) || !ultReady(f)) {
      this.ultReadySince = -1;
      this.farSince = -1;
      return false;
    }
    let e: Fighter | null = null;
    for (const o of w.fighters) {
      if (o === f || !o.alive || o.gone || o.master >= 0 || sameTeam(o, f)) continue;
      if (!e || Math.hypot(o.x - f.x, o.y - f.y) < Math.hypot(e.x - f.x, e.y - f.y)) e = o;
    }
    // (only against an enemy with a long-range ultimate of its own; a dummy or a brawler is blasted point-blank)
    if (!e || !farUltHero(e) || !this.visible(e.id)) {
      this.ultReadySince = -1;
      this.farSince = -1;
      return false;
    }
    if (this.chargeTicks > 0 || this.aimTicks > 0) return this.useSpecial(w, f, e, true);
    if (f.state === 'special') return false;
    if (this.ultReadySince < 0) this.ultReadySince = this.now;
    // (an enemy in the middle of a dash cannot answer yet: wait for the moment both can)
    // (just escaped: the space is used at once, the finale hold does not apply)
    const escaped = this.now - this.lastEscapeT < BOT_ESCAPE.ultAfter;
    if ((!escaped && this.finaleHold(w, f, e)) || this.launchHold(w, f) || this.holdForCombo(w, f) || !this.canMove(f) || e.state === 'roll' || e.state === 'special' || superGuard(e)) return false;
    const far = Math.abs(e.x - f.x) >= BOT_FIGHT.ultMinDist && w.map.clearShot(f.x, f.y - 22, e.x, e.y - 12);
    if (!far) {
      this.farSince = -1;
      return false;
    }
    if (this.farSince < 0) {
      this.farSince = this.now;
      this.farDelay = this.rng.range(BOT_FIGHT.ultReact[0], BOT_FIGHT.ultReact[1]);
    }
    if (this.now - this.farSince < this.farDelay) return false;
    this.startMove(f, { hold: 'both', ticks: 4, mx: e.x >= f.x ? 1 : -1, my: 0, weight: 1 });
    return true;
  }

  /**
   * Free-for-all ultimate duel (e.g. Kurama Bijudama vs Spirit Bomb): this bot and an enemy hero both have a flying bomb
   * ultimate ready, they are at least `ultMinDist` px apart with a clear line: fire at once (the enemy's own bot answers
   * the same way, or counters when it sees ours loading), so the two shots meet in the air. Pairs with two far ultimates
   * (Bijudama vs Indra's Arrow) keep their own finale logic in ultStep.
   */
  private ultDuel(w: World, f: Fighter): boolean {
    if (!ultReady(f)) this.duelSince = -1;
    if (this.isClone || f.trainer || f.carry >= 0 || !ultReady(f)) return false;
    // (with a Luffy in the fight the ultimate often goes at him instead: ultAtLuffy; one decision per round)
    if (w.fighters.some((o) => o.hero === 'luffy' && o.alive && !o.gone && o.master < 0 && !sameTeam(o, f))) {
      if (this.duelSkipWorld !== w) { this.duelSkipWorld = w; this.duelSkip = this.rng.chance(BOT_FIGHT.duelSkipLuffy); }
      if (this.duelSkip) return false;
    }
    const reach = bombUltReach(f);
    if (reach <= 0) return false;
    const loading = this.chargeTicks > 0 || this.aimTicks > 0;
    if (!loading && (f.state === 'special' || !this.canMove(f) || this.launchHold(w, f) || this.holdForCombo(w, f))) return false;
    let foe: Fighter | null = null;
    for (const e of w.fighters) {
      if (e === f || !e.alive || e.gone || e.master >= 0 || !e.hero || sameTeam(e, f) || !this.visible(e.id)) continue;
      if (farUlt(f) && farUltHero(e)) continue; // (that pair is ultStep's)
      if (!ultReady(e) || bombUltReach(e) <= 0) continue;
      const dx = Math.abs(e.x - f.x);
      if (!loading) {
        if (e.state === 'roll' || e.state === 'special' || superGuard(e)) continue;
        if (dx < BOT_FIGHT.ultMinDist || dx > reach * 0.9 || Math.abs(e.y - f.y) > 80 || !w.map.clearShot(f.x, f.y - 22, e.x, e.y - 12)) continue;
      }
      if (!foe || dx < Math.abs(foe.x - f.x)) foe = e;
    }
    if (!foe) return false;
    if (loading) return this.useSpecial(w, f, foe, true);
    this.startMove(f, { hold: 'both', ticks: 4, mx: foe.x >= f.x ? 1 : -1, my: 0, weight: 1 });
    return true;
  }

  /**
   * An enemy starts its Rasengan / Chidori dash toward us and ours is ready: dash back at them (decided once per

   * enemy dash) so the two orbs meet head on and clash.
   */
  private counterDash(w: World, f: Fighter): boolean {
    if (this.isClone || f.carry >= 0 || this.chargeTicks > 0 || !this.canMove(f)) return false;
    const b = baseAbility(f);
    if (!b || b.kind !== 'rasengan' || !b.dash || !this.dashReady(f) || f.hero === 'jiren') return false;
    for (const e of w.fighters) {
      if (e === f || !e.alive || e.gone || e.master >= 0 || sameTeam(e, f)) continue;
      if (e.state !== 'special' || e.specialKind !== 'rasengan' || e.hero === 'jiren' || (!e.grounded && !e.flying && e.vy > 400)) continue;
      const vx = f.x - e.x;
      const vy = f.y - f.h / 2 - (e.y - e.h / 2);
      const dist = Math.hypot(vx, vy);
      if (Math.sign(vx) !== e.facing || dist > BOT_FIGHT.dashCounterRange || Math.abs(vy) > BOT_FIGHT.dashCounterLevel) continue;
      const key = e.id + ':' + Math.round((w.time - e.stateTime) * 60);
      if (key === this.dashCounterKey) continue;
      this.dashCounterKey = key;
      if (!this.rng.chance(BOT_FIGHT.dashCounter)) continue;
      const aim = stick8(-vx, -vy, f.facing);
      if (aim.my > 0 && f.grounded) aim.my = 0;
      const ticks = Math.min(Math.ceil(b.dash.maxTime / DT), Math.ceil((b.dash.windup + dist / b.dash.speed + 0.2) / DT));
      this.startMove(f, { hold: 'ability', ticks, mx: aim.mx, my: aim.my, weight: 1 });
      return true;
    }
    return false;
  }

  /**
   * The anime finale: two heroes with long-range ultimates keep them until EITHER one is low (`finaleHp`, a share of full
   * health), then fire them on the next natural separation (ultStep), so the ultimates meet in the air (counterUltimate)
   * and the blast can end the fight (a draw). Not held: when this bot is about to die (`finaleDesperate`), against anything
   * but a hero with such an ultimate, or after `finaleMaxTime` s. An enemy ultimate already coming is always answered.
   */
  private finaleHold(w: World, f: Fighter, e: Fighter): boolean {
    if (!f.hero || this.isClone || e.master >= 0 || !e.hero || !farUlt(f) || !farUltHero(e)) return false;
    if (w.time > BOT_FIGHT.finaleMaxTime) return false;
    const mine = this.hpShare(f);
    if (mine <= BOT_FIGHT.finaleDesperate) return false;
    if (Math.min(mine, this.hpShare(e)) > BOT_FIGHT.finaleHp) return true;
    // (the enemy's ultimate still charging: wait for it a while, so both go off together and meet)
    return !ultReady(e) && this.ultReadySince >= 0 && this.now - this.ultReadySince < BOT_FIGHT.finaleFoeWait;
  }

  /**
   * A long-range ultimate duel is fired only by ultStep (far, clear, a natural moment), never point-blank from the fight
   * picker; only a bot about to die lets it go anywhere.
   */
  private duelFoe(w: World, f: Fighter): Fighter | null {
    if (this.isClone || !bombHero(f) || this.hpShare(f) <= BOT_FIGHT.finaleDesperate) return null;
    let e: Fighter | null = null;
    for (const o of w.fighters) {
      if (o === f || !o.alive || o.gone || o.master >= 0 || !o.hero || sameTeam(o, f) || !bombHero(o)) continue;
      if (!e || Math.hypot(o.x - f.x, o.y - f.y) < Math.hypot(e.x - f.x, e.y - f.y)) e = o;
    }
    if (!e) return null;
    // (a pair that does not both have a far ultimate waits for the duel only a while: ultDuel fires it when both are ready)
    if (!(farUlt(f) && farUltHero(e))) {
      if (this.duelSince < 0) this.duelSince = this.now;
      if (this.now - this.duelSince > BOT_FIGHT.duelHold) return null;
    }
    return e;
  }

  /**
   * Naruto / Luffy slingshots: throw himself again in mid-air (a chain, up to SLING.max) and answer an enemy slingshot with
   * his own (they fly at each other and clash). The chord is held a few ticks from a clean edge.
   */
  private slingStep(w: World, f: Fighter): boolean {
    if (this.isClone || f.carry >= 0 || f.master >= 0 || (f.hero !== 'naruto' && f.hero !== 'luffy')) return false;
    const out = this.out;
    const press = (dir: number) => {
      this.slingTicks = 3;
      this.slingDir = dir;
    };
    if (this.slingTicks > 0) {
      this.slingTicks--;
      out.attack = true;
      if (f.hero === 'naruto') out.kick = true; else out.ability = true;
      out.moveX = this.slingDir;
      return true;
    }
    if (this.chargeTicks > 0) return false;
    if (slingChainReady(f)) {
      const foe = slingFoe(w, f);
      if (foe && this.rng.chance(BOT_FIGHT.slingChainTick * this.diff.airLaunch)) {
        press(foe.x >= f.x ? 1 : -1);
        return this.slingStep(w, f);
      }
      return false;
    }
    if (f.formComboCd > 0 || f.state === 'special' || !this.canMove(f)) return false;
    const rival = rivalSling(w, f);
    if (!rival || rival.lockOn !== f.id) return false;
    const key = rival.id + ':' + Math.round((w.time - rival.stateTime) * 60);
    if (key === this.slingKey) return false;
    this.slingKey = key;
    if (!this.rng.chance(BOT_FIGHT.slingCounter * this.diff.airLaunch)) return false;
    press(rival.x >= f.x ? 1 : -1);
    return this.slingStep(w, f);
  }

  /**
   * An ultimate-ready Naruto / Goku shoots the ultimate across the room at a Luffy who can bounce it (a clear line, 150 px
   * or more away: the Bijudama / Spirit Bomb fly out and come back at the one who threw them).
   */
  private ultAtLuffy(w: World, f: Fighter): boolean {
    if (this.isClone || f.carry >= 0 || this.chargeTicks > 0 || (f.hero !== 'naruto' && f.hero !== 'goku') || !ultReady(f) || !this.canMove(f)) return false;
    if (powerUpReady(f) || (hasBankedLevels(f) && f.puCd <= BOT_POWER_UP.ultHold)) return false;
    const bomb = heroDef(f.hero)?.super.bomb;
    if (!bomb || bomb.centered) return false;
    const lf = w.fighters.find((o) => o.hero === 'luffy' && o.alive && !o.gone && o.master < 0 && !sameTeam(o, f) && this.visible(o.id) && canReflect(o));
    if (!lf) return false;
    const dist = Math.hypot(lf.x - f.x, lf.y - f.y);
    if (dist < BOT_FIGHT.ultLuffyMin || dist > bombRange(f.hero, bomb, ultLevel(f)) * 0.9) return false;
    if (!w.map.clearShot(f.x, f.y - 22, lf.x, lf.y - 12) || superGuard(lf) || !this.rng.chance(BOT_FIGHT.ultLuffyTick * Math.min(1, this.ultTiming(w, f, lf) / BOT_DODGE.committedMul))) return false;

    f.lockOn = lf.id;
    this.startMove(f, { hold: 'both', ticks: 4, mx: lf.x >= f.x ? 1 : -1, my: 0, weight: 1 });
    return true;
  }

  /**
   * Goku against two or more enemies: the ultimate into a cluster of two enemies, and a blink out of the middle of a crowd
   * (so he fights them one at a time). One of the BOT_GOKU rules; they never fire against a single enemy.
   */
  /**
   * The team combo ultimate. A bot in the combo only holds still (the leader holds ULT until an enemy ultimate is loading or in flight,
   * or `BOT_TEAM.hold` s). Naruto with allies that can answer calls it when an enemy hero is far away (thrown across the map, or after
   * a natural separation).
   */
  private teamUltStep(w: World, f: Fighter): boolean {
    if (this.isClone) return false;
    const c = w.combo;
    if (f.state === 'special' && f.specialKind === 'teamUlt' && c) {
      if (c.members[0] === f.id) {
        let release = false;
        if (c.phase === 'charge' && c.t >= BOT_TEAM.minHold) {
          // an enemy ultimate loading (Spirit Bomb): the volley leaves so that it arrives as that one leaves its hands and they meet in the air
          let loading: Fighter | null = null;
          for (const o of w.fighters) {
            if (!o.alive || o.gone || sameTeam(o, f) || o.state !== 'special' || o.specialKind === 'powerUp' || o.specialKind === 'teamUlt' || !superGuard(o)) continue;
            if (!loading || Math.abs(o.x - f.x) < Math.abs(loading.x - f.x)) loading = o;
          }
          const bomb = loading && o2bomb(loading);
          if (loading && bomb) {
            const remaining = bombWindup(bomb) - loading.stateTime;
            const flight = Math.abs(loading.x - f.x) / TEAM_ULT.speed;
            release = remaining <= flight - BOT_TEAM.meetLead || c.t >= TEAM_ULT.chargeMax - 0.1;
          } else release = c.t >= BOT_TEAM.hold || !!loading || incomingThreat(w, f, true)?.tier === 2;
        }
        if (!release) {
          this.out.ability = true;
          this.out.kick = true;
        }
      }
      return true;
    }
    if (f.hero !== 'naruto' || f.state === 'special' || !canTeamUlt(w, f) || !this.canMove(f) || this.luffyPending(w, f)) return false;
    let far = false;
    for (const o of w.fighters) {
      if (o === f || !o.alive || o.gone || o.master >= 0 || !o.hero || sameTeam(o, f) || !this.visible(o.id)) continue;
      if (Math.abs(o.x - f.x) >= BOT_TEAM.far && Math.abs(o.y - f.y) <= 200) far = true;
    }
    if (!far || !this.rng.chance(BOT_TEAM.chance)) return false;
    this.out.ability = true;
    this.out.kick = true;
    this.out.block = true;
    return true;
  }

  private hcSince = -1;

  /** A living Luffy on the team who is not in the call yet but will be: his ultimate is about to be ready, or he is ready but cannot join this tick. */
  private luffyPending(w: World, f: Fighter): boolean {
    const joiners = comboAllies(w, f);
    return w.fighters.some((o) => o.hero === 'luffy' && o !== f && o.alive && !o.gone && o.master < 0 && sameTeam(o, f) && ultLevel(o) > 0
      && (ultReady(o) ? !joiners.includes(o) : o.specialCd <= BOT_TEAM.luffyWait));
  }

  /** The ultimate waits for the team combo: Naruto while his allies are ready to join him, an ally while Naruto's ultimate is (nearly) ready next to it. */
  private holdForCombo(w: World, f: Fighter): boolean {
    if (this.isClone || w.combo) {
      this.hcSince = -1;
      return false;
    }
    let on = false;
    if (f.hero === 'naruto') on = canTeamUlt(w, f);
    else if (ultReady(f)) {
      on = w.fighters.some((o) => o.hero === 'naruto' && o !== f && o.alive && !o.gone && o.master < 0 && sameTeam(o, f) && canTeamUlt(w, o) && Math.abs(o.x - f.x) < 700);
    }
    if (!on) {
      this.hcSince = -1;
      return false;
    }
    if (this.hcSince < 0) this.hcSince = this.now;
    return this.now - this.hcSince < (f.hero === 'naruto' && this.luffyPending(w, f) ? BOT_TEAM.luffyWait : BOT_TEAM.wait);
  }

  private kameT = -99;
  private holdSince = -1;

  /**
   * Goku keeps his Spirit Bomb for the signature moment (`kameLaunch`) while the full-charge Kamehameha is ready and an enemy hero
   * with an ultimate (nearly) ready is close: at most `launchHold` s, then it goes as usual.
   */
  private launchHold(w: World, f: Fighter): boolean {
    const beam = f.hero === 'goku' && !this.isClone ? heroDef(f.hero)?.second.beam : undefined;
    if (!beam?.launch || f.secondCd > BOT_GOKU.soon || !ultSoon(f)) {
      this.holdSince = -1;
      return false;
    }
    const foe = w.fighters.some((o) => o !== f && o.alive && !o.gone && o.master < 0 && !!o.hero && !sameTeam(o, f) && ultSoon(o) && Math.abs(o.x - f.x) < BOT_GOKU.launchHoldDist);
    if (!foe) {
      this.holdSince = -1;
      return false;
    }
    if (this.holdSince < 0) this.holdSince = this.now;
    return this.now - this.holdSince < BOT_GOKU.launchHold;
  }

  /** After his Kamehameha: an enemy that is now far away with its ultimate ready gets the Spirit Bomb at once (the finale hold does not apply). */
  private kameLaunch(w: World, f: Fighter): boolean {
    if (this.isClone || f.hero !== 'goku' || f.carry >= 0 || this.chargeTicks > 0 || this.aimTicks > 0) return false;
    if (f.state === 'special' && f.specialKind === 'beam') {
      this.kameT = this.now;
      return false;
    }
    // (both ultimates ready or nearly, an enemy hero in Kamehameha reach in front of him: the full-charge beam goes out on purpose)
    const beam = f.hero === 'goku' ? heroDef(f.hero)?.second.beam : undefined;
    if (beam?.launch && f.secondCd <= 0 && (f.state === 'normal' || f.state === 'crouch') && ultSoon(f) && this.canMove(f) && this.now - this.kameT > BOT_GOKU.launchWindow) {
      let tgt: Fighter | null = null;
      for (const o of w.fighters) {
        if (o === f || !o.alive || o.gone || o.master >= 0 || !o.hero || sameTeam(o, f) || !ultSoon(o) || !this.visible(o.id)) continue;
        const dx = Math.abs(o.x - f.x);
        if (dx < 50 || dx > beam.range * 0.9 || Math.abs(o.y - f.y) > 40 || o.state === 'roll' || o.state === 'special' || superGuard(o) || !w.map.clearShot(f.x, f.y - 15, o.x, o.y - 12)) continue;
        // (Naruto is the favourite: the signature moment is built around him, and it needs allies that can join his call)
        if (!w.map.raycastSolid(o.x, o.y - 12, o.x + Math.sign(o.x - f.x) * BOT_GOKU.launchRoom, o.y - 12)) { /* room behind him to fly */ } else continue;
        if (o.hero === 'naruto' && !w.fighters.some((a) => a !== o && a.alive && !a.gone && a.master < 0 && !!a.hero && sameTeam(a, o) && ultSoon(a))) continue;
        if (!tgt || (o.hero === 'naruto' && tgt.hero !== 'naruto') || (o.hero === tgt.hero && dx < Math.abs(tgt.x - f.x))) tgt = o;
      }
      if (tgt && this.rng.chance(BOT_GOKU.launchStart)) {
        this.startMove(f, { hold: 'kick', ticks: Math.ceil((beam.maxCharge + 0.04) / DT), mx: tgt.x >= f.x ? 1 : -1, my: 0, weight: 1 });
        return true;
      }
    }
    if (this.now - this.kameT > BOT_GOKU.launchWindow || f.state === 'special' || !ultReady(f) || !this.canMove(f)) return false; // (an ultimate that is not ready yet is waited for, up to the window)
    let foe: Fighter | null = null;
    for (const o of w.fighters) {
      if (o === f || !o.alive || o.gone || o.master >= 0 || !o.hero || sameTeam(o, f) || !ultSoon(o) || !this.visible(o.id)) continue;
      if (Math.abs(o.x - f.x) < BOT_GOKU.launchFar || Math.abs(o.y - f.y) > 140) continue;
      if (!foe || Math.abs(o.x - f.x) < Math.abs(foe.x - f.x)) foe = o;
    }
    if (!foe) return false;
    this.kameT = -99;
    this.startMove(f, { hold: 'both', ticks: 4, mx: foe.x >= f.x ? 1 : -1, my: 0, weight: 1 });
    return true;
  }

  private gokuVsMany(w: World, f: Fighter): boolean {
    if (this.isClone || f.hero !== 'goku' || f.carry >= 0 || this.chargeTicks > 0 || this.aimTicks > 0 || f.state === 'special') return false;
    const foes = w.fighters.filter((o) => o !== f && o.alive && !o.gone && o.master < 0 && !sameTeam(o, f) && this.visible(o.id));
    if (foes.length < 2 || !this.canMove(f) || underdogMul(w, f, 'deal') <= 1) return false;
    if (ultReady(f)) {
      for (let i = 0; i < foes.length; i++) {
        for (let j = i + 1; j < foes.length; j++) {
          const a = foes[i], b = foes[j];
          if (Math.hypot(a.x - b.x, a.y - b.y) > BOT_GOKU.clusterDist) continue;
          const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
          if (Math.hypot(a.x - f.x, a.y - f.y) < BOT_GOKU.clusterMin || Math.hypot(b.x - f.x, b.y - f.y) < BOT_GOKU.clusterMin) continue;
          if (!w.map.clearShot(f.x, f.y - 22, mx, my - 12) || !this.rng.chance(BOT_GOKU.clusterUlt)) continue;
          this.startMove(f, { hold: 'both', ticks: 4, mx: mx >= f.x ? 1 : -1, my: 0, weight: 1 });
          return true;
        }
      }
    }
    const b = baseAbility(f);
    if (!b?.blink || !b.charges || f.baseCd > 0 || f.baseUsed >= b.charges.max || this.now < this.separateAt) return false;
    if (f.state !== 'normal' && f.state !== 'crouch') return false;
    const close = foes.filter((o) => Math.hypot(o.x - f.x, o.y - f.y) <= BOT_GOKU.crowdDist);
    if (close.length < BOT_GOKU.crowd || !this.rng.chance(BOT_GOKU.separate)) return false;
    const cx = close.reduce((s, o) => s + o.x, 0) / close.length;
    this.separateAt = this.now + BOT_GOKU.separateGap;
    this.startMove(f, { hold: 'ability', ticks: 1, mx: f.x >= cx ? 1 : -1, my: -1, weight: 1 });
    return true;
  }

  /**
   * Goku's instant transmission in quick chains: up to 3 flickers around an enemy before the punches, one out of the way of an
   * enemy ultimate, one after a launched enemy.
   */
  private blinkFlurry(w: World, f: Fighter): boolean {
    if (this.isClone || (f.hero !== 'goku' && f.hero !== 'ichigo') || f.carry >= 0 || this.chargeTicks > 0) return false;
    const b = baseAbility(f);
    if (!b?.blink || !b.charges) return false;

    const left = b.charges.max - f.baseUsed;
    const ready = f.baseCd <= 0 && left > 0 && this.canMove(f);
    // out of an ultimate's way (straight up)
    const th = ready ? incomingThreat(w, f) : null;
    if (th && th.tier === 2 && f.baseCd <= 0) {
      const eta = Math.abs((f.x - th.x) / (th.vx || 1));
      const key = 'u' + th.serial;
      if (eta < 0.75 && key !== this.slingKey && !ultReady(f)) {
        this.slingKey = key;
        if (this.rng.chance(BOT_FIGHT.blinkDodge * this.diff.reflect)) {
          this.startMove(f, { hold: 'ability', ticks: 1, mx: 0, my: -1, weight: 1 });
          return true;
        }
      }
    }
    let foe: Fighter | null = null;
    for (const o of w.fighters) {
      if (o === f || !o.alive || o.gone || o.master >= 0 || sameTeam(o, f) || !this.visible(o.id)) continue;
      if (!foe || Math.hypot(o.x - f.x, o.y - f.y) < Math.hypot(foe.x - f.x, foe.y - f.y)) foe = o;
    }
    if (!foe) { this.flurryLeft = 0; return false; }
    const dist = Math.hypot(foe.x - f.x, foe.y - f.y);
    const reach = b.blink.range + b.blink.assist;
    if (this.flurryLeft > 0) {
      if (this.now < this.flurryAt || !ready) { if (!ready && f.baseUsed >= b.charges.max) this.flurryLeft = 0; return false; }
      const aim = blinkAim(f, foe, reach);
      this.flurryLeft--;
      if (!aim) { this.flurryLeft = 0; return false; }
      this.flurryAt = this.now + 0.14;
      this.startMove(f, { hold: 'ability', ticks: 1, mx: aim.mx, my: aim.my, weight: 1 });
      return true;
    }
    if (!ready || left < 2 || f.state !== 'normal' && f.state !== 'crouch') return false;
    const launched = foe.state === 'flinch' && !foe.grounded;
    if (dist < 50 && !launched || dist > reach - 6) return false;
    if (!blinkAim(f, foe, reach)) return false;
    if (!this.rng.chance(BOT_FIGHT.blinkFlurry * (launched ? 3 : 1) * this.diff.heroMove * 6)) return false;
    this.flurryLeft = Math.min(left, 3);
    this.flurryAt = this.now;
    return this.blinkFlurry(w, f);
  }

  /** Two combo punches in a row landed: press the launch button (decided once per swing, by difficulty). */
  private airLaunch(w: World, f: Fighter): boolean {
    const air = airLaunchOf(f.hero);
    if (!air || this.isClone || this.chargeTicks > 0 || !airLaunchReady(w, f)) return false;
    const key = `${f.comboVictim}:${Math.round((w.time - f.stateTime) * 60)}`;
    if (key === this.launchKey) return false;
    this.launchKey = key;
    if (!this.rng.chance(this.diff.airLaunch)) return false;
    const v = w.fighters[f.comboVictim];
    this.startMove(f, { hold: air.button === 'second' ? 'kick' : 'ability', ticks: 2, mx: v && v.x >= f.x ? 1 : -1, my: 0, weight: 1 });
    return true;
  }

  /** Launched, and the enemy is coming for the follow-up: ask for an air guard (decided once per launch). */
  private airGuard(w: World, f: Fighter): void {
    if (this.isClone || f.state !== 'flinch' || f.grounded || f.airGuardT > 0) return;
    for (const a of w.fighters) {
      if (a.lockOn !== f.id || a.state !== 'special' || !(a.specialKind === 'airLaunch' || a.airLock) || sameTeam(a, f)) continue;
      if (Math.hypot(a.x - f.x, a.y - f.y) > (a.hero === 'luffy' ? 170 : 70)) continue; // (Luffy's arm reels him in fast)
      const key = `${a.id}:${a.airSeq}`;
      if (key === this.airGuardKey) return;
      this.airGuardKey = key;
      if (this.rng.chance(this.diff.airGuard)) this.out.block = true;
      return;
    }
  }

  /** Press a hero move's buttons (held for `ticks`) with the stick held at its aim. */

  private startMove(f: Fighter, pick: HeroPick): void {
    // a transformed hero's single press waits SUPER_WINDOW for the other button: hold everything that much longer
    const wait = ultLevel(f) > 0 && pick.hold !== 'both' && !pick.combo ? Math.ceil(SUPER_WINDOW / DT) + 1 : 0;
    this.comboHold = !!pick.combo;
    this.hold = pick.hold;
    this.chargeTicks = pick.ticks + wait;
    this.aimX = pick.mx;
    this.aimY = pick.my;
    this.aimTicks = Math.max(this.chargeTicks, wait + 2);
    this.guardOn = false; // (an ability cancels the guard)
    this.taps.delete('attack');
    this.out.attack = !!pick.combo || pick.hold === 'attack';
    this.out.moveX = pick.mx;
    this.out.moveY = pick.my;
    this.out.ability = pick.hold === 'ability' || pick.hold === 'both';
    this.out.kick = pick.hold === 'kick' || pick.hold === 'both';
  }

  /** The Rasengan / Chidori is ready to dash. */
  private dashReady(f: Fighter): boolean {
    const b = baseAbility(f);
    return !!b?.dash && f.baseCd <= 0 && !(b.charges && f.baseUsed >= b.charges.max);
  }

  /** Free to start a hero move (fighter.ts canAct): standing / crouching / flying, a guard out of blockstun, a combo hit's recovery. */
  private canMove(f: Fighter): boolean {
    if (f.state === 'normal' || f.state === 'crouch' || f.state === 'climb') return true;
    if (f.state === 'block') return f.blockStun <= 0;
    if (f.state === 'melee') {
      const hit = swingHit(f);
      return f.stateTime >= hit.windup + hit.active;
    }
    return false;
  }

  /** Every hero move that would hit `e` from here right now (and is ready), one picked by weight. */
  private pickMove(w: World, f: Fighter, e: Fighter, h: HeroDefinition, guard: boolean): HeroPick | null {
    const cands: HeroPick[] = [];
    const face = e.x >= f.x ? 1 : -1;
    const sx = f.x;
    const sy = f.y - SHOULDER_Y_STAND - 3; // where fireballs / ultimates leave from
    const tx = e.x;
    const ty = e.y - e.h / 2;
    const vx = tx - sx;
    const vy = ty - sy;
    const dist = Math.hypot(vx, vy);
    const ang = Math.atan2(vy, Math.max(1, Math.abs(vx))); // facing-local, + = down
    const level = Math.abs(e.y - f.y);
    const near = Math.abs(e.x - f.x);
    const clear = w.map.clearShot(f.x, f.y - 15, e.x, e.y - 12);
    if (!clear) return null;
    const comboRange = f.hero === 'goku' && f.powerLevel === DRAGON_FIST.level ? DRAGON_FIST.range : FORM_COMBO.range;
    if(heroHasFormCombo(f.hero)&&(transformed(f)||f.hero==='sasuke'||f.hero==='luffy'||f.hero==='naruto')&&f.formComboCd<=0&&dist<=comboRange){

      const fits=f.hero==='sasuke'||(f.hero==='goku'?level<100:f.hero==='luffy'?level<70:near>45&&level<70);
      if(fits)cands.push({hold:f.hero==='naruto'?'kick':'ability',combo:true,ticks:2,mx:face,my:0,weight:BOT_FIGHT.wCombo*(transformed(f)||f.hero==='sasuke'||f.hero==='luffy'?1:BOT_FIGHT.baseCombo)});
    }
    const special = rosterSpecial(f.hero);
    if (special && f.formComboCd <= 0 && dist <= special.reach * 0.86 && level <= 20) {
      cands.push({ hold: 'ability', combo: true, ticks: 2, mx: face, my: 0, weight: BOT_FIGHT.wCombo });
    }
    // the stick: Up / Down to aim (Down only works in the air)
    const upDown = (a: number) => (a < -SECOND_AIM * 0.5 ? -1 : a > SECOND_AIM * 0.5 && !f.grounded ? 1 : 0);

    // --- super: the ultimate locks onto the enemy being faced; enemies crowding the hero set it off at once
    if (ultReady(f) && !this.duelFoe(w, f) && !this.launchHold(w, f) && !this.holdForCombo(w, f) && !powerUpReady(f) && !(hasBankedLevels(f) && f.puCd <= BOT_POWER_UP.ultHold)) { // (a power-up that is ready, or nearly, comes first)


      const sp = h.super;
      const lv = ultLevel(f); // (a banked form shows as the ultimate fires: it fires at that level)
      const pointBlank = near <= 30 && level <= 16;
      let ok = false;
      let my = 0;
      if (sp.bomb?.centered) {
        const radius = sp.bomb.radius + sp.bomb.radiusPerLevel * (lv - 1);
        ok = Math.hypot(vx, ty - (f.y - f.h / 2)) <= radius * 0.85;
      } else if (sp.kind === 'bomb') ok = pointBlank || (dist <= (sp.bomb ? bombRange(f.hero, sp.bomb, lv) : 320) && near >= 4 && Math.abs(ang) <= (f.hero==='sasuke'&&lv>=3?1.45:LOCK_CONE));
      else if (sp.kind === 'fist' && sp.fist) {
        my = upDown(ang);
        const a = my < 0 ? sp.fist.upAngle : my > 0 ? sp.fist.downAngle : 0;
        ok = pointBlank || (dist <= (superFistFor(f.hero, lv)?.range ?? sp.fist.range) && Math.abs(ang - a) <= 0.3);

      } else ok = dist <= (sp.beam?.range ?? 300) && level <= 20;
      const vulnerable=e.state==='flinch'||e.state==='knockdown'||e.state==='melee'&&e.stateTime>swingHit(e).windup;
      const escaping=e.vx*face>80&&near>100;
      if (ok) cands.push({ hold: 'both', ticks: 4, mx: face, my, weight: BOT_FIGHT.wSuper * (vulnerable?BOT_FIGHT.ultPunish:escaping?BOT_FIGHT.ultFleeWeight:1) * (guard ? BOT_FIGHT.vsGuardSuper : 1) * this.ultTiming(w, f, e) * (sp.kind === 'bomb' && e.hero === 'luffy' && !sp.bomb?.centered ? BOT_FIGHT.ultAtLuffyWeight : 1) });

    }

    // --- ability 2 (kick button)
    const s2 = h.second;
    if (f.secondCd <= 0) {
      const w2 = BOT_FIGHT.wSecond;
      if (s2.kind === 'beam' && s2.beam) {
        if ((near >= BOT_FIGHT.beamSafeNear || guard) && dist <= s2.beam.range && level <= 16) {
          // close up: the shortest charge (it has to come out before they move)
          const t = dist < 90 ? Math.ceil(s2.beam.minCharge / DT) + 2 : Math.round(this.rng.range(0.3, 1.2) / DT);
          cands.push({ hold: 'kick', ticks: t, mx: face, my: 0, weight: w2 * (e.hero === 'luffy' && dist >= 110 ? BOT_FIGHT.vsLuffyBeam : 1) });
          // both ultimates ready: the full-charge Kamehameha throws the enemy far away, then the ultimates meet (kameLaunch)
          if (s2.beam.launch && f.hero === 'goku' && !this.isClone && ultSoon(f) && e.hero && e.master < 0 && ultSoon(e) && dist >= 60 && !guard && !w.map.raycastSolid(e.x, e.y - 12, e.x + face * BOT_GOKU.launchRoom, e.y - 12)) {
            cands.push({ hold: 'kick', ticks: Math.ceil((s2.beam.maxCharge + 0.04) / DT), mx: face, my: 0, weight: w2 * BOT_GOKU.launchWeight });
          }
        }
      } else if (s2.kind === 'clones') {
        // (comeback bias: clones are most of a summoner's extra damage, so a clear leader does not call them)
        if (f.cloneCount === 0 && dist <= 220 && this.aggr >= BOT_FIGHT.cloneLeadAggr) cands.push({ hold: 'kick', ticks: 2, mx: face, my: 0, weight: w2 * 1.5 });

      } else if (s2.kind === 'gatling' && s2.gatling) {
        if (near <= gatlingReach(f) && level <= 14) cands.push({ hold: 'kick', ticks: 2, mx: face, my: 0, weight: w2 });
      } else if (s2.kind === 'fireball') {
        const my = upDown(ang);
        const a = my * SECOND_AIM;
        if (usesAmaterasu(f) && s2.amaterasu) {
          // the eye jutsu burns whoever is in Sasuke's view (up to `view` above / below ahead): any range up to its reach
          const inView = dist <= 1 || Math.abs(Math.atan2(vy, vx * face)) <= s2.amaterasu.view;
          if (dist <= amaterasuReach(f).range && inView) cands.push({ hold: 'kick', ticks: 2, mx: face, my: 0, weight: w2 });
        } else if (s2.fireball) {
          const radius = s2.fireball.radius + (f.power === 'hero' ? f.powerLevel : 0) * s2.fireball.radiusPerLevel;
          const targets = w.fighters.filter(o => o !== f && o.alive && !o.gone && !sameTeam(o, f) &&
            Math.hypot(o.x-e.x, o.y-o.h/2-(e.y-e.h/2)) <= radius).length;
          // At close range the wide projectile still overlaps the bodies: the angular cone alone rejects valid shots.
          const crowdClose = BOT_FIGHT.fireballCrowdPointBlank && targets > 1 && near <= 30 && level <= BOT_FIGHT.level;
          if ((dist >= 30 || crowdClose) && dist <= s2.fireball.range * 0.9 && (Math.abs(ang-a) <= 0.25 || crowdClose)) {
            const weight = w2 * Math.min(BOT_FIGHT.fireballCrowdCap, 1 + Math.max(0, targets-1) * BOT_FIGHT.fireballCrowdWeight);
            cands.push({ hold: 'kick', ticks: 2, mx: face, my, weight });
          }
        }
      }
    }

    // --- ability 1
    const b = baseAbility(f);
    if (b && f.baseCd <= 0 && !(b.charges && f.baseUsed >= b.charges.max)) {
      const wb = BOT_FIGHT.wBase;
      if (f.hero === 'jiren' && b.dash) {
        // Eye Force: a shockwave around him, no dash. Use it only when the enemy is inside its reach.
        if (near <= EYE_FORCE.radius - 4 && level <= 16) cands.push({ hold: 'ability', ticks: 2, mx: 0, my: 0, weight: wb * (guard ? 1.5 : 1) });
      } else if (b.kind === 'rasengan' && b.dash) {
        const aim = dashAim(w, f, e, b.dash);
        if (aim) cands.push({ hold: 'ability', ticks: aim.ticks, mx: aim.mx, my: aim.my, weight: wb });
      } else if (b.kind === 'blink' && b.blink) {
        // instant transmission locks on and lands behind them (a guard faces the wrong way then)
        const aim = blinkAim(f, e, b.blink.range + b.blink.assist);
        const alreadyBehind=(f.x-e.x)*e.facing<0&&near<=40&&level<20;
        if (aim&&!alreadyBehind) cands.push({ hold: 'ability', ticks: 1, mx: aim.mx, my: aim.my, weight: wb * (guard ? 2 : 1) });
      } else if (b.kind === 'pistol' && b.stretch && level <= 8) {
        // a shove (no damage): makes space up close, or reaches out to them
        const far = near >= 26 && near <= (b.stretch.maxRange ?? 100) - 40;
        if (near <= 40 || far) cands.push({ hold: 'ability', ticks: Math.ceil(((near + 10) / (b.stretch.extendSpeed ?? 700) + 0.05) / DT), mx: face, my: 0, weight: wb * (far ? 1 : 0.5) });
      }
    }
    // Ichigo's Zangetsu Rush (PUNCH + KICK together, so a `combo` kick pick)
    if (f.hero === 'ichigo' && b?.dash && f.rushCd <= 0) {
      const aim = dashAim(w, f, e, b.dash);
      if (aim) cands.push({ hold: 'kick', combo: true, ticks: aim.ticks, mx: aim.mx, my: aim.my, weight: BOT_FIGHT.wBase });
    }
    if (!cands.length) return null;
    let r = this.rng.next() * cands.reduce((s, c) => s + c.weight, 0);

    for (const c of cands) if ((r -= c.weight) <= 0) return c;
    return cands[cands.length - 1];
  }

  /** Shadow clones only know the Rasengan: aimed in 8 directions at any range up to its reach. */
  private useBase(w: World, f: Fighter, e: Fighter): boolean {
    const b = baseAbility(f);
    if (!b?.dash || f.baseCd > 0 || (b.charges && f.baseUsed >= b.charges.max)) return false;
    const aim = dashAim(w, f, e, b.dash);
    if (!aim || !this.rng.chance(0.12 + this.diff.throwChance * 0.2)) return false;
    this.startMove(f, { hold: 'ability', ticks: aim.ticks, mx: aim.mx, my: aim.my, weight: 1 });
    return true;
  }

  // ------------------------------------------------------------------ guarding (hold BLOCK, BLOCK in sim/constants.ts)

  /** `e` holds a guard up toward us, close enough that punching it would only chip it. */
  private facesGuard(f: Fighter, e: Fighter): boolean {
    if (e.state !== 'block') return false;
    const dx = f.x - e.x;
    return (Math.abs(dx) < 3 || Math.sign(dx) === e.facing) && Math.abs(dx) < BOT_FIGHT.guardWait && Math.abs(e.y - f.y) < BOT_FIGHT.level * 2;
  }

  /** A guard in front of us: never punch into it. Grab it (throws beat the guard) or wait for it to come down. */
  private beatGuard(f: Fighter, e: Fighter, face: number): void {
    const reach = Math.abs(e.x - f.x) <= GRAB_RANGE + e.w / 2 - 1 && Math.abs(e.y - f.y) <= 8;
    if (f.state !== 'normal' && f.state !== 'crouch') return;
    if (!reach) {
      if (f.grounded) this.out.moveX = face; // step into grab range (the guard can't hit back)
      return;
    }
    if (f.grounded && this.rng.chance(this.diff.guardGrab)) {
      this.out.moveX = face;
      this.tap('interact');
    }
  }

  /**
   * The attack the bot sees coming at it soonest: an enemy close in front (pressure) or swinging at it, a hero move
   * winding up / dashing / firing at it, a hero projectile on its way. Only enemies it can see.
   */
  private threat(w: World, f: Fighter): Threat | null {
    let best: Threat | null = null;
    for (const e of w.fighters) {
      if (e === f || !e.alive || e.gone || sameTeam(e, f) || !this.mem.get(e.id)?.seen) continue;
      const t = this.threatFrom(w, f, e);
      if (t && (!best || t.eta < best.eta)) best = t;
    }
    const cx = f.x;
    const cy = f.y - f.h / 2;
    for (const b of w.bullets) {
      if (!b.active || b.owner === f.id || b.tier <= 0) continue;
      const o = w.fighters[b.owner];
      if (!o || sameTeam(o, f)) continue;
      const sp2 = b.vx * b.vx + b.vy * b.vy;
      if (sp2 < 1) continue;
      const t = ((cx - b.x) * b.vx + (cy - b.y) * b.vy) / sp2;
      if (t < 0 || t > 0.6) continue;
      if (Math.hypot(b.x + b.vx * t - cx, b.y + b.vy * t - cy) > 12 + b.size) continue;
      const k: Threat = { e: o, kind: b.tier >= 2 ? 'super' : 'shot', eta: t, key: 'b' + b.owner + ':' + Math.round(b.ox) + ':' + Math.round(b.oy) };
      if (!best || k.eta < best.eta) best = k;
    }
    return best;
  }

  private threatFrom(w: World, f: Fighter, e: Fighter): Threat | null {
    const dx = f.x - e.x; // from them to us
    const adx = Math.abs(dx);
    const level = Math.abs(f.y - e.y);
    const facing = adx < 3 || Math.sign(dx) === e.facing;
    const start = Math.round((w.time - e.stateTime) / DT);
    const key = (k: string) => e.id + ':' + k + ':' + e.state + ':' + e.specialKind + ':' + start;
    if (e.state === 'melee' && e.combo === 0) this.comboStart.set(e.id, start);
    switch (e.state) {
      case 'melee':
      case 'kick': {
        if (!facing || level > BOT_FIGHT.level) return null;
        const hit = e.state === 'kick' ? KICK : swingHit(e);
        if (adx > f.w / 2 + e.w / 2 + hit.range + 8) return null;
        // one decision per combo (the follow-up hits of a combo that landed are true combos anyway)
        const k = e.state === 'kick' ? key('k') : e.id + ':m:' + (this.comboStart.get(e.id) ?? start);
        return { e, kind: 'melee', eta: Math.max(0, hit.windup - e.stateTime), key: k };
      }
      case 'normal':
      case 'crouch': {
        // close in front with fists / a melee weapon, stepping in or between combo hits: a swing can start any
        // moment (a guard is a guess). Someone just standing there is no pressure.
        const def = activeWeapon(e);
        if (!facing || adx > BOT_FIGHT.meleeThreat || level > BOT_FIGHT.level || def.gun || def.throw || e.carry >= 0) return null;
        if (e.comboTimer <= 0 && e.vx * Math.sign(dx) < BOT_FIGHT.pressureSpeed) return null;
        return { e, kind: 'pressure', eta: 0.15, key: key('p') };
      }
      case 'special':
        break;
      default:
        return null;
    }
    if(e.specialKind==='formCombo'&&e.hero==='sasuke'&&e.lockOn===f.id&&e.stateTime<FORM_COMBO.windup){
      return {e,kind:'super',eta:FORM_COMBO.windup-e.stateTime,key:key('kirin')};
    }
    if (superGuard(e)) {
      // an ultimate charging up: a guard can't take that, get out of its way
      const superMove = heroDef(e.hero)?.super;
      const bomb = superMove?.bomb;
      // Centered hits have already landed when there is a state to observe.
      if (bomb?.centered || !facing || adx > (superMove?.beam?.range ?? 550) || level > 220) return null;
      const windup = bomb ? bombWindup(bomb) : superMove?.beam?.minCharge ?? 0.5;
      const eta = e.specialKind === 'superBeam' ? 0 : Math.max(0, windup - e.stateTime);
      return { e, kind: 'super', eta, key: key('s') };
    }
    const t = e.stateTime;
    switch (e.specialKind) {
      case 'rasengan': {
        const d = baseAbility(e)?.dash;
        if (!d || e.recoverAt > 0) return null;
        const ox = f.x - e.x;
        const oy = f.y - e.y;
        const dist = Math.hypot(ox, oy);
        if (e.hero === 'jiren') return dist <= EYE_FORCE.radius + 12 ? { e, kind: 'ability', eta: Math.max(0, EYE_FORCE.windup - t), key: key('r') } : null;
        const dir = dashDir(e);
        if (dist > BOT_FIGHT.dashThreat || (dist > 24 && (ox * dir.x + oy * dir.y) / dist < 0.8)) return null;
        // (the orb leads the dasher by half a body + its radius and touches us half a body early)
        const gap = Math.max(0, dist - e.w / 2 - 4 - d.radius - f.w / 2);
        return { e, kind: 'ability', eta: Math.max(0, d.windup - t) + gap / d.speed, key: key('r') };
      }
      case 'fireball': {
        const fb = heroDef(e.hero)?.second.fireball;
        if (!fb || usesAmaterasu(e) || !facing || level > 30 || adx > fb.range) return null; // (Amaterasu is fire: no guard stops it)
        return { e, kind: 'ability', eta: Math.max(0, fb.windup - t) + adx / fb.speed, key: key('f') };
      }
      case 'gatling': {
        const g = heroDef(e.hero)?.second.gatling;
        if (!g || !facing || level > 16 || adx > gatlingReach(e) + 10) return null;
        return { e, kind: 'ability', eta: 0, key: key('g') };
      }
      case 'beamCharge':
      case 'beam': {
        const bm = heroDef(e.hero)?.second.beam;
        if (!bm || !facing || level > 20 || adx > bm.range) return null;
        return { e, kind: 'ability', eta: e.specialKind === 'beam' ? 0 : 0.3, key: key('b') };
      }
      default:
        return null;
    }
  }

  /**
   * Raise the guard (hold BLOCK) against an attack seen coming - decided once per attack with the difficulty's
   * chance, after its reaction time (or timed as a perfect block when the hit's arrival can be predicted) - and drop
   * it when the attack is over, after BOT_FIGHT.guardMax, when the meter is about to break, or to punish an attacker
   * left reeling by a parry. Runs from any goal. Returns true while the guard owns the inputs. Shadow clones never
   * guard (the sim would not let them anyway).
   */
  private guardStep(w: World, f: Fighter): boolean {
    const can = f.carry < 0 && !this.isClone && f.master < 0;
    if (this.guardOn) {
      const s = f.state;
      const keep = can && (s === 'block' || s === 'normal' || s === 'crouch' || s === 'melee' || s === 'flinch' || s === 'knockdown');
      const t = keep ? this.threat(w, f) : null;
      if (t && t.kind !== 'super') this.guardSeen = this.now;
      const src = w.fighters[this.guardSrc];
      const punish = s === 'block' && !!src && src.alive && src.state === 'flinch' && Math.abs(src.x - f.x) < BOT_FIGHT.guardWait;
      const low = f.guard < BOT_FIGHT.guardLow && f.blockStun <= 0;
      if (!keep || punish || low || t?.kind === 'super' || this.now - this.guardFrom > BOT_FIGHT.guardMax || this.now - this.guardSeen > BOT_FIGHT.guardLinger) {
        this.guardOn = false;
        this.guardRest = this.now + BOT_FIGHT.guardRest;
        if (punish) this.meleeNext = this.now;
        if (t && (t.kind === 'super' || low)) this.startSpace(w, f, t.e);
        return false; // (BLOCK is let go this tick: the guard drops)
      }
      this.out.block = true;
      if (src && s === 'block') {
        const face = src.x >= f.x ? 1 : -1;
        if (f.facing !== face) this.out.moveX = face; // (in the guard the stick only turns around)
      }
      return true;
    }
    if (!can) return false;
    const t = this.threat(w, f);
    if (!t) return false;
    if (t.key !== this.threatKey) {
      this.threatKey = t.key;
      const chance = t.kind === 'super' ? this.diff.disengage : this.diff.block * (t.kind === 'pressure' ? BOT_FIGHT.pressure : 1);
      this.threatGo = this.rng.chance(chance);
      this.threatAt = this.now + this.diff.blockReact;
      this.threatParry = t.kind !== 'pressure' && t.kind !== 'super' && this.rng.chance(this.diff.parry);
    }
    if (!this.threatGo || this.now < this.threatAt) return false;
    if (this.threatParry && t.eta > BLOCK.parryWindow * 0.5) {
      // a perfect block: the guard comes up on the press, so press half the parry window before the hit lands.
      // Meanwhile hold still, facing it (walking in would make it land sooner).
      const face = t.e.x >= f.x ? 1 : -1;
      if (f.facing !== face && (f.state === 'normal' || f.state === 'crouch')) this.out.moveX = face;
      return true;
    }
    this.threatGo = false;
    if (t.kind === 'super') {
      if(this.dashEvade(w,f,t.eta))return true;
      this.evadeUntil=this.now+BOT_FIGHT.evadeHold;
      this.evadeDir=f.x<t.e.x?-1:1;
      this.out.moveX=this.evadeDir;this.out.jump=f.grounded;this.out.block=false;
      return true;
    }
    const s = f.state;
    if (this.now < this.guardRest || f.guard < BOT_FIGHT.guardLow) return false;
    if (s !== 'normal' && s !== 'crouch' && s !== 'melee' && s !== 'flinch' && s !== 'knockdown') return false;
    this.guardOn = true;
    this.guardFrom = this.guardSeen = this.now;
    this.guardSrc = t.e.id;
    this.taps.delete('attack');
    this.out.block = true;
    const face = t.e.x >= f.x ? 1 : -1;
    if (f.facing !== face) this.out.moveX = face;
    return true;
  }

  // ------------------------------------------------------------------ making space

  /**
   * The exchange clock: after BOT_FIGHT.exchange s close to the target, maybe back off (difficulty `disengage`)
   * so a ranged move fits afterwards. Returns true when it just started backing off.
   */
  private exchangeClock(w: World, f: Fighter, e: Fighter, dist: number): boolean {
    if (dist < BOT_FIGHT.close) this.closeT += DT;
    else if (dist > BOT_FIGHT.close * 2) this.closeT = 0;
    if (this.exchangeLen <= 0) this.exchangeLen = this.rng.range(BOT_FIGHT.exchange[0], BOT_FIGHT.exchange[1]);
    if (this.closeT < this.exchangeLen) return false;
    this.closeT = 0;
    this.exchangeLen = this.rng.range(BOT_FIGHT.exchange[0], BOT_FIGHT.exchange[1]);
    if (!this.rng.chance(this.diff.disengage)) return false;
    return this.startSpace(w, f, e);
  }

  /** Back off from `e` to a reachable spot on the far side (nav graph), jumping / rolling / flying on the way. */
  private startSpace(w: World, f: Fighter, e: Fighter): boolean {
    const g = this.graph!;
    const here = g.nearest(f.x, f.y);
    if (!here) return false;
    const away = Math.sign(f.x - e.x) || -f.facing;
    const costs = g.costsFrom(here.id, 1.5, this.edgeCost);
    let best = -1;
    let bestScore = -Infinity;
    for (const n of g.nodes) {
      if (!n.stand || costs[n.id] === Infinity || (n.x - e.x) * away <= 0) continue;
      const score = Math.min(Math.hypot(n.x - e.x, n.y - e.y), BOT_FIGHT.spaceDist + 20) - costs[n.id] * 40;
      if (score > bestScore) {
        bestScore = score;
        best = n.id;
      }
    }
    if (best < 0) return false;
    this.spaceNode = best;
    this.spaceFrom = e.id;
    this.spaceRolled = false;
    this.spaceUntil = this.now + this.rng.range(BOT_FIGHT.space[0], BOT_FIGHT.space[1]) / this.aggr;

    this.closeT = 0;
    this.guardOn = false;
    this.path = [];
    if (f.grounded && f.state === 'normal' && this.rng.chance(0.35)) this.tap('jump');
    void w;
    return true;
  }

  private spaceStep(w: World, f: Fighter): boolean {
    if (this.now >= this.spaceUntil) return false;
    const e = w.fighters[this.spaceFrom];
    const n = this.graph!.nodes[this.spaceNode];
    if (!e || !e.alive || !n || Math.hypot(e.x - f.x, e.y - f.y) > BOT_FIGHT.spaceDist) {
      this.spaceUntil = 0;
      this.rangedUntil = this.now + BOT_FIGHT.rangedWindow;
      return false;
    }
    this.navigate(w, f, n.x, n.y, false); // (on foot: no Rasengan dash / grapple to get there)
    if (!this.script) {
      const away = Math.sign(f.x - e.x) || 1;
      if (f.grounded && f.state === 'normal' && !this.spaceRolled && Math.sign(f.vx) === away && Math.abs(f.vx) > 60) {
        // a roll (i-frames) once we're running, sometimes
        this.spaceRolled = true;
        if (this.rng.chance(0.5 * this.diff.disengage) && !this.prev.moveY) {
          this.out.moveX = away;
          this.out.moveY = 1;
        }
      } else if (!f.grounded && (f.flying ? holdFlies(f) && flightFuel(f, 12) : canTakeOff(f))) {
        // fly up and away (take-off is a third jump press; a metered flight (Gear Fourth) needs stamina)
        if (f.flying) this.out.moveY = -1;
        else this.tap('jump');
      }
    }
    if (this.now + DT >= this.spaceUntil) this.rangedUntil = this.now + BOT_FIGHT.rangedWindow;
    return true;
  }

  /** Which slot to fight with at this distance. */
  private chooseSlot(w: World, f: Fighter, dist: number, seen: boolean, e: Fighter): number {
    if (f.trainer) {
      const ball = f.inv.findIndex(item => item?.id === POKE_BALL);
      if (ball >= 0) return ball;
    }
    let best: number = SLOT.MELEE;
    let bestScore = -Infinity;
    for (let s = 0; s < 5; s++) {
      const it = f.inv[s];
      const id = it ? it.id : 'fists';
      if (s !== SLOT.MELEE && !it) continue;
      const def = weaponDef(id);
      if (def.gadget || def.powerup) continue;
      if (def.gun && it!.ammo <= 0) continue;
      const ai = weaponAi(id);
      let score = ai.value;
      const [lo, hi] = ai.range;
      if (ai.kind === 'melee') score += this.persona.meleeLove - Math.max(0, dist - 40) * 0.3;
      else if (dist > hi) score -= (dist - hi) * 0.15;
      else if (dist < lo) score -= (lo - dist) * 0.6;
      if (ai.kind === 'explosive' && dist < 70) score -= 80; // don't blow ourselves up
      if (def.throw) {
        if (!it || it.ammo <= 0 || !seen || dist < lo || dist > hi || Math.abs(e.y - f.y) > 90) continue;
        if (def.throw.remote && w.items.some((i) => i.active && i.live && i.weaponId === id && i.thrownBy === f.id)) continue;
        // only sometimes, decided per think
        if (this.rng.next() > this.diff.throwChance * this.persona.throwLove * DT * 8) continue;
        score += 30;
      }
      if (s === f.active) score += 6; // hysteresis
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    return best;
  }

  /** Press cycle until the slot is active. Returns true when it is. */
  private select(w: World, f: Fighter, slot: number): boolean {
    if (f.active === slot) return true;
    if (slot !== SLOT.MELEE && !f.inv[slot]) return false;
    if (f.state === 'normal' || f.state === 'crouch' || f.state === 'climb') this.tap('cycle');
    void w;
    return false;
  }

  private shoot(w: World, f: Fighter, e: Fighter): void {
    const def = activeWeapon(f);
    const g = def.gun!;
    const face = e.x >= f.x ? 1 : -1;
    if (f.state !== 'aim') {
      if (f.state !== 'normal' && f.state !== 'crouch') return;
      if (f.facing !== face) {
        this.out.moveX = face; // turn first
        return;
      }
      this.out.attack = !this.prev.attack ? true : false;
      this.aimOffset = this.rng.range(-1, 1) * this.diff.aimError;
      this.aimStart = this.now;
      return;
    }
    if (!f.aimHeld) {
      // between semi-auto shots: re-press
      this.out.attack = !this.prev.attack;
      this.aimOffset = this.rng.range(-1, 1) * this.diff.aimError;
      return;
    }
    if (f.facing !== face) this.out.moveX = face;
    const geo = gunGeometry(f, def);
    let tx = e.x;
    let ty = e.y - e.h * 0.55;
    const speed = g.bulletSpeed;
    const tof = Math.hypot(tx - geo.shoulderX, ty - geo.shoulderY) / speed;
    if (speed < 700) {
      tx += e.vx * tof * 0.8;
      if (g.gravity) ty -= 0.5 * g.gravity * tof * tof;
    }
    const want = clamp(Math.atan2(ty - geo.shoulderY, Math.abs(tx - geo.shoulderX)) + this.aimOffset, -AIM_LIMIT, AIM_LIMIT);
    const diff = want - f.aimAngle;
    this.out.moveY = Math.abs(diff) < 0.006 ? 0 : clamp(diff * 7, -1, 1);
    const onTarget = Math.abs(diff) < this.diff.aimTolerance;
    // don't shoot a wall in our face with explosives
    const blocked = !w.map.clearShot(geo.shoulderX, geo.shoulderY, e.x, e.y - e.h / 2);
    if (g.auto) {
      this.out.attack = !blocked || g.projectile === 'flame';
      if (!onTarget && Math.abs(diff) > 0.25) this.out.attack = true; // keep aiming
      return;
    }
    // semi-auto: release to fire once on target (and off cooldown)
    const ready = onTarget && f.fireCooldown <= 0 && !blocked && this.now - this.aimStart > this.diff.reaction * 0.5;
    this.out.attack = !ready;
  }

  /** Hold to aim/charge a throwable, release on the computed arc. */
  private throwAt(w: World, f: Fighter, th: ThrowStats, e: Fighter): void {
    const face = e.x >= f.x ? 1 : -1;
    if (f.state !== 'aim') {
      if (f.state !== 'normal' && f.state !== 'crouch') return;
      if (f.facing !== face) {
        this.out.moveX = face;
        return;
      }
      if (!this.prev.attack) {
        this.out.attack = true;
        this.holdTicks = 0;
        this.throwAngle = null;
      }
      return;
    }
    if (!f.aimHeld) return;
    this.holdTicks++;
    this.out.attack = true;
    if (th.mine) {
      if (this.holdTicks > 2) this.out.attack = false;
      return;
    }
    if (this.throwAngle === null || this.holdTicks % 10 === 0) {
      const err = this.rng.range(-1, 1) * this.diff.throwError;
      this.throwAngle = solveThrow(w, f, th, e.x + e.vx * 0.4 + err, e.y);
    }
    if (this.throwAngle === null) {
      this.out.attack = this.holdTicks < 3; // no arc: lob it anyway
      return;
    }
    const diff = this.throwAngle - f.aimAngle;
    this.out.moveY = Math.abs(diff) < 0.01 ? 0 : clamp(diff * 7, -1, 1);
    const charged = this.holdTicks * DT >= THROW_AIM.rampTime;
    const cookSafe = !th.cook || f.cook > 0.8;
    if ((charged && Math.abs(diff) < 0.05) || !cookSafe || this.holdTicks > 90) this.out.attack = false;
  }

  /**
   * Gear Fifth: a raised guard flings any shot back at the shooter (sim/projectile.ts), so instead of dodging, face
   * the shot and hold BLOCK until it has passed. Decided once per shot with the difficulty's `reflect` chance; a shot
   * it chose to take is left to dodge(). Returns true while the guard owns the inputs.
   */
  private reflectStep(w: World, f: Fighter): boolean {
    if (this.isClone || !canReflect(f)) {
      this.reflectOn = false;
      return false;
    }
    const cx = f.x;
    const cy = f.y - f.h / 2;
    let eta = Infinity;
    let bigIn = false;
    let face = this.reflectFace;
    for (const b of w.bullets) {
      if (!b.active || b.owner === f.id) continue;
      const o = w.fighters[b.owner];
      if (o && sameTeam(o, f)) continue;
      // (only shots flying mostly sideways reach the front of the guard)
      if (b.tier !== 2 && (Math.abs(b.vx) < 1 || Math.abs(b.vy) > Math.abs(b.vx) * 2)) continue;

      const sp2 = b.vx * b.vx + b.vy * b.vy;
      const t = ((cx - b.x) * b.vx + (cy - b.y) * b.vy) / sp2;
      if (t < 0 || t > BOT_FIGHT.evadeLookahead) continue;
      if (Math.hypot(b.x + b.vx * t - cx, b.y + b.vy * t - cy) > 12 + b.size + (b.explosion?.radius ?? 0) * 0.3) continue;
      let d = this.reflectPick.get(b);
      if (d === undefined || Math.abs(d) !== b.serial + 1) {
        const take = this.rng.chance(b.tier === 2 ? Math.max(this.diff.reflect, BOT_FIGHT.ultReflect) : this.diff.reflect); // (one decision per shot; dodge() skips the ones we take)
        d = take ? b.serial + 1 : -(b.serial + 1);
        this.reflectPick.set(b, d);
        if (take) this.dodged.set(b, b.serial);
      }
      if (d < 0) continue;
      if (t < eta) {
        eta = t;
        bigIn = b.tier === 2;
        face = Math.abs(b.vy) > Math.abs(b.vx) ? (b.ox >= cx ? 1 : -1) : b.vx > 0 ? -1 : 1; // (face the way it comes from)

      }
    }
    // an enemy ultimate about to leave (a bomb gathering, aimed at us or facing us): the guard goes up before it is thrown
    if (eta === Infinity) {
      for (const o of w.fighters) {
        if (o === f || !o.alive || o.gone || o.master >= 0 || sameTeam(o, f) || o.state !== 'special' || o.specialKind !== 'bomb' || o.charge < 0) continue;
        const bomb = heroDef(o.hero)?.super.bomb;
        if (!bomb || bomb.centered) continue;
        if (Math.abs(o.x - f.x) > 700 || Math.abs(o.y - f.y) > 260 || (o.lockOn !== f.id && (f.x - o.x) * o.facing <= 0)) continue;
        const left = bombWindup(bomb) - o.stateTime;
        if (left > BOT_FIGHT.ultGuardLead) continue;
        const key = 'w' + o.id + ':' + Math.round((w.time - o.stateTime) * 60);
        if (key !== this.ultWindKey) { this.ultWindKey = key; this.ultWindTake = this.rng.chance(Math.max(this.diff.reflect, BOT_FIGHT.ultReflect)); }
        if (!this.ultWindTake) continue;
        eta = 0.05;
        bigIn = true;
        face = o.x > f.x ? 1 : -1;
        break;
      }
    }
    // a beam being charged / fired at the front of the guard (Kamehameha): the rubber guard bounces it too
    if (eta === Infinity) {
      for (const o of w.fighters) {
        if (o === f || !o.alive || o.gone || sameTeam(o, f) || o.state !== 'special' || (o.specialKind !== 'beamCharge' && o.specialKind !== 'beam')) continue;
        if ((f.x - o.x) * o.facing <= 0 || Math.abs(o.x - f.x) > 330 || Math.abs(o.y - f.y) > 40) continue;
        const key = o.id + ':' + Math.round((w.time - o.stateTime) * 60);
        if (key !== this.beamKey) { this.beamKey = key; this.beamTake = this.rng.chance(this.diff.reflect); }
        if (!this.beamTake) continue;
        eta = (f.power === 'hero' && f.powerLevel > 0) || !(f.state === 'block' && f.stateTime > REFLECT.baseWindow - 0.05) ? 0.05 : 0.2;
        face = o.x > f.x ? 1 : -1;
        break;
      }
    }
    if (this.reflectOn) {
      const s = f.state;
      const keep = s === 'block' || s === 'normal' || s === 'crouch' || s === 'melee';
      if (eta < Infinity) this.reflectSeen = this.now;
      if (!keep || f.guard < BOT_FIGHT.guardLow * 0.4 || this.now - this.reflectFrom > BOT_FIGHT.reflectMax
        || this.now - this.reflectSeen > BOT_FIGHT.reflectLinger) {
        this.reflectOn = false;
        this.reflectRest = this.now + BOT_FIGHT.reflectRest;
        return false; // (BLOCK is let go this tick)
      }
    } else {
      if (eta > BOT_FIGHT.reflectLead || this.now < this.reflectRest || f.guard < BOT_FIGHT.guardLow * 0.4) return false;
      if (this.chargeTicks > 0 || this.aimTicks > 0 || f.state === 'special' || f.carry >= 0) return false;
      const s = f.state;
      if (s !== 'normal' && s !== 'crouch' && s !== 'melee' && s !== 'aim' && s !== 'block') return false;
      this.reflectOn = true;
      this.reflectFrom = this.reflectSeen = this.now;
      this.guardOn = false;
      this.evadeUntil = 0;
      this.crouchUntil = 0;
      this.taps.delete('attack');
    }
    this.reflectFace = face;
    // (a base-form Luffy's bounce lives only in the first moments of a guard: let go and raise it again for the next shot)
    const base = !(f.power === 'hero' && f.powerLevel > 0);
    this.out.block = !(base && !bigIn && f.state === 'block' && f.stateTime > REFLECT.baseWindow - 0.05 && eta > 0.08);
    this.out.attack = false;
    this.out.kick = false;
    if (f.facing !== face) this.out.moveX = face; // (in the guard the stick only turns around)
    return true;
  }

  /** Incoming projectile: crouch under it or jump over it (skill-limited). Returns true if busy. */
  private dodge(w: World, f: Fighter): boolean {
    if(this.now<this.evadeUntil&&(f.state==='normal'||f.state==='crouch'||f.state==='block')){
      this.out.block=false;this.out.moveX=this.evadeDir;this.out.jump=f.grounded||f.vy<0;return true;
    }
    if (this.now < this.crouchUntil && f.grounded && f.state !== 'aim') {
      this.out.moveY = 1;
      return true;
    }
    if (f.state !== 'normal' && f.state !== 'crouch' && f.state!=='block' && f.state!=='climb') return false;
    const cx = f.x;
    const cy = f.y - f.h / 2;
    for (const b of w.bullets) {
      if (!b.active || b.owner === f.id || this.dodged.get(b)===b.serial) continue;
      const owner=w.fighters[b.owner];if(owner&&sameTeam(f,owner))continue;
      const sp2 = b.vx * b.vx + b.vy * b.vy;
      if (sp2 < 1) continue;
      const t = ((cx - b.x) * b.vx + (cy - b.y) * b.vy) / sp2;
      if (t < 0 || t>BOT_FIGHT.evadeLookahead) continue;
      const px = b.x + b.vx * t - cx;
      const py = b.y + b.vy * t - cy;
      if (Math.hypot(px, py) > 13+b.size+(b.explosion?.radius??0)*.6) continue;
      this.dodged.set(b,b.serial);
      if (!this.rng.chance(b.tier>=2?Math.min(.95,this.diff.dodge+this.diff.disengage*.8):this.diff.dodge)) continue;
      if(this.dashEvade(w,f,t,Math.abs(b.vy)>Math.abs(b.vx)?(b.x<f.x?1:-1):0))return true;
      const horizontal = Math.abs(b.vy) < Math.abs(b.vx) * 0.35;
      if (horizontal && f.grounded && !b.explosion && b.size<4 && b.kind !== 'rocket' && b.y < f.y - 10) {
        this.crouchUntil = this.now + 0.35;
        this.out.moveY = 1;
      } else if (f.grounded) {
        this.evadeUntil=this.now+BOT_FIGHT.evadeHold;
        this.evadeDir=Math.abs(b.vy)>Math.abs(b.vx)*.5?(b.x<f.x?1:-1):(b.vx>0?1:-1);
        if(f.x<40)this.evadeDir=1;else if(f.x>w.map.pxW-40)this.evadeDir=-1;
        this.out.block=false;this.tap('jump');this.out.moveX=this.evadeDir;
      }
      return true;
    }
    return false;
  }

  private dashEvade(w:World,f:Fighter,eta:number,side=0):boolean{
    const d=baseAbility(f)?.dash;
    if(!d||this.isClone||this.chargeTicks>0||eta<d.windup+(ultLevel(f)>0?SUPER_WINDOW:0)+BOT_FIGHT.dashEvadeMargin)return false;
    const rise=BOT_FIGHT.dashEvadeRise;
    if(!this.mobility.tryDash(w,f,f.x+side*rise,f.y-rise,this.now,this.out,true))return false;
    this.script=null;this.path=[];this.guardOn=false;this.out.block=false;this.out.attack=false;this.out.kick=false;
    this.taps.delete('attack');this.taps.delete('jump');
    return true;
  }

  // ------------------------------------------------------------------ other goals

  private loot(w: World, f: Fighter, it: Item): void {
    const near = Math.abs(it.x - f.x) < f.w / 2 + it.w / 2 + 8 && it.y > f.y - f.h - 8 && it.y - it.h < f.y + 8;
    if (near) {
      const def = weaponDef(it.weaponId);
      if (f.inv[def.slot] && !def.powerup) this.tap('interact');
      this.out.moveX = Math.sign(it.x - f.x);
      if (it.y < f.y - 6 && f.grounded && f.state === 'normal') this.tap('jump'); // it's on a ledge/box
      this.trackProgress(w, f, true);
      return;
    }
    this.navigate(w, f, it.x, it.y);
  }

  private heal(f: Fighter): void {
    if (f.inv[SLOT.GADGET]?.id !== 'medkit') {
      this.nextThink = this.now;
      return;
    }
    if (f.state === 'aim' && f.aimHeld) {
      this.out.attack = false;
      return;
    }
    if (f.active !== SLOT.GADGET) this.tap('cycle');
    else this.tap('attack');
  }

  /** Run to the reachable node that gets us farthest from (x, y) quickly. */
  private flee(f: Fighter, x: number, y: number): void {
    const g = this.graph!;
    const here = g.nearest(f.x, f.y);
    if (!here) return;
    if (f.state === 'aim' && f.aimHeld) this.out.attack = false;
    let best: NavNode | null = null;
    let bestScore = -Infinity;
    const costs = g.costsFrom(here.id, 2.5, this.edgeCost);
    for (const n of g.nodes) {
      if (!n.stand || costs[n.id] === Infinity) continue;
      const score = Math.hypot(n.x - x, n.y - y) - costs[n.id] * 60;
      if (score > bestScore) {
        bestScore = score;
        best = n;
      }
    }
    if (best) this.navigate(this.world!, f, best.x, best.y);
  }

  // ------------------------------------------------------------------ navigation motor

  /** Move toward a world point using the nav graph. */
  private navigate(w: World, f: Fighter, x: number, y: number, heroTravel = true): void {
    const g = this.graph!;
    if(heroTravel&&!this.isClone&&(f.hero==='naruto'||f.hero==='luffy')&&transformed(f)&&f.formComboCd<=0&&this.canMove(f)&&this.goal.t==='loot'){
      const orbId=this.goal.item,orb=w.items.find(i=>i.id===orbId),dist=Math.hypot(x-f.x,y-f.y);
      if(orb?.active&&orb.weaponId==='powerorb'&&dist>70&&dist<=FORM_COMBO.range&&clearHeroLane(w,f,orb.x,orb.y)){
        this.script=null;this.path=[];
        this.startMove(f,{hold:f.hero==='naruto'?'kick':'ability',combo:true,ticks:2,mx:x>=f.x?1:-1,my:f.hero==='naruto'?-1:0,weight:1});return;
      }
    }
    if (f.state === 'aim' && f.aimHeld) {
      this.out.attack = false;
      return;
    }
    if(heroTravel&&f.hero&&!this.isClone&&this.mobility.consider(w,f,g,x,y,this.now,this.out,this.now<this.noPathUntil)){
      this.script=null;this.path=[];this.progressT=this.now;this.progressX=f.x;this.progressY=f.y;return;
    }
    if (this.script) {
      this.runScript(f);
      return;
    }
    const goal = g.nearest(x, y);
    if (!goal) return;
    const here = this.currentNode(f);

    // near the target on the same node: walk straight at it
    if (here && here.id === goal.id) {
      if (Math.abs(x - f.x) > 3) this.out.moveX = Math.sign(x - f.x);
      this.path = [];
      this.trackProgress(w, f, true);
      return;
    }
    if (!here && f.grounded && f.state !== 'climb') {
      // standing somewhere the graph doesn't know (on a prop, a corpse...): walk to the nearest node
      const n = g.nearest(f.x, f.y);
      if (n) this.out.moveX = Math.sign(n.x - f.x) || 1;
      this.trackProgress(w, f, false);
      return;
    }
    if (!here || !f.grounded) {
      // airborne or between cells: keep drifting toward the next waypoint
      const step = this.path[this.pathIdx];
      if (step) this.out.moveX = Math.sign(g.nodes[step.edge.to].x - f.x) || 0;
      if (f.state === 'climb' && step) this.climbToward(f, g.nodes[step.edge.to]);
      if (f.state !== 'climb') return;
    }

    const needPlan = goal.id !== this.pathGoal || this.pathIdx >= this.path.length || this.now >= this.replanAt;
    if (needPlan && here) {
      const p = g.path(here.id, goal.id, this.edgeCost);
      this.pathGoal = goal.id;
      this.replanAt = this.now + 1.2;
      if (!p) {
        this.path = [];
        this.noPathUntil = this.now + 1.5;
        return;
      }
      this.path = p;
      this.pathIdx = 0;
    }
    // skip steps we've already completed (or that start where we stand)
    if (here) {
      for (let i = this.pathIdx; i < this.path.length; i++) {
        if (this.path[i].from === here.id) {
          this.pathIdx = i;
          break;
        }
        if (this.path[i].edge.to === here.id) this.pathIdx = i + 1;
      }
    }
    const step = this.path[this.pathIdx];
    if (!step) return;
    const from = g.nodes[step.from];
    const to = g.nodes[step.edge.to];
    if (here && here.id !== step.from && here.id !== to.id) {
      this.replanAt = this.now; // off the path
      return;
    }
    const e = step.edge;
    switch (e.kind) {
      case 'walk':
        if (f.state === 'climb') {
          this.out.moveX = e.dir; // step off the ladder
          this.out.moveY = 0;
        } else this.out.moveX = Math.sign(to.x - f.x) || e.dir;
        break;
      case 'climb':
        this.climbToward(f, to);
        break;
      default:
        // scripted jump/fall/drop: line up on the node center, stand still, then replay the script
        if (this.align(f, from)) this.script = { edge: e, from: step.from, t: 0, air: false };
        break;
    }
    this.trackProgress(w, f, false);
  }

  private currentNode(f: Fighter): NavNode | null {
    const g = this.graph!;
    if (f.state === 'climb') return g.at(Math.floor(f.x / TILE), Math.floor((f.y - 1) / TILE));
    if (!f.grounded) return null;
    const n = g.nodeUnder(f.x, f.y, f.w / 2);
    if (n) return n;
    // standing on a prop / corpse: count as the node underneath it
    const below = g.nearest(f.x, f.y);
    return below && below.y - f.y < 24 && below.y >= f.y ? below : null;
  }

  private climbToward(f: Fighter, to: NavNode): void {
    if (f.state !== 'climb') {
      if (Math.abs(f.x - to.x) > 4) {
        this.out.moveX = Math.sign(to.x - f.x);
        return;
      }
      this.out.moveY = to.y < f.y ? -1 : 1;
      return;
    }
    const dy = to.y - f.y;
    this.out.moveY = Math.abs(dy) < 1 ? 0 : Math.sign(dy);
  }

  /** Get to the node center with ~zero velocity. Returns true when ready. */
  private align(f: Fighter, n: NavNode): boolean {
    const dx = n.x - f.x;
    if (Math.abs(dx) > 5) {
      this.out.moveX = Math.sign(dx);
      return false;
    }
    if (Math.abs(f.vx) > 20) return false; // let it decelerate
    if (Math.abs(dx) > 2.5) {
      if ((this.now * 60) % 3 < 1) this.out.moveX = Math.sign(dx); // nudge
      return false;
    }
    return f.grounded && f.state === 'normal';
  }

  private runScript(f: Fighter): void {
    const s = this.script!;
    const mv = MANEUVERS[s.edge.m];
    mv.policy(s.t, f, s.edge.dir, this.out);
    s.t++;
    if (!f.grounded) s.air = true;
    const done = (s.air && f.grounded && f.state === 'normal') || s.t > 160 || (f.state !== 'normal' && f.state !== 'ledge' && f.state !== 'ledgeClimb');
    if (!done) return;
    this.script = null;
    const here = this.graph!.nodeUnder(f.x, f.y, f.w / 2);
    if (!here || here.id !== s.edge.to) {
      // didn't land where the graph said (something changed, or we got hit): avoid this edge a while
      const key = s.from + ':' + s.edge.to;
      this.penalties.set(key, (this.penalties.get(key) ?? 0) + 2);
      this.replanAt = this.now;
    } else if (this.pathIdx < this.path.length) {
      this.pathIdx++;
    }
  }

  /** Stuck detection: no progress for a while → jump, then penalize the edge and re-plan. */
  private trackProgress(w: World, f: Fighter, direct: boolean): void {
    if (f.state !== 'normal' && f.state !== 'climb' && f.state !== 'crouch') {
      this.progressT = this.now;
      return;
    }
    if (Math.hypot(f.x - this.progressX, f.y - this.progressY) > 4) {
      this.progressX = f.x;
      this.progressY = f.y;
      this.progressT = this.now;
      this.stuckLevel = 0;
      return;
    }
    const stuck = this.now - this.progressT;
    if (stuck > STUCK_TIME && f.state === 'crouch') {
      // Jumping cannot free a body pinned under a low ceiling. Crawl back out before replanning.
      this.unstickUntil = this.now + BOT_FIGHT.crawlEscapeTime;
      this.unstickDir = -(Math.sign(this.out.moveX) || f.facing);
      if (this.goal.t === 'loot') this.ignoreItems.set(this.goal.item, this.now + BOT_FIGHT.unreachableLootIgnore);
      this.goal = { t: 'roam', node: -1 };
      this.nextThink = this.unstickUntil;
      this.script = null;
      this.path = [];
      this.out.moveX = this.unstickDir;
      this.out.moveY = 0;
      this.out.jump = false;
      this.progressT = this.now;
      this.stuckLevel = 0;
      return;
    }
    if (stuck > STUCK_TIME && this.stuckLevel === 0) {
      this.stuckLevel = 1;
      this.tap('jump');
    } else if (stuck > STUCK_TIME * 2.2 && this.stuckLevel === 1) {
      this.stuckLevel = 2;
      const step = this.path[this.pathIdx];
      if (step) this.penalties.set(step.from + ':' + step.edge.to, (this.penalties.get(step.from + ':' + step.edge.to) ?? 0) + 5);
      this.path = [];
      this.replanAt = this.now;
      if (direct) this.goal = { t: 'roam', node: -1 };
      this.nextThink = this.now;
    } else if (stuck > STUCK_TIME * 4) {
      // still stuck: random walk + jump for a moment
      this.progressT = this.now;
      this.stuckLevel = 0;
      this.goal = { t: 'roam', node: -1 };
      this.tap('jump');
    }
    void w;
  }

  /** Debug info for overlays/tests. */
  debug(): { goal: string; path: number; stuck: number; persona: string; info: string } {
    let info = '';
    const w = this.world;
    if (w && this.goal.t === 'loot') {
      const id = this.goal.item;
      const it = w.items.find((i) => i.id === id);
      const n = it && this.graph!.nearest(it.x, it.y);
      if (it) info = `${it.weaponId}@${it.x.toFixed(1)},${it.y.toFixed(1)} g=${it.grounded} node=${n ? n.tx + ',' + n.ty : '-'}`;
    }
    return { goal: this.goal.t, path: Math.max(0, this.path.length - this.pathIdx), stuck: this.stuckLevel, persona: this.persona.name, info };
  }
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** The combo hit a fighter is swinging (fighter.ts meleeStats: a hero's fists use the hero combo). */
function swingHit(f: Fighter): MeleeHit {
  const def = activeWeapon(f);
  const combo = (def === FISTS ? heroDef(f.hero)?.combo : null) ?? (def.melee ?? FISTS.melee!).combo;
  return combo[Math.min(f.combo, combo.length - 1)];
}

/**
 * Quantize a direction (y down) to the 8-way stick: past DIAG it is a diagonal, past STEEP straight up / down.
 * (A target overlapping us, within half a body sideways, counts as ahead unless it's well above / below.)
 */
function stick8(vx: number, vy: number, facing: number): { mx: number; my: number } {
  const ang = Math.atan2(vy, Math.max(Math.abs(vx), 8));
  let mx = Math.sign(vx) || facing;
  const my = ang < -DIAG ? -1 : ang > DIAG ? 1 : 0;
  if (my !== 0 && Math.abs(ang) > STEEP) mx = 0;
  return { mx, my };
}

/**
 * Aim the Rasengan / Chidori dash at `e` (8 directions; on the ground it can't aim down): the stick and how long to
 * hold the button (until the dash has had time to reach them). null when the dash line misses them, they're out of
 * reach or a wall is in between.
 */
function dashAim(w: World, f: Fighter, e: Fighter, d: DashStats): { mx: number; my: number; ticks: number } | null {
  const ox = f.x;
  const oy = f.y - FIGHTER_H / 2 - 3;
  const vx = e.x - ox;
  const vy = e.y - e.h / 2 - oy;
  if (Math.hypot(vx, vy) > Math.min(240, d.speed * d.maxTime * 0.8)) return null;
  const { mx, my } = stick8(vx, vy, f.facing);
  if (my > 0 && f.grounded) return null;
  const len = Math.hypot(mx, my);
  const ux = mx / len;
  const uy = my / len;
  const along = vx * ux + vy * uy;
  const across = Math.abs(vx * uy - vy * ux);
  // (a target overlapping us is passed by the orb on the dash's first tick: it needs to be a little ahead)
  if (along < 6 || across > d.radius + (Math.abs(uy) > 0.5 ? e.w / 2 : e.h / 2) + 2) return null;
  if (!w.map.clearShot(ox, oy, e.x, e.y - e.h / 2)) return null;
  const ticks = Math.min(Math.ceil(d.maxTime / DT), Math.ceil((d.windup + Math.max(0, along) / d.speed + 0.2) / DT));
  return { mx, my, ticks };
}

/** Instant transmission toward `e`: the stick that locks onto them (hero.ts blinkDestination), null if none does. */
function blinkAim(f: Fighter, e: Fighter, reach: number): { mx: number; my: number } | null {
  const vx = e.x - f.x;
  const vy = e.y - e.h / 2 - (f.y - FIGHTER_H / 2);
  const s = stick8(vx, vy, f.facing);
  if (s.my > 0 && f.grounded) s.my = 0;
  const len = Math.hypot(s.mx, s.my) || 1;
  const along = (vx * s.mx + vy * s.my) / len;
  const across = Math.abs(vx * s.my - vy * s.mx) / len;
  return along >= 6 && along <= reach - 4 && across <= 14 ? s : null;
}

/**
 * Pick the aim angle (local, + = down) that lands a full-power throw closest to (x, y).
 * Simulates the same ballistic arc the arc preview uses. null if nothing lands near.
 */
export function solveThrow(w: World, f: Fighter, th: ThrowStats, x: number, y: number): number | null {
  const o = throwOrigin(f);
  const grav = GRAVITY * w.gravityScale;
  let best: number | null = null;
  let bestErr = 40;
  const probe = { ...f, vx: 0, vy: 0 } as Fighter;
  for (let a = -1.3; a <= 0.5; a += 0.05) {
    probe.aimAngle = a;
    let { vx, vy } = throwVelocity(probe, th, 1);
    let px = o.x;
    let py = o.y;
    const step = 1 / 30;
    for (let i = 0; i < 60; i++) {
      const nx = px + vx * step;
      const ny = py + vy * step;
      vy += grav * step;
      if (w.map.solidAtPx(nx, ny) || (vy > 0 && ny >= y - 2)) {
        const err = Math.abs(nx - x) + Math.abs(ny - y) * 0.5;
        if (err < bestErr) {
          bestErr = err;
          best = a;
        }
        break;
      }
      px = nx;
      py = ny;
    }
  }
  return best;
}

