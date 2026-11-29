import { ACTIONS, type Action, type MoveAction } from "./actions";
import { loadPreference, savePreference } from "../utils/preferences";

/**
 * Gamepads through the action layer (docs/plans/input-devices.md): any pad, the browser's
 * "standard" ones and the ones it doesn't map. A binding names what the pad reports: a button, an
 * axis pushed one way past the dead zone, or a hat (a D-pad reported as one axis, with a value for
 * each of its 8 positions). Pure data and functions: tests feed plain objects.
 */
export type PadInput =
  | { kind: "button"; index: number }
  | { kind: "axis"; index: number; sign: 1 | -1 }
  | { kind: "hat"; axis: number; dir: MoveAction };

export type PadBindings = Record<Action, PadInput[]>;

/** What the game reads of a pad, a `Gamepad` or a test's stand-in. */
export interface PadSnapshot {
  id: string;
  index: number;
  mapping: string;
  buttons: ReadonlyArray<{ pressed: boolean; value?: number }>;
  axes: readonly number[];
}

/** A stick counts as pushed past 40% of its travel. */
export const AXIS_DEAD_ZONE = 0.4;
/** Binding by pressing: an axis must move this far from where it rested. */
export const CAPTURE_AXIS_TRAVEL = 0.5;
/**
 * A stick or hat change counts once it has stayed for this many polls (one frame each): cheap pads
 * drift and send noise. Buttons count at once.
 */
export const STEADY_POLLS = 2;

const button = (index: number): PadInput => ({ kind: "button", index });
const axis = (index: number, sign: 1 | -1): PadInput => ({ kind: "axis", index, sign });
const hat = (axisIndex: number, dir: MoveAction): PadInput => ({
  kind: "hat",
  axis: axisIndex,
  dir,
});

function bindings(partial: Partial<PadBindings>): PadBindings {
  const all = {} as PadBindings;
  for (const a of ACTIONS) all[a] = partial[a] ?? [];
  return all;
}

/**
 * The browser's standard layout: the D-pad on buttons 12-15, the left stick on axes 0 and 1, A
 * (0) confirms, B (1) goes back, Select (8) is the coin, Start (9) starts a game, and pauses
 * during one.
 */
export const STANDARD_PROFILE: PadBindings = bindings({
  UP: [button(12), axis(1, -1)],
  DOWN: [button(13), axis(1, 1)],
  LEFT: [button(14), axis(0, -1)],
  RIGHT: [button(15), axis(0, 1)],
  CONFIRM: [button(0)],
  BACK: [button(1)],
  START_1P: [button(9)],
  COIN: [button(8)],
  PAUSE: [button(9)],
});

/**
 * Pads the browser doesn't map (`mapping: ""`), as many cheap and TV-stick pads are: the D-pad as
 * a hat on axis 9, the stick on axes 0 and 1, and the buttons where most of them put them. A
 * guess; binding by pressing fixes the rest.
 */
export const UNMAPPED_PROFILE: PadBindings = bindings({
  UP: [hat(9, "UP"), axis(1, -1)],
  DOWN: [hat(9, "DOWN"), axis(1, 1)],
  LEFT: [hat(9, "LEFT"), axis(0, -1)],
  RIGHT: [hat(9, "RIGHT"), axis(0, 1)],
  CONFIRM: [button(0)],
  BACK: [button(1)],
  START_1P: [button(9)],
  COIN: [button(8)],
  PAUSE: [button(9)],
});

/**
 * A hat's 8 positions, as browsers report them on one axis: up -1, then clockwise in steps of
 * 2/7, up-left 1. Resting, it reads outside -1..1 (about 1.29 or 3.29).
 */
export function hatPosition(value: number): number | null {
  if (!(Math.abs(value) <= 1.05)) return null;
  const step = (value + 1) * 3.5;
  const position = Math.round(step);
  return Math.abs(step - position) <= 0.35 && position >= 0 && position <= 7 ? position : null;
}

/** The hat positions that count as each direction: the direction and its two diagonals. */
const HAT_POSITIONS: Record<MoveAction, readonly number[]> = {
  UP: [7, 0, 1],
  RIGHT: [1, 2, 3],
  DOWN: [3, 4, 5],
  LEFT: [5, 6, 7],
};

const CARDINAL: Record<number, MoveAction> = { 0: "UP", 2: "RIGHT", 4: "DOWN", 6: "LEFT" };

export function isInputActive(pad: PadSnapshot, input: PadInput): boolean {
  switch (input.kind) {
    case "button":
      return !!pad.buttons[input.index]?.pressed;
    case "axis": {
      const v = pad.axes[input.index] ?? 0;
      return input.sign < 0 ? v < -AXIS_DEAD_ZONE : v > AXIS_DEAD_ZONE;
    }
    case "hat": {
      const position = hatPosition(pad.axes[input.axis] ?? 99);
      return position !== null && HAT_POSITIONS[input.dir].includes(position);
    }
  }
}

