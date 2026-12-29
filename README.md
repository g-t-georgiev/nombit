# Nombit

A maze chase that plays like a 1980 arcade machine, and a workbench for studying how it does
that. The mechanics follow the _Dossier_ and other published analyses, rule by rule, in the
arcade's own units (8-pixel tiles, whole pixels, one step per arcade frame at 60.606 Hz). What no
published source gives (round timing, the enemy house's details, the energizers, the sirens) was
measured on recordings of the original game. Built with TypeScript, React and the Canvas 2D API
on a deterministic simulation.

You steer **Nibble** through the maze, chased by **Vex**, **Loom**, **Drift** and **Mope**.
**Play it:** [g-t-georgiev.github.io/nombit](https://g-t-georgiev.github.io/nombit/) lists a
build for every branch, with its last commit; pick one to play it (`main` is at
[`/nombit/main/`](https://g-t-georgiev.github.io/nombit/main/)).

## The manual

Everything is documented in the **manual**: in the game (**📖 Manual** in the top bar, or a link
such as `#docs/arcade-rules`), and as Markdown in [`docs/manual/`](docs/manual/).

| Chapter                                                                 | For                                                                           |
| :---------------------------------------------------------------------- | :---------------------------------------------------------------------------- |
| [Introduction](docs/manual/01-introduction.md)                          | What the game is, quick start                                                 |
| [Playing](docs/manual/02-playing.md)                                    | Controls, remapping, touch and gamepads, options, devices                     |
| [The arcade rules](docs/manual/03-arcade-rules.md)                      | How the arcade game works, each rule with its source or marked as an estimate |
| [Architecture](docs/manual/04-architecture.md)                          | The deterministic engine, the real-time shell, the game loop, events          |
| [Replays and rewind](docs/manual/05-replays-and-rewind.md)              | Recording, rewind, replay files and links, proving a refactor changes nothing |
| [Testing and CI](docs/manual/06-testing.md)                             | The suites, golden replays, writing tests, CI, dependencies, the live site    |
| [Debugging and tools](docs/manual/07-debugging-tools.md)                | The Lab, the debug overlay, measurements, hunting a bug                       |
| [Agent driver and API](docs/manual/08-agent-api.md)                     | `window.gameAgent`, headless use, integrating other tools                     |
| [Measuring from the browser console](docs/manual/09-console-recipes.md) | Copy-paste recipes                                                            |
| [Files and scripts](docs/manual/10-files-and-scripts.md)                | Every file and script, checked by a test                                      |

## Running it

The project uses [Vite+](https://viteplus.dev/guide/) (the `vp` command; it brings Node and the
package manager).

```bash
vp install           # dependencies (after every pull)
vp dev --port=3000   # the dev server: debug overlay, agent driver and diagnostics are on
vp build             # the production build in dist/
```

## Checking it

```bash
vp check               # format, lint, type check (also `vp run check`)
vp test                # every test: the headless suites, then the browser tests
vp run test:unit       # the headless suites only (a few seconds)
vp run test:e2e        # the app in Chromium (first time: vp exec playwright install chromium)
vp run test:regression # core contracts and fixed bugs (under a second)
vp run golden:check    # do the golden replays still play back exactly?
vp run golden:update   # re-record them after an intended change
vp run deps:sync       # after a Vite+ update: match its pins (vite core, browser runner)
```

Every commit runs the format and lint, the golden check and the regression suite (the
pre-commit hook), and its message must follow Conventional Commits (the commit-msg hook). Every
push runs all checks, every test and the build ([CI](.github/workflows/ci.yml)).

Work happens on `dev` (the default branch) through pull requests, and `main` holds the stable
version: see [Branches](docs/manual/06-testing.md#branches).

On GitHub, Actions also:

- **build every branch** into the live site, at `/nombit/<branch>/` (`main` too), with the list
  of builds at the site's front page, and remove a branch's build when the branch is deleted
  ([pages.yml](.github/workflows/pages.yml));
- **keep `dev` in step with `main`** after each merge into `main`
  ([sync-dev.yml](.github/workflows/sync-dev.yml));
- **propose dependency updates**, one pull request per package into `dev`, weekly
  ([dependabot.yml](.github/dependabot.yml)), with the pins that follow Vite+ kept in step on
  each one ([dependabot-sync.yml](.github/workflows/dependabot-sync.yml)).

The details are in [Testing and CI](docs/manual/06-testing.md).

## Features

- **Arcade-accurate play:** speed patterns, cornering, look-ahead enemy decisions, the four
  personalities and the "up" overflow quirk, scatter/chase waves, frightened mode with the
  arcade's random-number scheme, Cruise Elroy, the enemy house counters, the per-level table.
  See [The arcade rules](docs/manual/03-arcade-rules.md).
- **Options:** the rules preset, Arcade (the original, quirks included) or Modern (no overflow,
  60 Hz); remappable keys and an optional joystick feel; touch swipes, an on-screen D-pad,
  gamepads; reduced flashing, colorblind-safe colors; coin mode.
- **Skins:** other drawings, sounds, colors and mazes for the same game, chosen in Options or by the
  address (`?skin=moss`); each is a folder with only what is different in it.
- **The Lab:** an enemy AI explainer with the target and path overlays (Learn), rewind, slow
  motion, routes and a death heatmap (Practice), and every debugging and measuring tool (Debug).
- **Replays:** a rolling recording of the last two minutes, exact rewind, clips to watch in the
  game, download or share as a link.
- **The agent driver:** script, inspect and test the game frame by frame, in the browser console
  or headless.

## Project layout

```
src/            the game: engine (game/), controllers, actors (core/), UI (components/, hooks/),
                sound, the agent driver, diagnostics, the manual page (docs/)
tests/          unit, integration, fidelity, regression, golden replay and e2e (browser) tests
scripts/        golden replays (update, check, trace), the attract demo, the Vite+ pins,
                the commit message check, the branch builds' site
docs/
assets/         what the game reads: the packed sheets, the maze, the sounds
workFiles/      what they are made from: the drawings
skins/          the skins, each with the same two folders
public/         the icon
.github/        CI, the branch builds (GitHub Pages), keeping dev in step with main, Dependabot
```

Every file is described in [Files and scripts](docs/manual/10-files-and-scripts.md).

## Credits

- The mechanics studied here are those of Namco's 1980 arcade game Pac-Man, a trademark of
  Bandai Namco. This is a fan-made study of the game's published mechanics, with its own name
  and look; it contains no code or data from the original ROMs.
- The main source is _The Pac-Man Dossier_ by Jamey Pittman; frightened-enemy randomness after
  _Retro Game Mechanics Explained_.

## License

Nombit is made by **Georgi Toni Georgiev** ([g-t-georgiev](https://github.com/g-t-georgiev)) and
is free to use, change and share under the [MIT License](LICENSE), in commercial work too. Its one
condition is the credit: keep the copyright notice and the license text with your copy. A line like
this in your own credits does it:

> Based on [Nombit](https://github.com/g-t-georgiev/nombit) by Georgi Toni Georgiev, MIT License.

The license covers everything in this repository that is the project's own: the code, the
drawings, the letters and the tunes. It gives no rights to Bandai Namco's names and trademarks.
