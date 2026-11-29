import { ACTIONS, type Action, type MoveAction, isMoveAction } from "./actions";
import { actionForKey } from "./keyboard";
import { type PadEvent, type PadSnapshot, connectedPads, sameInput } from "./gamepad";
import type { Controls } from "./controls";
import type { CommandHandler, CommandSource, InputAdapter } from "./InputController";

/**
 * The device adapters: each turns one kind of device's raw input into commands for the
 * `InputController`, through the bindings in `controls`. None of them knows the game.
 */

/**
 * The keyboard: a key's action through the key bindings, pressed and let go. A held key repeats
 * only for the directions (steering, moving through a panel). A key whose command did something
 * has its default stopped. The dev builds' keys (F1, `.`, `>`) are fixed.
 */
export class KeyboardAdapter implements InputAdapter {
  public readonly device = "keyboard" as const;
  private send: CommandHandler | null = null;

  constructor(
    private readonly controls: Controls,
    private readonly target: Pick<Window, "addEventListener" | "removeEventListener"> = window,
    private readonly devKeys: boolean = import.meta.env.DEV
  ) {}

  public connect(send: CommandHandler): void {
    this.send = send;
    this.target.addEventListener("keydown", this.onKeyDown);
    this.target.addEventListener("keyup", this.onKeyUp);
  }

  public disconnect(): void {
    this.target.removeEventListener("keydown", this.onKeyDown);
    this.target.removeEventListener("keyup", this.onKeyUp);
    this.send = null;
  }

  private readonly onKeyDown = (e: KeyboardEvent) => {
    const send = this.send;
    if (!send) return;
    const source: CommandSource = { device: "keyboard", event: e };
    if (this.devKeys) {
      const dev = { F1: "DEBUG_OVERLAY", ".": "STEP_FRAME", ">": "STEP_MODE" } as const;
      const command = dev[e.key as keyof typeof dev];
      if (command) {
        if (send({ command, pressed: true, source })) e.preventDefault();
        return;
      }
    }
    const action = actionForKey(this.controls.keys, e.key);
    if (!action || (e.repeat && !isMoveAction(action))) return;
    if (send({ command: action, pressed: true, source })) e.preventDefault();
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    const action = actionForKey(this.controls.keys, e.key);
    if (action && isMoveAction(action)) {
      this.send?.({ command: action, pressed: false, source: { device: "keyboard", event: e } });
    }
  };
}

/**
 * Gamepads, any of them: read once per frame (`poll`), every connected pad through its model's
 * bindings, presses and releases from the `PadReader` (buttons at once, sticks and hats once
 * steady). A press one action handled isn't handled again by another action on the same input
 * (Start starts a game in the attract loop, and pauses during one). A direction let go while
 * another is still held (a diagonal) steers the one still held. While the Options panel binds by
 * pressing, the pads only bind. It reads the pads only while the browser says one is connected,
 * so a page with no pad never polls the Gamepad API.
 */
export class GamepadAdapter implements InputAdapter {
  public readonly device = "pad" as const;
  private send: CommandHandler | null = null;
  /** Pads the browser says are connected; with none, `poll` doesn't call the Gamepad API. */
  private connected = 0;
  /** One more poll after the last pad went: it lets go of what that pad held. */
  private releasePending = false;

  /** Whether this browser has the Gamepad API at all; without it the adapter isn't added. */
  public static supported(): boolean {
    return typeof navigator !== "undefined" && typeof navigator.getGamepads === "function";
  }

  constructor(
    private readonly controls: Controls,
    private readonly readPads: () => PadSnapshot[] = connectedPads,
    /** Where the browser announces pads (`gamepadconnected`); null: always poll (tests). */
    private readonly events: Pick<
      Window,
      "addEventListener" | "removeEventListener"
    > | null = typeof window === "undefined" ? null : window
  ) {}

  public connect(send: CommandHandler): void {
    this.send = send;
    if (!this.events) return;
    this.events.addEventListener("gamepadconnected", this.onConnected);
    this.events.addEventListener("gamepaddisconnected", this.onDisconnected);
    // Pads already announced before the page connected us (browsers announce one at its first press)
    this.connected = this.readPads().length;
  }

