import { describe, expect, it } from "vite-plus/test";
import {
  type CommandHandler,
  type InputAdapter,
  InputController,
} from "../../../src/input/InputController";
import { brief, recorder } from "./fakes";

/** An adapter that records its life and sends a command on each poll. */
class Probe implements InputAdapter {
  public readonly device = "touch" as const;
  public log: string[] = [];
  private send: CommandHandler | null = null;
  connect(send: CommandHandler) {
    this.send = send;
    this.log.push("connect");
  }
  disconnect() {
    this.send = null;
    this.log.push("disconnect");
  }
  poll() {
    this.send?.({ command: "TAP", pressed: true, source: { device: "touch", timeStamp: 0 } });
  }
}

describe("The input controller", () => {
  it("connects each adapter to the one handler, polls them, and lets them go", () => {
    const rec = recorder();
    const controller = new InputController(rec.send);
    const a = controller.add(new Probe());
    const b = controller.add(new Probe());
    controller.poll();
    expect(brief(rec.sent)).toEqual([
      ["TAP", true],
      ["TAP", true],
    ]);
    controller.remove(a);
    controller.poll();
    expect(rec.sent).toHaveLength(3);
    controller.dispose();
    controller.poll();
    expect(rec.sent).toHaveLength(3);
    expect(a.log).toEqual(["connect", "disconnect"]);
    expect(b.log).toEqual(["connect", "disconnect"]);
  });
});
