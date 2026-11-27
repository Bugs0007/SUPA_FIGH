import { snapSpawn } from './spawnSpot';
import { applyHit, teamKey } from './combat';
import { CRASH, DT, RESPAWN_PROTECTION, SUDDEN_DEATH_DPS, TILE } from './constants';
import { freshAmmo, spawnableWeapons, stacks, weaponDef } from './data/weapons';
import { spawnFire, updateBurning, updateFire, type BurningTile, type FirePatch } from './fire';
import type { SimEvent } from './events';
import { activeWeapon, createFighter, dropCooked, selectBestSlot, updateFighter, type Fighter, type FighterSpawn } from './fighter';
import { emptyIntent, type Intent } from './intent';
import { createItem, updateItems, type Item } from './item';
import { createProp, updateProps, type Prop } from './prop';
import { PROPS, type PropType } from './data/props';
import { clonePlain, withoutDef, type WorldSnapshot } from './snapshot';
import { buildGimmicks, gravityMult, updateGimmicks, type Gimmicks } from './gimmicks';
import { maxClones, POWER_ORB } from './data/heroes';
import { POKE_BALL, pokemonSpecies, pokemonStage, pokemonTeam, trainerTeam } from './data/pokemon';
import { pokemonAttack } from './data/pokemonAttacks';
import { evolvePartner } from './pokemon';
import { dismissClone, resolveOrbClashes, transform } from './hero';
import { parseMap, type MapDef, type ParsedMap } from './map/mapData';
import { TileMap } from './map/tilemap';
import { TK } from './map/tiles';
import { initBullet, newBullet, updateBullets, type Bullet, type BulletSpawn } from './projectile';
import { resolveClashes } from './clash';
import { updateTeamUlt, type TeamCombo } from './teamUlt';
import { Rng } from './rng';

export interface WorldSettings {
  friendlyFire: boolean;
  /** 0 = no weapon spawns, 1 = normal, 2 = lots */
  weaponSpawnRate: number;
  gravityScale: number;
  /** restrict map weapon spawns to these ids (undefined = all spawnable) */
  weaponPool?: string[];
  /** active chaos modifier ids (data/modifiers.ts) */
  modifiers?: string[];
  /** dead fighters come back as poltergeists (Brawl) */
  ghosts?: boolean;
  /** Gun Game: no weapon pickups, no drops on death (the mode hands out weapons) */
  noPickups?: boolean;
  /** rare hero power-up pickups (M9) appear during the round */
  heroPowers?: boolean;
  /** falling out of the map kills (default true); false = the fighter is thrown back in (THROW_IN in constants.ts) */
  fallDeath?: boolean;
  /** with fallDeath off, bots still die from falls (Co-op: the enemy waves) */
  fallDeathBots?: boolean;
}

export const DEFAULT_WORLD_SETTINGS: WorldSettings = {
  friendlyFire: false,
  weaponSpawnRate: 1,
  gravityScale: 1,
};

const MAX_BULLETS = 512;
/** share of map weapon spawns stocked at round start, and seconds between new drops (balance) */
const INITIAL_WEAPON_FRACTION = 0.8;
const WEAPON_RESPAWN: [number, number] = [5, 9];
const MAX_WEAPON_ITEMS = 22;
/** seconds until the first hero power-up, then between power-ups (only one on the ground at a time) */
const POWER_FIRST: [number, number] = [9, 15];
const POWER_EVERY: [number, number] = [13, 19];
/** orbs lying around at once */
const POWER_MAX_ON_GROUND = 2;
const NO_INTENT = emptyIntent();

