// Dev-only clip recorder (BRAWLKAI_CLIP_RECORDER). Records a live match as exact data and replays it in trailer
// mode. Loaded ONLY by a dynamic import in main.ts behind `import.meta.env.DEV || VITE_CLIP_RECORDER === '1'`, so a
// production build contains none of this file (scripts/check-no-recorder.mjs greps dist/ for the marker string).
//
// A clip = the Match config + an exact Match snapshot (D70) taken where recording started (tick 0 of a round when
// armed) + every world fighter's intent on every tick (players AND Naruto's clone slots, at full precision).
// Replay = new Match(config) -> restore(snapshot) -> feed the intents. The sim is never touched.
//
// The core (ClipRecorder, ClipPlayer, replayClip, encode/decode) is pure TS and runs in Node (tests/unit/clip.test.ts).
// The browser part (install) adds F9 / ?rec=1, the REC dot, the toast, saving, and ?clip= replay in trailer mode.

import type Phaser from 'phaser';
import type { BotController } from '../ai/bot';
import { PLAYER_PRESETS, type Appearance } from '../art/appearance';
import { heroLook } from '../art/heroArt';
import { hexToNum, TEAM_COLORS } from '../art/palette';
import type { SimEvent } from '../sim/events';
import { emptyIntent, type Intent } from '../sim/intent';
import { Match, type MatchConfig } from '../sim/match';
import type { MatchSnapshot } from '../sim/snapshot';
import type { MatchScene, MatchSceneData, PlayerSetup } from '../scenes/MatchScene';
import type { CamKey, ShotSpec } from '../trailer/shots';
import { DT } from '../sim/constants';

export const CLIP_RECORDER_MARKER = 'BRAWLKAI_CLIP_RECORDER_V1';
export const CLIP_VERSION = 1;
/** fighter samples in `track` every N ticks */
const TRACK_EVERY = 6;
/** explosions at least this big are highlights */
const BIG_BLAST = 40;

export interface ClipRosterEntry {
  name: string;
  hero: string;
  abilityHero?: string;
  team: number;
  human: boolean;
  /** 'kb0' | 'kb1' | 'pad0'.. | 'bot' (as the match was set up) */
  input: string;
  difficulty?: string;
  personality?: string;
  botSeed?: number;
  startForm: number;
  look?: unknown;
  color?: number;
  label?: string;
}

export interface ClipHighlight {
  tick: number;
  type: 'kill' | 'super' | 'form' | 'explosion' | 'clone' | 'ricochet' | 'parry' | 'airLaunch' | 'airReverse' | 'roundEnd' | 'matchEnd';
  who: number;
  target?: number;
  detail: string;
}

export interface ClipTrackSample {
  tick: number;
  /** [x, y, alive (0/1), state] per world fighter */
  fighters: [number, number, number, string][];
}

export interface ClipResult {
  endedBy: 'roundEnd' | 'matchEnd' | 'stop';
  winnerTeam: number | null;
  winners: number[];
  /** [team, score] after the round */
  scores: [number, number][];
  /** world tick of the last recorded step (the round-ending tick for roundEnd / matchEnd) */
  finalTick: number;
}

export interface Clip {
  version: number;
  marker: string;
  createdAt: string;
  /** human-readable summary (the replay itself uses `config` + `start`) */
  setup: {
    mapId: string;
    roundMapId: string;
    seed: number;
    mode: string;
    rules: { roundsToWin: number; friendlyFire: boolean; timeLimit?: number; suddenDeath?: number; respawnDelay?: number; chaos?: boolean; target?: number };
    modifiers: string[];
    weaponSpawnRate: number;
    powerOrbs: boolean;
    fallDeath: boolean;
    ghosts: boolean;
    timer?: number;
  };
  config: MatchConfig;
  roster: ClipRosterEntry[];
  /** Naruto's clone slots after the players: world slot -> master */
  clones: { slot: number; master: number }[];
  round: number;
  /** world tick where recording began (0 = start of the round) */
  startTick: number;
  start: MatchSnapshot;
  /** world fighters (players + clone slots) */
  fighters: number;
  ticks: number;
  /** per world fighter, run-length encoded: [count, moveX, moveY, buttons, count, ...] */
  intents: number[][];
  result: ClipResult;
  highlights: ClipHighlight[];
  track: ClipTrackSample[];
  /** optional camera plan, same format as the cam keys in src/trailer/shots.ts */
  cam: CamKey[];
}

