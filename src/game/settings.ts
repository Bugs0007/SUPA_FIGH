import { isTouchDevice } from './display';
import { load, save } from './storage';

export interface Settings {
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  /** 0..1 screen shake intensity */
  screenShake: number;
  gore: boolean;
  damageNumbers: boolean;
  fullscreen: boolean;
  /** default bot skill for quick matches */
  botDifficulty: 'easy' | 'normal' | 'hard' | 'expert';
  /** number of bots in a quick match from the title screen */
  quickBots: number;
  /** instant replay of every round-ending kill */
  replays: boolean;
  /** LAN play: run your own fighter ahead of the server so it reacts at once (D77); off = it is drawn as the server reports it */
  netPrediction: boolean;
  /** quick match from the title: map id or 'random', and 1 or 2 keyboard players */
  quickMap: string;
  quickPlayers: number;
  /** falling out of the map kills (Quick Match; Match Setup's FALL DEATH rule is kept in step with it) */
  fallDeath: boolean;
  /** brief slow-motion on huge hits and kills (the sim plays it; LAN follows the server) */
  impactSlowmo: boolean;
  /** opacity of the on-screen buttons on phones and tablets, 0.2..1 */
  touchOpacity: number;
}

const DEFAULTS: Settings = {
  masterVolume: 0.8,
  sfxVolume: 0.9,
  musicVolume: 0.5,
  screenShake: 1,
  gore: true,
  damageNumbers: true,
  fullscreen: false,
  botDifficulty: 'normal',
  quickBots: 3,
  replays: true,
  netPrediction: true,
  quickMap: 'test',
  // a phone has one set of controls
  quickPlayers: isTouchDevice() ? 1 : 2,
  fallDeath: true,
  impactSlowmo: true,
  touchOpacity: 1,

};

export const settings: Settings = load('settings', DEFAULTS);

export function saveSettings(): void {
  save('settings', settings);
}
