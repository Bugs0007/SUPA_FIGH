import Phaser from 'phaser';
import { Art } from '../art';
import { hexToNum, P } from '../art/palette';
import { VIEW_H, VIEW_W } from '../game/display';
import { formHpOf, heroDef, POWER_UP, ultCooldown } from '../sim/data/heroes';
import { PARTNER_ULT_CD } from '../sim/pokemon';
import { POKE_BALL, POKEMON_TIMING, pokemonStage } from '../sim/data/pokemon';
import { BOOST_COLORS, formFx } from '../art/heroArt';
import { weaponDef } from '../sim/data/weapons';
import { activeWeapon } from '../sim/fighter';
import { formLayers, formName, hasBankedLevels, powerUpReady, ultLevel } from '../sim/hero';

import { isHumanInput, type MatchScene } from '../scenes/MatchScene';

/** player panel width (fits an 8-letter name next to the hero ability label) */
const PANEL_W = 124;
/** panel slots on screen: P1 / P2 in the corners, 3 / 4 next to them */
const MAX_PANELS = 4;

/**
 * Bottom player panels: name, A / K / S ability chips with cooldown fill, form bars, HP, weapon + ammo, inventory.
 * One panel for every roster fighter (humans first, then bots, up to 4; never Naruto's shadow clones).
 * Shared by the HUD scene (normal matches) and the trailer overlay (recorded clip replays).
 */
export class PlayerPanels {
  /** world fighter index shown by each panel */
  readonly slots: number[];
  private texts: Phaser.GameObjects.BitmapText[][] = [];
  /** per panel: 12 slot icons */
  private icons: Phaser.GameObjects.Image[][] = [];
  private counts: Phaser.GameObjects.BitmapText[][] = [];
  /** per panel alpha this frame */
  private alpha: number[] = [];

  constructor(
    private scene: Phaser.Scene,
    private ms: MatchScene,
  ) {
    const ids = ms.players.map((p, i) => ({ p, i }));
    // humans first, then bots (stable inside each group)
    this.slots = [...ids.filter(({ p }) => isHumanInput(p.input)), ...ids.filter(({ p }) => !isHumanInput(p.input))].slice(0, MAX_PANELS).map(({ i }) => i);
    this.slots.forEach(() => {
      this.texts.push([
        scene.add.bitmapText(0, 0, 'pxo', ''),
        scene.add.bitmapText(0, 0, 'smo', ''),
        scene.add.bitmapText(0, 0, 'smo', ''),
        scene.add.bitmapText(0, 0, 'smo', ''),
        scene.add.bitmapText(0, 0, 'smo', '').setOrigin(1, 0),
        // ability chips: A (ability 1), K (ability 2), S (super)
        scene.add.bitmapText(0, 0, 'smo', 'A').setOrigin(0.5, 0),
        scene.add.bitmapText(0, 0, 'smo', 'K').setOrigin(0.5, 0),
        scene.add.bitmapText(0, 0, 'smo', 'S').setOrigin(0.5, 0),
        // P chip: the power-up charge (BLOCK + PUNCH), shown while a banked form level waits
        scene.add.bitmapText(0, 0, 'smo', 'P').setOrigin(0.5, 0),
      ]);
      this.icons.push(Array.from({ length: 12 }, () => scene.add.image(0, 0, 'weapons').setVisible(false)));
      this.counts.push(Array.from({ length: 12 }, () => scene.add.bitmapText(0, 0, 'smo', '').setOrigin(1, 1).setDepth(2)));
    });
  }

  /** Is any visible fighter (body or ghost) on screen inside this HUD rect? */
  private blocked(x: number, y: number, w: number, h: number): boolean {
    const v = this.ms.cameras.main.worldView;
    const sx = (wx: number) => ((wx - v.x) / v.width) * VIEW_W;
    const sy = (wy: number) => ((wy - v.y) / v.height) * VIEW_H;
    for (const f of this.ms.match.world.fighters) {
      if (f.gone) continue;
      const fx = f.alive || !f.ghost ? f.x : f.gx;
      const fy = f.alive || !f.ghost ? f.y : f.gy + 12;
      const l = sx(fx - 6);
      const r = sx(fx + 6);
      const t = sy(fy - 24);
      const b = sy(fy);
      if (r > x && l < x + w && b > y && t < y + h) return true;
    }
    return false;
  }

