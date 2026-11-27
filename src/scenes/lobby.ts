// Lobby data model: persisted match setup (10 slots + rules) and conversion to MatchSceneData.
// Kept free of Phaser so it can be unit tested.

import { randomAppearance, PLAYER_PRESETS, type Appearance } from '../art/appearance';
import { heroLook } from '../art/heroArt';
import { hexToNum, TEAM_COLORS } from '../art/palette';
import type { Difficulty } from '../ai/botData';
import { isTouchDevice } from '../game/display';
import { load, save } from '../game/storage';
import { settings } from '../game/settings';

import { profiles, saveProfiles } from '../game/profiles';
import { maxLevel } from '../sim/data/heroes';
import { pokemonSpecies, pokemonStage, pokemonTeam, type PokemonSpecies } from '../sim/data/pokemon';
import type { GameMode } from '../sim/match';
import type { SpawnSpot } from '../sim/spawnSpot';
import type { MatchSceneData, PlayerSetup } from './MatchScene';
import { PLAYER_COLORS } from './ui';

export const SLOT_KINDS = ['empty', 'kb0', 'kb1', 'pad0', 'pad1', 'pad2', 'pad3', 'bot'] as const;
export type SlotKind = (typeof SLOT_KINDS)[number];
export const SLOT_KIND_LABELS: Record<SlotKind, string> = {
  empty: '- EMPTY -',
  kb0: 'KEYBOARD 1',
  kb1: 'KEYBOARD 2',
  pad0: 'GAMEPAD 1',
  pad1: 'GAMEPAD 2',
  pad2: 'GAMEPAD 3',
  pad3: 'GAMEPAD 4',
  bot: 'BOT',
};
export const DIFF_ORDER: Difficulty[] = ['easy', 'normal', 'hard', 'expert'];
export const WEAPON_RATES = [0, 1, 2];
export const WEAPON_RATE_LABELS = ['NONE', 'NORMAL', 'LOTS'];
export const SUDDEN_DEATH_OPTIONS = [0, 45, 75, 120];
export const TIME_OPTIONS = [60, 120, 180, 300];

export interface SlotCfg {
  kind: SlotKind;
  /** 0 = solo (free for all), 1..4 = teams */
  team: number;
  difficulty: Difficulty;
  look: Appearance;
  /** hero id (sim/data/heroes.ts), '' = scrapyard fighter with the custom look */
  hero: string;
  /** Brawlkai keeps its custom appearance while using this hero's mechanics. */
  abilityHero?: string;
  pokemon?: PokemonSpecies;
  pokemonTeam?: PokemonSpecies[];
  /** power-up form the hero starts in (0 = base .. the hero's top form), so forms can be matched up without waiting for orbs */
  form: number;
}

export interface LobbyCfg {
  slots: SlotCfg[];
  mapId: string;
  mode: GameMode;
  roundsToWin: number;
  timeLimit: number;
  friendlyFire: boolean;
  weaponSpawnRate: number;
  suddenDeath: number;
  /** flip a chaos modifier card every round */
  chaos: boolean;
  /** rare hero power-up pickups (M9) */
  heroPowers: boolean;
  /** falling out of the map kills; off = the fighter is thrown back in (shared with the Settings menu / Quick Match) */
  fallDeath: boolean;
  /** dead fighters rise as ghosts and haunt the living (Brawl) */
  ghosts: boolean;
  /**
   * custom start spots per map id, one entry per slot (index = slot number; null / missing = the map's own spawn).
   * Set on the START SPOTS screen (SpawnPlacerScene); a random map always uses the map spawns.
   */
  spawns?: Record<string, (SpawnSpot | null)[]>;
}

export const MAX_SLOTS = 10;

export const MODE_ORDER: GameMode[] = ['brawl', 'deathmatch', 'koth', 'juggernaut', 'gungame', 'coop'];

export function defaultLobby(): LobbyCfg {
  const slots: SlotCfg[] = Array.from({ length: MAX_SLOTS }, (_, i) => ({
    kind: i === 0 ? 'kb0' : i === 1 ? (isTouchDevice() ? 'bot' : 'kb1') : i < 5 ? 'bot' : 'empty',
    team: 0,
    difficulty: 'normal',
    look: i < 2 ? PLAYER_PRESETS[i] : randomAppearance(),
    hero: '',
    form: 0,
  }));
  return { slots, mapId: 'test', mode: 'brawl', roundsToWin: 5, timeLimit: 180, friendlyFire: false, weaponSpawnRate: 1, suddenDeath: 75, chaos: false, heroPowers: true, fallDeath: true, ghosts: true };
}

/** Keyboard player index of a slot kind (kb0 -> 0, kb1 -> 1), else -1. */
export function keyboardIndex(kind: SlotKind): number {
  return kind === 'kb0' ? 0 : kind === 'kb1' ? 1 : -1;
}

export function loadLobby(): LobbyCfg {
  const d = defaultLobby();
  const s = load<Partial<LobbyCfg> | null>('lobby', null);
  const out = s ? { ...d, ...s } : d;
  if (s) out.slots = d.slots.map((def, i) => ({ ...def, ...(s.slots?.[i] ?? {}) }));
  // keyboard players' fighters come from their title-screen profile
  for (const slot of out.slots) {
    const k = keyboardIndex(slot.kind);
    if (k >= 0) {
      slot.hero = profiles[k].hero;
      slot.abilityHero = profiles[k].abilityHero;
      slot.pokemon = profiles[k].pokemon;
      slot.pokemonTeam = profiles[k].pokemonTeam?.slice();
      slot.look = { ...profiles[k].look };
    }
    if (slot.pokemon !== undefined) slot.pokemon = pokemonSpecies(slot.pokemon);
    if (slot.pokemonTeam !== undefined) slot.pokemonTeam = pokemonTeam(slot.pokemonTeam, pokemonSpecies(slot.pokemon));
  }
  return out;
}

