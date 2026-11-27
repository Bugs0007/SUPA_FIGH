import { applyHit, computeDamage, hitWasBlocked, sameTeam } from './combat';
import { BLOCK, DT } from './constants';
import { REFLECT } from './data/heroes';
import { reflectDamage, reflectsShot, superGuard } from './hero';

import type { ExplosionStats, ProjectileKind } from './data/weapons';
import type { Fighter } from './fighter';
import { deployedPartner } from './pokemon';
import { explode } from './explosion';
import { ignite, igniteTile, isFlammableTile, spawnFire } from './fire';
import { segmentAabb } from './physics';
import { damageProp, pushProp } from './prop';
import type { World } from './world';
import type { PokemonSpecies } from './data/pokemon';

export interface Bullet {
  active: boolean;
  /** Generation of this pooled slot, so AI decisions apply to one shot rather than the slot forever. */
  serial: number;
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  /** tracer origin (muzzle, or last ricochet point) */
  ox: number;
  oy: number;
  owner: number;
  weapon: string;
  damage: number;
  range: number;
  traveled: number;
  falloff: number;
  knock: number;
  ricochet: boolean;
  bounces: number;
  pierce: number;
  hitIds: number[];
  canHitOwner: boolean;
  kind: ProjectileKind;
  gravity: number;
  explosion: ExplosionStats | null;
  ignite: number;
  /** hit radius around fighters/props (energy orbs); 0 = a point */
  size: number;
  /**
   * Caliber of a hero's ranged attack (sim/clash.ts): tier 2 = super, 1 = ability, 0 = an ordinary weapon (never
   * clashes); `form` = the caster's form level when it was cast.
   */
  tier: number;
  form: number;
  /** Source remains attached when an elemental move is reflected. */
  pokemon: PokemonSpecies | '';
  target: number;
  homing: number;
  /** a team combo ultimate (sim/teamUlt.ts): how many heroes it merges; 0 = an ordinary shot */
  combo: number;
}

export interface BulletSpawn {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ox: number;
  oy: number;
  owner: number;
  weapon: string;
  damage: number;
  range: number;
  falloff: number;
  knock: number;
  ricochet: boolean;
  pierce: number;
  kind: ProjectileKind;
  gravity?: number;
  explosion?: ExplosionStats | null;
  ignite?: number;
  size?: number;
  tier?: number;
  form?: number;
  pokemon?: PokemonSpecies | '';
  target?: number;
  homing?: number;
  combo?: number;
}

export function newBullet(): Bullet {
  return {
    active: false,
    serial: 0,
    x: 0,
    y: 0,
    px: 0,
    py: 0,
    vx: 0,
    vy: 0,
    ox: 0,
    oy: 0,
    owner: -1,
    weapon: '',
    damage: 0,
    range: 0,
    traveled: 0,
    falloff: 1,
    knock: 0,
    ricochet: false,
    bounces: 0,
    pierce: 0,
    hitIds: [],
    canHitOwner: false,
    kind: 'bullet',
    gravity: 0,
    explosion: null,
    ignite: 0,
    size: 0,
    tier: 0,
    form: 0,
    pokemon: '',
    target: -1,
    homing: 0,
    combo: 0,
  };
}

export function initBullet(b: Bullet, s: BulletSpawn): Bullet {
  b.active = true;
  b.serial=(b.serial??0)+1;
  b.x = b.px = s.x;
  b.y = b.py = s.y;
  b.vx = s.vx;
  b.vy = s.vy;
  b.ox = s.ox;
  b.oy = s.oy;
  b.owner = s.owner;
  b.weapon = s.weapon;
  b.damage = s.damage;
  b.range = s.range;
  b.traveled = 0;
  b.falloff = s.falloff;
  b.knock = s.knock;
  b.ricochet = s.ricochet;
  b.bounces = s.ricochet ? 2 : 0;
  b.pierce = s.pierce;
  b.hitIds.length = 0;
  b.canHitOwner = false;
  b.kind = s.kind;
  b.gravity = s.gravity ?? 0;
  b.explosion = s.explosion ?? null;
  b.ignite = s.ignite ?? 0;
  b.size = s.size ?? 0;
  b.tier = s.tier ?? 0;
  b.form = s.form ?? 0;
  b.pokemon = s.pokemon ?? '';
  b.target = s.target ?? -1;
  b.homing = s.homing ?? 0;
  b.combo = s.combo ?? 0;
  return b;
}

/** Kinds that don't pass through wood/glass (they burn or blow up on it instead). */
const SOLID_HITTERS: ReadonlySet<ProjectileKind> = new Set<ProjectileKind>(['flame', 'rocket', 'flare', 'chakra', 'ki', 'cannonball']);

