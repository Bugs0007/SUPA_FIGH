import Phaser from 'phaser';
import { BotController } from '../ai/bot';
import { DIFFICULTIES, type Difficulty } from '../ai/botData';
import { PLAYER_PRESETS, randomAppearance, type Appearance } from '../art/appearance';
import { heroLook } from '../art/heroArt';
import { HEROES } from '../sim/data/heroes';
import { hexToNum, TEAM_COLORS } from '../art/palette';
import { audio } from '../audio/AudioManager';
import { music } from '../audio/music';
import { isTouchDevice } from '../game/display';
import { settings } from '../game/settings';
import { load } from '../game/storage';
import { profiles } from '../game/profiles';
import { MAP_LIST } from '../sim/map/maps';
import { keyboardBinds } from '../input/bindings';
import { KeyboardController, MergedController, type Controller } from '../input/controllers';
import { GamepadController } from '../input/gamepad';
import { keyboard } from '../input/keyboard';
import { CameraDirector } from '../render/CameraDirector';
import { PowerOrbMarkers } from '../render/PowerOrbMarkers';
import { Juice, type UiEvent } from '../render/Juice';
import { WorldRenderer, type FighterLook } from '../render/WorldRenderer';
import { DT } from '../sim/constants';
import type { FighterSpawn } from '../sim/fighter';
import type { RemoteSim } from '../net/remoteSim';
import type { NetClient } from '../net/client';
import { emptyIntent, type Intent } from '../sim/intent';
import { COOP, Match, type MatchConfig, type MatchEvent } from '../sim/match';
import type { World } from '../sim/world';
import { ReplayPlayer, type RoundRecording } from '../sim/replay';
import { ReplayFocus } from '../render/ReplayFocus';
import { padMenu } from '../input/gamepad';
import { TrailerRig, trailerEnabled } from '../trailer/rig';
import { freeShot, shotById, type ShotSpec } from '../trailer/shots';
// type-only: the dev clip recorder is loaded by a dynamic import in main.ts and never bundled in production
import type { DevHooks } from '../dev/clipRecorder';
import { track } from '../online/telemetry';

export interface PlayerSetup {
  spawn: FighterSpawn;
  look: Appearance;
  color: number;
  label: string;
  /** 'kb0' | 'kb1' | 'bot' */
  input: string;
  difficulty?: Difficulty;
}

/** Inputs a human plays with (gets an HUD panel): keyboard layouts and gamepads. */
export function isHumanInput(input: string): boolean {
  return input.startsWith('kb') || input.startsWith('pad');
}

export interface MatchSceneData {
  config: MatchConfig;
  players: PlayerSetup[];
  /** LAN play: the match is the server's, shown through this (see src/net/remoteSim.ts). Absent = local play. */
  net?: RemoteSim;
  simulationSpeed?: number;
  /** dev builds only: Match Setup's RECORD CLIPS (arms the clip recorder; ignored when it is not loaded) */
  record?: boolean;
}

/** A fighter this device does not control (remote humans, bots): nothing to poll. */
const IDLE_CONTROLLER: Controller = { label: '', poll: () => emptyIntent() };

const PLAYER_COLORS = [0xea4a4a, 0x4a8af0, 0x5ac85a, 0xf8c840];

/** 'random' (title screen choice) -> a map picked from the seed; unknown ids fall back to the test arena. */
function quickMapId(id: string, seed: number): string {
  if (id === 'random') return MAP_LIST[Math.abs(seed) % MAP_LIST.length].id;
  return id;
}

/**
 * Quick-match setup: keyboard players (?humans=0..2) + bots (?bots=N, ?diff=easy|normal|hard|expert).
 * ?heroes=naruto,luffy,goku assigns heroes in player order (humans first, '-' = scrapyard fighter);
 * hero power-ups spawn unless ?powers=0; falling out of the map kills unless ?falldeath=0 (default: the Settings menu).
 */
