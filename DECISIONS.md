# Decision log

Newest at the bottom. Each entry: what was decided and why.

### D1 — Name: BRAWLKAI (was "SCRAPYARD RIOT")
Renamed from SCRAPYARD RIOT. Short, made-up, anime-flavoured ("brawl" + "kai"), easy to render in a pixel font. The "scrapyard/scrapper" fighter class and the `scrapyard.*` localStorage keys keep their names on purpose (saved settings and profiles survive the rename).

### D2 — Custom deterministic AABB physics instead of Phaser Arcade Physics (override of default)
The spec asks for simulation state separate from rendering (replays, killcams, netcode) and for
bot-vs-bot balance simulations. Arcade Physics bodies live on Phaser game objects inside a Scene,
which makes headless Node simulation and snapshotting awkward. Platformer physics against a tile
grid (one-way platforms, ladders, drop-through, ledges) is small enough to own: `src/sim/physics.ts`.
Result: the whole game simulation runs in Node (Vitest + balance sims at thousands of ticks/sec),
is deterministic with a seeded RNG, and is still stepped at a fixed 60 Hz exactly like the default.

### D3 — Canvas = 640k x 360k with integer k, camera zoom = k * z
The game world is designed at 640x360. Instead of CSS-scaling a 640x360 canvas (blurry or
non-integer), the canvas itself is 640*k by 360*k (k = largest integer that fits the window) and
the camera's base zoom is k. The smart camera zooms smoothly around that (z ~ 0.7–1.6), which is
unavoidable for a shared camera; `pixelArt` + `roundPixels` keep it crisp.

### D4 — Own keyboard handler using `event.code`, not Phaser's keyboard plugin
Phaser uses `keyCode`; with NumLock off, Numpad4 reports keyCode 37 (ArrowLeft), which would make
P2's attack key move P1... `event.code` is the physical key regardless of NumLock/layout. Also lets
us latch taps shorter than a frame so no input is ever dropped.

### D5 — Control scheme
- Separate Jump button AND "Up also jumps" (when not on a ladder and not aiming). Players expect
  W/Up to jump; the dedicated button makes precise aiming + jumping possible.
- **Hold attack to aim; automatics fire while held; semi-autos fire on release.** Press-to-fire
  wastes the first shot horizontally before you can adjust the angle; release-to-fire makes
  "hold, sweep, let go" feel great for pistols/snipers, and a quick tap is still an instant shot.
  Automatics spray immediately and you can sweep the spray while holding — the fun part of an SMG.
- Mid-air shooting is allowed (no planting in air) — jump-shots and shotgun-recoil jumps are fun.
- Avoid Ctrl/Alt in default binds: with two players on one keyboard, P2 holding Ctrl while P1
  presses W would close the browser tab.
- P2 has both numpad and laptop keys bound by default, so no setup is needed on either keyboard.
- Walking over a weapon auto-picks it up only if that inventory slot is empty (fast, no key needed);
  otherwise Interact swaps it. Empty guns are auto-tossed (they become a thrown object) so fighters
  keep scavenging.

### D6 — Fighter rendering = baked body frames + separate head + arms baked at 32 angles
Legs/torso poses are baked per appearance (crisp pixel art). The head is a separate sprite so
Big Heads is a 2x integer scale and hats/hair are drawn once. Arms are thin, so they are pre-drawn
at 32 angles x 2 lengths (crisp lines at any aim angle, no rotated-texture jaggies). Weapons are
rotated at runtime around their grip. The whole fighter container flips with `scaleX = facing`.

### D7 — Tiles are 16 px, maps are ASCII
A standing fighter is 22 px tall (~1.4 tiles), crouched 14 px, so a 1-tile gap is a crawl space
(used by Night Train tunnels). ASCII rows with a legend are readable, diffable and data-driven.

### D8 — Bullets are fast projectiles with a swept raycast per tick (not instant hitscan)
Visible tracers, travel time for snipers across big maps, bullets can be dodged by rolling, and
ricochet/pierce logic falls out of a DDA tile walk. Speeds stay < 2 tiles per tick anyway.
Bullets spawn at the shoulder (never inside a wall, point-blank shots always connect) while the tracer
is drawn from the muzzle.

### D9 — Interact is context-sensitive: pick up > grab > toss weapon
One button covers pick up / swap, grabbing an enemy, and throwing your weapon when there's nothing
else to do. Keeps the per-player key count at 9 so two people fit on one keyboard. While grabbing:
Attack/Interact throws (Up = high lob, Down = spike), Kick knees (3 knees = auto-throw). Victims mash
any button to struggle free.

### D10 — Knocked-down fighters have a 12 px hitbox
Getting knocked down is also a way to dodge bullets flying at chest height — it's what makes
knockdown combos feel fair and keeps shotgun fights dynamic. Crouching (14 px) dodges standing fire too.

### D11 — Rounds end 0.9 s after the last enemy dies
Gives trades and falling bodies a moment to resolve (so a double-KO becomes a DRAW instead of an
arbitrary winner) and lets the final-kill slow-mo breathe.

### D12 — Placeholder "wanderer" dummies in M1
Real bots are M3. A 60-line WandererController (same Controller/Intent contract) lets one person test
combat alone now (`?bots=N` or 0-8 on the title screen). It will be deleted when M3 lands.

### D13 — Playwright uses the installed Microsoft Edge on Windows
Avoids a ~150 MB Chromium download; CI/other OSes fall back to bundled Chromium (`PW_CHANNEL` overrides).
`?timer=1` switches Phaser to a setTimeout loop so automated/hidden tabs still simulate.