/** One round of play. Pure simulation: no rendering, no audio, no DOM. */
export class World {
  readonly def: MapDef;
  readonly parsed: ParsedMap;
  readonly map: TileMap;
  readonly rng: Rng;
  readonly settings: WorldSettings;
  tick = 0;
  time = 0;
  fighters: Fighter[] = [];
  bullets: Bullet[] = [];
  items: Item[] = [];
  props: Prop[] = [];
  fires: FirePatch[] = [];
  /** Naruto's shadow clones are real fighters in reserved slots after the players; this is true when there are any */
  readonly hasClones: boolean;
  /** wooden tiles on fire, keyed by tile index */
  burningTiles = new Map<number, BurningTile>();
  /** platform tiles smashed by crashing fighters: they come back when `t` (s) runs out */
  crashed: { tx: number; ty: number; kind: number; t: number }[] = [];
  /** seconds of Bullet Time left (the world runs slow; the owner gets two updates per tick) */
  bulletTime = 0;
  bulletTimeOwner = -1;
  /** the team combo ultimate in progress (sim/teamUlt.ts) */
  combo: TeamCombo | null = null;
  /** 0 = off, 1 = everyone revealed (bots know all positions), 2 = + HP drain */
  suddenDeath = 0;
  /** mode objective area bots should go to (King of the Hill), px rect */
  objective: { x: number; y: number; w: number; h: number } | null = null;
  private drainAcc = 0;
  private readonly specs: FighterSpawn[];
  events: SimEvent[] = [];
  killY: number;
  gravityScale: number;
  gimmicks: Gimmicks;
  /** active chaos modifiers */
  readonly mods: Set<string>;
  private weaponRate: number;
  private fireStormTimer = 3;
  private nextItemId = 1;
  private nextPropId = 1;
  private weaponTimer = 0;
  private powerTimer = 0;

  constructor(def: MapDef, specs: FighterSpawn[], settings: WorldSettings, seed: number) {
    this.def = def;
    this.parsed = parseMap(def);
    this.map = new TileMap(this.parsed);
    this.rng = new Rng(seed);
    this.settings = settings;
    this.mods = new Set(settings.modifiers ?? []);
    this.weaponRate = settings.weaponSpawnRate * (this.mods.has('armory') ? 3 : 1);
    this.gravityScale = settings.gravityScale * (def.gravityScale ?? 1) * (this.mods.has('lowGravity') ? 0.5 : 1);
    this.killY = this.map.pxH + (def.killMargin ?? 48);
    // reserved clone slots: one block per fighter whose hero makes shadow clones (they start out of the world)
    const slots: FighterSpawn[] = [];
    specs.forEach((s, i) => {
      if (s.hero === 'ash') {
        for (const companion of pokemonTeam(s.pokemonTeam, pokemonSpecies(s.pokemon))) {
          slots.push({ name: pokemonStage(companion, 0).name, team: teamKey({ id: i, team: s.team }),
            isBot: false, upJumps: false, master: i, companion });
        }
      }
      const n = maxClones(s.hero ?? '');
      for (let k = 0; k < n; k++) slots.push({ name: 'CLONE', team: teamKey({ id: i, team: s.team }), isBot: true, upJumps: false, hero: s.hero, master: i });
    });
    this.specs = [...specs, ...slots];
    this.hasClones = slots.some(s => !s.companion);

    const pts = this.def.orderedSpawns ? [...this.parsed.spawns] : this.rng.shuffle([...this.parsed.spawns]);
    if (pts.length === 0) pts.push({ x: this.map.pxW / 2, y: TILE * 2 });
    specs.forEach((s, i) => {
      const custom = s.spawnAt ? snapSpawn(this.map, s.spawnAt.x, s.spawnAt.y) : null;
      const p = custom ?? pts[i % pts.length];
      const jitter = !custom && i >= pts.length ? this.rng.range(-6, 6) : 0;
      const f = createFighter(i, s, p.x + jitter, p.y);
      f.facing = p.x < this.map.pxW / 2 ? 1 : -1;
      f.grounded = true;
      f.invuln = 0.6; // brief spawn protection
      if (this.mods.has('turbo')) f.speedBoost = 1e9;
      this.fighters.push(f);
    });
    slots.forEach((spec, k) => {
      const f = createFighter(specs.length + k, spec, 0, 0);
      f.alive = false;
      f.gone = true;
      f.hp = 0;
      f.state = 'dead';
      f.invuln = 0;
      this.fighters.push(f);
      const trainer = this.fighters[f.master]?.trainer;
      if (f.pokemon && trainer) {
        const member = trainer.team.find(member => member.species === f.pokemon!.species)!;
        member.slot = f.id;
        const stage = pokemonStage(member.species, member.stage);
        f.pokemon.stage = f.pokemon.previousStage = member.stage;
        f.w = stage.width;
        f.h = stage.height;
        f.maxHp = stage.hp;
        if (trainer.species === member.species) trainer.slot = f.id;
      }
    });

    for (const p of this.parsed.props) this.spawnProp(this.mods.has('explosive') && p.type === 'crate' ? 'barrel' : p.type, p.x, p.y);
    this.gimmicks = buildGimmicks(this);
    this.spawnInitialWeapons();
    this.weaponTimer = this.nextWeaponDelay();
    if (settings.heroPowers) this.powerTimer = this.rng.range(POWER_FIRST[0], POWER_FIRST[1]);
  }

