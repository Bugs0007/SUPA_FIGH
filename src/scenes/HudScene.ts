import Phaser from 'phaser';
import { textWidth } from '../art/font';
import { hexToNum, P } from '../art/palette';
import { VIEW_H, VIEW_W } from '../game/display';
import { weaponLabel } from '../render/Juice';
import { teamKey } from '../sim/combat';
import { computeAwards } from '../sim/awards';
import { hint, HintBar, listMouse, panel, rowBar } from './kit';
import { COOP, GUN_LADDER, JUGGERNAUT, KOTH_TARGET, MODE_NAMES } from '../sim/match';
import { brawlPoints, brawlPointScale } from '../sim/data/brawl';
import { MODIFIER_BY_ID } from '../sim/data/modifiers';
import { heroDef } from '../sim/data/heroes';
import { audio } from '../audio/AudioManager';
import { padMenu } from '../input/gamepad';
import { menu } from '../input/menu';
import type { MatchScene } from './MatchScene';
import { PlayerPanels } from '../render/PlayerPanels';
import { MatchIntro } from '../render/MatchIntro';

interface FeedLine {
  objs: Phaser.GameObjects.BitmapText[];
  life: number;
}

const PAUSE_ITEMS = [
  { label: 'RESUME', action: 'resume' },
  { label: 'RESTART MATCH', action: 'restart' },
  { label: 'SETTINGS', action: 'settings' },
  { label: 'CONTROLS', action: 'controls' },
  { label: 'QUIT TO TITLE', action: 'quit' },
  { label: 'REC CLIPS', action: 'record' },
] as const;

/** LAN matches can't be restarted from one device: the pause menu drops that entry and 'quit' leaves the room. */
function pauseList(net: boolean, rec: boolean | null): readonly { label: string; action: (typeof PAUSE_ITEMS)[number]['action'] }[] {
  // the REC CLIPS entry exists only while the dev clip recorder is loaded (rec = null otherwise, and in LAN matches)
  const items = PAUSE_ITEMS.filter((i) => i.action !== 'record' || rec !== null).map((i) => (i.action === 'record' ? { ...i, label: `REC CLIPS: ${rec ? 'ON' : 'OFF'}` } : i));
  return net ? items.filter((i) => i.action !== 'restart').map((i) => (i.action === 'quit' ? { ...i, label: 'LEAVE GAME' } : i)) : items;
}

/** Uncredited deaths: by weapon id first, then by hit kind. */
const ENV_DEATHS: Record<string, string> = {
  water: 'DROWNED',
  fall: 'FELL',
  crusher: 'GOT CRUSHED',
  laser: 'GOT LASERED',
  tunnel: 'HIT A TUNNEL',
  minecart: 'GOT RUN OVER',
  hook: 'GOT HOOKED',
  girder: 'GOT GIRDERED',
  chandelier: 'GOT CHANDELIERED',
  fissure: 'GOT ERUPTED',
  cannon: 'GOT CANNONED',
  explosion: 'BLEW UP',
  fire: 'BURNED',
  drain: 'RAN OUT OF TIME',
  splat: 'SPLATTERED',
  barrel: 'BLEW UP',
  tnt: 'BLEW UP',
  gas: 'BLEW UP',
};

/** Big announcer lines for kills by the map / props (any credit). */
const PROP_QUIPS: Record<string, string> = {
  chandelier: "CHANDELIER'D!",
  barrel: 'KABOOM!',
  tnt: 'KABOOM!',
  gas: 'KABOOM!',
  crusher: 'FLATTENED!',
  minecart: 'ROADKILL!',
  tunnel: 'TUNNEL VISION!',
  laser: 'LASER SURGERY!',
  hook: 'OFF THE HOOK!',
  girder: 'STEEL TOE!',
  crate: 'SPECIAL DELIVERY!',
  fissure: 'ERUPTION!',
  cannon: 'BROADSIDE!',
};

const KILL_QUIPS: Record<string, string> = {
  fall: 'YEETED!',
  water: 'SLEEPS WITH THE FISHES',
  splat: 'SPLATTERED!',
  bodyslam: 'HUMAN BOWLING!',
  throw: 'BONK!',
  drain: 'OUTLASTED!',
  explosion: 'BLOWN TO BITS!',
  fire: 'ROASTED!',
};

