import type { Appearance } from './appearance';
import type { PixelCanvas } from './canvas';
import type { FrameMeta, Pose } from './fighterArt';
import type { HeroArt } from './heroArt';

/**
 * Jiren (Pride Troopers), third pass: SIDE VIEW like every other hero (profile facing right, mirrored by the rig).
 * Same height and leg length as Vegeta; only a little broader: a deeper chest, thick red arms (3 px), a small bald
 * egg head in profile with one angry slanted eye. Black high collar and shoulder yoke, a BRIGHT RED torso whose lower
 * edge slopes down to the front (the red V seen from the side), long white gloves, black pants and boots.
 * He has his own body poses (JIREN_POSE_OVERRIDES), two extra head frames (eyes wide for Eye Force, eyes shut for
 * meditation) and three extra arm frames (open palm, braced arm, fist at the hip). fighterArt.ts uses all of them
 * only for design 'jiren'.
 */
export const JIREN_GLOVE = '#f4f4f8';
const SKIN = '#d9d2e0';
const SKIN_SHADE = '#b8aec8';
const RED = '#e01818';
const RED_SHADE = '#a01010';
const RED_LIGHT = '#ff5a4a';
const SUIT = '#1c1a22';
const SUIT_LIGHT = '#34303e';
const BOOT = '#2c2834';
const INK = '#14111a';

export const JIREN_ART: HeroArt = {
  look: {
    design: 'jiren', form: 0, skin: SKIN, hair: 'none', hairColor: SUIT, face: 'plain',
    hat: 'none', hatColor: SUIT, top: 'openvest', topColor: RED, accentColor: SUIT,
    pantsColor: SUIT, shoesColor: BOOT, eyes: '#1a1620', trim: SUIT,
  },
  forms: [
    { eyes: '#1a1620', skin: SKIN },
    { eyes: '#2a1216', skin: '#dcd4e2' },
    { eyes: '#ff3a2a', skin: '#ded6e4', topColor: '#ea1c1c' },
    { eyes: '#ff2020', skin: '#e2dae6', topColor: '#f02424' },
  ],
  // grey-white (meditation) to red-white; lightning only in the last form
  fx: [
    { aura: ['#9c98b4', '#f2f0fa'], tails: 0, tailColors: ['#fff', '#fff'], power: 1 },
    { aura: ['#c43040', '#ffe2dc'], tails: 0, tailColors: ['#fff', '#fff'], power: 2 },
    { aura: ['#e02828', '#ffd8d0'], tails: 0, tailColors: ['#fff', '#fff'], power: 3 },
    { aura: ['#ff2020', '#ffffff'], tails: 0, tailColors: ['#fff', '#fff'], power: 4, extra: 'lightning' },
  ],
};

/** Jiren's own head frames after the shared normal / hurt / dead ones. */
export const JIREN_HEAD = { EYE_FORCE: 3, CLOSED: 4 } as const;
export const JIREN_HEAD_FRAMES = 5;

// ------------------------------------------------------------------ poses

/** Jiren's chest is 2 rows taller than the shared rig; the hips and legs stay where Vegeta's are. */
const CHEST = 2;

function leg(hx: number, hy: number, kdx: number, kdy: number, fdx: number, fdy: number): Pose['back'] {
  return { hx, hy, kx: hx + kdx, ky: hy + kdy, fx: hx + fdx, fy: Math.min(30, hy + fdy) };
}

/** The shared stand() with Jiren's taller chest: hips at x 14 / 16, the same leg length as everyone. */
function stand(hipY: number, torsoH: number, lean: number, b: [number, number, number, number], f: [number, number, number, number]): Pose {
  const hy = hipY + 1;
  return { hipY, torsoH, lean, back: leg(14, hy, ...b), front: leg(16, hy, ...f) };
}

/** Any shared pose with Jiren's taller chest (the hips, legs and feet do not move). */
export function jirenTallPose(p: Pose): Pose {
  return p.special || p.torsoH < 6 ? p : { ...p, torsoH: p.torsoH + CHEST };
}