### D14 — Throwables: hold to aim + power ramp, release to throw; grenades cook from the pin
Same "hold attack, sweep with up/down, release" gesture as guns, so there's one aiming skill. Throw
power ramps from 55% to 100% over 0.45 s of holding, so a tap is a short lob and a held throw goes
far. Frag grenades start their fuse when the pin is pulled (attack pressed): cooking is a real
risk/reward choice, and getting knocked out of the throw (or dying) drops the live grenade at your
feet. Humans get a dotted arc preview (not bots — they'll compute it themselves).

### D15 — Mines and C4 are throwables, the medkit is a gadget, powerups are instant
The design doc listed prox mines / remote C4 under gadgets. As throwables they reuse the whole
aim/throw/live-item pipeline (and stack charges on pickup). C4 keeps its slot at 0 charges as a
detonator while any of your charges are live. Medkit sits in the gadget slot so you choose when to
heal; speed / strength / Bullet Time apply on touch and never take a slot.

### D16 — Bullet Time = the world slows to 40%, its owner gets two updates per tick
Instead of special-casing timers, the owner's fighter update simply runs twice per sim tick while the
match timeScale drops to 0.4. Their movement, aim, fire rate and cooldowns are all 2x relative to
everyone else, bullets stay at world speed, and the sim stays deterministic.

### D17 — Props are one-way-from-above platforms, pushed sideways, solid to every projectile
Full rigid-body stacking would be overkill. Bodies falling onto a prop land on its top (same feel as a
one-way platform, drop-through-able); walking into one pushes it at 70% of your speed (heavier
barrels resist). Every projectile stops on props — carried crates double as bullet shields, carried
barrels are a terrible idea. Interact lifts the prop next to you; any action button throws it.

### D18 — Fire: status on fighters, patches on the ground, burning tiles in a map
Burning fighters take 7 HP/s (credited to whoever lit them) and spread it by touch; rolling burns it
off 3.5x faster, water/medkit puts it out. Fire patches are tiny falling bodies with a lifetime.
Wooden walls/platforms ignite, spread to wooden neighbors and collapse after ~3 s — fire reshapes maps.
Flames, flares and rockets do NOT pass through wood/glass like bullets (they burn / explode on it).

### D19 — Explosions: linear falloff, 65% cover from bullet-stopping walls, always knock down
Blast damage = base * (0.2 + 0.8k) with k = 1 - dist/radius (dist measured from the body's edge),
knockback biased upward so bodies fly. Line of sight is checked against bullet-stopping tiles only
(glass and wood are blown through). Explosions ignore roll i-frames. Live explosives in range
sympathetically detonate after 0.08–0.2 s so chains ripple instead of popping in one frame.

### D20 — E2E tests don't assume wall-clock frame rates
Headless Chromium in CI/cloud containers renders with software GL at ~25 fps. Tests wait for sim
ticks with a generous timeout instead of asserting ticks-per-second. `PW_EXECUTABLE=/path/to/chrome`
points Playwright at a preinstalled browser when the bundled one doesn't match.

### D21 — Double jump, wall jump and sprint pulled forward from the anime spec (M9) into M3
The owner queued an anime expansion (docs/ANIME_EXPANSION.md) whose movement changes apply to every
fighter. Bots navigate with a graph built from movement capabilities, so the moves landed before the
nav graph instead of forcing a rebuild later. Wall jumps can't repeat off the same side until you land
or touch the other wall (no infinite climbing); one air jump, refreshed by landing and by wall jumps;
sprint = double-tap a direction (in the sim, from intent edges, so bots and replays get it for free).

### D22 — Nav graph edges come from simulating the real fighter, bots replay the same scripts
Hand-modelling jump arcs drifts from the real physics the moment a constant changes. Instead each
standable node runs ~25 scripted input sequences (running jump, late steer, short hop, double jumps,
walk-offs, drop-throughs) through `updateFighter` in a sandbox World; wherever the fighter lands
becomes an edge. Bots line up on the node center, stand still, and replay that exact script, so they
land where the graph says. ~150 ms per map, cached per map definition. Tiles that break later
(glass, burnt wood) aren't rebuilt into the graph: bots notice a failed edge, penalize it and re-plan.

### D23 — Bot perception is honest; bots are deterministic per seed
Bots see enemies only within a difficulty-based sight radius with tile line of sight (glass/wood are
see-through), hear anyone within 70 px or anyone who fired within 650 px, and remember last-known
positions for 5 s. Each bot has its own seeded Rng, so headless sims and replays are reproducible.

### D24 — Rounds have no time limit yet
In ~300 simulated bot rounds, 2 ended as two survivors who never met (120 s sim cap). A sudden-death
rule (shrinking arena / hazards / "hunted" reveal) belongs with the mode rules in M4/M7.

### D25 — Sudden death = reveal, then drain (Brawl)
Default 75 s into a round: bots learn everyone's position (humans already share one camera), then
15 s later everybody loses 2 HP/s. Drain kills credit the last attacker (env kill, "OUTLASTED!"). It's
configurable (off/45/75/120) in the lobby. Chosen over shrinking arenas because it works on any map.

### D26 — Deathmatch respawns reuse the Fighter object
`World.respawn` resets the fighter in place (Object.assign with a fresh fighter) so renderer views,
controllers and stats keep their references; the corpse simply disappears. Spawn = the spawn point
farthest from living enemies (with jitter), 1.5 s protection. Ties at the buzzer go to overtime:
next kill wins.

### D27 — Lobby navigation: left/right pick a column on slot rows, change values on setting rows
With 10 slots × 4 fields, giving every field its own row would be 40 rows. Slot rows use a column
cursor (Enter cycles the value, Shift+Enter cycles back); setting rows change with left/right like
every other menu. Gamepads join by pressing START (taking the first empty or bot slot).

### D28 — Gamepad movement isn't rebindable, buttons are
Left stick + d-pad always move/aim (that's what every pad player expects); only buttons rebind.
Pad slots follow connection order; an unplugged pad leaves its fighter idle instead of crashing.

### D29 — Map gimmicks are a handful of generic primitives, not per-map code
Movers, hazards, gravity zones, supply drops, conveyor tiles and anchored props cover all nine design-doc
gimmicks (elevators/girders/hooks/minecarts are movers; crushers/lasers/train tunnels are hazards; the
lab's low-grav switch is a toggling gravity zone; helicopter drops are supply drops; chandeliers are
anchored props). New maps (including the M9 anime maps: rocking ship, low-gravity planet) mostly need data.

### D30 — Bots navigate static geometry only
The nav graph is built in a sandbox without movers, hazards, drops or toggling gravity. Every map is
designed to be fully connected without movers (tests enforce spawn-to-spawn and weapon reachability);
movers are shortcuts/hazards for humans. Bots pay extra path cost through hazard footprints and flee
active or telegraphed hazards. Revisit in M8 if bots should ride elevators deliberately.

### D31 — Backgrounds render in their own scene underneath the match
The match camera zooms smoothly and shakes; parallax layers shouldn't. BackgroundScene has its own integer-
zoom camera, reads the match camera's view center for parallax, and the match camera is transparent.

### D32 — Maps are generated by scripts/mapgen.py, then committed as ASCII data
A tiny Python grid builder (rects, platforms, ladders, markers that nudge themselves onto free floor)
keeps 70–96 column maps consistent and editable. The output is still the plain ASCII MapDef format, so
hand edits work too (but regenerate after editing the builder).

### D33 — Replays re-simulate instead of snapshotting
Recording a round costs 1 + 3×fighters numbers per tick (intents + sudden-death level). The replay builds a
fresh World with the round's seed/settings and re-steps the log — a unit test asserts the replayed world
equals the original one field by field. Fast-forward runs in 1500-tick chunks per frame so long rounds
don't hitch. Brawl only (Deathmatch respawns are Match-driven and rounds don't end on a kill).

### D34 — Ghosts are Brawl-only and push, never damage
Ghosts keep dead players busy (pillar: no dead time) without deciding rounds: BOO shoves things around and
can shake a chandelier loose (which can kill — credited to nobody/last hitter), but ghosts deal no direct
damage and are invisible to bot targeting.

### D35 — One chaos card per round, deterministic from seed + round
Cards never repeat back to back. Fixed modifiers (`?mods=`/config) stack with the round's card. Effects
live next to the systems they change (gravity in World, damage in combat, bounces in projectiles).

### D36 — Bounty = sole match leader
Brawl leader = most round wins (kills break ties), Deathmatch leader = kills − suicides; nobody wears the
crown while tied. The bounty is captured at the start of each tick so the kill that takes the lead from
the bounty still counts as claiming it.

### D37 — Modes share one "respawn mode" flow in Match
Everything except Brawl is one long round with a respawn queue; mode rules hook into `modeKill` (scoring) and
`stepDeathmatch` (per-tick rules + win checks). Kill events are processed by `processWorldEvents(from)` so
tests can kill fighters directly. Team rules are normalized in the Match constructor per mode.

### D38 — KotH hill placement is automatic
The hill is the spawn/weapon point closest to the map center (vertically weighted), 5 tiles wide. No map data
needed, so every current and future map supports KotH; maps can add explicit hills later if needed.

### D39 — Co-op uses fixed fighter slots for waves
The World's fighter list is fixed, so bot slots start "gone" and are respawned per wave (count = wave + 1,
capped by slots; HP and weapons scale; every 5th wave one bot becomes a boss). Revives refund the life a
queued respawn would have cost.

### D40 — Music is sequenced live, not rendered
A 25 ms lookahead scheduler plays oscillator notes from data patterns (tempo, chord roots, 16-step patterns).
Tiny, tweakable as data, and switches tracks instantly (title → match → intense on sudden death/overtime/boss).

### D41 — Balance by survey, not by feel
`npm run balance` runs bot matches on every map and prints kills per weapon and round lengths. Target: no weapon
above ~25% of kills, rounds 20–60 s. The fists were dominant because bots spawned unarmed and kept brawling, so the
fix went into the data (combo damage 5/5/10, 80% of weapon spawns filled at round start, 5–9 s respawns) rather
than into bot logic.

### D42 — Phaser in its own chunk, version baked in, errors shown on screen
The engine is ~80% of the bundle and changes rarely, so `manualChunks` keeps it cacheable across game updates.
`__APP_VERSION__` (vite `define`, from package.json) is shown on the title and in the crash overlay, so bug
reports name a build. Uncaught errors show a small overlay instead of failing silently.

## M9 — Anime Universe expansion

### D43 — Any fighter can grab any hero power-up
Hero, map and power-up are independent (spec). The matching hero gets the full transformation (combo,
kick, special, 18–20 s); anyone else gets `GENERIC_BOOST` (+12% speed, +20% melee damage, +15% knockback,
12 s, aura in the power's color, no special). Pickups stay contested and denying one is a real play.

### D44 — The ABILITY button fires the special; guns are never replaced
The game has no built-in ranged attack, so "replaces the ranged attack" became "the special lives on the
ABILITY intent bit": chakra bomb, rubber bullet (stretch), ki blast (tap = small, hold = charge up to 3x).
Transformed combos replace only the bare-fist combo; held melee weapons keep their own combos but get the
damage/knockback/reach multipliers; picked-up guns work exactly as normal while powered. Expiry restores
everything (and so does death).

### D45 — Shadow clones are sim effect entities (superseded by D63: clones are now real fighters)
`World.clones` hold position/facing/timer; each strikes once in a short window and vanishes. They never
think, never take damage and are not fighters (the fighter list stays fixed for replays/bots). Deterministic,
so instant replays show them.

### D46 — Heroes are the modular fighter with new parts, not new sprites
Hair (`ninja`, `saiyan`), hats (`strawhat`, `headband`), faces (`whiskers`, `foxeyes`, `scar`), tops
(`tracksuit`, `openvest`, `gi`) and shorts were added to the same baker, so heroes have exactly the same pixel
density, poses and arm system as every fighter (spec §1). The powered look is just a second Appearance
(yellow hair, red eyes, flushed skin). External PNG sheets are optional per hero (`art/externalSheets.ts`,
validated, low-res only) and fall back to procedural art when missing.

### D47 — Power-ups are rare, one at a time
After 12–20 s, then every 26–38 s, one power-up drops at the map's `P` spot (fallback: weapon spawns) if
none is lying around. The themed map's own power is 3x likelier. On by default in the lobby and quick
match, off in Gun Game and in every unit test unless enabled (keeps old seeds deterministic).

### D48 — Map gimmicks for the anime maps stay fair
Ship waves shove loose props/items but only nudge grounded fighters (35% of the push, standing still) —
never a cheap ring-out. The ship "rocks" visually (background bob) instead of tilting the camera, so pixels
stay crisp and controls stay honest. Cannons fire on Interact with a 5 s cooldown and credit the gunner.
Alien gravity fields are static (no toggle) so the nav graph knows the bigger jumps. Leaf trunks are dirt
(not burnable wood) so fire can't delete wall-jump surfaces the nav graph relies on. The forest stream was
left out: water tiles are deadly and a shallow-water tile wasn't worth a new tile kind yet.

### D49 — Names in data (IP)
Hero names, power names, pickup names and palettes live only in `sim/data/heroes.ts`, `data/weapons.ts` and
`art/heroArt.ts`. Before any public release they can be renamed/re-skinned into original archetypes without
code changes. No anime artwork, music or sounds are used; everything is procedural or original.

## M10 — Overhaul (crash fix, controls, base abilities, menu, camera, animation, map detail)

### D50 — Up is the jump button; drop-through is a double tap of Down
Players expect W / ArrowUp to jump, and the old "Up also jumps" only did the ground jump (double/wall jumps
needed the separate key), which felt broken. For keyboard players (`upJumps`) the sim now derives the jump
button from Up, except while Up means something else: climbing, aiming (Up sweeps the angle), grabbing (lob),
ledge hang, charging a special, flying. Up used for something else stays *latched* until released, so letting
go of a gun's trigger while holding Up never fires a jump. Pads don't get it (stick-up jumping fights aiming).
Down + Jump used to drop through platforms; now crouch + jump just jumps, and dropping is a double tap of Down
(first press must be a tap of at most 0.25 s, the second within 0.3 s of releasing it) so long crouches and
dodges never drop you. Works on one-way tiles, props and movers, from normal/crouch/roll. Bot nav scripts drop
the same way. Settings → UP / W JUMPS turns the Up-jump off.

### D51 — Every hero has a base ability on ABILITY (Goku's Levitation was replaced by Instant Transmission in D62)
Heroes used to be plain fighters until a rare power-up appeared. Now ABILITY always does something:
Goku = Levitation (8-direction flight, no gravity in any state while flying, a 4.5 s ki meter that refills on
the ground, take off with ABILITY or with a jump when out of air jumps; hits, grabs, ladders and ledges end it;
unlimited while Super Saiyan), Naruto = Rasengan (0.14 s orb wind-up, 0.2 s gravity-free dash, the first
fighter touched is blasted, stops at walls), Luffy = Gum-Gum Pistol (stretch punch at 0 / up / down angles that
hits everything along the arm; a fist that touches a wall while extending anchors and yanks him there = Gum-Gum
Rocket, with a fresh air jump). While fully transformed ABILITY fires the power's special instead (the generic
boost from another hero's pickup keeps the base ability). Separate cooldown (`baseCd`) from the special. Data in
`HEROES[...].base`. Bots use Rasengan / Pistol in their range band (never on invulnerable targets); Goku bots
don't fly (flight isn't in the nav graph). Balance survey: base abilities stay well under 3% of kills.

### D52 — The camera treats human players as a hard constraint
The old camera framed every fighter equally with a 0.55 zoom floor, but maps are 70–96 columns wide, so
players at opposite ends fell off screen. Now humans must fit (zoom can go down to 0.3); bots and ghosts are
included while the zoom stays at 0.62 or closer, otherwise the view leans toward them as far as possible
without losing a human; after smoothing, a hard correction snaps zoom/position if a human would leave the safe
area. Margins are in screen pixels and reserve room for the score bar and player panels; zooming out reacts
faster than zooming in. When the camera is clamped at a map's bottom edge, HUD panels fade while a fighter is
behind them.

### D53 — Player profiles drive the main menu and the lobby's keyboard slots
Name, hero and look per keyboard player live in `game/profiles.ts` (localStorage). The title cards edit them;
the lobby loads its KEYBOARD 1/2 slots from them and the creator writes back, so the two screens never
disagree. Names (8 characters from the pixel fonts' charset, typed via `keyboard.typed` so every keyboard
layout works) become fighter labels everywhere. The URL `?heroes=` still overrides (tests, links). Quick-match
map / players / bots / skill are settings (`quickMap` may be `random`, resolved from the match seed).

### D54 — Map detail is a visual-only decoration layer, placed deterministically
Indoor maps were flat colored walls. Each theme now has its own back-wall material with 3 detail variants
chosen per cell by hash, plus ~60 procedural props (`art/decorArt.ts`) placed by `render/Decor.ts`: wall,
floor, ceiling, building-face and outdoor rules against the tile grid, spacing, per-prop caps, kept clear of
spawn markers and walkable surfaces, seeded by map id (same layout on every load and in replays). Props are
muted and sit behind fighters; lamps add flickering additive light pools; a few animate (2 frames). The sim
never sees them, so nav graphs, tests and balance are unaffected.

### D55 — Maps must not kill a player standing still at spawn
The factory spawned fighters on conveyors feeding crushers (dead in about 5 s) and the mine spawned two on the
minecarts' start positions (dead in 1.2 s). Spawns moved in `scripts/mapgen.py`; movers got an optional
first-departure `delay` (the carts wait 5–6.5 s). `maps.test.ts` now checks that every spawn on every map is
safe for 8 s.

### D56 — Phaser reuses Scene instances: reset per-run state in create()
The "Cannot read properties of null (reading 'chars')" crash: HudScene and LobbyScene kept arrays of
BitmapTexts as class fields; on the second run (restart, quit and play again, re-entering the lobby) they still
held the previous run's destroyed texts, and setText() on a destroyed BitmapText reads its nulled font data.
Every scene now resets its arrays and flags at the top of create() (MatchScene also resets pause/replay state,
so a restart from the pause menu no longer starts paused). `tests/e2e/reentry.spec.ts` covers restarts and
re-entries.

### D57 — Animation pass on the existing rig
More body poses instead of a new rig: a 6-frame run with contact / down / up hip bob, knee drive and heel kick;
distinct jump / apex / fall; hover, skid, landing squash, punch anticipation, cross and haymaker frames; idle
weight shift. The view eases arm swings between locomotion poses (attacks and aiming stay snappy), leans into
runs, sprints and flight, squeezes on turn-arounds, and gives every fighter its own breathing phase. External
sprite sheets (docs/ASSETS.md) are unaffected.

## M11 — One power orb, form ladders, three moves per hero

### D58 — One pickup (the power orb); every orb is the next form
The three per-hero pickups (scroll / straw token / core) and their single transformation became one **power orb**.
A hero that eats an orb goes up one form level (Naruto: one-tail, four-tail, six-tail black, gold Kurama mode; Luffy:
Gear 2/3/4/5; Goku: SSJ/SSJ2/SSJ3/Blue) and the 24 s timer refills, so levelling takes a streak of orbs; when the
timer ends the hero is back to base. Everyone else gets a 12 s generic boost. Orbs are rarer than weapons but
frequent enough to climb: first at 9-15 s, then every 13-19 s, at most two on the ground. Bots value orbs (more
for heroes). Fighter fields: `power` ('' | 'hero' | 'boost'), `powerLevel`. Form stats (speed / damage / knockback /
reach) are data in `HEROES[id].forms`; looks are one Appearance override + one FormFx (aura, tails, extras) per form
in `art/heroArt.ts` (tails and auras are drawn by `render/HeroFx.ts`).

### D59 — Heroes: ability 1 on ABILITY, ability 2 on KICK, super on both
The kick key is ability 2 for heroes (Kamehameha charge, rushing shadow clones, gatling), and every fighter's fists
combo is now punch, punch, punch, **kick** (the kick key still kicks for scrapyard fighters). While transformed a
single press waits `SUPER_WINDOW` (0.1 s) for the other button; both within that = the super, which has its own
cooldown (8 s), a name per form and scales with the form (bomb size, fist size, beam width and damage). Moves can
start from standing, crouching or the recovery of a combo hit.

### D60 — Holding Attack with a gun or throwable latches Up
Pressing Up while aiming used to jump when Attack went down in the same tick or for melee-style aims. Up is now
latched (never a jump) whenever Attack is held with a gun or throwable, until Up is released.

## M12 — Form health, universal transformation animation, final-form flight

### D61 — Forms are health bars, not timers
Heroes' transformations no longer expire. Each form level adds a layer of `FORM_HP` (30) form health stacked on
top of the normal bar (`Fighter.formHp`, up to level x 30; a new orb adds one fresh layer on top of what is left).
`applyHit` sends damage into the form health first and only the overflow reaches `hp`; at zero the transformation
ends (back to base). Falls, water and sudden-death drain bypass it (`FORM_BYPASS`). The generic boost from an orb
for non-heroes keeps its 12 s timer. The HUD panel and the overhead bars draw one thin bar per layer above the HP
bar (name tags move up with the layers). One universal transformation animation (`HeroFx.startTransform`): 0.35 s
of flicker + converging energy + a contracting ground ring, then a burst of two shockwave rings, a pillar of light,
sparks and a coloured screen flash; it scales with the form level and is the same for every hero.
Also in this change: the keyboard jump key is gone (Up is the jump; the UP / W JUMPS setting was removed),
hold-Up flight for the final forms of Naruto and Luffy (`HeroForm.flies`, `stHoldFly`: climbs while Up is held, falls
on release or when the form ends), Naruto's fox stance (forms 1-3 use four new low body frames and move on all
fours), form 1's tail is made of translucent crimson aura (`FormFx.ghostTails`) and Kurama mode has no tails.

