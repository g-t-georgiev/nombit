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
            │  │ GameEngine (sim)   │──── sim events ──▶ dispatch ────────┴─▶ GameSound ─▶ SoundPlayer
            │  │ pure, deterministic│                                               │
            │  └────────────────────┘                                               │
            └───────────────────────────────────────────────────────────────────────┘
```

## Opening the page

[index.html](../../index.html) holds the loading screen (the game's name and "Loading…") in the
element the app is mounted in, with its own styles, so it shows before any code is there. When the
code can't be loaded, or fails as it starts, the screen says so.

[main.tsx](../../src/main.tsx) mounts the app in its place once `assetsReady`
([assetFolders.ts](../../src/game/assetFolders.ts)) settles: the drawings of the game and of the
skin in use are read, or can't be, and then the app opens with a notice. So no game begins before
its drawings are there. The sounds and mazes come with the code.

In a build, [pageStart.ts](../../pageStart.ts) puts the stylesheet after the loading screen, as a
browser draws nothing before the styles in the head are there, and asks for the drawings together
with the code.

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
 │    ├─ moveNibble   (speed mask → 0, 1 or 2 pixels, each a full step; eating stalls)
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
A scene is a script: where each actor is on a given frame (`FirstIntermission.actorsAt`, `sceneAt` in the others), drawn
with the shared sprite helpers (`render/sprites.ts`, as the intro's are). The next level loads
when the intermission ends, so its fruit shows only from its READY. Skipping one
(`skipIntermission`) runs its remaining frames at once, so the game reaches the next READY on
the frame it would have, and replays and rewind don't notice.

Only PLAYING runs the game; every other phase is a countdown. `playState` is read-only; the
engine and scenarios change the phase with `enterPhase()`.

### Actors

[Actor](../../src/core/Actor.ts) is a position, a direction and a speed.
[Nibble](../../src/core/Nibble.ts) adds the buffered turn, eating stalls and the mouth.
[Enemy](../../src/core/Enemy.ts) is a small state machine whose comment draws it in full:

- **where it is**: HOUSE → LEAVING → ACTIVE → EYES → ENTERING → HOUSE;
- **what it does**: the global wave, a `frightened` flag, Elroy, and a derived `mode`;
- **how it moves**: its target, the planned turn and a reversal latch.

### Data, not branches

- **Mazes** are data: tiles with metadata (spawns, tunnels, no-up tiles, scatter corners). The
  game plays the one in `assets/levels/maze.ldtk` (see
  [Levels from the Studio](#levels-from-the-studio)). The arcade's is also built in, a text map in
  [mazes.ts](../../src/game/mazes.ts): the replays that carry no maze and the tests play on that.
  [mazeAnalysis.ts](../../src/game/mazeAnalysis.ts) derives intersections and tunnel zones and
  validates a maze. A game plays one maze on every level.
- **Levels** are one table: [levelTable.ts](../../src/game/levelTable.ts).

### Levels from the Studio

Mazes are drawn in [LDtk](https://ldtk.io): each level of a `.ldtk` file in `assets/levels/` is
one. The package the Studio shares with its games, `@gs2d/contracts` (a file of its releases, see
`package.json`; its README lists what is in it), reads it into the Studio's `level` contract, and
[levels.ts](../../src/game/levels.ts) reads that into a maze. The Studio's older `.level.json`
files are read too. In LDtk, the characters and the fruit are on a layer of their own, `actors`,
moved right by half a cell, so its grid lock lands them on the seam between two tiles. The scatter
targets stand in the middle of a tile, so they are on another one, `targets`. What a level holds:

- 28 × 36 cells of 8 pixels; a `collision` grid (wall, gate, enemy_house, tunnel, no_up), read by
  its values' names; entities `Dot` and `Energizer` (`points`), `Nibble` (`dir`), `Vex`, `Loom`,
  `Drift` and `Mope` (`inHouse`, `dir`), `Fruit` and four `ScatterTarget` (`name`, whose target it
  is), placed by their pivot in pixels. The level's background color is the screen's; every other
  color is the drawings'. Each enemy is a type of its own, so one of them can get a field the others
  don't have; the field does nothing until [levels.ts](../../src/game/levels.ts) reads it.
- **Dots and energizers** stand in the middle of a free tile, all on one layer (`collectibles`).
  Their `points` name a value of the project's `Points` enum, a `P` and the number: `P10` for a
  dot and `P50` for an energizer, as on the arcade (`DOT_POINTS` in
  [constants.ts](../../src/game/constants.ts), also used when a level leaves it out). For a dot
  worth 30, add `P30` to the enum and choose it. Levels made before 2026-12-25 have a
  `collectibles` grid (dot, energizer) instead, which is still read.
- **All of it is the level's:** walls, dots, energizers, tunnels (tunnel cells at both edges of a
  row), no-up tiles, the spawns (each on the seam between two tiles, as on the arcade), the
  scatter targets, the enemy house and the fruit's spot.
- **The enemy house** is read from the maze, not placed by numbers
  ([enemyHouse.ts](../../src/game/enemyHouse.ts)): the door is the two `gate` cells, the seats
  are where the enemies waiting inside start. It must follow what the arcade's house logic needs:
  - the door: two gate cells side by side, with open maze in the two cells above (the doorstep,
    where enemies come out and where eaten eyes head);
  - the seats: Loom, Drift and Mope wait inside, on one row below the door; Vex starts
    outside, and his eyes come home to the seat under the door;
  - inside (`enemy_house` cells): the way down from the door to the seat row, each seat with the
    rows just above and below it (a 16 px enemy bobs 4 px), and the seat row from each seat to
    the door.

  The simulation's house paths and the eyes' targets follow from it. On the built-in maze it is
  the arcade's: door 13/14 on row 15, doorstep row 14, seats on row 17.

- **The fruit** stands where the `Fruit` entity is: on the seam of two corridor tiles Nibble
  can reach (13/14 on row 20 on the arcade), and is eaten from either tile.
- **The screen's texts and HUD** are placed by the level too, one optional entity type per
  anchor ([hudAnchors.ts](../../src/game/hudAnchors.ts), agreed with the Studio; the LDtk file
  gives each type its box and allows one per level). A type a level leaves out keeps the arcade's
  place; none is worked out from the house or the fruit. The anchor is the entity's x, y in
  pixels; how the text lines up on it is fixed per type. Texts are one character per 8 px tile;
  the icon rows grow from their anchor (lives rightward, fruit leftward, the oldest at the right):

  | Entity type        | Places                                    | Arcade x, y | Lines up on | Cells |
  | :----------------- | :---------------------------------------- | :---------- | :---------- | ----: |
  | `OneUpLabel`       | 1UP                                       | 24, 4       | left edge   |     3 |
  | `HighScoreLabel`   | HIGH SCORE                                | 72, 4       | left edge   |    10 |
  | `TwoUpLabel`       | 2UP                                       | 176, 4      | left edge   |     3 |
  | `OneUpScore`       | Player one's score                        | 56, 12      | right edge  |     7 |
  | `HighScore`        | The high score                            | 136, 12     | right edge  |     7 |
  | `TwoUpScore`       | Player two's score                        | 208, 12     | right edge  |     7 |
  | `Paused`           | PAUSED                                    | 168, 4      | left edge   |     6 |
  | `PausedTwoPlayers` | PAUSED in a two-player game               | 88, 284     | left edge   |     6 |
  | `Lives`            | The spare lives (2-cell icons)            | 16, 280     | left edge   |    10 |
  | `FruitRack`        | The recent levels' fruit (2-cell icons)   | 208, 280    | right edge  |    14 |
  | `Credits`          | FREE PLAY / CREDIT n, outside a game      | 16, 284     | left edge   |     9 |
  | `PlayerLabel`      | PLAYER ONE / TWO                          | 112, 116    | center      |    10 |
  | `Message`          | READY!, GAME OVER, DEMO PLAY, LEVEL CLEAR | 112, 164    | center      |    14 |
  | `Replay`           | The marker while a replay is watched      | 112, 280    | center      |     8 |

  A second entity of one type, or one off the level, is refused. `vp run level:export` writes
  all fourteen at the arcade's places, on their own layer, `hud`, above the `actors`.

- **Draw order comes from layers**, never from the order of entities within one, as in LDtk and
  the engines its importers target (Unity, Godot, Bevy...): they take an entity's position, pivot
  and size as they are, and stack by layer. A level lists its layers back to front in
  `drawOrder` (the Studio's contract: every grid, tile layer and entity layer once; the classic
  level's is collision, collectibles, targets, actors, hud). The game draws in that order
  ([drawLayers.ts](../../src/game/drawLayers.ts)): the walls and gate with the `collision` grid,
  the dots with the layer they are on, and Nibble, each enemy, the fruit and each HUD spot with the
  layer its entity is on, so a level can, say, put Vex on a layer of his own over the HUD. A
  part on a layer the order doesn't name is drawn last; a level without `drawOrder` gets the
  game's order (the grid, the dots, the actors' layers, then the HUD's). The practice and Learn overlays
  and the score popups go with the actors; the debug overlay stays on top.

- A level is checked as any maze is (no dead ends, every dot reachable, the house and its door as
  above, the fruit's spot); `mazeFromLevel` returns every reason it can't be played.

The files live in `assets/levels/` (sprite sheets in `assets/sprites/`, sounds in
`assets/sounds/`), as the game's
[gs2d.json](../../gs2d.json) tells the Studio; [assetFolders.ts](../../src/game/assetFolders.ts)
reads them when the page loads, and again in dev builds when the Studio writes one. Options →
Maze lists every level ([levelLibrary.ts](../../src/game/levelLibrary.ts)), the ones that can't be
played with their reason. The first is the game's own (key `classic`): the level called `classic`
in `maze.ldtk`, else that file's first one. With a skin that has a `maze.ldtk`, the skin's comes
before it and is played by default ([Making a skin](#making-a-skin)). The choice applies from the next level, new game or
restart (`engine.setMaze`); the attract demo plays the game's own maze, as it
was when the demo was recorded (`vp run demo:record`; a test fails when the file has changed since).

`pickMaze` decides what is played when a level can't be: for another chosen level, the game's own;
for the game's own, the built-in maze in development and nothing in a production build, where
[App.tsx](../../src/App.tsx) shows the error in place of the game.
[AssetNotice.tsx](../../src/components/AssetNotice.tsx) shows the problem over the page and writes it
to the console; in dev builds it goes once the file is saved fixed.

**Playing from the Studio** (dev builds): the Studio's hub shows which level the open game plays,
and its Play button starts a level of an `.ldtk` file from the beginning. The messages pass
through the game's dev server (`gs2dStudioLink`, a plugin of `@gs2d/contracts`, which answers only
pages on this computer) to [studio.ts](../../src/game/studio.ts); a production build leaves the
link's code out. Play reads the file again first,
so it plays what LDtk saved a moment ago, and a level that can't be played sends its reasons back.

**Hearing a saved sound** (dev builds): when a file in `assets/sounds/`, or a skin's, is saved, by the Studio
or any editor, the running game takes the new sound without a reload and plays it once, a loop for
two seconds; the siren or intermission tune playing at that moment just changes. A file that can't
be used leaves the old sound, and the reason goes to the console and to the Studio. A browser plays
nothing before the first click or key on the page
([soundFiles.ts](../../src/audio/soundFiles.ts), [GameSound.ts](../../src/game/sound/GameSound.ts)).

A replay made on a maze unlike the built-in one carries it (its `maze` field), so it plays back the same anywhere, and practice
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
5. brings the sound in line with the game's state: the siren, an intermission's tune, the sound
   option;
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
  `DOT_EATEN`, `ENEMY_EATEN`, `NIBBLE_DIED`, `LEVEL_CLEARED`, `EXTRA_LIFE`... The engine only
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

Every actor on the canvas (Nibble, the enemies, their eyes, the fruit, the HUD's lives and
fruit, the attract screens' and the intermission's actors) and the dots and energizers are drawn
from **clips**: named animations over the sprites of a sprite sheet. So are the maze's walls and
door.

- **The art is Aseprite drawings** in `workFiles/sprites/`, all packed into one sheet:

  | Drawing                         | What is in it                                                                                     |
  | :------------------------------ | :------------------------------------------------------------------------------------------------ |
  | `nibble`, `nibble-giant`        | Moves, death and spare life; the intermission's giant                                             |
  | `enemy-vex` and the other three | An enemy's body, without eyes                                                                     |
  | `enemy-eyes`                    | The eyes of them all, one drawing for each direction                                              |
  | `enemy-frightened`              | Blue and white, with a face of its own                                                            |
  | `bonus-items`, `pellets`        | The fruit; the dots and energizers                                                                |
  | `font`, `font-small`            | The letters and digits, in two sizes                                                              |
  | `maze`, `maze-door`             | The walls (a small maze they are all cut from), plain and for the flash; the door                 |
  | `vex-torn`, `snag`, `vex-bare`  | The second and third intermissions: Vex torn and sewn up, its flame on the thorn, Vex dragging it |
  | `nibble-crash`                  | Not used yet (nor is the clip `enemy.eyes.ahead`)                                                 |

- **Nothing in play is drawn twice:** an enemy is its body with the eyes for its direction over it, and an
  eaten one is the eyes alone. Points are written with the small font's digits. Nibble is a
  whole drawing, eyes and all; of Vex's drawings for the intermissions, `vex-torn` is without eyes.
- **Sizes:** an actor is drawn in 16 × 16 pixels, a pellet in 8 × 8, one pixel of the drawing to
  one pixel of the game. Between the wall lines there are 16 pixels; the characters keep to the
  middle 14 × 14 of their drawing, so they don't touch them.
  - A **tag is a clip**, by the names below; its frames are the clip's drawings, in order. A new
    frame in a tag is used at once: more mouth or death drawings are spread over the same time.
    The death's last three (broken apart, a pile, fragments) stay the last three: they go with its
    sound.
    Aseprite's frame durations only matter for its own preview.
  - **Saving a drawing** while the dev server runs packs them (the `.gs2dpack` file in it,
    read by `gs2dPack.js`) into `assets/sprites/` (`sprites.png` and `sprites.sheet.json`), and the
    open game shows it without a reload. The packed sheets are committed with the drawings, as builds
    don't pack; a test fails when it is older than they are.
  - A drawing that is missing isn't replaced by anything: a notice over the page, in development
    and in production, names the drawings or the image that can't be used
    ([AssetNotice.tsx](../../src/components/AssetNotice.tsx)), and a test checks they are all there.

- **The looks are our own:** Nibble is a round green troll with wild orange hair, and the enemies are
  wisps, little living flames (in the old tales daylight turns trolls to stone, so lights hunt this
  one). An eaten wisp goes out and only its eyes are left; a caught troll turns to stone and
  crumbles.

- **Clips come from sprite names**, as the art tools name frames (the PixiJS and Phaser way): the
  sprites `nibble.move.left/0`, `/1`, `/2` are the clip `nibble.move.left`, and a sprite named
  exactly `fruit.Cherry` is that one-frame clip. Separators `/ _ - .`, a space or `(n)`; numbers
  may start at 0 or 1, be zero-padded and have gaps, and set the order. The Studio's Packer gives
  these names from a folder per clip (`nibble.move.left/0.png`), its Pixel from numbered frame
  exports (`nibble.move.left_0`). See `clipsFromSpriteNames` in
  [Clip.ts](../../src/assets/Clip.ts).
- **Sheets:** the Studio's `spritesheet` contract (its types and validator are in
  `@gs2d/contracts`) or TexturePacker JSON, Hash or Array
  ([texturePacker.ts](../../src/assets/texturePacker.ts)), read into the same contract and checked
  by the same validator.
- **Animation files** (the Studio's `animation` contract) are optional: the clips one names
  replace the name-derived ones with those names (their drawings and playback).
- **Timing is the game's, in whole frames.** As on the arcade, a clip's drawing comes from a
  whole number the game counts, never from clock time, so it shows for an exact number of game
  frames; durations in the art files are not used. The game's table (`clipTiming` in
  [skin.ts](../../src/assets/skin.ts)):
  - Nibble's mouth follows its position in the tile (closed, half, wide, as Nibble's
    mouth frame; a skin with other than 3 mouth drawings has them spread over the 8 pixels of a
    chomp);
  - the death takes the death phase's 110 frames: its last three drawings begin with the bursts
    of its sound and at their end (`DEATH_BREAK_FRAMES`: frames 68, 79 and 90), and the ones
    before are spread evenly up to them. If the sound's bursts move, move these too: a test
    compares them;
  - the enemies' two body drawings alternate every `ENEMY_BODY_FRAMES` (8) game frames, an
    estimate (see [Estimates](./03-arcade-rules.md#estimates-and-open-questions));
  - the energizers show the next of their drawings every 10 frames (lit and blank: the arcade's
    blink); with reduced flashing, and during READY, the first one;
  - the bonus fruit rests on its first drawing, and every 90 frames plays the others once, 7
    frames each (up 1, 2 and 1 pixels: a hop, our own). The HUD shows the first;
  - which look an enemy has (frightened, the 14-frame white flash, eyes) is the game's rules,
    not an animation;
  - everything else is one drawing.
- **The skin** (`skin` in skin.ts, a [SkinRegistry](../../src/assets/SkinRegistry.ts)) holds the
  loaded sheets and animation files and finds a clip by name. Assets stack: a later one wins for
  the clips it has. The skin chosen in Options goes over them all (`wear`), as a registry of its
  own: see [Making a skin](#making-a-skin).
- **Clip names** are in `CLIP` and `REQUIRED_CLIPS` (skin.ts), with the number of drawings each has
  in the game's own art:

  | Clip                                          | What it shows                                                                       | Drawings |
  | :-------------------------------------------- | :---------------------------------------------------------------------------------- | -------: |
  | `nibble.move.left`, `.right`, `.up`, `.down`  | Nibble moving                                                                       |        3 |
  | `nibble.death`                                | Nibble caught                                                                       |       12 |
  | `nibble.giant.move.left`, `.right`            | The first intermission's giant; optional, else `nibble.move` drawn larger           |        3 |
  | `enemy.VEX.body`, and `LOOM`, `DRIFT`, `MOPE` | An enemy, without eyes                                                              |        2 |
  | `enemy.frightened`, `enemy.frightened.flash`  | Any enemy, frightened: blue, and the white flash near the end                       |        2 |
  | `enemy.eyes.left`, `.right`, `.up`, `.down`   | The eyes over a body, or alone when it is eaten                                     |        1 |
  | `enemy.eyes.downright`                        | The second intermission: the eyes looking at the torn flame                         |        1 |
  | `enemy.VEX.torn`                              | The second intermission: Vex's torn body, without eyes                              |        1 |
  | `scene.thorn`, `scene.scrap`                  | The second intermission: the thorn, bare and with the scrap of flame on it          |        1 |
  | `scene.snag`                                  | The second intermission: the flame caught on the thorn, stretching                  |        3 |
  | `enemy.VEX.patched`                           | The third intermission: Vex sewn up, without eyes                                   |        2 |
  | `enemy.VEX.bare`                              | The third intermission: Vex dragging its flame, eyes and all                        |        2 |
  | `fruit.Cherry` and the other seven            | The bonus fruit: `Strawberry`, `Peach`, `Apple`, `Melon`, `Galaxian`, `Bell`, `Key` |        4 |
  | `pellet.dot`                                  | A dot                                                                               |        1 |
  | `pellet.energizer`                            | An energizer, lit and blank                                                         |        2 |
  | `maze.walls`                                  | The walls, plain and for the flash                                                  |        2 |
  | `maze.gate`                                   | One tile of the house's door                                                        |        1 |
  | `life`                                        | A spare life                                                                        |        1 |
  | `font.A`, `font.small.A` and the rest         | A character, in two sizes                                                           |        1 |

- **Variants:** with colorblind-safe colors on, the renderer asks for `<clip>.colorblind` first
  (the enemies' drawings have them), then the plain clip.
- **Size:** an art pixel is a sim pixel (2 canvas units); a sheet's `scale` says how many of its
  pixels make one. A sprite is placed by its `pivot` (the centre by default). A
  1× sheet is pixel art and keeps sharp pixels when drawn larger.
- **The texts are drawings too:** there is a white drawing for each character, a tag each:
  `font.aseprite` (8 × 8, a tile per character: `font.A`, `font.7`, `font.slash`) and
  `font-small.aseprite` (5 × 7, for the points and the replay marker: `font.small.A`). The list is
  in [font.ts](../../src/assets/font.ts), and `drawText`
  ([render/text.ts](../../src/game/render/text.ts)) puts them on whole level pixels in any color.
  The Learn and debug overlays keep the browser's own font: they are notes over the game.
- **Tint:** a drawing made in white and greys can be drawn in any color (`tint` in
  [SpriteSheet.ts](../../src/assets/SpriteSheet.ts)): white becomes the color, greys its shades.
- **The walls are cut from one picture**, `maze.walls` in `workFiles/sprites/maze.aseprite`: a small maze
  of 18 × 25 tiles with every turn a wall can take. Each quarter of a wall tile looks for the quarter
  in the picture with the same around it, and is drawn from there
  ([render/wallPlan.ts](../../src/game/render/wallPlan.ts)). So any maze gets its walls by itself,
  and repainting that picture repaints them all. Paint over what is there and keep each wall in its
  place: the game knows the small maze by heart (`SAMPLE`).
  - A wall keeps 4 pixels from a corridor. Where its other side is the outside or the enemies'
    house, it has a second line there: the double wall around the maze and the house.
  - The first drawing is the walls as they are, the second the flash when a level is cleared. With
    reduced flashing the second shows over the first, half clear, all the while.
  - `maze.gate` in `maze-door.aseprite` is one tile of the door (8 × 8).
- **The colors of texts** are in one table, [colors.ts](../../src/assets/colors.ts), by what they are
  for (`ready`, `title`, `enemyPoints`), with each enemy's color for its name and its marks.
- **Swapping art while the game runs:** `skin.replace(asset, image?)` takes a parsed sheet (the
  Studio's or TexturePacker JSON, with its image as a loaded image, a Blob or a URL) or an
  animation file, checks it with the Studio's validators, and the next frame shows it, paused or
  not. A refused asset changes nothing and the error lists every problem: a sheet saved with a
  mistake leaves the old drawings, and a notice on the page says why. In dev builds it is
  `window.gameAssets`; `loadSkinFiles(skin, sheetUrl, animationUrl?)` loads files written by the
  tools. How the Studio will send them (its "Send to") is still to be decided on its side.

The drawing never touches the simulation: skins change nothing in replays or hashes.

### Making a skin

A skin is the same game with other drawings, sounds, colors and mazes. It is a folder in `skins/`, and the
folder's name is its id: what `?skin=` in the address and the saved choice name.

```
skins/moss/
  skin.json     its name, and any colors of its own
  gs2d.json     for the Studio: where this skin's files go
  assets/       what the game reads
    sprites/    the packed sheets (written, not edited)
    sounds/     its sounds, in files named as the game's own
    levels/     its maze, maze.ldtk (Moss has none)
  workFiles/    what you edit
    sprites/    its Aseprite drawings, and the .gs2dpack that packs them