// ------------------------------------------------------------------ intent encoding

const buttons = (it: Intent): number =>
  (it.jump ? 1 : 0) | (it.attack ? 2 : 0) | (it.kick ? 4 : 0) | (it.interact ? 8 : 0) | (it.cycle ? 16 : 0) | (it.gadget ? 32 : 0) | (it.ability ? 64 : 0) | (it.block ? 128 : 0);

function setButtons(o: Intent, b: number): void {
  o.jump = (b & 1) !== 0;
  o.attack = (b & 2) !== 0;
  o.kick = (b & 4) !== 0;
  o.interact = (b & 8) !== 0;
  o.cycle = (b & 16) !== 0;
  o.gadget = (b & 32) !== 0;
  o.ability = (b & 64) !== 0;
  o.block = (b & 128) !== 0;
}

/** Expands one fighter's RLE stream into [moveX, moveY, buttons] per tick. */
function expand(rle: number[], ticks: number): Float64Array {
  const out = new Float64Array(ticks * 3);
  let t = 0;
  for (let k = 0; k + 3 < rle.length + 0 && t < ticks; k += 4) {
    for (let n = 0; n < rle[k] && t < ticks; n++, t++) {
      out[t * 3] = rle[k + 1];
      out[t * 3 + 1] = rle[k + 2];
      out[t * 3 + 2] = rle[k + 3];
    }
  }
  return out;
}

// ------------------------------------------------------------------ recording (pure)

export interface RosterInfo {
  roster: ClipRosterEntry[];
}

/** Records one stretch of a match (normally one round). Call before(...) right before each match.step and after() right after it. */
export class ClipRecorder {
  readonly start: MatchSnapshot;
  readonly startTick: number;
  readonly round: number;
  ticks = 0;
  readonly highlights: ClipHighlight[] = [];
  readonly track: ClipTrackSample[] = [];
  result: ClipResult | null = null;
  private runs: number[][];
  private last: number[][];

  constructor(
    readonly match: Match,
    readonly roster: ClipRosterEntry[],
  ) {
    this.start = JSON.parse(JSON.stringify(match.snapshot())) as MatchSnapshot;
    this.startTick = match.world.tick;
    this.round = match.round;
    const n = match.world.fighters.length;
    this.runs = Array.from({ length: n }, () => []);
    this.last = Array.from({ length: n }, () => []);
    this.sample();
  }

  get done(): boolean {
    return this.result !== null;
  }

  /** the intents match.step is about to get */
  before(intents: readonly Intent[]): void {
    for (let i = 0; i < this.runs.length; i++) {
      const it = intents[i] ?? emptyIntent();
      const mx = it.moveX;
      const my = it.moveY;
      const b = buttons(it);
      const run = this.runs[i];
      const l = this.last[i];
      if (run.length && l[0] === mx && l[1] === my && l[2] === b) run[run.length - 4]++;
      else {
        run.push(1, mx, my, b);
        this.last[i] = [mx, my, b];
      }
    }
    this.ticks++;
  }

  /** right after match.step: highlights, track samples, round end */
  after(): void {
    const m = this.match;
    const w = m.world;
    for (const e of w.events) this.highlight(e, w.tick);
    if (this.ticks % TRACK_EVERY === 0) this.sample();
    for (const e of m.events) {
      if (e.t === 'roundEnd' || e.t === 'matchEnd') {
        this.highlights.push({ tick: w.tick, type: e.t, who: e.winners[0] ?? -1, detail: e.winnerTeam === null ? 'draw' : `team ${e.winnerTeam}` });
        this.result = { endedBy: e.t, winnerTeam: e.winnerTeam, winners: [...e.winners], scores: [...m.scores], finalTick: w.tick };
        return;
      }
    }
  }

  /** stop by hand (F9) */
  stop(): void {
    if (this.result) return;
    this.result = { endedBy: 'stop', winnerTeam: null, winners: [], scores: [...this.match.scores], finalTick: this.match.world.tick };
  }

