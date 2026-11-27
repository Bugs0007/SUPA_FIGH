// Team combo ultimate: "Naruto calls his teammates". Naruto (leader) with his ultimate ready presses ULT + BLOCK (bots decide
// by themselves); every ally with an ultimate ready flies to him (hero-specific fast route), they hang in the air stacked
// (Naruto at the bottom, Ichigo above him, Luffy above both, anyone else on top) and hold a shared charge. On release ONE merged
// volley flies at the target (or an enemy ultimate in flight), carrying all their blasts at the same speed, in the same direction.
// It is a tier-2 shot like every ultimate (it clashes with an enemy ultimate in the big blast, bigger for a combo: sim/clash.ts) and
// never with a teammate's. Each participant's ultimate is spent at release; a call that fails (leader hit, ...) costs nothing.

import { sameTeam } from './combat';
import { DT, ULT_WINDUP } from './constants';
import { heroDef, superFistFor, ultCooldown } from './data/heroes';
import type { ExplosionStats } from './data/weapons';
import { cancelMove, setState, type Fighter } from './fighter';
import { incomingThreat, leadAngle, meleeMuls, superBlast, ultIntercept, ultimateTarget, ultReady } from './hero';
import type { World } from './world';

export const TEAM_ULT = {
  /** at most this many heroes in the stack (the leader included) */
  maxMembers: 4,
  /** seconds the allies get to arrive; the ones not there then are left out */
  gatherMax: 1.8,
  /** charge seconds: the volley can go after `chargeMin`, and goes by itself at `chargeMax` (a longer charge = a bigger volley, capped) */
  chargeMin: 0.5,
  chargeMax: ULT_WINDUP,
  /** vertical gap (px) between two heroes in the stack, and how close counts as arrived */
  slotGap: 30,
  arrive: 6,
  /** px/s of the flight to the stack (the fastest route of each hero: Luffy's stretch launch, Ichigo's Shunpo chain) */
  joinSpeed: { luffy: 1100, ichigo: 1300 } as Record<string, number>,
  joinSpeedDefault: 900,
  /** the merged volley: speed, size and how the blasts add up */
  speed: 620,
  size: 12,
  sizePerMember: 5,
  sizeCharge: 6,
  damageMul: 0.75,
  damageCharge: 0.25,
  radiusMul: 1.2,
  radiusPerMember: 14,
  /** the blast when a combo volley meets an enemy ultimate (a normal ult clash is ULT_CLASH) */
  clash: { radius: 440, damage: 380, knock: 1500, shake: 2.2, breakRadius: 64 },
};

export interface TeamCombo {
  team: number;
  /** fighter ids from the bottom of the stack up; [0] is the leader */
  members: number[];
  /** has member i reached its place */
  arrived: boolean[];
  phase: 'gather' | 'charge';
  /** seconds in this phase */
  t: number;
  /** seconds of charge so far (capped) */
  charge: number;
  /** the leader let go: the volley goes as soon as the minimum charge is there */
  release: boolean;
}

const ORDER = ['naruto', 'ichigo', 'luffy'];

/** `Bullet.combo` of the merged volley = members + 8 x (bits of the heroes inside it): who is in the volley, for the renderer. */
const HERO_BIT: Record<string, number> = { luffy: 1, ichigo: 2 };
export const comboCount = (v: number): number => v & 7;
export const comboHasHero = (v: number, hero: string): boolean => ((v >> 3) & (HERO_BIT[hero] ?? 0)) !== 0;


/** Where member `idx` hangs: straight above the leader, `slotGap` px apart. */
export function comboSlot(w: World, c: TeamCombo, idx: number): { x: number; y: number } {
  const L = w.fighters[c.members[0]];
  return { x: L.x, y: L.y - idx * TEAM_ULT.slotGap };
}

function slotFree(w: World, x: number, y: number): boolean {
  return !w.map.solidAtPx(x, y - 4) && !w.map.solidAtPx(x, y - 20);
}

