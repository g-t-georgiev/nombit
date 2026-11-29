import { describe, expect, it } from "vite-plus/test";
import GameEngine from "../../../src/game/GameEngine";
import { GameRunner } from "../../../src/game/GameRunner";
import { GameCommands, type PageActions } from "../../../src/input/GameCommands";
import { Controls } from "../../../src/input/controls";
import type { Command, CommandSource } from "../../../src/input/InputController";
import { pad } from "./fakePad";

/** The game's handler on a real engine and runner; the page is a stand-in that records. */
function setup() {
  const engine = new GameEngine(0);
  const runner = new GameRunner(engine);
  const controls = new Controls(false);
  const calls: string[] = [];
  const page: PageActions = {
    docsOpen: () => false,
    closeDocs: () => calls.push("closeDocs"),
    anyPanelOpen: () => false,
    labOpen: () => false,
    togglePause: () => calls.push("pause"),
    closeAllPanels: () => calls.push("close"),
    toggleLab: (tab) => calls.push(`lab:${tab}`),
    toggleOptions: () => calls.push("options"),
    toggleTurbo: () => calls.push("turbo"),
    exitReplay: () => calls.push("exitReplay"),
    refresh: () => {},
  };
  let pageNow = page;
  const commands = new GameCommands(
    () => engine,
    () => runner,
    () => pageNow,
    controls
  );
  const touch: CommandSource = { device: "touch", timeStamp: 0 };
  const send = (command: Command, source: CommandSource = touch, pressed = true) =>
    commands.handle({ command, pressed, source });
  return {
    engine,
    runner,
    controls,
    calls,
    send,
    setPage: (over: Partial<PageActions>) => (pageNow = { ...page, ...over }),
  };
}

describe("The game's commands, whichever device sent them", () => {
  it("in the attract loop: Confirm and Start start a game, 2 players with Start 2", () => {
    const { runner, send } = setup();
    runner.cabinet.enterAttract();
    expect(send("START_2P")).toBe(true);
    expect(runner.cabinet.players).toBe(2);
    runner.cabinet.enterAttract();
    expect(send("CONFIRM")).toBe(true);
    expect(runner.cabinet.players).toBe(1);
    expect(runner.cabinet.state).toBe("GAME");
  });

  it("a coin counts in coin mode only; a tap puts one in from coin mode's attract loop", () => {
    const { runner, send } = setup();
    expect(send("COIN")).toBe(false); // free play
    runner.cabinet.freePlay = false;
    runner.cabinet.enterAttract();
    expect(send("TAP")).toBe(true);
    expect(runner.cabinet.credits).toBe(1);
    expect(send("COIN")).toBe(true);
    expect(runner.cabinet.credits).toBe(2);
  });

  it("in a game: directions steer, Start and taps do nothing, Pause and Back pause", () => {
    const { engine, calls, send } = setup();
    expect(send("LEFT")).toBe(true);
    expect(engine.player.nextDir).toBe("LEFT");
    expect(send("START_1P")).toBe(false);
    expect(send("TAP")).toBe(false);
    send("PAUSE");
    send("BACK");
    send("TURBO");
    send("LEARN");
    send("OPTIONS");
    expect(calls).toEqual(["pause", "pause", "turbo", "lab:LEARN", "options"]);
  });

  it("joystick feel: letting go of a direction cancels the turn not yet taken", () => {
    const { engine, send } = setup();
    engine.settings.releaseClearsBuffer = true;
    send("UP");
    send("UP", undefined, false);
    expect(engine.player.nextDir).not.toBe("UP");
  });

  it("each player their own pad: the other player's pad doesn't steer", () => {
    const { engine, runner, controls, send } = setup();
    runner.cabinet.enterAttract();
    runner.cabinet.pressStart(2);
    const pads = [pad({ index: 0 }), pad({ index: 1 })];
    const fromPad = (index: number): CommandSource => ({ device: "pad", pad: index, pads });
    expect(send("LEFT", fromPad(1))).toBe(true); // any pad, by default
    controls.setPadPerPlayer(true);
    expect(send("RIGHT", fromPad(1))).toBe(false); // player two's pad, player one's turn
    expect(engine.player.nextDir).toBe("LEFT");
    expect(send("RIGHT", fromPad(0))).toBe(true);
  });

  it("the manual has the keyboard; a pad's Back closes it", () => {
    const { calls, send, setPage } = setup();
    setPage({ docsOpen: () => true });
    expect(send("LEFT")).toBe(false);
    expect(send("BACK", { device: "pad", pad: 0, pads: [pad()] })).toBe(true);
    expect(calls).toEqual(["closeDocs"]);
  });
});
