import React, { useEffect, useRef, useState } from "react";
import { ACTIONS, ACTION_INFO, type Action } from "../input/actions";
import {
  DEFAULT_KEYS,
  RESERVED_KEYS,
  bindKey,
  cloneKeys,
  keyLabel,
  unbindKey,
} from "../input/keyboard";
import {
  type PadSnapshot,
  bindPadInput,
  capturedInput,
  connectedPads,
  isInputActive,
  padInputLabel,
  padModelKey,
  unbindPadInput,
} from "../input/gamepad";
import { useControls } from "../input/controls";

/** What is waiting for a press: a key for an action, or a pad input. */
type Capture =
  | { device: "keyboard"; action: Action }
  | { device: "pad"; action: Action; pad: number };

/**
 * The pads, read every display frame while the panel is open and a pad is connected (a new list
 * only when one changed); with none, nothing is read until the browser announces one.
 */
function useLivePads(): PadSnapshot[] {
  const [pads, setPads] = useState<PadSnapshot[]>(() => connectedPads());
  const last = useRef(JSON.stringify(pads));
  useEffect(() => {
    let frame = 0;
    const poll = () => {
      frame = 0;
      const now = connectedPads();
      const text = JSON.stringify(now);
      if (text !== last.current) {
        last.current = text;
        setPads(now);
      }
      // Only while a pad is there: with none, the browser's connect event starts it again
      if (now.length > 0) frame = requestAnimationFrame(poll);
    };
    const start = () => {
      if (frame === 0) frame = requestAnimationFrame(poll);
    };
    start();
    window.addEventListener("gamepadconnected", start);
    window.addEventListener("gamepaddisconnected", start);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("gamepadconnected", start);
      window.removeEventListener("gamepaddisconnected", start);
    };
  }, []);
  return pads;
}

const chip =
  "inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-neutral-700 bg-neutral-950 text-[11px] font-bold";

/**
 * Options → Controls (docs/plans/input-devices.md): every action with its keys and the selected
 * controller's inputs, bound by pressing; the controllers connected, with what they send live;
 * each player their own pad; joystick feel.
 */
