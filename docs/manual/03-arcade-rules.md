# The arcade rules

This chapter is our own dossier: how the arcade game works, rule by rule, as this game
plays it. Each rule names its **source**, says it was **seen on footage** of the original, or
says it is an **estimate**, and points to the code that implements it.

The main source is the _Dossier_ by Jamey Pittman ("Dossier" below; "Table A.1" is its
per-level table). The frightened enemies' random numbers follow _Retro Game Mechanics Explained_.
Where no published source gives a value, it was measured on recordings of the original game
running in MAME: round timing, the enemy house, the
energizers, the sirens. No code or data from the original ROMs is used.

## Units: tiles, pixels and frames

- **The maze** is 28 × 36 tiles of 8 × 8 pixels (the screen is 224 × 288). The playfield is rows
  3 to 33; the rows above and below hold the scores, lives and fruit.
- **Positions** are whole arcade pixels. The canvas draws each one as 2 × 2 screen pixels.
- **One simulation step is one arcade frame.** The real machine runs at 60.606 frames per second
  (Dossier, Appendix C); so does this game with the Arcade preset (60 even with Modern).
- **Timers count frames.** The Dossier's seconds are treated as 60 frames each, so "1/60 s" is
  one frame. The machine's fixed 60.606 Hz video refresh was its only steady clock, so its timers
  almost certainly count frames and the Dossier's seconds are rounded from them; no source says
  so outright (see [Estimates](#estimates-and-open-questions)).
- **Which tile an actor is in** depends only on its center point (Dossier, "What Tile Am I In?").
  Sprites are 16 × 16 pixels, two tiles across, so they overlap the walls beside a corridor; that
  is only drawing.

Code: `TILE_SIZE`, `ARCADE_REFRESH_HZ` and `SIM_FPS` in
[constants.ts](../../src/game/constants.ts).

## Speed

All speeds are percentages of the top speed, **100% = 1.25 pixels per frame** (75.76 px/s at
60.606 Hz; Dossier, Table A.1).

An actor can only move whole pixels, so each speed is a **16-frame step pattern**: a 16-bit mask
of which frames move one pixel, and a second mask for frames that move two. 5% is exactly one
pixel per 16 frames, so 80% is one pixel on every frame, 100% adds a second pixel on four frames
of the sixteen, and 40% moves on every other frame. Every pixel of a two-pixel frame runs the
full movement logic (tile entry, decisions, tunnels, collisions), so nothing can skip a tile.

The masks are indexed by the frame count of the current life (`lifeFrame`), which restarts at
every life and level.

> The **totals** (pixels per 16 frames) follow from the Dossier's scale. The **bit layouts**
> (which frames move) are placeholders, evenly spread, until a verified source gives the real
> ones. Code: [speedMasks.ts](../../src/game/speedMasks.ts).

### Speeds per level (Dossier, Table A.1)

| Levels | Nibble | Nibble frightened | Enemy | Enemy in tunnel | Enemy frightened | Elroy 1 | Elroy 2 |
| :----- | -----: | ----------------: | ----: | --------------: | ---------------: | ------: | ------: |
| 1      |    80% |               90% |   75% |             40% |              50% |     80% |     85% |
| 2-4    |    90% |               95% |   85% |             45% |              55% |     90% |     95% |
| 5-20   |   100% |              100% |   95% |             50% |              60% |    100% |    105% |
| 21+    |    90% |              100% |   95% |             50% |              60% |    100% |    105% |

- **Eating slows Nibble down**: it stops for 1 frame after each dot and 3 frames after an
  energizer (Dossier). That is why a corridor full of dots takes longer than an empty one.
- **Tunnels.** Enemies slow to the tunnel speed in a tunnel row within 6 tiles of either edge;
  Nibble doesn't.
- **Eyes** (an eaten enemy going home) move 2 pixels every frame (seen on footage of the original).
- **Inside the enemy house** enemies move at 40%, about half a pixel a frame (measured on footage
  of the original).
- **Turbo** (an option, not an arcade rule) multiplies everyone's steps by 1.6.

## Cornering

Nibble can **cut corners**; enemies can't (Dossier, "Cornering").

When you ask for a turn, Nibble may start it while it is still up to 3 pixels before the turn's
center, or up to 4 pixels past it (for an approach from the right or from below: 4 before, 3
past). While it cuts the corner it moves diagonally: one step along its old direction and one
along the new, so a turn taken early gains ground on an enemy that has to reach the center first.

A direction you press is **buffered**: Nibble takes it at the next point where it is possible.
With the **joystick feel** option, letting go of the key forgets a buffered turn it hasn't
reached yet.

Code: `CORNER_WINDOW_LOW` / `CORNER_WINDOW_HIGH` in [constants.ts](../../src/game/constants.ts),
[MovementController.ts](../../src/controllers/MovementController.ts).

## How an enemy chooses its way

Enemies don't search for paths. They look **one tile ahead** (Dossier, "Looking Ahead"):

1. When an enemy **enters a tile**, it decides which way it will turn at the **next** tile.
2. Of the exits there, except going back, it picks the one whose tile is **closest to its
   target**, measured in a straight line.
3. **Ties** go in the order **up, left, down, right**.
4. It makes that turn when it reaches the next tile's center.

So an enemy never turns around by itself; only a **reversal** (below) does that.

- **No-up tiles.** In four tiles an enemy may not choose to turn up: the two tiles left and right
  of the enemy house door above it (12,14 and 15,14) and the two above Nibble's start (12,26
  and 15,26). Frightened enemies ignore this. Code: `specialNoUpTiles` in
  [mazes.ts](../../src/game/mazes.ts).
- **Tunnels.** Moving off one side brings an actor in on the other side, on the same row.

Code: [enemyAiUtils.ts](../../src/game/enemyAiUtils.ts),
[EnemyAiController.ts](../../src/controllers/EnemyAiController.ts).

## Targets: the four personalities

Every enemy has a **target tile**; how it picks that tile is its personality (Dossier, "Meet The Ghosts").

| Enemy                      | Chase target                                                              | Scatter corner |
| :------------------------- | :------------------------------------------------------------------------ | :------------- |
| Vex (crimson, the hunter)  | Nibble's tile                                                             | top right      |
| Loom (magenta, the weaver) | 4 tiles ahead of Nibble                                                   | top left       |
| Drift (cyan, the rover)    | Take the tile 2 ahead of Nibble; draw a line from Vex to it and double it | bottom right   |
| Mope (amber, the sulker)   | Nibble's tile while 8 or more tiles away; closer than that, his corner    | bottom left    |

The Dossier and other sources call them by the arcade's names: Vex plays the part of Blinky, Loom
of Pinky, Drift of Inky and Mope of Clyde.

The scatter corners are tiles outside the maze (25,0), (2,0), (27,35) and (0,35), so a
scattering enemy circles the block near its corner.

### The overflow quirk

When Nibble faces **up**, the arcade's code also shifts the "ahead" point by the same number of
tiles to the **left**: Loom aims 4 up and 4 left, and Drift's pivot is 2 up and 2 left (Dossier;
caused by an overflow in the original code). The **Arcade** preset keeps this; **Modern**
doesn't. Code: `emulateRomQuirks` in [settings.ts](../../src/game/settings.ts).

