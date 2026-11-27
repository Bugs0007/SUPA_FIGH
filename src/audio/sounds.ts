import type { SfxDef } from './sfxr';

// Every sound in the game, as synth parameters. Tweak freely.

export const SOUNDS: Record<string, SfxDef> = {
  // Many overlapping rising chirps over a crackling discharge: original synthesized "thousand birds".
  chidori: [
    { wave:'noise',freq:6800,highpass:.82,attack:.025,sustain:.16,decay:.2,volume:.22,tremolo:67 },
    ...Array.from({length:14},(_,i)=>({wave:'sine' as const,freq:2100+(i%5)*440,slide:8+(i%3)*2,
      vibDepth:.13,vibSpeed:90+i*7,attack:.003,sustain:.008,decay:.035,delay:i*.022,volume:.15})),
  ],
  chidoriDash: [
    {wave:'noise',freq:7400,highpass:.78,attack:.008,sustain:.25,decay:.5,volume:.19,tremolo:83},
    ...Array.from({length:24},(_,i)=>({wave:'sine' as const,freq:2700+(i%7)*310,slide:7,
      attack:.002,sustain:.006,decay:.027,delay:i*.028,volume:.12,vibDepth:.1,vibSpeed:120})),
  ],
  amaterasu: [
    {wave:'noise',freq:1200,attack:.005,sustain:.04,decay:.26,lowpass:.35,volume:.4},
    {wave:'sine',freq:760,slide:-3,decay:.32,volume:.16,tremolo:38},
  ],
  swing: [{ wave: 'noise', freq: 2400, slide: -1.5, attack: 0.02, sustain: 0.02, decay: 0.08, lowpass: 0.25, volume: 0.22 }],
  punch: [
    { wave: 'noise', freq: 1400, slide: -3, decay: 0.07, lowpass: 0.5, volume: 0.45 },
    { wave: 'sine', freq: 160, slide: -3, decay: 0.1, volume: 0.6 },
  ],
  // blocking: a dull thud on the guard, a bright ting for a perfect block, a crash when the guard breaks
  block: [
    { wave: 'noise', freq: 600, slide: -2, decay: 0.06, lowpass: 0.3, volume: 0.4 },
    { wave: 'sine', freq: 190, slide: -1.5, decay: 0.08, volume: 0.45 },
    { wave: 'square', freq: 900, slide: -2, decay: 0.02, duty: 0.3, volume: 0.07 },
  ],
  parry: [
    { wave: 'sine', freq: 1900, slide: 0.3, decay: 0.26, vibDepth: 0.02, vibSpeed: 30, volume: 0.24 },
    { wave: 'sine', freq: 2850, decay: 0.18, delay: 0.01, volume: 0.14 },
    { wave: 'noise', freq: 5200, highpass: 0.6, decay: 0.04, volume: 0.15 },
  ],
  reflect: [
    { wave: 'sine', freq: 140, slide: 3.2, decay: 0.2, punch: 0.4, volume: 0.55 },
    { wave: 'sine', freq: 620, slide: 2.4, decay: 0.16, vibDepth: 0.05, vibSpeed: 22, volume: 0.28 },
    { wave: 'noise', freq: 3600, highpass: 0.5, decay: 0.05, volume: 0.14 },
  ],
  boing: [
    { wave: 'sine', freq: 180, slide: 5, decay: 0.34, punch: 0.5, vibDepth: 0.12, vibSpeed: 16, volume: 0.6 },
    { wave: 'triangle', freq: 330, slide: 3.4, decay: 0.3, delay: 0.03, vibDepth: 0.1, vibSpeed: 24, volume: 0.35 },
    { wave: 'noise', freq: 2800, highpass: 0.5, decay: 0.05, volume: 0.16 },
  ],
  guardBreak: [

    { wave: 'noise', freq: 1200, slide: -1.5, punch: 0.8, decay: 0.35, lowpass: 0.6, volume: 0.6 },
    { wave: 'noise', freq: 5000, highpass: 0.6, decay: 0.3, tremolo: 30, delay: 0.02, volume: 0.28 },
    { wave: 'sine', freq: 210, slide: -2.5, decay: 0.25, volume: 0.6 },
  ],
  kick: [
    { wave: 'noise', freq: 900, slide: -3, decay: 0.1, lowpass: 0.4, volume: 0.5 },
    { wave: 'sine', freq: 120, slide: -3, decay: 0.16, volume: 0.8, punch: 0.3, sustain: 0.02 },
  ],
  pistol: [
    { wave: 'noise', freq: 1800, slide: -2.5, decay: 0.16, sustain: 0.01, punch: 0.6, volume: 0.55 },
    { wave: 'square', freq: 700, slide: -6, decay: 0.05, volume: 0.25 },
  ],
  shotgun: [
    { wave: 'noise', freq: 900, slide: -2, sustain: 0.03, punch: 0.8, decay: 0.34, volume: 0.8, lowpass: 0.7 },
    { wave: 'sine', freq: 95, slide: -2, decay: 0.24, volume: 0.9 },
    { wave: 'noise', freq: 3000, delay: 0.24, decay: 0.05, volume: 0.15 },
    { wave: 'noise', freq: 2200, delay: 0.33, decay: 0.05, volume: 0.15 },
  ],
  empty: [{ wave: 'square', freq: 1600, decay: 0.025, volume: 0.25, duty: 0.3 }],
  ricochet: [{ wave: 'sine', freq: 2600, slide: -1.6, decay: 0.28, vibDepth: 0.04, vibSpeed: 40, volume: 0.25 }],
  impact: [{ wave: 'noise', freq: 2600, slide: -2, decay: 0.05, volume: 0.22 }],
  impactWood: [{ wave: 'noise', freq: 700, slide: -2, decay: 0.06, lowpass: 0.4, volume: 0.3 }],
  glass: [
    { wave: 'noise', freq: 6000, decay: 0.35, highpass: 0.6, volume: 0.35, tremolo: 30 },
    { wave: 'sine', freq: 3200, slide: 1, decay: 0.12, volume: 0.1, delay: 0.02 },
    { wave: 'sine', freq: 4100, slide: -1, decay: 0.1, volume: 0.1, delay: 0.07 },
  ],
  jump: [{ wave: 'square', freq: 260, slide: 2.2, decay: 0.09, duty: 0.25, volume: 0.1 }],
  land: [{ wave: 'noise', freq: 500, slide: -2, decay: 0.06, lowpass: 0.3, volume: 0.25 }],
  roll: [{ wave: 'noise', freq: 300, attack: 0.03, sustain: 0.1, decay: 0.15, lowpass: 0.2, volume: 0.25 }],
  pickup: [{ wave: 'square', freq: 600, arpMul: 1.5, arpTime: 0.05, decay: 0.12, sustain: 0.03, duty: 0.4, volume: 0.18 }],
  cycle: [{ wave: 'square', freq: 900, decay: 0.03, duty: 0.2, volume: 0.12 }],
  toss: [{ wave: 'noise', freq: 1600, slide: -1, attack: 0.02, decay: 0.12, lowpass: 0.3, volume: 0.2 }],
  bonk: [
    { wave: 'square', freq: 500, slide: -3, decay: 0.08, volume: 0.25 },
    { wave: 'noise', freq: 1200, decay: 0.05, volume: 0.25 },
  ],
  hurt: [{ wave: 'saw', freq: 420, slide: -2.5, decay: 0.12, volume: 0.2 }],
  death: [
    { wave: 'saw', freq: 380, slide: -2.2, decay: 0.45, volume: 0.3, vibDepth: 0.05, vibSpeed: 12 },
    { wave: 'noise', freq: 700, slide: -1.5, decay: 0.3, lowpass: 0.35, volume: 0.35 },
  ],
  thud: [
    { wave: 'sine', freq: 110, slide: -2, decay: 0.14, volume: 0.6 },
    { wave: 'noise', freq: 400, decay: 0.08, lowpass: 0.3, volume: 0.3 },
  ],
  crash: [
    { wave: 'noise', freq: 700, slide: -1.5, decay: 0.28, lowpass: 0.45, punch: 0.8, volume: 0.6 },
    { wave: 'noise', freq: 1800, delay: 0.03, decay: 0.12, lowpass: 0.7, volume: 0.35 },
    { wave: 'sine', freq: 90, slide: -1.2, decay: 0.22, volume: 0.6 },
  ],
  splat: [
    { wave: 'noise', freq: 600, slide: -2, decay: 0.16, lowpass: 0.35, volume: 0.5 },
    { wave: 'sine', freq: 80, slide: -1, decay: 0.15, volume: 0.6 },
  ],
  grab: [{ wave: 'square', freq: 340, slide: -1, decay: 0.07, duty: 0.3, volume: 0.18 }],
  // fall death off: sucked out at the bottom (a rising whoosh), then a falling whistle as the fighter drops back in
  throwIn: [
    { wave: 'noise', freq: 700, slide: 1.8, attack: 0.05, sustain: 0.05, decay: 0.16, lowpass: 0.35, volume: 0.32 },
    { wave: 'sine', freq: 1400, slide: -1.4, attack: 0.02, sustain: 0.08, decay: 0.22, delay: 0.14, volume: 0.13, vibDepth: 0.04, vibSpeed: 22 },
  ],
  throw: [{ wave: 'noise', freq: 1800, slide: -1.2, attack: 0.03, sustain: 0.05, decay: 0.2, lowpass: 0.3, volume: 0.35 }],
  spawn: [
    { wave: 'sine', freq: 1200, slide: 2, decay: 0.12, volume: 0.15 },
    { wave: 'sine', freq: 1800, slide: 2, decay: 0.12, volume: 0.1, delay: 0.06 },
  ],
  break: [
    { wave: 'noise', freq: 900, decay: 0.2, lowpass: 0.5, volume: 0.4 },
    { wave: 'noise', freq: 400, delay: 0.05, decay: 0.15, lowpass: 0.3, volume: 0.3 },
  ],
  magnum: [
    { wave: 'noise', freq: 1200, slide: -2.5, decay: 0.3, sustain: 0.02, punch: 0.9, volume: 0.75, lowpass: 0.6 },
    { wave: 'sine', freq: 120, slide: -2.5, decay: 0.2, volume: 0.8 },
    { wave: 'noise', freq: 2500, delay: 0.12, decay: 0.25, lowpass: 0.2, volume: 0.15 },
  ],
  smg: [
    { wave: 'noise', freq: 2200, slide: -3, decay: 0.08, punch: 0.5, volume: 0.42 },
    { wave: 'square', freq: 500, slide: -6, decay: 0.035, volume: 0.18 },
  ],
  rifle: [
    { wave: 'noise', freq: 1500, slide: -2.5, decay: 0.12, punch: 0.7, volume: 0.55, lowpass: 0.7 },
    { wave: 'sine', freq: 140, slide: -3, decay: 0.08, volume: 0.5 },
  ],
  sniper: [
    { wave: 'noise', freq: 1000, slide: -1.5, sustain: 0.04, punch: 1, decay: 0.55, volume: 0.9, lowpass: 0.7 },
    { wave: 'sine', freq: 80, slide: -1.5, decay: 0.4, volume: 1 },
    { wave: 'noise', freq: 3000, delay: 0.2, decay: 0.6, lowpass: 0.12, volume: 0.25 },
  ],
  minigun: [
    { wave: 'noise', freq: 2000, slide: -3, decay: 0.06, punch: 0.4, volume: 0.38 },
    { wave: 'saw', freq: 220, slide: -4, decay: 0.04, volume: 0.15 },
  ],
  spinup: [{ wave: 'saw', freq: 80, slide: 3, attack: 0.05, sustain: 0.3, decay: 0.1, lowpass: 0.3, volume: 0.3, tremolo: 40 }],
  flame: [{ wave: 'noise', freq: 400, attack: 0.02, sustain: 0.08, decay: 0.1, lowpass: 0.25, volume: 0.35, tremolo: 25 }],
  rocket: [
    { wave: 'noise', freq: 600, slide: 1, attack: 0.02, sustain: 0.15, decay: 0.3, lowpass: 0.35, volume: 0.6 },
    { wave: 'sine', freq: 90, slide: -1, decay: 0.2, volume: 0.6 },
  ],
  flare: [
    { wave: 'noise', freq: 900, slide: -1, punch: 0.6, decay: 0.2, lowpass: 0.4, volume: 0.5 },
    { wave: 'sine', freq: 600, slide: -2, decay: 0.3, volume: 0.2, vibDepth: 0.05, vibSpeed: 30 },
  ],
  explosion: [
    { wave: 'noise', freq: 500, slide: -1.2, sustain: 0.08, punch: 1, decay: 0.9, lowpass: 0.45, volume: 1 },
    { wave: 'sine', freq: 70, slide: -1.5, sustain: 0.05, decay: 0.6, volume: 1 },
    { wave: 'noise', freq: 200, delay: 0.05, decay: 1.1, lowpass: 0.12, volume: 0.6 },
  ],
  explosionSmall: [
    { wave: 'noise', freq: 700, slide: -1.5, punch: 0.8, decay: 0.5, lowpass: 0.5, volume: 0.8 },
    { wave: 'sine', freq: 90, slide: -2, decay: 0.35, volume: 0.8 },
  ],
  kirinExplosion: [
    // Lightning crack, explosive body, low thunder roll and a trailing electrical hiss.
    { wave:'noise',freq:3200,highpass:.62,attack:.001,sustain:.025,decay:.12,punch:.9,volume:.7 },
    { wave:'noise',freq:700,lowpass:.32,sustain:.09,decay:1,punch:1,volume:.85 },
    { wave:'sine',freq:76,slide:-.8,sustain:.08,decay:.85,volume:.9 },
    { wave:'noise',freq:160,delay:.06,lowpass:.08,sustain:.06,decay:1.2,volume:.6 },
    { wave:'noise',freq:2400,highpass:.65,delay:.12,decay:.38,tremolo:45,volume:.2 },
  ],
  ignite: [{ wave: 'noise', freq: 600, slide: 1.5, attack: 0.04, sustain: 0.05, decay: 0.25, lowpass: 0.35, volume: 0.45 }],
  hiss: [{ wave: 'noise', freq: 5000, attack: 0.02, sustain: 0.1, decay: 0.3, highpass: 0.5, volume: 0.25 }],
  clang: [
    { wave: 'square', freq: 820, slide: -0.4, decay: 0.25, duty: 0.3, volume: 0.18, vibDepth: 0.02, vibSpeed: 35 },
    { wave: 'noise', freq: 3000, decay: 0.04, volume: 0.25 },
  ],
  pin: [
    { wave: 'square', freq: 2400, decay: 0.03, duty: 0.2, volume: 0.15 },
    { wave: 'square', freq: 1700, decay: 0.04, duty: 0.2, volume: 0.12, delay: 0.06 },
  ],
  stick: [{ wave: 'sine', freq: 300, slide: -3, decay: 0.08, volume: 0.35 }],
  beep: [{ wave: 'square', freq: 1500, sustain: 0.04, decay: 0.03, duty: 0.5, volume: 0.15 }],
  beep2: [
    { wave: 'square', freq: 2200, sustain: 0.05, decay: 0.02, duty: 0.5, volume: 0.2 },
    { wave: 'square', freq: 2200, sustain: 0.05, decay: 0.02, duty: 0.5, volume: 0.2, delay: 0.1 },
  ],
  powerup: [
    { wave: 'square', freq: 520, arpMul: 1.5, arpTime: 0.06, sustain: 0.12, decay: 0.15, duty: 0.3, volume: 0.18 },
    { wave: 'square', freq: 1040, arpMul: 1.335, arpTime: 0.06, sustain: 0.1, decay: 0.2, duty: 0.3, volume: 0.14, delay: 0.12 },
  ],
  // hero powers (M9)
  transform: [
    { wave: 'saw', freq: 120, slide: 3, attack: 0.05, sustain: 0.15, decay: 0.3, volume: 0.25, vibDepth: 0.06, vibSpeed: 25 },
    { wave: 'noise', freq: 1200, slide: 1, attack: 0.1, sustain: 0.1, decay: 0.3, lowpass: 0.4, volume: 0.3 },
    { wave: 'square', freq: 880, arpMul: 1.5, arpTime: 0.07, sustain: 0.1, decay: 0.2, duty: 0.3, volume: 0.12, delay: 0.25 },
  ],
  powerEnd: [{ wave: 'square', freq: 700, slide: -2.5, decay: 0.25, duty: 0.3, volume: 0.14 }],
  // power-up: a rising charge during the windup, then a deep blast with a bright ring
  powerCharge: [
    { wave: 'saw', freq: 90, slide: 4, attack: 0.1, sustain: 0.5, decay: 0.2, volume: 0.22, vibDepth: 0.08, vibSpeed: 22 },
    { wave: 'square', freq: 440, arpMul: 1.5, arpTime: 0.08, sustain: 0.5, decay: 0.2, duty: 0.3, volume: 0.1, delay: 0.1 },
  ],
  // per-hero power-up transformations (render/PowerUpFx.ts): a charge during the 0.8 s windup, a burst on the reveal
  puNarutoCharge: [
    { wave: 'noise', freq: 900, slide: 2, attack: 0.3, sustain: 0.35, decay: 0.2, lowpass: 0.4, volume: 0.24, tremolo: 14 },
    { wave: 'saw', freq: 110, slide: 2.6, attack: 0.2, sustain: 0.45, decay: 0.2, volume: 0.18, vibDepth: 0.1, vibSpeed: 12 },
    { wave: 'square', freq: 520, arpMul: 1.5, arpTime: 0.1, sustain: 0.3, decay: 0.2, duty: 0.25, volume: 0.07, delay: 0.35 },
  ],
  puNarutoBurst: [
    { wave: 'noise', freq: 700, slide: -1, attack: 0.005, sustain: 0.1, decay: 0.5, lowpass: 0.45, volume: 0.45 },
    { wave: 'saw', freq: 190, slide: -1.2, attack: 0.01, sustain: 0.12, decay: 0.35, volume: 0.2, vibDepth: 0.15, vibSpeed: 30 },
    { wave: 'sine', freq: 120, slide: -2, decay: 0.4, punch: 0.4, volume: 0.5 },
  ],
  puSasukeCharge: [
    { wave: 'noise', freq: 6000, highpass: 0.8, attack: 0.05, sustain: 0.55, decay: 0.2, volume: 0.16, tremolo: 50 },
    { wave: 'saw', freq: 70, slide: 2, attack: 0.3, sustain: 0.4, decay: 0.2, volume: 0.18 },
    ...Array.from({ length: 8 }, (_, i) => ({ wave: 'sine' as const, freq: 2300 + (i % 4) * 380, slide: 7, attack: 0.002, sustain: 0.01, decay: 0.03, delay: 0.3 + i * 0.05, volume: 0.1 })),
  ],
  puSasukeBurst: [
    { wave: 'noise', freq: 5000, highpass: 0.6, decay: 0.3, volume: 0.3 },
    { wave: 'sine', freq: 90, slide: -2, decay: 0.45, punch: 0.4, volume: 0.5 },
    { wave: 'square', freq: 1500, slide: -2, decay: 0.12, duty: 0.3, volume: 0.1 },
    { wave: 'sine', freq: 1900, decay: 0.25, delay: 0.02, volume: 0.1 },
  ],
  puLuffyCharge: [
    { wave: 'noise', freq: 3000, highpass: 0.5, attack: 0.1, sustain: 0.5, decay: 0.2, volume: 0.17 },
    { wave: 'sine', freq: 200, slide: 3, decay: 0.25, vibDepth: 0.2, vibSpeed: 12, volume: 0.3, delay: 0.3 },
  ],
  puLuffyBurst: [
    { wave: 'sine', freq: 160, slide: 4, decay: 0.42, punch: 0.5, vibDepth: 0.15, vibSpeed: 14, volume: 0.55 },
    { wave: 'noise', freq: 1500, lowpass: 0.4, decay: 0.35, volume: 0.35 },
    { wave: 'triangle', freq: 400, slide: 2.5, decay: 0.3, delay: 0.05, vibDepth: 0.1, vibSpeed: 20, volume: 0.25 },
  ],
  // Ultra Instinct dodge: a soft airy whoosh; Ichigo's Shunpo: a sharp cut
  uiWhoosh: [
    { wave: 'noise', freq: 2600, slide: -1.2, highpass: 0.3, attack: 0.03, sustain: 0.04, decay: 0.18, lowpass: 0.5, volume: 0.22 },
    { wave: 'sine', freq: 1400, slide: 1.2, decay: 0.18, vibDepth: 0.03, vibSpeed: 18, volume: 0.06 },
  ],
  shunpo: [
    { wave: 'noise', freq: 7000, slide: -3, highpass: 0.7, attack: 0.002, decay: 0.07, volume: 0.3 },
    { wave: 'square', freq: 2400, slide: -4, decay: 0.05, duty: 0.2, volume: 0.06 },
  ],
  puIchigoCharge: [
    { wave: 'saw', freq: 55, slide: 2.2, attack: 0.3, sustain: 0.45, decay: 0.2, volume: 0.22, vibDepth: 0.08, vibSpeed: 9 },
    { wave: 'noise', freq: 500, slide: 1.5, attack: 0.25, sustain: 0.4, decay: 0.2, lowpass: 0.3, volume: 0.3, tremolo: 9 },
  ],
  puIchigoBurst: [
    { wave: 'noise', freq: 900, slide: -1.2, decay: 0.55, lowpass: 0.45, volume: 0.5 },
    { wave: 'saw', freq: 95, slide: -0.8, attack: 0.01, sustain: 0.1, decay: 0.45, volume: 0.25, vibDepth: 0.2, vibSpeed: 22 },
    { wave: 'sine', freq: 70, slide: -1, decay: 0.45, punch: 0.5, volume: 0.55 },
  ],
  puUiCharge: [
    { wave: 'sine', freq: 660, slide: 0.6, attack: 0.3, sustain: 0.4, decay: 0.2, volume: 0.12, vibDepth: 0.02, vibSpeed: 6 },
    { wave: 'sine', freq: 990, slide: 0.6, attack: 0.35, sustain: 0.35, decay: 0.2, volume: 0.08, delay: 0.1 },
    { wave: 'noise', freq: 3000, highpass: 0.6, attack: 0.3, sustain: 0.4, decay: 0.2, volume: 0.06 },
  ],
  puUiBurst: [
    { wave: 'sine', freq: 1320, decay: 0.9, volume: 0.16, vibDepth: 0.01, vibSpeed: 5 },
    { wave: 'sine', freq: 1980, decay: 0.7, delay: 0.04, volume: 0.1 },
    { wave: 'noise', freq: 1600, slide: -1, decay: 0.4, lowpass: 0.4, volume: 0.25 },
    { wave: 'sine', freq: 110, slide: -1, decay: 0.35, volume: 0.35 },
  ],
  // Gear Fifth: the drums of liberation

  puDrum: [
    { wave: 'sine', freq: 78, slide: -1, decay: 0.18, punch: 0.6, volume: 0.75 },
    { wave: 'noise', freq: 400, lowpass: 0.3, decay: 0.06, volume: 0.3 },
  ],
  puGokuCharge: [
    { wave: 'noise', freq: 200, lowpass: 0.2, attack: 0.2, sustain: 0.6, decay: 0.2, volume: 0.45, tremolo: 20 },
    { wave: 'saw', freq: 60, slide: 2.5, attack: 0.3, sustain: 0.5, decay: 0.2, volume: 0.2, vibDepth: 0.05, vibSpeed: 30 },
    { wave: 'square', freq: 330, slide: 1.5, attack: 0.4, sustain: 0.3, decay: 0.15, duty: 0.4, volume: 0.06 },
  ],
  puGokuBurst: [
    { wave: 'noise', freq: 1100, slide: -1.5, decay: 0.6, lowpass: 0.5, volume: 0.5 },
    { wave: 'sine', freq: 80, slide: -1, decay: 0.5, punch: 0.5, volume: 0.6 },
    { wave: 'square', freq: 660, arpMul: 2, arpTime: 0.06, decay: 0.3, duty: 0.5, volume: 0.1, delay: 0.04 },
  ],
  powerBurst: [

    { wave: 'noise', freq: 900, slide: -1.5, attack: 0.005, sustain: 0.05, decay: 0.4, lowpass: 0.5, volume: 0.4 },
    { wave: 'sine', freq: 150, slide: -2, attack: 0.005, sustain: 0.05, decay: 0.35, volume: 0.45 },
    { wave: 'square', freq: 1320, arpMul: 1.5, arpTime: 0.05, decay: 0.25, duty: 0.3, volume: 0.14, delay: 0.03 },
  ],

  powerSpawn: [
    { wave: 'sine', freq: 900, slide: 1.5, sustain: 0.1, decay: 0.3, volume: 0.2, vibDepth: 0.05, vibSpeed: 20 },
    { wave: 'square', freq: 1800, decay: 0.05, duty: 0.2, volume: 0.1, delay: 0.15 },
  ],
  clone: [{ wave: 'noise', freq: 2000, slide: -2, attack: 0.01, decay: 0.12, lowpass: 0.5, volume: 0.3 }],
  // Goku's instant transmission: a rising chirp and a soft pop
  blink: [
    { wave: 'square', freq: 1500, slide: -3, decay: 0.09, duty: 0.25, volume: 0.16 },
    { wave: 'sine', freq: 700, slide: 2.5, attack: 0.01, decay: 0.12, volume: 0.28, delay: 0.04 },
    { wave: 'noise', freq: 4000, decay: 0.05, highpass: 0.6, volume: 0.15, delay: 0.05 },
  ],
  // Naruto's chakra feet sticking to a wall
  chakraStick: [{ wave: 'sine', freq: 420, slide: 1.2, decay: 0.1, volume: 0.22, vibDepth: 0.06, vibSpeed: 30 }],
  chakraBlast: [
    { wave: 'saw', freq: 90, slide: 0.5, attack: 0.02, sustain: 0.1, decay: 0.3, volume: 0.4, vibDepth: 0.1, vibSpeed: 30 },
    { wave: 'noise', freq: 700, slide: -1, sustain: 0.05, decay: 0.3, lowpass: 0.4, volume: 0.35 },
  ],
  stretch: [{ wave: 'sine', freq: 300, slide: 3, decay: 0.14, volume: 0.35, vibDepth: 0.1, vibSpeed: 40 }],
  snap: [{ wave: 'sine', freq: 900, slide: -4, decay: 0.08, volume: 0.3 }],
  // hero base abilities (D51)
  flyUp: [
    { wave: 'noise', freq: 900, slide: 1.2, attack: 0.04, sustain: 0.06, decay: 0.2, lowpass: 0.35, volume: 0.3 },
    { wave: 'sine', freq: 220, slide: 1.5, attack: 0.03, decay: 0.22, volume: 0.22, vibDepth: 0.05, vibSpeed: 25 },
  ],
  flyDown: [{ wave: 'noise', freq: 1200, slide: -1.5, attack: 0.02, decay: 0.16, lowpass: 0.3, volume: 0.22 }],
  rasengan: [
    { wave: 'saw', freq: 160, slide: 1.2, attack: 0.05, sustain: 0.12, decay: 0.08, volume: 0.22, vibDepth: 0.25, vibSpeed: 45 },
    { wave: 'noise', freq: 3000, attack: 0.05, sustain: 0.1, decay: 0.1, highpass: 0.4, volume: 0.12, tremolo: 40 },
  ],
  rasenganHit: [
    { wave: 'saw', freq: 300, slide: -1.5, sustain: 0.08, decay: 0.3, volume: 0.35, vibDepth: 0.3, vibSpeed: 50 },
    { wave: 'noise', freq: 1500, slide: -2, sustain: 0.05, decay: 0.35, lowpass: 0.5, volume: 0.45 },
    { wave: 'sine', freq: 110, slide: -2, decay: 0.25, volume: 0.7, punch: 0.3 },
  ],
  // two Rasengan / Chidori orbs meeting: a cracking boom with a whining spiral and a crackle on top
  orbClash: [
    { wave: 'sine', freq: 80, slide: -1.5, sustain: 0.06, decay: 0.45, volume: 0.8, punch: 0.5 },
    { wave: 'noise', freq: 2200, slide: -2.5, sustain: 0.08, decay: 0.5, lowpass: 0.6, volume: 0.5 },
    { wave: 'saw', freq: 620, slide: -2, sustain: 0.05, decay: 0.35, volume: 0.25, vibDepth: 0.35, vibSpeed: 55 },
    { wave: 'square', freq: 2600, slide: -3, decay: 0.12, duty: 0.3, volume: 0.12, delay: 0.03, tremolo: 60 },
  ],
  rubberSnap: [
    { wave: 'sine', freq: 500, slide: 4, decay: 0.07, volume: 0.3 },
    { wave: 'square', freq: 200, slide: 2, decay: 0.1, duty: 0.3, volume: 0.12, delay: 0.04 },
  ],
  steam: [{ wave: 'noise', freq: 5000, attack: 0.03, sustain: 0.1, decay: 0.2, highpass: 0.5, volume: 0.18 }],
  kiCharge: [{ wave: 'sine', freq: 300, slide: 2.5, attack: 0.1, sustain: 0.6, decay: 0.2, volume: 0.18, vibDepth: 0.08, vibSpeed: 30 }],
  kiBlast: [
    { wave: 'square', freq: 1200, slide: -2, decay: 0.15, duty: 0.4, volume: 0.2 },
    { wave: 'noise', freq: 2500, slide: -2, decay: 0.12, volume: 0.25 },
  ],
  energyHit: [
    { wave: 'noise', freq: 1600, slide: -3, decay: 0.14, volume: 0.45 },
    { wave: 'sine', freq: 200, slide: -3, decay: 0.18, volume: 0.6, punch: 0.4 },
    { wave: 'square', freq: 2400, slide: -4, decay: 0.06, duty: 0.3, volume: 0.1 },
  ],
  heal: [{ wave: 'sine', freq: 600, slide: 1.2, sustain: 0.1, decay: 0.25, volume: 0.3, vibDepth: 0.04, vibSpeed: 18 }],
  jet: [{ wave: 'noise', freq: 300, sustain: 0.06, decay: 0.05, lowpass: 0.3, volume: 0.25 }],
  crate: [
    { wave: 'noise', freq: 600, decay: 0.25, lowpass: 0.4, volume: 0.5 },
    { wave: 'sine', freq: 140, slide: -2, decay: 0.12, volume: 0.4 },
  ],
  uiMove: [{ wave: 'square', freq: 880, decay: 0.035, duty: 0.25, volume: 0.12 }],
  uiOk: [{ wave: 'square', freq: 660, arpMul: 2, arpTime: 0.05, sustain: 0.04, decay: 0.1, duty: 0.25, volume: 0.15 }],
  uiBack: [{ wave: 'square', freq: 500, slide: -2, decay: 0.08, duty: 0.25, volume: 0.13 }],
  roundStart: [
    { wave: 'square', freq: 440, sustain: 0.08, decay: 0.05, duty: 0.3, volume: 0.15 },
    { wave: 'square', freq: 660, sustain: 0.08, decay: 0.05, duty: 0.3, volume: 0.15, delay: 0.12 },
    { wave: 'square', freq: 880, sustain: 0.16, decay: 0.2, duty: 0.3, volume: 0.18, delay: 0.24 },
  ],
  countTick: [{ wave: 'square', freq: 520, sustain: 0.06, decay: 0.08, duty: 0.4, volume: 0.2 }],
  fightGo: [
    { wave: 'square', freq: 330, slide: 1.5, sustain: 0.1, decay: 0.1, duty: 0.3, volume: 0.22 },
    { wave: 'square', freq: 660, sustain: 0.2, decay: 0.25, duty: 0.3, volume: 0.22, delay: 0.05 },
    { wave: 'noise', freq: 400, decay: 0.2, lowpass: 0.3, volume: 0.3 },
  ],
  roundEnd: [

    { wave: 'square', freq: 880, sustain: 0.08, decay: 0.05, duty: 0.4, volume: 0.15 },
    { wave: 'square', freq: 660, sustain: 0.08, decay: 0.05, duty: 0.4, volume: 0.15, delay: 0.12 },
    { wave: 'square', freq: 990, sustain: 0.3, decay: 0.3, duty: 0.4, volume: 0.18, delay: 0.24 },
  ],
  slowmo: [{ wave: 'sine', freq: 180, slide: -1.2, attack: 0.05, sustain: 0.2, decay: 0.6, volume: 0.35, vibDepth: 0.03, vibSpeed: 5 }],
  announce: [
    { wave: 'sine', freq: 90, slide: -0.5, sustain: 0.1, decay: 0.4, volume: 0.6 },
    { wave: 'noise', freq: 200, decay: 0.3, lowpass: 0.15, volume: 0.3 },
  ],
};
