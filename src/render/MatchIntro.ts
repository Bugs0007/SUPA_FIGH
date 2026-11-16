// Match intro (visual only): at the start of every round a "versus" banner (hero names + current forms, grouped
// per team) slides in over the centre, and a name tag floats above each fighter. It animates on SIM TICKS (world.tick),
// never on wall-clock time, so it is identical in play and in the frame-stepped video capture (src/trailer).
// It only reads sim state and draws UI objects: no input, no timing, no sim change.
import type Phaser from 'phaser';
import { textWidth } from '../art/font';
import { VIEW_H, VIEW_W } from '../game/display';
import { teamKey } from '../sim/combat';
import { heroDef } from '../sim/data/heroes';
import { formName } from '../sim/hero';
import type { World } from '../sim/world';
import { PORTRAIT_W } from '../trailer/rig';
import type { MatchScene } from '../scenes/MatchScene';

/** intro length in sim ticks (2.5 s at 60 Hz) */
export const INTRO_TICKS = 150;
const FADE = 24;
const TAG_FROM = 8;
const GOLD = 0xffd76a;

type Font = 'pxo' | 'smo';
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const easeOut = (t: number) => 1 - (1 - t) * (1 - t) * (1 - t);

interface Row {
  obj: Phaser.GameObjects.BitmapText;
  /** group index (decides the slide-in side); -1 = the VS row */
  group: number;
  y: number;
  vs: boolean;
}
interface Tag {
  id: number;
  name: Phaser.GameObjects.BitmapText;
  form: Phaser.GameObjects.BitmapText | null;
}
interface Entry {
  id: number;
  name: string;
  form: string;
  color: number;
  team: number;
}

