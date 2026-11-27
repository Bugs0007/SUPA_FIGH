# Progress

Status legend: [x] done · [~] partial · [ ] todo

## Current state
- **M1–M14 DONE** (core, combat depth, bots, match setup, maps, spice, modes/menus/audio, balance + production
  build, anime universe expansion, M10 overhaul: crash fix, controls, hero base abilities, main menu, camera,
  animation, map detail, orbs / forms / flight, hero upgrades, **M14 LAN multiplayer**). Manual play-test lists under
  M9, M10, M13 and M14. Bot hero abilities are done too: bots fly (Goku), grapple and swing (Luffy), wall-walk and
  Rasengan-dash (Naruto) via `ai/heroMove.ts` (D68).
- `npm run dev` → http://localhost:5173 · `npm test` (412+ unit tests) · `npm run test:e2e` (61 Playwright tests;
  in containers `PW_EXECUTABLE=/opt/pw-browsers/chromium npm run test:e2e`) · `npm run sim -- 8 8 <map> normal 1`
  · `npm run host` (LAN multiplayer: builds, serves game + server on the LAN, prints URLs + QR; see the README)
- Main menu: player cards (NAME: Enter to type; FIGHTER: Scrapper/Goku/Naruto/Luffy), quick-match panel (MAP incl.
  RANDOM, PLAYERS 1/2, BOTS, BOT SKILL), buttons Quick Match / Match Setup / Host Game / Join Game / Controls /
  Settings (L, C shortcuts; 0–8 bots; Tab difficulty). In a match: Esc/Start = pause menu (P too unless a player has it bound).
- Controls: W / Up = jump (full: double/wall jumps, variable height), double-tap Down = drop through platforms,
  hero ability = B (P1) / Num1 or P (P2).
- URLs: `/?scene=match&map=mine&bots=6&diff=hard&mode=brawl|deathmatch|koth|juggernaut|gungame|coop&chaos=1&mods=bigHeads`,
  `/?scene=lobby|controls|creator|settings`, `/?scene=art(&page=weapons|heroes)`, `&heroes=naruto,luffy,goku`, `&powers=0`,
  `&speed=4`, `&seed=N`, `&humans=0..2`, `&timer=1`. Without `heroes`/`map`/`humans`, quick matches use the title
  screen's profiles and settings.