export function defaultSetup(params: URLSearchParams): MatchSceneData {
  const bots = Math.max(0, Math.min(8, Number(params.get('bots') ?? 0)));
  const diffParam = params.get('diff') ?? settings.botDifficulty;
  const difficulty: Difficulty = diffParam in DIFFICULTIES ? (diffParam as Difficulty) : 'normal';
  const seed = Number(params.get('seed') ?? Math.floor(Math.random() * 1e9));
  const humans = Math.max(0, Math.min(2, Number(params.get('humans') ?? settings.quickPlayers)));
  const players: PlayerSetup[] = [];
  // ?heroes= wins (tests, links); otherwise the title screen's fighter cards (profiles) decide
  const heroes = params.has('heroes')
    ? (params.get('heroes') ?? '').split(',').map((h) => (h in HEROES ? h : ''))
    : profiles.map((p) => p.hero);
  for (let i = 0; i < humans; i++) {
    const name = profiles[i]?.name ?? 'P' + (i + 1);
    players.push({
      spawn: { name, team: 0, isBot: false, upJumps: true, hero: heroes[i] || undefined, abilityHero: heroes[i] ? undefined : profiles[i]?.abilityHero, pokemon: profiles[i]?.pokemon, pokemonTeam: profiles[i]?.pokemonTeam?.slice() },
      look: heroLook(heroes[i] ?? '', profiles[i]?.look ?? PLAYER_PRESETS[i]),
      color: PLAYER_COLORS[i],
      label: name,
      input: 'kb' + i,
    });
  }
  let r = seed;
  const rand = () => ((r = (r * 1103515245 + 12345) >>> 0) / 4294967296);
  for (let i = 0; i < bots; i++) {
    players.push({
      spawn: { name: 'BOT ' + (i + 1), team: 0, isBot: true, upJumps: false, hero: heroes[humans + i] },
      look: heroLook(heroes[humans + i] ?? '', randomAppearance(rand)),
      color: hexToNum(TEAM_COLORS[0]),
      label: 'B' + (i + 1),
      input: 'bot',
      difficulty,
    });
  }
  return {
    players,
    config: {
      mapId: quickMapId(params.get('map') ?? settings.quickMap, seed),
      mode: (['deathmatch', 'koth', 'juggernaut', 'gungame', 'coop'] as const).find((m) => m === params.get('mode')) ?? 'brawl',
      timeLimit: Number(params.get('time') ?? 180) || 180,
      chaos: params.get('chaos') === '1',
      modifiers: params.get('mods')?.split(',').filter(Boolean),
      fighters: players.map((p) => p.spawn),
      roundsToWin: 5,
      friendlyFire: false,
      weaponSpawnRate: 1,
      heroPowers: params.get('powers') !== '0',
      fallDeath: params.has('falldeath') ? params.get('falldeath') !== '0' : settings.fallDeath,
      // ?ghosts=0|1; default: the lobby's GHOSTS rule (on unless it was switched off there)
      ghosts: params.has('ghosts') ? params.get('ghosts') !== '0' : load<{ ghosts?: boolean } | null>('lobby', null)?.ghosts !== false,
      impactSlowmo: params.has('impact') ? params.get('impact') !== '0' : settings.impactSlowmo,
      seed,
    },
  };
}

/** Trailer mode: an all-bot match built from a shot spec (heroes, map, seed). */
function trailerSetup(shot: ShotSpec): MatchSceneData {
  const p = new URLSearchParams({
    bots: String(shot.heroes.length),
    heroes: shot.heroes.map((h) => h || '-').join(','),
    map: shot.map,
    seed: String(shot.seed),
    diff: shot.diff ?? 'expert',
    humans: '0',
    powers: shot.powers ? '1' : '0',
    falldeath: '1', // scripted shots never depend on the player's settings
    ghosts: '1',
    impact: '0', // the shots script their own slow-mo

  });
  const setup = defaultSetup(p);
  for (const pl of setup.players) pl.label = '';
  return setup;
}

