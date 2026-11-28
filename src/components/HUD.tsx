import React from "react";

interface HUDProps {
  /** A column beside the screen (short landscape screens) instead of a row above it. */
  vertical?: boolean;
  turbo: boolean;
  onToggleTurbo: () => void;
  /** The Lab panel (Learn / Practice / Debug) is open. */
  labOpen: boolean;
  onToggleLab: () => void;
  /** A Learn overlay is drawing on the maze. */
  learnOverlayOn?: boolean;
  /** The game is held, and by whom (T11). */
  paused: boolean;
  pausedBy: string[];
  onTogglePause: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  crtFilter: boolean;
  onToggleCrt: () => void;
  /** The on-screen D-pad is shown. */
  showDpad: boolean;
  onToggleDpad: () => void;
  onOpenRestart: () => void;
  restartPanelOpen: boolean;
  isGameOver?: boolean;
}

export const HUD: React.FC<HUDProps> = ({
  turbo,
  onToggleTurbo,
  labOpen,
  onToggleLab,
  learnOverlayOn = false,
  paused,
  pausedBy,
  onTogglePause,
  soundEnabled,
  onToggleSound,
  crtFilter,
  onToggleCrt,
  showDpad,
  onToggleDpad,
  onOpenRestart,
  restartPanelOpen,
  isGameOver = false,
  vertical = false,
}) => {
  // Button labels: shown when the bar is wide enough, never in the side column
  const label = vertical ? "hidden" : "hidden @[24rem]:inline";
  return (
    <div
      className={`bg-neutral-900 border border-neutral-800 flex flex-col gap-2 select-none text-white ${
        vertical
          ? "h-full rounded-l-xl px-1 py-1.5"
          : "@container w-full rounded-t-xl px-2 sm:px-4 py-1.5 sm:py-2.5"
      }`}
    >
      {/* Control Quick Bar */}
      {/* One row (or column) always: its size sizes the screen. Narrow, the labels go, icons stay */}
      <div
        className={`flex flex-nowrap items-center justify-between gap-1 text-[10px] sm:text-[11px] ${
          vertical ? "flex-col h-full overflow-y-auto" : "overflow-x-auto"
        }`}
      >
        {/* Restart Panel Button */}
        <button
          onClick={onOpenRestart}
          className={`px-2 py-1 rounded font-mono font-semibold transition-all border flex items-center gap-1 cursor-pointer ${
            restartPanelOpen
              ? "bg-red-900 border-red-700 text-white"
              : isGameOver
                ? "bg-red-600 border-red-400 text-white animate-pulse shadow-lg shadow-red-500/60 ring-2 ring-red-400 font-bold"
                : "bg-neutral-800 border-transparent text-neutral-400 hover:text-white"
          }`}
          title={isGameOver ? "Game Over - Click to Restart" : "Restart Game / Level"}
          aria-label="Restart"
        >
          <span>🔄</span>
          <span className={label}>RESTART</span>
        </button>

        {/* Turbo Toggle */}
        <button
          onClick={onToggleTurbo}
          className={`px-2 py-1 rounded font-mono font-semibold transition-colors flex items-center gap-1 cursor-pointer ${
            turbo
              ? "bg-amber-500 text-black shadow-sm ring-1 ring-amber-300"
              : "bg-neutral-800 text-neutral-400 hover:text-white"
          }`}
          title="Toggle Turbo Speed (1.6x fast arcade chip)"
          aria-label="Turbo"
          aria-pressed={turbo}
        >
          <span>⚡</span>
          <span className={label}>TURBO</span>
          {turbo && <span className="text-[9px] bg-black/20 px-1 rounded">ON</span>}
        </button>

        {/* Lab: Learn, Practice and Debug tabs */}
        <button
          onClick={onToggleLab}
          className={`px-2 py-1 rounded font-mono font-semibold transition-colors flex items-center gap-1 cursor-pointer ${
            labOpen
              ? "bg-cyan-500 text-black shadow-sm ring-1 ring-cyan-300"
              : learnOverlayOn
                ? "bg-cyan-950/80 border border-cyan-800 text-cyan-300 hover:text-white"
                : "bg-neutral-800 text-neutral-400 hover:text-white"
          }`}
          title="Lab: enemy AI (L), practice & rewind (P), debug overlay (F1)"
          aria-label="Lab"
        >
          <span>🧪</span>
          <span className={label}>LAB</span>
          {learnOverlayOn && !labOpen && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse"
              title="A Learn overlay is on the maze"
            />
          )}
        </button>

        {/* Diagnostics Console Toggle */}

        {/* CRT Scanlines Toggle */}
        <button
          onClick={onToggleCrt}
          className={`px-2 py-1 rounded font-mono font-semibold transition-colors cursor-pointer ${
            crtFilter
              ? "bg-purple-600 text-white shadow-sm"
              : "bg-neutral-800 text-neutral-400 hover:text-white"
          }`}
          title="Toggle Arcade CRT Scanlines & Bloom"
          aria-label="CRT"
          aria-pressed={crtFilter}
        >
          CRT
        </button>

        {/* Pause / resume, like Space; in every build (it was dev-only until 0.1.1, so the
            published game had none). The tooltip says who holds the game. */}
        <button
          onClick={onTogglePause}
          aria-label={paused ? "Resume" : "Pause"}
          aria-pressed={paused}
          className={`px-2 py-1 rounded font-mono font-semibold transition-colors cursor-pointer ${
            paused ? "bg-amber-500 text-black" : "bg-neutral-800 text-neutral-300 hover:text-white"
          }`}
          title={
            paused ? `Paused by: ${pausedBy.join(", ") || "game"} (Space to play)` : "Pause (Space)"
          }
        >
          {paused ? "▶" : "⏸"}
        </button>

        {/* The on-screen D-pad (shown by itself on touch devices) */}
        <button
          onClick={onToggleDpad}
          aria-pressed={showDpad}
          className={`px-2 py-1 rounded font-mono font-semibold transition-colors cursor-pointer ${
            showDpad
              ? "bg-yellow-400 text-black"
              : "bg-neutral-800 text-neutral-400 hover:text-white"
          }`}
          title={showDpad ? "Hide the on-screen D-pad" : "Show the on-screen D-pad"}
          aria-label="D-pad"
        >
          ✚
        </button>

        {/* Audio Toggle */}
        <button
          onClick={onToggleSound}
          className={`px-2 py-1 rounded font-mono font-semibold transition-colors cursor-pointer ${
            soundEnabled
              ? "bg-neutral-800 text-yellow-400 hover:text-yellow-300"
              : "bg-neutral-800 text-neutral-500 hover:text-neutral-400"
          }`}
          title={soundEnabled ? "Mute Audio" : "Unmute Audio"}
        >
          {soundEnabled ? "🔊" : "🔇"}
        </button>
      </div>
    </div>
  );
};
