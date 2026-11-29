# Architecture

The game is split in two: a **pure simulation** that knows nothing about time, screens or sound,
and a **real-time shell** around it that runs the clock, draws, plays sounds and talks to the
React UI. Everything else (rewind, replays, tests, the agent driver) works because of that split.

```text
            ┌──────────────────────── the shell (browser) ─────────────────────────┐
 keyboard   │  React UI (ArcadeCabinet, panels, HUD)   ◀── UI event bus ──┐         │
 touch  ───▶│        │ input                                              │         │
 gamepad    │        ▼                                                    │         │
            │  GameRunner ── GameLoopController (fixed 60.606 Hz steps)   │         │
            │    │  tick()                     render()                   │         │
            │    ▼                               ▼                        │         │
            │  ┌────────────────────┐    GameRenderer (canvas)           │         │
            │  │ GameEngine (sim)   │──── sim events ──▶ dispatch ────────┴─▶ SoundEngine
            │  │ pure, deterministic│                                               │
            │  └────────────────────┘                                               │
            └───────────────────────────────────────────────────────────────────────┘
```

## The simulation: GameEngine

[GameEngine.ts](../../src/game/GameEngine.ts) holds the whole game and advances it **one arcade
frame per `update()` call**. It has no clock, no `requestAnimationFrame`, no audio and no DOM.
Given the same state and the same inputs, `update()` always produces the same next state. That
property, determinism, is the foundation of everything below.

What keeps it deterministic:

- **Integer arcade pixels** and frame counters; no floating-point physics, no `Date.now()`.
- **Its own random streams**, stored in the state: the frightened-enemy PRNG
  ([PRNG.ts](../../src/core/PRNG.ts)) and `SimRandom` for the fruit timer. `Math.random` is never
  used in the simulation.
- **Input as data.** A key press becomes `engine.setInputDirection(dir)`, which buffers it for
  the next frame and logs it with the frame number for replays.
- **Rules vs settings.** `engine.rules` (`emulateRomQuirks`, `invincible`, `turbo`) change the
  game and are recorded in replays. `engine.settings` (debug overlay, colors, sound, practice
  speed) only change how it is shown or run, never what a frame does. Code:
  [settings.ts](../../src/game/settings.ts).

### One frame

```text
engine.update()
 ├─ paused or scrubbing?  → return (not even the frame counter moves)
 ├─ lifeFrame++, tick++
 ├─ phase PLAYING:
 │    ├─ timers: scatter/chase wave, frightened time  (reversals on a switch)
 │    ├─ movePlayer   (speed mask → 0, 1 or 2 pixels, each a full step; eating stalls)
 │    ├─ moveEnemies   (house releases, Elroy stage, each enemy: house move or target + step)
 │    ├─ checkCollisions (dots, energizers, enemies, fruit; level clear)
 │    └─ updateFruit
 ├─ any other phase: count it down (eyes still move in the enemy-eaten pause)
 │    └─ when it ends: the next phase (READY → PLAYING, death steps, level clear → next level)
 └─ replay recording: a keyframe every second, a state hash every second
```

The pieces of a frame live in [src/game/sim/](../../src/game/sim/) (movement, collisions,
fruit, spawning) and in the controllers:

| Controller                                                        | Owns                                                                |
| :---------------------------------------------------------------- | :------------------------------------------------------------------ |
| [TimerController](../../src/controllers/TimerController.ts)       | The scatter/chase schedule and frightened time                      |
| [MovementController](../../src/controllers/MovementController.ts) | Moving one actor: speed masks, cornering, tunnels, the house paths  |
| [EnemyAiController](../../src/controllers/EnemyAiController.ts)   | Targets per enemy, Elroy, the look-ahead decision                   |
| [HouseController](../../src/controllers/HouseController.ts)       | Who leaves the house when: dot counters, global counter, idle timer |
| [RoundSequencer](../../src/game/RoundSequencer.ts)                | The round's phases and their countdowns                             |

### Round phases

`playState` (READY, PLAYING, DYING, LEVEL_CLEAR, GAME_OVER, or PAUSED) is what the UI shows. The
finer **phase** drives the engine:

```text
PLAYER_ONE ─▶ READY   (a new game)
READY ─▶ PLAYING ◀─▶ ENEMY_EATEN_PAUSE
            ├─▶ DEATH_FREEZE ─▶ DEATH_ANIM ─▶ DEATH_WAIT ─▶ READY  (or GAME_OVER)
            └─▶ LEVEL_CLEAR_FREEZE ─▶ MAZE_FLASH ─▶ LEVEL_BLANK ─▶ (INTERMISSION) ─▶ READY (next level)
```

An intermission is its own class extending `Intermission` (`src/game/intermissions/`):
`IntermissionController` says which one follows a level, the engine enters `INTERMISSION` for
its length, and the renderer calls its `render` each frame and then draws the HUD rows it keeps.
A scene is a script: where each actor is on a given frame (`FirstIntermission.actorsAt`), drawn
with the shared sprite helpers (`render/sprites.ts`, as the intro's are). The next level loads
when the intermission ends, so its fruit shows only from its READY. Skipping one
(`skipIntermission`) runs its remaining frames at once, so the game reaches the next READY on
the frame it would have, and replays and rewind don't notice.

Only PLAYING runs the game; every other phase is a countdown. `playState` is read-only; the
engine and scenarios change the phase with `enterPhase()`.

### Actors

[Actor](../../src/core/Actor.ts) is a position, a direction and a speed.
[Player](../../src/core/Player.ts) adds the buffered turn, eating stalls and the mouth.
[Enemy](../../src/core/Enemy.ts) is a small state machine whose comment draws it in full:

- **where it is**: HOUSE → LEAVING → ACTIVE → EYES → ENTERING → HOUSE;
- **what it does**: the global wave, a `frightened` flag, Elroy, and a derived `mode`;
- **how it moves**: its target, the planned turn and a reversal latch.

### Data, not branches

- **Mazes** are data: tiles with metadata (spawns, tunnels, no-up tiles, scatter corners). The
  built-in one is a text map in [mazes.ts](../../src/game/mazes.ts); others are levels from the
  Studio (see [Levels from the Studio](#levels-from-the-studio)).
  [mazeAnalysis.ts](../../src/game/mazeAnalysis.ts) derives intersections and tunnel zones and
  validates a maze. A game plays one maze on every level.
- **Levels** are one table: [levelTable.ts](../../src/game/levelTable.ts).

### Levels from the Studio

Mazes made in Game Studio 2D's **Levels** tool are levels in its `level` contract (copied into
[contracts.ts](../../src/assets/contracts.ts)), read by [levels.ts](../../src/game/levels.ts):

- 28 × 36 cells of 8 pixels; a `collision` grid (wall, gate, enemy_house, tunnel, no_up) and a
  `collectibles` grid (dot, energizer), read by their values' names; entities `Player` (`dir`),
  four `Enemy` (`name`, `inHouse`, `dir`), `Fruit` and four `ScatterTarget` (`name`), placed by
  their pivot in pixels; optional level fields `wallColor`, `dotColor`, `gateColor`.
- **Free:** walls, dots, energizers, tunnels (tunnel cells at both edges of a row), no-up tiles,
  the player's spawn (on the seam between two tiles, as on the arcade) and the scatter targets.
- **Fixed for now:** the enemy house (its door, inside and the enemies' seats) and the fruit's
  spot: the simulation follows the arcade's house logic at fixed places. A level that moves them
  is refused, with the reason.
- A level is also checked as any maze is (no dead ends, every dot reachable, the house door
  reachable); `mazeFromLevel` returns every reason it can't be played.

The files live in `assets/levels/` (and sprite sheets in `assets/sprites/`), as the game's
[gs2d.json](../../gs2d.json) tells the Studio; [assetFolders.ts](../../src/game/assetFolders.ts)
reads them when the page loads, and again in dev builds when the Studio writes one. Options →
Maze lists the built-in maze and every level ([levelLibrary.ts](../../src/game/levelLibrary.ts)),
the ones that can't be played with their reason. The choice applies from the next new game or
restart (`engine.setMaze`); the attract demo always plays the built-in maze. A replay made on
another maze carries it (its `maze` field), so it plays back the same anywhere, and practice
patterns and the death heatmap are kept per maze. `vp run level:export` writes the built-in maze
as a level file to start from.

### The saved state

[gameState.ts](../../src/game/gameState.ts) defines `GameState`: everything `update()` reads or
writes, as plain JSON. `captureState(engine)` and `applyState(engine, state)` round-trip it
exactly; static maze data isn't stored (it comes from the mode and level), only the dots left.

`hashGameState` is a 32-bit FNV-1a hash of it. Equal states hash equal, so two runs can be
compared frame by frame by their hashes. Rewind snapshots, replay keyframes, golden tests and
the agent's `hash()` all use it. `GAME_STATE_VERSION` changes whenever the shape does (see
[Replays and rewind](./05-replays-and-rewind.md)).

## The cabinet: what runs when nobody plays

[Cabinet.ts](../../src/game/cabinet/Cabinet.ts) is the layer above the game, owned by the runner:
the original machine loops an attract mode while nobody plays, and a game starts only when the
player starts one. Its states are `ATTRACT` (the engine idles in its `MENU` phase while the
cabinet's screens loop: `AttractScreen` subclasses such as `IntroScreen`, the roll-call and the chase scripted on the measured clock; then the demo) and
`GAME`. The demo is a replay shipped with the game (`demo.json`, recorded by
`vp run demo:record`): the cabinet loads its start state and feeds its inputs, the engine plays it
as any game (the player's input blocked), the runner keeps it silent and away from the UI, and
the cabinet gives back the player's mode, high score and rules when it ends. In coin mode
(`freePlay` off) a coin (`insertCoin`) adds a credit and brings up a third state, `CREDIT`: the
start screen (`StartScreen`), which waits for start; start uses a credit. Start
(`pressStart`) begins a game, for one player or two. Two players take turns: the cabinet keeps
one saved game per player; the engine calls its `onTurnEnd` hook when a life is lost with lives
left, and the cabinet saves that game (`getState`) and resumes the other (`resumeTurn`). The
engine stays a one-player game, so replays and rewind stay within a turn. After a game over has
stood 5.5 s with nothing holding the game, the loop comes back. The cabinet follows the engine: a
game started any other way (a button, the agent driver, a rewind) puts it in `GAME`, for one
player. The engine knows nothing of the cabinet beyond that hook, so replays, rewind and the
golden tests are unchanged; a test checks that the demo still plays exactly as recorded.

## The shell: GameRunner

[GameRunner.ts](../../src/game/GameRunner.ts) runs the engine in real time. On every tick it:

1. polls the gamepads (`onPreUpdate`), lets the cabinet go on (`beforeTick`) and the replay
   viewer feed recorded input;
2. calls `engine.update()` and measures it (speed recorder, tick rate);
3. updates the practice tools, input latency and score pop-ups;
4. **flushes the sim events**: each one becomes sounds and UI bus notifications;
5. syncs the siren with the game's state;
6. in dev builds, checks the runtime invariants.

### The game loop

[GameLoopController.ts](../../src/controllers/GameLoopController.ts) is a **fixed-timestep**
loop. Every display frame (`requestAnimationFrame`) it adds the real time that passed to an
accumulator and runs one tick per 1/60 s it holds; then it draws once. So:

- **Ticks** are simulation frames, always exactly the same. **Frames** are what the display
  shows; on a 144 Hz screen several frames show the same tick.
- The rate is 60.606 ticks per second (Arcade) or 60 (Modern), times the **practice speed**.
  Slow motion runs fewer ticks per second, not different ticks.
- A long stall (a hidden tab) is capped at 100 ms, so the game slows down rather than racing to
  catch up.

### Pausing: who holds the game

The game can be held for several reasons at once: `user` (Space), `panel` (a panel is open),
`agent` (the agent driver), `replay` (the replay viewer) and `docs` (this manual). It runs only
when **nobody** holds it, so closing a panel doesn't resume a game you paused yourself.
`runner.setPaused(reason, on)` and `runner.pausedBy` manage it.

### Events: two buses

- **Sim events** ([simEvents.ts](../../src/game/simEvents.ts)) are what happened in a frame:
  `DOT_EATEN`, `ENEMY_EATEN`, `PLAYER_DIED`, `LEVEL_CLEARED`, `EXTRA_LIFE`... The engine only
  queues them; it never calls out. The runner drains the queue after each tick.
- **The UI bus** ([EventBus.ts](../../src/core/EventBus.ts)) carries what the React UI needs
  (`SCORE_CHANGED`, `ROUND_STATE_CHANGED`, `GAME_OVER`, `UI_SYNC`...).

Because the engine never reaches out, a test can run a thousand frames without sound or React,
and a rewind can replay frames without playing their sounds again.

### Drawing

[GameRenderer.ts](../../src/game/GameRenderer.ts) draws the engine's state on a canvas, reading
it and never changing it: the maze, dots, the HUD rows, actors
([render/actors.ts](../../src/game/render/actors.ts)), the Learn overlays
([render/playerOverlay.ts](../../src/game/render/playerOverlay.ts)) and the debug overlay
([debugOverlay.ts](../../src/game/debugOverlay.ts)).

### Sprites, animations and skins

Every actor on the canvas (the player, the enemies, their eyes, the fruit, the HUD's lives and
fruit, the attract screens' and the intermission's actors) is drawn from **clips**: named
animations over the sprites of a sprite sheet. The maze itself is still drawn from its tiles.

- **Clips come from sprite names**, as the art tools name frames (the PixiJS and Phaser way): the
  sprites `player.move.left/0`, `/1`, `/2` are the clip `player.move.left`, and a sprite named
  exactly `fruit.Cherry` is that one-frame clip. Separators `/ _ - .`, a space or `(n)`; numbers
  may start at 0 or 1, be zero-padded and have gaps, and set the order. The Studio's Packer gives
  these names from a folder per clip (`player.move.left/0.png`), its Pixel from numbered frame
  exports (`player.move.left_0`). See `clipsFromSpriteNames` in
  [Clip.ts](../../src/assets/Clip.ts).
- **Sheets:** the Studio's `spritesheet` contract ([contracts.ts](../../src/assets/contracts.ts),
  copied from its `@gs2d/contracts`) or TexturePacker JSON, Hash or Array
  ([texturePacker.ts](../../src/assets/texturePacker.ts)), read into the same contract and checked
  by the same validator.
- **Animation files** (the Studio's `animation` contract) are optional: the clips one names
  replace the name-derived ones with those names (their drawings and playback).
- **Timing is the game's, in whole frames.** As on the arcade, a clip's drawing comes from a
  whole number the game counts, never from clock time, so it shows for an exact number of game
  frames; durations in the art files are not used. The game's table (`clipTiming` in
  [skin.ts](../../src/assets/skin.ts)):
  - the player's mouth follows its position in the tile (closed, half, wide, as the player's
    mouth frame; a skin with other than 3 mouth drawings has them spread over the 8 pixels of a
    chomp);
  - the death is spread over the death phase's 110 frames;
  - the enemies' two body drawings alternate every `ENEMY_BODY_FRAMES` (8) game frames, an
    estimate (see [Estimates](./03-arcade-rules.md#estimates-and-open-questions));
  - which look an enemy has (frightened, the 14-frame white flash, eyes) is the game's rules,
    not an animation;
  - everything else is one drawing.
- **The skin** (`skin` in skin.ts, a [SkinRegistry](../../src/assets/SkinRegistry.ts)) holds the
  loaded sheets and animation files and finds a clip by name. Assets stack: a later one wins for
  the clips it has, so a skin may replace only some (the player, say) and keep the rest.
- **The default skin** ([defaultSkin.ts](../../src/game/render/defaultSkin.ts)) is the original
  look: drawn with the Canvas API once when the page starts into a sheet whose sprites follow the
  same naming, and put underneath everything else.
- **Clip names** are in `CLIP` and `REQUIRED_CLIPS` (skin.ts): `player.move.left`,
  `player.death`, `enemy.BLINKY.move.up`, `enemy.frightened`, `enemy.frightened.flash`,
  `enemy.eyes.left`, `fruit.Cherry`, `life`, and optional ones (`player.giant.move.right`,
  `score.200`, `enemy.frightened.ending`), each with a fallback.
- **Variants:** with colorblind-safe colors on, the renderer asks for `<clip>.colorblind` first
  (the default skin has them for the enemies), then the plain clip.
- **Size:** an art pixel is a sim pixel (2 canvas units); a sheet's `scale` says how many of its
  pixels make one. A sprite is placed by its `pivot` (the centre by default).
- **Swapping art while the game runs:** `skin.replace(asset, image?)` takes a parsed sheet (the
  Studio's or TexturePacker JSON, with its image as a loaded image, a Blob or a URL) or an
  animation file, checks it with the Studio's validators, and the next frame shows it, paused or
  not. A refused asset changes nothing and the error lists every problem. In dev builds it is
  `window.gameAssets`; `loadSkinFiles(skin, sheetUrl, animationUrl?)` loads files written by the
  tools. How the Studio will send them (its "Send to") is still to be decided on its side.
- **The default skin as files:** `vp run skin:export` writes it to `exports/default-skin/` as the
  tools write a sheet (`default-sprites.png`, `default-sprites.sheet.json`): a real sheet to test
  the tools against, or to start new art from. The fruit are emoji, so they look like the emoji
  font of the system it runs on.

The drawing never touches the simulation: skins change nothing in replays or hashes.

### Sound

[SoundEngine.ts](../../src/audio/SoundEngine.ts) makes every sound with the Web Audio API
(wavetables built in code, no audio files). The siren is one oscillator re-tuned as the game's
state changes, chosen by [siren.ts](../../src/game/siren.ts).

### The UI

React components in [src/components/](../../src/components/), with the behavior in hooks:
[usePanels](../../src/hooks/usePanels.ts) (which panel is open, what panels do to the game),
[useGameOver](../../src/hooks/useGameOver.ts), [useReplays](../../src/hooks/useReplays.ts),
[useGameInput](../../src/hooks/useGameInput.ts) (wires the input layer, below) and
[useEngineSettings](../../src/hooks/useEngineSettings.ts). The cabinet creates one engine and one
runner on mount and keeps them for the page's life.

### Input: devices, adapters, commands

Input lives in [src/input/](../../src/input/), apart from React. An
[InputController](../../src/input/InputController.ts) owns one **adapter** per kind of device
([adapters.ts](../../src/input/adapters.ts)): the keyboard, gamepads, touch on the screen and the
on-screen D-pad. An adapter knows its device and the bindings ([controls.ts](../../src/input/controls.ts)),
never the game: it turns raw input into **commands** (the [actions](../../src/input/actions.ts),
plus a tap and the dev keys) and sends them to one handler,
[GameCommands](../../src/input/GameCommands.ts), which knows the game and no device: it steers,
starts, puts coins in, moves through an open panel ([menuFocus.ts](../../src/input/menuFocus.ts)),
pauses. It answers whether a command did anything, so the keyboard adapter stops a key's default
only then, and the gamepad adapter tries a pad's Start as "start a game" before "pause".

Only the devices there are take part: without the Gamepad API there is no gamepad adapter, and
the gamepad adapter reads the pads (every frame, from the runner's `onPreUpdate`) only while the
browser says one is connected. The engine's own input (`setInputDirection`) is unchanged, so
replays don't change. Each adapter, the controller and the handler have their own tests
(tests/unit/input/), with fake devices.

## How the classic mechanics map to code

| Arcade                                              | Here                                                                 |
| :-------------------------------------------------- | :------------------------------------------------------------------- |
| A Z80 main loop, one pass per video frame           | `engine.update()`, one call per frame; the runner supplies the clock |
| Speeds as bit patterns read each frame              | 16-frame step masks indexed by `lifeFrame` (`speedMasks.ts`)         |
| Positions in pixels, tiles from the upper bits      | Integer pixels; `tileCoord` from the center point                    |
| Decisions taken one tile ahead                      | `plannedDir` decided on tile entry, taken at the tile center         |
| Reversal flag set on a mode change                  | `reversalPrimed` latch, obeyed on entering the next tile             |
| Frightened turns from ROM bytes at a stepping index | The same index sequence over a table with the ROM's direction mix    |
| The "up" overflow in the target code                | `emulateRomQuirks` (Arcade preset)                                   |
| House counters in RAM                               | `HouseController` state, saved with the game                         |
| Collision by sharing a tile                         | `checkCollisions`, once per frame, tile against tile                 |

The goal is the arcade's **behavior**, frame for frame where sources allow, written as readable
TypeScript rather than an emulation of the hardware.