  emit(e: SimEvent): void {
    this.events.push(e);
  }

  // ------------------------------------------------------------ snapshots (D70)

  /** Everything that changes while a round runs, as plain data. */
  snapshot(): WorldSnapshot {
    const g = this.gimmicks;
    return {
      tick: this.tick,
      time: this.time,
      rng: this.rng.state,
      bulletTime: this.bulletTime,
      bulletTimeOwner: this.bulletTimeOwner,
      combo: clonePlain(this.combo),
      suddenDeath: this.suddenDeath,
      objective: clonePlain(this.objective),
      drainAcc: this.drainAcc,
      fireStormTimer: this.fireStormTimer,
      nextItemId: this.nextItemId,
      nextPropId: this.nextPropId,
      weaponTimer: this.weaponTimer,
      powerTimer: this.powerTimer,
      fighters: clonePlain(this.fighters),
      bullets: clonePlain(this.bullets),
      items: clonePlain(this.items),
      props: this.props.map(withoutDef),
      fires: clonePlain(this.fires),
      burning: [...this.burningTiles].map(([k, t]) => [k, clonePlain(t)]),
      crashed: clonePlain(this.crashed),
      tiles: Array.from(this.map.tiles),
      gimmicks: {
        movers: g.movers.map(withoutDef),
        hazards: g.hazards.map(withoutDef),
        gravity: g.gravity.map(withoutDef),
        drops: g.drops.map(withoutDef),
        waves: g.waves.map(withoutDef),
        cannons: g.cannons.map(withoutDef),
      },
      events: clonePlain(this.events),
    };
  }

  /**
   * Overwrite this world with a snapshot. The world must have been constructed with the same map, fighter
   * specs, settings and seed as the one the snapshot came from (the static parts are not in the snapshot).
   */
  restore(s: WorldSnapshot): void {
    if (s.fighters.length !== this.fighters.length || s.tiles.length !== this.map.tiles.length) {
      throw new Error('snapshot does not belong to this world (different fighters or map)');
    }
    const c = clonePlain(s);
    this.tick = c.tick;
    this.time = c.time;
    this.rng.state = c.rng;
    this.bulletTime = c.bulletTime;
    this.bulletTimeOwner = c.bulletTimeOwner;
    this.combo = c.combo ?? null;
    this.suddenDeath = c.suddenDeath;
    this.objective = c.objective;
    this.drainAcc = c.drainAcc;
    this.fireStormTimer = c.fireStormTimer;
    this.nextItemId = c.nextItemId;
    this.nextPropId = c.nextPropId;
    this.weaponTimer = c.weaponTimer;
    this.powerTimer = c.powerTimer;
    this.fighters.forEach((f, i) => {
      Object.assign(f, c.fighters[i]);
      if (f.trainer) trainerTeam(f.trainer);
      if (f.pokemon) {
        const p = f.pokemon;
        p.shots ??= !p.fired ? 0 : p.move === 'shot' || p.move === 'ultimate'
          ? pokemonAttack(p.species, p.stage, p.move === 'ultimate' ? 'ultimate' : 'shot').pulses : 1;
        f.pokemon.queued ??= false;
      }
    });
    this.bullets = c.bullets.map(b => ({ ...b, pokemon: b.pokemon ?? '', target: b.target ?? -1, homing: b.homing ?? 0 }));
    this.items = c.items;
    this.props = c.props.map((p) => ({ ...p, def: PROPS[p.type] }));
    this.fires = c.fires;
    this.burningTiles = new Map(c.burning);
    this.crashed = c.crashed ?? [];
    this.map.tiles.set(c.tiles);
    this.map.changes.length = 0;
    const g = this.gimmicks;
    const apply = (dst: object[], src: Record<string, unknown>[]) => dst.forEach((d, i) => Object.assign(d, src[i]));
    apply(g.movers, c.gimmicks.movers);
    apply(g.hazards, c.gimmicks.hazards);
    apply(g.gravity, c.gimmicks.gravity);
    apply(g.drops, c.gimmicks.drops);
    apply(g.waves, c.gimmicks.waves);
    apply(g.cannons, c.gimmicks.cannons);
    this.events = c.events;
  }

