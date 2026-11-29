import { describe, expect, it } from "vite-plus/test";
import {
  DEFAULT_KEYS,
  actionForKey,
  bindKey,
  keyLabel,
  loadKeys,
  unbindKey,
} from "../../../src/input/keyboard";
import { KeyboardAdapter } from "../../../src/input/adapters";
import { Controls } from "../../../src/input/controls";
import { FakeTarget, brief, key, recorder } from "./fakes";

describe("Keyboard bindings: every action", () => {
  it("defaults: arrows and WASD steer, Enter confirms, Space pauses, letters in either case", () => {
    expect(actionForKey(DEFAULT_KEYS, "ArrowLeft")).toBe("LEFT");
    expect(actionForKey(DEFAULT_KEYS, "W")).toBe("UP");
    expect(actionForKey(DEFAULT_KEYS, "Enter")).toBe("CONFIRM");
    expect(actionForKey(DEFAULT_KEYS, " ")).toBe("PAUSE");
    expect(actionForKey(DEFAULT_KEYS, "5")).toBe("COIN");
    expect(actionForKey(DEFAULT_KEYS, "x")).toBeNull();
    expect(keyLabel(" ")).toBe("Space");
  });

  it("binding moves a key: it never means two actions; the defaults stay as they are", () => {
    const next = bindKey(DEFAULT_KEYS, "UP", "t")!; // T was Turbo's
    expect(actionForKey(next, "T")).toBe("UP");
    expect(next.TURBO).toEqual([]);
    expect(DEFAULT_KEYS.TURBO).toEqual(["t"]);
  });

  it("refuses the keys kept for the game, and Back keeps its Escape", () => {
    expect(bindKey(DEFAULT_KEYS, "UP", "Escape")).toBeNull();
    expect(bindKey(DEFAULT_KEYS, "UP", "Tab")).toBeNull();
    expect(unbindKey(DEFAULT_KEYS, "BACK", "Escape").BACK).toEqual(["Escape"]);
    expect(unbindKey(DEFAULT_KEYS, "UP", "w").UP).toEqual(["ArrowUp"]);
  });

  it("keeps movement keys saved before actions existed", () => {
    const store = new Map<string, string>([
      [
        "game.keyBindings",
        JSON.stringify({ UP: ["i", ""], DOWN: ["k", ""], LEFT: ["j", ""], RIGHT: ["l", ""] }),
      ],
    ]);
    const old = globalThis.localStorage;
    globalThis.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    } as unknown as Storage;
    try {
      const keys = loadKeys();
      expect(keys.UP).toEqual(["i"]);
      expect(keys.CONFIRM).toEqual(["Enter"]);
      expect(keys.BACK).toEqual(["Escape"]);
    } finally {
      globalThis.localStorage = old;
    }
  });
});

describe("The keyboard adapter", () => {
  function setup(devKeys = false) {
    const target = new FakeTarget();
    const controls = new Controls(false);
    const rec = recorder((c) => c.command !== "TURBO");
    const adapter = new KeyboardAdapter(controls, target, devKeys);
    adapter.connect(rec.send);
    return { target, controls, rec, adapter };
  }

  it("sends a key's action, pressed and (directions) let go, through the bindings", () => {
    const { target, controls, rec } = setup();
    target.fire("keydown", key("ArrowLeft"));
    target.fire("keyup", key("ArrowLeft"));
    target.fire("keyup", key("Enter")); // only directions are let go
    controls.setKeys(bindKey(controls.keys, "UP", "i")!);
    target.fire("keydown", key("I"));
    expect(brief(rec.sent)).toEqual([
      ["LEFT", true],
      ["LEFT", false],
      ["UP", true],
    ]);
  });

  it("a held key repeats for the directions only; a handled key's default is stopped", () => {
    const { target, rec } = setup();
    const enter = key("Enter", true);
    target.fire("keydown", enter);
    expect(rec.sent).toEqual([]);
    const left = key("ArrowLeft", true);
    target.fire("keydown", left);
    expect(left.prevented).toBe(true);
    const t = key("t");
    target.fire("keydown", t);
    expect(t.prevented).toBe(false); // the handler said it did nothing
  });

  it("the dev keys only in dev builds, and nothing once disconnected", () => {
    const dev = setup(true);
    dev.target.fire("keydown", key("F1"));
    expect(brief(dev.rec.sent)).toEqual([["DEBUG_OVERLAY", true]]);
    const live = setup(false);
    live.target.fire("keydown", key("F1"));
    expect(live.rec.sent).toEqual([]);
    live.adapter.disconnect();
    expect(live.target.count("keydown")).toBe(0);
  });
});
