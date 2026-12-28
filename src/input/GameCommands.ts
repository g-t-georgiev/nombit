import type GameEngine from "../game/GameEngine";
import type { GameRunner } from "../game/GameRunner";
import type { LabTab } from "../components/LabPanel";
import { practiceBlockedBy } from "../game/practiceActions";
import { isMoveAction } from "./actions";
import type { Controls } from "./controls";
import { playerOfPad } from "./gamepad";
import type { InputCommand } from "./InputController";
import {
  activatesOnEnter,
  adjustFocus,
  confirmFocus,
  moveFocus,
  openPanel,
  ownsArrowKeys,
} from "./menuFocus";

/** What the page does for the commands: its panels, the manual, the turbo button. */
export interface PageActions {
  /** The manual is open: its page has the keyboard (search, scrolling), the game none. */
  docsOpen(): boolean;
  /** Closes the manual (a pad's Back: a pad has no other way out of it). */
  closeDocs(): void;
  anyPanelOpen(): boolean;
  labOpen(): boolean;
  togglePause(): void;
  closeAllPanels(): void;
  toggleLab(tab: LabTab): void;
  toggleOptions(): void;
  toggleTurbo(): void;
  exitReplay(): void;
  refresh(): void;
}

/**
 * The game's command handler: what a command does now, whichever device sent it. Steering,
 * starting and coins (the cabinet), moving through an open panel, the replay viewer, pausing,
 * the Lab, rewind, an intermission skipped. Returns whether the command did anything.
 */
export class GameCommands {
  constructor(
    private readonly engine: () => GameEngine | null,
    private readonly runner: () => GameRunner | null,
    private readonly page: () => PageActions,
    private readonly controls: Controls
  ) {}

  public readonly handle = (input: InputCommand): boolean => {
    const { command, pressed, source } = input;
    const engine = this.engine();
    const runner = this.runner();
    if (!engine || !runner) return false;
    const page = this.page();
    const event = source.device === "keyboard" ? source.event : null;

    // A direction let go (only matters with joystick feel on)
    if (!pressed) {
      if (isMoveAction(command)) engine.releaseInputDirection(command);
      return false;
    }

    // The manual has the keyboard; a pad's Back closes it
    if (page.docsOpen()) {
      if (source.device === "pad" && command === "BACK" && pressed) {
        page.closeDocs();
        return true;
      }
      return false;
    }

    // Arrow keys and Space don't scroll the page, unless a focused control uses them
    if (
      event &&
      (event.key === " " || event.key.startsWith("Arrow")) &&
      !ownsArrowKeys(event.target)
    ) {
      event.preventDefault();
    }

    switch (command) {
      case "DEBUG_OVERLAY":
        engine.settings.debugOverlay = !engine.settings.debugOverlay;
        runner.renderer?.render(engine);
        page.refresh();
        return true;
      case "STEP_FRAME":
        runner.stepWhilePaused(1);
        page.refresh();
        return true;
      case "STEP_MODE": {
        // Next mode change: a scatter/chase switch, or frightened starting or ending
        const wave = engine.timerController.waveIndex;
        const fright = engine.frightenedGlobalTimer > 0;
        runner.stepWhilePaused(
          20 * 60 * 60,
          () =>
            engine.timerController.waveIndex !== wave || engine.frightenedGlobalTimer > 0 !== fright
        );
        page.refresh();
        return true;
      }
      case "TAP":
        return this.tap();
    }

    const panel = page.anyPanelOpen() ? openPanel() : null;

    // Watching a replay: Pause plays/pauses it, Back leaves (an open panel closes first)
    const viewer = runner.viewer;
    if (viewer.state.active && !panel && (command === "PAUSE" || command === "BACK")) {
      if (command === "PAUSE") {
        if (viewer.state.playing) viewer.pause();
        else viewer.play();
      } else {
        page.exitReplay();
      }
      page.refresh();
      return true;
    }

    // An open panel: the directions, Confirm and Back move through it. Keys a focused slider,
    // list or text field uses itself stay theirs, as Enter on a button does
    if (panel) {
      const target = event?.target ?? null;
      if (isMoveAction(command)) {
        if (ownsArrowKeys(target)) return false;
        if (command === "UP" || command === "DOWN") moveFocus(panel, command === "DOWN" ? 1 : -1);
        else adjustFocus(panel, command === "RIGHT" ? 1 : -1);
        return true;
      }
      if (command === "CONFIRM") {
        if (target instanceof Node && panel.contains(target) && activatesOnEnter(target)) {
          return false;
        }
        confirmFocus(panel);
        return true;
      }
      if (command === "BACK") {
        page.closeAllPanels();
        return true;
      }
    }

    // The cabinet, as in MAME: a coin (coin mode); start from the attract loop or start screen
    const cabinet = runner.cabinet;
    if (command === "COIN") return !cabinet.freePlay && this.insertCoin();
    if (
      (command === "START_1P" || command === "START_2P" || command === "CONFIRM") &&
      cabinet.state !== "GAME" &&
      !panel
    ) {
      return this.start(command === "START_2P" ? 2 : 1);
    }

    // An intermission that may be skipped: Confirm, Start or Pause skips it (rather than pausing)
    if (
      (command === "CONFIRM" || command === "START_1P" || command === "PAUSE") &&
      engine.intermission?.skippable &&
      !engine.paused &&
      !panel &&
      runner.skipIntermission()
    ) {
      page.refresh();
      return true;
    }

    if (isMoveAction(command)) {
      // Each player their own pad: the other player's pad doesn't steer
      if (
        source.device === "pad" &&
        this.controls.padPerPlayer &&
        cabinet.players === 2 &&
        playerOfPad(source.pads, source.pad) !== cabinet.currentPlayer
      ) {
        return false;
      }
      const timeStamp =
        event?.timeStamp ?? ("timeStamp" in source ? source.timeStamp : performance.now());
      runner.latency.onInput(timeStamp);
      engine.setInputDirection(command);
      return true;
    }

    switch (command) {
      case "PAUSE":
      case "BACK": // nothing open (an open panel closed above): pause or resume
        page.togglePause();
        return true;
      case "TURBO":
        page.toggleTurbo();
        return true;
      case "LEARN":
        page.toggleLab("LEARN");
        return true;
      case "PRACTICE":
        page.toggleLab("PRACTICE");
        return true;
      case "OPTIONS":
        page.toggleOptions();
        return true;
      case "REWIND":
        return this.rewind();
      default:
        return false;
    }
  };

