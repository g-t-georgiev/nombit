# Proposal: controllers and the actions they map to

Status: **done** (2026-11-29), all six steps: an input controller with device adapters (src/input/,
see the manual's architecture chapter, "Input: devices, adapters, commands"). Not done: matching
known pads by name for profiles beyond the standard layout and the unmapped guess; testing real
pads (the Game Stick 4.0 Lite among them).

## Why

The game should work with whatever controller someone has, not only a "standard" one. The case
that prompted this: a Game Stick 4.0 Lite, a cheap stick that plugs into a TV, with two
wireless gamepads. Pads like these, and many branded ones, don't report their buttons the way the
hard-coded mapping expects. Today:

- **Gamepads are read through a fixed layout:** the browser's "standard" mapping, with the
  D-pad on buttons 12-15, the left stick on axes 0 and 1, A on button 0, Select on 8 and Start
  on 9. A pad that the browser doesn't recognise reports `mapping: ""` with its own numbering.
  Its D-pad may be a "hat" on one axis (often axis 9, with odd values for each direction), and
  its buttons may sit anywhere.
- **Nothing shows what a pad reports**, so a player can't tell why it doesn't work, and can't
  fix it.
- **Only movement can be remapped,** and only on the keyboard. Everything else is fixed: start,
  start two players, coin, pause, skipping an intermission, and moving through the panels and
  menus.
- **One pad drives everything:** every connected pad steers the same the player. With two players
  taking turns that still works, but there is no notion of "player two's pad".

## What it should do

1. **See the controllers.** Options lists every connected controller: its name (the browser's
   `Gamepad.id`), whether the browser maps it (`standard` or not), and its buttons and axes as
   they are pressed, live. Anyone can see what their pad sends.
2. **Map actions, not just directions.** One table of actions, each with keyboard keys and
   controller inputs:

   | Action                 | Default (keyboard) | Default (standard pad) |
   | :--------------------- | :----------------- | :--------------------- |
   | Up, down, left, right  | arrows, W A S D    | D-pad, left stick      |
   | Confirm / select       | Enter              | A (button 0)           |
   | Back / cancel          | Escape             | B (button 1)           |
   | Start, one player      | 1, Enter           | Start (button 9)       |
   | Start, two players     | 2                  | (unset)                |
   | Coin                   | 5                  | Select (button 8)      |
   | Pause / resume         | Space              | Start, during a game   |
   | Skip an intermission   | Space, Enter       | A, Start               |
   | Open the Lab / Options | L, P / (none)      | (unset)                |

   The same directions move through menus and lists: up and down move between the rows of a
   panel, left and right change a value (One player / Two players, a toggle), confirm picks,
   back closes. The panels then work without a mouse, on a TV with only a pad.

3. **Bind by pressing.** As the movement keys are today: pick an action, press the button, move
   the stick or the hat. This works for any input the pad reports: a button, an axis pushed past
   a threshold in one direction, or a hat value. Conflicts move the binding, as keys do now.
4. **Remember each controller.** Bindings are saved per controller model (`Gamepad.id`, plus the
   mapping), so a pad set up once works the next time. Known pads get a built-in profile: the
   standard layout and common non-standard ones (the hat on axis 9).
5. **Players and pads.** In a two-player game, pad 1 plays for player one and pad 2 for player
   two, or any pad plays (the arcade has one stick per player; turns make "any pad" workable).
   It's a setting.

## How it would fit

- **An action layer between the devices and the game.** Every source (keyboard, each gamepad,
  touch, the on-screen D-pad) turns its raw events into actions (`MOVE_UP`, `CONFIRM`,
  `START_1P`, ...). The game, the cabinet and the panels listen to actions only. This replaces
  the key switch in `useGameInput.ts` and the fixed button numbers in `pollGamepads`. The
  engine's own input (`setInputDirection`) stays as it is, so replays don't change.
- **A binding is data:** `{ device: "keyboard" | gamepadId, input: { kind: "button", index } |
  { kind: "axis", index, sign } | { kind: "hat", axis, value } | { kind: "key", key } }` per
  action. It's stored in `preferences.ts`, alongside the key bindings, which move into it.
- **Reading pads:** poll `navigator.getGamepads()` every frame, as now. Compare with the last
  frame to get presses and releases, ignore small stick movements (a dead zone, about 40%), and
  decode hats. Cheap pads drift and send noise, so a press counts only once its input stays
  steady for a frame or two.
- **Menus:** a small focus manager for the panels (the rows of a panel, in order) that the
  direction and confirm actions drive, with a visible focus ring. Keyboard Tab and the mouse
  keep working.
- **Options → Controls:** the device list with live input, and the action table with a "press
  to bind" button per cell, a reset to defaults, and "test" (shows which action each input
  triggers).

## Hard parts

- **Browsers differ:** the same pad can report a different `id`, mapping and button order in
  Chrome, Firefox and Safari, and on each operating system. Profiles must match loosely (the
  vendor and product ids in the `id` string), and the "press to bind" path must always work.
- **Hats and triggers** report on axes, with values that vary by pad. Binding by pressing
  captures whatever the pad does, so nothing has to be known in advance.
- **TV sticks** like the Game Stick may run their own emulator front end with no browser at
  all. This plan covers the pads when they're connected to a computer or another device running
  the game in a browser.
- **No way to test real pads in CI:** tests feed fake `Gamepad` objects (the API is plain data:
  `buttons[].pressed`, `axes[]`), including a non-standard one with a hat.

## In steps

1. The action layer for the keyboard alone: today's keys become actions, nothing changes for
   the player.
2. Gamepads through the action layer, with the current standard layout as the default profile.
3. Options → Controls: the device list with live input.
4. Binding by pressing, for keys and pad inputs, saved per controller.
5. Menu navigation in the panels with the direction, confirm and back actions.
6. Players and pads (pad per player, or any pad).
