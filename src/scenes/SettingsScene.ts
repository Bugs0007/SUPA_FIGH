import Phaser from 'phaser';
import { hexToNum, P } from '../art/palette';
import { audio } from '../audio/AudioManager';
import { isTouchDevice, VIEW_H, VIEW_W } from '../game/display';
import { saveSettings, settings, type Settings } from '../game/settings';
import { menu } from '../input/menu';
import { touchUI } from '../input/touch';
import { hint, HintBar, meter, panel, rowBar, toggle, listMouse } from './kit';
import { bindZoom } from './ui';
import { loadLobby, saveLobby } from './lobby';
import { setStatsEnabled, statsEnabled } from '../online/ids';
import { dropQueued, trackScreen } from '../online/telemetry';

type Row =
  | { label: string; key: keyof Settings; kind: 'pct'; min?: number }
  | { label: string; key: keyof Settings; kind: 'bool' }
  | { label: string; kind: 'stats' }
  | { label: string; kind: 'layout' }
  | { label: string; kind: 'back' };

const ROWS: Row[] = [
  { label: 'MASTER VOLUME', key: 'masterVolume', kind: 'pct' },
  { label: 'SOUND EFFECTS', key: 'sfxVolume', kind: 'pct' },
  { label: 'MUSIC', key: 'musicVolume', kind: 'pct' },
  { label: 'SCREEN SHAKE', key: 'screenShake', kind: 'pct' },
  { label: 'GORE', key: 'gore', kind: 'bool' },
  { label: 'DAMAGE NUMBERS', key: 'damageNumbers', kind: 'bool' },
  { label: 'INSTANT REPLAYS', key: 'replays', kind: 'bool' },
  { label: 'LAN PREDICTION', key: 'netPrediction', kind: 'bool' },
  { label: 'FULLSCREEN', key: 'fullscreen', kind: 'bool' },
  { label: 'FALL DEATH', key: 'fallDeath', kind: 'bool' },
  { label: 'IMPACT SLOW-MO', key: 'impactSlowmo', kind: 'bool' },
  // anonymous play stats (localStorage brawlkai.stats, docs/ONLINE-FEATURES.md)
  { label: 'SHARE ANONYMOUS PLAY STATS', kind: 'stats' },

  // (only where there are on-screen buttons; never fully invisible)
  ...(isTouchDevice() ? [{ label: 'BUTTON OPACITY', key: 'touchOpacity', kind: 'pct', min: 0.2 } as Row, { label: 'EDIT BUTTON LAYOUT', kind: 'layout' } as Row] : []),
  { label: 'BACK', kind: 'back' },
];

/** row pitch (px): tighter when the touch-only row is there, so the panel stays above the hint bar */
const ROW_H = ROWS.length > 13 ? 18 : 19;
const STATS_NOTE = 'STATS: NO ACCOUNT, NO IP ADDRESS. OFF = NO PLAY STATS ARE SENT.';

/** Settings. As an overlay (paused match) it stops itself on BACK; otherwise it returns to `from`. */
export class SettingsScene extends Phaser.Scene {
  private row = 0;
  private from = 'title';
  private overlay = false;
  private texts: Phaser.GameObjects.BitmapText[] = [];
  private gfx!: Phaser.GameObjects.Graphics;
  private values: Phaser.GameObjects.BitmapText[] = [];
  private bar!: HintBar;
  private t = 0;

  constructor() {
    super('settings');
  }

  create(data: { from?: string; overlay?: boolean }): void {
    this.from = data?.from ?? 'title';
    this.overlay = !!data?.overlay;
    bindZoom(this, VIEW_W, VIEW_H);
    if (!this.overlay) this.cameras.main.setBackgroundColor(P.night);
    trackScreen('settings');
    this.row = 0;
    this.gfx = this.add.graphics();
    if (this.overlay) this.gfx.fillStyle(0x000000, 0.85).fillRect(0, 0, VIEW_W, VIEW_H);
    this.add.bitmapText(VIEW_W / 2, 24, 'pxo', 'SETTINGS').setOrigin(0.5, 0).setScale(2).setTint(hexToNum(P.yellow));
    this.t = 0;
    this.texts = ROWS.map((r, i) => this.add.bitmapText(VIEW_W / 2 - 150, 71 + i * ROW_H, 'pxo', '').setDepth(2).setVisible(r.kind !== 'back'));
    this.values = ROWS.map((_, i) => this.add.bitmapText(VIEW_W / 2 + 150, 71 + i * ROW_H, 'pxo', '').setOrigin(1, 0).setDepth(2));
    listMouse(this, ROWS.map((_, i) => ({ x: VIEW_W / 2 - 160, y: 69 + i * ROW_H, w: 320, h: ROW_H })), (i) => { this.row = i; }, (i) => ROWS[i].kind === 'pct');
    this.add.bitmapText(VIEW_W / 2, 44 + ROWS.length * ROW_H + 40, 'sm', STATS_NOTE).setOrigin(0.5, 0).setTint(0x8d95b0).setDepth(2);
    this.bar = new HintBar(this);
    this.bar.set([hint.move('SELECT', 'ud'), hint.move('CHANGE', 'lr'), hint.back('BACK')]);
    this.render();
  }

