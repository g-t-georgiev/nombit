import React from "react";
import { GAME_TITLE } from "../brand";
import { ControlsSection } from "./ControlsSection";
import { RULES_PRESETS, type RulesPreset } from "../game/presets";
import type { LevelEntry } from "../game/levelLibrary";
import type { SkinEntry } from "../game/skinLibrary";

interface OptionsPanelProps {
  reducedFlash: boolean;
  onToggleReducedFlash: () => void;
  colorblindPalette: boolean;
  onToggleColorblindPalette: () => void;
  coinMode: boolean;
  onToggleCoinMode: () => void;
  /** The mazes there are (the built-in one and the level files), and the one chosen. */
  mazes: readonly LevelEntry[];
  mazeKey: string;
  onSelectMaze: (key: string) => void;
  /** The skins there are, and the id of the one in use (null: the game's own look). */
  skins: readonly SkinEntry[];
  skinId: string | null;
  onSelectSkin: (id: string | null) => void;
  rulesPreset: RulesPreset;
  onSelectPreset: (preset: RulesPreset) => void;
  releaseClears: boolean;
  onToggleReleaseClears: () => void;
  onClose: () => void;
}

/**
 * The player's options: the rules preset (Arcade or Modern), the controls (every action on the keyboard
 * and on controllers, joystick feel), the skin (when the game has any), the display (reduced flashing, colorblind-safe colors) and the cabinet (coin mode).
 * Remembered in this browser. Like every panel, it holds the game while open.
 */