  private highlight(e: SimEvent, tick: number): void {
    const h = this.highlights;
    if (e.t === 'kill') h.push({ tick, type: 'kill', who: e.killer, target: e.victim, detail: `${e.weapon || '?'}/${e.cause}${e.env ? ' env' : ''}` });
    else if (e.t === 'superStart') h.push({ tick, type: 'super', who: e.f, detail: e.name });
    else if (e.t === 'transform') h.push({ tick, type: 'form', who: e.f, detail: `${e.hero} L${e.level}` });
    else if (e.t === 'explosion' && e.radius >= BIG_BLAST) h.push({ tick, type: 'explosion', who: -1, detail: `${e.weapon} r${Math.round(e.radius)} @${Math.round(e.x)},${Math.round(e.y)}` });
    else if (e.t === 'clone') h.push({ tick, type: 'clone', who: e.f, detail: `slot ${e.id}` });
    else if (e.t === 'ricochet') h.push({ tick, type: 'ricochet', who: -1, detail: `@${Math.round(e.x)},${Math.round(e.y)}` });
    else if (e.t === 'parry') h.push({ tick, type: 'parry', who: e.victim, target: e.attacker, detail: 'parry' });
    else if (e.t === 'airLaunch') h.push({ tick, type: 'airLaunch', who: e.f, target: e.victim, detail: `${e.hero} chain ${e.chain}` });
    else if (e.t === 'airReverse') h.push({ tick, type: 'airReverse', who: e.f, target: e.victim, detail: 'reversal' });
  }

  private sample(): void {
    const w = this.match.world;
    this.track.push({ tick: w.tick, fighters: w.fighters.map((f) => [Math.round(f.x * 10) / 10, Math.round(f.y * 10) / 10, f.alive ? 1 : 0, f.state]) });
  }

  toClip(): Clip {
    const m = this.match;
    const cfg = m.cfg;
    const players = cfg.fighters.length;
    return {
      version: CLIP_VERSION,
      marker: CLIP_RECORDER_MARKER,
      createdAt: new Date().toISOString(),
      setup: {
        mapId: cfg.mapId,
        roundMapId: m.world.def.id,
        seed: cfg.seed,
        mode: cfg.mode,
        rules: { roundsToWin: cfg.roundsToWin, friendlyFire: cfg.friendlyFire, timeLimit: cfg.timeLimit, suddenDeath: cfg.suddenDeath, respawnDelay: cfg.respawnDelay, chaos: cfg.chaos, target: cfg.target },
        modifiers: [...m.roundModifiers],
        weaponSpawnRate: cfg.weaponSpawnRate,
        powerOrbs: !!cfg.heroPowers,
        fallDeath: cfg.fallDeath !== false,
        ghosts: cfg.mode === 'brawl' && cfg.ghosts !== false,
        timer: cfg.timeLimit,

      },
      config: JSON.parse(JSON.stringify(cfg)) as MatchConfig,
      roster: this.roster,
      clones: m.world.fighters.slice(players).map((f, k) => ({ slot: players + k, master: f.master })),
      round: this.round,
      startTick: this.startTick,
      start: this.start,
      fighters: this.runs.length,
      ticks: this.ticks,
      intents: this.runs,
      result: this.result ?? { endedBy: 'stop', winnerTeam: null, winners: [], scores: [...m.scores], finalTick: m.world.tick },
      highlights: this.highlights,
      track: this.track,
      cam: [],
    };
  }
}

/** Roster info straight from the match config (headless / tests). */
export function rosterFromConfig(cfg: MatchConfig, extra: Partial<ClipRosterEntry>[] = []): ClipRosterEntry[] {
  return cfg.fighters.map((f, i) => ({
    name: f.name,
    hero: f.hero ?? '',
    abilityHero: f.abilityHero,
    team: f.team,
    human: !f.isBot,
    input: f.isBot ? 'bot' : 'human',
    startForm: f.startForm ?? 0,
    // same look / colour / label the lobby gives a hero (a clip replay draws these)
    look: heroLook(f.hero ?? '', PLAYER_PRESETS[i % PLAYER_PRESETS.length]),
    color: hexToNum(TEAM_COLORS[f.team > 0 ? f.team : 0]),
    label: f.name,
    ...extra[i],
  }));
}

/** Look of one clip fighter: the recorded look, else its hero's default look, else a player preset. */
export function clipLook(r: Pick<ClipRosterEntry, 'look'> | undefined, hero: string, i: number): Appearance {
  return (r?.look as Appearance | undefined) ?? heroLook(hero, PLAYER_PRESETS[i % PLAYER_PRESETS.length]);
}

const slug = (s: string) => (s || 'scrapper').toLowerCase().replace(/[^a-z0-9]+/g, '');