## Next steps
1. Play-test the M13 list at the bottom on real hardware (two people on one keyboard + pads): clone counts / health
   (`clones` in `sim/data/heroes.ts`), Rasengan hold length (`dash.maxTime`), grapple reach and swing feel
   (`stretch` block of Luffy's base ability), blink range / cooldown, wall-walk speed; plus camera zoom limits
   (`render/CameraDirector.ts`) and decor density (`render/Decor.ts`).
2. LAN multiplayer follow-ups (see M14): predicting more than your own fighter's movement (hit / pickup confirmation is
   still the server's, ~100-300 ms later), instant replays online (the server could send the `RoundRecording`), spectator / late-join
   polish, binary snapshots + delta compression if a big room on a weak router needs it, a "kick player" button, a
   NoSleep-style wake-lock fallback over plain http.
3. Decorations for the outdoor themes that have none yet (docks, construction) and per-map hand-placed hero props.
4. More fighters on the character select (the hero framework + modular baker make new heroes mostly data + art).
5. Older ideas: real low-res sprite sheets per hero via `art/externalSheets.ts` (docs/ASSETS.md); bots ride movers.

## M1 — Playable core ✅
- [x] Docs (CLAUDE.md, GAME_DESIGN.md, DECISIONS.md, PROGRESS.md)
- [x] Vite + TS + Phaser scaffold, Vitest, Playwright (Edge channel on Windows)
- [x] Sim core: seeded rng, intent (+pack/unpack), tilemap + ASCII parser, custom AABB physics, world, match
- [x] Movement: run, variable jump, coyote/buffer, crouch + crawl, drop-through, ladders, ledge grab + climb,
      roll (i-frames), dive
- [x] Fists: 3-hit combo (jab, cross, haymaker knockdown), kick, flying kick, grab → throw / knee, struggle out
- [x] Pistol + shotgun (data-driven), hold-to-aim, auto vs release-to-fire, recoil, empty guns tossed
- [x] Bullets: swept raycast, tracers, ricochet off metal, shatter glass, pass thin wood, corpses block
- [x] Damage, falloff, knockback, flinch, knockdown, thrown bodies (wall splat, bodyslam, smash glass)
- [x] Death tumble ragdoll, weapons drop, kill credit (incl. environmental "last hit" credit)
- [x] Rounds: last team standing, 0.9 s confirm, banner, next round, first to 5, match reset; slow-mo final kill
- [x] Procedural art: pixel fonts (5x7, 3x5, outlined), modular fighters (25 poses, head sheet, arms at 32
      angles), weapons (ASCII), autotiled tileset (11 materials + back wall), fx atlas
- [x] Procedural SFX (sfxr-style synth, ~35 sounds, pitch-randomized, panned)
- [x] Rendering: interpolated puppets, squash/stretch, hit flash, smart shared camera, off-screen arrows,
      screen shake (trauma), hit-stop, muzzle flash, casings, dust, sparks, blood decals, damage numbers
- [x] HUD: scoreboard pips, kill feed, announcer, player panels, pause (Esc), debug F1/F2/F3
- [x] Keyboard input for 2 players (event.code; NumLock-proof; laptop fallback keys), bindings in localStorage
- [x] Title screen with per-player controls cards
- [x] Tests: 30 unit tests (physics, moveset on real map, weapons data, damage, match flow, determinism),
      3 Playwright tests (boot, match run + keyboard, title→match), production build OK

## M2 — Combat depth ✅
- [x] Weapons (all data in `sim/data/weapons.ts`, sprites in `art/weaponArt.ts`):
      melee knife, machete, katana, bat, pipe, chair (4 hits), sledgehammer · sidearms pistol, magnum, uzi,
      flare gun · heavy shotgun, SMG, assault rifle, sniper (pierce + laser sight), minigun (spin-up, slows you),
      flamethrower, bazooka · throwables grenade (cookable), molotov, sticky remote C4, proximity mine ·
      gadgets medkit, jetpack · powerups speed, strength, Bullet Time
- [x] Projectile kinds: rockets explode, flames (rise, slow down, ignite, stop on wood), flares (arc, ignite)
- [x] `sim/explosion.ts`: falloff + wall cover, knockdown, chain reactions, glass/wood destruction, fire scatter
- [x] `sim/fire.ts`: burning status (DoT, touch spread, roll/water/medkit extinguish), fire patches,
      burning wooden tiles that spread and collapse
- [x] `sim/prop.ts` + `sim/data/props.ts`: crates (loot drops), explosive barrels, gas canisters that rocket
      off when punctured; standable, pushable, shootable, kickable, liftable + throwable (Interact)
- [x] Throwables: hold to aim with power ramp + arc preview, cooking, fumbles drop live grenades, C4 detonator
- [x] Bullet Time (world 40%, owner double-updates), speed/strength boosts with HUD timers
- [x] HUD: 5-slot inventory with icons + charge counts, ammo/fuel readout, burning HP flash, bullet-time tint
- [x] Juice: explosions (flash, shockwave ring, fireballs, smoke, debris, scorch decals, hit-stop), flames,
      jet exhaust, rocket smoke trails, flare glow, mine/C4 blink, fuse sparks, heal/powerup motes; ~25 new sounds
- [x] Test Arena has crates/barrels/gas cans on every floor
- [x] Tests: 26 new unit tests (explosions, throwables, special guns, fire spread, props, carrying, gadgets,
      determinism); e2e arsenal tour fires every weapon through the real keyboard path
- [ ] Deferred: grappling hook, riot shield, teleport pads, smoke grenade

## M3 — Bots ✅
- [x] Movement pulled forward from M9: double jump, wall jump + wall slide, double-tap sprint (D21)
- [x] Nav graph from map geometry: standable cells + ladders; walk/climb edges; jump/fall/drop/double-jump
      edges discovered by simulating the real fighter (D22); A* + Dijkstra; cached per map (~150 ms)
- [x] BotController (`src/ai/bot.ts`): honest perception + memory (D23), utility goals fight/loot/heal/flee/roam,
      weapon choice by distance band, gun aiming with lead/gravity comp + difficulty error, semi vs auto
      trigger discipline, throw solver (same arc as the preview), C4 detonation near targets, melee combos,
      kicks, grabs/throws, struggle mashing, crouch/jump dodges, stop-drop-and-roll, medkit use,
      danger avoidance (live grenades, burning props, fire patches), weapon swap via cycle
- [x] Difficulties easy/normal/hard/expert + 5 personalities (data in `src/ai/botData.ts`)
- [x] Stuck detection: progress tracking → jump → penalize edge + re-plan → roam; prop-occupied nodes
      cost extra; loot targets abandoned after 8 s; standing on props/ledge edges handled
- [x] Headless sim `npm run sim` (kills per weapon, round length, worst stuck time); bots in MatchScene and
      title screen (count + difficulty saved), Wanderer dummies removed
- [x] Tests: nav graph (spawn connectivity, edge kinds, build time), bots (matches finish with kills and no
      stuck bots at easy/expert, unarmed bot fetches a gun, hunts a target on another floor, throw solver,
      determinism); Playwright 8-bot match at 4x through 2 rounds with a stuck check
- [ ] Known: rare 2-survivor standoffs (no round timer yet, D24)

## M4 — Match setup ✅
- [x] Lobby (`scenes/LobbyScene.ts`, model in `scenes/lobby.ts`): 10 slots (keyboard 1/2, gamepad 1–4, bot, empty),
      teams (solo/red/blue/green/gold), bot skill, shuffle looks, map, mode, rounds/time, sudden death, friendly
      fire, weapon spawns; validation; persisted; pads press START to join
- [x] Gamepads (`input/gamepad.ts`): raw Gamepad API, stick + d-pad, rebindable buttons per pad, hot-plug
      (unplugged pad = idle fighter), rumble on hits/shots/explosions
- [x] Controls screen (`scenes/ControlsScene.ts`): per keyboard layout (2 keys per action) and per pad, capture,
      clear, conflict warnings across players, refuses Ctrl/Alt/Meta, restore defaults, saved immediately
- [x] New actions folded in from M9: USE GADGET (quick medkit) and ABILITY (intent bit reserved for hero powers)
- [x] Modes: Brawl (+ sudden death: reveal, then HP drain) and Deathmatch (timed, respawns, kill score, overtime)
- [x] HUD: deathmatch clock/scores, sudden death/overtime callouts, panels for up to 4 humans
- [x] Tests: modes, lobby model, bindings/conflicts, intent packing; e2e lobby→deathmatch and rebinding flows

## M5 — Maps ✅
- [x] Gimmick framework (`sim/gimmicks.ts`, data in `MapDef.gimmicks`): movers (path or pendulum; carry riders;
      carts hit), timed telegraphed hazards (crushers, laser grids, sweeping train tunnels you duck under),
      gravity zones (+ toggle), supply drops (parachute crates with a loot pool); conveyor tiles; TNT crates;
      chandeliers that fall when shot (crush credited to the shooter)
- [x] 9 themed maps (+ Test Arena): Neon Rooftops (heli supply drops, deadly gaps), Night Train (tunnels:
      duck!), Factory (conveyors into crushers, crane hook), Construction Site (swinging girders, burnable
      scaffold, pit), Casino (chandeliers, elevator), Harbor Docks (deadly water, crane), Office Tower
      (glass walls, elevator, flammable server room), Secret Lab (laser doors, low-grav chamber),
      Abandoned Mine (minecarts, TNT, lake)
- [x] Procedural parallax backgrounds per theme (`art/backgroundArt.ts`, `scenes/BackgroundScene.ts`) +
      themed back walls; gimmick rendering (cables, girders, hooks, carts, crushers, lasers, tunnels,
      gravity fields, animated conveyors, parachutes, helicopter)
- [x] Lobby map minimap + blurb; kill feed names environmental deaths (GOT CRUSHED, GOT RUN OVER...)
- [x] Bots avoid hazard footprints and flee telegraphed hazards; nav graph ignores dynamic gimmicks
- [x] Tests: every map — 10 spawns, nav connectivity between all spawns, reachable weapon spawns, a bot match
      with kills and no stuck bots; gimmick unit tests; e2e: every map runs in the browser with bots
- [ ] Known: bots don't ride movers on purpose (maps stay connected without them)

## M6 — Spice ✅
- [x] Instant replay of the round-ending kill (`sim/replay.ts`): rounds are recorded as intents + sudden-death
      level and re-simulated deterministically (test proves the replay equals the original world); 2.5 s
      lead-in, slows to 25% at the kill, camera closes in, letterbox + skip; toggle in settings
- [x] Ghost mode (Brawl): the dead rise after 1.2 s, fly through everything, BOO every 8 s (shoves fighters,
      props, items, shakes chandeliers loose); bots haunt too; HUD shows the BOO charge
- [x] Chaos cards (`sim/data/modifiers.ts`): low gravity, big heads, glass jaw, no guns, explosive props,
      turbo, armory, vampires, bouncy bullets, firestorm — one per round (deterministic), lobby toggle,
      `?mods=` for fixed modifiers; card-flip HUD + "CHAOS:" label
- [x] Bounty crown on the match leader; killing them is announced (+1 point in Deathmatch)
- [x] Post-match awards (`sim/awards.ts`): MVP, demolition expert, pyromaniac, bare knuckles, landscaper,
      damage dealer, butterfingers, survivor, pacifist, punching bag — one per fighter
- [x] Environmental kill announcer (CHANDELIER'D!, FLATTENED!, ROADKILL!, KABOOM!...)
- [x] Fighter creator (`scenes/CreatorScene.ts`) from the lobby LOOK column; saved with the lobby
- [x] Slow-mo + parachute supply drops + smart camera + off-screen arrows were already in (M1/M5)
- [x] Tests: awards, bounty, modifiers, ghosts, replay determinism; e2e replay, chaos, creator

## M7 — Modes, menus, settings, audio ✅
- [x] Modes (`sim/match.ts`): King of the Hill (auto hill near the map center, hold alone to score, bots go
      for it), Juggernaut (400 HP minigunner, kill to take over, knockback/knockdown resistant), Gun Game
      (12-weapon ladder, melee kills demote, final knife kill wins, weapons handed out, no pickups), Co-op
      Survival (humans vs bot waves, boss every 5 waves, shared lives, revive by holding interact, 15 waves)
- [x] Per-fighter max HP + knockback resistance; mode team rules (FFA for Juggernaut/Gun Game, humans vs bots)
- [x] HUD per mode (clock/target, ladder levels, wave/lives, hill holder), callouts, hill zone + revive bars
- [x] Lobby cycles all 6 modes with per-mode validation; `?mode=` for quick matches
- [x] Pause menu (resume / restart / settings / controls / quit) with overlays; Settings scene (volumes, shake,
      gore, damage numbers, replays, fullscreen); title main menu navigable by keyboard and pads
- [x] Procedural chiptune music (`audio/music.ts`): title, match and intense (sudden death / overtime / boss) loops
- [x] Tests: mode rules (KotH, Juggernaut, Gun Game, Co-op waves/lives/revive), bots finish every timed mode;
      e2e every mode boots, pause menu + settings overlay

## M8 — Balance, performance, production build, deploy docs ✅
- [x] Balance survey `npm run balance` (bots on every map): fists dropped from 31.5% to 18.5% of kills at normal
      (5/5/10 combo; more weapons on the floor at round start, faster weapon respawns); hard bots: top weapon
      rifle 17.3%, 0 timeouts, ~23–25 s average rounds
- [x] Performance check: sim tick ~0.16 ms and renderer sync ~0.8 ms for 10 fighters (CPU headroom is large;
      software-GL containers are GPU bound)
- [x] Production build: Phaser in its own cached chunk (game chunk 285 KB / 91 KB gzip), meta description + theme
      colour, version string (title screen, from package.json), on-screen crash overlay
- [x] README (players + dev) and `docs/DEPLOY.md` (itch.io, GitHub Pages, Netlify/Cloudflare/Vercel)

## M9 — Anime Universe expansion ✅ (spec: `docs/ANIME_EXPANSION.md`)
- [x] Movement (pulled into M3): double jump, wall jump + slide, double-tap sprint; bots use all of them
- [x] ABILITY action: intent bit, keyboard + pad bindings, rebindable with conflict warnings (M4)
- [x] Hero power framework (`sim/hero.ts`, data in `sim/data/heroes.ts`): HeroDefinition, PowerUpDefinition,
      AbilityDefinition (stat multipliers, combo/kick overrides, special), transformation state on the
      Fighter (power, timer, special cooldown, ki charge), expiry/death restore everything (D43–D45)
- [x] Naruto — Kurama Mode (chakra scroll): crimson aura, red eyes, +speed/damage/knockback, combo hit 3
      brings 2 shadow clones (effect entities), CHAKRA BOMB special (big orb, explosive, 5 s cooldown)
- [x] Luffy — Gear Second (straw hat token): pink skin + steam, faster stretchy combo (visible rubber arms),
      stretch kick, RUBBER BULLET special (arm stretches 120 px and snaps back, stops at walls)
- [x] Goku — Super Saiyan (energy core): hair turns yellow, sparks, strong/fast/energy combo, heavy kick with
      hit-stop + shake, KI BLAST special (tap = small, hold to charge up to 3x with an explosion)
- [x] Heroes at the existing pixel scale (new parts in the modular baker, D46); `/?scene=art&page=heroes`
- [x] Pickups: original sprites, bobbing + glow + sparkles, rare spawner (`P` map spots, map bias, D47)
- [x] VFX (`render/HeroFx.ts`): chunky orbiting auras, steam/flame/spark motes, charge glow, stretched limbs,
      clones, chakra/ki orbs; transformation flash + announcer; 11 new procedural sounds
- [x] HUD: power name, time bar, ABILITY READY / cooldown above the player panel
- [x] Hero select: creator HERO row (animated preview alternating normal/powered, stats, power, special),
      lobby shows the hero, HERO POWER-UPS toggle; `?heroes=` / `?powers=0` for quick matches
- [x] Maps: Hidden Leaf Forest (giant trunks to wall-jump, village, rope ladders, lanterns, swing platform),
      Grand Line Ship (hold/decks/mast, waves, two cannons fired with Interact, swing platforms, sea),
      Alien Energy Planet (two low-gravity fields, floating rocks, crystal caves, energy fissures);
      themed parallax backgrounds (ship horizon rocks gently)
- [x] Bots: value power-ups (own hero +45), fire specials when the shot is good (range band, straight line,
      line of sight), charge ki blasts at long range; nav handles low gravity
- [x] External PNG sprite-sheet support (`art/externalSheets.ts`, `docs/ASSETS.md`): validated format,
      Boot preload, state → animation mapping, procedural fallback
- [x] Tests: hero data, transformation/expiry, generic boost, pickup, death, each special, clone lifecycle,
      Gear 2 reach, ki charge, power spawner, determinism; waves/cannon/fissure; sheets; lobby heroes; bots
      use specials and fetch powers; every map incl. the 3 new ones (nav, power spots, bot matches);
      e2e per hero (power-up → powered look → combo → special → expiry → pistol) and creator hero pick

### Manual play-test checklist (M9)
- Each hero: walk over its power-up → transformation flash/announcer, aura, powered look; combo feels
  stronger; ABILITY special hits; HUD timer/cooldown; power runs out cleanly (no leftover aura/arm).
- Grab another hero's power-up → smaller generic boost, no special.
- Goku: tap vs hold ABILITY (charge glow grows, big blast explodes). Luffy: rubber bullet against walls.
- Naruto: third hit of the combo → two clones appear beside him and vanish.
- Maps: wall-jump up the forest trunks; fire a ship cannon (Interact at the breech); waves slide barrels;
  alien low-gravity fields + fissure eruptions; power-up spots are reachable and contested.
- Rebind ABILITY in Controls (keyboard + pad) and check it in a match. 2 keyboards + pads at once.
- 10 fighters with several powered heroes: frame rate on a real GPU.

## M10 — Overhaul ✅ (2026-10)
- [x] Crash fix: "Cannot read properties of null (reading 'chars')" on the 2nd match / lobby re-entry (scenes kept
      destroyed BitmapTexts across runs, D56); restart from the pause menu no longer starts paused
- [x] Controls (D50): W / Up is a full jump for keyboard players (latched while Up climbs/aims/grabs/flies);
      double-tap Down drops through platforms (one-way tiles, props, movers); crouch + jump = jump; bots drop
      with the same double tap; Settings → UP / W JUMPS toggle; P only pauses when nobody has it bound
- [x] Hero base abilities (D51): Goku Levitation (8-dir flight, ki meter, ABILITY or a 3rd jump to take off,
      unlimited as Super Saiyan), Naruto Rasengan (orb + gravity-free dash strike), Luffy Gum-Gum Pistol
      (angled stretch punch, Gum-Gum Rocket off walls); FX, sounds, HUD status, bots use Rasengan / Pistol
- [x] Main menu (D53): per-player NAME (typed) and FIGHTER (animated preview of the signature move), MAP incl.
      RANDOM with live backdrop + minimap, PLAYERS 1/2, BOTS, BOT SKILL; profiles shared with the lobby;
      names everywhere (tags, HUD panels, score bar, kill feed); quick match refuses < 2 fighters
- [x] HUD panels redesigned for names (name + ability status / ki meter, full-width HP, weapon, slots) and fade
      when a fighter is behind them
- [x] Camera (D52): human players always on screen (zoom floor 0.3, hard post-smoothing correction, HUD-aware
      screen-space margins); bots framed when comfortable
- [x] Animation (D57): new poses (apex, hover, skid, land, windup, cross, haymaker, idle shift), reworked run
      cycle, eased arm swings, lean, turn squeeze, landing crouch, per-fighter breathing; overhead bars no
      longer cover heads
- [x] Map detail (D54): themed back-wall materials with variants; ~60 procedural decorations across 11 themes
      with light pools and small animations; rooftop buildings get lit windows, AC units, antennas
- [x] Fair spawns (D55): factory spawns off the conveyors, mine spawns off the cart starts + cart start delay;
      new test: idle at any spawn is safe for 8 s
- [x] Tests: +39 unit (controls, base abilities, bot abilities, spawn safety) and +12 e2e (re-entry, camera on
      the widest maps, title menu flow, abilities through the real keyboard); balance survey with heroes: base
      abilities < 3% of kills

### Manual play-test checklist (M10)
- Two players on one keyboard: W and Up jump, double jump, wall jump; S S / Down Down drop through platforms;
  holding S to crouch never drops; aiming a gun with W never jumps.
- Goku: B takes off, WASD/arrows fly in all directions, meter drains and refills, S to the floor lands, a punch
  knocks him down; Super Saiyan flight never runs out.
- Naruto: Rasengan on the ground and mid-air (crosses gaps); Luffy: pistol straight, up (hold W) and down
  (in the air), rocket off a wall.
- Main menu: rename both players, pick fighters + map, Quick Match uses them; Match Setup shows the same
  fighters for KEYBOARD 1/2; the creator's changes show up back on the title.
- Camera: run to opposite ends of Night Train / Docks — both players stay on screen.
- Restart a match 3x from the pause menu, quit to title and play again: no crash.

## M11 — Orb transformations, hero moves ✅
- [x] One power orb pickup replaces the three hero items; every orb = next form (4 forms per hero), D58
- [x] New hero designs: per-form looks (eye colour, new hair styles, wrist bands), Naruto tails (1/4/6/9), per-form
      auras (fire, lightning, steam, clouds); creator and art page cycle through all forms
- [x] Combo is punch, punch, punch, kick; kick key = ability 2 (Kamehameha / shadow clone rush / gatling) (D59)
- [x] Super move on both ability keys while transformed (Tailed Beast Bomb / giant fist / Super Kamehameha)
- [x] Holding aim + Up never jumps (D60); HUD chips A / K / S with cooldowns; bots use all three moves
- [x] Tests: 272 unit (hero rewrite, aim + Up) and 45 e2e (per-hero orb ladder, ability 2, super)

## M12 — Form health, transformation animation, flight ✅
- [x] Form health layers replace the form timer (D61); HUD panel + overhead bars show the stack
- [x] One universal transformation animation for all heroes
- [x] Keyboard jump key removed (Up jumps); setting removed
- [x] Final forms of Naruto and Luffy fly while Up is held
- [x] Naruto: fox stance in forms 1-3, aura-made tail in form 1, no tails in Kurama mode

## M13 — Hero upgrades ✅
- [x] **Goku**: Levitation removed; his ability 1 is **Instant Transmission** (teleport, lock-on, arrival strike, i-frames);
      he flies in every form (hold Up), like Naruto's and Luffy's final forms (D62)
- [x] **Naruto** (priority): **Shadow Clones are real fighters** (2 base, +1 per form to 5, final form 2 full-health copies),
      Rasengan-only bots that follow him, recall on ability 2, cooldown only after all are gone (D63); **Rasengan holds**
      until it hits / a wall / release (D64); **wall walking** (D66); anime **arms-back sprint** in base + final form
- [x] **Luffy**: Gum-Gum Pistol is a grapple (platforms, ladders, walls pull you in; ceilings swing you), hold extends the
      arm up to 340 px until it hits something, no damage, 3 charges refilling 2 s each (D65)
- [x] Naruto's clones wear his current form (look, aura, tails: `Fighter.cloneForm`, render `formLevel`), still weak, Rasengan-only
- [x] Replays record intents for the clone slots (`RoundRecording.count`); bots and the bot sim create clone brains
- [x] Tests: 316 unit (new `heroUpgrades.test.ts`, rewritten ability tests), e2e abilities spec is now tick-based (the
      wall-clock version failed on a clean main under software rendering) + wall walk and grapple e2e

### Manual play-test checklist (M13)
- Naruto: call clones in each form (2/3/4/5, final = 2 copies at your current health), let enemies kill them, recall with
  ability 2 again, check the K chip only refills once all are gone; hold Rasengan at a far enemy; double-tap + hold toward
  a wall then Up to run up it; sprint in base and Kurama form (arms trailing back).
- Luffy: hold Up + ability under a platform / next to a ladder / at a wall (pulled there); under a ceiling (swing, pump,
  reel, release); hold at an enemy far away (no damage, a shove; arm retracts when it connects; 3 charges).
- Goku: Instant Transmission toward an enemy, into a wall, up; jump then hold Up to fly (any form).

## M14 — LAN multiplayer ✅ (D70-D76)
Authoritative design: one Node process runs the real `Match` + bots at 60 Hz; devices send `Intent`s over a WebSocket and
render interpolated snapshots (30 Hz, 67-100 ms buffer) on a mirror `Match`, so the renderer, Juice, HUD and camera are the
ones local play uses. `src/sim` and `src/ai` still import nothing from Phaser or Node; shared code is `src/net/`.
- [x] **M1 Snapshots**: `World/Match.snapshot()/restore()` (exact, round-trip tested through JSON for every mode, heroes,
      chaos cards and gimmick maps) + the lean render codec (`net/renderState.ts`, ~3-4 KB per snapshot) with a test that
      fails when render code reads a Fighter field the codec doesn't carry (D70-D72)
- [x] **M2 Server** (`server/`): Session / Room / Hub / sockets, validated protocol, edge-bit controls, reconnect + bot
      takeover, lobby grace, host hand-over; in-process and real-WebSocket tests where bot clients play a full match (D73)
- [x] **M3 Client**: `NetClient` (auto-reconnect), `Timeline` (interpolation buffer on sim ticks), `RemoteSim`, Match scene
      network mode (PING, connection banner, leave-room pause menu, camera frames only this device's fighters) (D74)
- [x] **M4 Lobby**: HOST GAME / JOIN GAME, can't-connect checklist, room list, room lobby with settings / players / READY /
      START on the menu kit; 1-2 local players per device (phones 1); device id reclaims the room (D75)
- [x] **M5 Tooling**: `npm run host` (build + static + WS on one port, LAN URLs, QR), `--https` (mkcert), `--latency /
      --jitter / --loss`, whole-match tests at 5 / 60 / 120 ms with loss on a fake clock, blackout test (D76)
- [x] **M6 Docs**: README "Playing together on a LAN" (firewall, client isolation, HTTPS), this checklist
- [x] Tests: 394 unit (336 before M14; the older "312" in this file was stale) and 60 e2e (55 before + 5: a browser plays
      a server match; two browsers go through the real screens, a match and a forced reconnect; the can't-connect screen;
      a match ending back into the lobby; LEAVE GAME from the pause menu).
      Verified by hand over the machine's LAN address with the production build (two browsers: host, join, ready, start;
      no console errors).
- Measured: server ~0.3-0.5 ms CPU per tick for 10-15 fighters (budget 16.7 ms). Without prediction a key press showed on
  screen after ~180 ms (good WiFi) / ~350-600 ms (60 ms each way, 5 % loss) / ~620-800 ms (120 ms, 15 %).
- [x] **Client-side prediction** (D77, `net/predict.ts`): your own fighters run on your device ahead of the server (the real
      fighter code in a sandbox World, controls stamped with the server tick, exact `pred` state from the server every 33 ms,
      rewind-and-replay, smooth correction); 17 ms reaction in a real browser with 150 ms each way (423 ms without), zero
      error on good WiFi. Setting `LAN PREDICTION` / `?predict=0`. Found + fixed on the way: NetSim could reorder frames.

### Manual play-test checklist (M14): real devices on one WiFi
Setup: `npm run host` on a laptop (ideally on Ethernet); note the printed address; phones on the same 5 GHz WiFi.
- [ ] A phone and a second laptop open the address (or scan the QR code). Both reach the title screen with no errors.
- [ ] Laptop 1: HOST GAME. The room code and "JOIN AT <address>" show. Phone + laptop 2: JOIN GAME > the room appears > Enter.
- [ ] Each device has its first player in the fighter list; laptop 2 turns PLAYER 2 on: two fighters appear for it. Phones
      only offer one player.
- [ ] Host changes the map / mode / bots: every device's lobby follows within a moment. A non-host can't change them.
- [ ] Ready up on the guests, START MATCH on the host: all devices load the match together; each device's panel and camera
      follow its own fighter(s); the PING readout in the corner is sensible (< 30 ms).
- [ ] Everything works on a phone: arrow pad, ATK / KICK / GRAB / SWAP / ability buttons; hold-to-aim; fullscreen on first tap.
- [ ] Play two full rounds with bots: no stutter or rubber-banding; hits, explosions, sounds and the kill feed match what
      you see on the other devices; hero moves (Goku teleport / beams, Naruto clones, Luffy grapple) look right remotely.
- [ ] Lag: `npm run host -- --latency 80 --jitter 40 --loss 5`: still playable; nothing teleports or freezes.
- [ ] Prediction (with the lag option above): your fighter answers your keys at once; get hit / knocked back / grabbed and
      check you are moved smoothly (not teleported); run past walls, ladders, moving platforms and crates; each hero's
      moves (Goku teleport and flight, Naruto wall-walk and clones, Luffy grapple) feel right. Compare with
      Settings > LAN PREDICTION off (or `?predict=0`).
- [ ] Reconnect: turn a phone's WiFi off for ~5 s mid-match and back on (or reload its page): its fighter is bot-played, then
      yours again; the AWAY mark appears for a device that drops while in the lobby.
- [ ] Host leaves the room (LEAVE ROOM): another device becomes the host and can start the next match. Close the host's
      browser tab mid-lobby: same.
- [ ] A late joiner during a match arrives as a spectator and sees the whole fight.
- [ ] After the awards screen everybody lands back in the same lobby with their fighters and can go again.
- [ ] Firewall / isolation: from a device that can't reach the host, the CAN'T CONNECT checklist appears (block the port in
      the host firewall, or use a guest network, to see it); ENTER retries.
- [ ] `npm run host -- --https` with mkcert certificates: the https address works on phones that trust the CA; gamepads and
      the screen wake-lock work there (they may not over plain http, which is expected).
- [ ] A gamepad on the host laptop plays in a LAN match (the host computer is a secure context via localhost).

## Post-M14 — pixel-art spirits, phone controls, Sasuke rebalance (D78, D79)
- [x] Susanoo, Kurama and the Susanoo / Kurama / chakra punching arms redrawn as pixel art (`art/pixelRaster.ts`, `art/avatarSprites.ts`); preview tool `scripts/spriteSheet.ts`
- [x] Phones: JUMP and CROUCH buttons on the far right (the other right-hand buttons moved left), the pad and a button can share a key, and the browser's double-tap zoom / magnifier / text selection are blocked on the overlay
- [x] Sasuke: Chidori stuns 2 s and arcs to nearby enemies (more with each form), a bigger fireball per form, Amaterasu burns 3 -> 4 enemies with growing range, fire and Amaterasu burn the arena, and ultimates lock onto the enemy being faced (Sasuke, Goku, Naruto)
- [x] Fixed: Kurama's chakra arms vanished while the Tailed Beast Bomb flew off
- [x] Match Setup START FORM column: a hero slot can start every round (and every respawn) in any power-up form, for form-vs-form simulations (D80)
- [x] Tests: 516 unit (+ pixelArt, sasukeBalance, startForm) and 79 e2e (+ touchcontrols)
- [x] Rasengan / Chidori dash in 8 directions; two orbs meeting clash symmetrically (D81)
- [x] Blocking: hold PUNCH (chip, pushback, guard meter, parry, guard break; throws beat guard) (D82)
- [x] Supers hit an area and work at point-blank (Sasuke's ult on a pack of clones) (D83)
- [x] Hero ranged attacks collide in the air: ult beats ability, higher form wins, equals explode (D84)
- [x] Pixel-sprite Susanoo, fireball, Susanoo arrow and Amaterasu flames (D85)
- [x] Amaterasu instant, 360-420 px, peripheral up / down view (D86)
- [x] Bots use hero moves at every range (point-blank, air, combo enders), block / parry, grab guards, back off to make space (D87); `npm run herofight`
- [ ] Play-test on a phone: JUMP / CROUCH reach, no zoom on rapid taps; Chidori stun feel, Amaterasu with 3-4 enemies, ultimate lock-on at different heights
- [ ] Play-test: block / parry timing, 8-way dash feel, super area size (a top-form super does ~120 to everyone near the impact), mid-air clashes

## Combat, maps and spectral spirits (D88–D92)
- [x] Chidori: 1 s stun, at most two shock targets; clones cannot guard or parry.
- [x] Rasengan / Chidori clashes apply symmetric damage, knockback and stun.
- [x] Dedicated BLOCK: G / Num5 or K / RT / phone hold button; bots use Intent.block.
- [x] FALL DEATH option in Match Setup, Settings and LAN; off throws fighters back with nonlethal 10 damage.
- [x] Layered parallax backgrounds on every map; Tournament Hall and Museum Atrium.
- [x] Valley of the End with statue terrain, waterfall and river.
- [x] Translucent Kurama, skeletal and armoured Susanoo, animated spectral combo arms; shared launch coordinates.
- [ ] Play-test on phones and LAN: guard timing, fall re-entry, new maps and spirit visibility over varied scenery.

- [x] D93: faster Sasuke arrows, wider locks, avatar facing updates, spectral guards and side-on final Rasengan arm.
- [x] D93: form-1 Kirin / Clone Slingshot / Jet Bazooka / Vanish Strike; hold-to-dismiss clones, orb traversal and gallery previews.
- [ ] Play-test combo balance and clone slingshot traversal on phones and LAN.
- [x] Clone Slingshot: one clone holds Naruto's hand and swings him before a Superman-pose launch at 1,040 px/s; Chidori dash doubled to 720 px/s.

- [x] Bots deliberately select Kirin, Clone Slingshot, Jet Bazooka and Vanish Strike; Naruto can slingshot toward power orbs. Wider arrow locks are used by bots too.
- [x] Clone swing is horizontal; Bijudama has no supporting chakra hands; Kurama has upright ears, a tapered muzzle and a snarling brow. High-speed Chidori uses swept contact detection.

- [x] D95: vertical Susanoo body/bow tilt and articulated Kurama head aiming, live target tracking and shared moving muzzle coordinates; up/down gallery previews.

- [x] D96: unlimited local/LAN Brawl with numeric round scores; faster Naruto ultimate; swept orb pickups during hero movement and bot orb dashes.
- [x] D96: improved bot evasion and ultimate timing; per-form Kirin size / strike radius and dragon art; Naruto forms 1–3 tail-whip combos.
- [ ] Manual balance survey across forms and maps using unlimited matches.

- [x] D97: Jet Bazooka close grab + directional launch kick, or real-surface anchored slingshot to an enemy / orb; elastic windup and recovery, safe interruption, bots and LAN state.

- [x] D98: instant replay follows the killed fighter throughout the clip, including fast knockback and falls outside the arena.

- [x] Kirin descends from the map ceiling to its marked strike position, reaching it at the existing hit / stun timing in every form.
- [x] Kirin side-profile dragon head and a branching lightning impact blast at the marked target location.

- [x] D100: Luffy durability / movement buffs, stronger and more frequent Gatling / supers, guaranteed Gatling finisher, shared art / bot / combat reach and per-fighter herofight results.

- [x] D101: ceiling-connected thick Kirin dragon body, forelegs, connected lightning bolts and a persistent event-driven impact that survives caster interruption; verified in real-match screenshots.

- [x] D102 / D106: Brawl placement-points championship (last = 0, +1 per position above it), selected round count + tiebreak rounds, unlimited scoring, team / simultaneous-death rules and snapshot / LAN placement state.
- [x] D102: pause standings for all ten players with points, kills, deaths, damage, round wins, last placement / points and health / form health; protocol v3 prevents old scoring clients joining.

- [x] Kirin impact redesigned as an expanding white/cyan detonation with twin ground shockwaves, lightning jets, debris and a lingering dust aftermath.

- [x] D104: Goku normal teleport repositions behind enemy facing without an arrival hit; manual follow-up punches bypass forward guard.
- [x] D104: Naruto/Sasuke bot upward and diagonal dashes keep their aim through windup, supersede ladder scripts, collect overhead orbs and evade incoming projectiles / ultimates; Naruto uses upward Clone Launch for orb travel.

- [x] D105: replay follows the finishing attack through contact; environmental finishes hand off to the victim after the final blow, with the clip extended to include that blow.

- [x] D107: dedicated Kirin lightning-crack / thunder explosion sound, priority playback under combat audio load, stronger per-form impact shake and live screen-shake setting updates.

- [x] D108: Luffy grapple range +25%, hold/release selection through near/far ladders and platforms in any direction, visible selection marker, automatic pull and repress cancellation; bots and LAN snapshots covered.

- [x] D109: Random map choice in Match Setup and LAN rooms, seeded shuffled arena rotation each round, synchronized restoration / prediction, and browser navigation coverage.

## Clip recorder (dev only)

Records a live match (bots only or with humans, any map, any heroes) as exact data for YouTube Shorts, and replays it
in trailer mode. Code: `src/dev/clipRecorder.ts`, loaded only by a dynamic import in `main.ts` behind
`import.meta.env.DEV || VITE_CLIP_RECORDER === '1'`. A production build has none of it.

- Record: `npm run dev`, then press **F9** in a match (F9 again stops and saves), or arm it from the start with
  `?rec=1`, e.g. `/?scene=match&humans=0&bots=3&heroes=naruto,goku,luffy&map=alien&seed=7&rec=1&speed=4`.
  Armed = every round from tick 0. A red REC dot shows while recording (never in trailer mode).
- Saved on each round end (and on F9 stop) to the gitignored `clips/` folder through the dev-server plugin in
  `vite.config.ts` (`POST /__clips`), else as a browser download. Name: `brawlkai-clip-<map>-<hero1>-vs-<hero2>-seed<seed>-r<round>.json`.
- File (`version: 1`): `config` (exact MatchConfig) + `start` (exact Match snapshot where recording began, D70) +
  per-tick intents of every world fighter (players and Naruto's clone slots, full precision, run-length encoded),
  `setup` / `roster` (map, seed, mode, rules, heroes, looks, human or bot, difficulty, personality, bot seed, start
  forms, modifiers, spawn rate, orbs, falldeath, timer), `result` (winner, scores, final tick), `highlights`, `track`
  (fighters every 6 ticks), optional `cam` (trailer cam keys).
- Replay: `/?scene=match&trailer=1&clip=<name or /path.json>&timer=1`. Driven frame by frame with the unchanged
  `window.__TRAILER__` API like a shot (`info().frames` covers the clip's slow-mo); `window.__CLIP__.status().replay`
  gives the tick, `done`, the expected result and the replayed result.
- Checks: `npx vitest run tests/unit/clip.test.ts` (botsim match -> JSON -> replay: same events, winner, final tick);
  `npm run check:no-recorder` (production build, fails if the recorder's marker is in `dist/`).

### Shorts and landscape videos (from clips)

- In-game switches (dev builds only, never in LAN matches): pause menu **REC CLIPS: ON/OFF** (on = records from now on,
  mid-round is fine; off = stops and saves the running clip, like F9) and Match Setup **RECORD CLIPS** (starts the match
  armed, every round from tick 0, passed as `MatchSceneData.record`). F9 and `?rec=1` work as before.
- `npm run videos -- [clip names... | --all] [--formats short,landscape] [--out clips/videos] [--url http://localhost:5173] [--from <tick>] [--to <tick>] [--scale 1.5] [--tail 90] [--force]`
  (needs `npm run dev`). Default = both formats. Replays each clip in trailer mode, 60 fps H.264 + AAC with the clip's
  sound effects (`scripts/shorts/audio.ts`, no music), `-movflags +faststart`. Existing mp4s are skipped unless `--force`.
  - `short`: `&portrait=1`. The camera follows the closest pair of fighters that are still alive (the last one alone;
    hysteresis: a pair is held >= 1 s and replaced only by a pair 25% closer, or when one of them dies; zoom is clamped
    to the cam key's `fit` range, so others may leave the frame). Crops the centre 9:16 strip -> 1080x1920.
  - `landscape`: the normal trailer camera (all fighters, fit, kill cine) -> 1920x1080 (smooth downscale from the capture).
  - Output in `clips/videos/`: `<clip>.short.mp4`, `<clip>.landscape.mp4`, a poster `<clip>.<format>.jpg` (frame just after
    the first kill, else the middle) and `index.json` (per clip: map, heroes, round, ticks, winner, createdAt, highlight
    counts, videos[{format,file,poster,seconds,bytes}]).
  - `--scale` sets the capture size (viewport 1920x1080 x scale; default 1.5 = 2880x1620; 2 = 3840x2160 needs a GPU that takes that canvas size).
- `npm run shorts -- ...` = `npm run videos -- --formats short ...` (output now also goes to `clips/videos/`; old `clips/shorts/` files are untouched).
- Auto-render: when the dev server saves a clip (`POST /__clips`) it queues a background render of both formats
  (`node scripts/shorts/render.mjs <clip> --formats short,landscape`, one at a time, log lines prefixed `[clips]` in the vite
  console; a failed render is logged and the queue goes on). The recorder toast says "rendering, see /__videos/".
  Turn it off with the environment variable `CLIP_AUTORENDER=0`. Code: `scripts/shorts/devServer.ts` (`apply: 'serve'` only).
- Preview page: `http://localhost:5173/__videos/` (`scripts/shorts/preview.html`): clips newest first, Short and Landscape
  players side by side, Download links, All / Shorts / Landscape filter, "rendering..." for queued clips. Also
  `/__videos/status.json` (queue state), `/__videos/index.json`, `/__videos/files/<name>` (HTTP Range supported).
- `npm run vertical -- <input.mp4> [out.mp4]`: ffmpeg centre-crop of any 16:9 video to 1080x1920, audio kept.
- Limit: in the Short the focus pair is framed, so a third fighter far away can be out of the frame.

### Shorts editor + full-frame landscape (dev only, `scripts/shorts/`)

- Landscape = the whole screen: `&cam=full` (rig.ts: fixed camera, whole map fitted and centred, no zoom/follow/kill cine/shake).
  `render.mjs` default format is now `landscape`: one capture pass writes `<clip>.master.mp4` (full canvas, 3200x1800, crf 12, GOP 30),
  `<clip>.landscape.mp4` (1920x1080) and `<clip>.master.json` (frame -> world tick, map placement, hpbars). Auto-render makes
  landscape + master only; the old follow-cam Short is the "Auto Short" button (`POST /__videos/render {formats:["short"]}`).
- Health bars: `&hpbars=1|0` (render option `--hpbars`, default on for landscape/master). Only the floating bars exist in replays
  (the HUD scene is not launched). Baked into the video, so the "Health bars" checkbox (cards + editor) re-renders master + landscape.
- Editor: `/__videos/edit?clip=<clip>` (`editor.html`). All composition lives in `editCore.cjs` (preview, export and the audio plan
  share it). Edits: `clips/videos/edits/<clip>.<name>.json`. Export: `export.mjs` (Playwright page `export.html` seeks the master per
  output frame, ffmpeg) -> `clips/videos/<clip>.edit-<name>.mp4`, 1080x1920 60 fps H.264 + AAC; shown on the clip card.

## Ultimate recharge + custom start spots (2026-11-18)
- [x] Ultimates recharge 3x slower: `ULT_COOLDOWN_MULT` (sim/constants.ts), `ultCooldown(hero)` (data/heroes.ts) for hero
      supers, `PARTNER_ULT_CD` (data/pokemon.ts) for Ash's partner ultimate. The HUD chips use the same values.
- [x] A hero that starts a round in a form (Match Setup START FORM) starts with the ultimate EMPTY: it charges from the
      round start (`createFighter`), Ash's partner ultimate too (`createTrainer`). Eating an orb from base form still
      gives a ready ultimate (`transform`), as before. The arena move demo (heroDemo.ts) pre-fills it.
- [x] START SPOTS (Match Setup, row under MAP): place each fighter where it starts the round. SpawnPlacerScene shows the
      map; mouse / arrows / pad stick aim, ENTER / click places (snapped to the floor below: `sim/spawnSpot.ts`
      `snapSpawn`), TAB next fighter, DEL / right click clears one, R = all back to the map spawns. Saved per map in
      `LobbyCfg.spawns`, sent as `FighterSpawn.spawnAt`; left / right on the row resets the map to AUTO. Random map and
      share links use the map spawns.
- [x] Forms show at the ultimate (2026-11-18, replaces the start-form rule above): a START FORM and eaten orbs are
      BANKED (`Fighter.formBank`): base looks and base moves, plus that form's health. Every hero's ultimate starts
      empty and charges on its own long timer (orbs never fill it). When the ultimate fires, the banked form shows
      (`revealForm` in startSuper) and the ultimate goes off at that level - the anime "fight in base form, transform
      for the big clash" beat. `ultLevel` / `ultReady` (hero.ts) = the level the next ultimate fires at / it is charged.
      `FighterSpawn.showForm` shows a start form at once (arena move demo, balance scripts, trailer shots).
      HUD: a banked form shows as dim level pips + "FORM N"; the super chip shows as soon as there is a bank.
- [x] Ultimate vs ultimate: a bot with its ultimate charged answers an enemy ultimate at once (bot.ts
      `counterUltimate`, checked before any other decision). Naruto's super cooldown is 9 like Sasuke's (27 s each), so
      the Bijudama and Indra's Arrow come ready together; in headless Valley runs they fire within ~0.5 s of each other.
- [x] VS intro toggle for recordings: `?vsintro=0` (trailer/overlay.ts), `render.mjs --vsintro 0|1`, the render job and
      master.json carry it, and the Videos tab + Shorts editor have a "VS intro" checkbox next to "Health bars".
- Note: clips recorded before these sim changes replay with the new rules (their recorded inputs no longer match);
  already-rendered masters are unaffected.
- [x] Air launch combo (AIR_LAUNCH in data/heroes.ts, Naruto and Sasuke): after two landed combo punches on one enemy,
      the launch button throws the enemy up. Naruto (kick/clone button): a clone uppercuts, another clone swings him
      round, he flies to the enemy, then lands 3 air hits (the last knocks away). Sasuke (Chidori button): Almighty Push,
      then an aimed Chidori that hits the airborne enemy and launches it again. Fighter code: startAirLaunch,
      stAirLaunch, tryAirParry (fighter.ts). Bots use it (botData `airLaunch`, `airGuard`).
- [x] Air guard and parry luck: a launched enemy can press BLOCK in the air (`airGuardT`, 0.4 s). If the follow-up hits
      that guard, a 50% roll (`AIR_LAUNCH.parryChance`) parries it. The same luck now applies to every normal parry
      (`BLOCK.parryChance` 0.5); a failed roll is an ordinary block.
- [x] Reversal: a parried follow-up flinches the attacker and the defender launches it instead ('airReverse' event,
      "REVERSAL!"). The chain stops after `AIR_LAUNCH.maxChain` (2) reversals; the next parry just knocks the attacker away.
- [x] Visuals: FighterView poses (swung / flying / punches / palm push), HeroChoreography.airLaunch (swing clone +
      uppercut clone with a poof), Juice 'airLaunch' / 'airReverse', clip highlights. Tests: tests/unit/airLaunch.test.ts.
- [x] Round-start countdown ("3, 2, 1, FIGHT!"): every round (all modes) starts with ROUND_COUNTDOWN = 3 s in which Match.step
      does nothing at all (world, timers, cooldowns, recording all frozen; inputs ignored). State: `Match.countdownTicks` /
      `countdownTotal` (snapshot + LAN MatchRender carry them), `match.countdown` (s left), `match.roundClock`. Match event
      `countdown` {n: 3,2,1,0} drives the sounds (countTick / fightGo). MatchIntro draws the numbers and FIGHT! (0.6 s after,
      on world.tick) and plays the VS banner on the roundClock, so it works in play, LAN and clip videos. Off: `countdown: false`
      in MatchConfig, `?countdown=0` in the URL, `countdown` in RoomConfig. botsim and balance scripts default it off.
      The net Predictor does not step while the server counts down. Tests: tests/unit/countdown.test.ts (+ clip replay).

## Valley of the End redesign + Naruto vs Sasuke bot spacing (2026-11-19)
- [x] Map (src/sim/map/maps/valley.ts): the river bed is raised from row 37 to 30 and the map is 80x34 (was 80x40), so the gorge is
      10 rows deep, not 17. The two rocks at the foot of the falls and the mid-falls shelf moved up with it. A ledge staircase
      (every step 3 rows or less) climbs from the river along both gorge walls to a high ledge (31..35, row 9) and a high centre
      perch over the falls (37..42, row 14), next to the vines (river -> raised hand). The statues, heads, hands and pedestals are
      unchanged, so the art (valleyArt.ts) still lines up. Spawns: heads, raised hands, behind the statue, pedestal, river.
      Every one of the 190 standable nav nodes reaches the heads and the river floor (and back).
- [x] Bots (src/ai/bot.ts `ultStep`, `ultHolds`, `counterDash`; tunables in botData.ts BOT_FIGHT `ult*`, `dashCounter*`):
      a hero whose ultimate crosses the map (Kurama Bijudama, Indra's Arrow), against an enemy with such an ultimate too, starts to take
      distance 9 s before the ultimate is charged: it walks to a high perch >= 280 px from the enemy, fires from there, and fires from
      wherever it is after 16 s. It does not fire close-range before that. An enemy that is already loading its ultimate is still
      answered at once. `counterDash`: when an enemy Rasengan / Chidori dash comes at a bot with its own dash ready, the bot dashes
      back (90%) so the orbs clash. Against a dummy / a brawler the old point-blank super is unchanged.
- [x] Tests: valley.test.ts (a falling fighter may land on a ledge first). Survey script: `.scratch/claude/valleysurvey.ts`
      (esbuild bundle + node, N / S0 / FORM / FALL / OLD env). Clips: clips/brawlkai-clip-valley-naruto-vs-sasuke-seed{116,131,106,113}-r1.json.
- [x] Valley v2 (2026-11-19, replaces the ledge staircase above): NOTHING floats between the statues any more (no ledges, no forearm bridge,
      no shelf), open air from the water to the sky. Only two low rocks at the foot of the falls remain. The river bed (row 30) is the
      floor, full width between the cliffs. High ground = the statue heads / shoulders / raised hands / pedestals / cliff tops (the exact
      `VALLEY_STATUE` cells the art paints, so art and collision match by construction). Way up = the vines (col 18, river -> raised hand;
      col 2 behind the statue). `MapDef.orderedSpawns` (valley only): fighters take the 'S' spawns in reading order, so P1 starts on the left
      head and P2 on the right head. Power orbs on both heads + the river. Survey (64 seeds): clash 62, ults >= 250 px 61, all three goals 58.
      Clips replaced: seed{224,217,228,202}.
- [x] Valley v3 (2026-11-19): the statues stand IN the river (cliffs and the rock wall are gone; riverBed row 20, map 80x22, pedestals on the bed).
      One wide waterfall fills the gap between the raised hands; its lip (row 9, cols 19..60) is a one-way platform. 5 small rocks (one-way) hang in
      the falling water. Vines col 18 (water -> hand) and col 2. Constants: VALLEY_LAND.{lip,lipX0,lipX1,rocks,centreRock}. `fastRegenRows` on MapDef.
- [x] Valley v4 (2026-11-19, replaces v3, after the anime frame): map 80x44 again. Tall armoured statues (head row 9 to feet row 38 = 30 rows,
      ~7.5 heads tall): head, back hair, raised fist + two-finger seal (top row 9-11), shoulder plates (row 13), chest, hanging arm with a sword hilt
      (row 21), armour skirt, long robe, sandalled feet on low foot rocks at the river (row 39, no pedestal). Statue boxes: `VALLEY_STATUE` (art and
      collision from the same cells). The falls pour through a notch (cols 25..54) in a mossy green cliff BEHIND the statues; framing rock juts into
      the sheet, the water curls over the lip, side trickles, a 3-layer foam cloud + mist at the foot. Lip row 18 (one-way, cols 23..56,
      fastRegenRows), river surface row 40 (drop 22 rows = 352 px). 4 boulders in the falls (one-way, not mirrored like the anime):
      `VALLEY_LAND.boulders`, water splits around them (ValleyFx). Vines: col 6 (canyon wall, behind the statue) and col 22 (beside the falls,
      water -> lip -> fist). Spawns: heads first (orderedSpawns), fists, back shoulders, lip, river. Sky is daylight now (`VALLEY_WEATHER = 'day'`).
      The canyon walls use the same rock pixels as the cliff behind (seamless). START SPOTS: the preview shows the canyon past the map edges and
      saved spots are drawn where the sim snaps them (SpawnPlacerScene `shown`). Screenshots: .scratch/claude/valley_v4_shots/.
      Polish: decoration may hang outside the cells (`canOver` in valleyArt.paintTerrain: never within 26 px above a standable
      top, never over the vines). Statues turned three-quarter toward the falls (nose in profile, near eye looking across), seal
      fist beside the chest with the bracer crossing it, a big sleeve hanging from the raised elbow. Senju: straight hair combed
      back past the shoulder. Uchiha: huge mane of jagged locks to mid-back. The hilt cells are gone: the hanging hand grips a hilt
      against the hip, inside the silhouette (its weapon spawn moved to the foot rock). Robe = one box `robe` with a flared hem.


- [x] Crash-through platforms (all maps, constants.ts `CRASH`): a fighter in flinch / knockdown with vy >= 400 that lands on a one-way platform breaks it
      (3 tiles wide, `World.crashPlatform`), keeps 55% of his speed, takes 6 damage, 'crash' event (Juice: debris, dust, shake, 'crash' sound). Platforms
      return after 10 s (4 s on the valley lip, `World.updateCrashed`, 'tileRestore' event, in the world snapshot as `crashed`). physics.ts `MoveOpts.onOneWay`.
      Test: tests/unit/crash.test.ts. In headless valley fights ~3 crashes per fight happen on their own (87% of fights).

## Finale clashes, draw, longer air reversals (2026-11-19)
- [x] Chidori vs Rasengan (hero.ts `resolveOrbClashes`, `ORB_CLASH`): INSTANT blast, no struggle. Two REAL fighters are both thrown back (560 px/s, lift -240,
      0.5 s knockdown) with the old shared damage. A shadow clone in the clash: only the clone is thrown (`cloneKnock`). Fx: Juice 'clash' / 'clashBlast'.
- [x] Ult vs ult (clash.ts, `ULT_CLASH`): two tier-2 shots of equal caliber that come within 34 px blow up at once (r 320, damage 260 by distance, knock 1150).
      The blast hurts BOTH, also a fighter inside his own super (`breakSuperGuard` on Hit / ExplosionStats). 'projectileClash' with `ult: true`: white-out flash,
      3 shockwaves, long shake. Aim: `ultIntercept` (hero.ts) aims a new ult at an enemy ult in flight. Unequal calibers still overpower.
- [x] Draw (match.ts `endRound`, `DRAW_WINDOW` 0.25 s): the last teams to fall within 0.25 s tie (no winner, 0 points for 2 teams). HUD banner "DRAW".
- [x] Sasuke Chidori launches the target back like Rasengan (knockX 300, knockY -170).
- [x] Sasuke air combo (fighter.ts `stAirLaunch` / `stRasengan` airCarry): air launch, Chidori carrier dash (0 damage, `airCarry`), 2-hit air combo,
      second launch (`AIR_LAUNCH.sasuke.relaunchDamage`), final Chidori that hits. No loop: maxChain, airCd and the reversal rules still apply.
- [x] Air reversals (`AIR_LAUNCH`, `airParryChance`): parryChance 0.85, chainDecay 0.65 (0.85, 0.55, 0.36, 0.23), maxChain 4. Expert / hard bots: airLaunch 0.97 / 0.9, airGuard 0.95 / 0.8.
- [x] Bots (ai/bot.ts, botData.ts `BOT_FIGHT`): comeback bias (`comeback()`: leader less aggressive and guards less, trailer the opposite; clones follow their master;
      a clear leader calls no clones), finale hold (`finaleHold`: long-range ults wait until both fighters are at or below `finaleHp` 0.55, or one is about to die),
      natural ults (`ultStep`: fire when the enemy is already >= 280 px away and the shot is clear, after a 0.12-0.35 s beat; no walking to a perch, no backing off).
- [x] Cause of the Naruto bias: his shadow clones (about 1.2 alive) credit their hits to him: about 115 clone damage per fight against 28 for Sasuke's own combos.
- [x] Ult exchange from range (bots + sim): a long-range ult duel (Bijudama vs Indra's Arrow) is fired only by `ultStep` (enemy >= 250 px away, clear shot,
      enemy not mid-dash), once the enemy ult is charged too (`finaleFoeWait` 12 s) and either hero is at or below `finaleHp` 0.85 of his peak health; never point-blank
      (`duelFoe`) unless a bot is about to die. The answer (`counterUltimate`) meets it: `ultIntercept` treats a meeting point < 48 px ahead of the muzzle as
      "behind" (it made near-vertical shots), two tier-2 shots that spawn already crossed (muzzles are far ahead of the casters) still clash
      (`ULT_CLASH.passed` / `passedY`), and an ult flies THROUGH a fighter who is loading his own (`projectile.ts`, `superGuard`).
- [x] `fire.ts`: a fire patch trusted a stale shared `res.landed` (snapshot restore test failed): it uses its own move result now.
- [x] Search tool: `.scratch/claude/search.ts` (scores 200 seeds, writes clips with `OUT=clips SEEDS=a,b,c`), `verify2.ts` (replay == live bots).
- [x] Closeness (`.scratch/claude/closeness.ts`, expert, form 4, valley, 32 seeds): before the bot work Naruto won 28/32; now 20 Naruto / 11 Sasuke / 1 draw, avg health gap about 0.07,
      about 9-15 air launches and 2-6 reversals per fight. Ult clash endings: 0 in this run (fights end by melee or Chidori). Ult fires from a distance wait 0.3-1.1 s.

## Touch controls: Left/Right pad only (2026-11-19)
- [x] In a match the left side has only a wide LEFT / RIGHT pad (touch.ts `.pad`, `padSide`; the thumb can slide between the halves). The 8-way pad is gone.
      Up and Down moved to the right cluster: JUMP (Up key: jump, ladder climb, aim up with ATK) and CROUCH (Down key: drop through with a double tap, aim down with ATK).
      Menus keep the D-pad. The pad sits at 10.5 u from the bottom so it clears the player card.
- [x] BUTTON OPACITY (settings.touchOpacity, 20..100 percent in 10 percent steps, default 100) was already in Settings (touch devices only) and applies live
      (`touchUI.applyOpacity`); the pause overlay uses the same SettingsScene. Unit test: tests/unit/touchInput.test.ts (`padSide`).

## Player panels for bots + clip recordings (2026-11-19)
- [x] Panel drawing moved out of HudScene into `src/render/PlayerPanels.ts` (class `PlayerPanels`: name, A/K/S chips, form bars, HP, weapon/ammo/inventory, fade when a fighter is behind it).
      It shows every roster fighter (`ms.players`, never shadow clones): humans first, then bots, max 4 panels (P1/P2 corners, 3/4 inner). Arrays are built in the constructor, so scene reuse is safe.
- [x] Clip replays: `TrailerOverlay` makes the same panels for spec ids that start with `clip:` (URL `&panels=0|1`, default 1, `TrailerRig.panels`). Scripted shots never get them.
      `render.mjs --panels 0|1` (default on for landscape/master, off for the portrait Short: the 9:16 crop cuts the corner panels), saved in master.json, passed by devServer.ts render jobs,
      "Panels" checkbox in preview.html and editor.html. Old masters without the field show the box as checked.
- [x] P chip (power-up charge) is done: see the Power-up entry below.

## Power-up (BLOCK + PUNCH), separate from the ultimate (2026-11-19)
- [x] Rule: banked form levels (start form, orbs) wait for a power-up charge. `Fighter.puCd` counts down; it is ready
      `POWER_UP.charge` (10 s, data/heroes.ts) after the round starts (start form) and after the LAST orb (an orb restarts it).
      `powerUpReady(f)` / `hasBankedLevels(f)` in hero.ts. A start form shown at once (`showForm`) has nothing to bank.
- [x] Trigger: BLOCK + PUNCH together (`powerUpChord` in fighter.ts, same Intent buttons for keys, pads, touch and bots; no new key).
      Second press within `POWER_UP.chordWindow` (0.12 s) of the first, or on the same tick, either order. Only when ready; otherwise
      BLOCK and PUNCH act as before (a late second press is a normal block / punch). A started guard or an unhit punch is cancelled,
      and `puLock` keeps a still-held BLOCK from re-raising the guard after the move.
- [x] Move: `specialKind 'powerUp'` (`stPowerUp`): 0.8 s windup, immune to hits (`superGuard` covers it), then `revealForm`
      to the HIGHEST banked level at once (all levels), `puCd = 0`, and a burst (70 px, push 360 / 160 px/s, damage 0, `POWER_UP`
      block) that throws near enemies away. Events: `powerUp` {phase 'start' | 'burst'} plus the normal `transform` event.
- [x] Ultimate: own timer (`ultCooldown`), fires at the current form level. Choice kept: if it fires while levels are still banked,
      `startSuper` still reveals the banked form (D58 rule), so a fighter who never power-ups loses nothing and no old path breaks.
- [x] FX: Juice `powerUp` (charge ring + motes + sound `powerCharge`; burst flash, two rings, sparks, shake, sound `powerBurst`).
      Indicator: flashing "POWER UP!" tag above the name tag (FighterView `puTag`, team colour / white, 6 Hz), also in clip replays.
      HUD: 4th chip "P" in PlayerPanels (fills with the charge, flashes when ready, hidden with no banked level); chips are 12 px apart.
- [x] Bots (`BotController.powerUp`, `BOT_POWER_UP` in botData.ts): press the chord when ready and safe (no enemy within 120 px, which
      also covers the time after a clash blast or knockback) or at once when the health share is under 0.4, after a 0.3-1.2 s delay.
- [x] LAN: `puCd` is in FIGHTER_SPEC (renderState.ts); `puWin` / `puLock` are sim-only; snapshots copy whole fighters.
- [x] Tests: tests/unit/powerUp.test.ts (12). Headless Valley expert Naruto vs Sasuke, form 4, 16 seeds (.scratch/claude/powerform.ts):
      before (old rule) 3.2 s / 2.3 s per fight in a power form, 12 ult clashes, wins N 13 / S 3; after 18.5 s / 15.5 s,
      10 ult clashes, 15 power-up bursts, wins N 7 / S 8 / 1 timeout; average fight 62 s (before 52 s).

### Power-up follow-ups (2026-11-19)
- [x] No giant spirit on the manual power-up: `revealForm(w, f, spirit = true)`; the power-up passes `false`, the `transform`
      event carries `spirit`, and Juice/HeroFx draw Kurama/Susanoo only when it is true (the ultimate path is unchanged).
- [x] Bots power up as soon as it is ready; with an enemy within 120 px they first escape, then power up.
- [x] Bot escapes (`BOT_ESCAPE` in botData.ts, `escape`/`escapeMove`/`trackPressure` in bot.ts): 2+ enemy clones within 90 px,
      18% HP lost in 2.5 s with an enemy close, HP < 35% with an enemy within 110 px, or cornered. Dash away (Chidori, Rasengan
      dash, Goku's blink; no Luffy escape yet: his moves need an anchor), aiming for ~300 px, 4 s between escapes unless HP < 15%.
      After an escape: power up first, else fire a charged far ultimate.
- [x] Ult aim (hero.ts `incomingThreat`, `ultimateTarget`, `launchBlock`): an ult fired with an enemy ult or big shot incoming
      aims at it (clash); otherwise it locks the real enemy, never a shadow clone; clones no longer set the ult off early.
- Numbers (32 valley seeds, expert Naruto vs Sasuke, form 4): power-form time per fight 21.9 s / 20.2 s (was 3.7 / 2.7),
  first form at 14.1 s (was 32.3), 2 power-ups and 7.5 escapes per fight, ult clashes 17/32. Search 3000-3199: 183 fights,
  88 ult clashes, 108 Naruto / 69 Sasuke / 5 draws. Clips: seed3106 (Sasuke wins on 9 HP, ult clash at 42.8 s from 497 px)
  and seed3101 (draw, ult clash at 22.1 s from 432 px).

## Air launch for all heroes + Luffy rubber bounce (2026-11-20)
- [x] `AIR_LAUNCH` now has `luffy` and `goku` (type `AirFollow` in data/heroes.ts); `airLaunchOf(hero)` covers naruto, sasuke, luffy, goku. All three non-Sasuke
      heroes use the kick key and the same stages in `stAirLaunch` (fighter.ts): wind-up, the way up (`follow`: 'slingshot' | 'pull' | 'blink'), 3 air hits.
      A reversal by another hero uses that hero's own style (`startAirLaunch` runs the defender's moves). maxChain 4, decay 0.65 and airCd are unchanged.
- [x] Luffy ('pull'): Gum-Gum uppercut launch, the arm shoots out and latches on (`latch` 0.08 s, drawn with `stretchLen` / `stretchAngle` and HeroFx.stretchLimb),
      the arm reels him up (960 px/s), 3 hits, the last a heavy swat. Launch range 110 px (`range`), his punches reach far. Bot air guard counts up to 170 px for Luffy.
- [x] Goku ('blink'): knee launch, Instant Transmission (emits 'blink', `airBlinkTo` picks a free spot beside / above the enemy), a 0.1 s `arrive` pause (the
      defender can still ask for the air guard), 3 hits, the last a hammer: kbY 560 straight down (crash-through platforms work, `CRASH.minVy` 400).
- [x] A third fighter interrupts: if anybody else hits the enemy (`lastAttacker` is not the attacker), the combo ends (`endSpecial`, the enemy's `airT` is cleared). A hit on the
      attacker already ended it (flinch). No stuck states (tests settle after 7 s).
- [x] Luffy bounces ranged attacks (`REFLECT`, hero.ts `canReflect` / `reflectLive` / `reflectsSupers`, projectile.ts): every form. Gear Second / Third guard (new `reflects` on
      the forms, keep 50% / 40%), Gear Fourth 25%, Gear Fifth 10%, base form only in the first 0.3 s of a guard (`REFLECT.baseWindow`, keeps 50%). Super blasts only from
      Gear Fourth (`REFLECT.superFromLevel`). Juice: 'BOING!' text on a Luffy reflect. Bot: `reflectStep` now runs BEFORE flight / grapple (mobility), and a base-form bot
      lets go of the guard and raises it again for each shot.
- [x] botReflect.test.ts "a hard Gear Fifth bot guards against gunfire..." fixed: cause was the bot flying / grappling toward the shooter (mobility took the inputs before
      `reflectStep`), so it never raised the guard. Fixed by calling `reflectStep` first.
- [x] Tests: tests/unit/airLaunchHeroes.test.ts (21): launch + follow-up for Luffy / Goku, goku hammer vy >= 400, reversals across hero pairs, mixed-hero cap, cooldown, third-fighter
      interrupts (enemy / attacker), Luffy reflect (Gear Second.. Fifth, base window). Updated luffyBuffs.test.ts (reflect rules), heroUpgrades.test.ts (clone hp is rounded),
      bots.test.ts (roundCap 240 for the 6-bot hero match).
- [x] Balance (`.scratch/claude/ffa.ts`: N, S0, HEROES, MAP, OV env; dojo, expert, startForm 4, weapons off, no orbs (heroPowers false), like the valley scripts; the lobby default
      has weapons on and heroPowers on, with no start form). Changes: Goku hp 100 -> 95, Goku combo x1.8 -> x1.35, Goku Kamehameha cooldown 2.6 -> 3.8, Goku blink cooldown 2.2 -> 3.2.
      Before (Goku 100 hp, x1.8): 32 seeds N 8 / L 7 / G 17. After: seeds 1-32 N 10 / L 11 / G 11; four sets of 32 (128 fights) N 38 / L 45 / G 45.
      Winner ends with about 15% of his peak health, fights about 81 s. Per fight (seeds 1-32): fresh launches N 3.3 / L 1.6 / G 2.4, reversals 0.4 / 0.8 / 0.5, power-ups 1.0 / 0.2 / 1.0
      (Luffy's form usually comes from his ultimate first), Luffy reflects 0.2, ult clashes 0.06, crashes 2.2. Naruto vs Sasuke valley 16 seeds: before N 10 / S 6, after N 10 / S 6.
- Note: a bigger sample is needed to tell small tuning steps apart (32 seeds swing by about 8 points); Naruto hp 106-112 made Naruto vs Sasuke 13 / 3, so it was not used.

### Luffy visible launches, beam bounce, power-up first (2026-11-20)
- [x] Bots (bot.ts, botData.ts): a Luffy bot with the launch ready and an enemy within 110 px uses a hero move 0.2x as often (`luffyPunchFirst`) and never spends the
      combo after the first landed punch, so two punches land and the launch fires. A ready (or within 4 s, `BOT_POWER_UP.ultHold`) power-up comes before the ultimate,
      a bot in BLOCK may start it, and `counterUltimate` no longer answers an enemy POWER-UP as if it were an ultimate (it made Luffy fire his ultimate first).
- [x] Luffy bounces Kamehameha beams (hero.ts `beamHits` -> `reflectBeam`): a live rubber guard facing a beam turns it into a slow ki shot (tier 0, no clash, damage x reflectDamage)
      that flies back at Goku, 'reflect' event, "BOING!". Bot: `reflectStep` guards when an enemy is charging / firing a beam at its front (`vsLuffyBeam`: Goku fires it 3x
      likelier at a Luffy 110+ px away). Super beams only from Gear Fourth.
- [x] Balance after this: Luffy hp 105 -> 100. 64 dojo seeds (1-64): N 23 / L 17 / G 24. Per fight: Luffy launches 2.2-3.1, reflects 2.9-3.6, power-ups 1.0 each.
      Naruto vs Sasuke valley 16 seeds: N 11 / S 5 (before 10 / 6).
- [x] Tests: Kamehameha bounce test in airLaunchHeroes.test.ts; botReflect.test.ts uses 4 seeds; heroUpgrades.test.ts (leaf / ship / factory bot match) roundCap 240.
- [x] Search (.scratch/claude/search3.ts, S0 4000, 200 seeds; score = musts: winner < 25% hp, each hero launches, 2 reversals, 2 Luffy reflects, each powers up, 1 crash; bonus
      ult clash, 3-hero chaos, lead changes). Clips: clips/brawlkai-clip-dojo-naruto-vs-luffy-seed4033-r1.json (Luffy wins, 72 s) and ...seed4080-r1.json (Goku wins, 87 s).
      Replay == live (verify3.ts). The 200 seeds had no ult clash.

### 3-way clip readability pass
- [x] Clips: `rosterFromConfig` now writes look / colour / label per hero (like the lobby); `clipLook()` falls back to the hero default look when a roster entry has none (replay `clipShot`). `clipFileName` lists every hero (`...-naruto-vs-luffy-vs-goku-...`). `.scratch/claude/search3.ts` takes `MAP` from env. Tests: clip.test.ts (look fallback, roster looks, file name).
- [x] Luffy bounce moment (visual only): rubber squash/stretch pose 0.32 s (`FighterView.boing`), big bouncing `BOING!` pop (`WorldRenderer.popText`), 3 rings + flash + sparks, hot trail on the bounced shot (`markHot`), hit-stop 0.12 s, camera kick, new `boing` sound. Same pass: bigger `LAUNCH!` pop with rings, thick pulsing Luffy arm while latched, Goku blink flash at both ends, `CRASH!` pop and shockwave.
- [x] Bots: `ultDuel` (bot.ts): two heroes with flying bomb ultimates (Bijudama, Spirit Bomb, Indra's Arrow) both ready, >= 250 px apart with a clear line: fire at once so the shots meet. `duelFoe` holds a ready bomb ultimate for the duel up to `BOT_FIGHT.duelHold` (8 s).
- 3-way dojo, 128 seeds: wins naruto 34% / luffy 35% / goku 31%. Per fight (32 seeds): Luffy reflects 4.8, fresh launches about 3 per hero, power-up 1 per hero (at 14 s), ult clashes 0.28 (about 1 fight in 4).

## Celestial Colosseum map (2026-11-20)
- [x] New map 'celestial' (CELESTIAL COLOSSEUM), 84x44, built for the 3-way hero fight: a floating marble palace above a cloud sea at twilight.
      Rows: tower tops 8 (spawns P1 left / P2 right), sky bridge 11 (cols 27..56, spawn P3), high slabs 15, grand balconies 20, halo ring 24 (cols 37..46),
      middle slabs 28, low balconies 31, low slabs 33, round stage 37 (cols 20..63, steps 38-39), terrace 40 (wall to wall, no fall pit).
      Golden chains: col 4 / 79 beside the towers (8..39) and col 36 / 47 from the bridge through the ring to the stage (12..36).
      `orderedSpawns` (Naruto left tower, Luffy right tower, Goku on the bridge). 6 weapon spawns, 3 power orbs (stage centre, middle slabs).
      Open lines: rows 19, 23 and 36 run tower to tower (about 1200 px). All 330 nav nodes reach each other.
- [x] Files: src/sim/map/maps/celestial.ts (boxes CELESTIAL_SOLID / CELESTIAL_SLABS / CELESTIAL_LAND, left half mirrored), src/art/celestialArt.ts
      (solid marble painted over exactly the '#' cells, tileset leaves them transparent; one-way slabs and chains are tiles, so a crashed slab vanishes;
      dome + drum, grand arch with orange swirl / blue star orb / red straw hat banners, halo, crystal finials, braziers; parallax: twilight sky,
      aurora, moon, setting sun, floating islands with waterfalls, cloud sea), src/render/CelestialFx.ts (flames, embers, petals, crystal glints,
      emblem glow, god rays). Hooks: maps/index.ts, tileArt.ts (THEMES + CELESTIAL_TILES), arenaArt.ts, backgroundArt.ts, WorldRenderer.ts, Atmosphere.ts.
- [x] Tests: maps (celestial 6/6), backgrounds, valley, arena, crash, fallDeath, randomMap, core, spawnSpot, snapshot, balanceScenarios, bots: all pass.
      Headless ffa (expert, form 4, 8 seeds): N 2 / L 3 / G 3, no timeouts, avg 73 s, 3.4 crashes per fight.
- Screenshots: full map, dome/bridge, stage emblem, left tower, START SPOTS (rendered in the cloud copy, see the agent report).

## Power-up transformation animations (2026-11-20, visual only)
- [x] New `src/render/PowerUpFx.ts` (class `PowerUpFx`, made by WorldRenderer as `powerUpFx`). Juice `powerUp` now calls `powerUpFx.handle(e, cam)`; the sim is untouched.
      The windup reads `f.stateTime` (0.8 s), so it matches the sim. The burst layer lasts 1.05 s from the 'burst' event.
- [x] Common: ground rings that close in, energy motes that converge, manga focus lines, a rising rumble, a camera push-in
      (`CameraDirector.pushIn`, zoom +24% and a lean, eased; ignored by manual / focus cameras; humans stay framed). Burst: white flash disc,
      300 px light pillar, a ground shockwave and an air shockwave, a short screen flash, hit-stop 0.1 s, and the form name pop
      (`powerUpCall`: KURAMA MODE!, GEAR FIFTH!, SUPER SAIYAN BLUE!, RINNEGAN!...; size capped so it fits a close view; dark auras use the light colour).
      The plain `transform` float text is skipped while a power-up plays (no double name).
- [x] Naruto: three orange chakra streams spiral in, a ground seal (spiral + 8 trigram ticks), cloak flames rise; fox-eye cut-in (slit pupil, Kurama Mode: bar pupil) that flashes at the reveal; burst = 14 flame spikes + cloak flames.
- [x] Sasuke: black / purple flames rise with embers, lightning crackle grows; eye cut-in: Sharingan (3 spinning tomoe), Mangekyo (pinwheel), Rinnegan (ripples); burst = black flame spikes + lightning.
- [x] Luffy: G2 pink steam pouring off the shoulders; G3 the bone balloon inflates beside him, then pops; G4 four rubber bounces (`FighterView.boing`) with smoke and the boing sound; G5 drums of liberation (4 beats, ring pulses, `puDrum`), white clouds swirling, "HA!" pops, burst with "HAHAHA!" and white rings.
- [x] Goku (and Vegeta): ground cracks, rocks and debris float up, the aura grows, lightning from the 2nd form; burst = tall aura flare + rock blast + lightning.
- [x] Other heroes: generic aura charge and burst in their form colours. No giant spirits (ult only, unchanged).
- [x] Sounds (audio/sounds.ts): puNarutoCharge/Burst, puSasukeCharge/Burst, puLuffyCharge/Burst, puGokuCharge/Burst, puDrum. Other heroes keep powerCharge/powerBurst.
- [x] Typecheck clean. Tests powerUp, heroes, snapshot, clip, netRender, heroDemo, kirinSound pass.
- Check frames: /mnt/user-data/outputs/powerups/ (cloud copy). Test trick: force the move from the console (set power/formBank/formHp, state 'special' + specialKind 'powerUp', emit the start event) and pause the 'match' scene.

## BIG 3 vs GOKU: Ichigo kit, Goku Ultra Instinct, 3v1 rules (2026-11-20)
- [x] Ichigo (bleachHeroes.ts, heroes.ts AIR_LAUNCH.ichigo): air launch like Goku's (2 landed hits, kick key: rising slash, shunpo to the enemy, 3-hit sword combo 7/7/13, last hit kbY 560 crashes through platforms; same parry / reversal caps; `airLaunchOf('ichigo')`).
      Base ability is now SHUNPO (kind 'blink', 3 charges, recharge 3.4 s, range 112, cut 8 on arrival, 0.22 s i-frames) in place of ZANGETSU RUSH. Getsuga Tensho buffed: speed 510 -> 540, range 325 -> 380, size 7 -> 8, size per form 1.1 -> 1.5,
      damage 18 -> 22, per form 2 -> 3.5. Getsuga is a tier-1 shot: it clashes with other ults / shots and Luffy's guard bounces it. Forms unchanged (Tensa Zangetsu, Hollow Mask, Full Hollow, Horn of Salvation; power-up BLOCK+PUNCH works like the others).
      Bots: `blinkFlurry` (bot.ts) now also runs for Ichigo (2-3 quick shunpo steps).
- [x] Goku ULTRA INSTINCT = 5th form (follows Blue; speed x1.4, damage x1.55, knock x1.6, reach 14, flies; 5th super name SILVER SPIRIT BOMB; silver hair / eyes / aura in heroArt.ts). maxLevel('goku') is 5, so a 5th orb or `startForm: 5` reaches it.
      Auto dodge (`UI_DODGE` in data/heroes.ts, `tryUiDodge` in hero.ts, hooked in `applyHit`): every melee / kick / shot / blast hit from another fighter rolls `chance` 0.62 (world rng, deterministic) if the dodge is off its 0.45 s cooldown;
      a dodge takes no damage, sidesteps 30 px, ignores all hits for 0.32 s, and opens a 1.1 s counter (melee damage x1.3, one blink charge back, no blink cooldown). No dodge while reeling, down, grabbed, guarding, or from falls / fire / hazards.
      Event `uiDodge` {f, attacker, fromX, toX, y}; basic fx in `Juice.uiDodgeFx` (silver afterimage streak, ring, DODGE! pop).
- [x] Outnumbered rule (`UNDERDOG` in constants.ts, `underdogMul` in combat.ts): only when team sizes differ, the smaller team deals x(1 + 0.45 per extra enemy) and takes damage / (1 + 0.7 per extra enemy) from melee / kick / shot / blast; counts living real fighters, so it fades as the big team shrinks. Never in a free-for-all or equal teams.
      3v1 already had: no friendly damage, clash and reflect skip allies (a reflected shot belongs to Luffy, so it never hits his team).
- [x] Goku bots (botData.ts `BOT_GOKU`, bot.ts `gokuVsMany`, target score): only when outnumbered. Targets the most isolated enemy, blinks out of a crowd (2 enemies within 95 px, 1.3 s gap), throws the ultimate at two clustered enemies.
- [x] Tests: tests/unit/ichigoUiTeams.test.ts (Ichigo launch / shunpo chain / Getsuga / clash / power-up, UI form + dodge chance, determinism, no dodge outside UI, 3v1 rules, reflect never hits allies). heroes.test.ts: Goku has 5 forms / 5 super names.
- [x] Balance (`.scratch/claude/big3.ts`, `$HOME/big3.sh`: HEROES, TEAMS, GF = Goku start form, OV, V=1, K=1; celestial, expert, others form 4, Goku form 5, no orbs, 64 seeds): Goku wins 30 / 64 (47%; seeds 1-32 44%, 33-64 50%), fights about 105 s (60-150),
      winner side ends at about 20% of its peak health. Per fight: Goku UI dodges 20-26, Goku blinks 41-51 (chains 23-29), Ichigo blinks 26 (chains 19), Getsuga 1.3, fresh launches G 1-2 / I 2-3 / L 3 / N 2, reversals 1.6-1.7, Luffy bounces 1-2, sling chains 10-12, ult clashes about 0, power-ups 1.0 each, crashes 3.
      Before this work (Ichigo old kit, Goku Blue): Goku 0 / 16.
- Notes: the video lobby needs Goku start form 5 (others 4); start form 4 for Goku is plain Blue (no dodge). Fighters can leave the map sideways from the towers (x < -160): seen 2 / 32 early deaths (Naruto, Goku) by `fall`, the map needs side walls. `heroUpgrades.test.ts` "instant replay with Naruto clones" fails with or without my changes (checked with UI form and UNDERDOG off).

## 3-way clash pass: bounces, chains, directional slings, dodging, Luffy ult telegraph (2026-11-20)
- Ult bounce: Luffy's guard bounces Goku's Spirit Bomb and Naruto's Bijudama (REFLECT.superFromLevel 0, superKeep 0.4, superSpeedMul 1.5, BIG BOING moment). Bots guard against ults (ultReflect 0.95).
- Goku Instant Transmission: 3 charges (cooldown 0.22, recharge 3.6) and BLINK_CHAIN window 1.1 s. Bots flicker and dodge with it (blinkFlurry, blinkDodge).
- Slingshot (SLING): Naruto clone slingshot and Luffy JET BAZOOKA chain up to 3 times, also in base form. Quick windup 0.16, grace 0.7, clash radius 46. Rival slings clash (slingClash).
- Directional slings: a held direction aims the sling at every chain step. No direction: auto-lock. Bots keep auto-lock.
- Bots: dodgeCharged (BOT_DODGE) and ultTiming (fire the ult at a committed target). Luffy ult at Luffy-bait: ultAtLuffy.
- Luffy ult telegraph (LUFFY_ULT): rise 0.22 s (about 84 px), charge 0.65 s, aim freeze at 0.6 of the charge, then the giant fist. Aim: real enemy over clone, intercepts an incoming ult (aimFist). Visual in render/ClashFx.ts.
- Base form: Naruto slingshot and Goku Vanish Strike work. Spirit Bomb and Kamehameha stay form-gated (NOT done, by design).
- Balance: Luffy hp 100 to 140 (buff). Celestial 3-way, 32 seeds, expert, form 4: N 11 / L 10 / G 11. Valley Naruto vs Sasuke, 16 seeds: N 12 / S 4 (was 10 / 6). No nerfs applied.
- Dodge measurement, 32 celestial seeds: before 4.78 ults started, 3.19 landed, hit rate 0.67. After 5.63 started, 3.19 landed, hit rate 0.57, dodge success 0.33 to 0.43. No effect in valley.
- Tests: tests/unit/slingChain.test.ts (22). Edited: heroes (Luffy hp cap 145), botReflect, baseAbilities, projectileClash, ultimateArea (underdog share, LUFFY_ULT.riseVy 0), heroUpgrades replay (press ability 2 until clones appear).
- [x] BIG 3 follow-up (2026-11-20): Zangetsu Rush is back on PUNCH + KICK together (hold KICK to carry it further; own cooldown `rushCd` 2.5 s; same dash numbers as before: damage 15, speed 455, time 0.23 / max 0.56). Shunpo stays on the base button. The dash data is `base.dash` of Ichigo (next to `blink`); bots use both (`combo` kick pick in bot.ts).
      Celestial map: new solid box `edgeWall` [0, 0, 0, 7] (mirrored) above each tower, so nobody can leave the map sideways; painted in `celestialArt.ts` paintTower as a one-tile pylon (floor painter skips it). Test: first / last column solid.
      UNDERDOG and all older Goku / Luffy numbers kept. Re-run (64 seeds, same setup): Goku 28 / 64 (44%; seed blocks 25% / 63% / 56% / 31%), average length about 108 s (66-179), winner side ends at about 15% HP.
      Per fight: UI dodges 17-24, Goku blinks 45-47 (chains 26-27), Ichigo blinks 25-28 (chains 19-22), Getsuga 1.1-1.3, fresh launches G 1.1-2.3 / I 1.3-2.1 / L 2.4-3.5 / N 1.7-2.2, reversals 1.1-1.8, Luffy bounces 1.8-2.9, sling chains 8.6-12.5, power-ups 1.0 each, crashes 3-3.6, ult clashes about 0.

## Hero moments art pass (2026-11-20, visual only)
- [x] New `src/render/HeroMomentFx.ts` (WorldRenderer `moments`, called first in `Juice.handle`, synced each frame). Afterimages are real silhouettes:
      the fighter's container is drawn into a pooled RenderTexture (18) and tint-filled. Note: `rt.draw(gameObject, x, y)` ignores the object's own position.
- [x] Ultra Instinct (keyed by the form flag `autoDodge`, not by index; `autoDodgeForm` in PowerUpFx.ts): calm silver wisps rising and star glints on the fighter;
      each dodge leaves 3 silver copies that flow back along the attack line, silver speed lines, a small "DODGE" text and a soft `uiWhoosh`.
      The counter flash (white X cut, ring, "COUNTER") shows on the first hit within UI_DODGE.counterTime after a dodge (tracked from events: no new net field).
      Juice.uiDodgeFx keeps only its particles and ring. Power-up: calm silver windup (no shake, no rocks), thin silver rings and star glints, "ULTRA INSTINCT!", sounds puUiCharge / puUiBurst.
- [x] Ichigo: Shunpo = a black copy where he stood, a red copy half way, black-red speed lines, `shunpo` sound, "xN" on chains. Getsuga Tensho ('ichigo:second' shots):
      a big crescent (blue-white in base form, black-red in forms), trailing sparks and a fading scar on the ground under the wave. Air launch: a crescent slash.
      Power-ups (PowerUpFx style 'ichigo'): Bankai black-red reiatsu pillar + "BANKAI! TENSA ZANGETSU!", the Hollow mask growing over the face, the Full Hollow roar rings + "RAAAGH!",
      the Horn of Salvation's tall dark flames and horns. Sounds puIchigoCharge / puIchigoBurst.
- [x] Luffy ult telegraph: haki flames, body-twist lines, the hand on the shoulder, a swelling haki fist at the end of the stretched arm, an inward ring pulse and a filling gold arc (a clear timer), steam.
      Release: 22 speed lines along the punch, a shoulder burst ring, a short flash.
- [x] Slingshots: a thick trail behind every flying sling (Naruto orange, Luffy red); chain step = clone POOF smoke + double ring; sling clash = flash disc, 3 shockwave rings up to 160 px, 16 star spikes, a short screen flash (the CLASH! text stays in ClashFx).
- [x] Goku Instant Transmission: a copy left behind in the aura colour, light cross flashes at both ends, "x2!" / "x3!" chain pops.
- [x] Luffy big bounce (reflect with `big`): a giant balloon belly that swells and wobbles, wide gold / white rings, and a thick bright trail on the bounced ult (tier >= 1 shots near the bounce).
- [x] Typecheck clean. Tests netRender, powerUp, snapshot, clip, heroDemo, kirinSound, ichigoUiTeams, slingChain pass. heroes.test.ts has 3 failing sim tests (form health),
      from the parallel Goku form change, not from this visual work.
- Frames: /mnt/user-data/outputs/fx2/ (cloud copy). Not captured in the browser (too rare in short bot runs): Getsuga on screen, a sling chain / sling clash, the big BOING.

- [x] Goku now has 4 forms (2026-11-20): SUPER SAIYAN 3 removed; forms are SS, SS2, SS BLUE, ULTRA INSTINCT (form 4, all UI numbers and the auto dodge unchanged). Dragon Fist went with SSJ3 (`DRAGON_FIST.level = -1`, every form uses Vanish Strike).
      Level data moved: super names (4), heroArt looks / FormFx, heroMoves Kamehameha looks (SS, SS2, Blue, UI), fighterArt mane only for the `saiyan3` hair style, HeroComboArt blue ki from form 3.
      Compensation so UI is not weaker (it lost one level of Spirit Bomb scaling and one form-health layer): Spirit Bomb steps x4/3 (size 6 -> 8, damage 13 -> 52/3, radius 12 -> 16 per form, so UI keeps its old bomb), new `formHpMul` (Goku 1.25: `formHpOf(hero)` in heroes.ts, used by fighter.ts, hero.ts and the HUD layers) keeps 450 form health at form 4.
      Without the form-health fix Goku won 13 / 64; with it 27 / 64 (42%), avg length about 99 s. Tests: heroes.test (4 forms again), dragonFist.test (now checks Dragon Fist is off), ichigoUiTeams, heroRefinements (uiCd), spirit bomb test numbers.
- [x] Video search 2 (`.scratch/claude/vsearch.ts`, S0 6000, 200 seeds, Goku start form 4): 93 Goku wins, 39 seeds with all musts, 64 seeds with an ult clash, 0 slingshot clashes. Clips: seeds 6148, 6149, 6013 (clips/brawlkai-clip-celestial-naruto-vs-luffy-vs-ichigo-vs-goku-seed*-r1.json), replay == live. (Seed 6041 clip is from before the form change: stale.)
- [x] Celestial banners (2026-11-20): under the arch, left to right: orange swirl (Naruto), red straw hat (One Piece, centre), black hollow-mask banner
      with red trim (Bleach, new, original motif). Dragon Ball moves to the place of honour: a big blue-and-gold star-orb medallion with ribbons on the
      dome face (`HONOUR`, paintHonour). Towers: orange over red (left), hollow mask over blue star orb (right). Visual only (celestialArt.ts).

## Battle-damaged look at low health (2026-11-20, visual only)
- [x] `src/render/damageLook.ts` `damageLevel(f)`: 1 below 30% hp, 2 below 15% hp, only in the base look (formLevel 0). A transformed fighter keeps the form look;
      when the form ends at low hp the damage shows. Reads only hp / maxHp / power state, so it works in clip replays and mirror (net) matches.
- [x] `src/art/battleDamage.ts` `bakeDamaged(scene, look, level)`: copies the baked body / head / arm sheets and paints over them (cached per look and level).
      Cloth, skin and hair pixels are found by colour (shade-fitted match to topColor / skin / hairColor). Marks come from a hash of the position inside each
      frame's cloth / skin box, so they stay on the body from frame to frame. Tears show skin, frayed dark edges, dirt on cloth, bruises on skin, dirt and
      (level 2) blood on the face, stray hair strands. Per hero (by `design`): Naruto torn sleeves + ragged hem; Luffy torn shirt + chest bruise; Goku gi ripped
      at the shoulder with the blue undershirt showing; Sasuke ripped top + bruise; Ichigo torn shihakusho + ragged hem. Every other look gets the generic version.
- [x] FighterView: base textures come from `baseTex()` (the damaged set when `damageLevel` > 0, not with external PNG sheets). Idle: a slight hunch, arms hang lower,
      a heavier breathing bob. `showsPowered` ignores the damaged set. HeroMomentFx `hurtDrops`: now and then a sweat drop, at level 2 sometimes a blood drop.
- [x] Typecheck clean. Tests netRender, clip, snapshot, heroDemo, powerUp pass. Frames: /mnt/user-data/outputs/damaged/ (cloud copy).

## Ghosts option + impact slow-mo (2026-11-20)
- [x] GHOSTS rule: `MatchConfig.ghosts` (default on; ghosts need Brawl). Lobby rule row `GHOSTS: ON/OFF` (`LobbyCfg.ghosts`, saved with the lobby, share link wire gets one more number, old links stay ON),
      `?ghosts=0|1` in `defaultSetup` (else the saved lobby value), LAN `RoomConfig.ghosts` (protocol sanitize + NetLobby row + room.ts), clip `setup.ghosts` (the full `config` already holds it).
      Headless: `.scratch/claude/ghosts.ts` (imported first in every script that builds a Match) turns ghosts off when `GHOSTS=0`.
- [x] Impact slow-mo: `MatchConfig.impactSlowmo` (default off in the sim; the game passes `settings.impactSlowmo`, default ON, row `IMPACT SLOW-MO` in Settings; `?impact=0|1`; the LAN server always passes true;
      scripted trailer shots pass 0). It reuses the finalKill slow-mo in `Match` (`timeScale`, `startSlowmo` now takes a scale and `focus`), so it is only pace: the sim ticks are the same.
      Triggers (`IMPACT` in match.ts): hit damage >= 28, or knockback >= 650 with damage >= 10 (new optional `kb` on the hit event), ult clash blast, crash through a platform at >= 550 speed
      -> 0.35x for about 0.45 s, at most one per 90 ticks. Any kill of a roster fighter -> 0.25x for about 0.8 s, always (not co-op bot kills). The longer one wins (finalKill 0.2x stays on top).
      New `MatchEvent` `impactSlow` -> MatchScene: sound, small shake, `camDir.pushIn`; the dark vignette in HudScene was removed (the user did not like the dimming), nothing darkens the screen now.
 Snapshot got optional `slowmoScale` / `impactCd`.
- [x] Clips / videos: `ClipPlayer` builds the Match from the clip config, so the slow-mo is replayed exactly, and `clipFrames()` / `__TRAILER__.step()` already add `DT * m.timeScale` per frame,
      so rendered videos get the extra frames with no change. Old clips (no `impactSlowmo` in config) stay as they were. The vignette is in the normal HUD only (the trailer HUD has none).
- [x] Tests: `tests/unit/ghostsImpact.test.ts` (ghosts on / off after a death, lobby / share / LAN config, slow-mo on / off, cooldown, kill wins, sim identical with and without, snapshot).

## Ult clash fix, Kamehameha launch, team combo ult, shared ult timers (2026-11-20)
- [x] Shorter fights: `POWER_UP.charge` 6, `HEALTH_MULT` 2.
- [x] Ult clash: `ULT_CLASH.alwaysClash` (two tier-2 non-beam shots always clash, any form), `incomingThreat(..., anyHeight)` for `fireBomb` / `aimFist`. Allies' ults never clash (tests `spiritBombClash`, `allyUltNoClash`).
- [x] Goku Kamehameha `launch` (flies the target away), bot `kameLaunch`; bots hold the ult for the launch and the Spirit Bomb duel (`ultDuel`).
- [x] TEAM COMBO ULT (`sim/teamUlt.ts`, `render/ComboFx.ts`): Naruto + ability + kick + block calls the allies with an ult ready; they stack, charge together, one merged volley; bigger clash blast vs an enemy ult. Bots: `teamUltStep`, `holdForCombo`. Test `teamUlt.test.ts`.
- [x] ONE ult recharge time `ULT_COOLDOWN = 16.65` s (mean of the old values; `ultCooldown()` and `PARTNER_ULT_CD` use it) and ONE wind-up `ULT_WINDUP = 1.55` s (mean of the old charge times) in `constants.ts`.
      Wind-up is used by every gathered bomb, the beam supers (Vegeta, Law, Yuno: min = max charge), Luffy (`rise 0.22` + `charge ULT_WINDUP - 0.22`) and the team combo (`TEAM_ULT.chargeMax`).
      Instant (centered) ults and Ash's partner ult have no wind-up and stay as they are. Tests updated: heroes, ultimateWindup, projectileClash, spiritBombClash, slingChain, heroRefinements.
- Old clips made before this are stale (6013, 6148, 6149, 7169, 7170 ...). Search S0=7000, 200 seeds: clips 7061, 7019, 7151 (`clips/`).

## Jiren hero (2026-11-23)
- New hero `jiren` (Dragon Ball). He is a data hero like Vegeta. No new engine system.
- New files: src/sim/data/jiren.ts (stats, moves, forms, combo), src/art/jirenArt.ts (look, form glow, head and body drawing), tests/unit/jiren.test.ts.
- Changed files: src/sim/data/heroes.ts (HEROES entry), src/art/heroArt.ts (HERO_ART entry), src/art/appearance.ts (design name), src/art/fighterArt.ts (body and head hooks),
  src/sim/data/rosterSpecials.ts (PRIDE STRIKE), src/render/Juice.ts (special sounds), src/render/PowerUpFx.ts (Goku-style power-up fx), src/render/TransformationArt.ts (timings).
- Kit: Pride Rush (base dash punch), Power Impact (kick key, charged beam), ultimate beam on ULT_WINDUP and ULT_COOLDOWN, Pride Strike (attack + ability).
  Forms: Meditation, Power Release, Full Power, Full Power Burst. Select him in the lobby or the FIGHTERS screen (HERO_ORDER); bots play him with the generic bot code.
- Balance: no existing hero changed. Bot duels vs Goku (expert, test map, 80 rounds, hero kills): Jiren 13, Goku 19.
- Gaps: Jiren has no special power-up or beam art. He uses the generic beam, the Goku power-up style and the default special strike. Art is procedural and unchecked by eye.
- Tests: typecheck clean. jiren, heroes, heroDemo, sheets, rosterSpecial, ultimateWindup pass (run in a Linux copy: the Windows node_modules fails on Linux).
- Redesign (canon look): pale lavender bald egg head, slanted black eyes with a thin rim, flat nose and grim mouth (drawJirenHead, now takes the head mode).
- Outfit: black high collar and shoulder yoke, red V torso, full red arms with long white glove cuffs, short thick black legs and boots (drawJirenBody, paintArm hook).
- Look fields: skin #d9d2e0, topColor red, accentColor, pantsColor and shoesColor black. White glove colour is the constant JIREN_GLOVE (no new Appearance field).
- Forms: eyes go red-white and the rim turns red at form 3 and 4, abs lines at form 3 and 4. The aura data in JIREN_ART.fx is unchanged.
- Preview: run .scratch/claude/runJirenPreview.sh, output shorts/jiren-preview.png (forms 0-4, 3 poses, Goku and Vegeta for scale). No Phaser needed.
- Second pass (2026-11-23, D111): Jiren has his own look and moves. Nothing is copied from Naruto or Goku now.
- Look: the red chest is big and ends in a V. The yoke and collar are black. The arms are thick and red and hang at his sides. The legs are short and thick.
- Face: the eyes are black slanted almonds. The brows meet in a V. He looks angry. Forms 3 and 4 have red eyes and a torn suit.
- Idle: he stands still with his feet apart. He breathes slowly. In form 1 (MEDITATION) his eyes stay shut while he stands.
- Combo: three straight punches at shoulder height, then one heavy straight punch with a shock ring. The data still says kick for hit 4 (shared hitbox and test rule).
- JIREN'S EYE FORCE (ability 1, was PRIDE RUSH): he stops, his eyes go wide, then a shockwave pushes every close enemy away. Same damage, knockback, stun and cooldown as PRIDE RUSH. Code: src/sim/jirenMoves.ts.
- POWER IMPACT (kick key): one open palm forward, the other fist at the hip. A red-white sphere grows on the palm, then flies out along the beam line. The beam numbers did not change.
- FULL POWER ENERGY WAVE (super): palm forward, the other arm across the chest, legs wide. A thick red wave with a white core. The ground cracks.
- Power-up: his own style. He stands still, a grey-white or red-white aura rises, the ground cracks and rocks lift. Lightning only in form 4. The power-up into form 1 is a floating cross-legged meditation with shut eyes.
- New files: src/sim/jirenMoves.ts, src/render/JirenPose.ts, src/render/JirenFx.ts. Hooks (all gated to Jiren): fighter.ts, hero.ts, bot.ts, fighterArt.ts, battleDamage.ts, FighterView.ts, HeroFx.ts, PowerUpFx.ts, TransformationArt.ts, heroDemo.ts, HeroMoveGallery.ts.
- Preview: run .scratch/claude/runJirenPreview2.sh. Output: shorts/jiren-preview-v2.png (8x), -v2-3x.png and -v2-1x.png. It uses the real pose and FX code and prints colour checks.
- Bot duel: .scratch/claude/jirenDuel.ts (expert, test map, 81 rounds). Kills: Jiren 35, Goku 49, other 2. One round hit the time cap.
- Tests: tests/unit/jiren.test.ts covers Eye Force (windup, hit, reach, cooldown, determinism) and Power Impact. The full unit suite passes except 4 tests that also fail without the Jiren hooks (3 Kirin art tests, 1 Naruto Clone Launch bot test).
- Not checked: the moves in a live browser match at normal speed, and the super in a live match.
- Third pass: Jiren is now drawn in side view like Goku. The head is a small bald profile with one angry eye. The body faces the same way.
- He has the same height and legs as Vegeta. His chest is 2 rows taller, his shoulders are 1.22x wider and his arms are 3 px thick.
- Check: run .scratch/claude/runJirenPreview3.sh (shorts/jiren-preview-v3.png, checks a-f) and .scratch/claude/jirenIngame3.cjs (shorts/jiren-ingame-v3.png).

## Tournament Arena map 'void' (2026-11-23)
- New map `void`: a flat stone ring (40 x 3 tiles) in starry space, six floating one-way chunks, open sides. Falling off is a ring-out.
- Files: src/sim/map/maps/void.ts, src/art/voidArt.ts (tiles, backdrop, rock under chunks, rubble). Registered in maps/index.ts, tileArt, backgroundArt, arenaArt, Atmosphere.
- Tests: typecheck clean. maps, backgrounds, lobby, fallDeath, randomMap, core, snapshot pass in the Linux copy. Preview: shorts/void-arena-preview.png.
- Clip: clips/brawlkai-clip-void-jiren-vs-goku-seed96-r1.json (form 3, Jiren wins by ring-out). Notes: shorts/jiren-vs-goku-void-notes.md. Video not rendered.