/** The creator changed a slot: keyboard slots write through to the player's profile. */
export function syncSlotToProfile(slot: SlotCfg): void {
  const k = keyboardIndex(slot.kind);
  if (k < 0) return;
  profiles[k].hero = slot.hero;
  profiles[k].abilityHero = slot.abilityHero;
  profiles[k].pokemon = slot.pokemon;
  profiles[k].pokemonTeam = slot.pokemonTeam?.slice();
  profiles[k].look = { ...slot.look };
  saveProfiles();
}

export function saveLobby(c: LobbyCfg): void {
  save('lobby', c);
}

/** The form a slot really starts in: 0 for non-heroes, otherwise its setting capped at the hero's top form. */
export function slotStartForm(s: Pick<SlotCfg, 'hero' | 'abilityHero' | 'form' | 'pokemon'>): number {
  const abilityHero = s.hero || s.abilityHero || '';
  if (!abilityHero) return 0;
  const cap = abilityHero === 'ash' ? pokemonStage(pokemonSpecies(s.pokemon), 0).maxStage : maxLevel(abilityHero);
  return Math.max(0, Math.min(cap, Math.floor(Number(s.form) || 0)));
}

/** Why the lobby can't start yet (null = ready). */
export function lobbyProblem(c: LobbyCfg): string | null {
  const active = c.slots.filter((s) => s.kind !== 'empty');
  if (active.length < 2) return 'NEED AT LEAST 2 FIGHTERS';
  if (c.mode === 'coop') {
    if (!active.some((s) => s.kind === 'bot')) return 'CO-OP NEEDS BOT SLOTS (THE ENEMY WAVES)';
    if (!active.some((s) => s.kind !== 'bot')) return 'CO-OP NEEDS AT LEAST ONE HUMAN';
  } else if (c.mode !== 'juggernaut' && c.mode !== 'gungame') {
    const teams = new Set(active.map((s, i) => (s.team > 0 ? s.team : 100 + i)));
    if (teams.size < 2) return 'EVERYONE IS ON THE SAME TEAM';
  }
  const inputs = active.filter((s) => s.kind !== 'bot').map((s) => s.kind);
  if (new Set(inputs).size !== inputs.length) return 'TWO SLOTS USE THE SAME CONTROLS';
  return null;
}

/** The custom start spot of slot i on the current map (null = the map's own spawn). */
export function slotSpawn(c: LobbyCfg, i: number): SpawnSpot | null {
  if (c.mapId === 'random') return null;
  const p = c.spawns?.[c.mapId]?.[i];
  return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : null;
}

/** How many active slots have a custom start spot on the current map. */
export function placedSpawns(c: LobbyCfg): number {
  return c.slots.filter((s, i) => s.kind !== 'empty' && slotSpawn(c, i)).length;
}

/** Build the match from the lobby. Humans get P1..P4 labels/colors in slot order. */
export function lobbyToMatch(c: LobbyCfg, seed: number): MatchSceneData {
  const players: PlayerSetup[] = [];
  let human = 0;
  let bot = 0;
  for (const [slotIndex, s] of c.slots.entries()) {
    if (s.kind === 'empty') continue;
    const spawnAt = slotSpawn(c, slotIndex) ?? undefined;
    const isBot = s.kind === 'bot';
    const kb = keyboardIndex(s.kind);
    const label = isBot ? 'B' + ++bot : kb >= 0 ? profiles[kb].name : 'P' + ++human;
    if (!isBot && kb >= 0) human++;
    const color = s.team > 0 ? hexToNum(TEAM_COLORS[s.team]) : isBot ? hexToNum(TEAM_COLORS[0]) : PLAYER_COLORS[(human - 1) % PLAYER_COLORS.length];
    const startForm = slotStartForm(s);
    players.push({
      spawn: { name: label, team: s.team, isBot, upJumps: kb >= 0, hero: s.hero || undefined, abilityHero: s.hero ? undefined : s.abilityHero,
        startForm: startForm || undefined, pokemon: s.hero === 'ash' ? pokemonSpecies(s.pokemon) : undefined,
        pokemonTeam: s.hero === 'ash' ? pokemonTeam(s.pokemonTeam, pokemonSpecies(s.pokemon)) : undefined, spawnAt },
      look: heroLook(s.hero, s.look),
      color,
      label,
      input: s.kind,
      difficulty: s.difficulty,
    });
  }
  return {
    players,
    config: {
      mapId: c.mapId,
      mode: c.mode,
      fighters: players.map((p) => p.spawn),
      roundsToWin: c.roundsToWin,
      timeLimit: c.timeLimit,
      suddenDeath: c.suddenDeath,
      friendlyFire: c.friendlyFire,
      weaponSpawnRate: c.weaponSpawnRate,
      chaos: c.chaos,
      heroPowers: c.heroPowers,
      fallDeath: c.fallDeath,
      ghosts: c.ghosts !== false,
      impactSlowmo: settings.impactSlowmo,
      seed,
    },
  };
}