## Scatter and chase

Enemies alternate between **scatter** (go to their corners) and **chase** (use their targets) on
a fixed schedule per level (Dossier, "Scatter, Chase, Repeat"):

| Wave      | Level 1 | Levels 2-4 | Levels 5+ |
| :-------- | ------: | ---------: | --------: |
| Scatter 1 |     7 s |        7 s |       5 s |
| Chase 1   |    20 s |       20 s |      20 s |
| Scatter 2 |     7 s |        7 s |       5 s |
| Chase 2   |    20 s |       20 s |      20 s |
| Scatter 3 |     5 s |        5 s |       5 s |
| Chase 3   |    20 s |     1033 s |    1037 s |
| Scatter 4 |     5 s |    1 frame |   1 frame |
| Chase 4   | forever |    forever |   forever |

- The schedule restarts at every life and level.
- The schedule's clock **pauses during frightened time**.
- **Reversals.** Every switch between scatter and chase, and the start of frightened mode, makes
  every enemy outside the house reverse. An enemy obeys it when it enters its next tile. Leaving
  frightened mode does **not** reverse them. An enemy inside the house when a reversal comes keeps
  it and turns around once it is out.

Code: the schedules in [constants.ts](../../src/game/constants.ts),
[TimerController.ts](../../src/controllers/TimerController.ts).