  step(intents: readonly Intent[]): void {
    this.tick++;
    this.time = this.tick * DT;
    updateGimmicks(this);
    if (this.crashed.length > 0) this.updateCrashed();
    if (this.hasClones) this.updateCloneLinks();
    for (let i = 0; i < this.fighters.length; i++) {
      const f = this.fighters[i];
      updateFighter(this, f, intents[i] ?? NO_INTENT);
      if (this.bulletTime > 0 && this.bulletTimeOwner === i && f.alive) {
        // bullet time: the owner lives at double speed inside the slowed world
        const px = f.px;
        const py = f.py;
        updateFighter(this, f, intents[i] ?? NO_INTENT);
        f.px = px;
        f.py = py;
      }
      if (f.trainer && f.alive && !f.trainer.mounted) {
        const orb = this.findItemNear(f, 2, f.id);
        if (orb) this.pickUp(f, orb, true);
      }
      updateBurning(this, f);
    }
    // Rasengan / Chidori orbs that met this tick: settled once everyone has moved (order-independent)
    resolveOrbClashes(this);
    if (this.combo) updateTeamUlt(this);
    if (this.bulletTime > 0) this.bulletTime = Math.max(0, this.bulletTime - DT);
    if (this.suddenDeath >= 2) this.drain();
    if (this.mods.has('firestorm')) this.fireStorm();
    // hero ranged attacks meeting in the air (before they move on and hit anyone)
    resolveClashes(this);
    updateBullets(this);
    updateItems(this);
    updateProps(this);
    updateFire(this);
    this.updateWeaponSpawner();
    if (this.settings.heroPowers) this.updatePowerSpawner();
    if (this.tick % 120 === 0) this.items = this.items.filter((it) => it.active);
  }

  /** Clones vanish with their master; masters know how many clones are out. */
  private updateCloneLinks(): void {
    for (const f of this.fighters) f.cloneCount = 0;
    for (const c of this.fighters) {
      if (c.master < 0 || !c.alive || c.pokemon) continue;
      const m = this.fighters[c.master];
      if (!m.alive || m.gone) dismissClone(this, c);
      else {
        m.cloneCount++;
        c.cloneForm = m.power === 'hero' ? m.powerLevel : 0;
      }
    }
  }

  /** A shadow clone steps out of its reserved slot beside its master. */
  spawnClone(slot: Fighter, master: Fighter, x: number, y: number, hp: number, maxHp: number, facing: 1 | -1): void {
    Object.assign(slot, createFighter(slot.id, this.specs[slot.id], x, y));
    slot.hp = hp;
    slot.maxHp = maxHp;
    slot.facing = facing;
    slot.invuln = 0.25;
    slot.vy = -50;
    slot.cloneForm = master.power === 'hero' ? master.powerLevel : 0;
    master.cloneCount++;
    this.emit({ t: 'clone', f: master.id, x, y, facing, id: slot.id });
  }

  private fireStorm(): void {
    this.fireStormTimer -= DT;
    if (this.fireStormTimer > 0) return;
    this.fireStormTimer = this.rng.range(0.6, 1.6);
    spawnFire(this, this.rng.range(TILE, this.map.pxW - TILE), -TILE, this.rng.range(-30, 30), 80, -1);
  }

  private drain(): void {
    this.drainAcc += SUDDEN_DEATH_DPS * DT;
    if (this.drainAcc < 1) return;
    const dmg = this.drainAcc;
    this.drainAcc = 0;
    for (const f of this.fighters) {
      if (f.alive) applyHit(this, f, { damage: dmg, kbX: 0, kbY: 0, attacker: -1, weapon: 'suddendeath', kind: 'drain', ignoreInvuln: true });
    }
  }

