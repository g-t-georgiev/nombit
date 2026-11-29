import { describe, expect, it } from "vite-plus/test";
import {
  PadReader,
  STANDARD_PROFILE,
  STEADY_POLLS,
  UNMAPPED_PROFILE,
  bindPadInput,
  builtInProfile,
  capturedInput,
  hatPosition,
  isInputActive,
  padModelKey,
  playerOfPad,
} from "../../../src/input/gamepad";
import { pad } from "./fakePad";
import type { PadSnapshot } from "../../../src/input/gamepad";
import type { InputCommand } from "../../../src/input/InputController";
import { GamepadAdapter } from "../../../src/input/adapters";
import { Controls } from "../../../src/input/controls";
import { FakeTarget, brief, recorder } from "./fakes";

describe("Gamepads: any pad", () => {
  it("a standard pad: the D-pad buttons and the left stick past 40%", () => {
    const standard = pad({ mapping: "standard", pressed: [12] });
    expect(builtInProfile(standard)).toBe(STANDARD_PROFILE);
    expect(STANDARD_PROFILE.UP.some((i) => isInputActive(standard, i))).toBe(true);
    const stick = pad({ mapping: "standard", axesAt: { 0: -0.5 } });
    expect(STANDARD_PROFILE.LEFT.some((i) => isInputActive(stick, i))).toBe(true);
    const drift = pad({ mapping: "standard", axesAt: { 0: -0.3 } });
    expect(STANDARD_PROFILE.LEFT.some((i) => isInputActive(drift, i))).toBe(false);
  });

  it("an unmapped pad with a hat on axis 9: each direction, diagonals counting for both", () => {
    expect(hatPosition(3.2857)).toBeNull(); // at rest
    expect(hatPosition(-1)).toBe(0); // up
    expect(hatPosition(-0.4286)).toBe(2); // right
    expect(hatPosition(0.7143)).toBe(6); // left
    const upRight = pad({ axesAt: { 9: -0.7143 } });
    expect(builtInProfile(upRight)).toBe(UNMAPPED_PROFILE);
    const held = (["UP", "DOWN", "LEFT", "RIGHT"] as const).filter((a) =>
      UNMAPPED_PROFILE[a].some((i) => isInputActive(upRight, i))
    );
    expect(held).toEqual(["UP", "RIGHT"]);
  });

  it("buttons count at once; sticks and hats once steady, so noise doesn't steer", () => {
    const reader = new PadReader();
    const of = () => UNMAPPED_PROFILE;
    expect(reader.read([pad({ pressed: [0] })], of)).toEqual([
      { pad: 0, action: "CONFIRM", pressed: true },
    ]);
    expect(reader.read([pad()], of)).toEqual([{ pad: 0, action: "CONFIRM", pressed: false }]);
    // One poll of noise on the hat: nothing
    expect(reader.read([pad({ axesAt: { 9: -1 } })], of)).toEqual([]);
    expect(reader.read([pad()], of)).toEqual([]);
    // Held: it counts on the STEADY_POLLS-th poll
    for (let i = 1; i < STEADY_POLLS; i++) reader.read([pad({ axesAt: { 9: -1 } })], of);
    expect(reader.read([pad({ axesAt: { 9: -1 } })], of)).toEqual([
      { pad: 0, action: "UP", pressed: true },
    ]);
    expect(reader.held(0)).toEqual(["UP"]);
    // The pad goes away: what it held is let go
    expect(reader.read([], of)).toEqual([{ pad: 0, action: "UP", pressed: false }]);
  });

  it("binding by pressing: a button, a hat direction, an axis direction, from where it rested", () => {
    const rest = pad({ axesAt: { 5: -1 } }); // a trigger resting at -1
    expect(capturedInput(rest, pad({ axesAt: { 5: -1 }, pressed: [3] }))).toEqual({
      kind: "button",
      index: 3,
    });
    expect(capturedInput(rest, pad({ axesAt: { 5: -1, 9: 0.1429 } }))).toEqual({
      kind: "hat",
      axis: 9,
      dir: "DOWN",
    });
    expect(capturedInput(rest, pad({ axesAt: { 5: 1 } }))).toEqual({
      kind: "axis",
      index: 5,
      sign: 1,
    });
    expect(capturedInput(rest, pad({ axesAt: { 5: -1, 1: 0.3 } }))).toBeNull(); // too little
  });

  it("an input bound to an action leaves its old one", () => {
    const next = bindPadInput(STANDARD_PROFILE, "TURBO", { kind: "button", index: 0 });
    expect(next.TURBO).toEqual([{ kind: "button", index: 0 }]);
    expect(next.CONFIRM).toEqual([]);
    expect(STANDARD_PROFILE.CONFIRM).toEqual([{ kind: "button", index: 0 }]);
  });

  it("bindings are kept per controller model, however the browser names it", () => {
    const chrome = padModelKey({
      id: "Xbox 360 Controller (XInput STANDARD GAMEPAD Vendor: 045e Product: 028e)",
      mapping: "standard",
    });
    const firefox = padModelKey({ id: "45e-28e-Xbox 360 Controller", mapping: "standard" });
    expect(chrome).toBe("standard:045e:028e");
    expect(firefox).toBe(chrome);
    expect(padModelKey({ id: "My Pad", mapping: "" })).toBe("unmapped:My Pad");
  });

  it("each player their own pad: the first connected for player one, the second for two", () => {
    const pads = [pad({ index: 2 }), pad({ index: 0 })].sort((a, b) => a.index - b.index);
    expect(playerOfPad(pads, 0)).toBe(1);
    expect(playerOfPad(pads, 2)).toBe(2);
    expect(playerOfPad(pads, 5)).toBeNull();
  });
});