export function sameInput(a: PadInput, b: PadInput): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "button" && b.kind === "button") return a.index === b.index;
  if (a.kind === "axis" && b.kind === "axis") return a.index === b.index && a.sign === b.sign;
  if (a.kind === "hat" && b.kind === "hat") return a.axis === b.axis && a.dir === b.dir;
  return false;
}

/** How an input is shown: "B0", "Axis 1 −", "Hat 9 ↑". */
export function padInputLabel(input: PadInput): string {
  switch (input.kind) {
    case "button":
      return `B${input.index}`;
    case "axis":
      return `Axis ${input.index} ${input.sign < 0 ? "−" : "+"}`;
    case "hat":
      return `Hat ${input.axis} ${{ UP: "↑", DOWN: "↓", LEFT: "←", RIGHT: "→" }[input.dir]}`;
  }
}

/**
 * Which saved bindings a pad uses: one per controller model. Browsers name the same pad
 * differently (Chrome: "... (Vendor: 045e Product: 028e)", Firefox: "45e-28e-..."), so the
 * vendor and product ids are the key when the name has them, with the browser's mapping.
 */
export function padModelKey(pad: Pick<PadSnapshot, "id" | "mapping">): string {
  const mapping = pad.mapping || "unmapped";
  const hex = (s: string) => parseInt(s, 16).toString(16).padStart(4, "0");
  const chrome = /Vendor:\s*([0-9a-f]{1,4})\s+Product:\s*([0-9a-f]{1,4})/i.exec(pad.id);
  if (chrome) return `${mapping}:${hex(chrome[1])}:${hex(chrome[2])}`;
  const firefox = /^([0-9a-f]{1,4})-([0-9a-f]{1,4})-/i.exec(pad.id);
  if (firefox) return `${mapping}:${hex(firefox[1])}:${hex(firefox[2])}`;
  return `${mapping}:${pad.id}`;
}

/** A pad's built-in profile: the standard layout, or the guess for pads the browser doesn't map. */
export function builtInProfile(pad: Pick<PadSnapshot, "mapping">): PadBindings {
  return pad.mapping === "standard" ? STANDARD_PROFILE : UNMAPPED_PROFILE;
}

export function cloneBindings(b: PadBindings): PadBindings {
  const next = {} as PadBindings;
  for (const a of ACTIONS) next[a] = b[a].map((i) => ({ ...i }));
  return next;
}

/** Adds `input` to `action`; an input bound elsewhere moves here (one input, one action). */
export function bindPadInput(b: PadBindings, action: Action, input: PadInput): PadBindings {
  const next = cloneBindings(b);
  for (const a of ACTIONS) next[a] = next[a].filter((i) => !sameInput(i, input));
  next[action].push({ ...input });
  return next;
}

export function unbindPadInput(b: PadBindings, action: Action, input: PadInput): PadBindings {
  const next = cloneBindings(b);
  next[action] = next[action].filter((i) => !sameInput(i, input));
  return next;
}

const PREF_PADS = "game.controls.pads";

/** Bindings saved per controller model (see `padModelKey`); a model not saved uses its profile. */
export type SavedPads = Record<string, PadBindings>;

function validInput(i: unknown): i is PadInput {
  if (!i || typeof i !== "object") return false;
  const o = i as Record<string, unknown>;
  if (o.kind === "button") return Number.isInteger(o.index);
  if (o.kind === "axis") return Number.isInteger(o.index) && (o.sign === 1 || o.sign === -1);
  if (o.kind === "hat")
    return Number.isInteger(o.axis) && ["UP", "DOWN", "LEFT", "RIGHT"].includes(o.dir as string);
  return false;
}

export function loadPads(): SavedPads {
  const saved = loadPreference<Record<string, Record<string, unknown>>>(PREF_PADS);
  const out: SavedPads = {};
  if (!saved || typeof saved !== "object") return out;
  for (const [model, raw] of Object.entries(saved)) {
    if (!raw || typeof raw !== "object") continue;
    const b = {} as PadBindings;
    for (const a of ACTIONS) {
      const list = raw[a];
      b[a] = Array.isArray(list) ? list.filter(validInput) : [];
    }
    out[model] = b;
  }
  return out;
}

export function savePads(pads: SavedPads): void {
  savePreference(PREF_PADS, pads);
}

export function padBindingsFor(
  pad: Pick<PadSnapshot, "id" | "mapping">,
  saved: SavedPads
): PadBindings {
  return saved[padModelKey(pad)] ?? builtInProfile(pad);
}

/** An action pressed or let go on one pad. */
export interface PadEvent {
  /** The pad's index (`Gamepad.index`). */
  pad: number;
  action: Action;
  pressed: boolean;
}