## M13 — Hero upgrades

### D62 — Goku: Instant Transmission replaces Levitation; hold-Up flight in every form
Dedicated flight (meter, take-off, landing) is gone from Goku's base ability. Goku has `HeroDefinition.alwaysFlies`, so he
flies in the base form and every transformation, the same way as the final forms of Naruto and Luffy (`HeroForm.flies`):
hold Up past the top of a jump, fall on release (`holdFlies`). Goku's ability 1 is now `BlinkStats` (data/heroes.ts): teleport up to `range` along the held
direction (8-way, facing by default), `blinkDestination` (hero.ts) locks onto the nearest enemy in that line within
range + assist and lands on their far side, otherwise the farthest spot that fits and has a clear line (never inside
a wall); a small arrival strike (`blinkStrike`, kill credit 'blink'), 0.18 s of invulnerability, 2.2 s cooldown. A
fizzle (no room) costs nothing. Bots use it as a gap-closer in a 56-130 px band.

### D63 — Shadow clones are real fighters in reserved slots (replaces D45)
The World appends `maxClones(hero)` fighter slots after the players for every fighter whose hero makes clones
(`Fighter.master` = the owner's id, `FighterSpawn.master`); slots start out of the world (`gone`, not alive) and
`World.spawnClone` steps one out beside its master. Everything that already handles fighters (hits, projectiles,
explosions, hazards, replays) works unchanged. What was adapted: clone slots get the master's team key (`teamKey`
is shared, so no friendly damage and rounds/teams are unaffected); `applyHit` credits a clone's hits and kills to its
master; a dead clone `dismissClone`s (poof, no corpse, no kill event, no score, never respawns) and all clones vanish
when their master dies; clones can't pick up items or orbs and `startSecond` / the super ignore them (they only
have the Rasengan, so they can't make more clones). `Match` walks `roster()` (the first `cfg.fighters.length` fighters)
for modes/scores; `RoundRecording.count` records intents for the clone slots so replays stay exact. MatchScene and
the bot sim give every slot a `BotController({ clone: true })` (follow the master when no enemy is known, never loot or
heal, Rasengan only) and the master's look (no name tag). Counts per form come from `cloneSpec` (base 2, +1 per form
level up to the form before the last, the final form 2 full-health copies = Naruto's CURRENT hp/maxHp); other forms'
clones have `hpFrac` (20 %) of his max health. The ability 2 cooldown is set at summon time but does not tick while
`Fighter.cloneCount > 0`; pressing ability 2 with clones out recalls them (`recallClones`). Why real fighters: the
alternative (an AI/damage model for effect entities) would have duplicated the whole hit pipeline.

Clones look like their master's current form (`Fighter.cloneForm`, mirrored each tick; render `formLevel`): same look, aura and tails, but no form health or power of their own.

### D64 — Hold-to-extend: Rasengan and Gum-Gum Pistol
Both moves read the ability button every tick of the move (`stSpecial` passes the intent on). Rasengan: a tap dashes
`dash.time` (0.3 s); holding keeps the gravity-free dash going up to `dash.maxTime` (1.6 s) until `rasenganHit`
connects, the body is blocked by a wall, or the button is released; then a recovery with 3x ground braking (a
released dash stops instead of sliding for ages). `Fighter.recoverAt` marks when the dash ended. Pistol: the arm extends
at `extendSpeed` px/s while held (a tap still reaches `range`) up to `maxRange`; punching a fighter/prop retracts it.
Bots hold the button just long enough to reach the target (`useBase`).

### D65 — Luffy's grapple
`grabProbe` marches along the arm and reports the first grab: solid tiles become a wall / ceiling (arm came up under
it) / floor, one-way platforms count only for steep arms, ladders always (except the cell you stand in). While the
button is still held at contact: wall / floor / platform / ladder -> `stRocket` pulls the body to `gripTarget` at
`rocketSpeed` (a platform target is a few px above its top so he lands on it, a ladder arrival starts the climb),
a ceiling -> `stSwing`, a pendulum with a rope you can pump (left/right) and reel (Up/Down), no stretching beyond
`ropeLen`, released by letting go or Jump (momentum kept, air jump refreshed, 4 s max). Released before contact the arm just
retracts. The arm deals no damage (it still shoves): it is a traversal move, limited by 3 charges (`BaseAbility.charges`; `Fighter.baseUsed` / `baseRecharge`): a spent charge refills 2 s after the previous one, the HUD A chip is split in 3 bars. Render: the roped arm is drawn behind the body when swinging.

### D66 — Naruto walks on walls
`HeroDefinition.wallWalk` enables the `wallwalk` state: holding toward a wall + Up (also when Up is the jump key: the
state latches Up) sticks him to it with gravity off; Up/Down move along it at run speed (sprint = double-tap toward the
wall first), releasing the direction drops him, Jump kicks off (a wall jump), the top of the wall hops him over the edge,
using an ability lets go first. The sprite is turned 90 degrees with its feet on the wall. His sprint pose with the arms
trailing behind is data too (`sprintArmsBack`: base form + the final form; forms 1-3 keep the four-legged fox run).