  public disconnect(): void {
    this.events?.removeEventListener("gamepadconnected", this.onConnected);
    this.events?.removeEventListener("gamepaddisconnected", this.onDisconnected);
    this.send = null;
  }

  /** Whether `poll` reads the pads now: a pad is connected (or one just went). */
  public get active(): boolean {
    return !this.events || this.connected > 0 || this.releasePending;
  }

  private readonly onConnected = () => {
    this.connected++;
  };

  private readonly onDisconnected = () => {
    this.connected = Math.max(0, this.connected - 1);
    this.releasePending = true;
  };

  public poll(): void {
    const send = this.send;
    if (!send || !this.active) return;
    this.releasePending = false;
    const { controls } = this;
    const pads = this.readPads();
    if (controls.capturing) {
      controls.reader.reset(pads, controls.bindingsOf);
      return;
    }
    const events = controls.reader.read(pads, controls.bindingsOf);
    if (events.length === 0) return;
    const byPad = new Map<number, PadEvent[]>();
    for (const ev of events) byPad.set(ev.pad, [...(byPad.get(ev.pad) ?? []), ev]);
    for (const [padIndex, padEvents] of byPad) {
      const pad = pads.find((p) => p.index === padIndex);
      const bindings = pad ? controls.bindingsOf(pad) : null;
      const source: CommandSource = { device: "pad", pad: padIndex, pads };
      const done: Action[] = [];
      const ordered = [...padEvents].sort(
        (a, b) => ACTIONS.indexOf(a.action) - ACTIONS.indexOf(b.action)
      );
      for (const ev of ordered) {
        if (!ev.pressed) {
          if (isMoveAction(ev.action)) {
            send({ command: ev.action, pressed: false, source });
            const still = controls.reader.held(padIndex).find(isMoveAction);
            if (still) send({ command: still, pressed: true, source });
          }
          continue;
        }
        const shares =
          bindings !== null &&
          done.some((a) =>
            bindings[a].some((i) => bindings[ev.action].some((j) => sameInput(i, j)))
          );
        if (shares) continue;
        if (send({ command: ev.action, pressed: true, source })) done.push(ev.action);
      }
    }
  }
}

/** A swipe this long (CSS pixels) steers; shorter, it is a tap. */
export const SWIPE_MIN_PX = 18;

/**
 * Touch and the mouse on the screen: a swipe steers (the longer of its two movements), a tap or
 * a click is a TAP (start, a coin, skip). The page forwards its touch and click events here.
 */
export class TouchAdapter implements InputAdapter {
  public readonly device = "touch" as const;
  private send: CommandHandler | null = null;
  private start: { x: number; y: number } | null = null;

  public connect(send: CommandHandler): void {
    this.send = send;
  }

  public disconnect(): void {
    this.send = null;
  }

  public touchStart(x: number, y: number): void {
    this.start = { x, y };
  }

  public touchEnd(x: number, y: number, timeStamp: number): void {
    const start = this.start;
    this.start = null;
    if (!start || !this.send) return;
    const dx = x - start.x;
    const dy = y - start.y;
    const source: CommandSource = { device: "touch", timeStamp };
    if (Math.max(Math.abs(dx), Math.abs(dy)) <= SWIPE_MIN_PX) {
      this.send({ command: "TAP", pressed: true, source });
      return;
    }
    const dir: MoveAction =
      Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "RIGHT" : "LEFT") : dy > 0 ? "DOWN" : "UP";
    this.send({ command: dir, pressed: true, source });
  }

  public click(timeStamp: number): void {
    this.send?.({ command: "TAP", pressed: true, source: { device: "touch", timeStamp } });
  }
}

/** The on-screen D-pad: its buttons steer. */
export class ScreenDpadAdapter implements InputAdapter {
  public readonly device = "screen-dpad" as const;
  private send: CommandHandler | null = null;

  public connect(send: CommandHandler): void {
    this.send = send;
  }

  public disconnect(): void {
    this.send = null;
  }

  public press(dir: MoveAction, timeStamp: number): void {
    this.send?.({ command: dir, pressed: true, source: { device: "screen-dpad", timeStamp } });
  }
}