interface ActionState {
  on: boolean;
  /** Turned on by a button: it lets go at once too. */
  byButton: boolean;
  /** Polls the raw reading has differed from `on`. */
  differ: number;
}

/**
 * Turns pads' readings, one poll per frame, into presses and releases of actions. Buttons count
 * at once; sticks and hats once they have held for `STEADY_POLLS` polls. A pad that goes away lets
 * go of everything it held.
 */
export class PadReader {
  private pads = new Map<number, Map<Action, ActionState>>();

  public read(
    pads: readonly PadSnapshot[],
    bindingsOf: (pad: PadSnapshot) => PadBindings
  ): PadEvent[] {
    const events: PadEvent[] = [];
    const seen = new Set<number>();
    for (const pad of pads) {
      seen.add(pad.index);
      let states = this.pads.get(pad.index);
      if (!states) this.pads.set(pad.index, (states = new Map<Action, ActionState>()));
      const b = bindingsOf(pad);
      for (const action of ACTIONS) {
        const active = b[action].filter((i) => isInputActive(pad, i));
        const raw = active.length > 0;
        const byButton = active.some((i) => i.kind === "button");
        let st = states.get(action);
        if (!st) states.set(action, (st = { on: false, byButton: false, differ: 0 }));
        if (raw === st.on) {
          st.differ = 0;
          if (raw) st.byButton = byButton;
          continue;
        }
        const immediate = raw ? byButton : st.byButton;
        if (immediate || ++st.differ >= STEADY_POLLS) {
          st.on = raw;
          st.byButton = byButton;
          st.differ = 0;
          events.push({ pad: pad.index, action, pressed: raw });
        }
      }
    }
    for (const [index, states] of this.pads) {
      if (seen.has(index)) continue;
      for (const [action, st] of states) {
        if (st.on) events.push({ pad: index, action, pressed: false });
      }
      this.pads.delete(index);
    }
    return events;
  }

  /** The actions a pad holds now. */
  public held(pad: number): Action[] {
    const states = this.pads.get(pad);
    if (!states) return [];
    return [...states].filter(([, st]) => st.on).map(([a]) => a);
  }

  /** Forgets every pad's state without events (after binding by pressing). */
  public reset(pads: readonly PadSnapshot[], bindingsOf: (pad: PadSnapshot) => PadBindings): void {
    this.pads.clear();
    // What is held now counts as already held: no press when the binding screen lets go
    for (const pad of pads) {
      const states = new Map<Action, ActionState>();
      const b = bindingsOf(pad);
      for (const action of ACTIONS) {
        const active = b[action].filter((i) => isInputActive(pad, i));
        states.set(action, {
          on: active.length > 0,
          byButton: active.some((i) => i.kind === "button"),
          differ: 0,
        });
      }
      this.pads.set(pad.index, states);
    }
  }
}

/**
 * Binding by pressing: the first input that moved since `rest` (the pad as it was when binding
 * began). A button newly pressed; a hat (an axis resting outside -1..1) moved to up, down, left
 * or right; an axis moved past `CAPTURE_AXIS_TRAVEL` from rest, in that direction.
 */
export function capturedInput(rest: PadSnapshot, now: PadSnapshot): PadInput | null {
  for (let i = 0; i < now.buttons.length; i++) {
    if (now.buttons[i]?.pressed && !rest.buttons[i]?.pressed) return button(i);
  }
  for (let i = 0; i < now.axes.length; i++) {
    const before = rest.axes[i] ?? 0;
    const v = now.axes[i] ?? 0;
    if (Math.abs(before) > 1.05) {
      const position = hatPosition(v);
      if (position !== null && CARDINAL[position]) return hat(i, CARDINAL[position]);
      continue;
    }
    if (Math.abs(v - before) > CAPTURE_AXIS_TRAVEL && Math.abs(v) > CAPTURE_AXIS_TRAVEL) {
      return axis(i, v < 0 ? -1 : 1);
    }
  }
  return null;
}

/** The pads connected now, in their order (player one's first), as plain copies. */
export function connectedPads(): PadSnapshot[] {
  if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return [];
  const out: PadSnapshot[] = [];
  for (const gp of navigator.getGamepads() ?? []) {
    if (!gp || gp.connected === false) continue;
    out.push({
      id: gp.id,
      index: gp.index,
      mapping: gp.mapping,
      buttons: Array.from(gp.buttons, (b) => ({ pressed: b.pressed, value: b.value })),
      axes: Array.from(gp.axes),
    });
  }
  return out.sort((a, b) => a.index - b.index);
}

/** Which player a pad plays for when each player has their own: the first pad 1, the second 2. */
export function playerOfPad(pads: readonly PadSnapshot[], padIndex: number): 1 | 2 | null {
  const position = pads.findIndex((p) => p.index === padIndex);
  return position === 0 ? 1 : position === 1 ? 2 : null;
}