### D67 — Trailer mode and the BRAWLKAI rename
The game was renamed from SCRAPYARD RIOT to BRAWLKAI (see D1). A trailer toolchain was added without touching the
simulation: `?trailer=1` is a clean, free-running bot match (no HUD / name tags / bars / blood, a camera that frames
the action); `?trailer=1&shot=<id>` plays a scripted *shot* (`src/trailer/shots.ts`) that places hero bots, pre-sets
their forms, overrides their intents on a tick schedule (so every ability is shown exactly when wanted), and scripts
camera, slow-mo and captions. `window.__TRAILER__` stops Phaser's loop and renders each video frame with one
`game.step()` of 1/60 s, so recordings are deterministic and independent of machine speed. The soundtrack is generated
(chiptune written as code + the game's own sfxr effects replayed from per-shot audio logs): no third-party audio.
The finale is a natural bot-vs-bot fight (seed found with `scripts/trailer/scout.ts`); the other shots are directed.

### D68 — Bots: frozen-bot fix and hero traversal
**Frozen bots.** `BotController` kept absolute world-time stamps (`crouchUntil`, `meleeNext`, `ignoreItems`, `replanAt`...)
across rounds, but world time restarts at 0 every round: a stale `crouchUntil = 18` made a bot crouch (and a stale
`meleeNext` stopped its punches) for up to 18 s of the next round, so bots piled up and stood still. `reset()` now clears
every timestamp. Two more freezes were closed: a gun/throw bot halfway on a ladder never moved (`fight()` now finishes the
climb first), and a watchdog (`watchdog()`) shakes a bot loose when it has sent no input for 1.5 s while free to act.
**Hero traversal** lives in `src/ai/heroMove.ts` (`HeroMobility`), offered the travel target from `navigate()` and owning the
inputs until the move ends: Goku flies (jump, then hold Up, steer; ends at the target height or against a ceiling), Naruto
walks up a wall that ends near the target's height and Rasengan-dashes along a clear level lane >= 110 px, Luffy picks the
grapple direction (up / up-forward / forward / down-forward) whose catch lands nearest the target and holds the ability
(pulled to platforms / ladders, swing + release from ceilings). Each move has a ban timer after a failure.

### D69 — Phones, input devices and the menu kit
**Touch** (`src/input/touch.ts`, only on `(pointer: coarse)` devices; `?touch=1/0` forces): a DOM overlay (pointer events, so
multi-touch works) that presses/releases the *keyboard player 1 keys* through `Keyboard.press/release`. Nothing downstream
knows about touch: matches read P1's bindings (rebinding still works), menus read arrows / Enter / Esc. In a match it shows a
fixed 8-way arrow pad (up = jump, like the keyboard; swapped in for a floating stick that felt clunky on a phone) + ATK / KICK / GRAB / SWAP / MED, ABIL + SUPER for heroes and a pause button;
everywhere else a D-pad + OK / BACK; instant replays get a SKIP button. The canvas is rendered at `ceil(fit)` x (max 3) and
scaled by CSS to fill the screen; the camera zooms in a little more (`comfort` 0.8) because fighters are small on a phone.
First tap = fullscreen + landscape lock + wake lock; a portrait phone pauses the match. Quick Match defaults to 1 player.
**Devices** (`src/input/devices.ts`): the last device used (keyboard / PlayStation pad / Xbox pad / touch) picks the glyphs
menus show; the standard-mapping buttons are named in both styles (CROSS / A...). A plugged-in pad plays player 1 / 2 in Quick
Match without setup (`MergedController` = keyboard OR pad).
**Menu kit** (`src/scenes/kit.ts`): `HintBar` (keycaps / PS and Xbox glyphs / touch pills at the bottom of every screen),
`panel`, `rowBar`, `meter`, `toggle`. Title, Match Setup, Settings, Controls and Pause use it.

### D70 — LAN multiplayer: authoritative server, not lockstep
**Authoritative server.** One Node process steps the existing `Match` (sim + bots) at a fixed 60 Hz; clients send only
`Intent`s and render what comes back. Lockstep was rejected: the sim is deterministic, but it only stays so while every
peer runs bit-identical float math, bots and RNG consumption, and one slow phone would stall every player at each tick.
A server also keeps bots in one place (they run only there), makes joining / reconnecting a matter of sending the current
state, and lets any device be a thin viewer. LAN latency is low enough that no client-side prediction is needed for v1.
**Rates** (starting values, tuned in M5 under simulated bad networks): snapshots at 30 Hz, an interpolation buffer of
~2 snapshots (~70 ms, adaptive within 50-100 ms), clients render at "newest - buffer" on *sim* time (slow-mo scales it).
**Protocol**: WebSocket (`ws`), JSON text frames with compact positional arrays (a render snapshot is ~3-4 KB, so no delta
compression: measured with 10-15 fighters on six maps, server CPU ~0.3-0.5 ms per tick). Binary can replace JSON later
behind the same encode / decode functions in `src/net/`. Intents are sent with sticky edge bits (a tap shorter than a
server tick must not be lost). Shared code (protocol types, snapshot codec) lives in `src/net/` with no Phaser, DOM or Node
imports, enforced by `tests/unit/netRender.test.ts`. Instant replays are off online in v1 (clients have no intent log).

### D71 — Exact snapshots of the simulation
`World.snapshot()/restore()` and `Match.snapshot()/restore()` (types in `sim/snapshot.ts`) turn *all* mutable sim state
into JSON-safe plain data and back: fighters, bullets, items, props, fires, burning tiles (Map -> entries), tiles, gimmick
state, RNG state, spawner timers, id counters, pending events, plus every Match field (scores, mode state, slow-mo, round
index, chaos modifiers). Static data is not included: entities hold `def` references into the map / prop tables, which
restore rebuilds from the same constructor arguments (a snapshot only restores into a World built from the same map, specs,
settings and seed; `restore` throws on a fighter / map size mismatch). Bots are not part of a snapshot (they only run on the
server). `tests/unit/snapshot.test.ts` proves "restore at tick T then step to N" equals the uninterrupted run, byte for
byte as JSON, for every game mode, hero abilities, chaos cards, and maps with movers / hazards / cannons / waves. The exact
snapshot is ~50 KB, so it is for tests, tooling and late-join keyframes; the wire uses D72.

### D72 — Render state for clients (the mirror match)
Clients never step the sim. They build a normal `Match` from the same config (a *mirror*) and overwrite it from `src/net/
renderState.ts` frames: only the ~65 Fighter fields (plus a handful per bullet / item / prop / fire / mover / hazard) that
the renderer, Juice, HUD, camera and audio read, 2-decimal rounded, positional arrays. Static fighter data (name, team, hero,
master...) comes from the config; px / py come from the previous frame (`positionsOf`) so `WorldRenderer.sync(alpha)` blends
between frames unchanged; large jumps (respawns, clones appearing) snap. Tile edits ride along as a diff against the built
map (`map.set` queues the redraws). Out-of-play Naruto clone slots are sent as `0`. Match-level state (`MatchRender`:
scores, stats, phase, hill, wave...) is a separate small record the server can send on change. A test scans the render,
scene, art and audio sources and fails if they read a Fighter field the codec does not carry, so new render code cannot
silently read stale data on a client.

### D73 — The game server: rooms, sessions, controls
`server/` (Node only; the sim and `src/net` stay environment-free) is three transport-agnostic layers plus a thin socket
shell, so everything but `server.ts` is tested without sockets or real time. **Session** = one authoritative `Match`, a
`BotController` per non-human fighter (including Naruto's clone slots, and any human whose device dropped), and the latest
controls of each human; it emits a render snapshot every 2nd tick (30 Hz) with the sim / match events since the last one,
the match-level state only when it changed (or every 10th frame), and a `wid` that bumps whenever the round's World is
rebuilt. **Room** = host, devices ("peers", keyed by a client-chosen device id), lobby settings, claims (1-2 local players
per device, 10 fighters max, humans first then bots), ready flags; a clock-driven `advance(ms)` steps the session in exact
1/60 s units (accumulator scaled by `match.timeScale`, so slow-mo is shared; a backlog is dropped, never replayed).
**Hub** = connections -> rooms: `hello` (protocol version, device id; a second connection with the same id replaces the
first and a returning device is put straight back in its room and gets its fighters back), `create` / `join` / `list` /
`leave`, a per-connection token bucket. **server.ts** = http + `ws` (maxPayload 8 KB, no compression), a 4 ms drift-free
loop, ping/pong dead-peer reaping. Disconnects keep a peer's place (30 s in a lobby, the whole match while playing) and a
fresh `BotController` plays the fighter meanwhile; `Fighter.isBot` is untouched so mode rules (co-op teams) don't change.
**Controls** (`src/net/intentWire.ts`): `packIntent` level + sticky edge bits; the server presses an edge for exactly one
tick, so a tap shorter than a tick still counts; a stale `seq` is ignored; a device may only drive its own fighters.
All client input goes through `parseClientMsg`/`sanitize*` (clamped numbers, ASCII names, known ids only, size caps).
A finished match returns the room to its lobby just before the sim would auto-restart (claims kept, readies cleared). Any
settings change un-readies everyone, so what people agreed to is what they play.

### D74 — The client side: NetClient, Timeline, RemoteSim and the Match scene
**NetClient** (`src/net/client.ts`) wraps one WebSocket (injected, so tests use Node's `ws` or an in-process loopback):
hello with the device id, a ping every 2 s for the PING readout, and automatic reconnects with the same id and a 250 ms-4 s
backoff for a minute (the server hands the room and the fighters straight back). A first connection that fails ends
quickly with the reason (the "can't connect" screen); a version mismatch is final. **Timeline** (`src/net/timeline.ts`)
buffers snapshots and plays them back on *sim* ticks: the render clock trails the newest snapshot by 4-6 ticks (67-100 ms
on average, longer as measured arrival jitter grows), advances at 60 x the match's slow-mo scale with a gentle
proportional correction (0.8x-1.25x), jumps when more than 15 ticks off, and holds the last frame when the buffer runs dry
(no extrapolation). A new World (different `wid`) flushes the old one's pending events and restarts the clock.
**RemoteSim** (`src/net/remoteSim.ts`) owns the mirror Match and, each frame, shows frame `a` then `b` on it (so `px / py`
are where `a` had things and the renderer's alpha blends), applies the match-level state, rebuilds the World on a new
`wid` (`Match.rebuildWorld`) and queues the events whose snapshot the clock has passed; it also turns the local
controllers' intents into `in` messages (`IntentSender`: level + edge bits + 250 ms heartbeat).
**Match scene**: `MatchSceneData.net` switches it to `updateNet`: no stepping, no replays, no hit-stop (the server's clock
never waits), the pause menu does not pause the server's match (the player stands still, RESTART becomes absent and QUIT
leaves the room), `HudScene` shows PING and a CONNECTION LOST banner. Only this device's fighters are the camera's hard
constraint (`CameraDirector.mustIds`, replacing "every human", D52); remote humans are framed like bots. Other players'
looks arrive as flat primitives and pass through `sanitizeAppearance` (known styles, #rrggbb colours) before reaching the
sprite baker.

### D75 — Host / Join screens, slots and what happens when devices come and go
The title screen gains HOST GAME and JOIN GAME (one scene, `NetLobbyScene`, key `netlobby`; connecting -> can't-connect
checklist -> room list (join) -> room lobby). The page talks to the server it was served from (`wss?://location.host`);
`?server=ws://ip:port` overrides it for development and the last good address is remembered (`game/netStore.ts`), as is a
random **device id** in localStorage: it is what makes a reload or a WiFi blip land back in the same room and fighters.
**Slots**: each device claims up to 2 local players (touch devices show only 1: phones default to one); a new arrival is given
its first profile (name, hero, look from the title screen's player cards) automatically, player 2 and the hero picks are
rows in the lobby. Claims keep their local index on the wire (`PeerInfo.claims` is `(SlotClaim | null)[]`). The room lists
fighters in match order (humans by arrival, then bots) with HOST / READY / AWAY marks; the host edits map, mode, length, bots
(count, skill, heroes), friendly fire, weapons, chaos and hero powers, everyone else sees them read-only. READY is required of
every non-host device with a fighter; any settings change clears the readies.
**Disconnects**: in a lobby a dropped device keeps its place (shown AWAY) for 30 s and is left out of a match started without
it; during a match a bot plays its fighters from the moment it drops and it gets them back by reconnecting (`start` is sent
again, `NetClient` retries by itself); if the match ended meanwhile it lands in the lobby (`room` state `lobby` ends the
`RemoteSim`). **Host leaving**: the role passes to the next connected device in join order; an empty room is dropped after a
minute. Late arrivals during a match join as spectators (no fighters, the camera frames everyone). The "can't connect" screen
lists the real causes on a LAN (server not running, guest network, router client/AP isolation, firewall, using localhost).

### D76 — `npm run host`, HTTPS mode and the network simulator
`npm run host` (`server/host.ts`, run with vite-node, so no new build tooling): `vite build` through Vite's API (no `tsc`
step: `npm run build` still type-checks), then **one process, one port** (default 8080, bound to 0.0.0.0) serving `dist/` and
the WebSocket (`server/static.ts`: MIME types, in-memory gzip for text (the Phaser chunk is ~1.4 MB), `immutable` caching for
hashed `/assets/`, `no-cache` for the page, GET/HEAD only, nothing outside the directory) and printing every LAN IPv4 address
(private ranges first), a terminal QR code of the best one (`qrcode-terminal`), and the can't-join checklist. The same
addresses go to clients in `welcome.urls`, so the lobby shows "JOIN AT ...". Options: `--port`, `--no-build`, `--speed`,
`--https` (+ `--cert/--key`, default `certs/host.pem` and `certs/host-key.pem`, git-ignored; without them it prints the
mkcert commands), `--latency/--jitter/--loss`.
**Secure contexts**: over plain http on a LAN address browsers hide the Gamepad API and Wake Lock (and fullscreen /
orientation lock on some). Nothing depends on them: the pad lookup is guarded (and try/caught), wake lock and fullscreen are
best effort, and a phone on http gets a one-time lobby tip to set its screen timeout. `--https` serves https / wss from a
mkcert certificate (devices must trust mkcert's root CA) and restores those APIs.
**Network simulator** (`server/netsim.ts`, `--latency/--jitter/--loss`, or `netSim` in `startServer`): wraps both directions
of every connection. Delay = latency + uniform jitter, delivered in order (a late frame holds back the ones behind it, like
TCP); "loss" drops the frames the protocol is built to lose (snapshots to clients, controls to the server), and gives any
frame a 200 ms retransmit stall with half that probability; lobby / start / end are never lost. Seeded, so a failing run
replays. `tests/unit/badNetwork.test.ts` plays whole matches (real server logic, NetClient and RemoteSim, simulated link, fake
clock) at 5 ms, 60 ms +-40 / 5 % and 120 ms +-80 / 15 %: every match finishes, the drawn position stays within 2 / 3 / 4 px of
the server's at that moment, the render clock never runs backwards, the buffer stays <= 6 ticks, and pressing a key shows on
screen after ~180 / 350 / 620 ms (that is the no-prediction latency D70 warned about: ~3 frames at WiFi speed). A 3 s
blackout is also covered (the clock holds, frames resume in a burst, controls work again).

### D77 — Client-side prediction of this device's own fighters
**Why it works here:** the fighter code is deterministic and only needs a World around it. An experiment first: a fighter
simulated alone in a sandbox World (`updateGimmicks`, `updateFighter` for it, then `updateItems` / `updateProps` /
`updateFire`; no bullets, no other fighters stepped) from a snapshot matched the full server step to 0.000 px on all 13
maps over random button-mashing. So the device runs the REAL fighter code ahead of the server (`net/predict.ts`) and draws
its own fighters from that; everything else (hp, inventory, powers, other players, bullets, hits) is still drawn from the
interpolated snapshots. Only `PREDICTED_FIELDS` (position, velocity, pose, aim, move-state) are taken from the prediction.
**Exact alignment instead of guesswork:** controls are stamped with the server tick they will be applied at (`in.tick`,
`in.wid`), the server queues them and runs input N in the step that makes tick N (`IntentSlot.applyAt`), and the
prediction's own tick counter *is* the estimated server tick (`target = snapshot tick + RTT x 60 x timeScale + margin`,
steered gently, re-aimed when more than 8 ticks off). Edges (taps shorter than a tick) travel with the level exactly as the
sim sees them (`TickSampler`/`intentFor`), so the local run and the server's run use identical controls, axes quantized the
same. A message that misses its tick is applied at once and counted (`late`); the server reports the count, the client adds
a tick of margin (2..8, decaying after 1.5 s of quiet): a bigger lead costs nothing locally and only delays what other
players see of your actions. A stamp for another world id (a round change in flight) is applied like a plain message.
**Reconciliation:** after each snapshot the server sends `pred` to devices that stamp their controls: the COMPLETE fighter
(about 2.5 KB, full precision, 30 Hz) for each of their fighters. The client rebuilds the sandbox from the snapshot of the
same tick (`applyWorld`, so props / items / movers / tiles are the server's) plus the exact fighter, then re-runs the
controls the server has not seen yet. Whatever differs from what was on screen (a knock-back, a hit, a pickup, a prop
pushed by someone else) becomes a visual offset that fades with a 90 ms time constant, or snaps beyond 48 px. A fighter
that is dead, a ghost or gone is not predicted (drawn from the server), and prediction restarts with each new World.
Plain `in` messages still work (a client without prediction, or before the first snapshot gives it the server's clock), and
`pred` is only sent to devices that stamp.
**Measured** (`tests/unit/prediction.test.ts`, fake clock; `tests/e2e/netpredict.spec.ts`, real browser): first pixel of
movement after pressing a key 33 ms (two frames) at every network quality, against 100 / 533 / 717 ms without prediction
(good / busy / awful WiFi); in a real browser against a server adding 150 ms each way, 17 ms against 423 ms. The prediction
for tick t equals what the server then did at tick t exactly on good WiFi, mean 0.4 px on busy WiFi (60 ms +-40, 5 % loss)
and 5 px on a deliberately awful one (120 ms +-80, 15 % of control frames dropped, which is worse than real TCP); the
largest per-frame jump on screen stays under 3 / 3 / 6.3 px. Hero abilities run in the sandbox too (mean difference under
25 px with random ability spam, because their targets are other fighters the sandbox sees a moment late).
**Setting:** `LAN PREDICTION` in Settings (default on), `?predict=0|1` overrides it. **Found on the way:** the network
simulator could reorder frames with real timers (separate `setTimeout`s of nearly equal length are not ordered); `NetSim`
now drains a FIFO queue, with a regression test.

### D78 — Susanoo, Kurama and the punching arms are pixel art
The first versions of these were drawn with vector polygons and thick anti-aliased strokes, in dozens of translucent layers,
at 3-5 times a fighter's height: smooth facets next to 10 x 22 px sprites. They are now sprites built with the same rules as
the fighters (`art/pixelRaster.ts`, `art/avatarSprites.ts`): shapes are rasterized on pixel centres into a grid of material
ids, then baked (light from the top-left: lit top / left edges, a highlight on the corner, shaded bottom / right edges; four
flat tones per material; a 1 px dark outline; parts cut apart by a 1 px dark rim) into horizontal runs that `AvatarArt` paints
with `fillRect` on whole pixels. Nothing inside a sprite is translucent; the sprite fades as one. Susanoo (Mangekyo: ribs,
Perfect: breastplate, gold crown and feathered wings) is a ~60 px bust with a horned helmet, beaked mask, plated pauldrons, a
bow drawn in four stages and a three-frame flickering hem; the bowstring and nocked arrow are single-pixel lines over it.
Kurama is a gold fox bust with nine tails (each a rimmed plume) and fangs, ~1.8 fighters tall, the mouth where the Bijudama
launches. The arms (Susanoo violet, Kurama gold, red chakra for Naruto's first three forms) are rasterized per frame in world
coordinates: upper arm, forearm with bands and a bracer, elbow plate, shoulder guard, a fist with knuckles, thumb and claws; the
elbow bends with the windup, and the whoosh marks are whole-pixel dashes. `tests/unit/pixelArt.test.ts` checks the rules (no
fractional coordinates, a palette, nothing clipped by its canvas, mirroring, determinism). Found on the way: Naruto's Kurama arms
were not drawn while the bomb flew off (an early return), which `heroVisuals.spec.ts` had caught; fixed.

### D79 — Sasuke rebalance
Chidori: the victim is stunned for 2 s (`dash.stun`: a stun of a second or more holds the victim in `flinch` instead of knocking
them down, and `applyHit` never lets a later, shorter stun cut a longer one short), and the shock arcs from the victim to the
nearest other enemies within a distance that grows with the form (`dash.spread`: count 1 + form, radius 40 + 14 x form px, half
damage, same stun; allies and Sasuke's own clones are skipped). Fireball: size 9 + 2.4 per form (was 5 + 0.6), a bigger blast,
2.5 s of burning for everyone in it (`ExplosionStats.ignite`), burning patches scattered by the blast (`fire`), and a bullet that
carries `ignite` now lights the wooden tiles it lands on (`scorch`). Amaterasu: burns the nearest 3 enemies (4 in the top form)
within 240 px (290), leaves black fire patches (`FirePatch.black`, drawn dark by HeroFx) and lights wooden tiles around each victim.
Ultimates: `aimUltimate` locks onto the nearest enemy in front (cone, range, clear view, never allies / own clones) when the move
starts, `Fighter.lockOn` remembers it (shown by a bracket), and `fireBomb` re-aims at it from the bow / mouth / hand with a lead on
its movement; Up / Down held at the start still aims by hand. It applies to every hero with a bomb ultimate (Sasuke, Goku, Naruto):
none of them flies over or under an enemy it is facing any more. `lockOn`, `flinchTime` and `FirePatch.black` are part of the
network render state. All numbers are in `data/heroes.ts`; `tests/unit/sasukeBalance.test.ts` pins them (per form).

### D80 — Start form (Match Setup)
Each hero slot in Match Setup has a START FORM column (BASE, FORM 1 .. the hero's top form; Enter cycles, Shift+Enter goes back;
blank for scrapyard fighters), so forms can be matched up (bot vs bot, or you vs a bot) without waiting for power orbs.
`FighterSpawn.startForm` is applied in `createFighter`, so it holds at round start, on every Deathmatch respawn and in every
round of a match: the fighter gets exactly what eating that many orbs would give (`power = 'hero'`, `powerLevel`, `powerFull`,
`formHp = level x FORM_HP`, no timer). It is capped at the hero's top form and ignored for non-heroes and shadow clones (clones
copy their master's form as before). `SlotCfg.form` is saved with the lobby (old saves load as 0), `slotStartForm` in `lobby.ts` is
the one place that clamps it. Power orbs still work on top (turn HERO POWER-UPS off for a pure form-vs-form test).

### D81 — Rasengan / Chidori in 8 directions, symmetric orb clashes
The base dash is aimed with the stick in 8 directions (`aimDash`, stored as a facing-relative `Fighter.dashAngle`: 0 = ahead,
+ = down), re-aimable during the windup and locked on the first dash tick; neutral = straight ahead, and on the ground a
downward aim becomes forward. The dash ends on a hit or any solid contact (wall, floor while going down, ceiling, world top);
knockback follows the dash with the old lift, a grounded victim is always popped up, and straight dashes keep the exact old
numbers. Fighters update in slot order, so when two orbs met the first one updated used to win: `rasenganHit` now ignores a
target whose own orb is coming the other way, and `World.step` calls `resolveOrbClashes` once every fighter has moved. Orbs
overlapping (`rA + rB + DASH_CLASH.slack`), or one orb reaching the other body while both aim at each other, end both dashes and
each fighter takes the other's full hit, using its owner's numbers read before either lands (an orb counts from `formedFrac` of
the windup, so dashing head-on into a forming orb clashes too). A `clash` event drives a pixel flash, rings, cracks and `orbClash`.

### D82 — Blocking (hold PUNCH)
No new button: tapping PUNCH still punches; holding it 0.15 s with fists or a melee weapon raises a guard (`block` state:
standing, crouching or in the air). A swing still in its windup is cancelled into the guard, one already hitting plays out; a gun
or throwable keeps hold = aim. Frontal melee, kick, bullet (incl. ki / chakra) and explosion hits are resolved in `applyHit`:
chip damage (0.15; 0.3 for hero abilities, supers and explosions), x0.25 horizontal pushback, a short blockstun (0.12 + 0.006 per
damage, max 0.35 s) and a 0-100 guard meter cost (x1, x1.8 heavy, x2 kicks) regenerating 25/s after 1 s. An empty meter is a
GUARD BREAK: the hit lands in full plus a 1.2 s stun and the meter refills to 50. The first 0.12 s of each press's guard is a
parry: no cost, and a close melee attacker is staggered 0.45 s. Fire, drain, hazards, grabs and throws ignore the guard ("throws
beat guard"), as do hits from behind. Jump, kick, interact and hero abilities cancel the guard (a way out of fist fights). All
numbers in `BLOCK` (sim/constants.ts); `hitWasBlocked()` lets hit sources skip on-hit extras (bullet pierce / ignite, Chidori's
shock). A blocked Chidori does not spread.

### D83 — Supers hit an area
Bomb supers (Naruto, Sasuke, Goku) left from well ahead of the hero (bow, mouth, overhead orb), so enemies crowding him were
skipped, lock-on clamped the shot into the floor behind the group, and the blast's steep falloff (x0.2 at the rim) left the rest of
a group almost untouched: a Sasuke ult on a pack of shadow clones took out one. Now any enemy or wall between the hero's body and
the launch point sets the super off at once (`launchBlock`); the projectile does no contact damage, it goes off on the first enemy
it touches and the blast is the whole hit, once per fighter: full damage within 55 % of the radius, easing to 50 % at the rim
(`SUPER_AREA`, `ExplosionStats.core` / `edge`; grenades and rockets unchanged). Radii 54-96 px by hero and form; wall cover still
applies; supers never hurt the caster or his clones, and friends don't stop them. Luffy's giant fist adds a landing shockwave
(32 + 10 px per form) for enemies the arm missed. Single-target damage stayed within 1 % of before.

### D84 — Hero ranged attacks collide in the air
Hero ranged attacks carry a caliber: tier (super 2, ability 1) then the caster's form level at the cast, stored on the bullet;
gun bullets are tier 0 and never collide. Kamehameha / super beams and Luffy's giant fist head take part too. `sim/clash.ts`
runs once per tick after the fighters and before the bullets and resolves touching rival pairs in a fixed order (bullets by pool
index, then fighters by id). Higher tier wins whatever the forms (an ult tears through any normal ability, e.g. Sasuke's arrow
through a Kamehameha); same tier, higher form wins; same tier and form CLASH: both vanish in a mid-air blast (the larger blast
x1.25, the average damage, credit to the bigger attack's caster) that hurts anyone in range. A weaker projectile or fist fizzles;
a weaker beam is cut where the projectile crosses it, re-checked every tick. Own attacks never collide, teammates' only with
friendly fire. Events `projectileClash`, `projectileFizzle`, `shockwave`.

### D85 — Sasuke's Susanoo and fireball are whole-pixel sprites
Susanoo (forms 3-4) is baked by `art/avatarSprites.ts` at 1 art px = 1 world px: geometry is scaled per form (1.12 / 1.22)
before rasterizing, never with a transform (it used to be drawn at 0.94 / 1.28, under glow rings). It stands on the fighter's
feet, and its arrowhead sits exactly on `SUSANOO_LAUNCH` (sim/data/heroes.ts), which `fireBomb` reads, so art and sim share one
number. Stages 0-3 draw the bow, 4 is the shot, 5 rest, with 3 flame / wing frames; the sprite fades as one alpha; strings, shafts
and flashes are an unoutlined ink layer; the only extra effect is a few rising embers. The fireball and the flying arrow are
rasterized onto the world grid for 32 headings (`art/fireSprites.ts`), sized to the sim hitbox; Amaterasu's black flames are
whole-pixel tongues.

### D86 — Amaterasu is instant and sees up and down
Amaterasu fires on the press (`windup` 0, like the shadow clones; a transformed hero's press still waits `SUPER_WINDOW` 0.1 s
for the other button), so a target can no longer walk out of the old 0.36 s eye-cast. Range 360 px (+60 per form: 420 at the
top). Targets are picked in Sasuke's peripheral view: anyone in front within `view` = 1.25 rad (~72 degrees) above or below
straight ahead and in clear sight, nearest first (no longer a narrow cone around the aimed direction), so enemies on platforms
above and below are caught; straight overhead and behind are not.

### D87 — Bots fight with their moves, not just fists
Hero bots used to drop their abilities up close: every move needed a minimum distance, a level target, the ground and the
`normal` state, so two top-form heroes traded fist combos (~65-80 % of all damage, within 30 px ~60 % of the time). Now, whenever
the game allows a hero move (standing or crouching, a guard out of blockstun, a combo hit's recovery, the air, flight), the bot
lists every move that would hit from where it is and picks one by weight: point-blank Rasengan / Chidori aimed in 8 directions,
point-blank supers, Amaterasu in its view, instant transmission locking on; the 3rd / 4th combo hits are cancelled into a move.
Bots guard (hold PUNCH) against attacks they see coming, once per attack, with a per-difficulty chance and reaction time, some
timed as parries; they drop it after the threat, after 0.8 s, before a guard break, or to punish a parried attacker, and run
from a super being charged next to them. A guard in front is never punched: bots grab it, use a hero move on it, or wait. After a
short exchange hero bots back off along the nav graph, then a ranged move becomes likelier. Numbers: `src/ai/botData.ts`
(`DifficultyDef` fields, `BOT_FIGHT`). Form-4 Naruto vs Sasuke on `test` (hard): combo share 0.65 -> 0.14, close share
0.58 -> 0.22, ~2 % guard time; `npm run herofight` reproduces it. Also: a base ability (Rasengan, Chidori, pistol, blink) can no
longer be started out of hitstun / knockdown (`startBase` checks `canAct`, like ability 2 and the super).


### D88 — FALL DEATH rule (thrown back in)
New match rule `fallDeath` (default ON = falling out of the map kills, as before), in Match Setup, in Settings (which Quick
Match uses; the two menus are kept in step as one preference) and in LAN rooms. When OFF, a fighter leaving the map (below
`killY` or off a side) is not killed: at the end of its update `sim/fall.ts` throws it back in from the top of the map, over
the nearest column (inward first) with a floor, at least 3 free tiles, no water and no map hazard near the landing (a roof of up
to 8 rows is skipped), else at the nearest spawn. It drops in tumbling (`flinch` 0.3 s, not `knockdown`, whose landing damage
could kill), keeps its weapons (a cooked grenade and a carried prop are lost), loses `THROW_IN.damage` = 10 HP (never below 1,
credited to the last attacker's damage, never a kill) and gets 1 s of invulnerability. A `thrownIn` event drives the juice.
Shadow clones still poof and co-op's enemy bots still die (`fallDeathBots`). Hazards that kill on purpose are unchanged; missing
settings mean ON, so old saves, replays and tests are unaffected.

### D89 — BLOCK button, symmetric clashes, Chidori nerf, clones can't guard
Guarding moved off PUNCH onto its own BLOCK button (`Intent.block`, bit 15; protocol v2). Holding BLOCK raises the guard on the
press with any weapon in hand (an aim is dropped, a gun lowered); PUNCH is back to tap = punch, hold = aim. Every D82 rule
stays (front only, chip, pushback, blockstun, meter, guard break, a 0.12 s parry once per press, jump / kick / ability /
interact cancel). Defaults: P1 G, P2 Num5 / K, pads RT (RT used to duplicate PUNCH's X); old saves migrate, a default key a save
already uses elsewhere is left unbound; phones get a hold-to-guard BLOCK button. Shadow clones can never guard or parry. Two
orbs meeting now give both fighters one shared hit: the average of the form-scaled damages, the stronger form-scaled knockback
away from each other along the line between them, and the longer stun (1 s or more = dazed in place, else a knockdown); no
Chidori spread on a clash; order-independent. Chidori: stun 2 -> 1 s, and its shock reaches at most `spread.maxCount` = 2 extra
enemies (1 in base form). herofight form 4: guard time 2.1 %, combo share 10 %.

### D90 — Valley of the End
The placeholder Waterfall Valley became the Valley of the End (same id `valley`, theme key and slot), built from the anime
layout: two statues, the Senju founder on the left and the Uchiha on the right, face each other across a gorge with the
waterfall between them and two rocks at its foot. The statues are the terrain: head, shoulder guards, the raised two-finger hand
(the seal of confrontation), armour skirt and pedestal are platforms. `maps/valley.ts` builds the rows from exported part boxes,
so `art/valleyArt.ts` paints each statue cell by cell exactly over its collision; vines stand in for ladders. The river is a
solid riverbed under 8 px of water drawn in front of fighters (`render/ValleyFx.ts`), not deadly water (the fights happen on the
water, and nobody dies at spawn); splashes are visual only. The waterfall scrolls behind the stone. Dusk sky by default
(`VALLEY_WEATHER = 'rain'` gives the rainy look of the first fight). Top-form Naruto vs Sasuke bots: close share 0.15 (leaf
0.16, test arena 0.21): the middle is deliberately open for flyers and area supers.

### D91 — Layered pixel-clean parallax backgrounds, open indoor halls
Each map theme's backdrop is a stack of up to five 640x360 horizontally tiling layers: far (sky, sun / moon, distant shapes
mixed toward the sky colour), an optional drifting clouds layer, mid, near (darkest, least detailed), and an optional animated
overlay of 2-4 frames riding one layer (blinking windows and beacons, water glitter, twinkling stars, banners, petals).
`render/Parallax.ts` plays the stack for the match backdrop and the title screen. Light is stepped bands with a 4x4 ordered
dither, never smooth blur (`art/bgKit.ts`); backgrounds stay darker and lower in contrast than the playfield. A theme is a
`BACKGROUNDS` def plus a `PAINTERS[theme](pc, layer, frame, frames)` entry. Baking got faster (20-54 ms per theme, was 58-152 ms)
because hot loops write packed pixels; the title screen frees each theme's textures as it cycles. For hero fights, TOURNAMENT
HALL (`dojo`) and MUSEUM ATRIUM (`museum`) are open indoor halls: an unbroken floor of 36+ tiles, galleries and one-way
platforms only at the sides and high up, cover only at the edges, the back wall opened onto the parallax view. In top-form
Naruto vs Sasuke bot duels they deal 16-33 % more super damage than Hidden Leaf Forest.

### D92 — Translucent Kurama and Susanoo
The spirits use whole-pixel opacity bands: a bright rim, darker transparent core and a faint one-pixel halo. Four cached frames flicker flames, feathers and nine fox tails. Mangekyo has ribs and a horned tengu skull; Perfect adds layered armour, a crown, feathered wings and a drawn bow. Kurama crouches with seal rings, slit eyes and fangs, opening its mouth for Bijudama. Combo arms share the spectral palette and progress from open claws to fists. Launch offsets live in SUSANOO_LAUNCH and KURAMA_LAUNCH and are shared by art and simulation. Canvas padding preserves moving wing tips; spirit pixels stop at the feet. Tests cover transparency, palettes, animation, bounds and launch alignment.

### D93 — Form combos, spectral guards and arrow targeting
Form 1 unlocks Punch + the primary ability (Naruto uses Shadow Clones instead): Kirin, Clone Slingshot, Jet Bazooka and Vanish Strike. They use Intent, a separate six-second cooldown, deterministic targeting and networked special state. Kirin descends onto the target after a short windup; slingshot aims at enemies or (Up held) power orbs. A nearby clone tap throws Naruto; a 0.55-second hold dismisses clones. Sasuke arrows move 1.8 times faster and lock across a wider cone at up to 720 px. Locked bomb casts update horizontal facing as targets cross. Susanoo block shows a rib cage; Kurama block shows raised arms. Final Rasengan uses a single trailing side-on chakra arm behind Naruto. Gallery keys 5 and 6 preview specials and guards.

### D94 — Bot form combos and side-view spirit corrections
Bots select the new form combos with their own candidate weight and send the same button chords as humans; clone slots remain limited to Rasengan. Naruto can use the slingshot for a power-orb loot goal. Arrow candidate checks match the wider locks. At doubled Chidori speed, contacts are swept between orb positions so close enemies cannot be skipped. The clone swing follows a shallow horizontal ellipse with facing changes, without a vertical cartwheel. Bijudama is supported only by the fox's mouth; all extra hand branches are removed. Kurama's face has upright ears, a tapered muzzle, dark eye masks, a heavy sloping brow and a black nose.

### D95 — Vertical avatar aiming
Susanoo tilts as one rigid body and bow around the fighter's feet. Kurama turns its head and jaw around a neck joint while keeping the fox body, legs and tails planted. Shared pure avatarLaunch / avatarTargetAngle math moves the bow tip or mouth and solves the projectile direction from that moving muzzle; charge aim follows the locked target every tick. Angles are quantized to 1/64 radian and artwork is rasterized to whole pixels, without filtered texture rotation. Upward and downward gallery previews use the aim URL parameter; gallery actors are spaced apart so tilted avatars cannot leak into neighbouring panels.

### D96 — Unlimited balance matches, mobility pickups and combat readability
Brawl roundsToWin=0 means unlimited; local and LAN menus cycle 1–10 and unlimited, protocol sanitization accepts 0–10, and the match keeps scoring without declaring a match winner. HUD round wins are numeric for finite and unlimited games. Naruto bomb speed is 380 px/s (was 190). Naruto and Sasuke sweep their fighter bodies against power orbs during Rasengan / Chidori and Clone Slingshot, while clones and no-pickup modes remain excluded. Bot dash traversal now considers shorter orb trips; projectile dodges use flight time, projectile size and explosion radius, and persistent escape movement takes priority over guarding. Ultimate candidate weights favour stunned / committed enemies and reduce shots against fleeing targets. Kirin's art and area grow per form with a horned skull, fangs, antlers and a serpentine lightning spine. Naruto's forms 1–3 whip a tapered tail from the lower back through the existing combo hit timing, with tucked arms.

Kirin strikes its announced position after windup instead of following an escaping victim; a faint ground ellipse shows its per-form area. Pooled projectiles carry a generation counter so a bot's once-per-shot dodge decision resets when the slot is reused.

### D97 — Jet Bazooka: anchored slingshot or grab kick
Pistol + Punch from form 1 selects a real close grab within 42 px, otherwise an anchored slingshot toward the nearest enemy or power orb within 480 px. The anchor search uses existing grapple probes over floor, walls, platforms and ladders within 180 px; no anchor cancels cleanly without consuming the combo cooldown. Slingshot launch is 900 px/s with gravity compensation and swept orb pickups. The close grab uses the existing ownership and release rules, kicks after a 0.32 s windup for form-scaled damage and a strong directional launch, and releases on interruption or death. Jet mode, anchor and grab target are in render snapshots. Art follows anticipation, curved-arm stretch against the anchor, release and recoil, with a separate held-enemy kick pose. Bots choose both modes and can slingshot to orbs. Gallery jet=sling / jet=kick previews expose each animation.

### D98 — Follow the replay victim
Round recordings retain the final kill's victim slot. The replay camera follows that fighter's interpolated position from the first replay frame through the aftermath, instead of focusing on the fixed kill location only near impact. It snaps into the opening shot, smooths movement and keeps the victim inside the safe view during fast launches. Replay follow can move beyond map bounds to show falls; ordinary gameplay retains its existing arena clamp and player framing.

### D99 — Kirin falls from the map ceiling
Kirin's head starts at world y=0 and descends to its announced strike position over the existing windup, replacing the fixed 90-pixel offset above the target. Form scaling affects the dragon's size while every form reaches the target at the existing damage and stun tick. Targets already above the map do not cause an upward flight.

Kirin uses a mirrored side-profile skull with one eye, swept antlers, an elongated snout and a biting jaw. At the damage tick, a blue-white flash, forked lightning and an expanding ground ring appear at the announced strike location and fade during recovery. The blast illustrates the existing area hit and stun without adding a second damage event.

### D100 — Luffy pressure and durability
Luffy has 115 base HP (was 105) and 1.05 movement speed (was 1). Gatling's base range is 84 (was 64), damage 3.5 (was 2), cooldown 2.8 s (was 4), ordinary knockback 25 (was 50) to retain targets, and finishing knockback 420 (was 280). The final punch gets an independent hit window at time minus punch interval, fixing suppression by the preceding rehit window. Gatling reach is shared across combat, artwork, bot move selection and threat recognition, including form reach bonuses.

Giant-fist supers recharge in 6.5 s (was 8), extend in 0.13 s (was 0.16), deal 24 plus 9 per additional Gear (was 18 plus 8), knock back at 460 (was 420), and have a 38 plus 12 per additional Gear landing shock radius (was 32 plus 10). Existing range / fist growth and grapple behavior remain. The herofight report now includes each fighter's damage, kills and rounds won so matchup tuning can be compared using identical seeds.

Seeded survey: `herofight <form> test hard luffy <opponent> 4 60`, seeds 11 / 18 / 25 / 32. Round wins are Luffy–opponent; finite samples with map items and environmental kills, not a guarantee of equal win rates.

| Form | Opponent | Before | After |
| --- | --- | --- | --- |
| 1 | Naruto | 2–14 | 4–8 |
| 1 | Sasuke | 3–4 | 8–2 |
| 1 | Goku | 5–6 | 6–4 |
| 4 | Naruto | 4–12 | 7–10 |
| 4 | Sasuke | 8–5 | 7–6 |
| 4 | Goku | 6–7 | 10–5 |

Reversed-slot Gear Fifth checks on neon (`<opponent> luffy 2 60`) finished Luffy–opponent 8–5 against Naruto, 8–3 against Sasuke and 6–4 against Goku.

### D101 — Kirin silhouette and reliable lightning impact
The descending dragon has a broad scaled body (17–26 local pixels wide versus a roughly 38-pixel head), dorsal spines and forelegs. Its body spans back to the map ceiling rather than ending in a short thin lightning trail. The head still descends from world y=0 to the marked location over the existing windup. Kirin renders above ordinary fighter effects.

The simulation emits one kirinStrike event at the impact tick, even when the marked victim escapes. Juice starts a separate 0.65 s lightning effect with a continuous ceiling-to-target channel, connected branching ground bolts, flash, sparks and thunder sound. The effect persists if Sasuke is hit, dies or leaves his move afterward; it does not add another damage event. Gallery previews synthesize the same impact art from their seekable move time. A real-match browser regression captures the descending dragon and the impact after interrupting the caster.

### D102 — Brawl placement championship and pause standings
Brawl awards 25/18/15/12/10/8/6/4/2/1 points to first through tenth each round. The existing roundsToWin wire/config field now means the number of championship rounds, with zero still unlimited. The unique cumulative point leader wins after the selected rounds; a tie among leaders continues for additional full rounds until one leads alone. Round wins remain a separate stat. A final-round survivor need not be the championship winner.

Eliminations are recorded by team and simulation tick, excluding clone slots. A team is eliminated only when its last member falls; it receives one team score, never multiplied by membership. Same-tick eliminations share the lower occupied place's points (e.g. joint second/third both receive third-place points). A simultaneous final wipe has no invented round winner. Elimination history and completed placements survive snapshots; placements and cumulative totals are sent to LAN mirrors. Protocol v3 rejects clients using the former winner-only scoring rules.

The HUD shows cumulative points and current/total rounds, or unlimited / tiebreak. Pause opens a ten-player standings table alongside the existing menu: rank, player, hero/form, points, kills, deaths, damage dealt, round wins, last placement/+points and health+form health. Teammates share standings rank/points but retain individual combat stats. LAN pause remains local and its table reflects the continuing authoritative match.

### D103 — Kirin detonation readability
Kirin's impact expands into a large layered blue/cyan/white blast over 0.14 s, followed by two outward ground shock fronts, lightning jets and rising dust. Visual blast radius grows from 42 to 72 px across forms and the effect lasts 0.85 s. The hot core fades before the remaining arcs and dust; debris and a large particle ring reinforce contact. The independent kirinStrike event still drives the effect, so caster interruption cannot erase it. These are visual changes; the existing damage radius and single damage/stun event remain unchanged.

### D104 — Passive Instant Transmission and vertical bot mobility
Goku's normal Instant Transmission has no arrival attack. Targeted landings use the enemy's facing to find a legal position behind their guard, and Goku turns toward them for a separately chosen follow-up. If all behind-target positions are blocked, the move fizzles without consuming its cooldown. Directional travel without a target and the attacking Vanish Strike form combo retain their roles. Goku bots avoid spending a normal teleport when already close behind their opponent.

Bot Rasengan/Chidori traversal now checks body-sized lanes in eight directions, works in the air or from ladders, and retains both aim axes through the entire transformed-input buffer and windup. Clear upward orb routes are considered before flight, wall walking and existing ladder scripts. Orb goal valuation includes direct ability travel, so an unreachable or slow ladder path no longer rules out a reachable orb. Naruto's Clone Launch orb routes use body clearance too. Incoming projectile / ultimate reactions can choose an upward or diagonal dash when the windup can finish before impact; late threats retain immediate jump / guard responses. Ability input can detach a fighter from a ladder. Tests include stationary supported overhead orbs and a real keyboard teleport followed by a separate punch against forward guard.

### D105 — Attack-first finishing replays
Recordings retain the credited attacker, weapon, last-hit contact tick and environmental-kill flag. A chunked deterministic prepass reconstructs the finishing attack's recent trajectory, identifying pooled projectile generations and following thrown items/props or the attacking fighter's actual orb, beam or fist position. Clone attacks can be tracked independently of their credited master. Persistent fire focuses the burning region. No camera trajectory is added to authoritative simulation snapshots or LAN state.

The replay follows the attack into contact. Direct kills hold the impact location for the aftermath; a credited knockback/environmental finish switches to the victim at the final blow and follows their movement through the later death, including outside the arena. Unattributed hazards fall back to victim framing. Clip start extends as needed to include the attack before a delayed environmental death, and slow motion covers both contact and the finish. Deterministic projectile and environmental-fall recordings are checked in unit tests and rendered in browser replay-scene regressions.

### D106 — Linear placement points, last place zero
Supersedes D102's fixed points table at the user's request. Points equal the number of entrants minus placement: last earns 0 and each higher position earns one more. Four-player scoring is 3/2/1/0; ten-player scoring is 9 through 0. Teams count as one entrant. Same-tick ties still use the lower occupied placement, so tied last-place finishers both earn zero. Championship length, extra rounds for tied leaders, unlimited play and pause stats retain their existing behavior. Round banners and pause legends derive their scale from the actual number of entrants.

### D107 — Kirin explosion sound and impact shake
The former 0.18 s energy-hit cue and 0.3 trauma were too subtle for the detonation; the squared shake response made the latter less than one native pixel. Kirin now plays a dedicated layered lightning crack, explosive body, bass thunder roll and electrical tail lasting over 1.2 s. Its priority audio flag bypasses the ordinary combat voice-count limit while preserving deduplication and master/SFX volume controls. Impact trauma scales from 0.75 to 0.9 across forms and still honors the screen-shake setting. MatchScene refreshes that setting each frame, so changes in the settings overlay apply immediately. Browser verification checks an actual WebAudio source start under a full ordinary voice budget, visible camera displacement and zero displacement with shake disabled.

### D108 — Selectable Luffy grapple anchors
Gum-Gum Pistol reach increases 25%: 125 px for a tap and 425 px at full extension. Holding passes through ladders and one-way platforms, including diagonal throws; releasing commits the last anchor the hand passed. Full extension selects the farthest reached anchor. Solid terrain stops the hand and commits immediately. A gold marker identifies the current selection. Pulling continues after release; pressing the ability again cancels a pull or ceiling swing without spending another charge. Jump still detaches a swing.

Bots evaluate both near and far anchors and release at their selected anchor. Pending selection reuses the serialized grip, anchor and rope fields; coordinates stay inside the selected tile so snapshot rounding preserves it. No wire schema change is needed. Unit and real-keyboard browser regressions cover near/far selection, mixed diagonal anchors, cancellation, solid stops and snapshot restoration.

### D109 — Random arena rotation per round
Local Match Setup and LAN rooms accept a Random map option. A deterministic shuffle of the map catalog, keyed by the match seed, selects the arena by round number. Every arena appears once per rotation, with no consecutive duplicates, including at rotation boundaries. Fixed-map matches retain their selection. Start, restore, network mirror rebuilding and prediction worlds share the same resolver; recordings retain the actual selected arena. Setup shows Random / each round instead of a misleading fixed preview. No snapshot fields are added.

### D110 — Reproducible same-form balance survey and combat tuning
The survey covers every distinct two-, three- and four-hero group at starting levels 0–4 (55 combinations), with 1,000 rounds per combination. It rotates seeded starting slots and personalities across every map, hard/expert bots and fall death on/off. New weapon and power-orb spawning is disabled; actual map hazards, props and their drops remain. Form health can break normally. Unresolved 180-second rounds and simultaneous finishes are draws rather than invented winners. Seed-block confidence intervals account for related slot-swap rounds. Reports retain all matchups and a ±5 percentage-point screening band; aggregate roster averages do not certify equal human win probabilities.

Measured weaknesses drove faster/stronger Goku hand-to-hand, beam and passive teleport recovery; stronger Chidori/Fireball rewards with separate Amaterasu cooldown; reduced clone swarm damage and control with better Naruto tail reach; and Luffy durability, per-form and super tuning. Clone damage shares a base-count budget as clone counts grow, and clone hits stagger instead of repeatedly knocking down. Final-form clones still copy Naruto's current health. Gatling shares damage only when its sweep catches multiple opposing teams: a single opponent and its clones remain one group and retain full damage. Chidori's speed, one-second stun, two-extra-target limit and symmetric main-fighter dash clashes are preserved.

Bots weigh recent aggressors and avoid overvaluing weak clones or charging a beam in punching range. A reproduced low-ceiling loot deadlock exposed crouch exclusion from navigation progress checks; crouched bots now crawl backward and temporarily ignore the unreachable item before replanning. The original browser stall threshold remains unchanged. No new runtime snapshot fields are needed. The balance runner, scenario-coverage tests and report tool make future tuning repeatable; final numeric outcomes are recorded with the study artifacts in reports/balance.

The crowd survey also exposed normal Fireball explosions damaging and igniting their caster. Fireball now uses the existing spareOwner blast flag; persistent ground fire still burns normally. First-form Spirit Bomb has an explicit damage override, and Gear Second has separate form tuning, so these adjustments do not change higher-form scaling. Exploratory comparisons use common seeds, followed by a complete fresh-seed confirmation of all 55 combinations on one frozen implementation.

Base Gatling and normal Kamehameha share damage when their actual hit region catches multiple opposing teams; a single opponent and its clones are one group. Normal Fireball selection recognizes valid close-range hits against multiple nearby bodies and values its area coverage. A single opponent retains the original close-range restriction. The final published matrix uses one bundle and no exploratory overrides; earlier tuning results are not pooled into it.

## Ultimate wind-up, giant spirits and the fighters screen

Gathered ultimates (Sasuke, Naruto, Goku) share one `ULT_WINDUP` (2.4 s) so every fighter gets the same fair chance to counter them; Luffy's fist is excluded until his mechanics are final. The caster stays protected for the whole move (unchanged), so the counter is dodging, blocking or breaking the shot afterwards, which makes a long, readable warning the fair trade. Naruto's Bijudama gets per-form `speedByLevel` / `rangeByLevel` ladders ending at Sasuke's arrow (774 px/s, 720 px); the helpers `bombSpeed` / `bombRange` are the single source for the sim, bots and tests.

The spirits are drawn big (head taller than a fighter) and baked in parts: Susanoo as core / wings / arms, Kurama as body / tails. The show-up animation is not baked: `art/spiritForm.ts` reveals the finished sprites pixel by pixel (rising from the ground, or spreading from the wing root / tail base) while `AvatarArt` adds the ground sigil and embers, driven by the sim's `charge` (0..1 over the wind-up; the first 62 % forms the spirit, the rest draws the bow or grows the Bijudama). Aim only swings the Susanoo arms about the shoulder (`SUSANOO_PIVOT`) and tilts Kurama's head, so an aim change re-bakes a small sprite instead of the whole body; `spiritWarmup` bakes the rest while a match is idle. Launch points moved with the new size (`SUSANOO_LAUNCH`, `KURAMA_LAUNCH`), so the arrow leaves the bow ~100 px above the fighter.

The in-game fighters screen reuses `HeroMoveGallery` (the developer art page) in an embedded mode instead of a second implementation, so new heroes and moves show up in both. The title's button row is sized from its labels so eight buttons fit.

## Flight mode, Luffy buffs and the archer rig

**Flight mode replaces hold-Up flying.** The flying forms (Goku always, others at their `flies` form) take off by pressing jump once more after the double jump (all `airJumps` spent, no wall in reach): `stNormal` starts it, `stHoldFly` runs it. Up / jump climbs, Down descends, no input hovers, and a double-tap sprint (`HOLD_FLY.sprint` x speed) is the level "superman" glide (`FighterView`: flat body, one fist forward, pitched into the climb or dive). Flight lasts until landing or a hit that leaves `normal`. Bots take off with jump presses (`heroMove.stepFly`) and `Bot.poll` sinks an idle flyer. The jetpack gadget is unchanged. The double jump is no longer a front flip: knees gather, arms spring overhead, a flat ring of air bursts out under the feet.

**Luffy.** The grapple is ~2.2x faster and reaches 560 px (`extendSpeed` 2100, `retractSpeed` 2800, `rocketSpeed` 980). A tap (release within `stretch.tap` = 0.16 s) snaps the hand to the nearest anchor on the aim line (`grabProbe` without `through`; it still shoves anyone the arm passes); a longer hold keeps the old "release grabs the last anchor passed". Jet Bazooka (Punch + Ability) works in every gear including base; its hit is 30 (was 22) and the grab-and-kick 40 (was 30). Gear Fifth's guard (`HeroForm.reflects`) throws projectiles back at their shooter (`reflectBullet` in sim/projectile.ts): same speed, `REFLECT.damageMul` = 10% of the damage (of a super's blast too), owner becomes Luffy, front only, costs half the normal guard drain. Beams (Kamehameha) are hitscan and not reflected. Every gear has its own guard art (`LuffyAbilityArt.guard`; Gear Fifth pulls the floor up like rubber).

**Giant spirits.** Perfect Susanoo is a rig: the torso leans into the shot and the bow arm turns from the shoulder; the launch point in `heroes.ts` (`susanooLaunch`) follows it. In the air Susanoo stays whole (wings beat, a low chakra swirl holds it up) and Kurama pounces.

## Gear Fourth, the Luffy bot and the public online arena

**Gear Fourth** (Luffy level 3) now reflects projectiles with its guard like Gear Fifth, but keeps 25% of the damage (`HeroForm.reflectDamage`; Gear Fifth stays at 10%, the default `REFLECT.damageMul`). `hero.ts` `canReflect` / `reflectDamage` / `reflects` are the single source for the sim, the bot and the art. Its guard is a balloon: `FighterView` inflates the body (`puff`) and rebounds the tummy on a damped spring (`belly`, kicked by `Juice` on a `reflect` event and by every blocked hit); `LuffyAbilityArt.balloon` draws the glossy belly from those two numbers only (read-only, never mutates the sim).

**Gear Fourth flies on a stamina meter.** `HeroForm.stamina` ({ drain, rushDrain, minStart }) makes a flying form burn `Fighter.stamina` (STAMINA.max = 100, refilled 45/s on the ground); the sprint rush (double-tap) burns faster, empty ends the flight (`flyEnd` with `empty: true`) and `canTakeOff` refuses below `minStart`. The existing superman pose and vertical rush are reused, so Gear Fourth shows them in every direction. `stamina` rides in the lean snapshot (`FIGHTER_SPEC`), which changed the wire format: PROTOCOL_VERSION is 4.

**Luffy bot.** An audit (a hard Luffy vs a hard Goku at each form) showed it already used the grapple, the shove, the gatling, the jet bazooka and the super fist, but never the reflect: `threat()` ignores ordinary-weapon bullets and `dodge()` ran first and jumped out of every shot. `BotController.reflectStep` now runs before `dodge()` for forms that `canReflect`: one decision per shot (`DifficultyDef.reflect`), face the shot, hold BLOCK until it has passed, capped by `BOT_FIGHT.reflectMax` / `reflectRest` so a rifle cannot freeze it. Flight is stamina aware (`canTakeOff`, `flightFuel`) and the traversal flight double-taps a superman rush toward a far target while there is stamina to spare.

**Public online arena (docs/ONLINE.md).** The static site on Vercel cannot hold a WebSocket server (functions are short-lived), so the game server runs on an always-on Node host and the client only needs its address (`VITE_ONLINE_SERVER`, baked in by `vite.config.ts` as `__ONLINE_SERVER__`, or `?server=` in development). `server/hub.ts` opens one permanent room, `ARENA`, when started with `arena` options (`npm run server` does unless `PUBLIC_ARENA=0`; `npm run host` with `--public`). `Room` runs it without a host: the first player in starts a countdown, then a Brawl (3 rounds, random map) starts with bots filling to `fill` fighters, then it is open again; settings, READY and START are refused for everyone; claims are accepted during a match and count for the next one (a latecomer is not sent the running match: it has no fighter in it); an arena match with everybody gone is dropped. The client's PLAY ONLINE button reuses `NetLobbyScene` (role `online`, it tries a sleeping server for about half a minute), which draws the arena as its own screen when the room message carries `arena`. The hub also answers `ping` before a room is joined (it used to answer `noRoom`).

### D111 — Jiren has his own poses and moves (no recycled Naruto / Goku animations)
Jiren keeps the shared engine slots so balance, bots, HUD and the net codec do not change: ability 1 is still kind `rasengan` (its `dash` numbers are the damage, knockback, stun and cooldown), ability 2 and the super are still `beam`. `fighter.ts` sends Jiren's `rasengan` state to `sim/jirenMoves.ts` (Eye Force: stand still, then one radial shockwave hit on every fighter within `EYE_FORCE.radius`; no new Fighter fields, so snapshots are unchanged). `hero.ts liveOrb` and the bot dash code skip Jiren (no orb clash, no dash aim). The look is Jiren-only: `jirenArt.ts` gives him his own body poses for the shared frame indices (`JIREN_POSE_OVERRIDES`, baked only for design `jiren`), side-view shoulders and a 2-row taller chest (`JIREN_FRAME_META`, `jirenTallPose`; same height and legs as Vegeta), 2 extra head frames (eyes wide, eyes shut) and 3 extra arm frames (open palm, braced arm, fist at the hip). `render/JirenPose.ts` picks frames and arm angles for idle, the straight-punch combo, Eye Force, Power Impact, the energy wave and the meditation power-up; `render/JirenFx.ts` draws the red-white sphere, shock rings, distortion rings, the wave and ground cracks (fillRect only, so the headless preview draws them too). The 4th combo hit stays `kick: true` in data (the low hitbox and the heroes test rule are shared); it is drawn as one heavy straight punch.

## D112: Jiren damage raised for the Ultra Instinct comeback Short (2026-11-24)
- Jiren punch damage 7/8/10/15 -> 22/25/32/48 and Power Impact 19-34 -> 40-70, so Jiren can lead a fight against Goku. The old file is .scratch/jiren.pre-ui-buff.ts (copy it back to revert).
- Clip: clips/brawlkai-clip-void-jiren-vs-goku-seed41-r1.json (map void, both start form 4, power orbs on). In the first 16 s of the clip, Goku bot attack, kick and ability buttons are off. Script: .scratch/claude/uiSearch.ts (PAS=1 SW=16 GF=4 JF=4).
- Needs your approval. Not tested for balance against other heroes.