/** Allies that would answer the call: alive, in the fight, with their ultimate ready. */
export function comboAllies(w: World, f: Fighter): Fighter[] {
  const out = w.fighters.filter((o) => o !== f && o.alive && !o.gone && o.master < 0 && !o.pokemon && !o.trainer && !!o.hero && sameTeam(o, f) && ultReady(o)
    && o.state !== 'knockdown' && o.state !== 'flinch' && o.carry < 0 && (heroDef(o.hero)?.super.kind === 'bomb' ? !heroDef(o.hero)!.super.bomb?.centered : !!superFistFor(o.hero, 1)));
  const rank = (o: Fighter) => { const i = ORDER.indexOf(o.hero); return i < 0 ? ORDER.length + o.id : i; };
  return out.sort((a, b) => rank(a) - rank(b)).slice(0, TEAM_ULT.maxMembers - 1);
}

/** Naruto with the ultimate ready, nobody else calling, and at least one ally that can answer. */
export function canTeamUlt(w: World, f: Fighter): boolean {
  return f.hero === 'naruto' && f.master < 0 && f.alive && !f.gone && !w.combo && ultReady(f) && comboAllies(w, f).length > 0;
}

export function startTeamUlt(w: World, f: Fighter): boolean {
  if (!canTeamUlt(w, f)) return false;
  const allies = comboAllies(w, f);
  const members = [f.id];
  const tmp: TeamCombo = { team: f.team, members, arrived: [true], phase: 'gather', t: 0, charge: 0, release: false };
  // (Luffy has the first pick of a place: under a ceiling the free places are the low ones, and he must not be the one left out)
  const pick = [...allies].sort((a, b) => (b.hero === 'luffy' ? 1 : 0) - (a.hero === 'luffy' ? 1 : 0));
  for (const a of pick) {
    // (a place with no room, e.g. under a ceiling: that ally stays out)
    const s = comboSlot(w, tmp, members.length);
    if (slotFree(w, s.x, s.y)) members.push(a.id);
  }
  // (then the stack order: Ichigo, then Luffy on top)
  const rank = (id: number): number => { const i = ORDER.indexOf(w.fighters[id].hero); return i < 0 ? ORDER.length + id : i; };
  members.splice(1, members.length - 1, ...members.slice(1).sort((a, b) => rank(a) - rank(b)));
  if (members.length < 2) return false;
  tmp.arrived = members.map((_, i) => i === 0);
  for (const id of members) {
    const m = w.fighters[id];
    if (m.state === 'special') cancelMove(w, m);
    setState(m, 'special');
    m.specialKind = 'teamUlt';
    m.stateTime = 0;
    m.lockOn = -1;
    m.flying = false;
    m.flyHold = false;
    m.charge = 0;
  }
  w.combo = tmp;
  w.emit({ t: 'comboCall', f: f.id, x: f.x, y: f.y - f.h / 2, n: members.length });
  return true;
}

function abort(w: World, c: TeamCombo): void {
  for (const id of c.members) {
    const m = w.fighters[id];
    if (m.state === 'special' && m.specialKind === 'teamUlt') cancelMove(w, m);
  }
  w.combo = null;
}

/** The blast the volley carries: the blasts of everyone in it added up (a bit less each), wider with every hero and with the charge. */
function comboBlast(w: World, c: TeamCombo): ExplosionStats {
  const L = w.fighters[c.members[0]];
  let damage = 0;
  let radius = 0;
  let knock = 0;
  let breakRadius = 0;
  let base: ExplosionStats | null = null;
  for (const id of c.members) {
    const m = w.fighters[id];
    const def = heroDef(m.hero)!;
    const level = Math.max(1, m.powerLevel, 1);
    let ex: ExplosionStats;
    if (def.super.kind === 'bomb' && def.super.bomb) ex = superBlast(m, def.super.bomb, level);
    else {
      const s = superFistFor(m.hero, level)!;
      const lv = Math.max(1, level) - 1;
      ex = { radius: s.shock, damage: s.damage * meleeMuls(m).dmg, knock: 420 + 40 * lv, breakRadius: 12 + 4 * lv, shake: 0.5, core: 0.6, edge: 0.45, blastOnly: true, spareOwner: true };
    }
    if (id === L.id) base = ex;
    damage += ex.damage;
    radius = Math.max(radius, ex.radius);
    knock = Math.max(knock, ex.knock);
    breakRadius = Math.max(breakRadius, ex.breakRadius);
  }
  const frac = c.charge / TEAM_ULT.chargeMax;
  return {
    ...base!,
    damage: damage * TEAM_ULT.damageMul * (1 + TEAM_ULT.damageCharge * frac),
    radius: radius * TEAM_ULT.radiusMul + TEAM_ULT.radiusPerMember * (c.members.length - 1),
    knock: knock * 1.15,
    breakRadius,
    shake: 0.9 + 0.2 * c.members.length,
  };
}