export class MatchIntro {
  private root: Phaser.GameObjects.Container;
  private world: World | null = null;
  private t0 = 0;
  private done = false;
  private rows: Row[] = [];
  private tags: Tag[] = [];
  private readonly portrait: boolean;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly ms: MatchScene,
  ) {
    this.portrait = !!ms.trailer?.portrait;
    this.root = scene.add.container(0, 0).setDepth(13).setVisible(false);
  }

  /** true while the banner is on screen (the HUD hides its own round banner then) */
  get active(): boolean {
    return !!this.world && !this.done && this.root.visible;
  }

  update(): void {
    const ms = this.ms;
    if (!ms?.match || ms.net) return;
    const w = ms.match.world;
    if (ms.replay) {
      this.root.setVisible(false);
      return;
    }
    if (w !== this.world || w.tick < this.t0) this.begin(w);
    if (this.done) return;
    const t = w.tick - this.t0;
    if (t >= INTRO_TICKS) {
      this.done = true;
      this.root.setVisible(false);
      return;
    }
    this.root.setVisible(true);
    this.animate(w, t);
  }

  private columnBounds(): [number, number] {
    const half = this.portrait ? PORTRAIT_W / 2 : VIEW_W / 2;
    return [VIEW_W / 2 - half + 3, VIEW_W / 2 + half - 3];
  }

  private begin(w: World): void {
    this.world = w;
    this.t0 = w.tick;
    this.done = false;
    this.root.removeAll(true);
    this.rows = [];
    this.tags = [];
    const ms = this.ms;
    const entries: Entry[] = [];
    for (let i = 0; i < ms.players.length; i++) {
      const f = w.fighters[i];
      if (!f) continue;
      const hero = f.hero ? heroDef(f.hero) : undefined;
      entries.push({
        id: i,
        name: (hero?.name ?? (ms.players[i].label || f.name)).toUpperCase(),
        form: formName(f).toUpperCase(),
        color: ms.players[i].color,
        team: teamKey(f),
      });
    }
    if (entries.length < 2) {
      this.done = true;
      return;
    }
    const mk = (text: string, font: Font, scale: number, tint: number) => {
      const o = this.scene.add.bitmapText(VIEW_W / 2, 0, font, text).setOrigin(0.5).setScale(scale).setTint(tint);
      this.root.add(o);
      return o;
    };
    // ---- floating name tags (one per fighter, in their colour)
    // (portrait: the zoomed 9:16 column is too narrow for tags next to the banner, so the banner alone names them)
    if (!this.portrait) for (const e of entries) {
      this.tags.push({ id: e.id, name: mk(e.name, 'pxo', 1, e.color).setOrigin(0.5, 1).setAlpha(0), form: e.form ? mk(e.form, 'smo', 1, e.color).setOrigin(0.5, 1).setAlpha(0) : null });
    }
    // ---- central banner rows
    const groups: Entry[][] = [];
    const byTeam = new Map<number, Entry[]>();
    for (const e of entries) {
      let g = byTeam.get(e.team);
      if (!g) byTeam.set(e.team, (g = []));
      if (!g.length) groups.push(g);
      g.push(e);
    }
    const maxW = this.portrait ? PORTRAIT_W - 10 : VIEW_W - 40;
    const fit = (text: string, font: Font, scale: number) => {
      while (scale > 1 && textWidth(text, font) * scale > maxW) scale--;
      return scale;
    };
    const specs: { text: string; font: Font; scale: number; color: number; group: number; vs: boolean; gap: number }[] = [];
    const n = groups.length;
    const compact = n > 4;
    const nameScale = n <= 2 ? 3 : n === 3 ? 2 : 1;
    const vsScale = n <= 2 ? 4 : n === 3 ? 2 : 1;
    if (compact) {
      specs.push({ text: 'ALL VS ALL', font: 'pxo', scale: fit('ALL VS ALL', 'pxo', 2), color: GOLD, group: -1, vs: true, gap: 4 });
      groups.forEach((g, gi) => {
        const e = g[0];
        const text = g.map((m) => m.name).join(' + ') + (g.some((m) => m.form) ? ' - ' + g.map((m) => m.form || 'BASE').join(' + ') : '');
        specs.push({ text, font: 'pxo', scale: fit(text, 'pxo', 1), color: e.color, group: gi, vs: false, gap: 1 });
      });
    } else {
      groups.forEach((g, gi) => {
        if (gi > 0) specs.push({ text: 'VS', font: 'pxo', scale: vsScale, color: GOLD, group: -1, vs: true, gap: 3 });
        const joined = g.map((m) => m.name).join(' + ');
        const lines = textWidth(joined, 'pxo') <= maxW ? [joined] : g.map((m) => m.name);
        lines.forEach((text) => specs.push({ text, font: 'pxo', scale: fit(text, 'pxo', nameScale), color: g[0].color, group: gi, vs: false, gap: 1 }));
        if (g.some((m) => m.form)) {
          const ftext = g.map((m) => m.form || 'BASE').join(' + ');
          specs.push({ text: ftext, font: 'smo', scale: fit(ftext, 'smo', n <= 2 ? 2 : 1), color: g[0].color, group: gi, vs: false, gap: 2 });
        }
      });
    }
    const hOf = (s: { font: Font; scale: number }) => (s.font === 'pxo' ? 9 : 7) * s.scale;
    const total = specs.reduce((a, s) => a + hOf(s) + s.gap, 0);
    let y = clamp((this.portrait ? 88 : 96) - total / 2, 24, VIEW_H - total - 30);
    for (const s of specs) {
      const o = mk(s.text, s.font, s.scale, s.color).setAlpha(0);
      this.rows.push({ obj: o, group: s.group, y: y + hOf(s) / 2, vs: s.vs });
      y += hOf(s) + s.gap;
    }
  }

  private animate(w: World, t: number): void {
    const out = clamp((INTRO_TICKS - t) / FADE, 0, 1);
    // banner: team rows slide in from alternating sides, the VS slams in; all float a little
    for (const r of this.rows) {
      const start = r.vs ? 6 : Math.max(0, r.group) * 3;
      const p = clamp((t - start) / (r.vs ? 8 : 18), 0, 1);
      let ox = 0;
      let sc = 1;
      if (r.vs) sc = 1 + 1.4 * (1 - easeOut(p));
      else ox = (r.group % 2 === 0 ? -1 : 1) * 90 * (1 - easeOut(p));
      const base = r.obj.getData('s') as number | undefined;
      const s0 = base ?? r.obj.scale;
      if (base === undefined) r.obj.setData('s', s0);
      const fl = Math.round(Math.sin(t * 0.09 + r.y * 0.05) * 1.5);
      r.obj.setScale(s0 * sc).setPosition(Math.round(VIEW_W / 2 + ox), Math.round(r.y + fl)).setAlpha(clamp(p * 1.5, 0, 1) * out);
    }
    // name tags: rise from the fighter and float above the head
    const cam = this.ms.cameras.main;
    const cx = cam.scrollX + cam.width / 2;
    const cy = cam.scrollY + cam.height / 2;
    const vw = cam.width / cam.zoom;
    const vh = cam.height / cam.zoom;
    const [minX, maxX] = this.columnBounds();
    const p = clamp((t - TAG_FROM) / 16, 0, 1);
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    for (const g of this.tags) {
      const f = w.fighters[g.id];
      const show = !!f && f.alive && !f.gone;
      g.name.setVisible(show);
      g.form?.setVisible(show);
      if (!show) continue;
      const ux = ((f.x - (cx - vw / 2)) / vw) * VIEW_W;
      const uy = (((f.y - 38) - (cy - vh / 2)) / vh) * VIEW_H + 14 * (1 - easeOut(p));
      const fl = Math.sin(t * 0.1 + g.id) * 1.5;
      const wMax = Math.max(textWidth(g.name.text, 'pxo'), g.form ? textWidth(g.form.text, 'smo') : 0);
      const x = Math.round(clamp(ux, minX + wMax / 2, maxX - wMax / 2));
      let yy = Math.round(clamp(uy - 8 * easeOut(p) + fl, 24, VIEW_H - 10));
      // fighters standing close together would stack their tags: push a tag up until it clears the ones placed before
      // a tag covers [yy - h, yy] (name above the form line); compare whole boxes so a 1-line and a 2-line tag never overlap
      const h = g.form ? 18 : 10;
      const hits = (o: { x: number; y: number; w: number; h: number }) => Math.abs(o.x - x) < (o.w + wMax) / 2 + 2 && yy - h < o.y && o.y - o.h < yy;
      for (let guard = 0; guard < 8; guard++) {
        const o = placed.find(hits);
        if (!o) break;
        yy = o.y - o.h - 1;
      }
      placed.push({ x, y: yy, w: wMax, h });
      const a = p * out;
      if (g.form) {
        g.form.setPosition(x, yy).setAlpha(a);
        g.name.setPosition(x, yy - 8).setAlpha(a);
      } else g.name.setPosition(x, yy).setAlpha(a);
    }
  }
}
