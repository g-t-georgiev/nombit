# Playing

## Starting a game

A loading screen shows until the game and its drawings are there. The game then opens on its **attract loop**, as the arcade machine does when nobody plays: an intro
(the enemies' roll-call, then a short chase: Nibble eats an energizer and the four enemies, as on
the original's, on its clock), then a **demo game** that plays itself ("DEMO PLAY" where READY!
was, the score held at 00, silent), round and round, with "FREE PLAY" at the bottom. The bottom of the intro says what to press. Press **1** or **Enter** (or click
or tap the game, or press Start or A on a gamepad) to start a game, or **2** for two players. A
game started from the buttons (Restart, Start New Game) starts at once, with as many players as
the game before it; one from a replay link starts at once, for one player.

**Coin mode** (Options → Cabinet) plays it as on the arcade: press **5** to put a coin in (a
gamepad's Select, or a click or tap in the attract loop, does too; up to 99 credits). The start
screen comes up ("PUSH START BUTTON", "CREDIT n" at the bottom) and waits as long as it takes;
**1** or **Enter** starts a game and uses a credit. With two credits or more it says "1 OR 2
PLAYERS", and **2** starts a two-player game with two of them. After a game over it comes back
while credits are left, else the attract loop does.

**Two players** take turns, as on the arcade: each has their own game (score, lives, level and
maze, eaten dots included). When one loses a life, the other's turn starts from "PLAYER TWO" (or
ONE) and READY!, where they left off. Both scores show on top, `1UP` and `2UP`, and the label of
whoever is playing blinks. When one player's lives run out, their "GAME OVER" stands a moment
under their name, and the other plays on alone. At the end, each player's score is offered to
the high-score table (marked 1UP or 2UP there). Rewind and replays stay within the turn being
played.

## The screen

Like the arcade, the scores live inside the maze's blank rows: `1UP` (blinking through a game)
and `HIGH SCORE` above the maze, your spare lives and the fruit of the recent levels below it.

The game fills the window and never scrolls: the screen grows to the space there is and stays
sharp at any size. Above the screen is the button bar (beside it, as a column, on a phone held
sideways; on narrow screens its buttons show their icons only):

| Button  | What it does                                                           |
| :------ | :--------------------------------------------------------------------- |
| RESTART | Opens the Restart panel: restart this level (score kept) or a new game |
| TURBO   | Turbo speed (T)                                                        |
| LAB     | The Lab panel: Learn, Practice and Debug tabs (L, P)                   |
| CRT     | A scanline and glow filter over the screen                             |
| ⏸ / ▶   | Pause and resume (Space); the tooltip says what holds the game         |
| ✚       | The on-screen D-pad, shown or hidden                                   |
| 🔊 / 🔇 | Sound on and off                                                       |

The top bar has **📖 Manual** (this page), **⚙️ Options** (rules, controls, sounds, display and the
cabinet) and **🏆 Scores** (the high score table, kept in this browser).

Every panel holds the game while it is open, and so does this manual: close it and the game
goes on from the exact frame it stopped on. A death, a new READY, a level clear or a game over
closes any open panel, so a panel never hides the board when something happens.

## Controls

Every input goes through the same **actions**: the keyboard, each gamepad and the panels all
speak them, and each can be bound on the keyboard and on any controller.

| Action                | Keyboard        | Standard gamepad  | What it does                                                 |
| :-------------------- | :-------------- | :---------------- | :----------------------------------------------------------- |
| Up, down, left, right | Arrows, W A S D | D-pad, left stick | Steer; in a panel, move between its rows                     |
| Confirm               | Enter           | A                 | Pick in a panel; start a game; skip an intermission          |
| Back                  | Escape (fixed)  | B                 | Close a panel (with none open, pause); leave a replay        |
| Start, 1 player       | 1               | Start             | Start from the attract loop or the start screen              |
| Start, 2 players      | 2               |                   | The same, for two players                                    |
| Coin                  | 5               | Select            | Put a coin in (coin mode)                                    |
| Pause                 | Space           | Start, in a game  | Pause and resume; close an open panel; skip an intermission  |
| Turbo                 | T               |                   | Turbo on and off                                             |
| Lab: Learn / Practice | L / P           |                   | The Lab on its Learn or Practice tab                         |
| Options               |                 |                   | This panel                                                   |
| Rewind                | R               |                   | In the Lab, 2 s back; on the Restart panel, before the death |