  /** Bring a dead fighter back (Deathmatch): fresh state at the spawn farthest from living enemies. */
  respawn(f: Fighter): void {
    let best = this.parsed.spawns[0] ?? { x: this.map.pxW / 2, y: TILE * 2 };
    let bestD = -1;
    for (const p of this.parsed.spawns) {
      let d = Infinity;
      for (const o of this.fighters) if (o !== f && o.alive && teamKey(o) !== teamKey(f)) d = Math.min(d, Math.hypot(o.x - p.x, o.y - p.y));
      d += this.rng.range(0, 40); // don't always pick the same corner
      if (d > bestD) {
        bestD = d;
        best = p;
      }
    }
    Object.assign(f, createFighter(f.id, this.specs[f.id], best.x, best.y));
    if (this.mods.has('turbo')) f.speedBoost = 1e9;
    f.facing = best.x < this.map.pxW / 2 ? 1 : -1;
    f.grounded = true;
    f.invuln = RESPAWN_PROTECTION;
    this.emit({ t: 'respawn', f: f.id, x: best.x, y: best.y });
  }

  // ------------------------------------------------------------ queries

  aliveTeams(): Set<number> {
    const s = new Set<number>();
    for (const f of this.fighters) if (f.alive) s.add(teamKey(f));
    return s;
  }

  living(): Fighter[] {
    return this.fighters.filter((f) => f.alive);
  }

  // ------------------------------------------------------------ spawning

  spawnBullet(s: BulletSpawn): Bullet | null {
    let b: Bullet | null = null;
    for (const c of this.bullets) {
      if (!c.active) {
        b = c;
        break;
      }
    }
    if (!b) {
      if (this.bullets.length >= MAX_BULLETS) return null;
      b = newBullet();
      this.bullets.push(b);
    }
    initBullet(b, s);
    if (this.mods.has('bouncy') && b.kind !== 'flame' && b.kind !== 'rocket') b.bounces = 4;
    return b;
  }

  spawnProp(type: PropType, x: number, y: number): Prop {
    const p = createProp(this.nextPropId++, type, x, y);
    this.props.push(p);
    return p;
  }

  /** Gravity multiplier at a point (map + gravity zones). */
  gravityAt(x: number, y: number): number {
    return gravityMult(this, x, y);
  }

  spawnItem(weaponId: string, ammo: number, dur: number, x: number, y: number, vx = 0, vy = 0): Item {
    const it = createItem(this.nextItemId++, weaponId, ammo, dur, x, y);
    it.vx = vx;
    it.vy = vy;
    this.items.push(it);
    return it;
  }

  spawnWeapon(id: string, x: number, y: number): Item {
    const def = weaponDef(id);
    return this.spawnItem(id, freshAmmo(def), def.melee?.durability ?? 1, x, y);
  }

  private pool() {
    let all = spawnableWeapons();
    if (this.mods.has('noGuns')) all = all.filter((w) => !w.gun);
    const ids = this.settings.weaponPool;
    return ids ? all.filter((w) => ids.includes(w.id)) : all;
  }

  randomWeaponId(): string | null {
    const pool = this.pool();
    if (pool.length === 0) return null;
    return this.rng.weighted(pool, (w) => w.spawnWeight).id;
  }

  private spawnInitialWeapons(): void {
    const rate = this.weaponRate;
    if (rate <= 0) return;
    const pts = this.rng.shuffle([...this.parsed.weaponSpawns]);
    const n = Math.min(pts.length, Math.ceil(pts.length * INITIAL_WEAPON_FRACTION * rate));
    for (let i = 0; i < n; i++) {
      const id = this.randomWeaponId();
      if (id) this.spawnWeapon(id, pts[i].x, pts[i].y - 1);
    }
  }

  private nextWeaponDelay(): number {
    const rate = Math.max(0.05, this.weaponRate);
    return this.rng.range(WEAPON_RESPAWN[0], WEAPON_RESPAWN[1]) / rate;
  }

  private updateWeaponSpawner(): void {
    if (this.weaponRate <= 0) return;
    this.weaponTimer -= DT;
    if (this.weaponTimer > 0) return;
    this.weaponTimer = this.nextWeaponDelay();
    let count = 0;
    for (const it of this.items) if (it.active) count++;
    if (count >= MAX_WEAPON_ITEMS) return;
    const free = this.parsed.weaponSpawns.filter(
      (p) => !this.items.some((it) => it.active && Math.abs(it.x - p.x) < 24 && Math.abs(it.y - p.y) < 24),
    );
    if (free.length === 0) return;
    const p = this.rng.pick(free);
    const id = this.randomWeaponId();
    if (!id) return;
    const it = this.spawnWeapon(id, p.x, p.y - 36);
    it.vy = 40;
    this.emit({ t: 'weaponSpawn', x: p.x, y: p.y, weapon: id });
  }