export class MatchScene extends Phaser.Scene {
  /** trailer mode only (src/trailer): scripted film set around the match */
  trailer: TrailerRig | null = null;
  /** LAN play: the server's match as seen from here (null = a normal local match) */
  net: RemoteSim | null = null;
  /** one line for the HUD about the connection (empty = fine) */
  netNotice = '';
  match!: Match;
  wr!: WorldRenderer;
  camDir!: CameraDirector;
  juice!: Juice;
  players: PlayerSetup[] = [];
  controllers: Controller[] = [];
  looks: FighterLook[] = [];
  /** events for the HUD */
  ui: UiEvent[] = [];
  matchEvents: MatchEvent[] = [];
  paused = false;
  /** sim speed multiplier (debug F2 / ?speed=) */
  speed = 1;
  private acc = 0;
  private hitstop = 0;
  private renderedWorld: World | null = null;
  private intents: Intent[] = [];
  private frameStep = false;
  private elapsed = 0;
  private orbMarkers: PowerOrbMarkers | null = null;
  /** instant replay in progress (match paused underneath) */
  replay: {
    rec: RoundRecording;
    player: ReplayPlayer;
    focus: ReplayFocus;
    start: number;
    end: number;
    ready: boolean;
    acc: number;
    age: number;
  } | null = null;
  setupData!: MatchSceneData;
  /** anonymous stats: when this match started (performance.now ms); 0 = not tracked or match_end already sent */
  private statsT0 = 0;
  /** dev-only hooks (src/dev/clipRecorder.ts via the registry); null in production builds */
  private dev: DevHooks | null = null;
  /** match events held back while a replay plays (banners after the replay) */
  private heldEvents: MatchEvent[] = [];

  constructor() {
    super('match');
  }

