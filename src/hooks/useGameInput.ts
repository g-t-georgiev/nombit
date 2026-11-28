import { type MutableRefObject, useEffect, useRef } from "react";
import type React from "react";
import type GameEngine from "../game/GameEngine";
import type { GameRunner } from "../game/GameRunner";
import type { Direction } from "../types";
import type { LabTab } from "../components/LabPanel";
import { practiceBlockedBy } from "../game/practiceActions";
import { type KeyBindings, directionForKey } from "../utils/keyBindings";

/** What the keys do besides moving; read through a ref so the handler is registered once. */
export interface InputActions {
  /** The manual is open: its page has the keyboard (search, scrolling), the game none. */
  docsOpen: () => boolean;
  anyPanelOpen: () => boolean;
  labOpen: () => boolean;
  togglePause: () => void;
  closeAllPanels: () => void;
  toggleLab: (tab: LabTab) => void;
  toggleTurbo: () => void;
  exitReplay: () => void;
  refresh: () => void;
}

/**
 * All player input (plan M3): the keyboard (remappable movement keys first, then the shortcuts,
 * and the dev keys), touch swipes, and the gamepad (polled before every tick). Inputs are stamped
 * for the latency readout.
 */
export function useGameInput(
  engineRef: MutableRefObject<GameEngine | null>,
  runnerRef: MutableRefObject<GameRunner | null>,
  bindingsRef: MutableRefObject<KeyBindings>,
  actions: InputActions
) {
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  /** Start from the attract loop (a key, a tap, a click, the gamepad's start): 1 or 2 players. */
  const startFromAttract = (players: 1 | 2 = 1) => {
    const runner = runnerRef.current;
    if (runner?.cabinet.pressStart(players)) {
      runner.flush();
      actionsRef.current.refresh();
    }
  };
  const startRef = useRef(startFromAttract);
  startRef.current = startFromAttract;

  /** A coin (coin mode): one more credit, with its sound. */
  const insertCoin = () => {
    const runner = runnerRef.current;
    if (runner?.cabinet.insertCoin()) {
      runner.sound.playCoin();
      runner.flush();
      actionsRef.current.refresh();
    }
  };
  const coinRef = useRef(insertCoin);
  coinRef.current = insertCoin;

  /**
   * A tap or click on the game outside a game: on the start screen it starts; in the attract loop
   * it starts (free play) or puts a coin in (coin mode), so touch devices can play either way.
   */
  const tapOutsideGame = () => {
    const runner = runnerRef.current;
    // During an intermission, a tap or click skips it
    if (runner?.skipIntermission()) {
      actionsRef.current.refresh();
      return;
    }
    const cabinet = runner?.cabinet;
    if (!cabinet || cabinet.state === "GAME") return;
    if (cabinet.state === "ATTRACT" && !cabinet.freePlay) coinRef.current();
    else startRef.current();
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;
      const act = actionsRef.current;
      if (act.docsOpen()) return;

      // No page scrolling on the arrow keys or Space
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) {
        e.preventDefault();
      }

      // Watching a replay: Space plays/pauses it, Escape leaves (or closes an open panel first)
      const viewer = runnerRef.current?.viewer;
      if (viewer?.state.active && !act.anyPanelOpen() && (e.key === " " || e.key === "Escape")) {
        if (e.key === " ") {
          if (viewer.state.playing) viewer.pause();
          else viewer.play();
        } else {
          act.exitReplay();
        }
        act.refresh();
        return;
      }

      // Dev builds: debug overlay (F1) and frame stepping while paused (plan T1, T3)
      if (import.meta.env.DEV) {
        const runner = runnerRef.current;
        if (e.key === "F1") {
          e.preventDefault(); // not the browser's help page
          engine.settings.debugOverlay = !engine.settings.debugOverlay;
          runner?.renderer?.render(engine);
          act.refresh();
          return;
        }
        if (runner && (e.key === "." || e.key === ">")) {
          if (e.key === ".") {
            runner.stepWhilePaused(1);
          } else {
            // Next mode change: a scatter/chase switch, or frightened starting or ending
            const wave = engine.timerController.waveIndex;
            const fright = engine.frightenedGlobalTimer > 0;
            runner.stepWhilePaused(
              20 * 60 * 60,
              () =>
                engine.timerController.waveIndex !== wave ||
                engine.frightenedGlobalTimer > 0 !== fright
            );
          }
          act.refresh();
          return;
        }
      }

      // The cabinet's keys, as in MAME: 5 puts a coin in (coin mode); 1 or Enter starts a
      // one-player game from the attract loop or the start screen, 2 a two-player one
      const cabinet = runnerRef.current?.cabinet;
      if (e.key === "5" && cabinet && !cabinet.freePlay) {
        insertCoin();
        return;
      }
      if (
        cabinet &&
        cabinet.state !== "GAME" &&
        !act.anyPanelOpen() &&
        (e.key === "Enter" || e.key === "1" || e.key === "2")
      ) {
        e.preventDefault();
        startFromAttract(e.key === "2" ? 2 : 1);
        return;
      }

      // An intermission that may be skipped: Space or Enter skips it (rather than pausing)
      if (
        (e.key === " " || e.key === "Enter") &&
        engine.intermission?.skippable &&
        !engine.paused &&
        !act.anyPanelOpen() &&
        runnerRef.current?.skipIntermission()
      ) {
        e.preventDefault();
        act.refresh();
        return;
      }

      // Movement keys (remappable, Options panel) come before the letter shortcuts
      const moveDir = directionForKey(bindingsRef.current, e.key);
      if (moveDir) {
        e.preventDefault();
        runnerRef.current?.latency.onInput(e.timeStamp);
        engine.setInputDirection(moveDir);
        return;
      }

      switch (e.key) {
        case " ":
          act.togglePause();
          break;
        case "Escape":
          // Close what is open; with nothing open, pause or resume
          if (act.anyPanelOpen()) act.closeAllPanels();
          else act.togglePause();
          break;
        case "t":
        case "T":
          act.toggleTurbo();
          break;
        case "l":
        case "L":
          act.toggleLab("LEARN");
          break;
        case "p":
        case "P":
          act.toggleLab("PRACTICE");
          break;
        case "r":
        case "R":
          // Rewind is for a game being played: not the demo, not a watched replay
          if (practiceBlockedBy(runnerRef.current ?? undefined)) break;
          if (act.labOpen()) {
            // In the Lab: scrub back 2 s; "Resume from Here" (or closing the Lab) plays on
            engine.timeline.rewindSeconds(2);
            act.refresh();
          } else if (act.anyPanelOpen()) {
            // E.g. the Restart panel after a game over: back to 2 s before the fatal collision,
            // then hold there (your pause) with the board in view; press Space when ready.
            // The round phase, not playState: an open panel makes playState read "PAUSED"
            if (engine.phase === "GAME_OVER" || engine.phase.startsWith("DEATH_")) {
              engine.timeline.rewindBeforeDeath(2);
            } else {
              engine.timeline.rewindSeconds(2);
            }
            engine.timeline.resume();
            runnerRef.current?.setPaused("user", true);
            act.refresh();
          }
          break;
      }
    };

    // Letting go of a direction (only matters with "release clears the turn")
    const handleKeyUp = (e: KeyboardEvent) => {
      const dir = directionForKey(bindingsRef.current, e.key);
      if (dir) engineRef.current?.releaseInputDirection(dir);
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [engineRef, runnerRef, bindingsRef]);

  // Touch swipes
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - touchStartRef.current.x;
    const dy = touch.clientY - touchStartRef.current.y;
    const tap = Math.max(Math.abs(dx), Math.abs(dy)) <= 18;
    if (tap && (runnerRef.current?.cabinet.state !== "GAME" || engineRef.current?.intermission)) {
      tapOutsideGame(); // a tap outside a game (start, or a coin), or during an intermission (skip)
    } else if (Math.max(Math.abs(dx), Math.abs(dy)) > 18) {
      if (Math.abs(dx) > Math.abs(dy)) {
        engineRef.current?.setInputDirection(dx > 0 ? "RIGHT" : "LEFT");
      } else {
        engineRef.current?.setInputDirection(dy > 0 ? "DOWN" : "UP");
      }
    }
    touchStartRef.current = null;
  };

  // Gamepads: polled before every tick (the runner's onPreUpdate)
  const lastGamepadDirRef = useRef<Direction>("NONE");
  const coinHeldRef = useRef(false);
  const pollGamepads = (engine: GameEngine) => {
    if (typeof navigator.getGamepads !== "function") return;
    const gamepads = navigator.getGamepads();
    if (!gamepads) return;
    for (const gp of gamepads) {
      if (!gp) continue;
      // Select (button 8) puts a coin in, once per press; Start (9) or A (0) starts a game
      const coinPressed = !!gp.buttons[8]?.pressed;
      if (coinPressed && !coinHeldRef.current) coinRef.current();
      coinHeldRef.current = coinPressed;
      if (
        runnerRef.current?.cabinet.state !== "GAME" &&
        (gp.buttons[9]?.pressed || gp.buttons[0]?.pressed)
      ) {
        startRef.current();
        return;
      }
      let dir: Direction = "NONE";
      // D-pad buttons: 12 (up), 13 (down), 14 (left), 15 (right)
      if (gp.buttons[12]?.pressed || gp.axes[1] < -0.4) dir = "UP";
      else if (gp.buttons[13]?.pressed || gp.axes[1] > 0.4) dir = "DOWN";
      else if (gp.buttons[14]?.pressed || gp.axes[0] < -0.4) dir = "LEFT";
      else if (gp.buttons[15]?.pressed || gp.axes[0] > 0.4) dir = "RIGHT";

      if (dir !== "NONE" && dir !== lastGamepadDirRef.current) {
        lastGamepadDirRef.current = dir;
        runnerRef.current?.latency.onInput(performance.now());
        engine.setInputDirection(dir);
      } else if (dir === "NONE" && lastGamepadDirRef.current !== "NONE") {
        engine.releaseInputDirection(lastGamepadDirRef.current);
        lastGamepadDirRef.current = "NONE";
      }
    }
  };

  /** A click on the game outside a game (start, or a coin) or during an intermission (skip). */
  const onClick = () => tapOutsideGame();

  return { onTouchStart, onTouchEnd, onClick, pollGamepads };
}
