import { describe, expect, it } from "vite-plus/test";
import { SWIPE_MIN_PX, ScreenDpadAdapter, TouchAdapter } from "../../../src/input/adapters";
import { brief, recorder } from "./fakes";

describe("The touch adapter (touch and clicks on the screen)", () => {
  it("a swipe steers along its longer movement; a short one, or a click, is a tap", () => {
    const rec = recorder();
    const touch = new TouchAdapter();
    touch.connect(rec.send);
    touch.touchStart(100, 100);
    touch.touchEnd(100 + SWIPE_MIN_PX + 5, 110, 1);
    touch.touchStart(100, 100);
    touch.touchEnd(95, 40, 2);
    touch.touchStart(100, 100);
    touch.touchEnd(100 + SWIPE_MIN_PX, 100, 3); // not past the minimum: a tap
    touch.click(4);
    expect(brief(rec.sent)).toEqual([
      ["RIGHT", true],
      ["UP", true],
      ["TAP", true],
      ["TAP", true],
    ]);
  });

  it("an end without a start sends nothing", () => {
    const rec = recorder();
    const touch = new TouchAdapter();
    touch.connect(rec.send);
    touch.touchEnd(0, 0, 1);
    expect(rec.sent).toEqual([]);
  });
});

describe("The on-screen D-pad adapter", () => {
  it("its buttons steer; disconnected, they do nothing", () => {
    const rec = recorder();
    const dpad = new ScreenDpadAdapter();
    dpad.connect(rec.send);
    dpad.press("DOWN", 5);
    dpad.disconnect();
    dpad.press("UP", 6);
    expect(brief(rec.sent)).toEqual([["DOWN", true]]);
    expect(rec.sent[0].source).toEqual({ device: "screen-dpad", timeStamp: 5 });
  });
});