export const ControlsSection: React.FC<{
  releaseClears: boolean;
  onToggleReleaseClears: () => void;
  toggle: (on: boolean, onClick: () => void, label: string, hint: string) => React.ReactNode;
}> = ({ releaseClears, onToggleReleaseClears, toggle }) => {
  const controls = useControls();
  const pads = useLivePads();
  const [selected, setSelected] = useState<number | null>(null);
  const pad = pads.find((p) => p.index === selected) ?? pads[0] ?? null;
  const padBindings = pad ? controls.bindingsOf(pad) : null;
  const customised = pad ? controls.pads[padModelKey(pad)] !== undefined : false;
  const [capture, setCapture] = useState<Capture | null>(null);
  const [message, setMessage] = useState("");

  // Binding a key: the next key press is the binding, and nothing else sees it
  useEffect(() => {
    if (capture?.device !== "keyboard") return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === "Escape") {
        setCapture(null);
        setMessage("");
        return;
      }
      const next = bindKey(controls.keys, capture.action, e.key);
      if (!next) {
        setMessage(`"${keyLabel(e.key)}" is kept for the game itself; pick another key.`);
        return;
      }
      controls.setKeys(next);
      setCapture(null);
      setMessage("");
    };
    window.addEventListener("keydown", onKey, true); // capture: before the game's own handler
    return () => window.removeEventListener("keydown", onKey, true);
  }, [capture, controls]);

  // Binding a pad input: the first input that moves from where the pad rested; the game ignores
  // the pads meanwhile. Escape cancels
  useEffect(() => {
    if (capture?.device !== "pad") return;
    const rest = connectedPads().find((p) => p.index === capture.pad);
    if (!rest) {
      setCapture(null);
      return;
    }
    controls.setCapturing(true);
    let frame = 0;
    const poll = () => {
      const now = connectedPads().find((p) => p.index === capture.pad);
      const input = now && capturedInput(rest, now);
      if (now && input) {
        controls.setPad(now, bindPadInput(controls.bindingsOf(now), capture.action, input));
        setCapture(null);
        setMessage(`${ACTION_INFO[capture.action].label}: ${padInputLabel(input)}.`);
        return;
      }
      frame = requestAnimationFrame(poll);
    };
    frame = requestAnimationFrame(poll);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setCapture(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey, true);
      controls.setCapturing(false);
    };
  }, [capture, controls]);

  const waiting = (c: Capture) =>
    capture?.device === c.device &&
    capture.action === c.action &&
    (c.device === "keyboard" || (capture.device === "pad" && capture.pad === c.pad));

  const addButton = (c: Capture, label: string) => (
    <button
      onClick={() => {
        setCapture(waiting(c) ? null : c);
        setMessage("");
      }}
      aria-label={label}
      className={`${chip} ${
        waiting(c)
          ? "border-cyan-400 bg-cyan-900 text-cyan-100 animate-pulse"
          : "text-neutral-400 hover:border-neutral-500"
      }`}
    >
      {waiting(c) ? "press…" : "+"}
    </button>
  );

  const held = new Set<Action>(
    pad && padBindings
      ? ACTIONS.filter((a) => padBindings[a].some((i) => isInputActive(pad, i)))
      : []
  );

  return (
    <section className="p-3 rounded-xl bg-neutral-900 border border-neutral-800 flex flex-col gap-2">
      <span className="font-bold text-xs text-cyan-300">CONTROLS</span>

      {/* The controllers connected, and what each sends, live */}
      <div className="flex flex-col gap-1.5" aria-live="polite">
        {pads.length === 0 ? (
          <p className="text-[11px] text-neutral-400 leading-snug">
            No controller found. Connect one and press any of its buttons: browsers show a pad only
            after a press.
          </p>
        ) : (
          pads.map((p) => {
            const on = p.index === pad?.index;
            const pressed = p.buttons.flatMap((b, i) => (b.pressed ? [i] : []));
            return (
              <button
                key={p.index}
                onClick={() => setSelected(p.index)}
                aria-pressed={on}
                className={`p-2 rounded-lg border text-left ${
                  on ? "bg-cyan-950/60 border-cyan-500/70" : "bg-neutral-950/60 border-neutral-800"
                }`}
              >
                <div className="text-[11px] font-bold text-white break-all">
                  Pad {p.index + 1}: {p.id}
                </div>
                <div className="text-[10px] text-neutral-400">
                  {p.mapping === "standard"
                    ? "Standard layout (the browser maps it)"
                    : "Not mapped by the browser: its own numbering"}
                  {" · "}
                  {controls.pads[padModelKey(p)] ? "your bindings" : "built-in bindings"}
                </div>
                <div className="text-[10px] text-neutral-300 font-mono mt-0.5">
                  Buttons: {pressed.length > 0 ? pressed.map((i) => `B${i}`).join(" ") : "none"}
                  {" · "}Axes:{" "}
                  {p.axes.map((v, i) => `${i}:${v >= 0 ? "+" : ""}${v.toFixed(2)}`).join(" ")}
                </div>
                {on && held.size > 0 && (
                  <div className="text-[10px] text-cyan-300">
                    Now: {[...held].map((a) => ACTION_INFO[a].label).join(", ")}
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Every action, with its keys and the selected pad's inputs */}
      <div className="grid grid-cols-[6.5rem_1fr_1fr] gap-x-2 gap-y-1 items-center text-xs">
        <span />
        <span className="text-[10px] text-neutral-500">Keyboard</span>
        <span className="text-[10px] text-neutral-500">
          {pad ? `Pad ${pad.index + 1}` : "Controller"}
        </span>
        {ACTIONS.map((action) => {
          const info = ACTION_INFO[action];
          return (
            <React.Fragment key={action}>
              <span className="text-neutral-300 text-[11px] leading-tight" title={info.hint}>
                {info.label}
              </span>
              <span className="flex flex-wrap gap-1">
                {controls.keys[action].map((key) => {
                  const fixed = action === "BACK" && key === "Escape";
                  return (
                    <button
                      key={key}
                      disabled={fixed}
                      onClick={() => controls.setKeys(unbindKey(controls.keys, action, key))}
                      aria-label={
                        fixed
                          ? `${info.label}: Escape, fixed`
                          : `${info.label}: ${keyLabel(key)}. Press to remove.`
                      }
                      className={`${chip} ${fixed ? "opacity-70" : "hover:border-red-500/70"}`}
                    >
                      {keyLabel(key)}
                      {!fixed && <span className="text-neutral-500">×</span>}
                    </button>
                  );
                })}
                {addButton({ device: "keyboard", action }, `${info.label}: add a key`)}
              </span>
              <span className="flex flex-wrap gap-1">
                {pad && padBindings && (
                  <>
                    {padBindings[action].map((input) => (
                      <button
                        key={padInputLabel(input)}
                        onClick={() =>
                          controls.setPad(pad, unbindPadInput(padBindings, action, input))
                        }
                        aria-label={`${info.label}: ${padInputLabel(input)}. Press to remove.`}
                        className={`${chip} hover:border-red-500/70 ${
                          held.has(action) && isInputActive(pad, input) ? "border-cyan-400" : ""
                        }`}
                      >
                        {padInputLabel(input)}
                        <span className="text-neutral-500">×</span>
                      </button>
                    ))}
                    {addButton(
                      { device: "pad", action, pad: pad.index },
                      `${info.label}: add a pad input`
                    )}
                  </>
                )}
              </span>
            </React.Fragment>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-400">
        <span>
          {message ||
            (capture
              ? capture.device === "keyboard"
                ? "Press the new key (Escape cancels)."
                : "Press a button, or move the stick or D-pad (Escape cancels)."
              : "+ binds by pressing; × removes. A key or input moved here leaves its old action.")}
        </span>
        <span className="flex gap-1 shrink-0">
          <button
            onClick={() => {
              controls.setKeys(cloneKeys(DEFAULT_KEYS));
              setCapture(null);
              setMessage("");
            }}
            className="px-2 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200"
          >
            Reset keys
          </button>
          {pad && customised && (
            <button
              onClick={() => {
                controls.setPad(pad, null);
                setCapture(null);
                setMessage("");
              }}
              className="px-2 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200"
            >
              Reset pad
            </button>
          )}
        </span>
      </div>
      <p className="text-[10px] text-neutral-500 leading-snug">
        Kept for the game: {[...RESERVED_KEYS].join(", ")}. A pad's bindings are saved for its
        model, so it works the next time it is connected. In a panel, the directions move between
        its rows, Confirm picks and Back closes.
      </p>
      {toggle(
        controls.padPerPlayer,
        () => controls.setPadPerPlayer(!controls.padPerPlayer),
        "Each player their own pad",
        "Two-player games: the first pad steers for player one, the second for player two. Off: any pad steers whoever's turn it is."
      )}
      {toggle(
        releaseClears,
        onToggleReleaseClears,
        "Joystick feel",
        "Letting go of a direction cancels a turn you queued but haven't reached yet, as an arcade stick returning to center does. Off: a queued turn waits until it can be taken."
      )}
    </section>
  );
};
