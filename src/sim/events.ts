// Events the simulation emits each tick. The renderer/audio/HUD drain them for juice and UI.
// The sim itself never plays sounds or spawns visuals.

export type HitKind = 'bullet' | 'melee' | 'kick' | 'throw' | 'bodyslam' | 'fall' | 'splat' | 'water' | 'explosion' | 'fire' | 'drain' | 'hazard';

export type SimEvent =
  | { t: 'shot'; f: number; weapon: string; x: number; y: number; angle: number }
  | {
      t: 'hit';
      victim: number;
      attacker: number;
      damage: number;
      x: number;
      y: number;
      dirX: number;
      dirY: number;
      kind: HitKind;
      weapon: string;
      corpse: boolean;
      /** knockback strength (px/s) of the hit, for the impact slow-mo; absent on corpse hits */
      kb?: number;
    }

  | {
      t: 'kill';
      victim: number;
      killer: number;
      weapon: string;
      cause: HitKind;
      /** killer got credit via "last hit" (knocked off, thrown into something...) */
      env: boolean;
      x: number;
      y: number;
    }
  | { t: 'impact'; x: number; y: number; nx: number; ny: number; material: string }
  | { t: 'ricochet'; x: number; y: number }
  | { t: 'splinter'; x: number; y: number }
  | { t: 'tileBreak'; tx: number; ty: number; kind: number }
  | { t: 'jump'; f: number; x: number; y: number; air?: boolean; wall?: number }
  | { t: 'sprint'; f: number }
  /** dropped through a platform (double-tap Down) */
  | { t: 'drop'; f: number; x: number; y: number }
  | { t: 'land'; f: number; x: number; y: number; speed: number }
  | { t: 'swing'; f: number; weapon: string; step: number }
  | { t: 'kick'; f: number; air: boolean }
  | { t: 'roll'; f: number }
  | { t: 'dive'; f: number }
  | { t: 'ledge'; f: number }
  | { t: 'pickup'; f: number; weapon: string; x: number; y: number }
  | { t: 'toss'; f: number; weapon: string }
  | { t: 'weaponBreak'; f: number; weapon: string; x: number; y: number }
  | { t: 'empty'; f: number }
  | { t: 'cycle'; f: number; weapon: string }
  | { t: 'grab'; f: number; victim: number }
  | { t: 'throw'; f: number; victim: number }
  | { t: 'escape'; f: number }
  | { t: 'bonk'; x: number; y: number }
  | { t: 'splat'; f: number; x: number; y: number; speed: number }
  /** a hit fighter smashed through a platform (y = the platform's top, tiles = how many broke, speed = his downward speed) */
  | { t: 'crash'; f: number; x: number; y: number; tiles: number; speed: number }
  /** a broken platform tile is back */
  | { t: 'tileRestore'; tx: number; ty: number; kind: number }
  | { t: 'itemLand'; x: number; y: number; speed: number }
  | { t: 'weaponSpawn'; x: number; y: number; weapon: string }
  | { t: 'corpseLand'; x: number; y: number; speed: number }
  | { t: 'explosion'; x: number; y: number; radius: number; weapon: string; shake: number; form?: number }
  | { t: 'ignite'; f: number }
  | { t: 'extinguish'; f: number }
  | { t: 'tileIgnite'; tx: number; ty: number }
  | { t: 'propHit'; x: number; y: number; type: string }
  | { t: 'propBreak'; x: number; y: number; type: string }
  | { t: 'pin'; f: number; weapon: string }
  | { t: 'throwOut'; f: number; weapon: string }
  | { t: 'stick'; x: number; y: number }
  | { t: 'mineArm'; x: number; y: number }
  | { t: 'mineTrigger'; x: number; y: number }
  | { t: 'burst'; x: number; y: number; weapon: string }
  | { t: 'powerup'; f: number; kind: string; x: number; y: number }
  | { t: 'heal'; f: number; amount: number }
  | { t: 'spinUp'; f: number }
  | { t: 'respawn'; f: number; x: number; y: number }
  /** FALL DEATH off: a fighter fell out of the map (exit point, clamped to the map) and was thrown back in at x, y */
  | { t: 'thrownIn'; f: number; fromX: number; fromY: number; x: number; y: number; damage: number; attacker: number }
  | { t: 'hazard'; kind: string; x: number; y: number; on: boolean }
  | { t: 'supplyDrop'; x: number; y: number }
  | { t: 'gravity'; on: boolean; x: number; y: number }
  | { t: 'poltergeist'; f: number; x: number; y: number }
  | { t: 'wave'; dir: number }
  | { t: 'cannon'; x: number; y: number; dir: number }
  // hero powers (M9)
  | { t: 'transform'; f: number; hero: string; level: number; full: boolean; x: number; y: number; spirit?: boolean }

  | { t: 'powerUp'; f: number; hero: string; level: number; phase: 'start' | 'burst'; x: number; y: number }
  | { t: 'powerEnd'; f: number; hero: string }
  | { t: 'powerSpawn'; x: number; y: number }
  | { t: 'special'; f: number; power: string; x: number; y: number; scale: number }
  // ability 2 / super (M11)
  | { t: 'superStart'; f: number; name: string; level: number }
  | { t: 'beam'; f: number; power: number; super: boolean }
  | { t: 'chargeStart'; f: number }
  /** one per burned enemy (index 0 plays the sound); target = -1: nobody in sight */
  | { t: 'amaterasu'; f: number; target: number; x: number; y: number; index: number }
  /** Chidori's shock jumping from one stunned enemy to the next */
  | { t: 'arc'; f: number; x0: number; y0: number; x1: number; y1: number }
  | { t: 'stretch'; f: number }
  /** a super's shockwave where Luffy's giant fist lands (radius = the area it hits) */
  | { t: 'shockwave'; f: number; x: number; y: number; radius: number }
  | { t: 'kirinStrike'; f: number; x: number; y: number; level: number }
  | { t: 'rosterSpecial'; f: number; hero: string; level: number; phase: 'start' | 'active' | 'end';
      x: number; y: number; ox: number; oy: number; facing: number; radius: number; pulse: number }
  /** two hero ranged attacks of the same caliber met in the air and blew up (radius = the blast) */
  | { t: 'projectileClash'; x: number; y: number; radius: number; ult?: boolean }
  /** two ultimates met (x, y = where); the blast comes with it as a 'projectileClash' with ult: true */
  | { t: 'ultClash'; x: number; y: number; a: number; b: number; combo?: boolean }
  /** Naruto calls his teammates for the team combo ultimate (sim/teamUlt.ts) */
  | { t: 'comboCall'; f: number; x: number; y: number; n: number }
  /** the combo volley leaves: `n` heroes merged */
  | { t: 'comboRelease'; f: number; x: number; y: number; n: number }

  /** a hero ranged attack was overpowered by a stronger one and fizzled out */
  | { t: 'projectileFizzle'; x: number; y: number }
  | { t: 'clone'; f: number; x: number; y: number; facing: number; id: number }
  | { t: 'cloneGone'; x: number; y: number }
  | { t: 'blink'; f: number; fromX: number; fromY: number; toX: number; toY: number; chain?: number }

  | { t: 'recall'; f: number; n: number }
  | { t: 'wallwalk'; f: number; x: number; y: number; side: number }
  | { t: 'heroFx'; fx: 'chakra' | 'steam' | 'ki' | 'rasengan'; heavy: boolean; x: number; y: number }
  // hero base abilities (D51)
  | { t: 'flyStart'; f: number; x: number; y: number }
  | { t: 'flyEnd'; f: number; x: number; y: number; empty: boolean }
  | { t: 'rasengan'; f: number; phase: 'form' | 'dash' }
  /** two Rasengan / Chidori orbs met (both fighters took the other's hit); x, y = between the orbs */
  | { t: 'clash'; a: number; b: number; x: number; y: number }
  /** the orb struggle ends: both (or only the clone) are thrown back (x, y = between the orbs) */
  | { t: 'clashBlast'; a: number; b: number; x: number; y: number }

  | { t: 'rocket'; f: number; x: number; y: number }
  // blocking (hold BLOCK): a blocked hit (chip = damage taken through the guard), a perfect block, a guard break
  | { t: 'block'; victim: number; attacker: number; x: number; y: number; chip: number }
  | { t: 'parry'; victim: number; attacker: number; x: number; y: number }
  /** an air launch combo starts: `f` throws `victim` up (Naruto: clone uppercut, Sasuke: Almighty Push); chain = reversals so far */
  | { t: 'airLaunch'; f: number; victim: number; hero: string; chain: number; x: number; y: number }
  /** a launched fighter parried the follow-up and turns the tables on `victim` */
  | { t: 'airReverse'; f: number; victim: number; x: number; y: number }
  /** a slingshot chain step: `n` = which sling of the air sequence (2 or 3) */
  /** Luffy ultimate telegraph: start (the jump), the charge half way, the release */
  | { t: 'ultCharge'; f: number; x: number; y: number; p: number; phase: 'start' | 'tick' | 'release' }
  | { t: 'slingChain'; f: number; x: number; y: number; n: number }
  /** two slingshots met in the air and bounced apart (`n` = the higher chain count of the two) */
  | { t: 'slingClash'; a: number; b: number; x: number; y: number; n: number }
  /** Ultra Instinct: `f` dodged an attack of `attacker` on its own (fromX -> toX is the sidestep) */
  | { t: 'uiDodge'; f: number; attacker: number; fromX: number; toX: number; y: number }


  | { t: 'guardBreak'; victim: number; x: number; y: number }
  /** a projectile thrown back by a rubber guard (Gear Fifth): x, y = where it met the guard, dir = which way it leaves (-1 / 1) */
  | { t: 'reflect'; victim: number; attacker: number; x: number; y: number; dir: number; big?: boolean };