export function clipFileName(c: Pick<Clip, 'setup' | 'roster' | 'round'>): string {
  // every fighter (clone slots are not in the roster), e.g. naruto-vs-luffy-vs-goku
  const hs = c.roster.map((r) => slug(r.hero));
  return `brawlkai-clip-${slug(c.setup.mapId)}-${hs.join('-vs-')}-seed${c.setup.seed}-r${c.round}.json`;
}

// ------------------------------------------------------------------ replay (pure)

export function validateClip(c: unknown): asserts c is Clip {
  const o = c as Partial<Clip>;
  if (!o || typeof o !== 'object' || o.version !== CLIP_VERSION || !o.config || !o.start || !Array.isArray(o.intents)) {
    throw new Error(`not a BRAWLKAI clip (version ${String(o?.version)}, expected ${CLIP_VERSION})`);
  }
}

/** Feeds a clip's recorded intents tick by tick. */
export class ClipPlayer {
  t = 0;
  private data: Float64Array[];

  constructor(readonly clip: Clip) {
    validateClip(clip);
    this.data = clip.intents.map((r) => expand(r, clip.ticks));
  }

  get done(): boolean {
    return this.t >= this.clip.ticks;
  }

  /** A fresh Match at the clip's first tick. */
  buildMatch(): Match {
    const m = new Match(this.clip.config);
    this.restoreInto(m);
    return m;
  }

  restoreInto(m: Match): void {
    m.restore(this.clip.start);
    m.events.length = 0;
    m.world.events.length = 0;
    this.t = 0;
  }

  /** Overwrites intents with the recorded ones for the next tick (empty after the clip's end). */
  fill(intents: Intent[]): void {
    for (let i = 0; i < intents.length; i++) {
      const o = intents[i];
      const d = this.data[i];
      if (!o) continue;
      if (!d || this.done) {
        o.moveX = o.moveY = 0;
        setButtons(o, 0);
        continue;
      }
      o.moveX = d[this.t * 3];
      o.moveY = d[this.t * 3 + 1];
      setButtons(o, d[this.t * 3 + 2]);
    }
    this.t++;
  }
}

export interface ReplayOutcome {
  match: Match;
  result: ClipResult | null;
  /** world tick -> JSON of that tick's world events (only ticks with events) */
  events: Map<number, string>;
}

/** Headless replay of a whole clip (tests, tools). */
export function replayClip(clip: Clip): ReplayOutcome {
  const player = new ClipPlayer(clip);
  const m = player.buildMatch();
  const intents = m.world.fighters.map(() => emptyIntent());
  const events = new Map<number, string>();
  let result: ClipResult | null = null;
  while (!player.done) {
    player.fill(intents);
    m.step(intents);
    if (m.world.events.length) events.set(m.world.tick, JSON.stringify(m.world.events));
    for (const e of m.events) {
      if (!result && (e.t === 'roundEnd' || e.t === 'matchEnd')) {
        result = { endedBy: e.t, winnerTeam: e.winnerTeam, winners: [...e.winners], scores: [...m.scores], finalTick: m.world.tick };
      }
    }
    m.world.events.length = 0;
    m.events.length = 0;
  }
  if (!result) result = { endedBy: 'stop', winnerTeam: null, winners: [], scores: [...m.scores], finalTick: m.world.tick };
  return { match: m, result, events };
}

/**
 * Video frames the trailer driver needs to play the whole clip: every frame adds DT * the sim's slow-mo scale to
 * the accumulator, as MatchScene.update does. (Juice hitstop can add a few frames; window.__CLIP__.status().done
 * says when the clip is over.)
 */
export function clipFrames(clip: Clip): number {
  const player = new ClipPlayer(clip);
  const m = player.buildMatch();
  const intents = m.world.fighters.map(() => emptyIntent());
  let acc = 0;
  let frames = 0;
  while (!player.done && frames < 1e6) {
    frames++;
    acc += DT * m.timeScale;
    while (acc >= DT && !player.done) {
      player.fill(intents);
      m.step(intents);
      m.world.events.length = 0;
      m.events.length = 0;
      acc -= DT;
    }
  }
  return frames;
}

// ------------------------------------------------------------------ browser part (dev server only)

/** What MatchScene calls (see `dev` in MatchScene.ts). Absent in production builds. */
export interface DevHooks {
  /** trailer mode with ?clip=: the match setup and shot to build */
  clipSetup?(params: URLSearchParams): { setup: MatchSceneData; shot: ShotSpec } | null;
  matchCreated?(scene: MatchScene): void;
  beforeStep?(scene: MatchScene, intents: Intent[]): void;
  afterStep?(scene: MatchScene): void;
  /** recording controls (pause menu, Match Setup): absent in replay mode */
  recording?(): { armed: boolean; recording: boolean };
  /** on = record from now on (mid-round is fine); off = stop and save the running clip */
  setArmed?(on: boolean): void;
}

