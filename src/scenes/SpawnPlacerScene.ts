// Match Setup > START SPOTS: place every fighter where it starts the round. The map is shown big; the current fighter
// follows the cursor (mouse, arrow keys or a pad stick) as a ghost snapped to the floor under it, and a click / ENTER
// drops it there. Spots are saved per map in the lobby (LobbyCfg.spawns) and fed to the sim as FighterSpawn.spawnAt.
import Phaser from 'phaser';
import { heroLook } from '../art/heroArt';
import { bakeMapPreview } from '../art/mapPreview';
import { hexToNum, P, TEAM_COLORS } from '../art/palette';
import { audio } from '../audio/AudioManager';
import { VIEW_H, VIEW_W } from '../game/display';
import { connectedPads, padMenu } from '../input/gamepad';
import { keyboard } from '../input/keyboard';
import { menu } from '../input/menu';
import { HEROES } from '../sim/data/heroes';
import { getMap } from '../sim/map/maps';
import { parseMap } from '../sim/map/mapData';
import { TileMap } from '../sim/map/tilemap';
import { snapSpawn, type SpawnSpot } from '../sim/spawnSpot';
import { hint, HintBar } from './kit';
import { loadLobby, saveLobby, slotSpawn, type LobbyCfg } from './lobby';
import { bindZoom, fighterPreview, PLAYER_COLORS } from './ui';

/** where the 640x320 map preview sits on screen */
const MAP_X = 20;
const MAP_Y = 24;
const MAP_K = 600 / 640;

export class SpawnPlacerScene extends Phaser.Scene {
  private cfg!: LobbyCfg;
  private map!: TileMap;
  /** active slot indexes, in slot order */
  private order: number[] = [];
  private cur = 0;
  /** cursor in map px */
  private cx = 0;
  private cy = 0;
  private s = 1;
  private ox = 0;
  private oy = 0;
  private gfx!: Phaser.GameObjects.Graphics;
  private markers: Phaser.GameObjects.Container[] = [];
  private labels: Phaser.GameObjects.BitmapText[] = [];
  private ghost: Phaser.GameObjects.Container | null = null;
  private ghostSlot = -1;
  private info!: Phaser.GameObjects.BitmapText;
  private bar!: HintBar;
  private t = 0;

  constructor() {
    super('spawnPlacer');
  }