  create(data: MatchSceneData): void {
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.orbMarkers?.destroy();
      this.orbMarkers = null;
    });
    const params = new URLSearchParams(location.search);
    // ?trailer=1&shot=<id> = a scripted recorded shot; ?trailer=1 alone = free-running clean bot match
    this.dev = (this.registry.get('dev') as DevHooks | undefined) ?? null;
    // ?trailer=1&clip=<name> (dev only): replay a recorded clip as a trailer shot
    const clip = trailerEnabled(params) && (params.has('clip') || params.has('thumb')) ? (this.dev?.clipSetup?.(params) ?? null) : null;
    const shot = clip ? clip.shot : trailerEnabled(params) ? (params.has('shot') ? shotById(params.get('shot')) : freeShot(params)) : null;
    const setup = data?.config ? data : clip ? clip.setup : shot ? trailerSetup(shot) : defaultSetup(params);
    this.setupData = setup;
    // the scene instance is reused by restart/start: reset all per-match state
    this.paused = false;
    this.replay = null;
    this.heldEvents = [];
    this.ui = [];
    this.matchEvents = [];
    this.acc = 0;
    this.hitstop = 0;
    this.frameStep = false;
    this.elapsed = 0;
    this.statsT0 = 0;
    this.renderedWorld = null;
    audio.timePitch = 1;
    this.speed = setup.simulationSpeed ?? (Number(params.get('speed') ?? 1) || 1);
    this.players = setup.players;
    this.looks = setup.players.map((p) => ({ look: p.look, color: p.color, label: p.label }));
    this.net = setup.net ?? null;
    this.netNotice = '';
    // ?countdown=0 turns the round-start countdown off (dev); the lobby / config default is on
    if (!this.net && new URLSearchParams(location.search).get('countdown') === '0') setup.config.countdown = false;
    this.match = this.net ? this.net.match : new Match(setup.config);
    this.dev?.matchCreated?.(this);
    if (data?.record !== undefined && !this.net) this.dev?.setArmed?.(data.record);
    if (this.net) this.net.worldChanged = false;
    this.controllers = setup.players.map((p, i) => {
      if (this.net) {
        // only this device's fighters have local controls
        const n = this.net.mine.indexOf(i);
        if (n < 0) return IDLE_CONTROLLER;
        const kb = new KeyboardController(keyboard, keyboardBinds[n], p.label);
        return new MergedController([kb, new GamepadController(n)]);
      }
      if (p.input === 'kb0' || p.input === 'kb1') {
        const n = p.input === 'kb0' ? 0 : 1;
        const kb = new KeyboardController(keyboard, keyboardBinds[n], p.label);
        // a gamepad plays this fighter too, unless the lobby gave that pad its own slot
        return setup.players.some((q) => q.input === 'pad' + n) ? kb : new MergedController([kb, new GamepadController(n)]);
      }
      if (p.input.startsWith('pad')) return new GamepadController(Number(p.input.slice(3)));
      return new BotController(() => this.match.world, i, { difficulty: p.difficulty, seed: setup.config.seed });
    });
    // Naruto's shadow clones: one reserved world slot per possible clone, each with a clone-brain bot and the master's look
    const nPlayers = setup.players.length;
    this.match.world.fighters.forEach((f, i) => {
      if (i < nPlayers) return;
      const m = setup.players[f.master];
      this.looks.push({ look: m.look, color: m.color, label: '' });
      if (this.net) return this.controllers.push(IDLE_CONTROLLER);
      this.controllers.push(new BotController(() => this.match.world, i, { difficulty: m.difficulty ?? 'normal', seed: setup.config.seed, clone: true }));
    });
    this.intents = this.controllers.map((c) => c.poll());

    const k = (this.registry.get('scale') as number) ?? 1;
    this.camDir = new CameraDirector(this.cameras.main, k);
    if (this.net) this.camDir.mustIds = new Set(this.net.mine);
    this.cameras.main.setRoundPixels(true);
    this.camDir.shakeScale = settings.screenShake;
    if (isTouchDevice()) this.camDir.comfort = 0.8;
    this.buildRenderer();
    this.trailer = shot ? new TrailerRig(this, shot, params.has('shot') || !!clip) : null;
    this.trailer?.attach();

    this.game.events.on('rescale', this.onRescale, this);
    this.events.once('shutdown', () => {
      this.net?.dispose();
      this.game.events.off('rescale', this.onRescale, this);
      this.wr?.destroy();
      this.scene.stop('hud');
      this.scene.stop('trailerHud');
      this.scene.stop('bg');
    });
    this.scene.launch('bg', { theme: this.match.world.def.theme });
    this.scene.sendToBack('bg');
    if (this.trailer) {
      this.scene.launch('trailerHud');
      if (!this.trailer.capture) music.play('match');
      return;
    }
    this.scene.launch('hud');
    audio.play('roundStart');
    music.play('match');
    this.trackMatchStart(setup);
  }

  /** Anonymous stats (src/online/telemetry.ts): heroes of the human players, bots, map, mode, LAN play. */
  private trackMatchStart(setup: MatchSceneData): void {
    this.statsT0 = performance.now() || 1;
    track('match_start', {
      heroes: setup.players.filter((p) => !p.spawn.isBot).map((p) => p.spawn.hero || 'none'),
      bots: setup.players.filter((p) => p.spawn.isBot).length,
      map: this.match.world.def.id,
      mode: setup.config.mode,
      net: !!this.net,
    });
  }

  private trackMatchEnd(winners: readonly number[]): void {
    if (!this.statsT0) return;
    const secs = Math.round((performance.now() - this.statsT0) / 1000);
    this.statsT0 = 0;
    const first = this.players[winners[0]];
    track('match_end', {
      winner_hero: first ? first.spawn.hero || 'none' : null,
      secs,
      humans_won: winners.length ? winners.some((i) => this.players[i] && !this.players[i].spawn.isBot) : null,
    });
  }

  private onRescale(k: number): void {
    this.camDir.baseZoom = k;
  }

  private buildRenderer(): void {
    this.wr?.destroy();
    this.renderedWorld = this.match.world;
    this.wr = new WorldRenderer(this, this.match.world, this.looks);
    this.orbMarkers?.destroy();
    this.orbMarkers = this.trailer ? null : new PowerOrbMarkers(this);
    if (this.trailer) this.wr.setBarsVisible(this.trailer.hpBars);
    this.juice = new Juice(this.wr, this.camDir);
    this.acc = 0;
  }

  override update(_time: number, deltaMs: number): void {
    if (this.trailer && !this.trailer.live) return;
    this.camDir.shakeScale = settings.screenShake;
    const dt = Math.min(deltaMs / 1000, 0.1);
    this.elapsed += dt;
    this.handleDebugKeys();
    if (this.net) {
      this.updateNet(dt);
      return;
    }
    if (this.replay) {
      this.updateReplay(dt);
      return;
    }

    if (!this.paused || this.frameStep) {
      if (this.setupData.simulationSpeed === undefined && this.hitstop > 0) {
        this.hitstop -= dt;
      } else {
        this.acc += dt * (this.trailer ? Math.min(this.match.timeScale, this.trailer.timeScale()) : this.match.timeScale) * this.speed;
        if (this.frameStep) this.acc = DT;
        let steps = 0;
        const maxSteps = Math.min(240, Math.max(8, Math.ceil(this.speed * 3)));
        while (this.acc >= DT && steps < maxSteps) {
          for (let i = 0; i < this.controllers.length; i++) this.intents[i] = this.controllers[i].poll();
          this.trailer?.shape(this.intents);
          this.dev?.beforeStep?.(this, this.intents);
          this.match.step(this.intents);
          this.dev?.afterStep?.(this);
          this.acc -= DT;
          steps++;
          this.drainEvents();
          if (this.replay) break; // the round ended on a kill: play it back first
          if (this.match.world !== this.renderedWorld) {
            this.buildRenderer();
            break;
          }
        }
        if (steps >= maxSteps) this.acc = 0;
      }
      this.frameStep = false;
    }

    audio.timePitch = 0.6 + 0.4 * this.match.timeScale;
    const alpha = Math.min(1, this.acc / DT);
    const visDt = this.paused ? 0 : dt * Math.max(0.25, this.match.timeScale);
    this.wr.bounty = this.match.bounty;
    this.wr.hill = this.match.hill;
    this.wr.hillColor = this.match.hillTeam === null ? 0xffffff : (this.players[this.match.membersOf(this.match.hillTeam)[0]]?.color ?? 0x5ac85a);
    this.wr.revive = this.match.reviveProgress.map((p) => p / COOP.reviveTime);
    this.wr.sync(alpha, visDt, this.elapsed);
    if (this.trailer) this.trailer.camera(dt);
    else this.camDir.update(dt, this.match.world, this.match.cinematic);
    this.orbMarkers?.update(this.match.world, this.cameras.main, alpha, this.elapsed);
  }

  /** Trailer: run sim ticks without drawing (warm-up before the first recorded frame). */
  trailerFastForward(ticks: number): void {
    for (let n = 0; n < ticks; n++) {
      for (let i = 0; i < this.controllers.length; i++) this.intents[i] = this.controllers[i].poll();
      this.trailer?.shape(this.intents);
      this.dev?.beforeStep?.(this, this.intents);
      this.match.step(this.intents);
      this.dev?.afterStep?.(this);
      this.match.world.events.length = 0;
      this.match.events.length = 0;
    }
    this.ui.length = 0;
  }

  private drainEvents(): void {
    const w = this.match.world;
    for (const e of w.events) {
      this.juice.handle(e, w);
      this.feedback(e, w);
      this.trailer?.logEvent(e);
    }
    w.events.length = 0;
    if (this.juice.hitstop > 0) {
      this.hitstop = Math.max(this.hitstop, this.juice.hitstop);
      this.juice.hitstop = 0;
    }
    if (this.juice.ui.length) {
      this.ui.push(...this.juice.ui);
      this.juice.ui.length = 0;
    }
    this.onMatchEvents(this.match.events);
    this.match.events.length = 0;
  }

  private onMatchEvents(events: readonly MatchEvent[]): void {
    for (const e of events) {
      if (e.t === 'matchEnd') this.trackMatchEnd(e.winners);
      if ((e.t === 'roundEnd' || e.t === 'matchEnd') && this.startReplay()) {
        this.heldEvents.push(e);
        continue;
      }
      if (this.replay) {
        this.heldEvents.push(e);
        continue;
      }
      this.matchEvents.push(e);
      if (e.t === 'roundStart') {
        audio.play('roundStart');
        music.play('match');
      } else if (e.t === 'countdown') {
        if (e.n === 0) audio.play('fightGo');
        else if (e.n < 3) audio.play('countTick');
      } else if
 ((e.t === 'suddenDeath' && e.level === 1) || e.t === 'overtime' || (e.t === 'wave' && e.boss)) music.play('intense');
      else if (e.t === 'roundEnd' || e.t === 'matchEnd') audio.play('roundEnd');
      else if (e.t === 'finalKill') {
        audio.play('slowmo');
        this.camDir.addTrauma(0.3);
      } else if (e.t === 'impactSlow') {
        // render only: a short push-in on the spot, a rumble and the slow-mo sound (the vignette is in the HUD)
        audio.play('slowmo', { pitch: e.kill ? 1 : 1.5, volume: e.kill ? 0.6 : 0.4 });
        this.camDir.addTrauma(e.kill ? 0.25 : 0.15);
        this.camDir.pushIn(e.x, e.y, e.kill ? 0.22 : 0.14, e.kill ? 0.8 : 0.5);
      }

    }
  }

  // ------------------------------------------------------------ LAN play

  /** One frame of a network match: send controls, show the server's match, play its events. */
  private updateNet(dt: number): void {
    const net = this.net!;
    // controls go out every frame; while a menu is up the fighter stands still (the server's match runs on)
    const idle = this.paused || this.overlayOpen;
    net.sendInputs(net.mine.map((fi) => (idle ? emptyIntent() : this.controllers[fi].poll())));
    net.update(dt);
    if (net.worldChanged) {
      net.worldChanged = false;
      this.buildRenderer();
    }
    const w = this.match.world;
    for (const e of net.events) {
      this.juice.handle(e, w);
      this.feedback(e, w);
    }
    net.events.length = 0;
    this.juice.hitstop = 0; // the server's clock does not stop for a hit
    if (this.juice.ui.length) {
      this.ui.push(...this.juice.ui);
      this.juice.ui.length = 0;
    }
    this.onMatchEvents(net.matchEvents);
    net.matchEvents.length = 0;

    const client = net.client;
    this.netNotice = !client.online ? 'CONNECTION LOST - RECONNECTING' : '';
    if (net.ended) {
      this.leaveNet(true);
      return;
    }
    audio.timePitch = 0.6 + 0.4 * this.match.timeScale;
    this.wr.bounty = this.match.bounty;
    this.wr.hill = this.match.hill;
    this.wr.hillColor = this.match.hillTeam === null ? 0xffffff : (this.players[this.match.membersOf(this.match.hillTeam)[0]]?.color ?? 0x5ac85a);
    this.wr.revive = this.match.reviveProgress.map((p) => p / COOP.reviveTime);
    this.wr.sync(net.alpha, dt * Math.max(0.25, this.match.timeScale), this.elapsed);
    this.camDir.update(dt, w, this.match.cinematic);
    this.orbMarkers?.update(w, this.cameras.main, net.alpha, this.elapsed);
  }

  /** Leave the server's match: back to the lobby when it ended, to the title when the player quit. */
  private leaveNet(toLobby: boolean): void {
    const client: NetClient = this.net!.client;
    this.net!.dispose();
    this.net = null;
    if (toLobby && this.scene.manager.keys['netlobby']) this.scene.start('netlobby', { client });
    else {
      if (!toLobby) client.send({ t: 'leave' });
      this.scene.start('title');
    }
  }

  // ------------------------------------------------------------ instant replay

  private startReplay(): boolean {
    const rec = this.match.lastRecording;
    if (this.setupData.simulationSpeed !== undefined || !settings.replays || !rec || rec.finalKillTick <= 0 || this.speed > 1) return false;
    const killIdx = rec.finalKillTick - 1;
    this.replay = {
      rec,
      player: new ReplayPlayer(rec),
      focus: new ReplayFocus(rec),
      start: Math.max(0, killIdx - 150),
      end: Math.min(rec.ticks, killIdx + 80),
      ready: false,
      acc: 0,
      age: 0,
    };
    return true;
  }

  private updateReplay(dt: number): void {
    const r = this.replay!;
    if (!r.ready) {
      if(!r.focus.prepare(1500))return;
      r.start=r.focus.startTick;
      // fast-forward in chunks so long rounds don't hitch
      if (!r.player.skipTo(r.start, 1500)) return;
      r.ready = true;
      this.wr.destroy();
      this.renderedWorld = r.player.world;
      this.wr = new WorldRenderer(this, r.player.world, this.looks);
      this.juice = new Juice(this.wr, this.camDir);
      this.acc = 0;
      audio.play('uiOk', { pitch: 0.6 });
    }
    const firstFrame = r.age === 0;
    r.age += dt;
    const skip = r.age > 0.4 && (keyboard.anyJustPressed() || padMenu.justPressed(0) || padMenu.justPressed(2) || padMenu.justPressed(9));
    const w = r.player.world;
    const nearKill = Math.abs(r.player.t-r.focus.contactTick)<=40 || r.player.t >= r.rec.finalKillTick - 1 - 40;
    const scale = nearKill ? 0.25 : 0.55;
    r.acc += dt * scale;
    while (r.acc >= DT && !r.player.done && r.player.t < r.end) {
      r.player.step();
      r.acc -= DT;
      for (const e of w.events) this.juice.handle(e, w);
      w.events.length = 0;
      this.juice.ui.length = 0;
      this.juice.hitstop = 0;
    }
    audio.timePitch = 0.6 + 0.4 * scale;
    this.wr.sync(Math.min(1, r.acc / DT), dt * scale, this.elapsed);
    const alpha = Math.min(1, r.acc / DT);
    const target=r.focus.target(w,alpha);
    const focus=target?{...target,snap:firstFrame}:null;
    this.camDir.update(dt, w, focus);
    this.orbMarkers?.update(w, this.cameras.main, alpha, this.elapsed);
    if (skip || r.player.done || r.player.t >= r.end) this.endReplay();
  }

  private endReplay(): void {
    this.replay = null;
    audio.timePitch = 1;
    this.buildRenderer();
    this.matchEvents.push(...this.heldEvents);
    for (const e of this.heldEvents) if (e.t === 'roundEnd' || e.t === 'matchEnd') audio.play('roundEnd');
    this.heldEvents.length = 0;
  }

  /** Gamepad rumble for the fighters that pads control. */
  private feedback(e: World['events'][number], w: World): void {
    if (e.t === 'hit' && !e.corpse) {
      this.controllers[e.victim]?.rumble?.(Math.min(1, 0.25 + e.damage / 40), 110);
      if (e.attacker >= 0 && e.attacker !== e.victim) this.controllers[e.attacker]?.rumble?.(0.15, 50);
    } else if (e.t === 'explosion') {
      w.fighters.forEach((f, i) => {
        const d = Math.hypot(f.x - e.x, f.y - e.y);
        if (f.alive && d < e.radius * 3) this.controllers[i]?.rumble?.(Math.min(1, 1.2 - d / (e.radius * 3)), 260);
      });
    } else if (e.t === 'shot') {
      this.controllers[e.f]?.rumble?.(0.12, 40);
    }
  }

  /** dev builds only: the clip recorder's controls for the pause menu (null in production, replays and LAN matches) */
  get clipControl(): DevHooks | null {
    return this.dev?.recording && this.dev.setArmed && !this.net && !this.trailer ? this.dev : null;
  }

  /** a settings/controls overlay is open on top of the paused match */
  get overlayOpen(): boolean {
    return this.scene.isActive('settings') || this.scene.isActive('controls');
  }

  /** Pause menu actions (driven by the HUD). */
  pauseAction(a: 'resume' | 'restart' | 'settings' | 'controls' | 'quit' | 'record'): void {
    if (a === 'resume') {
      this.paused = false;
      audio.play('uiOk');
    } else if (a === 'record') {
      const c = this.clipControl;
      if (c) {
        c.setArmed!(!c.recording!().armed);
        audio.play('uiOk');
      }
    } else if (a === 'restart') {
      if (!this.net) this.scene.restart(this.setupData);
    } else if (a === 'quit') {
      if (this.net) this.leaveNet(false);
      else this.scene.start('title');
    } else {
      this.scene.launch(a, a === 'settings' ? { overlay: true } : { from: 'overlay' });
      this.scene.bringToTop(a);
    }
  }

  private handleDebugKeys(): void {
    if (this.overlayOpen) return;
    // P pauses too, unless a player has it bound (P2's laptop layout uses P for the hero ability)
    const pKey = keyboard.justPressed('KeyP') && !keyboard.gameKeys.has('KeyP');
    if (keyboard.justPressed('Escape') || pKey || padMenu.justPressed(9)) {
      this.paused = !this.paused;
      audio.play(this.paused ? 'uiBack' : 'uiOk');
    }
    if (keyboard.justPressed('F1')) this.wr.debug = !this.wr.debug;
    if (this.setupData.simulationSpeed === undefined && keyboard.justPressed('F2')) this.speed = this.speed >= 4 ? 1 : this.speed * 2;
    if (keyboard.justPressed('F3')) {
      this.paused = true;
      this.frameStep = true;
    }
  }
}
