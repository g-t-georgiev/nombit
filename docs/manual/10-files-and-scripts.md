# Files and scripts

Every file in the repository that you might open, with what it owns. The test suite checks
that every file under `src/` is listed here, so this page can't fall behind silently.

## Top level

| File                                       | What it is                                                                                                                                                                                          |
| :----------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.html`                               | The page: the root element, meta tags                                                                                                                                                               |
| `gs2d.json`                                | For Game Studio 2D: the contracts the game reads, where each kind of asset goes, what the game requires                                                                                             |
| `art/`                                     | The Aseprite drawings, and the pack that puts them in `assets/sprites/`                                                                                                                             |
| `assets/README.md`                         | The asset folders the Studio writes to: `assets/sprites/`, `assets/levels/`                                                                                                                         |
| `skins/`                                   | The skins, a folder each: `skin.json`, `gs2d.json`, `art/`, `sprites/`, `sounds/`                                                                                                                   |
| `package.json`                             | Dependencies and the scripts below; the package manager is bun, through Vite+                                                                                                                       |
| `vite.config.ts`                           | Vite+ config: formatter, linter rules, the two test projects (unit, e2e), plugins, the dev server                                                                                                   |
| `tsconfig.json`                            | TypeScript settings for `src`, `tests` and the config                                                                                                                                               |
| `gs2dStudioLink.ts`                        | A dev-server plugin (copied from the Studio) that passes messages between the Studio and the running game                                                                                           |
| `gs2dPack.js`                              | A dev-server plugin (written by the Studio, `vp run game:plugin`) that packs the `.aseprite` drawings beside a `.gs2dpack` that asks for it into the sheets the game loads: `art/`, and each skin's |
| `assetHotUpdate.ts`                        | A dev-server plugin that keeps the page when an asset's file is deleted or written again                                                                                                            |
| `lanQrPlugin.ts`                           | A dev-server plugin that prints a QR code of the LAN address, to open the game on a phone                                                                                                           |
| `AGENTS.md`                                | Notes for AI coding agents: the Vite+ toolchain, and the branch, commit, review and UI rules                                                                                                        |
| `CLAUDE.md`                                | What Claude Code reads: a copy of the rules in `AGENTS.md` (change both together), and the pointer to the `deslop-ui` skill for interface work                                                      |
| `.claude/skills/`, `.agents/skills/`       | Skills for coding agents (Claude Code, and others): Conventional Branch, Commits and Comments, and `deslop-ui` (plain interfaces)                                                                   |
| `README.md`                                | The landing page: what it is, the manual's chapters, commands                                                                                                                                       |
| `.vite-hooks/pre-commit`                   | The pre-commit hook: format and lint staged files, the golden check, the regression suite                                                                                                           |
| `.vite-hooks/commit-msg`                   | The commit-msg hook: the message must start with its type (`feat`, `fix`, ...)                                                                                                                      |
| `.github/workflows/ci.yml`                 | CI: the Vite+ pins, check, all tests (Chromium installed for e2e), golden check, build                                                                                                              |
| `.github/workflows/pages.yml`              | On every push: build the branch for its own path and publish the site (every branch at /nombit/<branch>/, the list of builds at /nombit/)                                                           |
| `.github/workflows/sync-dev.yml`           | After a push to main (or by hand): bring dev up to main (fast-forward, or a merge)                                                                                                                  |
| `.github/dependabot.yml`                   | Dependabot: one PR per dependency update into dev, weekly (a few grouped; the pins that follow Vite+ left out)                                                                                      |
| `.github/workflows/dependabot-sync.yml`    | On Dependabot's bun PRs: `vp run deps:sync`, and push what it changes to the PR                                                                                                                     |
| `.claude/launch.json`                      | Dev server entries for the Claude desktop app's preview                                                                                                                                             |
| `LICENSE`                                  | The MIT License: reuse with credit                                                                                                                                                                  |
| `public/favicon.svg`, `public/favicon.ico` | The tab icon                                                                                                                                                                                        |

## Scripts

| Script             | Runs                                      | What it does                                                                              |
| :----------------- | :---------------------------------------- | :---------------------------------------------------------------------------------------- |
| `dev`, `start`     | `vp dev --port=3000 --host=0.0.0.0`       | The dev server, reachable from other devices on the network                               |
| `build`            | `vp build`                                | The production build in `dist/`                                                           |
| `clean`            | `rm -rf dist`                             | Delete the build                                                                          |
| `lint`, `lint:fix` | `vp lint`                                 | Lint (and fix)                                                                            |
| `fmt`, `fmt:check` | `vp fmt`                                  | Format (or check formatting)                                                              |
| `check`            | `vp check`                                | Format, lint and type checks in one (the same as the built-in `vp check`; `vp run check`) |
| `test`             | `vp test`                                 | Every test: unit, then e2e                                                                |
| `test:unit`        | `vp test --project unit`                  | The headless tests                                                                        |
| `test:e2e`         | `vp test --project e2e`                   | The browser tests                                                                         |
| `test:regression`  | `vp test --project unit tests/regression` | Core contracts and fixed bugs (pre-commit)                                                |
| `golden:update`    | `scripts/update-golden.ts`                | Re-record the golden replays                                                              |
| `demo:record`      | `scripts/record-demo.ts`                  | Re-record the attract loop's demo game (after a rules or maze change)                     |
| `level:export`     | `scripts/export-classic-level.ts`         | Write the built-in maze as a level in the Studio's contract                               |
| `golden:check`     | `scripts/check-golden.ts`                 | Do the goldens still match this build? (pre-commit, CI)                                   |
| `golden:trace`     | `scripts/play-trace.ts`                   | A per-second play trace of every golden, and a comparison of two                          |
| `deps:sync`        | `scripts/syncDeps.ts`                     | Match the pins that follow Vite+ (its Vite core, Vitest's browser runner)                 |
| `deps:check`       | `scripts/syncDeps.ts --check`             | Do those pins match the installed Vite+? (CI)                                             |
| `prepare`          | `vp config`                               | Installs the git hooks after `vp install`                                                 |

Run them with `vp run <script>` (`vp test`, `vp build` and `vp dev` are also Vite+ built-ins).

The files in `scripts/`:

- `update-golden.ts`: records every scenario in `tests/golden/scenarios.ts` and writes the JSON
  files.
- `check-golden.ts`: replays every golden and checks every checkpoint hash.
- `play-trace.ts`: the play trace (see [Replays and rewind](./05-replays-and-rewind.md)).
- `export-classic-level.ts`: writes the built-in maze as a level to `exports/levels/`
  (git-ignored), checked with the Studio's validator and read back into the same maze.
- `syncDeps.ts`: the pins that must follow the installed Vite+ (the `vite` alias to its Vite
  core, Vitest's browser runner to its Vitest); fixes them, or checks them in CI.
- `check-commit-msg.ts`: the commit-msg hook's check.
- `pagesSite.ts`: the GitHub Pages site with one build per branch: builds every branch into its
  folder and writes the front page listing them.

## src/

### Entry and app

| File                     | Owns                                                  |
| :----------------------- | :---------------------------------------------------- |
| `main.tsx`               | Mounts the app                                        |
| `buildInfo.ts`           | The branch a build was made from, shown in the footer |
| `brand.ts`               | The game's name and tagline, in one place             |
| `App.tsx`                | The root component (the cabinet)                      |
| `index.css`              | Tailwind, base styles                                 |
| `styles/transitions.css` | Panel open and close animations                       |
| `styles/docs.css`        | The manual's page styles and code colors              |

### agent/

| File                     | Owns                                                                                        |
| :----------------------- | :------------------------------------------------------------------------------------------ |
| `agent/AgentDriver.ts`   | The agent driver: `window.gameAgent` and the headless driver ([chapter](./08-agent-api.md)) |
| `agent/SpeedRecorder.ts` | Records how far each actor moves per frame, by speed source                                 |

### assets/

| File                      | Owns                                                                                                                                       |
| :------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------- |
| `assets/ldtk.ts`          | LDtk projects read as levels, copied from `@gs2d/contracts`                                                                                |
| `assets/contracts.ts`     | The Studio's sprite sheet and animation contracts (types and validators), copied from `@gs2d/contracts`                                    |
| `assets/SpriteSheet.ts`   | A loaded sheet: draws a sprite by name (pivot, trim, rotated storage, scale)                                                               |
| `assets/font.ts`          | The game's letters: which characters have a drawing, their clips and sizes                                                                 |
| `assets/studioLink.ts`    | The messages between the Studio and the game (copied from the Studio)                                                                      |
| `assets/texturePacker.ts` | TexturePacker JSON (Hash or Array) read into the Studio's sheet contract                                                                   |
| `assets/Clip.ts`          | One clip and its drawing per counted step (loop, once, pingpong); clips from the art tools' frame names                                    |
| `assets/SkinRegistry.ts`  | The stack of loaded sheets (and optional animation files) with the chosen skin over it, clip lookup with variants, `replace` while running |
| `assets/artProblems.ts`   | What is wrong with the drawings, the game's and the skin's, for the notices                                                                |
| `assets/loadSheets.ts`    | Loads the sprite sheets and their images, with what is wrong or missing                                                                    |
| `assets/skin.ts`          | The game's skin, its clip names (`CLIP`, `REQUIRED_CLIPS`) and their timing in game frames (`clipTiming`)                                  |
| `assets/colors.ts`        | The colors of the texts and of the enemies' names, by what they are for; a skin's in place of them                                         |

### audio/

| File                   | Owns                                                                                     |
| :--------------------- | :--------------------------------------------------------------------------------------- |
| `audio/SoundPlayer.ts` | Plays sounds by key, on channels, with the shared engine; knows nothing of the game      |
| `audio/soundFiles.ts`  | Reads the 18 `.sound.json` files and the skins' sounds; reads one again when it is saved |
| `audio/SoundBank.ts`   | Keeps the skin's sound, or the game's own, loaded under each key                         |

### components/

| File                                    | Owns                                                                                             |
| :-------------------------------------- | :----------------------------------------------------------------------------------------------- |
| `components/ArcadeCabinet.tsx`          | The page: header, button bar, canvas, panels, the manual; creates the engine and runner          |
| `components/HUD.tsx`                    | The button bar above the screen (a column beside it on short landscape screens)                  |
| `components/LabPanel.tsx`               | The Lab panel and its tabs                                                                       |
| `components/LearnPanel.tsx`             | The Learn tab: the enemy AI explained, and the Targets and Enemy paths overlays' switches        |
| `components/PracticePanel.tsx`          | The Practice tab: rewind, speed, invincibility, actions, patterns, clips                         |
| `components/DebugPanel.tsx`             | The Debug tab: overlay, stepping, measurements, diagnostics                                      |
| `components/ReplayBar.tsx`              | The replay viewer's controls                                                                     |
| `components/RestartPanel.tsx`           | Restart Level, New Game; game over                                                               |
| `components/ControlsSection.tsx`        | Options → Controls: every action on keys and pads, binding by pressing, the pads connected, live |
| `components/AssetNotice.tsx`            | The notices over the page when the maze file or the drawings can't be used                       |
| `components/OptionsPanel.tsx`           | Options: rules preset, skin, maze, controls, reduce flashing, colorblind colors, coin mode       |
| `components/HighScoresModal.tsx`        | The high score table (local storage)                                                             |
| `components/DocsPage.tsx`               | This manual's page                                                                               |
| `components/DocsErrorBoundary.tsx`      | What shows if the manual fails to load: try again, back to the game, reload                      |
| `components/PanelTransitionWrapper.tsx` | A panel's backdrop and open/close transition                                                     |
| `components/VirtualDpad.tsx`            | The on-screen D-pad                                                                              |
| `components/learn/EnemyCard.tsx`        | One enemy's card in the Learn tab                                                                |
| `components/ui/ToggleCard.tsx`          | The toggle cards of the Practice tab                                                             |

### config/

| File                  | Owns                                                                  |
| :-------------------- | :-------------------------------------------------------------------- |
| `config/ui.config.ts` | UI timings (the game-over panel delay, pop-ups) and panel transitions |

### controllers/

| File                                | Owns                                                            |
| :---------------------------------- | :-------------------------------------------------------------- |
| `controllers/GameLoopController.ts` | The fixed-timestep real-time loop                               |
| `controllers/TimerController.ts`    | Scatter/chase waves and frightened time                         |
| `controllers/MovementController.ts` | Moving actors: speed masks, cornering, tunnels, the house paths |
| `controllers/EnemyAiController.ts`  | Targets, Elroy, enemy decisions                                 |
| `controllers/HouseController.ts`    | Enemy house releases                                            |

### core/

| File                | Owns                                                                   |
| :------------------ | :--------------------------------------------------------------------- |
| `core/Actor.ts`     | Position, direction, speed; the tile from the center point             |
| `core/Nibble.ts`    | Buffered turns, eating stalls, the mouth, death                        |
| `core/Enemy.ts`     | The enemy's state machine (documented in full in its comment)          |
| `core/PRNG.ts`      | The frightened enemies' random numbers                                 |
| `core/SimRandom.ts` | The simulation's other random stream (xorshift32), saved with the game |
| `core/EventBus.ts`  | The UI event bus                                                       |

### diagnostics/

| File                                           | Owns                                  |
| :--------------------------------------------- | :------------------------------------ |
| `diagnostics/rules.ts`                         | The runtime invariants                |
| `diagnostics/DiagnosticController.ts`          | Runs the rules, keeps the log         |
| `diagnostics/actorData.ts`                     | Every actor's readout for the console |
| `diagnostics/components/DiagnosticConsole.tsx` | The floating live console             |

### docs/

| File             | Owns                                                                                     |
| :--------------- | :--------------------------------------------------------------------------------------- |
| `docs/manual.ts` | Loads `docs/manual/*.md`, renders it, the search index (loaded with the page, on demand) |
| `docs/route.ts`  | The manual's `#docs/...` links, kept small for the game's bundle                         |

### game/

| File                                           | Owns                                                                                                           |
| :--------------------------------------------- | :------------------------------------------------------------------------------------------------------------- |
| `game/GameEngine.ts`                           | The simulation: one frame per `update()`, the round flow ([Architecture](./04-architecture.md))                |
| `game/sim/movement.ts`                         | Moving Nibble and the enemies in a frame                                                                       |
| `game/sim/collisions.ts`                       | Eating dots, energizers, enemies and fruit; deaths; level clear                                                |
| `game/sim/fruit.ts`                            | When fruit appears and goes                                                                                    |
| `game/sim/spawn.ts`                            | New actors on their spawn points                                                                               |
| `game/RoundSequencer.ts`                       | Round phases and their lengths                                                                                 |
| `game/GameRunner.ts`                           | The real-time shell: loop, events, sound, measurements, pausing                                                |
| `game/GameRenderer.ts`                         | Draws a frame                                                                                                  |
| `game/render/walls.ts`                         | The maze's walls and door as pictures, plain and for the flash                                                 |
| `game/render/wallPlan.ts`                      | Which part of the walls' drawing goes where in any maze, and the small maze in that drawing                    |
| `game/render/actors.ts`                        | Draws Nibble, enemies, eyes, fruit and eaten points, from the skin's clips                                     |
| `game/render/skinDraw.ts`                      | Drawing clips in the game's canvas: art-pixel size, the frame from the game's counters, the colorblind variant |
| `game/render/text.ts`                          | `drawText`: a text in the game's letters, in any color, on whole level pixels                                  |
| `game/render/sprites.ts`                       | Actors drawn anywhere: the intro's and the intermissions'                                                      |
| `game/render/playerOverlay.ts`                 | The Learn overlays: targets (with the proximity alert) and enemy paths                                         |
| `game/render/draw.ts`                          | Drawing pieces shared with the debug overlay                                                                   |
| `game/intermissions/Intermission.ts`           | The base class every intermission extends: its length, the HUD rows it keeps, a placeholder screen             |
| `game/intermissions/FirstIntermission.ts`      | The intermission after level 2: its scene, as measured on footage                                              |
| `game/intermissions/SecondIntermission.ts`     | The one after level 5: Vex's flame catches on a thorn and tears                                                |
| `game/intermissions/ThirdIntermission.ts`      | The one after levels 9, 13 and 17: Vex comes back dragging its flame                                           |
| `game/intermissions/IntermissionController.ts` | Which intermission follows which level                                                                         |
| `game/cabinet/Cabinet.ts`                      | The layer above the game: the attract loop while nobody plays, start, back to the loop after a game over       |
| `game/cabinet/AttractScreen.ts`                | The base class of an attract-loop screen: its length and how it draws                                          |
| `game/cabinet/IntroScreen.ts`                  | The intro: the enemies' roll-call and the chase, on the clock measured on footage                              |
| `game/cabinet/StartScreen.ts`                  | The start screen (coin mode): PUSH START BUTTON, the bonus life, the keys to press                             |
| `game/cabinet/demo.json`                       | The demo game the attract loop plays: a replay (made by `vp run demo:record`)                                  |
| `game/debugOverlay.ts`                         | The debug overlay's layers                                                                                     |
| `game/arcadeHud.ts`                            | Scores, lives and fruit in the maze's blank rows                                                               |
| `game/enemyLooks.ts`                           | How each enemy looks this frame (colors, flashing, eyes)                                                       |
| `game/scorePopups.ts`                          | The floating points when fruit is eaten                                                                        |
| `game/accessibility.ts`                        | The colorblind-safe palette and reduced flashing                                                               |
| `game/constants.ts`                            | Tile size, rates, schedules, fruit, spawn points, colors                                                       |
| `game/levelTable.ts`                           | The per-level table (Table A.1)                                                                                |
| `game/speedMasks.ts`                           | The 16-frame speed patterns                                                                                    |
| `game/speedSource.ts`                          | Which speed applies to an actor this frame, and why                                                            |
| `game/enemyAiUtils.ts`                         | Enemy decisions: closest exit, tie order, no-up tiles, frightened turns                                        |
| `game/mazes.ts`                                | The mazes, as text maps with metadata                                                                          |
| `game/mazeTrack.ts`                            | Which maze a recording was played on, frame by frame, for rewind and replays                                   |
| `game/levels.ts`                               | Levels (the Studio's contract) read into mazes, with every reason one can't be played; a maze as a level       |
| `game/enemyHouse.ts`                           | The enemy house read from a maze (door, doorstep, seats, inside), with the rules it must follow                |
| `game/hudAnchors.ts`                           | Where the screen's texts and HUD go: one level entity type each, the arcade's places by default                |
| `game/drawLayers.ts`                           | What is drawn on which level layer, and the layers in the level's drawOrder                                    |
| `game/levelLibrary.ts`                         | The mazes to choose, the game's own first (`maze.ldtk`), and what is played when one can't be                  |
| `game/skinLibrary.ts`                          | The skins to choose, and showing the chosen one: its drawings and colors                                       |
| `game/studio.ts`                               | The game's end of the Studio's link: the level played, and its Play button                                     |
| `game/assetFolders.ts`                         | Reads `assets/sprites/`, `assets/levels/` and `skins/` at start-up, again when the Studio writes in dev        |
| `game/mazeAnalysis.ts`                         | Intersections, tunnel zones, the maze validator                                                                |
| `game/presets.ts`                              | The Arcade and Modern rules presets                                                                            |
| `game/settings.ts`                             | The default rules and settings                                                                                 |
| `game/gameState.ts`                            | The saved state: shape, hash, capture and restore                                                              |
| `game/simEvents.ts`                            | The sim event types                                                                                            |
| `game/sound/GameSound.ts`                      | The game's sound: what happens goes in, the player is told what to play                                        |
| `game/sound/soundTable.ts`                     | Which sound is for what, as data: events, siren, tunes, channels                                               |
| `game/sound/CuePlayer.ts`                      | The short sounds of events, taking turns where there are several                                               |
| `game/sound/SirenController.ts`                | Keeps the background siren the one the game wants                                                              |
| `game/sound/IntermissionTune.ts`               | Keeps an intermission's tune in step with its scene                                                            |
| `game/siren.ts`                                | Which siren plays                                                                                              |
| `game/replay.ts`                               | Recording, replays, `RULES_VERSION`                                                                            |
| `game/timeline.ts`                             | Rewind and scrubbing                                                                                           |
| `game/ReplayViewer.ts`                         | Watching a replay in the game                                                                                  |
| `game/replayShare.ts`                          | Replay links                                                                                                   |
| `game/measurements.ts`                         | Speed recording and tick rate                                                                                  |
| `game/latencyMeter.ts`                         | Input latency                                                                                                  |
| `game/practiceTools.ts`                        | Patterns and the first-death heatmap                                                                           |
| `game/practiceActions.ts`                      | The Practice tab's actions (each restarts the recording), and when the tab is blocked                          |

### hooks/

| File                         | Owns                                                                |
| :--------------------------- | :------------------------------------------------------------------ |
| `hooks/usePanels.ts`         | Which panel is open; panels hold the game and close on round events |
| `hooks/useGameOver.ts`       | Game over: the Restart panel's delay, the high score offer          |
| `hooks/useReplays.ts`        | Watching clips, links and downloads                                 |
| `hooks/useGameInput.ts`      | Wires the page to the input controller and its device adapters      |
| `hooks/useEngineSettings.ts` | Changing settings and re-rendering on them                          |
| `hooks/useGameEvent.ts`      | Subscribing a component to one UI event                             |

### input/

| File                       | Owns                                                                                       |
| :------------------------- | :----------------------------------------------------------------------------------------- |
| `input/actions.ts`         | The actions every device maps to, and how Options names them                               |
| `input/InputController.ts` | Commands, device adapters, and the controller that connects them to the game's handler     |
| `input/adapters.ts`        | The device adapters: keyboard, gamepads (only while one is connected), touch, screen D-pad |
| `input/GameCommands.ts`    | The game's command handler: what a command does now                                        |
| `input/keyboard.ts`        | Key bindings per action: defaults, binding, saving                                         |
| `input/gamepad.ts`         | Pad inputs (buttons, axes, hats), profiles, the steady reader, binding by pressing         |
| `input/controls.ts`        | The bindings in one place, saved per controller model; each player their own pad           |
| `input/menuFocus.ts`       | Moving through an open panel with directions, Confirm and Back                             |

### types/ and utils/

| File                   | Owns                                                                                         |
| :--------------------- | :------------------------------------------------------------------------------------------- |
| `types/index.ts`       | Shared types: directions, tiles, modes, settings, debug layers                               |
| `utils/preferences.ts` | Reading and writing preferences in local storage, safely                                     |
| `utils/skinChoice.ts`  | The skin to open the page with (its address, then the last choice), and keeping a new choice |

## tests/

See [Testing](./06-testing.md): `unit/`, `integration/`, `fidelity/`, `regression/`,
`golden/` (the replays, `scenarios.ts`, `coverage.ts`), `e2e/` (`app.tsx` and the browser
tests), and `helpers.ts`.

## docs/

| File                   | What it is                                             |
| :--------------------- | :----------------------------------------------------- |
| `docs/manual/`         | This manual, one file per chapter                      |
| `docs/plans/`          | Proposals for work not started yet (the attract mode)  |
| `docs/AGENT_DRIVER.md` | A pointer to [Agent driver and API](./08-agent-api.md) |
