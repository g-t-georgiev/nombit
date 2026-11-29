import { type MutableRefObject, useEffect, useRef, useState } from "react";
import type React from "react";
import type GameEngine from "../game/GameEngine";
import type { GameRunner } from "../game/GameRunner";
import { InputController } from "../input/InputController";
import { GameCommands, type PageActions } from "../input/GameCommands";
import {
  GamepadAdapter,
  KeyboardAdapter,
  ScreenDpadAdapter,
  TouchAdapter,
} from "../input/adapters";
import { controls } from "../input/controls";

export type { PageActions as InputActions } from "../input/GameCommands";

/**
 * Connects the page to the input layer (src/input): one `InputController` for the page's life,
 * with the keyboard, gamepad, touch and on-screen D-pad adapters, all sending commands to the
 * game's handler (`GameCommands`). The hook only wires them: the page forwards its touch and
 * click events to `touch`, the D-pad's buttons to `dpad`, and the runner calls `poll` before
 * every frame (the gamepads).
 */
export function useGameInput(
  engineRef: MutableRefObject<GameEngine | null>,
  runnerRef: MutableRefObject<GameRunner | null>,
  actions: PageActions
) {
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  const [input] = useState(() => {
    controls.reload(); // the bindings saved in this browser, as of this page
    const commands = new GameCommands(
      () => engineRef.current,
      () => runnerRef.current,
      () => actionsRef.current,
      controls
    );
    const controller = new InputController(commands.handle);
    const touch = controller.add(new TouchAdapter());
    const dpad = controller.add(new ScreenDpadAdapter());
    // Only the devices this browser has: no Gamepad API, no gamepad adapter
    if (GamepadAdapter.supported()) controller.add(new GamepadAdapter(controls));
    return { controller, touch, dpad };
  });

  // The keyboard listens on the window while the page is mounted
  useEffect(() => {
    const keyboard = input.controller.add(new KeyboardAdapter(controls));
    return () => input.controller.remove(keyboard);
  }, [input]);

  const { touch } = input;
  return {
    poll: () => input.controller.poll(),
    dpad: input.dpad,
    onTouchStart: (e: React.TouchEvent) =>
      touch.touchStart(e.touches[0].clientX, e.touches[0].clientY),
    onTouchEnd: (e: React.TouchEvent) =>
      touch.touchEnd(e.changedTouches[0].clientX, e.changedTouches[0].clientY, e.timeStamp),
    onClick: (e: React.MouseEvent) => touch.click(e.timeStamp),
  };
}