## Frightened mode

The energizers blink: 10 frames on, 10 off, through play and deaths alike; they stay on, without
blinking, through PLAYER ONE and READY (seen on footage of the original). An energizer turns the
enemies blue (Dossier, "Frightened Mode"):

- Every enemy that isn't already eyes becomes frightened (inside the house too) and reverses.
- Frightened enemies have **no target**. At each tile they pick a direction from a random-number
  generator; if that way is blocked, they try the next one clockwise (up, right, down, left).
- They move at the frightened speed, and Nibble at its frightened speed.
- The time (Table A.1) runs from 6 s on level 1 down to 1 s, and is 0 on level 17 and from 19
  on: there an energizer only reverses the enemies. Near the end the enemies flash white a number
  of times (5 or 3 by level), 14 frames white, 14 blue (the rhythm seen on footage).
- **Points** for eating enemies double within one energizer: 200, 400, 800, 1,600. The next
  energizer starts again at 200. The game pauses for 1 second with the points shown where the
  enemy was; other eyes keep moving during that pause.

### The random numbers

The arcade picks frightened turns from a 13-bit counter that steps as `index × 5 + 1` (all 8,192
values before it repeats) and reads a byte of its own program at that address. That counter is
reset at every level start and after every death, so the same play gives the same frightened
turns. This game reproduces the counter exactly; since it has no ROM to read, it uses a table of
direction codes with the arcade's measured share of each direction (up 16.3%, left 29.9%, right
and down the rest), so frightened enemies have the arcade's tendencies, not its exact sequences.

Code: [PRNG.ts](../../src/core/PRNG.ts).

## Cruise Elroy

Vex speeds up as the maze empties (Dossier, "Cruise Elroy"):

- **Elroy 1** when the dots left reach a level's number (20 on level 1, then 30, 40, 50, 60, 80,
  100 and 120 by level 19), **Elroy 2** at half that.
- In both stages it **keeps chasing Nibble during scatter waves** (it still reverses).
- After Nibble dies, Elroy is **suspended** until Mope starts to leave the house.

Code: `getElroyStage` in [EnemyAiController.ts](../../src/controllers/EnemyAiController.ts).

## The enemy house

Vex starts outside; Loom, Drift and Mope wait inside and leave by these rules (Dossier,
"Home Sweet Home"):

1. **Personal dot counters.** Only the first enemy waiting in the order **Loom, Drift, Mope**
   counts the dots Nibble eats. When its count reaches its limit it leaves, and the next one's
   count takes over. Limits: level 1 Loom 0, Drift 30, Mope 60; level 2 0, 0, 50; from level 3
   all 0. They reset only at a new level.
2. **The global dot counter.** After a death, the personal counters stop (they aren't reset) and
   one shared counter starts: Loom leaves at 7 dots, Drift at 17. At 32 it doesn't release
   Mope: if he is still inside, the shared counter switches itself off and the personal counters
   take over again, so Mope leaves once his own (frozen) count reaches his level's limit (at once
   from level 3, where it is 0). If Mope is already out at 32, the shared counter never switches
   off and keeps counting for the rest of the level.