The dev builds add **F1** (the debug overlay) and **`.`** / **`>`** while paused (one frame, or on
to the next mode); with Escape and Tab, these keys can't be bound.

A direction is **buffered**: press it a little before a turn and Nibble takes the turn when it
gets there. You don't need to hold the key.

**In a panel** the directions move between its rows (a ring shows where), left and right change a
slider's value, **Confirm** clicks and **Back** closes: every panel works with a gamepad alone, on a
TV with no mouse. Tab, Enter and the mouse work as always.

## Binding the controls

**⚙️ Options → Controls** lists every action with its keys and the selected controller's inputs.
**+** binds by pressing: a key, or on a pad a button, the stick or the D-pad pushed one way
(Escape cancels). **×** removes one. A key or input that was bound to another action moves here,
so one never means two actions. **Reset keys** and **Reset pad** go back to the defaults. Keys are
saved in this browser; a controller's bindings are saved for its model, so it plays the same the
next time it is connected.

## Touch, D-pad and gamepads

- **Swipes.** Swipe on the screen in a direction (at least 18 px) to steer.
- **On-screen D-pad.** Shown on touch devices: below the screen in portrait, beside it (under
  your right thumb) in landscape. **✚** in the button bar shows or hides it anywhere.
- **Gamepads, any of them.** Options → Controls lists every controller connected (browsers show
  one only after a button press): its name, whether the browser maps it the standard way, and
  what it sends, live (buttons pressed, each axis), with the actions those inputs make now.
  - **Standard pads** start with the layout in the table above.
  - **Pads the browser doesn't map** (many cheap and TV-stick pads report their own numbering)
    start with a guess: the D-pad as a "hat" on axis 9, the stick on axes 0 and 1, A on
    button 0. Bind what doesn't match by pressing.
  - A stick counts past 40% of its travel, and sticks and D-pad hats count only once steady for
    two frames, so a pad's noise doesn't steer. Letting go counts as releasing the direction (see
    joystick feel below).
- **Two players and pads.** By default any pad steers whoever's turn it is. With **Each player
  their own pad** on, the first pad connected steers for player one and the second for player two.

## Mazes

The game's maze comes from `assets/levels/maze.ldtk`, drawn in [LDtk](https://ldtk.io): the
arcade's maze, unless you edit it. **⚙️ Options → Maze** chooses another one: any level of the
`.ldtk` files in `assets/levels/`, with its own walls, dots, tunnels, enemy house and fruit spot.
One that can't be played is listed with the reason. A new choice, or a new
version of the file, applies from the next level, new game or restart, and is saved in this browser. The attract demo is a recording on the game's own
maze, whichever one you choose; after an edit of `maze.ldtk`, `vp run demo:record` records it again.

If a maze file can't be used, a notice in the top right corner says why and stays until you close
it or the file is fixed; the browser's console has every reason. In development the game plays on
with the maze built into its code. A published build has no such fallback: when its own maze is
broken, it shows the error instead of the game.
The same notice tells of drawings (`assets/sprites/`) that are missing or can't be loaded; those
don't show in the game. In development, a sheet that is saved with a mistake leaves the drawings it
had until it is fixed.

## Skins

**⚙️ Options → Skin** changes how the game looks and sounds, at once, and is saved in this browser.
The rules and the scores stay as they are. The game ships one besides its own look: Moss, with green
walls and lower chomps.

A skin may have a maze of its own (Moss has none). It is played in place of the game's from the next
level, new game or restart, unless you chose another in Options → Maze, where the game's own is
listed too.

A skin can also be named in the page's address: `?skin=moss` opens the game with it for that visit,
whatever was chosen before. Choosing one in Options puts it there, so the address can be shared.

To make one, see [Making a skin](./04-architecture.md#making-a-skin).

## Rules presets and joystick feel

**⚙️ Options → Rules** picks the rules, and **⚙️ Options → Controls** has the joystick feel:

- **Rules: Arcade** (default) or **Modern.**
  - **Arcade** keeps the original's targeting overflow (when Nibble faces up, Loom and Drift
    aim further left as well, a bug in the 1980 code) and runs at the arcade's 60.606 Hz.
  - **Modern** aims where the rules say, without the overflow, and runs at an even 60 Hz to
    match most displays.