/**
 * Jiren's body poses by shared frame index (the frame indices keep their meaning, so the renderer and the sheet
 * format do not change). Stoic: feet planted, the torso barely turns.
 */
export const JIREN_POSE_OVERRIDES: Record<number, Pose> = {
  0: stand(23, 10, 0, [-1, 3, -2, 6], [1, 3, 2, 6]), // IDLE0: upright, feet a little apart
  1: stand(23, 10, 0, [-1, 3, -2, 6], [1, 3, 2, 6]), // IDLE1: still (no breathing bob)
  32: stand(23, 10, 0, [-1, 3, -2, 6], [1, 3, 2, 6]), // IDLE2
  29: stand(23, 10, -1, [-2, 3, -3, 6], [2, 3, 2, 6]), // WINDUP: weight back a little
  22: stand(24, 10, 1, [-2, 3, -4, 6], [3, 2, 4, 6]), // PUNCH: rear foot planted
  30: stand(24, 10, 1, [-3, 3, -5, 6], [2, 2, 3, 6]), // CROSS
  31: stand(24, 10, 1, [-3, 3, -5, 6], [3, 2, 4, 6]), // UPPER (3rd straight)
  18: stand(24, 10, 2, [-3, 3, -6, 6], [4, 2, 5, 6]), // KICK frame = the heavy 4th straight punch (lunge, both feet down)
  21: stand(24, 10, 0, [-3, 2, -5, 6], [3, 2, 5, 6]), // AIM = palm thrust stance: legs wide and planted
  40: stand(25, 9, 1, [-3, 2, -4, 5], [2, 2, 3, 5]), // GUARD
  // HOVER = meditation, side view: thighs forward, shins crossed under him
  26: { hipY: 24, torsoH: 10, lean: 0, back: leg(14, 25, 5, 1, 2, 3), front: leg(16, 25, 5, 1, 0, 3) },
};

/** Shoulders in profile: the near shoulder a little in front of the neck, the far one behind it. */
export function jirenMeta(m: FrameMeta): FrameMeta {
  return { ...m, shX: m.shX + 1, shY: m.shY + 1, bshX: m.bshX - 1, bshY: m.bshY + 1 };
}

// ------------------------------------------------------------------ head

/**
 * Small bald egg head in PROFILE, facing right like Goku's: one angry slanted eye under a thick brow that slopes
 * down to the front, a tiny flat nose bump, a flat grim mouth and a flat round ear. Neck anchor (8, 13).
 * mode 0 normal, 1 hurt, 2 dead, 3 Eye Force (eye wide, white-red), 4 meditation (eye shut).
 * Forms 3 and 4 make the eye glow red-white.
 */