  create(): void {
    bindZoom(this, VIEW_W, VIEW_H);
    this.cameras.main.setBackgroundColor(P.night);
    this.cfg = loadLobby();
    const def = getMap(this.cfg.mapId);
    this.map = new TileMap(parseMap(def));
    this.s = Math.min(624 / this.map.pxW, 304 / this.map.pxH);
    this.ox = (640 - this.map.pxW * this.s) / 2;
    this.oy = (320 - this.map.pxH * this.s) / 2;
    this.order = this.cfg.slots.flatMap((s, i) => (s.kind === 'empty' ? [] : [i]));
    this.cur = 0;
    this.t = 0;
    this.markers = [];
    this.labels = [];
    this.ghost = null;
    this.ghostSlot = -1;
    this.cx = this.map.pxW / 2;
    this.cy = this.map.pxH / 2;
    this.add.bitmapText(VIEW_W / 2, 4, 'pxo', 'START SPOTS - ' + def.name.toUpperCase()).setOrigin(0.5, 0).setTint(hexToNum(P.yellow));
    this.add.image(MAP_X, MAP_Y, bakeMapPreview(this, this.cfg.mapId)).setOrigin(0).setDisplaySize(640 * MAP_K, 320 * MAP_K);
    this.gfx = this.add.graphics().setDepth(5);
    this.info = this.add.bitmapText(MAP_X, MAP_Y + 320 * MAP_K + 2, 'smo', '').setDepth(6);
    this.bar = new HintBar(this);
    this.bar.set([
      hint.move('AIM'),
      hint.ok('PLACE'),
      hint.key('NEXT FIGHTER', ['TAB'], [5]),
      hint.key('CLEAR', ['DEL'], [2]),
      hint.key('ALL AUTO', ['R'], [3]),
      hint.back('DONE'),
    ]);
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.aimAt(p.worldX, p.worldY));
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.aimAt(p.worldX, p.worldY);
      if (p.rightButtonDown()) this.clear();
      else this.place();
    });
    this.input.mouse?.disableContextMenu();
    // start on the first fighter without a spot (else the first one)
    const free = this.order.findIndex((i) => !slotSpawn(this.cfg, i));
    this.cur = free >= 0 ? free : 0;
    const first = this.slot() >= 0 ? slotSpawn(this.cfg, this.slot()) : null;
    if (first) {
      this.cx = first.x;
      this.cy = first.y - 8;
    }
    this.rebuild();
  }

  private slot(): number {
    return this.order[this.cur] ?? -1;
  }

  /** A saved spot where the sim will really put the fighter (snapped to the floor, so spots saved on an older layout show true). */
  private shown(i: number): SpawnSpot | null {
    const p = slotSpawn(this.cfg, i);
    return p ? snapSpawn(this.map, p.x, p.y) ?? p : null;
  }

  private toScreen(x: number, y: number): [number, number] {

    return [MAP_X + (this.ox + x * this.s) * MAP_K, MAP_Y + (this.oy + y * this.s) * MAP_K];
  }

  private aimAt(sx: number, sy: number): void {
    this.cx = Phaser.Math.Clamp(((sx - MAP_X) / MAP_K - this.ox) / this.s, 0, this.map.pxW);
    this.cy = Phaser.Math.Clamp(((sy - MAP_Y) / MAP_K - this.oy) / this.s, 0, this.map.pxH);
  }

  private spots(): (SpawnSpot | null)[] {
    this.cfg.spawns ??= {};
    const list = (this.cfg.spawns[this.cfg.mapId] ??= []);
    while (list.length < this.cfg.slots.length) list.push(null);
    return list;
  }

  private place(): void {
    const i = this.slot();
    if (i < 0) return;
    const spot = snapSpawn(this.map, this.cx, this.cy);
    if (!spot) {
      audio.play('uiBack');
      this.cameras.main.shake(100, 0.003);
      return;
    }
    this.spots()[i] = spot;
    saveLobby(this.cfg);
    audio.play('uiOk');
    // next fighter without a spot, else stay on this one
    const next = this.order.findIndex((k, n) => n > this.cur && !slotSpawn(this.cfg, k));
    const wrap = next >= 0 ? next : this.order.findIndex((k) => !slotSpawn(this.cfg, k));
    if (wrap >= 0) this.cur = wrap;
    this.rebuild();
  }

  private clear(): void {
    const i = this.slot();
    if (i < 0) return;
    this.spots()[i] = null;
    saveLobby(this.cfg);
    audio.play('uiBack');
    this.rebuild();
  }

  private colorOf(i: number): number {
    const s = this.cfg.slots[i];
    if (s.team > 0) return hexToNum(TEAM_COLORS[s.team]);
    if (s.kind === 'bot') return hexToNum(TEAM_COLORS[0]);
    return PLAYER_COLORS[this.order.filter((k) => this.cfg.slots[k].kind !== 'bot').indexOf(i) % PLAYER_COLORS.length] ?? 0xffffff;
  }

  private nameOf(i: number): string {
    const s = this.cfg.slots[i];
    const who = s.hero ? HEROES[s.hero]?.name ?? s.hero : 'FIGHTER';
    return `${i + 1} ${who.toUpperCase()}`;
  }

  /** Placed fighters as small sprites with their slot number. */
  private rebuild(): void {
    for (const m of this.markers) m.destroy();
    for (const l of this.labels) l.destroy();
    this.markers = [];
    this.labels = [];
    for (const i of this.order) {
      const p = this.shown(i);
      if (!p) continue;
      const [x, y] = this.toScreen(p.x, p.y);
      const sc = Math.max(0.5, Math.min(1, this.s * MAP_K * 1.2));
      this.markers.push(fighterPreview(this, heroLook(this.cfg.slots[i].hero, this.cfg.slots[i].look), x, y, sc).setDepth(3));
      this.labels.push(this.add.bitmapText(x, y - 30 * sc - 2, 'smo', String(i + 1)).setOrigin(0.5, 1).setTint(this.colorOf(i)).setDepth(4));
    }
    if (this.ghostSlot !== this.slot()) {
      this.ghost?.destroy();
      this.ghost = null;
      const i = this.slot();
      if (i >= 0) {
        const sc = Math.max(0.5, Math.min(1, this.s * MAP_K * 1.2));
        this.ghost = fighterPreview(this, heroLook(this.cfg.slots[i].hero, this.cfg.slots[i].look), 0, 0, sc).setDepth(7).setAlpha(0.7);
      }
      this.ghostSlot = i;
    }
  }

  override update(_time: number, deltaMs: number): void {
    const dt = deltaMs / 1000;
    this.t += dt;
    if (menu.back()) {
      saveLobby(this.cfg);
      audio.play('uiBack');
      this.scene.start('lobby', { focus: 'spots' });
      return;
    }
    // aim: arrows / WASD (held, SHIFT = faster) and the first pad's left stick or d-pad
    const fast = keyboard.isDown('ShiftLeft') || keyboard.isDown('ShiftRight') ? 3 : 1;
    let ax = (keyboard.isDown('ArrowRight') || keyboard.isDown('KeyD') ? 1 : 0) - (keyboard.isDown('ArrowLeft') || keyboard.isDown('KeyA') ? 1 : 0);
    let ay = (keyboard.isDown('ArrowDown') || keyboard.isDown('KeyS') ? 1 : 0) - (keyboard.isDown('ArrowUp') || keyboard.isDown('KeyW') ? 1 : 0);
    const pad = connectedPads()[0];
    if (pad) {
      const sx = pad.axes[0] ?? 0, sy = pad.axes[1] ?? 0;
      if (Math.abs(sx) > 0.25) ax += sx;
      if (Math.abs(sy) > 0.25) ay += sy;
      if (pad.buttons[15]?.pressed) ax += 1;
      if (pad.buttons[14]?.pressed) ax -= 1;
      if (pad.buttons[13]?.pressed) ay += 1;
      if (pad.buttons[12]?.pressed) ay -= 1;
    }
    const speed = 220 * fast;
    this.cx = Phaser.Math.Clamp(this.cx + ax * speed * dt, 0, this.map.pxW);
    this.cy = Phaser.Math.Clamp(this.cy + ay * speed * dt, 0, this.map.pxH);
    if (keyboard.justPressed('Tab') || padMenu.justPressed(5)) {
      this.cur = (this.cur + 1) % Math.max(1, this.order.length);
      audio.play('uiMove');
      this.rebuild();
    }
    if (padMenu.justPressed(4)) {
      this.cur = (this.cur - 1 + this.order.length) % Math.max(1, this.order.length);
      audio.play('uiMove');
      this.rebuild();
    }
    if (keyboard.justPressed('Enter') || keyboard.justPressed('NumpadEnter') || keyboard.justPressed('Space') || padMenu.justPressed(0)) this.place();
    if (keyboard.justPressed('Delete') || padMenu.justPressed(2)) this.clear();
    if (keyboard.justPressed('KeyR') || padMenu.justPressed(3)) {
      if (this.cfg.spawns) delete this.cfg.spawns[this.cfg.mapId];
      saveLobby(this.cfg);
      audio.play('uiBack');
      this.cur = 0;
      this.rebuild();
    }
    this.draw();
    this.bar.update();
  }

  private draw(): void {
    const g = this.gfx;
    g.clear();
    const i = this.slot();
    const spot = snapSpawn(this.map, this.cx, this.cy);
    const [px, py] = this.toScreen(this.cx, this.cy);
    const blink = Math.floor(this.t * 4) % 2 === 0;
    // cursor cross
    g.lineStyle(1, 0xffffff, 0.9);
    g.lineBetween(px - 5, py, px - 2, py).lineBetween(px + 2, py, px + 5, py).lineBetween(px, py - 5, px, py - 2).lineBetween(px, py + 2, px, py + 5);
    if (spot) {
      const [gx, gy] = this.toScreen(spot.x, spot.y);
      g.lineStyle(1, 0x5ac85a, 0.8).lineBetween(px, py, gx, gy);
      g.fillStyle(0x5ac85a, blink ? 1 : 0.6).fillRect(gx - 5, gy, 10, 2);
      this.ghost?.setPosition(gx, gy).setVisible(true);
    } else {
      g.lineStyle(2, 0xea4a4a, 1).lineBetween(px - 4, py - 4, px + 4, py + 4).lineBetween(px + 4, py - 4, px - 4, py + 4);
      this.ghost?.setVisible(false);
    }
    // placed fighters: a colored floor tick under each
    for (const k of this.order) {
      const p = this.shown(k);
      if (!p) continue;
      const [x, y] = this.toScreen(p.x, p.y);
      g.fillStyle(this.colorOf(k), 1).fillRect(x - 4, y, 8, 2);
    }
    const placed = this.order.filter((k) => slotSpawn(this.cfg, k)).length;
    const now = i >= 0 ? `PLACING ${this.nameOf(i)}` : 'NO FIGHTERS';
    const tail = spot ? '' : '  -  NOTHING TO STAND ON HERE';
    this.info.setText(`${now}   ${placed}/${this.order.length} PLACED (OTHERS USE THE MAP SPAWNS)${tail}`).setTint(spot ? 0xffffff : 0xea4a4a);
  }
}
