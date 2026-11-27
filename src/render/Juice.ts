import { BOOST_COLORS, formFx } from '../art/heroArt';
import { moveLook } from '../art/heroMoves';
import { powerColors } from './HeroFx';
import { HEROES, KIRIN, heroAttackLabel, heroHasFormCombo } from '../sim/data/heroes';
import { rosterSpecial } from '../sim/data/rosterSpecials';
import { hexToNum, P } from '../art/palette';
import { audio } from '../audio/AudioManager';
import { VIEW_W } from '../game/display';
import { settings } from '../game/settings';
import { GRAVITY, THROW_IN, TILE } from '../sim/constants';
import { weaponDef } from '../sim/data/weapons';
import type { SimEvent } from '../sim/events';
import { activeWeapon, gunGeometry } from '../sim/fighter';
import { TK } from '../sim/map/tiles';
import type { World } from '../sim/world';
import type { CameraDirector } from './CameraDirector';
import { formLevel } from './formLevel';
import { bigBounceFx, slingChainFx, slingClashFx, ultChargeFx } from './ClashFx';

import type { WorldRenderer } from './WorldRenderer';
import { swordSwing } from './SwordMotion';
import { FINAL_SPIRIT_REVEAL_SCALE, transformationTiming } from './TransformationArt';

export type UiEvent =
  | { t: 'kill'; killer: number; victim: number; weapon: string; cause: string; env: boolean }
  | { t: 'announce'; text: string; color: number };

const IMPACT_SOUND: Record<string, string> = { wood: 'impactWood', dirt: 'impactWood' };

/** Shot sound per weapon (default: pistol). */
const SHOT_SOUND: Record<string, string> = {
  shotgun: 'shotgun',
  revolver: 'magnum',
  uzi: 'smg',
  smg: 'smg',
  rifle: 'rifle',
  sniper: 'sniper',
  minigun: 'minigun',
  flamer: 'flame',
  bazooka: 'rocket',
  flaregun: 'flare',
};

const SWING_PITCH: Record<string, number> = { knife: 1.4, machete: 1.1, bat: 0.85, pipe: 0.9, sledge: 0.6 };

const ROSTER_SPECIAL_SOUNDS: Record<string, readonly string[]> = {
  vegeta: ['punch', 'energyHit'],
  jiren: ['punch', 'thud'],
  zoro: ['swing'],
  sanji: ['swing', 'swing', 'kick'],
  law: ['grab', 'thud'],
  ichigo: ['swing', 'swing'],
  rukia: ['hiss', 'glass'],
  byakuya: ['swing', 'swing', 'swing'],
  asta: ['parry'],
  yuno: ['swing', 'swing', 'chakraBlast'],
  yami: ['powerEnd', 'swing'],
  scrapper: ['kick'],
};

const POWERUP_TEXT: Record<string, [string, string]> = {
  speed: ['SPEED!', P.yellow],
  strength: ['STRENGTH!', P.red2],
  bulletTime: ['BULLET TIME!', P.glass1],
};

const levelColors = (hero: string, level: number): [number, number] => {
  const c = level > 0 ? formFx(hero, level).aura : BOOST_COLORS;
  return [hexToNum(c[0]), hexToNum(c[1])];
};

const hasNewMoveArt = (hero: string): boolean => Object.hasOwn(HEROES, hero) && !heroHasFormCombo(hero);

export function weaponLabel(id: string): string {
  const special: Record<string, string> = {
    kick: 'KICK',
    knee: 'KNEE',
    throw: 'THROW',
    bodyslam: 'BODYSLAM',
    fall: 'GRAVITY',
    water: 'WATER',
    wall: 'WALL',
    floor: 'FLOOR',
    fire: 'FIRE',
    barrel: 'BARREL',
    crate: 'CRATE',
    gas: 'GAS CAN',
    suddendeath: 'SUDDEN DEATH',
    crusher: 'CRUSHER',
    laser: 'LASER GRID',
    tunnel: 'TUNNEL',
    minecart: 'MINECART',
    hook: 'CRANE HOOK',
    girder: 'GIRDER',
    tnt: 'TNT',
    chandelier: 'CHANDELIER',
    cannon: 'CANNON',
    fissure: 'ENERGY FISSURE',
  };
  return special[id] ?? heroAttackLabel(id) ?? weaponDef(id).name;
}

/** Maps sim events to particles, sounds, shake, hit-stop and UI events. */
export class Juice {
  /** seconds of hit-stop requested (the frame loop freezes the sim) */
  hitstop = 0;
  ui: UiEvent[] = [];
  /** fighters thrown back into the map (fall death off) -> world time it happened: their landing gets a dust burst */
  private droppingIn = new Map<number, number>();

  constructor(
    private r: WorldRenderer,
    private cam: Pick<CameraDirector, 'x' | 'z' | 'addTrauma' | 'flash'> & Partial<Pick<CameraDirector, 'revealAvatar' | 'pushIn'>>,
    private options: { announceMoves?: boolean } = {},
  ) {}

  private pan(x: number): number {
    return Math.max(-0.8, Math.min(0.8, ((x - this.cam.x) / (VIEW_W / 2 / this.cam.z)) * 0.8));
  }

  private sfx(id: string, x: number, vol = 1, pitch = 1): void {
    audio.play(id, { volume: vol, pan: this.pan(x), pitch });
  }