export function drawJirenHead(pc: PixelCanvas, x: number, y: number, a: Appearance, mode = 0): void {
  pc.clearRect(x, y, 16, 16);
  const skin = a.skin;
  // tall egg: crown at row 4, chin at row 12, the face on the right (x 11), the back of the skull on the left (x 4)
  const rows: [number, number, number][] = [
    [4, 6, 9], [5, 5, 10], [6, 4, 11], [7, 4, 11], [8, 4, 11], [9, 4, 11], [10, 5, 11], [11, 5, 11], [12, 6, 10],
  ];
  for (const [r, x0, x1] of rows) {
    pc.rect(x + x0, y + r, x1 - x0 + 1, 1, skin);
    pc.set(x + x0, y + r, SKIN_SHADE); // back of the skull in shade
  }
  pc.rect(x + 6, y + 5, 2, 1, '#f6f2fc'); // bald shine
  pc.set(x + 12, y + 9, skin); // tiny flat nose bump
  pc.set(x + 11, y + 10, SKIN_SHADE); // under the nose
  pc.rect(x + 7, y + 12, 2, 1, SKIN_SHADE); // jaw line
  // flat round ear
  pc.rect(x + 6, y + 8, 2, 2, SKIN_SHADE);
  pc.set(x + 6, y + 9, '#9a90ae');
  const f = a.form ?? 0;
  const glow = f >= 3;
  const brow = '#241e2c';
  if (mode === 2) {
    // dead: an X for the eye
    pc.set(x + 9, y + 7, INK); pc.set(x + 11, y + 7, INK); pc.set(x + 10, y + 8, INK);
    pc.set(x + 9, y + 9, INK); pc.set(x + 11, y + 9, INK);
  } else if (mode === 1) {
    // hurt: the eye squeezed shut, the brow pinched
    pc.rect(x + 9, y + 8, 2, 1, INK); pc.set(x + 11, y + 7, INK);
    pc.rect(x + 9, y + 6, 2, 1, brow);
  } else if (mode === 4) {
    // meditation: a calm shut eye (a short line curving down), the brow relaxed and level
    pc.rect(x + 9, y + 8, 2, 1, INK); pc.set(x + 11, y + 9, INK);
    pc.rect(x + 8, y + 6, 4, 1, brow);
  } else if (mode === 3) {
    // Eye Force: the eye snaps wide open, white with a red core, the brow jumps up
    pc.rect(x + 9, y + 7, 3, 2, '#ffffff');
    pc.set(x + 10, y + 8, '#ff2a2a');
    pc.set(x + 11, y + 7, '#ff8a7a');
    pc.rect(x + 8, y + 5, 4, 1, brow);
  } else {
    // one small angry eye under a thick brow that slopes down to the front (the brow ends on the eye)
    const eye = glow ? '#ff2a2a' : '#100c14';
    pc.rect(x + 10, y + 8, 2, 1, eye);
    if (glow) pc.set(x + 11, y + 8, '#ffffff'); // white-hot core in forms 3 and 4
    pc.set(x + 10, y + 9, '#9a90b4'); // lower lid
    pc.set(x + 8, y + 6, brow);
    pc.rect(x + 9, y + 7, 2, 1, brow);
  }
  pc.rect(x + 10, y + 11, 2, 1, '#3a3346'); // grim flat mouth
}

// ------------------------------------------------------------------ body

/** Torso edges in profile by row from the top (back edge, front edge, px from the neck line). */
const BACK = [-3, -4, -4, -4, -4, -3, -3];
const FRONT = [1, 3, 4, 4, 3, 3, 2];

/** Legs, then the torso in profile: black collar and yoke, a red chest whose lower edge slopes down to the front. */
export function drawJirenBody(pc: PixelCanvas, ox: number, oy: number, pose: Pose, a: Appearance): void {
  const f = a.form ?? 0;
  const red = a.topColor;
  // long black legs (thigh 3 px, shin 2 px), the far leg darker; boots point forward
  const legs: [Pose['back'], string][] = [[pose.back, '#121016'], [pose.front, SUIT]];
  for (const [l, col] of legs) {
    seg(pc, ox, oy, l.hx, l.hy, l.kx, l.ky, col, 3);
    seg(pc, ox, oy, l.kx, l.ky, l.fx, l.fy - 1, col, 2);
    clipRect(pc, ox, oy, l.fx - 1, l.fy, 4, 2, BOOT);
    clipRect(pc, ox, oy, l.fx + 2, l.fy, 1, 1, '#4a4454');
  }
  const top = pose.hipY - pose.torsoH;
  const n = pose.torsoH; // rows 0..n, row n is the belt
  const neckX = ox + 16 + pose.lean;
  // high black collar behind the jaw
  pc.rect(neckX - 2, oy + top - 1, 3, 1, SUIT);
  for (let k = 0; k <= n; k++) {
    const r = top + k;
    const t = n > 0 ? (pose.hipY - r) / n : 0;
    const cx = ox + 16 + Math.round(pose.lean * t + (pose.hipShift ?? 0) * (1 - t));
    const y = oy + r;
    const i = Math.min(k, BACK.length - 1);
    const x0 = cx + BACK[i];
    const x1 = cx + FRONT[i];
    pc.rect(x0, y, x1 - x0 + 1, 1, SUIT);
    if (k === n || k < 2) continue; // the black belt, the black collar and yoke
    // red from row 2 (the yoke still covers the shoulder blade); over the last 2 rows the lower red edge slopes
    // down to the front: the point of the red V, seen from the side
    const v = k - (n - 2);
    const from = k === 2 ? cx - 1 : v < 0 ? x0 : v === 0 ? x0 + 2 : x1 - 2;
    pc.rect(from, y, x1 - from + 1, 1, red);
    if (k > 2) pc.set(from, y, RED_SHADE); // back edge shade
    if (k === 2) pc.set(cx - 2, y, SUIT_LIGHT); // lower edge of the black yoke
    if (k === 3) pc.rect(cx + 1, y, 2, 1, RED_LIGHT); // light across the top of the chest
    if (k === 5) pc.set(x1, y, RED_SHADE); // under the pec
    if (k === n - 4 && x1 - 1 > from) pc.set(x1 - 1, y, RED_SHADE); // abs line
  }
  if (f >= 3) {
    // the suit starts to shred: pale torn spots on the chest and the yoke
    pc.set(neckX - 2, oy + top + 1, a.skin);
    pc.set(neckX + 2, oy + top + 5, '#f0d8d8');
    if (f >= 4) {
      pc.set(neckX - 1, oy + top + 6, '#f0d8d8');
      pc.set(neckX + 1, oy + top + 2, a.skin);
    }
  }
}

