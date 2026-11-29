import type { Action } from "./actions";
import type { PadSnapshot } from "./gamepad";

/**
 * What the input layer hands the game: the actions any device can be bound to, plus a few that
 * belong to one kind of device and are never bound: a tap or click on the screen (start, a coin,
 * skip), and the dev builds' keys (the debug overlay, frame stepping).
 */
export type Command = Action | "TAP" | "DEBUG_OVERLAY" | "STEP_FRAME" | "STEP_MODE";

/** Which device a command came from, with what that device knows (the key event, the pads). */
export type CommandSource =
  | { device: "keyboard"; event: KeyboardEvent }
  | { device: "pad"; pad: number; pads: readonly PadSnapshot[] }
  | { device: "touch"; timeStamp: number }
  | { device: "screen-dpad"; timeStamp: number };

export interface InputCommand {
  command: Command;
  /** Pressed, or let go (only directions are let go: joystick feel). */
  pressed: boolean;
  source: CommandSource;
}

/**
 * The game's side: does what a command means now. Returns whether it did anything, so an
 * adapter knows whether the browser's own handling should be stopped (a key) or whether another
 * command on the same input should be tried (a pad's Start: start a game, else pause).
 */
export type CommandHandler = (command: InputCommand) => boolean;

/**
 * A device adapter: turns one kind of device's raw input into commands. The controller connects
 * it to the handler; one polled every frame (gamepads) has `poll`.
 */
export interface InputAdapter {
  readonly device: CommandSource["device"];
  connect(send: CommandHandler): void;
  disconnect(): void;
  poll?(): void;
}

/**
 * The input controller (docs/plans/input-devices.md): owns the device adapters (keyboard,
 * gamepads, touch, the on-screen D-pad) and connects each to one command handler, the game's.
 * The adapters know their devices and the bindings, never the game; the handler knows the game,
 * never a device. The runner calls `poll` before every frame.
 */
export class InputController {
  private readonly adapters: InputAdapter[] = [];

  constructor(private readonly handler: CommandHandler) {}

  /** Adds an adapter and connects it; returns it (for adapters the page drives, like touch). */
  public add<T extends InputAdapter>(adapter: T): T {
    this.adapters.push(adapter);
    adapter.connect(this.send);
    return adapter;
  }

  /** Disconnects an adapter and drops it (one that lives with a page, like the keyboard). */
  public remove(adapter: InputAdapter): void {
    const i = this.adapters.indexOf(adapter);
    if (i < 0) return;
    this.adapters.splice(i, 1);
    adapter.disconnect();
  }

  /** Every polled adapter reads its devices (once per frame, before the tick). */
  public poll(): void {
    for (const a of this.adapters) a.poll?.();
  }

  /** Disconnects and drops every adapter. */
  public dispose(): void {
    for (const a of this.adapters) a.disconnect();
    this.adapters.length = 0;
  }

  private readonly send: CommandHandler = (command) => this.handler(command);
}