  /** Power orbs (M11): a couple on the ground at a time, at the map's 'P' spots (else weapon/fighter spawns). */
  private updatePowerSpawner(): void {
    this.powerTimer -= DT;
    if (this.powerTimer > 0) return;
    this.powerTimer = this.rng.range(POWER_EVERY[0], POWER_EVERY[1]);
    if (this.settings.noPickups) return;
    if (this.items.filter((it) => it.active && it.weaponId === POWER_ORB).length >= POWER_MAX_ON_GROUND) return;
    const { powerSpawns, weaponSpawns, spawns } = this.parsed;
    const pts = powerSpawns.length > 0 ? powerSpawns : weaponSpawns.length > 0 ? weaponSpawns : spawns;
    if (pts.length === 0) return;
    const p = this.rng.pick(pts);
    const it = this.spawnWeapon(POWER_ORB, p.x, p.y - 36);
    it.vy = 40;
    this.emit({ t: 'powerSpawn', x: p.x, y: p.y });
  }

  // ------------------------------------------------------------ items

  /**
   * Nearest pickup-able item overlapping the fighter (expanded by range).
   * autoOnly: only items the fighter would take without pressing a key (empty slot / ammo merge).
   */
  findItemNear(f: Fighter, range: number, fighterId: number, autoOnly = false): Item | null {
    if (this.settings.noPickups || (f.master >= 0 && !f.pokemon)) return null;
    let best: Item | null = null;
    let bestD = Infinity;
    for (const it of this.items) {
      if (!it.active || ((f.trainer || f.pokemon) && it.weaponId !== POWER_ORB)) continue;
      if (it.noPickupBy === fighterId && it.noPickupTimer > 0) continue;
      if (it.thrownDmg > 0 || it.live) continue;
      const dx = Math.abs(it.x - f.x);
      if (dx > f.w / 2 + it.w / 2 + range) continue;
      if (it.y < f.y - f.h - range || it.y - it.h > f.y + range) continue;
      if (autoOnly) {
        const def = weaponDef(it.weaponId);
        const cur = f.inv[def.slot];
        const merge = cur && cur.id === it.weaponId && stacks(def);
        if (cur && !merge && !def.powerup) continue;
      }
      if (dx < bestD) {
        bestD = dx;
        best = it;
      }
    }
    return best;
  }

  /** Take an item. swap = replace whatever is in that slot (dropping it). */
  pickUp(f: Fighter, it: Item, swap: boolean): boolean {
    if (f.trainer || f.pokemon) {
      const owner = f.pokemon ? this.fighters[f.master] : f;
      if (!it.active || it.weaponId !== POWER_ORB || this.settings.noPickups || !f.alive || !owner?.alive) return false;
      it.active = false;
      evolvePartner(this, owner, f.pokemon?.species);
      this.emit({ t: 'powerup', f: f.id, kind: 'orb', x: it.x, y: it.y });
      return true;
    }
    const def = weaponDef(it.weaponId);
    if (def.powerup) {
      const pu = def.powerup;
      if (pu.kind === 'orb') transform(this, f);
      else if (pu.kind === 'speed') f.speedBoost = pu.duration;
      else if (pu.kind === 'strength') f.strengthBoost = pu.duration;
      else {
        this.bulletTime = pu.duration;
        this.bulletTimeOwner = f.id;
      }
      it.active = false;
      this.emit({ t: 'powerup', f: f.id, kind: pu.kind, x: it.x, y: it.y });
      return true;
    }
    const slot = def.slot;
    const cur = f.inv[slot];
    if (cur && cur.id === it.weaponId && stacks(def)) {
      cur.ammo += it.ammo;
      it.active = false;
      this.emit({ t: 'pickup', f: f.id, weapon: it.weaponId, x: it.x, y: it.y });
      return true;
    }
    if (cur && !swap) return false;
    if (cur) {
      const d = this.spawnItem(cur.id, cur.ammo, cur.dur, f.x, f.y - 10, -f.facing * 60, -110);
      d.noPickupBy = f.id;
      d.noPickupTimer = 0.6;
      d.vrot = -f.facing * 8;
    }
    const wasGun = !!activeWeapon(f).gun;
    f.inv[slot] = { id: it.weaponId, ammo: it.ammo, dur: it.dur };
    const armsUp = !!def.gun || !!def.melee;
    if (swap || f.active === slot || (armsUp && !f.inv[f.active]) || (def.gun && !wasGun)) f.active = slot;
    it.active = false;
    this.emit({ t: 'pickup', f: f.id, weapon: it.weaponId, x: it.x, y: it.y });
    return true;
  }