/** Filled rect, clipped to the 32x32 frame at (ox, oy). */
function clipRect(pc: PixelCanvas, ox: number, oy: number, x: number, y: number, w: number, h: number, col: string): void {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
    if (xx >= 0 && yy >= 0 && xx < 32 && yy < 32) pc.set(ox + xx, oy + yy, col);
  }
}

/** A thick line (centred squares) in frame px, clipped to the frame so nothing bleeds into the next frame. */
function seg(pc: PixelCanvas, ox: number, oy: number, x0: number, y0: number, x1: number, y1: number, col: string, thick: number): void {
  const steps = Math.max(1, Math.abs(x1 - x0), Math.abs(y1 - y0));
  const o = Math.floor((thick - 1) / 2);
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(x0 + (x1 - x0) * i / steps);
    const y = Math.round(y0 + (y1 - y0) * i / steps);
    clipRect(pc, ox, oy, x - o, y - o, thick, thick, col);
  }
}

// ------------------------------------------------------------------ arms

/** Jiren's extra arm frames, after the two shared guard arms on the extra arm row. Paths are px from the shoulder. */
export const JIREN_ARM_PATHS: [number, number][][] = [
  // 0 open palm forward (Power Impact / energy wave): a straight arm, the palm is added by paintJirenPalm
  [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0]],
  // 1 braced across the chest: elbow down, forearm level and forward under the palm arm
  [[0, 0], [0, 1], [1, 2], [1, 3], [2, 4], [3, 4], [4, 4], [5, 4], [6, 4], [7, 3]],
  // 2 fist chambered at the hip: elbow back and down, fist by the hip
  [[0, 0], [-1, 1], [-1, 2], [-2, 3], [-2, 4], [-1, 5], [0, 6], [1, 6]],
];

/** Arm colours: red sleeve to the wrist, the last 2 points are the long white glove (with the 3 px thickness). */
export function jirenArmColor(i: number, len: number, a: Appearance): string {
  const cuff = 2;
  return i > len - cuff ? JIREN_GLOVE : i === 0 ? RED_SHADE : a.topColor;
}

/** Open palm at the end of arm path 0, seen from the side: fingers up and forward, the thumb on top. */
export function paintJirenPalm(pc: PixelCanvas, ox: number, oy: number): void {
  const px = ox + 8 + 6;
  const py = oy + 8;
  pc.rect(px, py - 2, 2, 4, JIREN_GLOVE);
  pc.set(px + 2, py - 2, JIREN_GLOVE); // fingers point up and forward
  pc.set(px + 2, py, JIREN_GLOVE);
  pc.set(px - 1, py - 2, JIREN_GLOVE); // thumb
  pc.set(px + 1, py, '#c8c4d8'); // palm crease
}