interface ClipStatus {
  recording: boolean;
  armed: boolean;
  lastSaved: string | null;
  replay: null | { name: string; tick: number; ticks: number; done: boolean; expected: ClipResult; result: ClipResult | null };
}

function rosterFromScene(scene: MatchScene): ClipRosterEntry[] {
  const cfg = scene.match.cfg;
  return cfg.fighters.map((f, i) => {
    const p: PlayerSetup | undefined = scene.setupData.players[i];
    const bot = scene.controllers[i] as Partial<BotController> | undefined;
    const isBot = p ? p.input === 'bot' : f.isBot;
    return {
      name: f.name,
      hero: f.hero ?? '',
      abilityHero: f.abilityHero,
      team: f.team,
      human: !isBot,
      input: p?.input ?? (f.isBot ? 'bot' : 'human'),
      difficulty: isBot ? (p?.difficulty ?? 'normal') : undefined,
      personality: isBot ? bot?.persona?.name : undefined,
      botSeed: isBot ? scene.setupData.config.seed : undefined,
      startForm: f.startForm ?? 0,
      look: p?.look,
      color: p?.color,
      label: p?.label,
    };
  });
}

function toast(text: string): void {
  const el = document.createElement('div');
  el.textContent = text;
  el.style.cssText =
    'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:99999;padding:8px 14px;border-radius:6px;' +
    'background:rgba(10,10,16,.88);color:#fff;font:13px/1.3 monospace;pointer-events:none;transition:opacity .3s';
  document.body.appendChild(el);
  setTimeout(() => (el.style.opacity = '0'), 2600);
  setTimeout(() => el.remove(), 3000);
}

function recDot(): HTMLElement {
  const el = document.createElement('div');
  el.innerHTML = '<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#e53935;margin-right:6px;vertical-align:-1px"></span>REC';
  el.style.cssText = 'position:fixed;top:8px;left:8px;z-index:99999;color:#fff;font:bold 12px monospace;pointer-events:none;text-shadow:0 1px 2px #000;display:none';
  document.body.appendChild(el);
  return el;
}

/** name = saved clip; rendering = the dev server queued both videos (see /__videos/) */
async function saveClip(clip: Clip): Promise<{ name: string; rendering: boolean }> {
  const name = clipFileName(clip);
  const body = JSON.stringify(clip);
  let rendering = false;
  try {
    const r = await fetch('/__clips', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, body }) });
    if (!r.ok) throw new Error(String(r.status));
    rendering = !!((await r.json()) as { rendering?: boolean }).rendering;
  } catch {
    // no dev server plugin (e.g. a VITE_CLIP_RECORDER=1 build): download instead
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  return { name, rendering };
}

async function loadClip(ref: string): Promise<Clip> {
  const url = /^(https?:)?\/|^\.\.?\//.test(ref) ? ref : `/__clips/${ref.endsWith('.json') ? ref : ref + '.json'}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`clip ${ref}: HTTP ${r.status}`);
  const c: unknown = await r.json();
  validateClip(c);
  return c;
}

function clipShot(clip: Clip, name: string): { setup: MatchSceneData; shot: ShotSpec } {
  const players = clip.config.fighters.map((spawn, i): PlayerSetup => {
    const r = clip.roster[i];
    return {
      spawn,
      // a roster entry without a look (old or headless clips) falls back to its hero's default look
      look: clipLook(r, spawn.hero ?? r?.hero ?? '', i),
      color: r?.color ?? hexToNum(TEAM_COLORS[spawn.team > 0 ? spawn.team : 0]),
      label: '',

      // every fighter is driven by the recorded intents; a bot controller only keeps the slot busy
      input: 'bot',
      difficulty: (r?.difficulty as PlayerSetup['difficulty']) ?? 'normal',
    };
  });
  const heroes = clip.config.fighters.map((f) => f.hero ?? '');
  const shot: ShotSpec = {
    id: 'clip:' + name,
    map: clip.config.mapId,
    seed: clip.config.seed,
    heroes,
    powers: !!clip.config.heroPowers,
    cam: clip.cam?.length ? clip.cam : [{ at: 0, track: heroes.map((_, i) => i), fit: [0.75, 2.3], pad: 70, dy: -20, k: 4, cine: 2.2 }],
    frames: clipFrames(clip),
  };
  return { setup: { players, config: clip.config }, shot };
}

