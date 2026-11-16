# BRAWLKAI — developer guide

2D pixel-art side-view arena brawler for the browser (up to 10 fighters: 4 local humans + bots).
Includes an anime-hero expansion (M9): Naruto / Luffy / Goku as tiny fighters with a base ability each
(instant transmission / rasengan / gum-gum pistol, D51 + D62-D66), a second ability on the kick key, a super (both keys) and four
transformation forms each, raised by eating power orbs (D58); forms have no timer, a stacked form-health bar absorbs damage first (D61).
Phaser 3 + TypeScript + Vite. All art and audio are generated procedurally at startup.

**Resuming work? Read `PROGRESS.md` first** (milestone checklist + "next steps"), then skim
`DECISIONS.md` for the reasoning behind non-obvious choices.

## Commands
```
npm run dev        # Vite dev server (http://localhost:5173)
npm run build      # typecheck + production build into dist/
npm run preview    # serve dist/
npm test           # Vitest unit tests (pure sim logic, runs in Node)
npm run test:e2e   # Playwright browser tests (uses installed Edge on Windows, else bundled Chromium)
npm run typecheck  # tsc --noEmit
npm run balance    # bot survey across every map (scripts/balance.ts)
npm run sim -- 8 8 test normal 1   # headless bots-only balance report (matches bots map difficulty seed)
npm run herofight -- 4 test        # headless Naruto vs Sasuke bots at a start form: close-range share, damage split, guards
npm run trailer    # records + encodes the game trailer into trailer/ (see scripts/trailer/README.md)
npm run host       # LAN multiplayer: build, serve game + WebSocket server on one port, print LAN URLs + QR (README)
npm run server     # the game server alone (use with `npm run dev` and ?server=ws://host:8080)
```