3. **The no-dot timer.** If Nibble eats no dot for 4 seconds (3 from level 5), the first enemy
   waiting is sent out. The timer restarts when it fires and with every dot; it also restarts
   after a death (the Dossier doesn't say; footage of the original shows it).

- An enemy whose limit is met leaves at once, even while another one is still on its way out. With
  limits of 0, several enemies are released on consecutive frames and walk out overlapping, as
  they do on the original (seen on footage).
- **Moving in the house.** Waiting enemies bob half a tile up and down. At every level start and
  new life Loom faces down, and Drift and Mope face up and bob up first, in step (as on footage
  of the original). To leave, an enemy lines up with the
  door's center, then goes up and out, to the left. Eyes come back to the door, go down to the
  middle of the house, and move to their slot (Drift left, Mope right, the others in the middle);
  then the enemy is waiting again, and the same rules decide when it leaves.
- **Enemies held in the house.** That last point has a known consequence. If Mope was already out
  when the shared counter reached 32, it never switches off, and it releases only at exactly 7, 17
  and 32, which have passed: an enemy eaten after that stays in the house until Nibble stops
  eating for long enough for the no-dot timer to send it out. The same happens to an enemy whose
  own count is still under its limit (Mope on level 1, if the timer sent him out early). This
  follows from the arcade's rules; it isn't a bug.

Code: [HouseController.ts](../../src/controllers/HouseController.ts),
[MovementController.ts](../../src/controllers/MovementController.ts).

## Collisions

Nibble and an enemy collide when they are **in the same tile** (by their center points),
checked once per frame after everyone has moved.

That gives the arcade's famous **pass-through**: when Nibble and an enemy move towards each
other, they can swap tiles between two checks and pass through each other unharmed. It happens
here as in the arcade.

## A round, start to finish

| Phase                     | Length        | What happens                                                                                                                                                                                                                                                                                                                                                                  |
| :------------------------ | :------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PLAYER ONE                | 2.2 s         | A new game (and Restart Level) only: the maze, "PLAYER ONE" above the house and READY!, but nobody on the board yet. The start tune begins.                                                                                                                                                                                                                                   |
| READY                     | 1.9 s / 1.8 s | Everyone in place. 1.9 s after PLAYER ONE, as the tune ends; 1.8 s after a death or a level clear, silent.                                                                                                                                                                                                                                                                    |
| Play                      | —             |                                                                                                                                                                                                                                                                                                                                                                               |
| Enemy eaten               | 1 s           | Everything stops but other eyes; the points are shown.                                                                                                                                                                                                                                                                                                                        |
| Death: freeze             | 1 s           | Nibble and the enemies stop where they are.                                                                                                                                                                                                                                                                                                                                   |
| Death: animation          | 1.8 s         | The enemies are gone; Nibble folds up, then a small burst. The sound is shorter, 1.5 s.                                                                                                                                                                                                                                                                                       |
| Death: wait               | 0.85 s        | The empty maze. Then READY, or GAME OVER with no lives left.                                                                                                                                                                                                                                                                                                                  |
| Level clear: freeze       | 1.9 s         | Everything stops, the enemies still shown.                                                                                                                                                                                                                                                                                                                                    |
| Level clear: maze flash   | 4 flashes     | The enemies are gone; 12 frames per toggle.                                                                                                                                                                                                                                                                                                                                   |
| Level clear: black screen | 0.4 s         | The whole screen, score rows too. Then READY on the next level (or the intermission).                                                                                                                                                                                                                                                                                         |
| Intermission              | 10.4 s        | After level 2 only, so far: intermission #1, before level 3's READY. Nibble runs off to the left with Vex after it; Vex comes back blue, chased by a giant Nibble (their speeds and timing measured on footage). The score rows are hidden, the fruit row still shows the level just cleared. Space, Enter, a click or a tap skips it. Its tune is our own, not the arcade's. |

The enemy-eaten pause comes from the Dossier; the other lengths were measured on footage of the
original. On the original, "PLAYER ONE" names
whose turn starts (PLAYER TWO in a two-player game); this game has one player. Code:
[RoundSequencer.ts](../../src/game/RoundSequencer.ts).

**Nibble's mouth.** It starts each life as a full circle and only opens its mouth once it
moves. While moving, its mouth follows its position: one chomp per 8 pixels. When a wall stops
it, it freezes wide open facing right or down, and half open facing left or up. Through a level
clear it is a closed circle (all seen on footage of the original).

## Scoring, lives and fruit

| Item                   | Points               |
| :--------------------- | :------------------- |
| Dot                    | 10                   |
| Energizer              | 50                   |
| Enemies, per energizer | 200, 400, 800, 1,600 |
| Fruit                  | by level, below      |

- **Lives.** 3 per game; one extra at 10,000 points.
- **Fruit** appears below the enemy house (on a level from the Studio, on its fruit spot) after the 70th and the 170th dot of a level, and stays
  9 to 10 seconds (the exact time comes from the game's random stream; Dossier, "The Basics").
  A fruit still showing when Nibble dies stays on the board through the death, its time still
  running (so it can run out partway), and goes when the death is over; it doesn't come back
  (seen on footage of the original).
- **Not the arcade's:** our fruit hops, 1 then 2 pixels up and back, every 1.5 s (90 frames),
  to draw the eye; the original's sits still. It is drawn only: the fruit's place in the game, and
  so its collision, doesn't move.

| Level | Fruit      | Points | Level | Fruit    | Points |
| ----: | :--------- | -----: | ----: | :------- | -----: |
|     1 | Cherry     |    100 |   7-8 | Melon    |  1,000 |
|     2 | Strawberry |    300 |  9-10 | Galaxian |  2,000 |
|   3-4 | Peach      |    500 | 11-12 | Bell     |  3,000 |
|   5-6 | Apple      |    700 |   13+ | Key      |  5,000 |

## The level table

Everything that changes per level is one table, a copy of the Dossier's Table A.1:
[levelTable.ts](../../src/game/levelTable.ts). Level 21 applies to every level after it.

| Level | Elroy 1 dots | Frightened | Flashes | Level | Elroy 1 dots | Frightened | Flashes |
| ----: | -----------: | ---------: | ------: | ----: | -----------: | ---------: | ------: |
|     1 |           20 |        6 s |       5 |    11 |           60 |        2 s |       5 |
|     2 |           30 |        5 s |       5 |    12 |           80 |        1 s |       3 |
|     3 |           40 |        4 s |       5 |    13 |           80 |        1 s |       3 |
|     4 |           40 |        3 s |       5 |    14 |           80 |        3 s |       5 |
|     5 |           40 |        2 s |       5 |    15 |          100 |        1 s |       3 |
|     6 |           50 |        5 s |       5 |    16 |          100 |        1 s |       3 |
|     7 |           50 |        2 s |       5 |    17 |          100 |          0 |       0 |
|     8 |           50 |        2 s |       5 |    18 |          100 |        1 s |       3 |
|     9 |           60 |        1 s |       3 |    19 |          120 |          0 |       0 |
|    10 |           60 |        5 s |       5 |   20+ |          120 |          0 |       0 |

The tests check this table row by row against Table A.1 (`tests/unit/levelTable.test.ts`), and
the fidelity suite has one test per Dossier claim (`tests/fidelity/dossier.test.ts`).

## The siren

The background siren rises in five stages as the maze empties, each a straight sweep up and down
in pitch, faster and higher than the last. Measured on footage of the original's level 1, good to about 30 Hz; the switch points are
shares of the maze's dots, so another maze steps up the same way:

| Stage | Starts at (share of the dots eaten) | Pitch       | One up-and-down sweep |
| ----- | ----------------------------------- | ----------- | --------------------- |
| 1     | the level's start                   | 440–1000 Hz | 0.42 s                |
| 2     | 41% (between 34% and 48%)           | 495–1180 Hz | 0.35 s                |
| 3     | 71% (between 70% and 73%)           | 620–1320 Hz | 0.33 s                |
| 4     | 82% (between 79% and 84%)           | 760–1510 Hz | 0.30 s                |
| 5     | 92% (about)                         | 900–1680 Hz | 0.27 s                |

It plays only during play. While enemies are blue it gives way to the frightened siren, a rising
sweep from 470 to 2420 Hz, 7.5 times a second; while eyes are on their way home, to the eyes
siren, a falling sweep from 2650 to 600 Hz, about 4 times a second (both from the same footage).
Code: [siren.ts](../../src/game/siren.ts), [SoundEngine.ts](../../src/audio/SoundEngine.ts).

## Estimates and open questions

These values have no published source. Each is marked "estimate" in the code and is in the
open items (with the constant that sets it), to check against the original
game:

- **Speeds:** the speed masks' bit layouts (their totals are sourced).
- **The start tune's notes** (its length is measured, and so are every other sound's).
- **The enemies' body animation:** their two drawings alternate every 8 game frames
  (`ENEMY_BODY_FRAMES`); not measured on footage yet.
- **Timer units:** the arcade's "seconds" read as 60 frames each at 60.606 Hz. Almost certainly
  right, but no source states it.