export const OptionsPanel: React.FC<OptionsPanelProps> = ({
  reducedFlash,
  onToggleReducedFlash,
  colorblindPalette,
  onToggleColorblindPalette,
  coinMode,
  onToggleCoinMode,
  mazes,
  mazeKey,
  onSelectMaze,
  skins,
  skinId,
  onSelectSkin,
  rulesPreset,
  onSelectPreset,
  releaseClears,
  onToggleReleaseClears,
  onClose,
}) => {
  const toggle = (on: boolean, onClick: () => void, label: string, hint: string) => (
    <label className="flex items-start gap-2 text-xs text-neutral-200 cursor-pointer">
      <input type="checkbox" checked={on} onChange={onClick} className="mt-0.5 accent-cyan-400" />
      <span>
        <span className="font-bold">{label}</span>
        <span className="block text-[11px] text-neutral-400 leading-snug">{hint}</span>
      </span>
    </label>
  );

  const choiceClass = (on: boolean) =>
    `p-2 rounded-lg border text-left transition-all ${
      on
        ? "bg-cyan-950/60 border-cyan-500/70 ring-2 ring-cyan-400/30"
        : "bg-neutral-950/60 border-neutral-800 hover:border-neutral-700"
    }`;

  return (
    <div className="relative w-full max-w-[480px] bg-neutral-950 border border-neutral-800 rounded-2xl p-5 shadow-2xl flex flex-col gap-4 text-white font-mono">
      <div className="text-center">
        <h2 className="text-xl font-bold tracking-widest text-cyan-300">OPTIONS</h2>
        <p className="text-xs text-neutral-400">
          Rules, controls and display, saved in this browser
        </p>
      </div>

      <section className="p-3 rounded-xl bg-neutral-900 border border-neutral-800 flex flex-col gap-2">
        <span className="font-bold text-xs text-cyan-300">RULES</span>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(RULES_PRESETS) as RulesPreset[]).map((id) => {
            const p = RULES_PRESETS[id];
            const on = rulesPreset === id;
            return (
              <button
                key={id}
                onClick={() => onSelectPreset(id)}
                aria-pressed={on}
                className={choiceClass(on)}
              >
                <div className="font-bold text-xs text-white">{p.title}</div>
                <div className="text-[10px] text-neutral-400 leading-snug mt-0.5">
                  {p.description}
                </div>
              </button>
            );
          })}
        </div>
        <p className="text-[10px] text-neutral-500 leading-snug">
          In a game, a change applies from the next frame and starts a new recording (rewind and
          clips keep one set of rules). During the attract demo or a replay, it waits for your game.
        </p>
      </section>

      {skins.length > 0 && (
        <section className="p-3 rounded-xl bg-neutral-900 border border-neutral-800 flex flex-col gap-2">
          <span className="font-bold text-xs text-cyan-300">SKIN</span>
          <div className="grid grid-cols-2 gap-2">
            {[{ id: null, name: GAME_TITLE }, ...skins].map(({ id, name }) => (
              <button
                key={id ?? ""}
                onClick={() => onSelectSkin(id)}
                aria-pressed={skinId === id}
                className={`${choiceClass(skinId === id)} font-bold text-xs text-white`}
              >
                {name}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="p-3 rounded-xl bg-neutral-900 border border-neutral-800 flex flex-col gap-2">
        <span className="font-bold text-xs text-cyan-300">MAZE</span>
        <div className="flex flex-col gap-1.5">
          {mazes.map((m) => {
            const on = mazeKey === m.key;
            const playable = !m.errors;
            return (
              <button
                key={m.key}
                onClick={() => playable && onSelectMaze(m.key)}
                disabled={!playable}
                aria-pressed={on}
                className={`p-2 rounded-lg border text-left transition-all ${
                  on
                    ? "bg-cyan-950/60 border-cyan-500/70 ring-2 ring-cyan-400/30"
                    : playable
                      ? "bg-neutral-950/60 border-neutral-800 hover:border-neutral-700"
                      : "bg-neutral-950/40 border-neutral-900 opacity-70 cursor-not-allowed"
                }`}
              >
                <div className="font-bold text-xs text-white">{m.name}</div>
                <div className="text-[10px] text-neutral-400 leading-snug mt-0.5">
                  {m.file}
                  {m.key === "classic" && " (the game's own)"}
                  {m.errors && (
                    <span className="block text-amber-300">
                      Can't be played: {m.errors[0]}
                      {m.errors.length > 1 ? ` (and ${m.errors.length - 1} more)` : ""}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
        <p className="text-[10px] text-neutral-500 leading-snug">
          Mazes drawn in LDtk are the .ldtk files in assets/levels, the game's and the skin's. A new
          choice applies from the next level, new game or restart; the attract demo always plays the
          game's own maze.
        </p>
      </section>

      <ControlsSection
        releaseClears={releaseClears}
        onToggleReleaseClears={onToggleReleaseClears}
        toggle={toggle}
      />

      <section className="p-3 rounded-xl bg-neutral-900 border border-neutral-800 flex flex-col gap-3">
        <span className="font-bold text-xs text-cyan-300">DISPLAY</span>
        {toggle(
          reducedFlash,
          onToggleReducedFlash,
          "Reduce flashing",
          "No strobing: the maze stays a steady pale color when a level is cleared, energizers stop blinking, and frightened enemies turn a steady white near the end instead of blinking."
        )}
        {toggle(
          colorblindPalette,
          onToggleColorblindPalette,
          "Colorblind-safe colors",
          "Enemy colors that stay distinct with red-green or blue-yellow color blindness, and a darker frightened blue."
        )}
      </section>

      <section className="p-3 rounded-xl bg-neutral-900 border border-neutral-800 flex flex-col gap-3">
        <span className="font-bold text-xs text-cyan-300">CABINET</span>
        {toggle(
          coinMode,
          onToggleCoinMode,
          "Coin mode",
          "As on the arcade: press 5 to put a coin in (up to 99 credits), then 1 or Enter on the start screen to play, which uses one. Off (free play): 1 or Enter starts a game at once."
        )}
      </section>

      <button
        onClick={onClose}
        className="w-full py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-black font-bold tracking-widest uppercase"
      >
        Done
      </button>
    </div>
  );
};