## Architecture (the one rule: the simulation never imports Phaser)
```
src/sim/      Pure TypeScript game simulation. Deterministic, fixed 60 Hz step, seeded RNG.
              Runs in the browser AND headless in Node (unit tests, bot balance sims).
  world.ts        World = one round: tilemap, fighters, projectiles, items. world.step(intents)
  match.ts        Match = rounds, scores, round phases, mode rules. Owns the current World.
  fighter.ts      Fighter state machine driven ONLY by an Intent each tick.
  physics.ts      Custom AABB-vs-tile physics (one-way platforms, ladders, drop-through).
  combat.ts       Damage/knockback math (pure functions, unit tested).
  projectile.ts   Bullets: swept raycast vs tiles + fighters, ricochet/pierce rules.
  explosion.ts    Radial blasts: damage/knockback falloff, wall cover, chain reactions, tile breaking.
  fire.ts         Burning status, fire patches, burning/spreading wooden tiles.
  prop.ts         Crates / barrels / gas canisters: dynamic bodies (standable, pushable, carryable).
  item.ts         Weapons lying around + live throwables (fuses, sticky C4, mines, molotov impact).
  gimmicks.ts     Map gimmicks from MapDef.gimmicks: movers, hazards (crusher/laser/tunnel/fissure), gravity
                  zones, supply drops, conveyors, ship waves, cannons (fired with Interact).
  hero.ts         Heroes: power-orb transformation levels (D58), hit math for rasengan / stretch punches /
                  gatling / beams / chakra bomb, Goku's blink destination, Luffy's grab probe, and Naruto's shadow
                  clones (summon / recall / dismiss: D63). Data: data/heroes.ts (HEROES: base = ability 1,
                  second = ability 2 on the kick key, super = both keys, forms[], combo, wallWalk, sprintArmsBack).
                  Move states live in fighter.ts (heroButtons, stHoldFly, stRasengan, stPistol / stRocket /
                  stSwing, stBlink, stWallWalk, stBeam, stGatling, stBomb, stSuperFist...).
                  Shadow clones are REAL fighters in slots the World reserves after the players (`Fighter.master`);
                  `Match` only walks `roster()` (the players), so modes and scores never see them. Anything that
                  indexes fighters by player (controllers, looks, recordings) must cover `world.fighters.length`.
  replay.ts       RoundRecording (intents per tick) + ReplayPlayer (deterministic re-simulation).
  awards.ts       Post-match awards from match stats. data/modifiers.ts = chaos cards.
  data/weapons.ts ALL weapon stats live here (guns, melee, throwables, gadgets, powerups, FIRE/CARRY
                  tunables). Balance by editing this file only. Prop stats: data/props.ts.
  map/            Tile types, ASCII map parser, runtime TileMap, map definitions (maps/*.ts).
  events.ts       SimEvent union. The sim pushes events (shot, hit, kill, land...) that the
                  renderer/audio drain for juice. The sim never plays sounds or draws.
src/input/    Keyboard (event.code based) + Gamepad API (gamepad.ts) -> Intent. Bindings (bindings.ts, with
              conflict detection) saved in localStorage. menu.ts = unified menu nav for keys + pads.
              touch.ts = on-screen controls for phones (press synthetic keyboard keys, D-pad in menus);
              devices.ts = last-used device + PlayStation/Xbox button names (menus show the right glyphs).
src/net/      LAN multiplayer code shared by client and server (no Phaser, DOM or Node imports; a test enforces it):
              protocol.ts (validated wire messages), renderState.ts (lean snapshot codec onto a mirror Match),
              intentWire.ts (controls + edge bits), client.ts (NetClient, reconnects), timeline.ts (interpolation
              buffer), remoteSim.ts (mirror Match fed by snapshots), predict.ts (client-side prediction of this device's
              own fighters: sandbox World + rewind/replay, D77). sim/snapshot.ts + World/Match.snapshot()/restore().
server/       Node-only authoritative server (D70-D76): session.ts (Match + bots + controls), room.ts, hub.ts,
              server.ts (http+ws, tls), static.ts, host.ts (`npm run host`), netsim.ts (latency / jitter / loss).
src/ai/       Bots (pure TS, no Phaser — run headless too). Same Controller/Intent contract as humans.
  nav.ts          Nav graph: standable cells + ladders; jump/fall/drop edges found by simulating the
                  real fighter code in a sandbox (MANEUVERS input scripts that bots replay). A*, Dijkstra.
  bot.ts          BotController: perception (line of sight, memory, no wallhacks), utility goals
                  (fight/loot/heal/flee/roam), aiming, throw solver, melee, dodging, stuck recovery.
  botData.ts      Difficulty / personality / per-weapon AI value tables. Tune bots here.
  botsim.ts       Headless bots-only match runner (balance report + tests).
src/art/      Procedural pixel-art generators that bake Phaser textures at boot.
              ArtProvider (art/index.ts) is the asset-loader abstraction: swap in real sprite
              sheets later by implementing the same interface.
              avatarSprites.ts / susanooArt.ts / spiritKit.ts = the giant spirits (Susanoo: core + wings + arms, Kurama: body + tails), drawn big
              and baked in parts; spiritForm.ts = the pixel-by-pixel show-up reveal (rise / spread) used while an ultimate loads;
              heroArt.ts = hero looks (base + one Appearance override and one FormFx per form: aura, tails, extras);
              externalSheets.ts = optional low-res PNG sheets per hero (format: docs/ASSETS.md).
src/trailer/  Trailer mode (?trailer=1 clean bot match, ?trailer=1&shot=<id> scripted deterministic shots, driven
              frame by frame by window.__TRAILER__). Touches no sim code: it patches bot intents, moves the camera.
src/audio/    sfxr-style WebAudio synth + sound definitions + AudioManager (pitch randomized);
              music.ts = procedural chiptune sequencer (tracks as data).
src/render/   Phaser-side views: FighterView, WorldRenderer, Fx (pooled particles), CameraDirector (human players
              are a hard constraint, D52), Decor (visual-only themed props + light pools, D54),
              HeroFx (auras, stretched limbs, clones, chakra/ki orbs, cannonballs), Juice (event → fx/sfx).
              Reads sim state each frame (interpolated with prevX/prevY) — never mutates it.
src/scenes/   Boot (bake assets) -> Title menu -> [Lobby (+ Creator) | Controls | Settings] -> Match
              (+ Hud overlay above with the pause menu, Background parallax scene below).
              Settings/Controls also run as overlays over a paused match.
              FightersScene.ts = hero cards + the embedded moveset viewer (HeroMoveGallery in embedded mode), opened from the title.
              kit.ts = shared menu kit (HintBar with keyboard / PS / Xbox / touch glyphs, panel, rowBar, meter).
              lobby.ts = Phaser-free lobby model (slots/rules -> MatchSceneData), unit tested.
              NetLobbyScene.ts = Host game / Join game (room lobby for LAN play); netSetup.ts = server match -> MatchSceneData.
              MatchScene has a network mode (`data.net`: a RemoteSim, no stepping) next to the local one.
src/game/     Display config (640x360 native, integer scale factor), settings, profiles (keyboard players' name /
              hero / look, edited on the title screen and shared with the lobby, D53).
```

### Frame loop (MatchScene.update)
poll each controller -> Intent per fighter, step `match` in fixed 1/60 s ticks via an accumulator
(scaled by `match.timeScale` for slow-mo), drain `world.events` into Fx/Audio/Hud, then
`renderer.sync(world, alpha)` with interpolation.

## Conventions
- Units: pixels, seconds, radians. Screen coords (y down). Angles: 0 = facing direction, +down.
- Entity position: `x` = horizontal center, `y` = FEET (bottom of AABB). AABB = [x-w/2, y-h, x+w/2, y].
- Tile size 16 px. Native view 640x360; canvas = 640k x 360k (k = integer); camera zoom = k * z.
- `src/sim/**` must not import from phaser, `src/render`, `src/art`, `src/audio`, or touch `window`.
  No `Math.random()` in sim — use `world.rng`. Keep sim entities plain data (snapshot-able).
- Tunables: weapons in `sim/data/weapons.ts`, movement in `sim/constants.ts`, maps in `sim/map/maps/`.
- Fighters are driven only through `Intent` (sim/intent.ts). Never poke fighter state from input code.
- Controls (D50, D61): the keyboard has no jump key: Up is the jump (derived in the sim from `upJumps`, always on
  for keyboard players), drop-through is a double tap of Down. Bots and pads have `upJumps = false` (pads: A jumps).