/** Screen-space overlay: scores, banners, kill feed, player panels, off-screen arrows, pause. */
export class HudScene extends Phaser.Scene {
  private ms!: MatchScene;
  private gfx!: Phaser.GameObjects.Graphics;
  private feed: FeedLine[] = [];
  private banner!: Phaser.GameObjects.BitmapText;
  private bannerSub!: Phaser.GameObjects.BitmapText;
  private bannerTime = 0;
  private intro: MatchIntro | null = null;
  private announce!: Phaser.GameObjects.BitmapText;
  private announceTime = 0;
  private roundText!: Phaser.GameObjects.BitmapText;
  private scoreTexts: Phaser.GameObjects.BitmapText[] = [];
  private dmScores: Phaser.GameObjects.BitmapText[] = [];
  private panels!: PlayerPanels;
  private arrows: Phaser.GameObjects.Image[] = [];
  private pauseText!: Phaser.GameObjects.BitmapText;
  private pauseSub!: Phaser.GameObjects.BitmapText;
  private pauseItems: Phaser.GameObjects.BitmapText[] = [];
  private pauseStats: Phaser.GameObjects.BitmapText[][] = [];
  private pauseStatsNote!: Phaser.GameObjects.BitmapText;
  private pauseDim!: Phaser.GameObjects.Rectangle;
  private pauseIdx = 0;
  private pauseGfx!: Phaser.GameObjects.Graphics;
  private pauseBar!: HintBar;
  /** mouse rows of the pause menu (shown only while it is open) */
  private pauseZones: Phaser.GameObjects.Zone[] = [];
  private wasPaused = false;
  private debugText!: Phaser.GameObjects.BitmapText;
  private netText!: Phaser.GameObjects.BitmapText;
  private pingText!: Phaser.GameObjects.BitmapText;

  constructor() {
    super('hud');
  }

  create(): void {
    // The scene instance survives restarts: drop every reference to the previous run's objects
    // (they're destroyed, and touching a destroyed BitmapText crashes on its null font data).
    this.feed = [];
    this.scoreTexts = [];
    this.dmScores = [];
    this.arrows = [];
    this.awardObjs = [];
    this.card = null;
    this.cardTime = 0;
    this.bannerTime = 0;
    this.announceTime = 0;
    this.pauseIdx = 0;
    this.pauseStats = [];
    this.wasPaused = false;
    this.ms = this.scene.get("match") as unknown as MatchScene;
    this.applyZoom((this.registry.get('scale') as number) ?? 1);
    this.game.events.on('rescale', this.applyZoom, this);
    this.events.once('shutdown', () => this.game.events.off('rescale', this.applyZoom, this));

    this.gfx = this.add.graphics();
    this.roundText = this.add.bitmapText(VIEW_W / 2, 4, 'smo', '').setOrigin(0.5, 0);
    this.banner = this.add.bitmapText(VIEW_W / 2, 118, 'pxo', '').setOrigin(0.5).setScale(3).setDepth(10);
    this.bannerSub = this.add.bitmapText(VIEW_W / 2, 146, 'pxo', '').setOrigin(0.5).setDepth(10);
    this.announce = this.add.bitmapText(VIEW_W / 2, 72, 'pxo', '').setOrigin(0.5).setScale(2).setDepth(10);
    this.pauseText = this.add.bitmapText(VIEW_W / 2, 35, 'pxo', 'PAUSED / MATCH STATS').setOrigin(0.5).setScale(2).setDepth(20).setVisible(false);
    this.pauseSub = this.add
      .bitmapText(VIEW_W / 2, 300, 'sm', 'F1: HITBOXES   F2: SIM SPEED   F3: FRAME STEP')
      .setOrigin(0.5)
      .setDepth(20)
      .setVisible(false)
      .setTint(0x8d95b0);
    this.pauseDim = this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x000000, 0.6).setOrigin(0, 0).setDepth(15).setVisible(false);
    this.pauseGfx = this.add.graphics().setDepth(18);
    this.pauseBar = new HintBar(this, VIEW_H - 15, 40);
    this.pauseBar.set([hint.move('SELECT', 'ud'), hint.ok('OK'), hint.key('RESUME', ['ESC'], [9, 1], ['II'])]);
    this.pauseBar.setVisible(false);
    this.pauseZones = listMouse(this, PAUSE_ITEMS.map((_, i) => ({ x: 482, y: 84 + i * 24, w: 144, h: 24 })), (i) => { this.pauseIdx = i; }, () => false, 21);
    this.pauseItems = PAUSE_ITEMS.map((it, i) => this.add.bitmapText(554, 96 + i * 24, 'pxo', it.label).setOrigin(0.5).setDepth(20).setVisible(false));
    this.pauseStatsNote=this.add.bitmapText(18,280,'sm','').setDepth(20).setTint(0xa5b7d2).setVisible(false);
    this.debugText = this.add.bitmapText(4, 4, 'smo', '').setDepth(20);
    this.netText = this.add.bitmapText(VIEW_W / 2, 34, 'smo', '').setOrigin(0.5, 0).setDepth(25);
    this.pingText = this.add.bitmapText(VIEW_W - 6, 3, 'smo', '').setOrigin(1, 0).setDepth(25).setTint(0x8d95b0);
    this.modLabel = this.add.bitmapText(VIEW_W / 2, 21, 'sm', '').setOrigin(0.5, 0).setTint(0xb090e0);
    this.replayText = this.add.bitmapText(24, 7, 'pxo', 'INSTANT REPLAY').setDepth(30).setVisible(false);
    this.replaySub = this.add.bitmapText(VIEW_W - 8, VIEW_H - 14, 'sm', 'ANY BUTTON: SKIP').setOrigin(1, 0).setDepth(30).setVisible(false).setTint(0xc3c9dc);

