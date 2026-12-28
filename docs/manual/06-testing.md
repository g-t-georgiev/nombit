# Testing and CI

Tests run with **Vitest**, through Vite+ (`vp test`), in two projects:

- **unit**: everything headless, in Node: the engine with no screen, clock or sound. Fast: the
  whole set takes a few seconds.
- **e2e**: the whole app in a real browser (headless Chromium, Vitest's browser mode).

Both are set up in `vite.config.ts` (`test.projects`).

## Commands

```bash
vp test                       # everything: unit, then e2e
vp run test:unit              # the headless tests only
vp run test:e2e               # the browser tests only (first time: vp exec playwright install chromium)
vp run test:regression        # core contracts and fixed bugs, under a second
vp test tests/unit/replay.test.ts          # one file
vp test -t "Elroy"                         # tests whose name matches
vp test --project unit --sequence.shuffle  # random order: catches tests that leak state
vp run golden:check           # do the golden replays still match this build?
vp run golden:update          # re-record them after an intended change
```

**On every commit** the pre-commit hook (`.vite-hooks/pre-commit`) formats and lints the staged
files, runs the golden check and the regression suite; the `commit-msg` hook checks the message
starts with its type (`feat`, `fix`, `docs(manual)`, ...: Conventional Commits). **On every push**
CI (`.github/workflows/ci.yml`) runs the Vite+ pins check, `vp check`, all tests, the golden check
and the build. A newer push to a branch replaces its older run, but on `dev` and `main` every commit
keeps its own.

## The suites

| Folder               | What it checks                                                                                                                                                                                                       |
| :------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/unit/`        | One module at a time: speed masks, the level table, targeting, the house, the PRNG, replays, rewind, the replay viewer, presets, the agent driver, measurements...                                                   |
| `tests/integration/` | Several systems together over many frames: frightened mode, deaths and game over, Elroy, the game loop and events, and the **soak** tests                                                                            |
| `tests/fidelity/`    | `dossier.test.ts`: one test per Dossier claim the game implements                                                                                                                                                    |
| `tests/regression/`  | `coreContracts.test.ts`: the contracts everything stands on (determinism, the saved state, speeds, targets, house rules, round flow). `fixedBugs.test.ts`: one test per bug fixed, named by date and what went wrong |
| `tests/golden/`      | The golden replays and their scenarios; played by `tests/integration/goldenReplays.test.ts`                                                                                                                          |
| `tests/e2e/`         | The app in Chromium: loading, keys and remapped keys, pausing, panels, the game-over rewind, the siren, options surviving a reload, replay links, goldens in the browser, the manual                                 |

Shared set-up is in `tests/helpers.ts`: `playing(level)` (a game in play, READY skipped),
`playingInvincible`, `live` (with the real-time shell), `faceVex`, `randomInput(seed, every)`
and `playHashes`.

## Sound recordings

`tests/fixtures/sounds/` holds what the game plays, note by note, in replays, a whole game, the
intermissions, and while sets and saved files change; `soundRecordings.test.ts` compares. After a
sound is changed on purpose, write them again with `vp test --project unit soundRecordings -u`
and look at what changed.

## Golden replays

A golden replay is a recorded game that must play back **hash for hash**. If any behavior
changes, the first checkpoint that differs fails the test, with its tick.

There are 8, each started from a set-up moment and then played with seeded random input so it
reliably reaches its subject:

| Golden                  | Covers                                            |
| :---------------------- | :------------------------------------------------ |
| `l1-random-play`        | A level 1 game with deaths                        |
| `l5-invincible`         | Level 5 speeds and timers, a long run             |
| `l2-eat-enemies`        | Energizers and eating enemies                     |
| `l17-energizer-no-blue` | Level 17: energizers that only reverse            |
| `l21-random-play`       | Level 21+ values                                  |
| `l3-fruit-eaten`        | Fruit, and a game over                            |
| `l1-clear-to-l2`        | A level clear and the next level                  |
| `l5-elroy-collisions`   | Elroy 2, deaths, Elroy resuming after Mope leaves |

Each scenario lists what it **covers** (`NIBBLE_DIED`, `ENEMY_EATEN`, `LEVEL_CLEARED`, `ELROY_2`,
...); the golden test plays it and checks the list ([coverage.ts](../../tests/golden/coverage.ts)),
so a golden can't quietly stop covering its subject.

**Adding one:** add a scenario to [scenarios.ts](../../tests/golden/scenarios.ts) (a set-up, an
input function, a length, its `covers` list), run `vp run golden:update`, and commit the new
JSON file.

**When one fails:** if you changed the game on purpose, run `vp run golden:update` and commit the
new files. If you didn't, the message names the first tick that
differs: load the golden with the agent driver (`loadReplay(replay, tick)`) to look at that
frame. See [Replays and rewind](./05-replays-and-rewind.md); to show that a refactor which
changes every hash still plays the same, compare play traces
([Proving a refactor changes nothing](./05-replays-and-rewind.md#proving-a-refactor-changes-nothing)).

## Soak tests and invariants

The soak tests (`tests/integration/enemySoak.test.ts`, `fruitSoak.test.ts`) play tens of
thousands of frames with random input and check, every frame, that enemies never stand in a wall,
never get stuck, only reverse at tile boundaries, that eaten eyes head for the door and Elroy
chases during scatter, and that no runtime invariant fails.

**Runtime invariants** ([rules.ts](../../src/diagnostics/rules.ts)) are states that must never
happen: actors sharing a tile without a collision, Nibble outside the maze, eyes off the door's
line, an eating stall out of range. They run in the soak tests, and live in dev builds (see
[Debugging and tools](./07-debugging-tools.md)). Behavior is tested by tests, not by these.

## The regression workflow

Every bug fix comes with a test in `tests/regression/fixedBugs.test.ts` that fails without the
fix. Check it by undoing the fix once: exactly that test should fail. Bugs that need the UI get
an e2e test instead (for example, the Restart panel opening during a watched replay).

## Writing a test

Most tests drive the engine through the [agent driver](./08-agent-api.md) and a **scenario**:

```ts
import { describe, expect, it } from "vite-plus/test";
import { playing } from "../helpers";

describe("Loom", () => {
  it("aims 4 tiles ahead of Nibble", () => {
    const agent = playing(1);
    agent.scenario({
      waveIndex: 1, // a chase wave
      nibble: { col: 6, row: 26, dir: "LEFT" },
      enemies: { LOOM: { col: 21, row: 26, location: "ACTIVE" } },
    });
    agent.step(1);
    expect(agent.engine.enemies.LOOM.target).toEqual({ col: 2, row: 26 });
  });
});
```

- `agent.step(n)` runs frames and returns what happened; `agent.runUntil(cond)` runs until a
  condition holds.
- A scenario can place actors, set the level, phase, dots left, wave and frightened time.
- Tests run in shared workers (`isolate: false`, for speed): a test that adds listeners to the
  shared event bus must remove them.

### An e2e test

Browser tests mount the real app and drive it with real input:

```tsx
import { page, userEvent } from "vite-plus/test/browser/context";
import { playingApp } from "./app";

it("Space pauses", async () => {
  const agent = await playingApp(); // the app in the page, READY skipped
  await userEvent.keyboard(" ");
  expect(agent.view().pausedBy).toEqual(["user"]);
  await page.getByRole("button", { name: /Options/ }).click();
});
```

The helpers are in `tests/e2e/app.tsx`: `mountApp`, `unmountApp` (a reload is an unmount and a
mount; storage stays), `freshBrowser`, `playingApp`, `framesOver`. The game runs in real time
there, so wait with `expect.poll(...)` rather than fixed sleeps.

## Keeping the manual true

`tests/unit/manual.test.ts` checks this manual like code: every link between chapters and every
section anchor exists, every repository file it links to exists, and every `src/` file appears
in the [files reference](./10-files-and-scripts.md).

## Branches

`dev` is the default branch and holds the latest work; `main` holds the stable version.

```text
 feat/... fix/... chore/... ──PR, squashed──▶ dev ──PR, merge commit──▶ main ──Sync dev──▶ dev
```

- A change starts on a branch from `dev`, named `type/short-desc` with
  a commit type (`feat/`, `fix/`, `docs/`, `chore/`...), and comes back by pull request. It becomes one commit on `dev`, with the
  pull request's title as its message, so the title follows Conventional Commits.
- When `dev` is good to keep, a pull request takes it into `main` with a merge commit.
- Two rulesets on GitHub keep it that way. Both branches take changes only by pull request (with
  every review conversation resolved), and can't be deleted or have their history rewritten:

  | Ruleset        | Branch | Merge method | May push directly |
  | :------------- | :----- | :----------- | :---------------- |
  | `protect-dev`  | `dev`  | squash       | deploy keys       |
  | `protect-main` | `main` | merge commit | deploy keys       |

The rules for branches, commits and reviews are in [AGENTS.md](../../AGENTS.md) and in the skills
for coding agents (`.claude/skills/`, `.agents/skills/`). `CLAUDE.md` has a copy of
these rules, because Claude Code reads AGENTS.md by itself only while there is no `CLAUDE.md`:
change both together.

## Keeping dev in step with main

Work goes into `dev`, and `dev` goes into `main` by pull request. Merging one leaves a merge
commit on `main` that `dev` doesn't have, so the **Sync dev** workflow
([sync-dev.yml](../../.github/workflows/sync-dev.yml)) brings `dev` up to `main` right after (a
fast-forward, or a merge if `dev` moved on meanwhile). It runs by hand too (Actions → Sync dev →
Run workflow).

**The deploy key.** Only deploy keys may push to the protected `dev` (a repository owned by a
personal account can't let the workflow's own token past a ruleset), so the workflow pushes with
one. To set it up, from Git Bash with the GitHub CLI (the private key goes straight into the secrets
and is then deleted):

```sh
ssh-keygen -t ed25519 -N "" -C "sync-dev workflow" -f sync-dev-key
gh repo deploy-key add sync-dev-key.pub --allow-write --title "sync-dev workflow"
gh secret set SYNC_DEV_DEPLOY_KEY < sync-dev-key
gh secret set SYNC_DEV_DEPLOY_KEY --app dependabot < sync-dev-key
rm sync-dev-key sync-dev-key.pub
```

The rulesets would let that key push to `main` too; no workflow does. `main` changes only by your
own pull-request merges.

## Dependency updates

### What Dependabot does here

[Dependabot](https://docs.github.com/en/code-security/dependabot) keeps the packages and the
GitHub Actions current: once a week it opens a pull request into `dev` for each update. Each one
is small and points at its package, so when something breaks you know what did it; CI checks it
like any other pull request. Nothing is merged without you.

### The setup

[dependabot.yml](../../.github/dependabot.yml) sets it up, for two kinds of updates:

| Setting        | bun packages (`package.json`, `bun.lock`)                          | GitHub Actions (the `uses:` versions) |
| :------------- | :----------------------------------------------------------------- | :------------------------------------ |
| When           | Mondays, weekly                                                    | Mondays, weekly                       |
| Into           | `dev`                                                              | `dev`                                 |
| Open at once   | up to 5 pull requests                                              | up to 5                               |
| Grouped        | React with its types; Tailwind and its plugin                      | none                                  |
| Left out       | `vite` and `@vitest/browser-playwright`: they follow Vite+ (below) | none                                  |
| Commit message | `chore(deps): ...`, or `chore(deps-dev): ...` for a dev dependency | `chore(deps): ...`                    |
| Branch         | `dependabot/bun/dev/<package>-<version>`                           | `dependabot/github_actions/dev/...`   |

- **Grouped packages** must move together (a version of one only works with the same version of
  the other), so they come in one pull request.
- **No Pages preview:** [pages.yml](../../.github/workflows/pages.yml) skips `dependabot/**`
  branches (its runs can't write to the site anyway).

### Where it fits

```text
 Dependabot ──PR──▶ dependabot/bun/dev/... ──Dependabot sync──▶ CI ──merge──▶ dev ──PR──▶ main
```

1. Dependabot opens the pull request into `dev`.
2. For a bun update, the **Dependabot sync** workflow fixes what Dependabot can't (below) and
   pushes it to the pull request.
3. CI runs: the pins, `vp check`, all the tests, the golden check, the build.
4. You review it and merge it into `dev`.
5. It goes to `main` with the next pull request from `dev`.

### What Dependabot can't do: the Vite+ pins

Vite+ ships its own Vite core and Vitest, and two of our pins must follow it:

| Pin in `package.json`        | Must be                                                             | Dependabot, left to itself     |
| :--------------------------- | :------------------------------------------------------------------ | :----------------------------- |
| `vite`                       | the alias Vite+ itself uses, `npm:@voidzero-dev/vite-plus-core@...` | doesn't update an `npm:` alias |
| `@vitest/browser-playwright` | the Vitest version Vite+ ships                                      | moves it to the newest Vitest  |

Out of step, the tests warn about mixed Vitest versions and can misbehave. So Dependabot is told
to leave both alone (`ignore` in dependabot.yml) and proposes Vite+ alone; `deps:sync` then sets
the two from the new Vite+. (Before that, it proposed the runner by itself, one Vitest version
ahead of Vite+'s, and the sync could only pin it back: a pull request that changed nothing.)

Two commands fix and check it ([syncDeps.ts](../../scripts/syncDeps.ts)):

| Command             | What it does                                                                           |
| :------------------ | :------------------------------------------------------------------------------------- |
| `vp run deps:sync`  | Sets both pins from the installed Vite+, reinstalls (updating `bun.lock`)              |
| `vp run deps:check` | Fails if a pin doesn't match the installed Vite+, saying what to run (CI's first step) |

**On Dependabot's pull requests it happens by itself:**
[dependabot-sync.yml](../../.github/workflows/dependabot-sync.yml) runs on each of its bun pull
requests, runs `vp run deps:sync`, and if anything changed, commits it to the pull request as
`chore(deps-dev): keep the Vite+ pins in step`. It runs only for
Dependabot's own pushes, so its commit doesn't start it again. **When you update Vite+ yourself**
(`vp update vite-plus`, or by hand), run `vp run deps:sync` before you commit.

### The secret it needs

Workflows that Dependabot starts can't read the repository's Actions secrets, only the separate
Dependabot secrets. And a push made with the workflow's own token starts no new workflow runs, so
CI would never check the synced commit. So the sync workflow pushes with the same deploy key as
Sync dev (see [Keeping dev in step with main](#keeping-dev-in-step-with-main)), saved twice
under the same name:

| Where                                             | Name                  | Used by         |
| :------------------------------------------------ | :-------------------- | :-------------- |
| Settings → Secrets and variables → **Actions**    | `SYNC_DEV_DEPLOY_KEY` | Sync dev        |
| Settings → Secrets and variables → **Dependabot** | `SYNC_DEV_DEPLOY_KEY` | Dependabot sync |

Both hold the same private key; the commands above save it in both.
Without the Dependabot one, the sync still pushes with the workflow's own token, but CI doesn't
run on that commit: close and reopen the pull request to run it.

### Working with its pull requests

- **Review:** read the release notes Dependabot puts in the description, above all for a major
  version (the first number goes up, as `@types/node` 22 → 26 did). Wait for CI.
- **Merge** by squashing, as other pull requests into `dev`. Dependabot deletes its branch
  afterwards.
- **Several at once:** most touch `bun.lock`, so merging one puts the others in conflict.
  Dependabot rebases its own pull requests by itself, but not one that has anyone else's commit,
  and that includes the sync workflow's. For one of those, comment `@dependabot recreate` on it:
  it starts over from the current `dev`, and the sync runs again. (`@dependabot rebase` works only
  while the pull request has Dependabot's commits alone.)
- **`bun.lock` noise:** Dependabot's bun writes the lockfile without the `libc` fields that ours
  (bun 1.4.5, in `packageManager`) writes, so its pull requests change those lines too. It's
  harmless: the next `vp install` on your machine writes them back.
- **Fixing one by hand:** check its branch out, `vp install`, change what's needed, run
  `vp run deps:sync`, commit and push. Dependabot then leaves that pull request to you.
- **Not now:** comment `@dependabot ignore this major version` (or `ignore this minor version`, or
  `ignore this dependency`) and it closes the pull request and won't propose that again;
  `@dependabot unignore` undoes it. Or just close it: a later run proposes a newer version.

### When CI fails on one

| CI says                                      | Why, and what to do                                                                                                   |
| :------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------- |
| "These pins don't match the installed Vite+" | The sync didn't run, or failed: see its run under Actions → Dependabot sync. Or run `vp run deps:sync` on the branch. |
| No CI run on the sync's commit               | No `SYNC_DEV_DEPLOY_KEY` Dependabot secret: add it (above), then close and reopen the pull request.                   |
| The tests, the types or the build            | A real change in the package. Read its release notes; fix it on the branch, or ignore that version for now.           |

## The live site and branch builds

Every branch is built and published on GitHub Pages, each at its own address, on every push:

| Address                                                                 | What                                                      |
| :---------------------------------------------------------------------- | :-------------------------------------------------------- |
| [g-t-georgiev.github.io/nombit](https://g-t-georgiev.github.io/nombit/) | the list of builds: every branch, with its last commit    |
| `g-t-georgiev.github.io/nombit/<branch>/`                               | that branch's build: `/nombit/main/`, `/nombit/dev/`, ... |

- The front page lists `main` first, then the other branches, the latest commit first.
  Each entry shows the branch's last commit (its message, its date and a link to it on GitHub) and
  a link to the branch's source. Click a branch to load its build.
- A branch's name becomes its folder: lowercase, with anything but letters, digits, dots and
  dashes turned into a dash (`refactor/pass-2` → `/nombit/refactor-pass-2/`).
- Every build shows its branch in the footer ("build: dev").
- Every run builds every branch and publishes the whole site, so nothing is stored between runs.
  Deleting a branch starts a run too, and its build is gone from the site.
- Runs go one at a time, and the others wait their turn (`queue: max`, up to 100): none is
  cancelled when several pushes come close together.
- A branch that doesn't build is listed as "build failed"; the others are published as usual.
- The old address of the list, `/nombit/branches/`, sends the browser on to the front page.
- GitHub names a deployment after a commit, and a second one of the same commit can report success
  without going live. `main` and `dev` often share a commit (right after a sync), so each run makes
  a commit of its own for the name; it is on no branch and changes nothing.
- If a run fails, re-run it, or let it be: the next one publishes every branch anyway.

The site's address follows the repository's name (`/nombit/`); renaming the repository moves it.
The workflow is [pages.yml](../../.github/workflows/pages.yml); the site's layout and its front
page come from [pagesSite.ts](../../scripts/pagesSite.ts). It needs Settings → Pages → Source
"GitHub Actions", and Settings → Environments → github-pages → Deployment branches "No
restriction", so that any branch may publish its build.