function burst(w: World, b: Bullet, x: number, y: number): void {
  if (b.explosion) explode(w, x - Math.sign(b.vx) * 2, y - Math.sign(b.vy) * 2, b.explosion, b.owner, b.weapon, b.tier ? b.form : undefined);
}

/** Blast-only projectiles (supers) fly through friends, the owner's clones and corpses: only a live enemy sets them off. */
function blastTarget(w: World, b: Bullet, f: Fighter): boolean {
  if (!f.alive || f.trainer?.mounted || (b.owner >= 0 && f.master === b.owner)) return false;
  const owner = b.owner >= 0 ? w.fighters[b.owner] : undefined;
  return !owner || w.settings.friendlyFire || !sameTeam(owner, f);
}

/** Flames and flares light up what they land on. */
function scorch(w: World, b: Bullet, x: number, y: number, tx: number, ty: number): void {
  // (a fire jutsu is a ki projectile that carries `ignite`: it lights what it lands on as well)
  if (b.kind !== 'flame' && b.kind !== 'flare' && b.ignite <= 0) return;
  if (isFlammableTile(w.map.get(tx, ty))) igniteTile(w, tx, ty, b.owner);
  const chance = b.kind === 'flare' || b.ignite > 0 ? 1 : 0.06;
  if (w.rng.chance(chance)) spawnFire(w, x - Math.sign(b.vx) * 3, y - 3, -b.vx * 0.05, -40, b.owner);
}

interface WallHit {
  t: number;
  nx: number;
  ny: number;
  ricochet: boolean;
  material: string;
  tx: number;
  ty: number;
}

/**
 * Gear Fourth's belly (a quarter of the damage) and Gear Fifth's guard (the floor bulges up like rubber, a tenth) fling
 * the shot back at the one who fired it. Same speed, the blast of a super too; it now belongs to the rubber man.
 */
function reflectBullet(w: World, f: Fighter, b: Bullet, hx: number, hy: number): void {
  const speed = Math.hypot(b.vx, b.vy) || 1;
  const dist = b.traveled + Math.hypot(hx - b.x, hy - b.y);
  const dmg = computeDamage({ base: b.damage, falloff: b.falloff, distFrac: dist / b.range });
  f.guard = Math.max(1, f.guard - dmg * BLOCK.cost * REFLECT.guardCost);
  f.guardWait = BLOCK.regenDelay;
  f.blockStun = Math.max(f.blockStun, 0.12); // (the guard flexes; the art reads it)
  const attacker = b.owner;
  const source = w.fighters[attacker];
  b.target = source?.trainer ? deployedPartner(w, source)?.id ?? attacker : attacker;
  // back toward where it came from (the shooter), else straight back
  let dx = b.ox - hx;
  let dy = b.oy - hy;
  const len = Math.hypot(dx, dy);
  if (len < 12) {
    dx = -b.vx;
    dy = -b.vy;
  }
  const n = Math.hypot(dx, dy) || 1;
  b.vx = (dx / n) * speed;
  b.vy = (dy / n) * speed;
  b.x = b.px = hx;
  b.y = b.py = hy;
  b.ox = hx;
  b.oy = hy;
  b.traveled = 0;
  const big = b.tier === 2;
  const keep = big ? Math.max(reflectDamage(f), REFLECT.superKeep) : reflectDamage(f);
  if (big) {
    // an ultimate comes back faster, and the bounce is a big moment (event `big`)
    b.vx *= REFLECT.superSpeedMul;
    b.vy *= REFLECT.superSpeedMul;
    b.range = Math.max(b.range, 900);
    b.size = Math.max(b.size, 6);
  }
  b.damage *= keep;
  if (b.explosion) b.explosion = { ...b.explosion, damage: b.explosion.damage * keep };
  b.owner = f.id;
  b.canHitOwner = false;
  b.hitIds.length = 0;
  b.hitIds.push(f.id);
  b.bounces = 0;
  w.emit({ t: 'reflect', victim: f.id, attacker, x: hx, y: hy, dir: b.vx >= 0 ? 1 : -1, big: big || undefined });
}