    this.panels = new PlayerPanels(this, this.ms);
    this.roundBanner(1);
    this.intro = new MatchIntro(this, this.ms);
  }

  private applyZoom(k: number): void {
    this.cameras.main.setZoom(k);
    this.cameras.main.centerOn(VIEW_W / 2, VIEW_H / 2);
  }

  // ---- chaos card
  private card: Phaser.GameObjects.Container | null = null;
  private cardTime = 0;
  private modLabel!: Phaser.GameObjects.BitmapText;
  private replayText!: Phaser.GameObjects.BitmapText;
  private replaySub!: Phaser.GameObjects.BitmapText;

  private showCard(id: string): void {
    const def = MODIFIER_BY_ID[id];
    if (!def) return;
    this.card?.destroy();
    const c = this.add.container(VIEW_W / 2, 196).setDepth(12);
    const g = this.add.graphics();
    g.fillStyle(hexToNum(P.ink), 0.95).fillRect(-90, -32, 180, 64);
    g.lineStyle(2, hexToNum(P.purple1), 1).strokeRect(-89, -31, 178, 62);
    g.fillStyle(hexToNum(P.purple0), 1).fillRect(-86, -28, 172, 12);
    c.add(g);
    c.add(this.add.bitmapText(0, -26, 'sm', 'CHAOS CARD').setOrigin(0.5, 0).setTint(0xfff4a0));
    c.add(this.add.bitmapText(0, -8, 'pxo', def.name).setOrigin(0.5, 0).setTint(0xffffff));
    c.add(this.add.bitmapText(0, 12, 'sm', def.desc).setOrigin(0.5, 0).setTint(0xc3c9dc));
    c.setScale(0, 1);
    this.tweens.add({ targets: c, scaleX: 1, duration: 260, ease: 'Back.out', delay: 900 });
    this.card = c;
    this.cardTime = 3.6;
  }

  // ---- awards
  private awardObjs: Phaser.GameObjects.GameObject[] = [];

  private showAwards(): void {
    for (const o of this.awardObjs) o.destroy();
    this.awardObjs = [];
    const awards = computeAwards(this.ms.match.stats);
    if (!awards.length) return;
    const top = 168;
    const g = this.add.graphics().setDepth(11);
    g.fillStyle(hexToNum(P.ink), 0.85).fillRect(VIEW_W / 2 - 150, top - 8, 300, 16 + awards.length * 18);
    this.awardObjs.push(g);
    awards.forEach((a, i) => {
      const who = this.nameOf(a.fighter);
      const y = top + i * 18;
      const t1 = this.add.bitmapText(VIEW_W / 2 - 140, y, 'pxo', a.title).setTint(0xf8c840).setDepth(12).setAlpha(0);
      const t2 = this.add.bitmapText(VIEW_W / 2 + 20, y, 'pxo', who.name).setTint(who.color).setDepth(12).setAlpha(0);
      const t3 = this.add.bitmapText(VIEW_W / 2 + 60, y + 2, 'sm', a.detail).setTint(0xc3c9dc).setDepth(12).setAlpha(0);
      this.tweens.add({ targets: [t1, t2, t3], alpha: 1, duration: 200, delay: 2600 + i * 450 });
      this.awardObjs.push(t1, t2, t3);
    });
  }

  private roundBanner(round: number): void {
    for (const o of this.awardObjs) o.destroy();
    this.awardObjs = [];
    const m = this.ms.match;
    const t = m.cfg.timeLimit ?? 180;
    const clock = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    const subs: Record<string, string> = {
      deathmatch: `MOST KILLS IN ${clock} WINS`,
      koth: 'STAND ON THE HILL. ALONE.',
      juggernaut: 'KILL THE JUGGERNAUT. BECOME THE JUGGERNAUT.',
      gungame: 'EVERY KILL UPGRADES YOUR GUN. KNIFE KILL WINS.',
      coop: 'SURVIVE THE WAVES. HOLD INTERACT OVER A FRIEND TO REVIVE.',
    };
    if (m.cfg.mode === 'brawl') this.showBanner('ROUND ' + round, 'PLACEMENT POINTS: '+brawlPointScale(m.teamCount).join(' / '), 0xffffff, 1.2);
    else this.showBanner(MODE_NAMES[m.cfg.mode], subs[m.cfg.mode], 0xffffff, 2);
  }

  private showBanner(text: string, sub: string, color: number, time: number): void {
    this.banner.setText(text).setTint(color);
    this.bannerSub.setText(sub).setTint(0xffffff);
    this.bannerTime = time;
  }

  private showAnnounce(text: string, color: number): void {
    this.announce.setText(text).setTint(color).setScale(3);
    this.announceTime = 1.4;
  }

  private nameOf(id: number): { name: string; color: number } {
    const p = this.ms.players[id];
    return p ? { name: p.label, color: p.color } : { name: '???', color: 0xffffff };
  }

  private teamName(team: number | null): { name: string; color: number } {
    if (team === null) return { name: 'NOBODY', color: 0xaaaaaa };
    const members = this.ms.match.membersOf(team);
    if (members.length === 1) return this.nameOf(members[0]);
    const TEAM_LABELS = ['', 'RED TEAM', 'BLUE TEAM', 'GREEN TEAM', 'GOLD TEAM'];
    return { name: TEAM_LABELS[team] ?? 'TEAM', color: this.nameOf(members[0]).color };
  }

  private pushFeed(killer: number, victim: number, weapon: string, cause: string, env: boolean): void {
    const v = this.nameOf(victim);
    const parts: { text: string; color: number }[] = [];
    if (killer < 0) {
      parts.push({ text: v.name, color: v.color }, { text: ENV_DEATHS[weapon] ?? ENV_DEATHS[cause] ?? 'FELL', color: 0xaaaaaa });
    } else if (killer === victim) {
      parts.push({ text: v.name, color: v.color }, { text: 'SELF-DESTRUCTED', color: 0xaaaaaa });
    } else {
      const k = this.nameOf(killer);
      const how = env ? (KILL_QUIPS[cause] ?? weaponLabel(weapon)) : weaponLabel(weapon);
      parts.push({ text: k.name, color: k.color }, { text: how, color: 0xd0d0d0 }, { text: v.name, color: v.color });
    }
    const objs = parts.map((p) => this.add.bitmapText(0, 0, 'smo', p.text).setTint(p.color).setOrigin(0, 0));
    this.feed.unshift({ objs, life: 5 });
    while (this.feed.length > 6) this.feed.pop()!.objs.forEach((o) => o.destroy());
  }

  override update(_t: number, deltaMs: number): void {
    const dt = deltaMs / 1000;
    const ms = this.ms;
    if (!ms || !ms.match) return;
    const m = ms.match;
    const w = m.world;

    // ---- events
    for (const e of ms.ui) {
      if (e.t === 'kill') {
        this.pushFeed(e.killer, e.victim, e.weapon, e.cause, e.env);
        if (PROP_QUIPS[e.weapon] && e.killer !== e.victim) this.showAnnounce(PROP_QUIPS[e.weapon], 0xfff4a0);
        else if (e.killer >= 0 && e.killer !== e.victim && e.env && KILL_QUIPS[e.cause]) this.showAnnounce(KILL_QUIPS[e.cause], 0xfff4a0);
        else if (e.killer === e.victim) this.showAnnounce('SELF-DESTRUCTED', 0xaaaaaa);
      }
    }
    ms.ui.length = 0;
    for (const e of ms.matchEvents) {
      if (e.t === 'roundStart') this.roundBanner(e.round);
      else if (e.t === 'juggernaut') this.showAnnounce(`${this.nameOf(e.f).name} IS THE JUGGERNAUT!`, 0xea4a4a);
      else if (e.t === 'gunLevel' && e.up && e.level === GUN_LADDER.length - 1) this.showAnnounce(`${this.nameOf(e.f).name} HAS THE KNIFE!`, 0xf8c840);
      else if (e.t === 'gunLevel' && !e.up) this.showAnnounce(`${this.nameOf(e.f).name} GOT HUMILIATED`, 0xaaaaaa);
      else if (e.t === 'wave') this.showBanner(e.boss ? 'BOSS WAVE' : 'WAVE ' + e.wave, e.boss ? 'BIG ONE INCOMING' : 'HERE THEY COME', e.boss ? 0xea4a4a : 0xffffff, 1.6);
      else if (e.t === 'waveCleared') this.showAnnounce('WAVE CLEARED!', 0x5ac85a);
      else if (e.t === 'revive') this.showAnnounce(`${this.nameOf(e.by).name} REVIVED ${this.nameOf(e.f).name}!`, 0x5ac85a);
      else if (e.t === 'hill' && e.team !== null) this.showAnnounce(`${this.teamName(e.team).name} HOLDS THE HILL`, 0x5ac85a);
      else if (e.t === 'bounty') this.showAnnounce(`${this.nameOf(e.by).name} CLAIMS THE BOUNTY!`, 0xf8c840);
      else if (e.t === 'modifier') this.showCard(e.id);
      else if (e.t === 'suddenDeath') this.showAnnounce(e.level >= 2 ? 'NO MERCY!' : 'SUDDEN DEATH!', 0xea4a4a);
      else if (e.t === 'overtime') this.showBanner('OVERTIME', 'NEXT KILL WINS', 0xf8c840, 2);
      else if (e.t === 'roundEnd') {
        const tn = this.teamName(e.winnerTeam);
        this.showBanner(e.winnerTeam === null ? 'DRAW' : tn.name + ' WINS', e.winnerTeam === null ? (ms.match.teamCount <= 2 ? 'BOTH DOWN / NO POINTS' : 'TIED PLACES SHARE THE POINTS') : `THE ROUND / +${brawlPoints(ms.match.teamCount,1)} PTS`, tn.color, 2.4);

      } else if (e.t === 'matchEnd') {
        const tn = this.teamName(e.winnerTeam);
        this.showBanner(tn.name + ' WINS!', ms.match.cfg.mode==='brawl'?`${ms.match.scores.get(e.winnerTeam)??0} POINTS / CHAMPION`:'BRAWLKAI CHAMPION', tn.color, 2.5);
        this.showAwards();
      } else if (e.t === 'multiKill') {
        const words = ['', '', 'DOUBLE KILL!', 'TRIPLE KILL!', 'MULTI KILL!', 'RAMPAGE!!'];
        this.showAnnounce(words[Math.min(5, e.count)], 0xf07a2a);
      }
    }
    ms.matchEvents.length = 0;


    // ---- chaos card & label

    if (this.card) {
      this.cardTime -= dt;
      if (this.cardTime <= 0) {
        this.card.destroy();
        this.card = null;
      } else if (this.cardTime < 0.4) this.card.setAlpha(this.cardTime / 0.4);
    }
    const mods = m.roundModifiers.map((id) => MODIFIER_BY_ID[id]?.name ?? id);
    this.modLabel.setText(mods.length ? 'CHAOS: ' + mods.join(' + ') : '');

    // ---- banner & announcer
    this.bannerTime -= dt;
    this.intro?.update();
    const bAlpha = this.intro?.active ? 0 : Math.max(0, Math.min(1, this.bannerTime * 3));
    this.banner.setAlpha(bAlpha);
    this.bannerSub.setAlpha(bAlpha);
    this.announceTime -= dt;
    if (this.announceTime > 0) {
      const s = this.announce.scale;
      this.announce.setScale(Math.max(2, s - dt * 12)).setAlpha(Math.min(1, this.announceTime * 3));
    } else this.announce.setAlpha(0);

    // ---- scoreboard
    const dm = m.cfg.mode !== 'brawl';
    if (m.cfg.mode === 'coop') {
      this.roundText.setText(`CO-OP SURVIVAL  -  WAVE ${m.wave}/${COOP.victoryWave}  -  LIVES ${m.lives}`).setTint(m.lives === 0 ? 0xea4a4a : 0xffffff);
    } else if (dm) {
      const tl = Math.ceil(m.timeLeft);
      const clock = `${Math.floor(tl / 60)}:${String(tl % 60).padStart(2, '0')}`;
      const goal = m.cfg.mode === 'koth' ? `  -  FIRST TO ${m.cfg.target ?? KOTH_TARGET}` : m.cfg.mode === 'juggernaut' ? `  -  FIRST TO ${m.cfg.target ?? JUGGERNAUT.target}` : '';
      this.roundText.setText(m.overtime ? `${MODE_NAMES[m.cfg.mode]}  -  OVERTIME` : `${MODE_NAMES[m.cfg.mode]}  -  ${clock}${goal}`).setTint(tl <= 10 && m.phase === 'fight' ? 0xea4a4a : 0xffffff);
    } else {
      const sd = ms.match.world.suddenDeath > 0 ? '  -  SUDDEN DEATH' : '';
      this.roundText.setText(`${m.cfg.roundsToWin>0&&m.round>m.cfg.roundsToWin?'TIEBREAK ':''}ROUND ${m.round}${m.cfg.roundsToWin===0?'  -  UNLIMITED':` / ${m.cfg.roundsToWin}`}  -  POINTS${sd}`).setTint(sd ? 0xea4a4a : 0xffffff);
    }
    const teams: number[] = [];
    m.cfg.fighters.forEach((f, i) => {
      const t = teamKey({ id: i, team: f.team });
      if (!teams.includes(t)) teams.push(t);
    });
    const g = this.gfx;
    g.clear();
    while (this.scoreTexts.length < teams.length) this.scoreTexts.push(this.add.bitmapText(0, 0, 'smo', ''));
    const entryW = (t: number) => textWidth(this.teamName(t).name, 'smo') + 4 + (m.cfg.mode==='gungame'?24:Math.max(14,textWidth(String(m.scores.get(t)??0),'smo')));
    const shown = teams.slice(0, 10);
    const total = shown.reduce((s, t) => s + entryW(t) + 10, -10);
    let x = Math.round(VIEW_W / 2 - total / 2);
    shown.forEach((t, i) => {
      const tn = this.teamName(t);
      const txt = this.scoreTexts[i].setText(tn.name).setTint(tn.color).setPosition(x, 12).setVisible(true);
      const score = m.scores.get(t) ?? 0;
      let px = x + txt.width + 3;
      {
        while (this.dmScores.length <= i) this.dmScores.push(this.add.bitmapText(0, 0, 'smo', ''));
        const label = m.cfg.mode === 'gungame' ? `${Math.min(score + 1, GUN_LADDER.length)}/${GUN_LADDER.length}` : String(score);
        this.dmScores[i].setText(label).setPosition(px, 12).setVisible(true).setTint(m.cfg.mode === 'koth' && m.hillTeam === t ? 0x5ac85a : 0xfff4a0);
      }
      x += entryW(t) + 10;
    });
    for (let i = shown.length; i < this.scoreTexts.length; i++) this.scoreTexts[i].setVisible(false);
    for (let i = shown.length; i < this.dmScores.length; i++) this.dmScores[i].setVisible(false);

    // ---- kill feed
    let fy = 26;
    for (let i = this.feed.length - 1; i >= 0; i--) {
      const line = this.feed[i];
      line.life -= dt;
      if (line.life <= 0) {
        line.objs.forEach((o) => o.destroy());
        this.feed.splice(i, 1);
      }
    }
    for (const line of this.feed) {
      const width = line.objs.reduce((s, o) => s + o.width + 4, -4);
      let lx = VIEW_W - 6 - width;
      for (const o of line.objs) {
        o.setPosition(lx, fy).setAlpha(Math.min(1, line.life * 2));
        lx += o.width + 4;
      }
      fy += 9;
    }

    // ---- player panels (shared with the trailer overlay)
    this.panels.update(g);

    // ---- instant replay: letterbox + label
    if (ms.replay) {
      g.fillStyle(0x000000, 1).fillRect(0, 0, VIEW_W, 22).fillRect(0, VIEW_H - 22, VIEW_W, 22);
      if (Math.floor(this.time.now / 400) % 2 === 0) g.fillStyle(0xea4a4a, 1).fillCircle(14, 11, 4);
    }
    this.replayText.setVisible(!!ms.replay);
    this.roundText.setVisible(!ms.replay);
    this.modLabel.setVisible(!ms.replay);
    for (const t of this.scoreTexts) if (ms.replay) t.setVisible(false);
    for (const t of this.dmScores) if (ms.replay) t.setVisible(false);
    this.replaySub.setVisible(!!ms.replay && ms.replay.ready);

    // ---- bullet time tint
    if (w.bulletTime > 0) {
      const a = Math.min(1, w.bulletTime * 2, (5 - w.bulletTime) * 4) * 0.12;
      g.fillStyle(0x4a8af0, a).fillRect(0, 0, VIEW_W, VIEW_H);
    }

    // ---- off-screen arrows
    const cam = ms.cameras.main;
    const wv = cam.worldView;
    let ai = 0;
    for (let i = 0; i < w.fighters.length; i++) {
      const f = w.fighters[i];
      if (!f.alive || f.gone || f.master >= 0) continue; // (no arrows for shadow clones)
      const cy = f.y - 12;
      if (f.x >= wv.x && f.x <= wv.right && cy >= wv.y && cy <= wv.bottom) continue;
      const sx = ((f.x - wv.x) / wv.width) * VIEW_W;
      const sy = ((cy - wv.y) / wv.height) * VIEW_H;
      const ax = Math.max(8, Math.min(VIEW_W - 8, sx));
      const ay = Math.max(24, Math.min(VIEW_H - 8, sy));
      if (!this.arrows[ai]) this.arrows[ai] = this.add.image(0, 0, 'fx', 'arrow');
      this.arrows[ai]
        .setVisible(true)
        .setPosition(ax, ay)
        .setRotation(Math.atan2(sy - ay, sx - ax) + Math.PI / 2)
        .setTint(ms.players[i]?.color ?? 0xffffff);
      ai++;
    }
    for (; ai < this.arrows.length; ai++) this.arrows[ai].setVisible(false);

    // ---- pause & debug
    const showPause = ms.paused && !ms.overlayOpen;
    this.pauseDim.setVisible(ms.paused);
    this.pauseText.setVisible(showPause);
    this.pauseSub.setVisible(showPause);
    if (showPause && !this.wasPaused) this.pauseIdx = 0;
    else if (showPause) {
      // (input ignored on the frame the menu opens: START both pauses and confirms)
      const items = pauseList(!!ms.net, this.recState(ms));
      if (menu.up()) {
        this.pauseIdx = (this.pauseIdx - 1 + items.length) % items.length;
        audio.play('uiMove');
      }
      if (menu.down()) {
        this.pauseIdx = (this.pauseIdx + 1) % items.length;
        audio.play('uiMove');
      }
      if (menu.confirm()) ms.pauseAction(items[this.pauseIdx].action);
      else if (padMenu.justPressed(1)) ms.pauseAction('resume'); // B / Circle
    }
    this.wasPaused = ms.paused;
    const net = ms.net;
    this.netText.setText(ms.netNotice).setTint(0xff7a6a).setVisible(!!ms.netNotice && !ms.replay);
    this.pingText.setText(net && net.client.rtt >= 0 ? `PING ${Math.round(net.client.rtt)}` : '');
    const pg = this.pauseGfx.clear();
    if (showPause) {
      const shown = pauseList(!!ms.net, this.recState(ms));
      panel(pg, 12, 62, 456, 208, hexToNum(P.purple1), true);
      panel(pg, 478, 70, 152, 14 + shown.length * 24 + 6, hexToNum(P.purple1), true);
      rowBar(pg, 482, 92 + this.pauseIdx * 24, 144, 20, Math.floor(this.time.now / 330) % 2 === 0);
      this.pauseBar.setVisible(true);
      this.pauseBar.update();
    } else this.pauseBar.setVisible(false);
    const nShown = showPause ? pauseList(!!ms.net, this.recState(ms)).length : 0;
    this.pauseZones.forEach((z, i) => z.setVisible(i < nShown));
    const listed = pauseList(!!ms.net, this.recState(ms));
    this.pauseItems.forEach((t, i) => t.setVisible(showPause && i < listed.length).setText(listed[i]?.label ?? '').setTint(i === this.pauseIdx ? 0xffffff : 0x8d95b0));
    this.updatePauseStats(showPause);
    if (ms.wr?.debug) {
      const alive = w.fighters.filter((f) => f.alive).length;
      this.debugText.setText(`FPS ${Math.round(this.game.loop.actualFps)}  SPEED ${ms.speed}X  TICK ${w.tick}  ALIVE ${alive}  BULLETS ${w.bullets.filter((b) => b.active).length}`);
    } else this.debugText.setText('');
  }

  /** dev clip recorder: is it armed (null = not available, so the pause menu has no entry for it) */
  private recState(ms: MatchScene): boolean | null {
    const c = ms.clipControl;
    return c ? c.recording!().armed : null;
  }

  private updatePauseStats(show: boolean): void {
    this.pauseStatsNote.setVisible(show);
    if(!show){for(const row of this.pauseStats)for(const cell of row)cell.setVisible(false);return;}
    const m=this.ms.match,w=m.world;
    const players=m.cfg.fighters.map((_,id)=>({id,team:teamKey(w.fighters[id]),stats:m.stats[id]}));
    players.sort((a,b)=>(m.scores.get(b.team)??0)-(m.scores.get(a.team)??0)||b.stats.damage-a.stats.damage||a.id-b.id);
    const rows=[['#','PLAYER','HERO','PTS','K','D','DMG','W','LAST','HP']];
    for(const p of players){
      const f=w.fighters[p.id],score=m.scores.get(p.team)??0;
      const rank=1+new Set(players.filter(other=>(m.scores.get(other.team)??0)>score).map(other=>other.team)).size;
      const last=m.roundPlacements.find(result=>result.team===p.team);
      rows.push([String(rank),this.nameOf(p.id).name.slice(0,11),`${heroDef(f.hero)?.name??'FIGHTER'}${f.powerLevel>0?' '+f.powerLevel:''}`,String(score),String(p.stats.kills),String(p.stats.deaths),String(Math.round(p.stats.damage)),String(p.stats.roundsWon),last?`${last.place}/+${last.points}`:'-',f.alive?`${Math.ceil(f.hp)}${f.formHp>0?'+'+Math.ceil(f.formHp):''}`:'OUT']);
    }
    const columns=[24,40,122,208,237,262,303,330,382,454];
    rows.forEach((row,i)=>{
      if(!this.pauseStats[i])this.pauseStats[i]=columns.map((x,j)=>this.add.bitmapText(x,74+i*18,'sm','').setOrigin(j===1||j===2?0:1,0).setDepth(20));
      row.forEach((value,j)=>this.pauseStats[i][j].setText(value.toUpperCase()).setVisible(true).setTint(i===0?0xffe08a:j===1?this.nameOf(players[i-1].id).color:0xffffff));
    });
    for(let i=rows.length;i<this.pauseStats.length;i++)for(const cell of this.pauseStats[i])cell.setVisible(false);
    this.pauseStatsNote.setText(m.cfg.mode==='brawl'?'LAST = PLACE/+POINTS   HP = HEALTH+FORM\nPOINTS BY PLACE: '+brawlPointScale(m.teamCount).join(' '):'K = KILLS   D = DEATHS   W = ROUND WINS\nHP = HEALTH+FORM');
  }
}