  dropAllWeapons(f: Fighter): void {
    if (f.cook > 0) dropCooked(this, f);
    if (this.settings.noPickups) {
      f.inv.fill(null);
      selectBestSlot(f);
      return;
    }
    for (let s = 0; s < f.inv.length; s++) {
      const it = f.inv[s];
      if (!it) continue;
      f.inv[s] = null;
      if (it.id === POKE_BALL || weaponDef(it.id).throw && it.ammo <= 0) continue;
      const d = this.spawnItem(it.id, it.ammo, it.dur, f.x, f.y - 12, this.rng.range(-110, 110) + f.vx * 0.3, this.rng.range(-230, -120));
      d.vrot = this.rng.range(-15, 15);
    }
    selectBestSlot(f);
  }

  // ------------------------------------------------------------ map & grabs

  breakTile(tx: number, ty: number): void {
    const kind = this.map.get(tx, ty);
    if (kind === TK.EMPTY) return;
    this.map.set(tx, ty, TK.EMPTY);
    this.emit({ t: 'tileBreak', tx, ty, kind });
  }

  /** A fighter crashes through the one-way platform at (tx, ty): it and its neighbours break and come back later. Returns how many broke. */
  crashPlatform(tx: number, ty: number): number {
    const secs = this.def.fastRegenRows?.includes(ty) ? CRASH.regenFast : CRASH.regen;
    let n = 0;
    for (let x = tx - CRASH.halfWidth; x <= tx + CRASH.halfWidth; x++) {
      if (!this.map.isOneWay(x, ty)) continue;
      this.crashed.push({ tx: x, ty, kind: this.map.get(x, ty), t: secs });
      this.map.set(x, ty, TK.EMPTY);
      n++;
    }
    return n;
  }

  /** Smashed platforms come back once their time is up (and nobody is standing in the tile). */
  private updateCrashed(): void {
    for (let i = this.crashed.length - 1; i >= 0; i--) {
      const c = this.crashed[i];
      c.t -= DT;
      if (c.t > 0) continue;
      const x0 = c.tx * TILE, y0 = c.ty * TILE;
      if (this.fighters.some((f) => f.alive && !f.gone && f.x + f.w / 2 > x0 && f.x - f.w / 2 < x0 + TILE && f.y > y0 && f.y - f.h < y0 + TILE)) {
        c.t = 0.5;
        continue;
      }
      this.crashed.splice(i, 1);
      this.map.set(c.tx, c.ty, c.kind);
      this.emit({ t: 'tileRestore', tx: c.tx, ty: c.ty, kind: c.kind });
    }
  }

  /** Break any grab this fighter is part of (as grabber or victim). */
  releaseGrab(f: Fighter): void {
    if (f.grabTarget >= 0) {
      const v = this.fighters[f.grabTarget];
      f.grabTarget = -1;
      if (v && v.grabbedBy === f.id) {
        v.grabbedBy = -1;
        if (v.state === 'grabbed') {
          v.state = 'normal';
          v.stateTime = 0;
        }
      }
      if (f.state === 'grabbing') {
        f.state = 'normal';
        f.stateTime = 0;
      }
    }
    if (f.grabbedBy >= 0) {
      const g = this.fighters[f.grabbedBy];
      f.grabbedBy = -1;
      if (g && g.grabTarget === f.id) {
        g.grabTarget = -1;
        if (g.state === 'grabbing') {
          g.state = 'normal';
          g.stateTime = 0;
        }
      }
      if (f.state === 'grabbed') {
        f.state = 'normal';
        f.stateTime = 0;
      }
    }
  }
}