- **Joystick feel.** With it on, letting go of a direction cancels a turn you queued and haven't
  reached yet, like centering an arcade stick. Nibble keeps going straight. This is how the
  original plays: it has no turn buffer, so you hold the stick in the new direction until the
  turn (seen when playing it). Off (default), a queued turn stays queued, the way keyboard
  players expect.

The preset and joystick feel are saved in this browser. Changing the preset mid-game applies from
the next frame and starts a new recording, so rewind and clips never mix two sets of rules.

## Speed: turbo and practice speed

- **Turbo** (T) moves every actor 1.6 times as far per frame. The rules don't change, only
  everyone's speed. Replays record it.
- **Practice speed** (Lab → Practice) slows the whole game down or speeds it up, from 0.1× to
  2× (quick buttons 0.25×, 0.5×, 1×, 1.5×). It changes how many frames run per second, never what
  a frame does, so the game plays exactly the same, only slower or faster. The sounds
  that belong to a picture (the start tune, the death, an enemy or a fruit eaten, the intermissions'
  tunes) keep to it, at the same pitch.

## Display options

**⚙️ Options → Display:**

- **Reduce flashing.** No strobing: the maze stays a steady pale color on a level clear,
  energizers stop blinking, and frightened enemies turn a steady white instead of blinking
  when their time runs out.
- **Colorblind-safe colors.** Enemy colors that stay apart with red-green or blue-yellow color
  blindness, and a darker frightened blue.

Both are saved in this browser. **CRT** (button bar) adds scanlines and glow; it isn't saved.

**⚙️ Options → Cabinet:** **Coin mode**, as above (saved in this browser). Off, the game is on
free play.

## Sound

The sounds are made live with the Web Audio API, modeled on the arcade's, but for the tunes,
which are our own (at the start, and in the intermissions): the chomp, the siren (five stages that rise as you clear the maze, plus the frightened and eyes
sounds), eating an enemy or fruit, the extra life and death. 🔊 turns them off. Browsers start
audio only after you have pressed a key or clicked, so the first sound may wait for that.

A [skin](#skins) may have other sounds. One it lacks is the game's own.

## Lives, scores and fruit

- You start with 3 lives (the one in play and 2 spares) and get one extra life at 10,000 points.
- Dot 10, energizer 50 (a maze can give its own points), enemies 200 / 400 / 800 / 1,600 per energizer, fruit 100 to 5,000 by level.
- A fruit appears below the enemy house after 70 and after 170 dots, for 9 to 10 seconds, and
  hops now and then to catch your eye.
- The high score table keeps the top 10 per browser; a score good enough is offered to it after a
  game over.

## When the game is over

The board stays in view, then the Restart panel opens: **Restart Level** (same level, score
kept, everything else as on a fresh start), or **Start New Game**. Both keep the number of
players: after a two-player game, each player restarts on their own level with their own score,
player one first. Press
**R** first to go back to about 2 seconds before the fatal collision and play it again from
there; the game holds until you press Space. Once GAME OVER has stood for 5.5 s with no panel
open, the attract loop comes back, as on the arcade.

## Supported devices and browsers

- **Desktop browsers.** Developed and tested in Chromium-based browsers (Chrome, Edge); the
  automated browser tests run in Chromium. Firefox and Safari should work (only standard web
  APIs are used) but are not tested by us.
- **Phones and tablets.** Swipes and the on-screen D-pad; the page fits the screen in portrait and
  landscape with nothing to scroll, and the screen takes all the room left. Tested in mobile
  emulation, not on a range of real devices.
- **Displays.** The game's clock is separate from the display's: it runs 60.606 (or 60) steps
  per second on a 60, 120 or 144 Hz screen alike, and draws the latest state on every display
  frame.
- **A hidden or background tab** is slowed down by the browser; the game simply runs slower
  there. Pause before switching away.
- **Storage.** Preferences and scores use the browser's local storage. In a private window, or
  with storage blocked, the game still runs and forgets them when closed.