/** The merged volley leaves: aimed at an enemy ultimate in flight, else at the target in front (never at a teammate's ultimate). */
function release(w: World, c: TeamCombo): void {
  const L = w.fighters[c.members[0]];
  const n = c.members.length;
  const blast = comboBlast(w, c);
  const frac = c.charge / TEAM_ULT.chargeMax;
  const size = TEAM_ULT.size + TEAM_ULT.sizePerMember * (n - 1) + TEAM_ULT.sizeCharge * frac;
  const threat = incomingThreat(w, L, true);
  if (threat) L.facing = threat.x >= L.x ? 1 : -1;
  const target = threat ? null : ultimateTarget(w, L, 900);
  if (target) L.facing = target.x >= L.x ? 1 : -1;
  const speed = TEAM_ULT.speed;
  let sx = L.x + L.facing * (size + 14);
  let sy = L.y - L.h / 2 - ((n - 1) * TEAM_ULT.slotGap) / 2;
  const meet = ultIntercept(w, L, sx, sy, speed, threat);
  if (meet?.from) {
    sx = meet.from.x;
    sy = meet.from.y;
  }
  let angle = 0;
  if (meet) angle = meet.angle;
  else if (target) angle = leadAngle(L, sx, sy, target, speed);
  L.stretchAngle = angle;
  w.spawnBullet({
    x: sx, y: sy, vx: L.facing * speed * Math.cos(angle), vy: Math.sin(angle) * speed, ox: sx, oy: sy,
    owner: L.id, weapon: L.hero + ':super', damage: blast.damage, range: 4000, falloff: 1, knock: 300,
    ricochet: false, pierce: 0, kind: 'chakra', gravity: 0, size, explosion: blast, tier: 2, form: Math.max(1, L.powerLevel), combo: n + 8 * c.members.reduce((m, id) => m | (HERO_BIT[w.fighters[id].hero] ?? 0), 0),
  });
  w.emit({ t: 'comboRelease', f: L.id, x: sx, y: sy, n });
  for (const id of c.members) {
    const m = w.fighters[id];
    m.specialCd = ultCooldown(heroDef(m.hero)!);
    m.vx -= m.facing * 40;
    cancelMove(w, m);
  }
  w.combo = null;
}

/** Once per tick after the fighters moved: arrivals, the charge, the release, and the end of a call that fell apart. */
export function updateTeamUlt(w: World): void {
  const c = w.combo;
  if (!c) return;
  const L = w.fighters[c.members[0]];
  if (!L.alive || L.gone || L.state !== 'special' || L.specialKind !== 'teamUlt') return abort(w, c);
  for (let i = c.members.length - 1; i > 0; i--) {
    const m = w.fighters[c.members[i]];
    if (m.alive && !m.gone && m.state === 'special' && m.specialKind === 'teamUlt') continue;
    c.members.splice(i, 1);
    c.arrived.splice(i, 1);
  }
  if (c.members.length < 2) return abort(w, c);
  c.t += DT;
  if (c.phase === 'gather') {
    if (c.arrived.every(Boolean) || c.t >= TEAM_ULT.gatherMax) {
      // (whoever did not make it is left out)
      for (let i = c.members.length - 1; i > 0; i--) {
        if (c.arrived[i]) continue;
        cancelMove(w, w.fighters[c.members[i]]);
        c.members.splice(i, 1);
        c.arrived.splice(i, 1);
      }
      if (c.members.length < 2) return abort(w, c);
      c.phase = 'charge';
      c.t = 0;
    }
    return;
  }
  c.charge = Math.min(TEAM_ULT.chargeMax, c.t);
  if ((c.release && c.t >= TEAM_ULT.chargeMin) || c.t >= TEAM_ULT.chargeMax) release(w, c);
}
