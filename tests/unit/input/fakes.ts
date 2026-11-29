import type { CommandHandler, InputCommand } from "../../../src/input/InputController";

/** A stand-in for `window`: listeners by event name, and a way to fire them. */
export class FakeTarget {
  private listeners = new Map<string, Set<(e: unknown) => void>>();

  addEventListener(type: string, fn: (e: unknown) => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(fn);
  }

  removeEventListener(type: string, fn: (e: unknown) => void): void {
    this.listeners.get(type)?.delete(fn);
  }

  fire(type: string, e: unknown = {}): void {
    for (const fn of this.listeners.get(type) ?? []) fn(e);
  }

  count(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }
}

/** A key event as the keyboard adapter reads it, recording whether its default was stopped. */
export function key(k: string, repeat = false) {
  const e = { key: k, repeat, timeStamp: 1, target: null, prevented: false };
  return Object.assign(e, {
    preventDefault() {
      e.prevented = true;
    },
  });
}

/** A command handler recording what it was sent; `consumes` says what it answers. */
export function recorder(consumes: (c: InputCommand) => boolean = () => true): {
  sent: InputCommand[];
  send: CommandHandler;
} {
  const sent: InputCommand[] = [];
  return {
    sent,
    send: (c) => {
      sent.push(c);
      return consumes(c);
    },
  };
}

/** Just the commands and whether pressed, for comparing. */
export const brief = (sent: InputCommand[]) => sent.map((c) => [c.command, c.pressed] as const);
