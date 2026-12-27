# Replays and rewind

Because the simulation is deterministic (see [Architecture](./04-architecture.md)), a game can be
stored as **where it started and what the player pressed**. Play those inputs from that start
and the game happens again, frame for frame. Rewind, replays, share links and the golden tests
are all built on that.

## The rolling recording

While you play, the engine records continuously ([replay.ts](../../src/game/replay.ts),
`ReplayLog`):

- a **keyframe** (the full saved state) every second, the last 121 of them: about two minutes;
- every **input**, with the frame it applies to;
- a **state hash** every second.

It costs little: one small JSON state per second, and an entry per key press. A new game or a
Restart Level starts a new recording.

## Rewind and scrubbing

The Lab's **Practice** tab can go back in time:

- **⏪ 2 s / 5 s / 10 s** buttons, or **R** while the Lab is open, step back from the frame shown.
- The **scrub bar** shows any recorded frame.
- **Resume from here** (or closing the Lab) plays on from the frame shown. What came after it is
  dropped, and the recording continues from there.

How it rebuilds a frame exactly ([timeline.ts](../../src/game/timeline.ts) and
`showRecordedFrame` in the engine): load the keyframe at or before it, then re-run the recorded
inputs up to that frame, silently (no sounds, no events).

**After a game over**, R on the Restart panel goes to about 2 seconds before the death, past the
death animation, and holds there until you press Space.

## Replays

A **replay** is a JSON file:

```json
{
  "format": "game-replay",
  "settings": {
    "emulateRomQuirks": true,
    "invincible": false,
    "turbo": false,
    "turboSpeedMultiplier": 1.6
  },
  "start": { "...": "the full saved state of the first frame" },
  "inputs": [
    [132, "UP"],
    [190, "LEFT"]
  ],
  "checkpoints": [
    [60, 2832641934],
    [120, 1650928170]
  ],
  "endTick": 1200
}
```

| Field         | Meaning                                                                                                                                                 |
| :------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `settings`    | The rules it was played with (the engine's `rules`; the name stays for the format)                                                                      |
| `start`       | The saved state it starts from (`GameState`)                                                                                                            |
| `inputs`      | `[tick, direction]`: the direction is applied just before that frame runs                                                                               |
| `maze`        | The maze it starts on (`id` and the maze), only when unlike the built-in one                                                                            |
| `laterMazes`  | The mazes of later levels, when another was chosen or saved meanwhile: `tick` (the frame that started the level), `id`, `data` (null: the built-in one) |
| `checkpoints` | `[tick, hash]`: the state hash after that frame, every second and at the end                                                                            |
| `endTick`     | The last frame                                                                                                                                          |

**Playing one back** (`playReplay`) loads `start`, applies the inputs on their frames, and
compares every checkpoint. The result says whether every hash matched, and if not, the first
checkpoint that didn't (`divergedAt`) and the last that did. The divergence is somewhere in
between.

### In the game: watching, sharing, downloading

Lab → Practice → **Clip: last 20 s**:

- **🎬 Watch** plays the clip inside the game, like a video: play/pause (Space), speed, a scrub
  bar, and Escape to leave. The live game is put back exactly as it was when you leave. If a
  frame's hash doesn't match the recording (a clip from another build), the bar says from which
  frame on. Replays carry no version: a clip from another build simply plays, and the hashes show
  where it stops matching.
- **🔗 Copy link** copies a link with the clip in it (`#replay=...`): the replay compressed and
  encoded in the URL's fragment, which never reaches a server. Opening the link opens the viewer.
  Code: [replayShare.ts](../../src/game/replayShare.ts).
- **💾 Download** saves it as a `.json` file, to attach to a bug report.

The agent driver does the same from the console or tests, and can verify a replay or load it
into the live game: see [Agent driver and API](./08-agent-api.md).

## Proving a refactor changes nothing

When the saved state's format changes, every hash changes too, even if the game plays the same.
`vp run golden:trace` records what a player would see every second (phase, score, lives, dots,
every actor's tile, direction and mode) for every golden, and compares two runs:

```bash
vp run golden:trace -- before.json
# ...make the change, then: vp run golden:update
vp run golden:trace -- after.json --compare before.json
```

Identical traces mean the change didn't alter the game.