  /** Start from the attract loop or the start screen: 1 or 2 players. */
  private start(players: 1 | 2): boolean {
    const runner = this.runner();
    if (!runner?.cabinet.pressStart(players)) return false;
    runner.flush();
    this.page().refresh();
    return true;
  }

  /** A coin (coin mode): one more credit, with its sound. */
  private insertCoin(): boolean {
    const runner = this.runner();
    if (!runner?.cabinet.insertCoin()) return false;
    runner.sound.happened("COIN");
    runner.flush();
    this.page().refresh();
    return true;
  }

  /**
   * A tap or click on the screen: during an intermission it skips it; outside a game it starts
   * (free play, the start screen) or puts a coin in (coin mode's attract loop), so touch devices
   * can play either way. During a game it does nothing.
   */
  private tap(): boolean {
    const runner = this.runner();
    if (!runner) return false;
    if (runner.skipIntermission()) {
      this.page().refresh();
      return true;
    }
    const cabinet = runner.cabinet;
    if (cabinet.state === "GAME") return false;
    if (cabinet.state === "ATTRACT" && !cabinet.freePlay) return this.insertCoin();
    return this.start(1);
  }

  /** Rewind: in the Lab, 2 s back; on a panel after a game over, to before the death. */
  private rewind(): boolean {
    const engine = this.engine();
    const runner = this.runner();
    const page = this.page();
    // Rewind is for a game being played: not the demo, not a watched replay
    if (!engine || practiceBlockedBy(runner ?? undefined)) return false;
    if (page.labOpen()) {
      // In the Lab: scrub back 2 s; "Resume from Here" (or closing the Lab) plays on
      engine.timeline.rewindSeconds(2);
      page.refresh();
      return true;
    }
    if (page.anyPanelOpen()) {
      // E.g. the Restart panel after a game over: back to 2 s before the fatal collision,
      // then hold there (your pause) with the board in view; press Pause when ready.
      // The round phase, not playState: an open panel makes playState read "PAUSED"
      if (engine.phase === "GAME_OVER" || engine.phase.startsWith("DEATH_")) {
        engine.timeline.rewindBeforeDeath(2);
      } else {
        engine.timeline.rewindSeconds(2);
      }
      engine.timeline.resume();
      runner?.setPaused("user", true);
      page.refresh();
      return true;
    }
    return false;
  }
}