  override update(_t: number, deltaMs: number): void {
    this.t += deltaMs / 1000;
    if (touchUI.isEditing) return;
    if (menu.back() || (menu.confirm() && ROWS[this.row].kind === 'back')) {
      saveSettings();
      audio.play('uiBack');
      if (this.overlay) this.scene.stop();
      else this.scene.start(this.from);
      return;
    }
    if (menu.up()) {
      this.row = (this.row - 1 + ROWS.length) % ROWS.length;
      audio.play('uiMove');
    }
    if (menu.down()) {
      this.row = (this.row + 1) % ROWS.length;
      audio.play('uiMove');
    }
    const r = ROWS[this.row];
    const lr = menu.left() ? -1 : menu.right() ? 1 : menu.confirm() ? 1 : 0;
    if (lr && r.kind === 'layout') {
      audio.play('uiOk');
      touchUI.editLayout(() => audio.play('uiOk'));
    } else if (lr && r.kind === 'stats') {
      setStatsEnabled(!statsEnabled());
      if (!statsEnabled()) dropQueued();
      audio.play('uiOk');
    } else if (lr && r.kind !== 'back' && r.kind !== 'stats' && r.kind !== 'layout') {
      const s = settings as unknown as Record<string, number | boolean>;
      if (r.kind === 'pct') s[r.key] = Math.round(Math.max(r.min ?? 0, Math.min(1, (s[r.key] as number) + lr * 0.1)) * 10) / 10;
      else s[r.key] = !s[r.key];
      if (r.key === 'fullscreen') {
        if (settings.fullscreen && !this.scale.isFullscreen) this.scale.startFullscreen();
        else if (!settings.fullscreen && this.scale.isFullscreen) this.scale.stopFullscreen();
      }
      if (r.key === 'fallDeath') {
        // one preference: Match Setup's FALL DEATH rule follows (a running match keeps its own rules)
        const lobby = loadLobby();
        lobby.fallDeath = settings.fallDeath;
        saveLobby(lobby);
      }
      if (r.key === 'touchOpacity') touchUI.applyOpacity();
      audio.setVolumes(settings.masterVolume, settings.sfxVolume, settings.musicVolume);
      saveSettings();
      audio.play('uiOk');
    }
    this.render();
  }

  private render(): void {
    const g = this.gfx;
    g.clear();
    if (this.overlay) g.fillStyle(0x000000, 0.85).fillRect(0, 0, VIEW_W, VIEW_H);
    const blink = Math.floor(this.t * 3) % 2 === 0;
    panel(g, VIEW_W / 2 - 170, 44, 340, ROWS.length * ROW_H + 34, hexToNum(P.purple1), true);
    ROWS.forEach((r, i) => {
      const sel = this.row === i;
      const y = 71 + i * ROW_H;
      if (sel) rowBar(g, VIEW_W / 2 - 166, y - 6, 332, 20, blink);
      const label = this.texts[i];
      const val = this.values[i];
      if (r.kind === 'back') {
        label.setText('BACK').setOrigin(0.5, 0).setX(VIEW_W / 2).setVisible(true).setTint(sel ? 0xffffff : 0x8d95b0);
        val.setText('');
        return;
      }
      label.setText(r.label).setTint(sel ? 0xffffff : 0xc3c9dc);
      if (r.kind === 'layout') {
        val.setText('OPEN').setTint(sel ? 0xffffff : 0xc3c9dc);
      } else if (r.kind === 'stats') {
        toggle(g, VIEW_W / 2 + 110, y, statsEnabled());
        val.setText('');
      } else if (r.kind === 'pct') {
        const v = settings[r.key] as number;
        meter(g, VIEW_W / 2 + 34, y + 1, 82, v, sel ? 0xf8c840 : 0x5a8ad0);
        val.setText(`${Math.round(v * 100)}%`).setTint(sel ? 0xffffff : 0xc3c9dc);
      } else {
        const on = !!settings[r.key];
        toggle(g, VIEW_W / 2 + 110, y, on);
        val.setText('').setTint(0xffffff);
      }
    });
    this.bar.update();
  }
}