/** Advance every active bullet by one tick: swept vs fighters and tiles. */
export function updateBullets(w: World): void {
  const map = w.map;
  for (const b of w.bullets) {
    if (!b.active) continue;
    b.px = b.x;
    b.py = b.y;
    const target = b.homing > 0
 ? w.fighters[b.target] : undefined;
    if (target?.alive && !target.gone && !target.trainer?.mounted && target.pokemon?.move !== 'recall') {
      const owner = w.fighters[b.owner];
      const tx = target.x;
      const ty = target.y - target.h * 0.5;
      if ((!owner || !sameTeam(owner, target)) && w.map.clearShot(b.x, b.y, tx, ty)) {
        const speed = Math.hypot(b.vx, b.vy);
        const current = Math.atan2(b.vy, b.vx);
        const desired = Math.atan2(ty - b.y, tx - b.x);
        const difference = Math.atan2(Math.sin(desired - current), Math.cos(desired - current));
        const turn = Math.max(-b.homing * DT, Math.min(b.homing * DT, difference));
        b.vx = Math.cos(current + turn) * speed;
        b.vy = Math.sin(current + turn) * speed;
      }
    }
    if (b.gravity !== 0) b.vy += b.gravity * DT;
    if (b.kind === 'flame') {
      b.vx *= 0.97;
      b.vy *= 0.97;
    }
    let remaining = DT;
    // a tick can split into several segments (ricochets, pierced fighters)
    for (let seg = 0; seg < 5 && remaining > 1e-6 && b.active; seg++) {
      const nx = b.x + b.vx * remaining;
      const ny = b.y + b.vy * remaining;
      const segLen = Math.hypot(nx - b.x, ny - b.y);

      // nearest fighter / corpse
      let bestT = 2;
      let bestF = -1;
      for (const f of w.fighters) {
        if (f.gone || f.pokemon && (!f.alive || f.master === b.owner)) continue;
        if (f.trainer?.mounted || f.id === b.owner && !b.canHitOwner) continue;
        if (b.hitIds.includes(f.id)) continue;
        if (f.alive && f.invuln > 0) continue;
        // (an ultimate flies through a fighter who is loading his own: he cannot be hit, and his answer must be able to meet it)
        if (b.tier === 2 && superGuard(f)) continue;
        if (b.explosion?.blastOnly && !blastTarget(w, b, f)) continue;
        const r = b.size;
        const t = segmentAabb(b.x, b.y, nx, ny, f.x - f.w / 2 - r, f.y - f.h - r, f.x + f.w / 2 + r, f.y + r);
        if (t < 0) continue;
        const sharesImpact = bestF >= 0 && (t - bestT) * segLen <= 1 && deployedPartner(w, w.fighters[bestF]) === f;
        if (t < bestT || sharesImpact) {
          bestT = t;
          bestF = f.id;
        }
      }
      // props are solid targets (stop every projectile)
      let bestP = -1;
      for (let i = 0; i < w.props.length; i++) {
        const p = w.props[i];
        if (!p.active) continue;
        const r = b.size;
        const t = segmentAabb(b.x, b.y, nx, ny, p.x - p.w / 2 - r, p.y - p.h - r, p.x + p.w / 2 + r, p.y + r);
        if (t >= 0 && t < bestT) {
          bestT = t;
          bestP = i;
          bestF = -1;
        }
      }

      // tiles up to the fighter
      let wall: WallHit | null = null;
      const x0 = b.x;
      const y0 = b.y;
      map.traverse(x0, y0, nx, ny, (tx, ty, t, cnx, cny) => {
        if (t > bestT) return true;
        const d = map.def(tx, ty);
        if (!d.solid) return false;
        if (d.bulletPass && !SOLID_HITTERS.has(b.kind)) {
          if (t > 0) {
            b.damage *= d.passMul;
            if (d.breakable) w.breakTile(tx, ty);
            else w.emit({ t: 'splinter', x: x0 + (nx - x0) * t, y: y0 + (ny - y0) * t });
          }
          return false;
        }
        wall = { t, nx: cnx, ny: cny, ricochet: d.ricochet, material: d.material, tx, ty };
        return true;
      });

      const wh = wall as WallHit | null;
      if (wh && wh.t <= bestT) {
        const hx = x0 + (nx - x0) * wh.t;
        const hy = y0 + (ny - y0) * wh.t;
        b.traveled += segLen * wh.t;
        remaining *= 1 - wh.t;
        if (wh.t === 0 && wh.nx === 0 && wh.ny === 0) {
          // spawned inside a wall
          w.emit({ t: 'impact', x: hx, y: hy, nx: 0, ny: 0, material: wh.material });
          burst(w, b, hx, hy);
          b.active = false;
          break;
        }
        const bouncy = w.mods.has('bouncy') && b.kind !== 'flame' && b.kind !== 'rocket';
        if ((wh.ricochet || bouncy) && (b.ricochet || bouncy) && b.bounces > 0 && (bouncy || w.rng.chance(0.8))) {
          if (wh.nx !== 0) b.vx = -b.vx;
          if (wh.ny !== 0) b.vy = -b.vy;
          const jitter = w.rng.range(-0.18, 0.18);
          const c = Math.cos(jitter);
          const s = Math.sin(jitter);
          const vx = b.vx * c - b.vy * s;
          b.vy = b.vx * s + b.vy * c;
          b.vx = vx;
          b.bounces--;
          b.damage *= 0.75;
          b.canHitOwner = true;
          b.hitIds.length = 0;
          b.x = hx + wh.nx * 0.5;
          b.y = hy + wh.ny * 0.5;
          b.ox = b.x;
          b.oy = b.y;
          w.emit({ t: 'ricochet', x: hx, y: hy });
          continue;
        }
        if (b.kind !== 'flame') w.emit({ t: 'impact', x: hx, y: hy, nx: wh.nx, ny: wh.ny, material: wh.material });
        b.x = hx;
        b.y = hy;
        b.active = false;
        burst(w, b, hx, hy);
        scorch(w, b, hx, hy, wh.tx, wh.ty);
        break;
      }

      if (bestP >= 0) {
        const p = w.props[bestP];
        const hx = b.x + (nx - b.x) * bestT;
        const hy = b.y + (ny - b.y) * bestT;
        const speed = Math.hypot(b.vx, b.vy) || 1;
        b.x = hx;
        b.y = hy;
        b.active = false;
        if (b.kind !== 'flame') w.emit({ t: 'impact', x: hx, y: hy, nx: -Math.sign(b.vx), ny: 0, material: p.type === 'crate' ? 'wood' : 'metal' });
        pushProp(p, (b.vx / speed) * b.knock * 0.8, (b.vy / speed) * b.knock * 0.4 - 10);
        damageProp(w, p, b.damage, b.owner);
        burst(w, b, hx, hy);
        break;
      }

      if (bestF >= 0) {
        const f = w.fighters[bestF];
        const hx = b.x + (nx - b.x) * bestT;
        const hy = b.y + (ny - b.y) * bestT;
        // (an ultimate falling from above, like the Bijudama from Kurama, bounces off the guard too: no front test for a steep one)
        if (reflectsShot(f, b.tier) && f.guard > 0 && ((hx - f.x) * f.facing >= -BLOCK.frontTol || (b.tier === 2 && Math.abs(b.vy) > Math.abs(b.vx))) && f.master < 0) {


          reflectBullet(w, f, b, hx, hy);
          break;
        }
        if (b.explosion?.blastOnly) {
          // a super: no separate contact damage, it goes off on the body it touched (the blast is the whole hit)
          b.x = hx;
          b.y = hy;
          b.active = false;
          explode(w, Math.max(f.x - f.w / 2, Math.min(f.x + f.w / 2, hx)), Math.max(f.y - f.h, Math.min(f.y, hy)), b.explosion, b.owner, b.weapon, b.form);
          break;
        }
        const speed = Math.hypot(b.vx, b.vy) || 1;
        const dist = b.traveled + segLen * bestT;
        const dmg = computeDamage({ base: b.damage, falloff: b.falloff, distFrac: dist / b.range });
        const connected = applyHit(w, f, {
          damage: dmg,
          kbX: (b.vx / speed) * b.knock,
          kbY: (b.vy / speed) * b.knock * 0.5,
          attacker: b.owner,
          weapon: b.weapon,
          kind: b.kind === 'flame' ? 'fire' : 'bullet',
          x: hx,
          y: hy,
        });
        // a raised guard stops the bullet (no burn, no piercing through)
        const blocked = hitWasBlocked();
        if (connected && b.ignite > 0 && !blocked) ignite(w, f, b.ignite, b.owner);
        b.hitIds.push(f.id);
        if (b.explosion) {
          b.active = false;
          burst(w, b, hx, hy);
          break;
        }
        b.x = hx;
        b.y = hy;
        b.traveled = dist;
        if (b.pierce > 0 && !blocked) {
          // keep flying from the hit point; hitIds stops us re-hitting the same fighter
          b.pierce--;
          b.damage *= 0.7;
          remaining *= 1 - bestT;
          continue;
        }
        b.active = false;
        break;
      }

      b.x = nx;
      b.y = ny;
      b.traveled += segLen;
      remaining = 0;
    }
    if (b.traveled >= b.range && b.active) {
      b.active = false;
      burst(w, b, b.x, b.y);
    }
    if (b.x < -300 || b.x > map.pxW + 300 || b.y < -300 || b.y > map.pxH + 300) b.active = false;
  }
}