```

The game's own `assets/` and `workFiles/` are laid out the same. A sound saved in the Studio gets a
work file too (`.gs2dsound`, in `workFiles/sounds/`). From then on that is the one to edit: the
Studio writes the `.sound.json` from it, over any change made there by hand.

**It holds only what is different.** The game asks for a drawing, a sound or a color by name, and
takes the skin's if it has one, else its own. A skin that redraws an enemy should redraw its
`.colorblind` clip too, or the game's own shows with colorblind-safe colors on.

1. Copy `skins/moss/` under a new name, and set the name in `skin.json` and in the `.gs2dpack`.
2. Copy the drawings to change from `workFiles/sprites/` to the skin's own, and take away the ones it
   won't change. Keep the tags' names and **the number of frames in each**: the game times a clip by
   its drawings. One with another number is left out, and a notice on the page says so.
3. Start the dev server (again, for a new folder): it packs the drawings and shows every save at once.
4. For other sounds, copy files from `assets/sounds/` to the skin's own. One that goes with
   a picture has a `timing`; keep its length.
5. `colors` in `skin.json` may set any name in [colors.ts](../../src/assets/colors.ts), as `"#rrggbb"`.
6. For a maze of its own, copy `assets/levels/maze.ldtk` to the skin's own and edit it in LDtk. It is
   played in place of the game's while the skin is on. The name counts: levels in files with other
   names (the Studio's **New…** calls one `level_1.ldtk`) are only offered in Options → Maze.

In the Studio, open the skin's folder as a game: it has its own `gs2d.json`, so what the Studio
writes lands in the skin. The line `"skin": true` in it says that the folder holds only what is
different, so the Studio's check doesn't warn about what isn't there (Studios up to 0.5.0 still do).
The Studio can't run the game from there; to see the changes, keep the dev server running and the
game open with the skin.

[skinLibrary.ts](../../src/game/skinLibrary.ts) reads the folders. A skin's sheets and mazes are loaded when it
is chosen; its sounds and colors come with the game. The drawings change at once, the maze from the
next level, new game or restart, as any choice of maze. Nothing else in the game itself changes: a
replay carries the maze it was made on, and all mazes share one list of high scores.

### Sound

Sound is in two parts, and a test (`soundLayers.test.ts`) keeps them apart:

- **`src/audio/` plays sounds and knows nothing of the game.** They are made by the engine Game
  Studio 2D shares with its games, `@gs2d/sound-engine` (a file of the Studio's releases, see
  `package.json`; its README describes every call), so a sound is the same here as in the Studio.
  [SoundPlayer.ts](../../src/audio/SoundPlayer.ts) stands before it: sounds are loaded under a
  key, a file's name in `assets/sounds/`, and
  `player.play("coin", { channel, replace, from })` plays one.
  [soundFiles.ts](../../src/audio/soundFiles.ts) reads the files, and
  [SoundBank.ts](../../src/audio/SoundBank.ts) keeps the right sound loaded under each key.
- **`src/game/sound/` decides what is heard.** [soundTable.ts](../../src/game/sound/soundTable.ts)
  has every choice as data: the sound of each event, the two the chomp alternates between and its
  shortest gap, the siren of each state and stage, the intermissions' tunes, the channels.
  [CuePlayer.ts](../../src/game/sound/CuePlayer.ts) plays what happens,
  [SirenController.ts](../../src/game/sound/SirenController.ts) keeps the siren
  [siren.ts](../../src/game/siren.ts) asks for, and
  [IntermissionTune.ts](../../src/game/sound/IntermissionTune.ts) keeps a tune in step with its
  scene. [GameSound.ts](../../src/game/sound/GameSound.ts) puts them together: the runner tells it
  what happened (`happened`) and what goes on (`follow`).

To give something else a sound, add its file and a line to the table. The sound option belongs to
the game's settings (`settings.soundEnabled`); the player only has a switch that follows it.

**The game's speed.** Every tick the runner tells the engine how many frames the game runs a second
(`ticksPerSecond`: the refresh rate times the practice speed). The sounds that belong to a picture,
which are the start tune, the death, an enemy or a fruit eaten and the intermissions' tunes, have a
`timing` in their file, and last as many of the game's frames at any speed, at the same pitch. The
others play as they are: the sirens, which are loops (`lockToFps: false`), and the chomp, the coin
and the extra life, which have no `timing`. When the speed changes, what plays goes on from where it
is.

The engine turns notes into samples when they are loaded, so a sound starts at once. Another speed
has to be made ready for itself, which the engine does as soon as the speed changes; a sound begun
before that is heard at the closest speed there is, and then goes on where it should be.

**A held game** (a pause, an open panel) holds its short sounds too, and they go on with it: the
start tune still ends as READY does. The coin's plays on, as it is the cabinet's. When the game is
elsewhere, after a rewind, a new game or a replay, the short sounds of before end: the runner sees
it by the game's frame number, which then jumps. Frames stepped by hand end those that waited, and
sounds that begin in them are heard.

An intermission's tune is a `.sound.json` as long as its scene. Every frame it is given the scene's
place, so it stops with a pause, goes on from where the scene is, and is put back in step after a
rewind or a hidden tab.

**A skin's sounds** are in its own folder: `skins/<id>/assets/sounds/coin.sound.json`
replaces the coin.
`gameSound.chooseSet(id)` chooses a skin's sounds, and `null` the game's own (the default);
`soundSets()` lists the skins that have any. The siren and an intermission's tune change over as soon
as their other sound is ready. A file for a sound the game doesn't have, or of the wrong kind, is
reported on the console and left out.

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