/** Installs the recorder (normal play) or the clip player (?trailer=1&clip=). Resolves when ready. */
export async function install(game: Phaser.Game): Promise<void> {
  const params = new URLSearchParams(location.search);
  const status: ClipStatus = { recording: false, armed: false, lastSaved: null, replay: null };
  (window as unknown as { __CLIP__: { status: () => ClipStatus; marker: string } }).__CLIP__ = { status: () => status, marker: CLIP_RECORDER_MARKER };

  // ---------------------------------------------------------------- replay: ?trailer=1&clip=<name or path>
  if (params.has('trailer')) {
    // ?trailer=1&thumb=p1,p2&map=<id>: the dev-only Shorts thumbnail maker (src/dev/thumbMaker.ts)
    if (params.has('thumb')) {
      await (await import('./thumbMaker')).install(game, params);
      return;
    }
    const ref = params.get('clip');
    if (!ref) return;
    const clip = await loadClip(ref);
    const name = ref.split('/').pop() ?? ref;
    const player = new ClipPlayer(clip);
    const built = clipShot(clip, name);
    const hooks: DevHooks = {
      clipSetup: () => built,
      matchCreated: (scene) => {
        player.restoreInto(scene.match);
        status.replay = { name, tick: 0, ticks: clip.ticks, done: false, expected: clip.result, result: null };
      },
      beforeStep: (_scene, intents) => player.fill(intents),
      afterStep: (scene) => {
        const r = status.replay;
        if (!r) return;
        r.tick = player.t;
        r.done = player.done;
        for (const e of scene.match.events) {
          if (!r.result && (e.t === 'roundEnd' || e.t === 'matchEnd')) {
            r.result = { endedBy: e.t, winnerTeam: e.winnerTeam, winners: [...e.winners], scores: [...scene.match.scores], finalTick: scene.match.world.tick };
          }
        }
      },
    };
    game.registry.set('dev', hooks);
    return;
  }

  // ---------------------------------------------------------------- recording: F9 toggles, ?rec=1 arms at start
  let armed = params.get('rec') === '1';
  let rec: ClipRecorder | null = null;
  /** after a round was saved: wait for the next round's start */
  let waitRound = false;
  let scene: MatchScene | null = null;
  const dot = recDot();
  const sync = () => {
    status.armed = armed;
    status.recording = !!rec;
    dot.style.display = rec ? 'block' : 'none';
  };
  const finish = async (r: ClipRecorder) => {
    const { name, rendering } = await saveClip(r.toClip());
    status.lastSaved = name;
    toast(`Clip saved: ${name}${rendering ? ' -> rendering, see /__videos/' : ''}`);
  };
  const begin = (s: MatchScene) => {
    rec = new ClipRecorder(s.match, rosterFromScene(s));
    sync();
  };
  /** F9, the pause menu and Match Setup all go through here */
  const setArmed = (on: boolean) => {
    if (!on) {
      if (rec) {
        const r = rec;
        r.stop();
        rec = null;
        void finish(r);
      } else if (armed) toast('Clip recorder off');
      armed = false;
    } else if (!armed) {
      armed = true;
      // armed mid-round: start right away; between rounds: wait for the next round's start
      waitRound = !!scene && scene.match.phase !== 'fight';
      toast('Clip recorder armed (F9 stops)');
    }
    sync();
  };
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'F9' || e.repeat) return;
    e.preventDefault();
    setArmed(!armed);
  });
  const hooks: DevHooks = {
    recording: () => ({ armed, recording: !!rec }),
    setArmed,
    matchCreated: (s) => {
      scene = s;
      rec = null;
      waitRound = false;
      sync();
    },
    beforeStep: (s, intents) => {
      if (s.net) return;
      if (armed && !rec && !waitRound && s.match.phase === 'fight') begin(s);
      rec?.before(intents);
    },
    afterStep: (s) => {
      if (rec) {
        rec.after();
        if (rec.done) {
          const r = rec;
          rec = null;
          waitRound = true;
          void finish(r);
        }
      }
      if (s.match.events.some((e) => e.t === 'roundStart')) waitRound = false;
      sync();
    },
  };
  game.registry.set('dev', hooks);
  sync();
}