describe("The gamepad adapter", () => {
  function setup(pads: () => PadSnapshot[], consumes?: (c: InputCommand) => boolean) {
    const events = new FakeTarget();
    const controls = new Controls(false);
    const rec = recorder(consumes);
    let reads = 0;
    const adapter = new GamepadAdapter(
      controls,
      () => {
        reads++;
        return pads();
      },
      events
    );
    adapter.connect(rec.send);
    return { events, controls, rec, adapter, reads: () => reads };
  }

  it("doesn't read the Gamepad API until the browser announces a pad", () => {
    let now: PadSnapshot[] = [];
    const { events, adapter, reads } = setup(() => now);
    const atConnect = reads();
    for (let i = 0; i < 10; i++) adapter.poll();
    expect(reads()).toBe(atConnect);
    now = [pad({ mapping: "standard" })];
    events.fire("gamepadconnected");
    adapter.poll();
    expect(reads()).toBe(atConnect + 1);
    // Gone: one more read lets go of what it held, then none
    now = [];
    events.fire("gamepaddisconnected");
    adapter.poll();
    adapter.poll();
    expect(reads()).toBe(atConnect + 2);
  });

  it("Start starts a game where it can, and pauses only where it can't", () => {
    let now = [pad({ mapping: "standard" })];
    // Start's first action (start, 1 player) is taken: no pause from the same press
    const taken = setup(
      () => now,
      (c) => c.command === "START_1P"
    );
    taken.events.fire("gamepadconnected");
    taken.adapter.poll();
    now = [pad({ mapping: "standard", pressed: [9] })];
    taken.adapter.poll();
    expect(brief(taken.rec.sent)).toEqual([["START_1P", true]]);
    // In a game it does nothing: the pause is tried next
    now = [pad({ mapping: "standard" })];
    const inGame = setup(
      () => now,
      (c) => c.command === "PAUSE"
    );
    inGame.events.fire("gamepadconnected");
    inGame.adapter.poll();
    now = [pad({ mapping: "standard", pressed: [9] })];
    inGame.adapter.poll();
    expect(brief(inGame.rec.sent)).toEqual([
      ["START_1P", true],
      ["PAUSE", true],
    ]);
  });

  it("a diagonal let go on one side steers the side still held", () => {
    let now = [pad({ mapping: "standard", pressed: [12, 15] })]; // up and right
    const { events, adapter, rec } = setup(() => now);
    events.fire("gamepadconnected");
    adapter.poll();
    now = [pad({ mapping: "standard", pressed: [15] })];
    adapter.poll();
    expect(brief(rec.sent)).toEqual([
      ["UP", true],
      ["RIGHT", true],
      ["UP", false],
      ["RIGHT", true],
    ]);
  });

  it("while the Options panel binds by pressing, the pads send nothing", () => {
    let now = [pad({ mapping: "standard" })];
    const { events, controls, adapter, rec } = setup(() => now);
    events.fire("gamepadconnected");
    controls.setCapturing(true);
    now = [pad({ mapping: "standard", pressed: [0] })];
    adapter.poll();
    controls.setCapturing(false);
    adapter.poll(); // still held: it was counted as held, not pressed again
    expect(rec.sent).toEqual([]);
  });
});
