/**
 * The actions every input device maps to (docs/plans/input-devices.md): the keyboard, each
 * gamepad and the panels' menus all speak these, never raw keys or button numbers. The engine's
 * own input (`setInputDirection`) is unchanged, so replays don't change.
 *
 * The four directions are named as the engine's directions, so a direction action is a
 * `Direction` as it is.
 */
export const ACTIONS = [
  "UP",
  "DOWN",
  "LEFT",
  "RIGHT",
  "CONFIRM",
  "BACK",
  "START_1P",
  "START_2P",
  "COIN",
  "PAUSE",
  "TURBO",
  "LEARN",
  "PRACTICE",
  "OPTIONS",
  "REWIND",
] as const;

export type Action = (typeof ACTIONS)[number];
export type MoveAction = "UP" | "DOWN" | "LEFT" | "RIGHT";

export const MOVE_ACTIONS: readonly MoveAction[] = ["UP", "DOWN", "LEFT", "RIGHT"];

export function isMoveAction(action: string): action is MoveAction {
  return (MOVE_ACTIONS as readonly string[]).includes(action);
}

/** How the Options panel names each action, and what it does. */
export const ACTION_INFO: Record<Action, { label: string; hint: string }> = {
  UP: { label: "Up", hint: "Steer; in a panel, the row above" },
  DOWN: { label: "Down", hint: "Steer; in a panel, the row below" },
  LEFT: { label: "Left", hint: "Steer; in a panel, the previous item or a smaller value" },
  RIGHT: { label: "Right", hint: "Steer; in a panel, the next item or a larger value" },
  CONFIRM: { label: "Confirm", hint: "Picks in a panel; starts a game; skips an intermission" },
  BACK: { label: "Back", hint: "Closes a panel; with none open, pauses; leaves a replay" },
  START_1P: { label: "Start, 1 player", hint: "From the attract loop or the start screen" },
  START_2P: { label: "Start, 2 players", hint: "From the attract loop or the start screen" },
  COIN: { label: "Coin", hint: "Puts a coin in (coin mode)" },
  PAUSE: { label: "Pause", hint: "Pauses and resumes; closes an open panel" },
  TURBO: { label: "Turbo", hint: "Turbo speed on and off" },
  LEARN: { label: "Lab: Learn", hint: "Opens or closes the Lab on its Learn tab" },
  PRACTICE: { label: "Lab: Practice", hint: "Opens or closes the Lab on its Practice tab" },
  OPTIONS: { label: "Options", hint: "Opens or closes this panel" },
  REWIND: { label: "Rewind", hint: "In the Lab, 2 s back; after a game over, before the death" },
};