- Visual-only randomness (particles) may use Math.random.
- Keep files focused; prefer data tables over branching code for per-weapon/per-map behavior.

## Adding things
- Weapon: add an entry to `WEAPONS` in `sim/data/weapons.ts` + a pixel sprite in `art/weaponArt.ts`
  (ASCII pixel map keyed by the same id). Unit test `tests/unit/weapons.test.ts` validates data.
  Throwables/gadgets/powerups are the same table (`throw` / `gadget` / `powerup` blocks instead of `gun`/`melee`).
  Check the sprite at `/?scene=art&page=weapons` (magenta dot = grip).
- Map: add a builder function to `scripts/mapgen.py` (or hand-write `sim/map/maps/<name>.ts`): ASCII rows +
  legend (see mapData.ts), 10 `S` spawns, `w` weapon spawns, props `c b g t l`, optional `gimmicks`, and a
  theme (`art/tileArt.ts` THEMES + `art/backgroundArt.ts`). Register it in `sim/map/maps/index.ts`.
  `tests/unit/maps.test.ts` checks spawns, bot connectivity and a stuck-free bot match automatically.
- Sound: add an sfxr param set in `audio/sounds.ts`, trigger from an event handler in `render/Juice.ts`.
- Hero: a `HEROES` entry in `sim/data/heroes.ts` (stats, 4-hit combo with a `kick: true` finisher, base / second /
  super abilities, `forms`), a look + per-form overrides and `FormFx` in `art/heroArt.ts` (reuse/extend the parts in
  `art/fighterArt.ts`; same pixel density as everyone), then wire the move states you need in `sim/fighter.ts` and
  drawing in `render/HeroFx.ts`. Check it at `/?scene=art&page=heroes`. Names live only in data.
- Map markers: `P` = power orb spawn (maps without one use weapon spawns). (`powerBias` in map data is unused.)

## Testing
- `tests/unit/*.test.ts` — Vitest, Node. Pure sim logic only (no Phaser).
- `tests/e2e/*.spec.ts` — Playwright (`PW_EXECUTABLE=/path/to/chrome` to use a preinstalled browser;
  in cloud containers: `/opt/pw-browsers/chromium`). Screenshots go to `tests/e2e/screenshots/` (ignored).
  The game exposes `window.__GAME__` (`match()`, `scene()`, `game`).
  URL params: `?scene=match` skip title, `?scene=art` sprite inspector (`&page=weapons|heroes`), `?bots=N`, `?diff=easy|normal|hard|expert`, `?mode=deathmatch&time=120`, `?scene=lobby|controls|creator`,
  `?heroes=naruto,luffy,goku` (heroes in player order, humans first), `?powers=0` (no power orbs),
  `?humans=0..2`, `?speed=4`, `?seed=123`, `?map=test`, `?timer=1` (setTimeout game loop — needed
  when the tab is hidden, e.g. the Claude browser pane, where requestAnimationFrame is paused).
- Debug keys in match: F1 hitboxes/debug overlay, F2 cycle sim speed (1x/2x/4x), F3 frame step, Esc pause.
- Title-screen state lives in localStorage (`scrapyard.profiles`, `scrapyard.settings`): fresh browser contexts
  (Playwright) start from defaults (names P1/P2, scrapper fighters, Test Arena, 2 players).
- `maps.test.ts` also asserts that standing still at any spawn is safe for 8 s (D55).
- Synthetic `KeyboardEvent`s dispatched on `window` with a `code` drive the real input path (handy in tests).
- `src/sim` modules import each other in a cycle (fighter → item → explosion → prop → explosion...). That's
  fine because they only call each other at runtime; never use another sim module's exports at load time.

## Gotchas
- **Phaser reuses Scene instances** (restart, start again): anything a scene creates in `create()` (arrays
  of texts/images, flags, timers) must be reset at the top of `create()`. Touching a destroyed BitmapText
  crashes with "Cannot read properties of null (reading 'chars')" (D56, `tests/e2e/reentry.spec.ts`).
- Don't name Scene members `renderer` or `time` (they shadow Phaser.Scene properties).
- The Bash tool chokes on heredocs that contain an odd number of apostrophes: write long scripts or text
  to a file first.
- Use Write/Edit (or sed) for file edits — PowerShell `Set-Content` adds a UTF-8 BOM.
- `keyboard.endFrame()` runs on Phaser POST_STEP (main.ts) so every scene sees `justPressed` edges.


<!-- karpathy-guidelines (multica-ai/andrej-karpathy-skills) -->

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.

## Writing style for explanations (priority)

Write every explanation in ASD-STE100 (Simplified Technical English).

- Use short sentences. Use one idea in each sentence.
- Use active voice and simple present tense.
- Use simple words. Use one word for one meaning. Use the same name for the same thing every time.
- Do not use idioms, slang, or phrasal verbs with many meanings.
- Use numbered steps for procedures.
- This rule applies to explanations only. Do not change code, commit messages, or file names.