  /** Ultra Instinct auto dodge: a silver afterimage streak from where he stood to where he is, a ring and a DODGE! pop (basic: to be polished). */
  private uiDodgeFx(e: Extract<SimEvent, { t: 'uiDodge' }>): void {
    const fx = this.r.fx;
    const silver = 0xdfe8ff;
    const n = 10;
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      fx.spawn({ frame: 'p2', x: e.fromX + (e.toX - e.fromX) * k, y: e.y + (Math.random() - 0.5) * 14, life: 0.3 + 0.2 * (1 - k), a0: 0.85, a1: 0, tint: i % 2 ? 0xffffff : silver, add: true, depth: 63 });
    }
    fx.spawn({ frame: 'ring', x: e.fromX, y: e.y, life: 0.3, s0: 0.3, s1: 3, a0: 1, a1: 0, tint: silver, add: true, depth: 64 });
    fx.glowDot(e.toX, e.y, 0xffffff, 3);
    // (the copies, the DODGE text and the whoosh come from HeroMomentFx)
  }

  handle(e: SimEvent, w: World): void {
    const fx = this.r.fx;
    fx.gore = settings.gore;
    this.r.moments.handle(e, w, this.cam);
    this.r.comboFx.handle(e, w, this.cam);


    switch (e.t) {
      case 'shot': {
        if (e.weapon.startsWith('ash:')) {
          const move = e.weapon.slice(4);
          const sound = move === 'fireball' || move === 'blueFire' ? 'flame'
            : move === 'waterGun' || move === 'hydroCannon' ? 'hiss' : move === 'grass' ? 'swing' : 'chakraBlast';
          this.sfx(sound, e.x, 0.5, move === 'aura' ? 0.85 : 1.12);
          this.cam.addTrauma(0.035);
          break;
        }
        const f = w.fighters[e.f];
        const def = weaponDef(e.weapon);
        const big = (def.gun?.pellets ?? 1) > 1 || def.hold === 'rifle';
        if (e.weapon !== 'flamer') fx.muzzle(e.x, e.y, e.angle, big);
        if (def.casing) {
          const g = gunGeometry(f, activeWeapon(f));
          fx.casing(g.handX, g.handY - 1, f.facing, e.weapon === 'shotgun');
        }
        if (e.weapon === 'bazooka') fx.smoke(e.x - Math.cos(e.angle) * 16, e.y - Math.sin(e.angle) * 16, 6, 0x8a8698);
        this.sfx(SHOT_SOUND[e.weapon] ?? 'pistol', e.x, e.weapon === 'flamer' ? 0.5 : 1);
        this.cam.addTrauma(def.gun?.shake ?? 0.1);
        break;
      }
      case 'hit': {
        this.r.pokemonHit(e);
        const heavy = e.kind === 'kick' || e.damage >= 10 || e.kind === 'bodyslam' || e.kind === 'splat';
        if (e.kind === 'fire' || e.kind === 'drain' || (e.kind === 'hazard' && e.damage < 5)) {
          if (!e.corpse) this.r.views[e.victim]?.onHit();
          break;
        }
        if (e.kind === 'explosion') {
          fx.blood(e.x, e.y, e.dirX, e.dirY, e.corpse ? 4 : 10);
        } else if (e.kind === 'bullet') {
          fx.blood(e.x, e.y, e.dirX, e.dirY, e.corpse ? 3 : 6);
          fx.sparks(e.x, e.y, -e.dirX, -e.dirY, 2, 0xffffff, 90);
          if (!e.corpse) this.sfx('hurt', e.x, 0.5, 1.2);
        } else if (e.kind === 'melee' || e.kind === 'kick' || e.kind === 'throw' || e.kind === 'bodyslam') {
          const attacker = w.fighters[e.attacker];
          const held = attacker && activeWeapon(attacker);
          const chain = held?.hold === 'fist' ? HEROES[attacker.hero]?.combo : held?.melee?.combo;
          const strike = attacker && chain?.[Math.min(attacker.combo, chain.length - 1)];
          const cut = (e.kind === 'melee' || e.kind === 'kick') && attacker?.state === 'melee' && held && strike
            && swordSwing(attacker, strike, held.id);
          if (cut) fx.sparks(e.x, e.y, e.dirX || attacker.facing, e.dirY - 0.15, heavy ? 7 : 4, 0xffedcf, heavy ? 148 : 108);
          else fx.hitStar(e.x, e.y, heavy);
          fx.blood(e.x, e.y, e.dirX || 1, e.dirY - 0.3, heavy ? 6 : 3);
          this.sfx(e.kind === 'kick' || heavy ? 'kick' : 'punch', e.x);
          if (heavy && !e.corpse) this.hitstop = Math.max(this.hitstop, 0.06);
        }
        if (!e.corpse) {
          this.cam.addTrauma(heavy ? 0.28 : e.kind === 'bullet' ? 0.08 : 0.14);
          if (settings.damageNumbers && e.damage > 0) {
            const col = e.damage >= 15 ? hexToNum(P.orange) : hexToNum(P.yellow2);
            this.r.floatText(e.x + (Math.random() - 0.5) * 6, e.y - 6, String(Math.round(e.damage)), col);
          }
        }
        break;
      }
      case 'block': {
        // a pixel shield flashes in front of the blocker (sparks fly back toward the attacker)
        const v = w.fighters[e.victim];
        if (v) fx.shield(v.x + v.facing * 7, v.y - v.h / 2 - 1, v.facing, hexToNum(P.glass1), e.chip >= 2);
        this.sfx('block', e.x, 0.9, 1 - Math.min(0.25, e.chip * 0.05));
        this.cam.addTrauma(0.06 + Math.min(0.12, e.chip * 0.03));
        this.hitstop = Math.max(this.hitstop, 0.03);
        break;
      }
      case 'parry': {
        const v = w.fighters[e.victim];
        const gold = hexToNum(P.yellow);
        if (v) {
          fx.flashRing(v.x + v.facing * 6, v.y - v.h / 2 - 1, gold);
          fx.shield(v.x + v.facing * 7, v.y - v.h / 2 - 1, v.facing, hexToNum(P.yellow2), true);
          this.r.floatText(v.x, v.y - 30, 'PARRY!', gold, true);
        }
        this.sfx('parry', e.x);
        this.cam.addTrauma(0.12);
        this.hitstop = Math.max(this.hitstop, 0.07);
        break;
      }
      case 'reflect': {
        // the rubber floor snaps the shot back: a creamy flash, a ring and sparks flung along the return path
        const v = w.fighters[e.victim];
        const cream = 0xfff4cf;
        fx.flashRing(e.x, e.y, cream);
        for (let i = 0; i < 10; i++) {
          fx.spawn({ frame: 'p1', x: e.x, y: e.y + (Math.random() - 0.5) * 8, vx: e.dir * (80 + Math.random() * 140), vy: (Math.random() - 0.5) * 90, life: 0.2 + Math.random() * 0.2, a0: 1, a1: 0, tint: i % 2 ? cream : 0xffffff, add: true, depth: 42 });
        }
        if (v) fx.dust(v.x + v.facing * 10, v.y, 4, 30);
        this.r.views[e.victim]?.kickBelly(16); // (Gear Fourth's tummy bounces the shot back)
        if (v?.hero === 'luffy') {
          // a clear moment: rubber pose, big BOING pop, rubbery rings, hot trail on the shot, heavy hit-stop and kick
          const gold = 0xffd05a;
          this.r.views[e.victim]?.boing(!!e.big);
          this.r.popText(e.x, e.y - 12, 'BOING!', gold, e.big ? 4.2 : 2.4, e.big ? 1.9 : 1.3);
          if (e.big) bigBounceFx(fx, this.r, e.x, e.y, e.dir);

          for (let i = 0; i < 3; i++) {
            fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.32 + i * 0.08, s0: 0.3, s1: 2.2 + i * 1.3, a0: 1, a1: 0, tint: i === 1 ? 0xffffff : i === 2 ? 0xff6a4a : gold, add: true, depth: 64 });
          }
          fx.glowDot(e.x, e.y, 0xffffff, 3);
          for (let i = 0; i < 14; i++) {
            fx.spawn({ frame: 'p1', x: e.x, y: e.y + (Math.random() - 0.5) * 10, vx: e.dir * (140 + Math.random() * 220), vy: (Math.random() - 0.5) * 120, life: 0.3 + Math.random() * 0.3, a0: 1, a1: 0, tint: i % 3 ? gold : 0xffffff, add: true, depth: 42 });
          }
          for (const b of w.bullets) {
            if (b.active && b.owner === e.victim && Math.abs(b.x - e.x) < 28 && Math.abs(b.y - e.y) < 28) this.r.markHot(b);
          }
          this.sfx('boing', e.x, 1);
          this.cam.addTrauma(0.42);
          this.hitstop = Math.max(this.hitstop, 0.12);
        } else {
          this.sfx('reflect', e.x, 0.9);
          this.cam.addTrauma(0.14);
          this.hitstop = Math.max(this.hitstop, 0.05);
        }
        if (v?.hero === 'luffy') this.sfx('reflect', e.x, 0.7);
        break;
      }
      case 'guardBreak': {
        fx.guardShards(e.x, e.y, 16, hexToNum(P.glass1));
        this.r.floatText(e.x, e.y - 18, 'GUARD BREAK!', hexToNum(P.red2), true);
        this.sfx('guardBreak', e.x);
        this.cam.addTrauma(0.5);
        this.hitstop = Math.max(this.hitstop, 0.08);
        break;
      }
      case 'kill': {
        fx.blood(e.x, e.y, 0, -1, 16);
        this.sfx('death', e.x);
        this.cam.addTrauma(0.45);
        this.ui.push({ t: 'kill', killer: e.killer, victim: e.victim, weapon: e.weapon, cause: e.cause, env: e.env });
        break;
      }
      case 'impact': {
        const metal = e.material === 'metal';
        fx.sparks(e.x, e.y, e.nx || (Math.random() - 0.5), e.ny || -0.5, metal ? 6 : 3, metal ? 0xfff4a0 : 0xd8d0c0, metal ? 180 : 110);
        if (!metal) fx.dust(e.x + e.nx * 2, e.y + e.ny * 2 + 2, 1, 15);
        this.sfx(IMPACT_SOUND[e.material] ?? 'impact', e.x, 0.6);
        break;
      }
      case 'ricochet':
        fx.sparks(e.x, e.y, 0, -1, 8, 0xfff4a0, 220);
        this.sfx('ricochet', e.x, 0.7);
        break;
      case 'splinter':
        fx.chips(e.x, e.y, 3);
        this.sfx('impactWood', e.x, 0.5);
        break;
      case 'tileBreak': {
        const x = e.tx * TILE + 8;
        const y = e.ty * TILE + 8;
        if (e.kind === TK.GLASS) {
          fx.shards(x, y, 14);
          this.sfx('glass', x);
        } else {
          fx.chips(x, y, 8);
          this.sfx('break', x);
        }
        this.cam.addTrauma(0.1);
        break;
      }
      case 'jump':
        this.r.views[e.f]?.onJump();
        if (e.wall) {
          fx.dust(e.x, e.y, 3, 30);
          this.sfx('jump', e.x, 0.7, 1.15);
        } else if (e.air) {
          // a flat ring of air bursts out under the feet
          for (let i = 0; i < 12; i++) {
            const s = i % 2 ? 1 : -1;
            fx.spawn({ frame: 'p1', x: e.x + s * 2, y: e.y + 1, vx: s * (40 + Math.random() * 60), vy: 4 + Math.random() * 14, life: 0.22 + Math.random() * 0.12, a0: 0.9, a1: 0, tint: 0xdff4ff, add: true, depth: 42 });
          }
          fx.motes(e.x, e.y, 3, 0xffffff);
          this.sfx('jump', e.x, 0.6, 1.3);
        } else {
          fx.dust(e.x, e.y, 2, 25);
          this.sfx('jump', e.x, 0.6);
        }
        break;
      case 'sprint': {
        const f = w.fighters[e.f];
        fx.dust(f.x, f.y, 3, 50);
        this.sfx('swing', f.x, 0.6, 0.7);
        break;
      }
      case 'drop':
        this.r.views[e.f]?.onJump();
        fx.dust(e.x, e.y, 2, 18);
        this.sfx('swing', e.x, 0.45, 0.6);
        break;
      case 'land': {
        this.r.views[e.f]?.onLand(e.speed);
        fx.dust(e.x, e.y, Math.min(6, Math.floor(e.speed / 90)), 35 + e.speed * 0.05);
        this.sfx('land', e.x, Math.min(1, e.speed / 400));
        const t0 = this.droppingIn.get(e.f);
        if (t0 !== undefined) {
          this.droppingIn.delete(e.f);
          if (t0 <= w.time && w.time - t0 < 3) {
            // touchdown after being thrown back in
            fx.dust(e.x, e.y, 8, 70);
            fx.spawn({ frame: 'ring', x: e.x, y: e.y - 2, life: 0.3, s0: 0.3, s1: 2.6, a0: 0.6, a1: 0, tint: 0xd8d0c0, depth: 64 });
            this.cam.addTrauma(0.12);
          }
        }
        break;
      }
      case 'swing':
        this.sfx('swing', w.fighters[e.f].x, 0.8, (SWING_PITCH[e.weapon] ?? 1) + e.step * 0.1);
        break;
      case 'kick':
        this.sfx('swing', w.fighters[e.f].x, 0.9, 0.8);
        break;
      case 'roll': {
        const f = w.fighters[e.f];
        fx.dust(f.x, f.y, 3, 30);
        this.sfx('roll', f.x, 0.7);
        break;
      }
      case 'dive':
        this.sfx('swing', w.fighters[e.f].x, 0.8, 0.7);
        break;
      case 'ledge':
        this.sfx('grab', w.fighters[e.f].x, 0.4, 1.4);
        break;
      case 'pickup':
        this.sfx('pickup', e.x, 0.8);
        this.r.floatText(e.x, e.y - 14, '+' + weaponLabel(e.weapon), 0xffffff);
        break;
      case 'toss':
        this.sfx('toss', w.fighters[e.f].x);
        break;
      case 'empty': {
        const f = w.fighters[e.f];
        this.sfx('empty', f.x);
        this.r.floatText(f.x, f.y - 30, 'EMPTY!', hexToNum(P.red2));
        break;
      }
      case 'cycle':
        this.sfx('cycle', w.fighters[e.f].x, 0.7);
        break;
      case 'grab':
        this.sfx('grab', w.fighters[e.f].x);
        break;
      case 'throw':
        this.sfx('throw', w.fighters[e.f].x);
        this.cam.addTrauma(0.12);
        break;
      case 'escape':
        this.sfx('swing', w.fighters[e.f].x, 0.7, 1.3);
        break;
      case 'bonk':
        fx.hitStar(e.x, e.y, false);
        this.sfx('bonk', e.x);
        break;
      case 'splat':
        fx.blood(e.x, e.y, 0, -1, 10);
        fx.dust(e.x, e.y, 3, 40);
        this.sfx('splat', e.x);
        this.cam.addTrauma(0.3);
        this.hitstop = Math.max(this.hitstop, 0.05);
        break;
      case 'crash':
        // a hit fighter smashes through a platform: debris, dust, a crack and a shake
        fx.chips(e.x, e.y, 6 + e.tiles * 4);
        fx.shards(e.x, e.y, 6 + e.tiles * 3);
        fx.dust(e.x, e.y, 4, 50);
        this.sfx('crash', e.x);
        // readable crash: shockwave rings, a flash and a big pop text
        for (let i = 0; i < 2; i++) fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.3 + i * 0.1, s0: 0.3, s1: 2.4 + i * 1.6, a0: 1, a1: 0, tint: i ? 0xffd05a : 0xffffff, add: true, depth: 64 });
        fx.glowDot(e.x, e.y, 0xfff4cf, 2.5);
        fx.dust(e.x, e.y, 6, 80);
        this.r.popText(e.x, e.y - 14, 'CRASH!', 0xffb050, 1.7, 1);
        this.cam.addTrauma(0.55);
        this.hitstop = Math.max(this.hitstop, 0.1);
        break;
      case 'tileRestore':
        fx.dust(e.tx * TILE + 8, e.ty * TILE + 8, 1, 14);
        break;
      case 'itemLand':
        this.sfx('impact', e.x, 0.25, 1.6);
        break;
      case 'weaponSpawn':
        fx.sparks(e.x, e.y - 8, 0, -1, 10, 0xffffff, 80);
        this.sfx('spawn', e.x, 0.6);
        break;
      case 'corpseLand':
        fx.dust(e.x, e.y, 3, 40);
        this.sfx('thud', e.x, Math.min(1, e.speed / 300));
        break;
      case 'explosion': {
        const big = e.radius >= 45;
        const [hero, move] = e.weapon.split(':');
        const energy = (move === 'second' || move === 'super') && hasNewMoveArt(hero);
        const centered = move === 'super' && HEROES[hero]?.super.bomb?.centered;
        const wind = hero === 'naruto' && move === 'super' && e.form === 1;
        const arrow = hero === 'sasuke' && move === 'super' && (e.form ?? 0) >= 3;
        if (hero === 'ash') {
          const tint = move === 'blueFire' ? 0x48d7ff
            : move === 'waterGun' || move === 'hydroCannon' ? 0x72dfff
            : move === 'grass' ? 0xa9e86c : move === 'electric' ? 0xffe97a
            : move === 'dragon' ? 0xa6a1ff : move === 'aura' ? 0x6ecaff : 0xffa45a;
          fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.22, s0: 0.12,
            s1: e.radius / 17, a0: 0.65, a1: 0, tint, depth: 55 });
          fx.sparks(e.x, e.y, 0, -0.6, 5, tint, 65);
          this.sfx('energyHit', e.x, 0.72, move === 'electric' ? 1.5 : 1);
        } else if (wind) {
          const { x, y, radius } = e;
          this.r.heroFx.startRasenWindImpact(x, y, radius);
          fx.spawn({ frame: 'glowBig', x, y, life: 0.18, s0: 1.1, s1: radius / 12, a0: 0.65, a1: 0, tint: 0x92e5ff, add: true, depth: 57 });
          for (const dir of [-1, 1]) fx.sparks(x, y, dir, -0.25, 9, 0xeafcff, 175);
          this.sfx('energyHit', x, 0.88, 1.24);
        } else if (energy || arrow) {
          const { rim, core, spark } = arrow
            ? { rim: 0x7955cb, core: 0xf4e9ff, spark: e.form === 4 ? 0xaddbff : 0xc9b8ff }
            : moveLook(hero, Math.max(1, e.form ?? 1));
          const { x, y, radius } = e;
          // Close-range kits paint their own full-radius hit. Leave the caster and silhouette readable.
          if (centered) {
            fx.spawn({ frame: 'glowBig', x, y, life: 0.17, s0: radius / 34, s1: radius / 20, a0: 0.32, a1: 0, tint: rim, add: true, depth: 38 });
            fx.sparks(x, y, 0, -0.25, 10, spark, 110 + radius);
          } else {
            fx.spawn({ frame: 'glowBig', x, y, life: 0.21, s0: radius / 20, s1: radius / 11, a0: 0.7, a1: 0, tint: rim, add: true, depth: 64 });
            fx.spawn({ frame: 'boom', x, y, life: 0.08, s0: radius / 18, s1: radius / 12, a0: 0.85, a1: 0, tint: core, add: true, depth: 65 });
            fx.spawn({ frame: 'ring', x, y, life: 0.34, s0: 0.25, s1: radius / 12, a0: 0.95, a1: 0, tint: core, depth: 64 });
            fx.sparks(x, y, 0, -0.4, Math.round(6 + radius / 3), spark, 110 + radius * 2);
            fx.smoke(x, y, 5, rim);
          }
          this.sfx('energyHit', x, 1, big ? 0.7 : 1);
        } else {
          fx.explosion(e.x, e.y, e.radius);
          this.sfx(big ? 'explosion' : 'explosionSmall', e.x);
        }
        this.cam.addTrauma(e.shake);
        this.hitstop = Math.max(this.hitstop, big ? 0.08 : 0.05);
        break;
      }
      case 'ignite': {
        const f = w.fighters[e.f];
        this.sfx('ignite', f.x, 0.7);
        if (f.alive) this.r.floatText(f.x, f.y - 30, 'BURNING!', hexToNum(P.orange));
        break;
      }
      case 'extinguish': {
        const f = w.fighters[e.f];
        fx.smoke(f.x, f.y - 10, 4, 0x8a8698);
        this.sfx('hiss', f.x, 0.6);
        break;
      }
      case 'tileIgnite':
        this.sfx('ignite', e.tx * TILE + 8, 0.35, 0.8);
        break;
      case 'propHit':
        if (e.type === 'crate') {
          fx.chips(e.x, e.y, 3);
          this.sfx('impactWood', e.x, 0.7);
        } else {
          fx.sparks(e.x, e.y, 0, -1, 4, 0xfff4a0, 140);
          this.sfx('clang', e.x, 0.6);
        }
        break;
      case 'propBreak':
        if (e.type === 'crate') {
          fx.chips(e.x, e.y, 16);
          fx.dust(e.x, e.y + 6, 4, 40);
          this.sfx('crate', e.x);
          this.cam.addTrauma(0.15);
        }
        break;
      case 'pin':
        this.sfx('pin', w.fighters[e.f].x, 0.8);
        break;
      case 'throwOut':
        this.sfx('toss', w.fighters[e.f].x, 1, 0.9);
        break;
      case 'stick':
        this.sfx('stick', e.x, 0.8);
        break;
      case 'mineArm':
        this.sfx('beep', e.x, 0.7);
        break;
      case 'mineTrigger':
        this.sfx('beep2', e.x);
        this.r.floatText(e.x, e.y - 10, '!', hexToNum(P.red2), true);
        break;
      case 'burst':
        fx.shards(e.x, e.y, 10);
        for (let i = 0; i < 14; i++) fx.flame(e.x + (Math.random() - 0.5) * 20, e.y, 1.5, (Math.random() - 0.5) * 80);
        this.sfx('glass', e.x);
        this.sfx('ignite', e.x);
        this.cam.addTrauma(0.2);
        break;
      case 'powerup': {
        const [text, col] = POWERUP_TEXT[e.kind] ?? ['POWER!', P.white];
        fx.motes(e.x, e.y - 6, 14, hexToNum(col));
        this.sfx('powerup', e.x);
        this.r.floatText(e.x, e.y - 22, text, hexToNum(col), true);
        if (e.kind === 'bulletTime') {
          this.ui.push({ t: 'announce', text: 'BULLET TIME', color: hexToNum(col) });
          audio.play('slowmo');
        }
        break;
      }
      case 'heal': {
        const f = w.fighters[e.f];
        fx.motes(f.x, f.y - 10, 12, hexToNum(P.green2));
        this.sfx('heal', f.x);
        this.r.floatText(f.x, f.y - 30, '+' + Math.round(e.amount), hexToNum(P.green2), true);
        break;
      }
      case 'hazard':
        if (e.kind === 'crusher') {
          fx.dust(e.x, e.y + 16, 5, 50);
          this.sfx('thud', e.x, 1, 0.7);
          this.cam.addTrauma(0.12);
        } else if (e.kind === 'laser') this.sfx('beep', e.x, 0.4, 0.6);
        else this.sfx('rocket', e.x, 0.6, 0.6);
        break;
      case 'supplyDrop':
        this.r.heli(e.x);
        this.sfx('spawn', e.x, 0.8, 0.7);
        this.ui.push({ t: 'announce', text: 'SUPPLY DROP!', color: hexToNum(P.yellow) });
        break;
      case 'gravity':
        this.ui.push({ t: 'announce', text: e.on ? 'LOW GRAVITY!' : 'GRAVITY ON', color: hexToNum(P.teal) });
        this.sfx('slowmo', e.x, 0.5, e.on ? 1.4 : 0.8);
        break;
      case 'wave':
        this.cam.addTrauma(0.14);
        this.sfx('splat', this.cam.x, 0.5, 0.6);
        this.sfx('roll', this.cam.x, 0.6, 0.5);
        break;
      case 'cannon':
        fx.muzzle(e.x, e.y, e.dir > 0 ? 0 : Math.PI, true);
        fx.smoke(e.x, e.y, 10, 0x9a96a8);
        this.sfx('explosion', e.x, 0.7, 1.4);
        this.cam.addTrauma(0.35);
        break;
      case 'poltergeist':
        fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.35, s0: 0.3, s1: 4.2, a0: 0.8, a1: 0, tint: 0xb0e0ff, depth: 64 });
        fx.motes(e.x, e.y, 10, 0xb0e0ff);
        this.sfx('slowmo', e.x, 0.6, 1.8);
        this.r.floatText(e.x, e.y - 12, 'BOO!', 0xb0e0ff, true);
        this.cam.addTrauma(0.12);
        break;
      case 'respawn':
        fx.sparks(e.x, e.y - 10, 0, -1, 14, 0xffffff, 120);
        fx.motes(e.x, e.y - 8, 8, 0xffffff);
        this.sfx('spawn', e.x);
        break;
      case 'thrownIn': {
        // fall death off: a swirl where the fighter left the map, a streak dropping in from the top
        const ex = Math.max(8, Math.min(w.map.pxW - 8, e.fromX));
        const ey = Math.max(8, Math.min(w.map.pxH - 4, e.fromY));
        const tint = 0xb0e0ff;
        fx.spawn({ frame: 'ring', x: ex, y: ey - 6, life: 0.4, s0: 2.8, s1: 0.2, a0: 0.2, a1: 0.9, tint, depth: 64 });
        fx.spawn({ frame: 'ring', x: ex, y: ey - 6, life: 0.3, s0: 0.3, s1: 2.4, a0: 0.8, a1: 0, tint: 0xffffff, depth: 64 });
        fx.motes(ex, ey - 6, 12, tint);
        // the streak falls exactly like the fighter (same launch, same gravity) a few px behind it, fading out
        const g = GRAVITY * w.gravityAt(e.x, Math.max(0, e.y));
        for (let k = 0; k < 10; k++) {
          fx.spawn({ frame: 'p1', x: e.x + (Math.random() - 0.5) * 3, y: e.y - 16 - k * 5, vy: THROW_IN.vy, g, life: 0.2 + k * 0.03, s0: 1.6 - k * 0.1, s1: 0.4, a0: 0.9 - k * 0.07, a1: 0, tint: k < 3 ? 0xffffff : tint, collide: true, depth: 59 });
        }
        this.droppingIn.set(e.f, w.time);
        this.sfx('throwIn', e.x);
        this.cam.addTrauma(0.1);
        if (settings.damageNumbers && e.damage > 0) this.r.floatText(e.x, Math.max(20, e.y + 12), '-' + Math.round(e.damage), hexToNum(P.yellow2));
        break;
      }
      case 'spinUp':
        this.sfx('spinup', w.fighters[e.f].x, 0.8);
        break;
      // ------------------------------------------------ hero powers (M9)
      case 'transform': {
        const [c0, c1] = levelColors(e.hero, e.level);
        const spirit = e.spirit !== false;
        this.r.heroFx.startTransform(e.f, e.level, c0, c1, spirit);
        this.r.views[e.f]?.onTransform(c1, e.level);
        const timing = e.level > 0 ? transformationTiming(e.hero, e.level) : undefined;
        if (spirit && timing && e.level === 4 && (e.hero === 'naruto' || e.hero === 'sasuke')) {

          this.cam.revealAvatar?.(e.f, FINAL_SPIRIT_REVEAL_SCALE[e.hero], timing.duration);
        }
        if (!timing) {
          this.cam.flash(120, (c0 >> 16) & 255, (c0 >> 8) & 255, c0 & 255);
          fx.spawn({ frame: 'glowBig', x: e.x, y: e.y - 12, life: 0.25, s0: 2, s1: 4 + e.level, a0: 0.8, a1: 0, tint: c0, add: true, depth: 64 });
          fx.spawn({ frame: 'ring', x: e.x, y: e.y - 12, life: 0.35, s0: 0.3, s1: 3.5 + e.level * 0.6, a0: 1, a1: 0, tint: c1, depth: 64 });
          if (e.level >= 3) fx.spawn({ frame: 'ring', x: e.x, y: e.y - 12, life: 0.55, s0: 0.2, s1: 7, a0: 0.7, a1: 0, tint: 0xffffff, depth: 64 });
          fx.motes(e.x, e.y - 8, 18 + e.level * 8, c0);
          fx.sparks(e.x, e.y - 12, 0, -1, 12 + e.level * 5, c1, 220 + e.level * 30);
        }
        this.sfx('transform', e.x, 1, 1 - e.level * 0.06);
        this.cam.addTrauma(0.2 + e.level * 0.1);
        this.hitstop = Math.max(this.hitstop, 0.06 + e.level * 0.025);
        const form = e.level > 0 ? (HEROES[e.hero]?.forms[e.level - 1]?.name ?? 'POWER!') : 'POWERED UP!';
        // a BLOCK + PUNCH power-up pops its own big form name (PowerUpFx)
        if (!this.r.powerUpFx.active(e.f)) this.r.floatText(e.x, e.y - 34, form, c0, true);
        if (e.level > 0) this.ui.push({ t: 'announce', text: `${form}!`, color: c0 });
        break;
      }
      case 'powerUp': {
        // BLOCK + PUNCH power-up: a per-hero transformation sequence (render/PowerUpFx.ts); the form itself shows via 'transform'
        this.r.powerUpFx.handle(e, this.cam);
        if (e.phase === 'burst') this.hitstop = Math.max(this.hitstop, 0.1);
        break;

      }
      case 'powerEnd': {
        const f = w.fighters[e.f];

        fx.smoke(f.x, f.y - 10, 6, 0x9a96a8);
        this.sfx('powerEnd', f.x);
        break;
      }
      case 'powerSpawn': {
        const c0 = hexToNum('#ffd84a');
        fx.sparks(e.x, e.y - 30, 0, 1, 14, c0, 160);
        fx.spawn({ frame: 'ring', x: e.x, y: e.y - 12, life: 0.4, s0: 0.3, s1: 3, a0: 1, a1: 0, tint: c0, depth: 64 });
        this.sfx('powerSpawn', e.x);
        this.ui.push({ t: 'announce', text: 'A POWER ORB APPEARS!', color: c0 });
        break;
      }
      case 'rosterSpecial': {
        this.r.heroFx.rosterSpecialArt.onEvent(e);
        const spec = rosterSpecial(e.hero === 'scrapper' ? '' : e.hero);
        if (!spec) break;
        if (e.phase === 'start' && this.options.announceMoves !== false) {
          const [, color] = levelColors(e.hero, e.level);
          this.r.floatText(e.ox, e.oy - 24, spec.name, color, true);
        }
        if (e.phase === 'active') {
          const final = e.pulse === spec.beats.length - 1;
          const sound = ROSTER_SPECIAL_SOUNDS[e.hero]?.[e.pulse] ?? 'swing';
          this.sfx(sound, e.x, final ? 0.88 : 0.53, final ? 0.94 : 1.19 + e.pulse * 0.08);
          if (final) this.cam.addTrauma(0.18);
        }
        break;
      }
      case 'special': {
        const f = w.fighters[e.f];
        const style = hasNewMoveArt(f.hero) ? moveLook(f.hero, Math.max(1, formLevel(f))) : undefined;
        const [c0, c1] = style ? [style.rim, style.core] : levelColors(f.hero, f.power === 'hero' ? f.powerLevel : 0);
        const fireball = f.hero === 'sasuke' && f.specialKind === 'fireball';
        const susanoo = f.hero === 'sasuke' && f.specialKind === 'bomb' && f.power === 'hero' && f.powerLevel >= 3;
        const centered = f.specialKind === 'bomb' && HEROES[f.hero]?.super.bomb?.centered;
        if (fireball) {
          // the game's pixel muzzle flash at the mouth (unscaled, mirrored by a half turn), sparks in fire colours
          fx.spawn({ frame: 'flash0', x: Math.round(e.x - f.facing * 4), y: Math.round(e.y), life: 0.07, rot: f.facing < 0 ? Math.PI : 0, depth: 64 });
          fx.sparks(e.x, e.y, f.facing, 0, 8, hexToNum(P.orange), 180);
        } else if (susanoo || centered) {
          // the Susanoo sprite draws its own muzzle flash: only a few sparks off the arrow
          fx.sparks(e.x, e.y, f.facing, 0, 6, c0, 180);
        } else {
          fx.spawn({ frame: 'glowBig', x: e.x, y: e.y, life: 0.12, s0: 1 * e.scale, s1: 2 * e.scale, a0: 0.8, a1: 0, tint: c1, add: true, depth: 64 });
          fx.sparks(e.x, e.y, f.facing, 0, 8, c0, 180);
        }
        this.sfx('chakraBlast', e.x, 1, 0.9);
        this.cam.addTrauma(0.2 + e.scale * 0.1);
        break;
      }
      case 'superStart': {
        const f = w.fighters[e.f];
        const [c0, c1] = levelColors(f.hero, f.powerLevel);
        if (!(f.specialKind === 'bomb' && HEROES[f.hero]?.super.bomb?.centered)) {
          // Sasuke's Susanoo rises over him instead: a scaled-up ring would bury the sprite.
          if (!(f.hero === 'sasuke' && f.power === 'hero' && f.powerLevel >= 3)) fx.spawn({ frame: 'ring', x: f.x, y: f.y - 12, life: 0.4, s0: 0.3, s1: 5, a0: 1, a1: 0, tint: c1, depth: 64 });
          fx.motes(f.x, f.y - 8, 14, c0);
          this.sfx('transform', f.x, 0.9, 1.3);
          this.cam.addTrauma(0.3);
          this.hitstop = Math.max(this.hitstop, 0.1);
        }
        if (this.options.announceMoves !== false) {
          this.r.floatText(f.x, f.y - 36, e.name, c0, true);
          this.ui.push({ t: 'announce', text: `${e.name}!`, color: c0 });
        }
        break;
      }
      case 'airLaunch': {
        const f = w.fighters[e.f];
        const v = w.fighters[e.victim];
        const sasuke = e.hero === 'sasuke';
        const c = sasuke ? 0xb48cff : e.hero === 'luffy' ? 0xff6a4a : e.hero === 'goku' ? 0xffa02a : 0xffd05a;

        fx.flashRing(e.x, e.y, c);
        fx.motes(e.x, e.y, 8, 0xffffff);
        for (let i = 0; i < 2; i++) fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.3 + i * 0.08, s0: 0.3, s1: 2 + i * 1.4, a0: 1, a1: 0, tint: i ? 0xffffff : c, add: true, depth: 64 });
        fx.glowDot(e.x, e.y, c, 2.4);
        if (v) fx.sparks(e.x, e.y, Math.sign(v.x - (f?.x ?? e.x)) || 1, -0.6, 12, c, 220);
        if (sasuke && f && v) {
          // Almighty Push: rings roll from Sasuke towards the victim
          const n = 4;
          for (let i = 0; i < n; i++) {
            const k = (i + 1) / (n + 1);
            fx.spawn({ frame: 'ring', x: f.x + (v.x - f.x) * k, y: f.y - 12 + (v.y - v.h / 2 - f.y + 12) * k, life: 0.3 + i * 0.05, s0: 0.2, s1: 1.2 + i * 0.5, a0: 0.9, a1: 0, tint: i % 2 ? 0xffffff : 0xb48cff, add: true, depth: 64 });
          }
        }
        this.sfx('kiBlast', e.x, 0.8, 1.2);
        this.cam.addTrauma(e.chain > 0 ? 0.4 : 0.32);
        this.hitstop = Math.max(this.hitstop, 0.09);
        this.r.popText(e.x, e.y - 22, e.chain > 0 ? 'RELAUNCH!' : 'LAUNCH!', c, e.chain > 0 ? 1.9 : 2.2, 1.2);
        break;
      }
      case 'ultCharge': {
        ultChargeFx(fx, this.r, e.x, e.y, e.p, e.phase);
        if (e.phase === 'release') { this.cam.addTrauma(0.3); this.sfx('kiBlast', e.x, 0.8, 0.7); }
        break;
      }
      case 'slingChain': {
        slingChainFx(fx, this.r, e.x, e.y, e.n);
        this.sfx('kiBlast', e.x, 0.6, 1.3);
        this.cam.addTrauma(0.1);
        break;
      }
      case 'slingClash': {
        slingClashFx(fx, this.r, e.x, e.y, e.n);
        this.sfx('boing', e.x, 0.9);
        this.sfx('kiBlast', e.x, 1, 0.8);
        this.cam.addTrauma(0.55);
        this.hitstop = Math.max(this.hitstop, 0.14);
        break;
      }
      case 'uiDodge':
        this.uiDodgeFx(e);
        break;
      case 'airReverse': {


        const gold = hexToNum(P.yellow);
        fx.flashRing(e.x, e.y, gold);
        fx.motes(e.x, e.y, 10, gold);
        this.sfx('parry', e.x, 1, 0.8);
        this.cam.addTrauma(0.35);
        this.cam.flash(120, 255, 233, 160);
        this.hitstop = Math.max(this.hitstop, 0.1);
        this.r.floatText(e.x, e.y - 24, 'REVERSAL!', gold, true);
        break;
      }
      case 'beam': {
        const f = w.fighters[e.f];

        this.sfx('kiBlast', f.x, 1, e.super ? 0.7 : 1 - e.power * 0.3);
        this.sfx('chakraBlast', f.x, e.super ? 1 : 0.6, 1.4);
        this.cam.addTrauma(e.super ? 0.7 : 0.25 + e.power * 0.25);
        this.hitstop = Math.max(this.hitstop, e.super ? 0.1 : 0.04);
        break;
      }
      case 'amaterasu':
        if (e.index === 0) this.sfx('amaterasu', e.x, .9);
        if (e.target < 0) this.r.floatText(w.fighters[e.f].x,w.fighters[e.f].y-31,'NO CLEAR TARGET',0xb797db);
        else {
          fx.spawn({frame:'glowBig',x:e.x,y:e.y,life:.18,s0:.8,s1:2,a0:.6,a1:0,tint:0x9d6ccf,depth:56});
          if (e.index === 0) this.cam.addTrauma(.12);
        }
        break;
      case 'arc': {
        // Chidori's shock jumping to the next enemy: a jagged line of sparks and a flash where it lands
        const n = 9;
        for (let i = 0; i <= n; i++) {
          const t = i / n, j = i === 0 || i === n ? 0 : 4;
          fx.spawn({frame:'p1',x:e.x0+(e.x1-e.x0)*t+(Math.random()-.5)*j*2,y:e.y0+(e.y1-e.y0)*t+(Math.random()-.5)*j*2,life:.16,s0:1.6,s1:1,a0:1,a1:0,tint:i%2?0xe8f8ff:0x83ccff,add:true,depth:64});
        }
        fx.spawn({frame:'ring',x:e.x1,y:e.y1,life:.22,s0:.3,s1:1.8,a0:1,a1:0,tint:0x83ccff,depth:64});
        this.sfx('impact', e.x1, .7);
        break;
      }
      case 'chargeStart':
        this.sfx('kiCharge', w.fighters[e.f].x, 0.8);
        break;
      case 'stretch': {
        const f = w.fighters[e.f];
        this.sfx('stretch', f.x);
        this.sfx('steam', f.x, 0.6);
        break;
      }
      case 'clone': {
        const f = w.fighters[e.f];
        const [c0, c1] = powerColors(f);
        fx.smoke(e.x, e.y - 10, 6, 0xe0e0e8);
        fx.spawn({ frame: 'ring', x: e.x, y: e.y - 10, life: 0.2, s0: 0.2, s1: 1.4, a0: 0.9, a1: 0, tint: f.power === 'hero' ? c1 : 0xffffff, depth: 64 });
        if (f.power === 'hero') fx.motes(e.x, e.y - 10, 5, c0);
        this.sfx('clone', e.x, 0.8, 0.9 + Math.random() * 0.3);
        break;
      }
      case 'cloneGone':
        fx.smoke(e.x, e.y - 10, 5, 0xe0e0e8);
        this.sfx('clone', e.x, 0.5, 1.5);
        break;
      case 'recall': {
        const f = w.fighters[e.f];
        if (e.n > 0) {
          fx.spawn({ frame: 'ring', x: f.x, y: f.y - 12, life: 0.3, s0: 0.3, s1: 2.4, a0: 0.9, a1: 0, tint: 0xe0e0e8, depth: 64 });
          this.r.floatText(f.x, f.y - 34, 'DISPEL!', 0xe0e0e8);
        }
        break;
      }
      case 'blink': {
        this.r.heroFx.choreography.blink(e.f, e.fromX, e.fromY, e.toX, e.toY);
        const f = w.fighters[e.f];
        const style = hasNewMoveArt(f.hero) ? moveLook(f.hero, Math.max(1, formLevel(f))) : undefined;
        const [c0, c1] = style ? [style.rim, style.core] : powerColors(f);
        // a streak of afterimage sparks along the jump, a pop at both ends
        const n = 12;
        for (let i = 0; i <= n; i++) {
          const k = i / n;
          fx.spawn({ frame: 'p2', x: e.fromX + (e.toX - e.fromX) * k, y: e.fromY + (e.toY - e.fromY) * k + (Math.random() - 0.5) * 6, life: 0.2 + 0.15 * k, a0: 0.9, a1: 0, tint: i % 2 ? c1 : c0, add: true, depth: 63 });
        }
        for (const [x, y] of [[e.fromX, e.fromY], [e.toX, e.toY]]) {
          fx.spawn({ frame: 'ring', x, y, life: 0.26, s0: 0.3, s1: 3.2, a0: 1, a1: 0, tint: style?.core ?? 0xe8fbff, add: true, depth: 64 });
          fx.spawn({ frame: 'ring', x, y, life: 0.2, s0: 0.2, s1: 1.8, a0: 1, a1: 0, tint: c0, add: true, depth: 64 });
          fx.glowDot(x, y - 8, 0xffffff, 3.2); // flash at both ends
          fx.sparks(x, y, 0, -1, 10, style?.spark ?? 0xfff8c0, 180);
        }
        this.cam.addTrauma(0.12);

        this.sfx('blink', e.toX, 0.9, style ? 1.2 : 1);
        break;
      }
      case 'wallwalk':
        fx.dust(e.x, e.y, 3, 30);
        fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.18, s0: 0.2, s1: 1.2, a0: 1, a1: 0, tint: 0x7ac8ff, depth: 64 });
        this.sfx('chakraStick', e.x, 0.6);
        break;
      case 'flyStart': {
        const f = w.fighters[e.f];
        fx.dust(e.x, e.y, f.grounded || e.y > f.y - 2 ? 5 : 2, 60);
        fx.spawn({ frame: 'ring', x: e.x, y: e.y - 4, life: 0.25, s0: 0.3, s1: 1.8, a0: 0.9, a1: 0, tint: 0xd8f4ff, depth: 64 });
        this.sfx('flyUp', e.x, 0.8);
        break;
      }
      case 'flyEnd':
        this.sfx('flyDown', e.x, 0.6);
        if (e.empty) {
          const lf = w.fighters[e.f];
          if (lf?.hero === 'luffy') this.r.floatText(e.x, e.y - 30, 'OUT OF BREATH', 0xffd0d8);
          else this.r.floatText(e.x, e.y - 30, 'OUT OF KI', 0xa0d8ff);
        }
        break;
      case 'rasengan': {
        const f = w.fighters[e.f];
        if (e.phase === 'form') {
          if (f.hero === 'sasuke') this.sfx('chidori', f.x, 0.9);
          else if (f.hero === 'naruto') this.sfx('rasengan', f.x, 0.9);
          else this.sfx('kiCharge', f.x, 0.55, 1.4);
        }
        else {
          if (f.hero === 'sasuke') this.sfx('chidoriDash', f.x, .9);
          this.sfx('swing', f.x, 0.9, 0.6);
          fx.dust(f.x, f.y, 2, 40);
        }
        break;
      }
      case 'clash': {
        // two orbs meeting: white flash, pixel shockwave, sparks in both orbs' colours, a big shake
        const orbColor = (id: number) => {
          const f = w.fighters[id];
          if (f && hasNewMoveArt(f.hero)) return moveLook(f.hero, Math.max(1, formLevel(f))).core;
          return f?.hero === 'sasuke' ? 0x83ccff : hexToNum('#5ab8ff');
        };
        const c0 = orbColor(e.a);
        const c1 = orbColor(e.b);
        this.r.heroFx.startClash(e.x, e.y, c0, c1);
        this.cam.flash(90, 255, 255, 255);
        fx.spawn({ frame: 'glowBig', x: e.x, y: e.y, life: 0.2, s0: 1.5, s1: 4, a0: 1, a1: 0, tint: 0xffffff, add: true, depth: 64 });
        fx.sparks(e.x, e.y, 0, -1, 18, c0, 300);
        fx.sparks(e.x, e.y, 0, -1, 18, c1, 300);
        fx.sparks(e.x, e.y, 0, -1, 10, 0xe8f8ff, 220);
        this.sfx('orbClash', e.x, 1);
        this.hitstop = Math.max(this.hitstop, 0.14);
        this.cam.addTrauma(0.65);
        break;
      }
      case 'clashBlast': {
        // the struggle ends: a big white flash, two shockwave rings, a long shake
        const c0 = hexToNum('#5ab8ff');
        this.r.heroFx.startClash(e.x, e.y, c0, 0x83ccff);
        this.cam.flash(160, 255, 255, 255);
        fx.spawn({ frame: 'glowBig', x: e.x, y: e.y, life: 0.3, s0: 2, s1: 7, a0: 1, a1: 0, tint: 0xffffff, add: true, depth: 66 });
        fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.45, s0: 0.3, s1: 8, a0: 1, a1: 0, tint: 0xffffff, depth: 66 });
        fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.7, s0: 0.2, s1: 12, a0: 0.7, a1: 0, tint: c0, depth: 66 });
        fx.sparks(e.x, e.y, 0, -1, 40, 0xffffff, 380);
        fx.smoke(e.x, e.y, 8, 0xb0b8d0);
        this.sfx('orbClash', e.x, 1, 0.6);
        this.sfx('chakraBlast', e.x, 0.8, 0.8);
        this.hitstop = Math.max(this.hitstop, 0.12);
        this.cam.addTrauma(1);
        break;
      }
      case 'rocket':
        fx.chips(e.x, e.y, 4);

        fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.15, s0: 0.2, s1: 1, a0: 1, a1: 0, tint: 0xffe0c0, depth: 64 });
        this.sfx('rubberSnap', e.x);
        break;
      case 'heroFx': {
        if (e.fx === 'rasengan') {
          // spiral burst: blue rings, white core flash, swirling sparks
          const blue = hexToNum('#5ab8ff');
          fx.spawn({ frame: 'glowBig', x: e.x, y: e.y, life: 0.14, s0: 1, s1: e.heavy ? 2.6 : 1.4, a0: 0.9, a1: 0, tint: 0xe8f8ff, add: true, depth: 64 });
          fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.22, s0: 0.3, s1: e.heavy ? 2.8 : 1.4, a0: 1, a1: 0, tint: blue, depth: 64 });
          if (e.heavy) fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.32, s0: 0.2, s1: 3.6, a0: 0.7, a1: 0, tint: 0xffffff, depth: 64 });
          fx.sparks(e.x, e.y, 0, -1, e.heavy ? 16 : 6, blue, e.heavy ? 260 : 140);
          this.sfx(e.heavy ? 'rasenganHit' : 'impact', e.x);
          if (e.heavy) {
            this.hitstop = Math.max(this.hitstop, 0.09);
            this.cam.addTrauma(0.35);
          }
          break;
        }
        const tint = e.fx === 'chakra' ? hexToNum('#ff6a1a') : e.fx === 'steam' ? hexToNum('#ff9ad0') : hexToNum('#fff8c0');
        fx.sparks(e.x, e.y, 0, -1, e.heavy ? 12 : 6, tint, e.heavy ? 240 : 150);
        fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.18, s0: 0.2, s1: e.heavy ? 2.2 : 1.4, a0: 1, a1: 0, tint, depth: 64 });
        if (e.fx === 'steam') fx.smoke(e.x, e.y, 3, 0xffd0e8);
        if (e.heavy) {
          this.sfx('energyHit', e.x);
          this.hitstop = Math.max(this.hitstop, 0.07);
          this.cam.addTrauma(0.25);
        }
        break;
      }
      case 'kirinStrike': {
        this.r.heroFx.startKirinImpact(e.x, e.y, e.level);
        fx.sparks(e.x, e.y, 0, -1, 18 + e.level * 5, 0x9ceaff, 260);
        fx.spawn({ frame: 'glowBig', x: e.x, y: e.y, life: 0.18, s0: 1, s1: 2 + e.level * .3, a0: 1, a1: 0, tint: 0xdafaff, add: true, depth: 64 });
        fx.spawn({ frame: 'ring', x: e.x, y: e.y + 11, life: .45, s0: .5, s1: 4 + e.level, a0: 1, a1: 0, tint: 0xb9f5ff, depth: 64 });
        fx.chips(e.x, e.y + 11, 12 + e.level * 3);
        fx.smoke(e.x, e.y, 7 + e.level, 0x7294b8);
        audio.play('kirinExplosion', { volume: 1, pan: this.pan(e.x), pitch: 1 - Math.max(0,e.level-1)*.025, pitchVar: .025, priority: true });
        this.cam.addTrauma(KIRIN.shakeBase+Math.max(1,Math.min(4,e.level))*KIRIN.shakePerForm);
        break;
      }
      case 'shockwave': {
        // Luffy's giant fist lands: a ring the size of the area it hits, dust and steam
        const f = w.fighters[e.f];
        const [c0] = f.power === 'hero' ? levelColors(f.hero, f.powerLevel) : levelColors('', 0);
        fx.spawn({ frame: 'glowBig', x: e.x, y: e.y, life: 0.14, s0: e.radius / 20, s1: e.radius / 12, a0: 0.6, a1: 0, tint: 0xffd0e8, add: true, depth: 64 });
        fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.3, s0: 0.3, s1: e.radius / 12, a0: 1, a1: 0, tint: 0xffffff, depth: 64 });
        fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.42, s0: 0.2, s1: (e.radius / 12) * 0.7, a0: 0.8, a1: 0, tint: c0, depth: 64 });
        fx.sparks(e.x, e.y, 0, -1, Math.round(8 + e.radius / 4), 0xff9ad0, 120 + e.radius * 3);
        fx.smoke(e.x, e.y, Math.round(3 + e.radius / 12), 0xffd0e8);
        this.sfx('energyHit', e.x, 1, 0.7);
        this.cam.addTrauma(0.25 + e.radius / 200);
        this.hitstop = Math.max(this.hitstop, 0.06);
        break;
      }
      case 'projectileClash': {
        if (e.ult) {
          // the huge blast: white-out flash, three shockwaves, a long shake and a deep boom
          const k = e.radius / 48;
          this.cam.flash(380, 255, 255, 255);
          fx.spawn({ frame: 'glowBig', x: e.x, y: e.y, life: 0.5, s0: k * 2, s1: k * 9, a0: 1, a1: 0, tint: 0xffffff, add: true, depth: 66 });
          fx.spawn({ frame: 'boom', x: e.x, y: e.y, life: 0.3, s0: e.radius / 10, s1: e.radius / 4, a0: 1, a1: 0.2, tint: 0xfff4c0, add: true, depth: 66 });
          fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.5, s0: 0.3, s1: e.radius / 8, a0: 1, a1: 0, tint: 0xffffff, depth: 66 });
          fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.8, s0: 0.2, s1: e.radius / 6, a0: 0.8, a1: 0, tint: hexToNum(P.yellow2), depth: 66 });
          fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 1.1, s0: 0.2, s1: e.radius / 4.5, a0: 0.6, a1: 0, tint: 0x83ccff, depth: 66 });
          fx.sparks(e.x, e.y, 0, -1, 90, 0xffffff, 520);
          fx.chips(e.x, e.y, 30);
          fx.smoke(e.x, e.y, 24, 0x8a8698);
          this.sfx('explosion', e.x, 1, 0.4);
          this.sfx('chakraBlast', e.x, 1, 0.45);
          this.sfx('orbClash', e.x, 1, 0.4);
          this.cam.addTrauma(1);
          this.cam.addTrauma(1);
          this.hitstop = Math.max(this.hitstop, 0.3);
          break;
        }

        // two attacks of the same caliber blew each other up: a much bigger burst than a normal explosion (whose own
        // fx and sound also play from the 'explosion' event right after this one)
        const k = e.radius / 48;
        fx.spawn({ frame: 'glowBig', x: e.x, y: e.y, life: 0.22, s0: k * 3, s1: k * 5, a0: 0.9, a1: 0, tint: 0xffffff, add: true, depth: 66 });
        fx.spawn({ frame: 'boom', x: e.x, y: e.y, life: 0.12, s0: e.radius / 7, s1: e.radius / 5, a0: 1, a1: 0.3, tint: 0xfff4c0, add: true, depth: 66 });
        fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.35, s0: 0.3, s1: e.radius / 12, a0: 1, a1: 0, tint: 0xffffff, depth: 66 });
        fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.6, s0: 0.2, s1: (e.radius / 12) * 1.5, a0: 0.8, a1: 0, tint: hexToNum(P.yellow2), depth: 66 });
        fx.sparks(e.x, e.y, 0, -1, Math.round(20 + e.radius / 3), 0xffffff, 260 + e.radius * 3);
        fx.chips(e.x, e.y, Math.round(6 + e.radius / 10));
        fx.smoke(e.x, e.y, Math.round(6 + e.radius / 8), 0x8a8698);
        this.sfx('explosion', e.x, 1, 0.55);
        this.sfx('chakraBlast', e.x, 0.8, 0.6);
        this.cam.addTrauma(1);
        this.hitstop = Math.max(this.hitstop, 0.15);
        break;
      }
      case 'projectileFizzle':
        fx.sparks(e.x, e.y, 0, -1, 6, 0xffffff, 120);
        fx.smoke(e.x, e.y, 3, 0xb0b0c0);
        fx.spawn({ frame: 'ring', x: e.x, y: e.y, life: 0.16, s0: 0.2, s1: 1.2, a0: 0.8, a1: 0, tint: 0xffffff, depth: 64 });
        this.sfx('hiss', e.x, 0.7, 1.3);
        break;
      case 'weaponBreak':
        fx.chips(e.x, e.y, 10);
        this.sfx('break', e.x);
        this.r.floatText(e.x, e.y - 10, 'BROKE!', 0xffffff);
        break;
    }
  }
}