  /** Draw every panel into g (the caller clears g) and place the texts. */
  update(g: Phaser.GameObjects.Graphics): void {
    const ms = this.ms;
    const w = ms.match.world;
    this.slots.forEach((i, n) => {
      const p = ms.players[i];
      const f = w.fighters[i];
      if (!p || !f) return;
      const [nameT, weapT, ammoT, powT, abilT] = this.texts[n];
      const right = n % 2 === 1;
      const inner = n >= 2; // players 3/4 sit next to players 1/2
      const PW = PANEL_W;
      const px = right ? VIEW_W - PW - 6 - (inner ? PW + 6 : 0) : 8 + (inner ? PW + 6 : 0);
      const panelHeight = f.trainer ? 64 : 57;
      const py = VIEW_H - panelHeight;
      // a fighter behind the panel (camera at the map's bottom edge): fade it so nobody is hidden
      const a = this.blocked(px - 3, py - 3 - (f.alive && f.power ? 12 : 0), PW, 56) ? 0.3 : 1;
      this.alpha[n] = a;
      g.fillStyle(hexToNum(P.ink), 0.78 * a).fillRect(px - 3, py - 3, PW, panelHeight - 1);
      g.fillStyle(0x9bbde8, 0.25 * a).fillRect(px - 3, py - 3, PW, 1);
      g.fillStyle(0x000000, 0.3 * a).fillRect(px - 1, py + 52, PW - 2, 2);
      g.lineStyle(1, p.color, a).strokeRect(px - 3.5, py - 3.5, PW + 1, panelHeight);
      for (const t of this.texts[n]) t.setAlpha(a);
      for (const t of this.counts[n]) t.setAlpha(a);
      nameT.setText(p.label).setTint(p.color).setPosition(px, py);
      const barW0 = PW - 7;
      // hero abilities: three chips A / K / S (ability 1, ability 2 on the kick key, super = both).
      // Each fills as its cooldown recovers (Naruto's K chip waits until his clones are gone).
      const hero = f.alive ? heroDef(f.hero) : null;
      const chipTexts = [this.texts[n][5], this.texts[n][6], this.texts[n][7], this.texts[n][8]];
      abilT.setVisible(false);
      if (hero) {
        // the super chip shows once there is a form to fire it at (a banked one shows as the ultimate fires)
        const sup = ultLevel(f) > 0;

        const chips: { frac: number; on: boolean; col: number }[] = [
          { frac: 1 - Math.max(0, f.baseCd) / hero.base.cooldown, on: f.baseCd <= 0, col: hexToNum(P.orange) },
          // Shadow clones out: the chip stays lit (hold to dismiss) and the cooldown waits.
          f.cloneCount > 0
            ? { frac: 1, on: true, col: 0xa8e0ff }
            : { frac: 1 - Math.max(0, f.secondCd) / hero.second.cooldown, on: f.secondCd <= 0, col: hexToNum(P.yellow) },
          { frac: sup ? 1 - Math.max(0, f.specialCd) / ultCooldown(hero) : 0, on: sup && f.specialCd <= 0, col: hexToNum(P.red2) },
          // power-up: fills as the charge recovers, flashes when ready, empty (hidden) with no banked level above the shown form
          { frac: 1 - Math.max(0, f.puCd) / POWER_UP.charge, on: powerUpReady(f), col: hexToNum(P.green2) },
        ];
        if (f.trainer) {
          const t = f.trainer, partner = w.fighters[t.active];
          const ready = !!(partner?.alive && partner.pokemon?.species === t.species && partner.pokemon.move !== 'recall');
          [t.shotCd, t.dashCd, t.ultimateCd].forEach((cd, i) => {
            chips[i].frac = ready ? 1 - cd / [0.85, 1.2, PARTNER_ULT_CD][i] : 0;
            chips[i].on = ready && cd <= 0;
          });
        }
        const ch = hero.base.charges;
        if (ch) {
          // charged ability (Luffy's arm): the chip is split into one bar per charge; a spent one refills on its own
          const avail = ch.max - f.baseUsed;
          chips[0] = { frac: 0, on: avail > 0 && f.baseCd <= 0, col: hexToNum(P.orange) };
        }
        chips.forEach((c, k) => {
          if (k === 3 && !hasBankedLevels(f)) { chipTexts[3].setVisible(false); return; }
          const cx = px + PW - 8 - (3 - k) * 12;
          g.fillStyle(hexToNum(P.ink), a).fillRect(cx - 5, py - 1, 11, 10);
          g.fillStyle(0x2a2438, a).fillRect(cx - 4, py, 9, 8);
          if (k === 0 && ch) {
            const avail = ch.max - f.baseUsed;
            const segW = Math.floor(9 / ch.max);
            for (let s = 0; s < ch.max; s++) {
              const sf = s < avail ? 1 : s === avail ? 1 - Math.max(0, f.baseRecharge) / ch.recharge : 0;
              const hgt = Math.round(8 * Math.max(0, Math.min(1, sf)));
              g.fillStyle(c.col, a * (s < avail ? 1 : 0.55)).fillRect(cx - 4 + s * segW,py + 8 - hgt, segW - 1, hgt);
            }
          } else g.fillStyle(c.col, a * (c.on ? 1 : 0.55)).fillRect(cx - 4, py + 8 - Math.round(8 * Math.max(0, Math.min(1, c.frac))), 9, Math.round(8 * Math.max(0, Math.min(1, c.frac))));
          if (c.on && Math.floor(this.scene.time.now / 250) % 2 === 0 && k >= 2) g.lineStyle(1, 0xffffff, a).strokeRect(cx - 4.5, py - 0.5, 10, 9);
          chipTexts[k].setVisible(true).setPosition(cx, py + 1).setTint(c.on ? hexToNum(P.ink) : 0x8d95b0).setAlpha(a);
        });
      } else chipTexts.forEach((t) => t.setVisible(false));
      // form health: one thin bar per transformation level, stacked above the HP bar (D61)
      if (f.alive && f.power === 'hero') {
        const col = hexToNum(formFx(f.hero, f.powerLevel).aura[0]);
        const layers = formLayers(f);
        for (let k = 0; k < layers; k++) {
          const frac = Math.max(0, Math.min(1, (f.formHp - k * formHpOf(f.hero)) / formHpOf(f.hero)));
          const ly = py + 10 + (3 - k) * 3; // the first layer sits right above the HP bar
          g.fillStyle(0x3a3448, a).fillRect(px, ly, barW0, 2);
          g.fillStyle(col, a).fillRect(px, ly, Math.round(barW0 * frac), 2);
        }
      }
      // HP (full width) with boost timers underneath
      const hpFrac = Math.max(0, f.hp) / f.maxHp;
      const barW = PW - 7;
      g.fillStyle(0x3a3448, a).fillRect(px, py + 22, barW, 4);
      const hpCol = hpFrac > 0.6 ? P.green2 : hpFrac > 0.3 ? P.yellow : P.red2;
      g.fillStyle(hexToNum(f.burn > 0 && Math.floor(this.scene.time.now / 120) % 2 ? P.orange : hpCol), a).fillRect(px, py + 22, Math.round(barW * hpFrac), 4);
      g.fillStyle(0xffffff, 0.32 * a).fillRect(px, py + 22, Math.round(barW * hpFrac), 1);
      g.fillStyle(0x000000, 0.22 * a).fillRect(px, py + 25, Math.round(barW * hpFrac), 1);
      if (f.alive && f.speedBoost > 0) g.fillStyle(hexToNum(P.yellow), a).fillRect(px, py + 26, Math.round(barW * Math.min(1, f.speedBoost / 10)), 1);
      if (f.alive && f.strengthBoost > 0) g.fillStyle(hexToNum(P.red2), a).fillRect(px, py + 27, Math.round(barW * Math.min(1, f.strengthBoost / 12)), 1);
      const def = activeWeapon(f);
      const item = f.inv[f.active];
      const ballSelected = f.trainer && item?.id === POKE_BALL;
      const ghostText = f.ghost ? (f.ghostCd <= 0 ? 'GHOST: ATTACK = BOO!' : `GHOST: BOO IN ${Math.ceil(f.ghostCd)}`) : 'DEAD';
      const trainer = f.trainer;
      const member = trainer?.team.find(entry => entry.species === item?.pokemon);
      const species = item?.pokemon ?? trainer?.species;
      weapT.setText(f.alive ? ballSelected && species ? pokemonStage(species, member?.stage ?? trainer!.stage).name : def.name : ghostText)
        .setPosition(px, py + 29).setTint(f.alive ? 0xffffff : f.ghost ? 0xb0e0ff : 0x888888);
      const returningMove = trainer && w.fighters[trainer.active]?.pokemon?.move;
      const returning = returningMove === 'recall' || returningMove === 'ko';
      const ammo = ballSelected && trainer ? returning ? 'RETURNING'
        : member && member.slot === trainer.active ? 'OUT' : (member?.cooldown ?? trainer.cooldown) > 0 ? 'KO ' + Math.ceil(member?.cooldown ?? trainer.cooldown) + 'S' : 'READY'
        : item && (def.gun || def.throw) ? 'x' + item.ammo : item && def.gadget?.kind === 'jetpack' ? Math.ceil(item.ammo * 10) / 10 + 'S' : '';
      ammoT.setText(f.alive ? ammo : '').setPosition(px + PW - 8 - ammoT.width, py + 29).setTint(item && def.gun && item.ammo <= 3 ? hexToNum(P.red2) : 0xfff4a0);
      // transformation: form name + level pips + time left (above the panel)
      if (f.alive && f.power) {
        const isHero = f.power === 'hero';
        const col = hexToNum((isHero ? formFx(f.hero, ultLevel(f)).aura : BOOST_COLORS)[0]);
        const lvlMax = heroDef(f.hero)?.forms.length ?? 0;
        // a banked form (start form / orbs) waits for the ultimate: its pips show dim until it fires
        powT.setText(formName(f) || (isHero && f.formBank > 0 ? `FORM ${f.formBank}` : '')).setPosition(px, py - 13).setTint(col).setAlpha(f.powerLevel > 0 || !isHero ? 1 : 0.6).setVisible(true);
        g.fillStyle(hexToNum(P.ink), 0.75 * a).fillRect(px - 3, py - 15, PW, 11);
        if (isHero) for (let l = 0; l < lvlMax; l++) {
          const on = l < ultLevel(f);
          g.fillStyle(on ? col : 0x3a3448, on && l >= f.powerLevel ? 0.4 * a : a).fillRect(px + PW - 8 - (lvlMax - l) * 7, py - 12, 5, 5);
        }


        if (!isHero) g.fillStyle(col, a).fillRect(px - 3, py - 5, Math.round(PW * Math.max(0, f.powerTime / f.powerMax)), 1);
      } else powT.setVisible(false);
      this.icons[n].forEach(icon => icon.setVisible(false));
      this.counts[n].forEach(count => count.setText(''));
      const slots = f.trainer ? f.inv.flatMap((inv, index) => index === 0 || inv?.id === POKE_BALL ? [index] : []) : [0, 1, 2, 3, 4];
      const pitch = f.trainer ? Math.min(20, Math.floor((PW - 7) / slots.length)) : 20;
      const width = Math.min(18, pitch - 2);
      slots.forEach((slot, cell) => {
        const bx = px + cell * pitch, by = py + 38;
        const inv = f.inv[slot];
        const active = f.active === slot && f.alive;
        g.fillStyle(active ? 0x4a4060 : 0x241e32, a).fillRect(bx, by, width, 12);
        if (active) g.lineStyle(1, 0xffffff, a).strokeRect(bx - 0.5, by - 0.5, width + 1, 13);
        const icon = this.icons[n][cell], cnt = this.counts[n][cell];
        const wf = inv ? Art.weapon(inv.id) : undefined;
        if (inv?.id === POKE_BALL && f.alive) {
          const ink = a * (active ? 1 : 0.65), cx = bx + Math.floor(width / 2);
          const partner = trainer?.team.find(entry => entry.species === inv.pokemon);
          const out = partner && partner.slot === trainer?.active && !returning;
          g.fillStyle(0x171324, ink).fillRect(cx - 4, by + 2, 8, 8).fillRect(cx - 5, by + 4, 10, 4);
          g.fillStyle(0xd8464d, ink).fillRect(cx - 3, by + 3, 6, 2).fillRect(cx - 4, by + 5, 8, 1);
          g.fillStyle(0xe2e1e8, ink).fillRect(cx - 4, by + 7, 8, 1).fillRect(cx - 3, by + 8, 6, 1);
          g.fillStyle(0xfff7dd, ink).fillRect(cx - 1, by + 5, 2, 2);
          if (out) g.fillStyle(0x81e1ac, ink).fillRect(bx + width - 2, by + 1, 2, 2);
          if (partner) {
            const stored = w.fighters[partner.slot];
            const fraction = partner.cooldown > 0 ? 1 - partner.cooldown / POKEMON_TIMING.knockout
              : stored?.hp > 0 ? stored.hp / stored.maxHp : 1;
            g.fillStyle(partner.cooldown > 0 ? 0xc27678 : 0x81e1ac, ink).fillRect(bx + 1, by + 11, Math.round((width - 2) * fraction), 1);
          }
          if (active && trainer && trainer.attackHeld > 0) {
            const progress = Math.min(1, trainer.attackHeld / POKEMON_TIMING.holdToRecall);
            g.fillStyle(0xffa75a, ink).fillRect(bx + 1, by + 10, Math.ceil((width - 2) * progress), 1);
          }
          cnt.setText((inv.pokemon ?? trainer?.species ?? '').slice(0, 3).toUpperCase()).setOrigin(0.5, 1)
            .setPosition(bx + width / 2, by + 20).setTint(partner?.cooldown ? 0xc27678 : active ? 0xffffff : 0x9caec7);
        } else {
          if (wf && f.alive) {
            const k = Math.min(1, (width - 1) / wf.w, 11 / wf.h);
            icon.setVisible(true).setTexture(wf.key, wf.frame).setScale(k).setPosition(bx + width / 2, by + 6).setAlpha((active ? 1 : 0.7) * a);
          }
          const idef = inv ? weaponDef(inv.id) : null;
          cnt.setText(inv && f.alive && idef?.throw ? String(inv.ammo) : '').setOrigin(1, 1).setPosition(bx + width, by + 13);
        }
      });
    });
  }
}
