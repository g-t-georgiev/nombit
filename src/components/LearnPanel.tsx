import React from "react";
import { ENEMY_COLORS, SIM_FPS } from "../game/constants";
import type GameEngine from "../game/GameEngine";
import type { EnemyType } from "../types";
import { getElroyDotThresholds, getScatterChaseSchedule } from "../game/levelTable";
import { setSetting, useEngineSettings } from "../hooks/useEngineSettings";
import { clydeFlees } from "../controllers/EnemyAiController";
import { EnemyCard } from "./learn/EnemyCard";
import { ToggleCard } from "./ui/ToggleCard";
import { PROXIMITY_ALERT_TILES } from "../game/render/playerOverlay";

interface LearnPanelProps {
  engine: GameEngine;
  onClose: () => void;
  onVisualSettingsChange?: () => void;
}

// Mini SVG Arcade Enemy Avatar
const EnemyAvatar: React.FC<{ type: EnemyType; size?: number; active: boolean }> = ({
  type,
  size = 24,
  active,
}) => {
  const color = ENEMY_COLORS[type].body;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={`transition-transform ${active ? "scale-100 opacity-100 drop-shadow-[0_0_6px_rgba(255,255,255,0.4)]" : "scale-90 opacity-40 grayscale"}`}
    >
      {/* Enemy Dome & Tentacles Body */}
      <path
        d="M 3 12 C 3 6.5 7 2 12 2 C 17 2 21 6.5 21 12 L 21 21 L 18 18.5 L 15 21 L 12 18.5 L 9 21 L 6 18.5 L 3 21 Z"
        fill={color}
      />
      {/* Sclera (White eyes) */}
      <ellipse cx="8.5" cy="10" rx="2.5" ry="3.5" fill="#ffffff" />
      <ellipse cx="15.5" cy="10" rx="2.5" ry="3.5" fill="#ffffff" />
      {/* Pupils (Blue) */}
      <circle cx="7.5" cy="10" r="1.5" fill="#0000dd" />
      <circle cx="14.5" cy="10" r="1.5" fill="#0000dd" />
    </svg>
  );
};

/** An enemy's target tile, or "random" while frightened (no target). */
function formatTarget(target: { col: number; row: number } | null): string {
  return target ? `(${target.col}, ${target.row})` : "random";
}

/**
 * The Lab's Learn tab: how each enemy picks its target, live, and the two Learn overlays on the
 * maze (targets and paths), for the enemies picked here. The overlays stay on while you play.
 */
export const LearnPanel: React.FC<LearnPanelProps> = ({
  engine,
  onClose,
  onVisualSettingsChange,
}) => {
  // Read from the engine on every render (O2): no copies to keep in sync
  const settings = useEngineSettings(engine);
  const { showTargets, showEnemyPaths } = settings;
  const enemyFilters = settings.overlayEnemies;

  const wave = getScatterChaseSchedule(engine.level)[engine.waveIndex];
  const isFrightened = engine.frightenedGlobalTimer > 0;
  const elroyDots = getElroyDotThresholds(engine.level);
  const isElroy1 = engine.enemies.BLINKY.elroyStage === 1;
  const isElroy2 = engine.enemies.BLINKY.elroyStage === 2;

  const toggle = (key: "showTargets" | "showEnemyPaths") => {
    setSetting(engine, key, !settings[key]);
    if (onVisualSettingsChange) onVisualSettingsChange();
  };

  const handleToggleEnemy = (type: EnemyType) => {
    setSetting(engine, "overlayEnemies", { ...enemyFilters, [type]: !enemyFilters[type] });
    if (onVisualSettingsChange) onVisualSettingsChange();
  };

  const handleSetAllEnemies = (enabled: boolean) => {
    const nextFilters: Record<EnemyType, boolean> = {
      BLINKY: enabled,
      PINKY: enabled,
      INKY: enabled,
      CLYDE: enabled,
    };
    setSetting(engine, "overlayEnemies", nextFilters);
    if (onVisualSettingsChange) onVisualSettingsChange();
  };

  const enemyList: EnemyType[] = ["BLINKY", "PINKY", "INKY", "CLYDE"];
  const allActive = enemyList.every((g) => enemyFilters[g]);
  const noneActive = enemyList.every((g) => !enemyFilters[g]);

  return (
    <div className="w-full text-xs font-mono text-neutral-300 flex flex-col gap-3.5 select-none">
      {/* The Learn overlays on the maze, and the enemies they show */}
      <div className="p-3 rounded-xl bg-neutral-900/90 border border-cyan-900/50 flex flex-col gap-2.5">
        <span className="text-white font-bold text-[11px] tracking-wide">👁️ ON THE MAZE</span>
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <ToggleCard
            icon="🎯"
            label="Targets"
            hint="Target tile and its coordinates, the vector to it, proximity alert"
            on={showTargets}
            onClick={() => toggle("showTargets")}
            tone="cyan"
          />
          <ToggleCard
            icon="🧭"
            label="Enemy paths"
            hint="The next 7 tiles each enemy will take, with its turns"
            on={showEnemyPaths}
            onClick={() => toggle("showEnemyPaths")}
            tone="purple"
          />
        </div>
        <p className="text-[10px] text-neutral-400 leading-tight">
          They stay on while you play, for the enemies picked below. The proximity alert turns a
          enemy&apos;s vector red when it is within {PROXIMITY_ALERT_TILES} tiles of the player and
          can catch him.
        </p>

        {/* Enemy Avatar Selection Row */}
        <div className="border-t border-neutral-800/80 pt-2 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[10px] text-neutral-400">
            <span>ENEMIES SHOWN:</span>
            <div className="flex gap-2">
              <button
                onClick={() => handleSetAllEnemies(true)}
                disabled={allActive}
                className="hover:text-cyan-300 disabled:opacity-40 underline cursor-pointer"
              >
                All On
              </button>
              <span>·</span>
              <button
                onClick={() => handleSetAllEnemies(false)}
                disabled={noneActive}
                className="hover:text-red-300 disabled:opacity-40 underline cursor-pointer"
              >
                All Off
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {enemyList.map((enemyKey) => {
              const active = enemyFilters[enemyKey];
              const info = ENEMY_COLORS[enemyKey];

              return (
                <button
                  key={enemyKey}
                  onClick={() => handleToggleEnemy(enemyKey)}
                  className={`p-2 rounded-xl flex items-center gap-2 border transition-all cursor-pointer ${
                    active
                      ? "bg-neutral-850 border-neutral-650 shadow-sm"
                      : "bg-neutral-900/60 border-neutral-800/60 opacity-60"
                  }`}
                  style={{
                    borderColor: active ? info.body : undefined,
                  }}
                  title={`Show or hide ${info.name}'s target and path`}
                >
                  <EnemyAvatar type={enemyKey} size={22} active={active} />
                  <div className="flex flex-col text-left overflow-hidden">
                    <span
                      className="font-bold text-[11px] leading-tight"
                      style={{ color: active ? info.body : "#999" }}
                    >
                      {info.name}
                    </span>
                    <span className="text-[9px] text-neutral-400">
                      {active ? "☑ Active" : "☐ Muted"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Global Wave Status */}
      <div className="p-2.5 rounded-xl bg-neutral-900/80 border border-neutral-800 flex items-center justify-between">
        <div>
          <span className="text-neutral-400 text-[10px] block">GLOBAL AI WAVE CYCLE:</span>
          {isFrightened ? (
            <span className="text-blue-400 font-bold text-xs sm:text-sm animate-pulse">
              FRIGHTENED ({(engine.frightenedGlobalTimer / SIM_FPS).toFixed(1)}s left)
            </span>
          ) : (
            <span className="text-white font-bold text-xs sm:text-sm">
              {wave?.mode === "SCATTER" ? "🛡️ SCATTER MODE" : "⚔️ CHASE MODE"}{" "}
              {wave && wave.frames !== Infinity
                ? `(${Math.max(0, Math.ceil((wave.frames - engine.waveTimer) / SIM_FPS))}s left)`
                : "(Permanent)"}
            </span>
          )}
        </div>
        <div className="text-right text-[11px]">
          <span className="text-neutral-400 block text-[10px]">Dots Left:</span>
          <span className="text-yellow-400 font-bold tabular-nums text-sm">
            {engine.dotsRemaining}
          </span>
        </div>
      </div>

      {/* 4 Enemy Personalities Breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[190px] overflow-y-auto pr-1">
        <EnemyCard
          enemy="BLINKY"
          title="BLINKY (Red / Shadow)"
          active={enemyFilters.BLINKY}
          target={formatTarget(engine.enemies.BLINKY.target)}
          badge={
            isElroy2 ? (
              <span className="text-[9px] bg-red-600 text-white font-bold px-1 rounded animate-pulse">
                ELROY 2
              </span>
            ) : isElroy1 ? (
              <span className="text-[9px] bg-orange-600 text-white font-bold px-1 rounded">
                ELROY 1
              </span>
            ) : (
              <span className="text-[9px] text-neutral-400">Normal</span>
            )
          }
        >
          Direct pursuer. Targets the player's own tile. Speeds up when dots &le; {elroyDots.elroy1}{" "}
          (Cruise Elroy) and keeps chasing during scatter!
        </EnemyCard>
        <EnemyCard
          enemy="PINKY"
          title="PINKY (Pink / Speedy)"
          active={enemyFilters.PINKY}
          target={formatTarget(engine.enemies.PINKY.target)}
          badge={<span className="text-[9px] text-pink-300">Ambush</span>}
        >
          Flanker. Targets 4 tiles ahead of the player. When the player faces UP, targets 4 up + 4
          left (arcade overflow bug)!
        </EnemyCard>
        <EnemyCard
          enemy="INKY"
          title="INKY (Cyan / Bashful)"
          active={enemyFilters.INKY}
          target={formatTarget(engine.enemies.INKY.target)}
          badge={<span className="text-[9px] text-cyan-300">Pincer Vector</span>}
        >
          Takes 2 tiles ahead of the player, draws vector from Blinky to that point, and doubles it
          to trap player!
        </EnemyCard>
        <EnemyCard
          enemy="CLYDE"
          title="CLYDE (Orange / Pokey)"
          active={enemyFilters.CLYDE}
          target={formatTarget(engine.enemies.CLYDE.target)}
          badge={
            <span
              className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                !clydeFlees(engine.enemies.CLYDE, engine.player)
                  ? "bg-emerald-900 text-emerald-300"
                  : "bg-amber-900 text-amber-300"
              }`}
            >
              {clydeFlees(engine.enemies.CLYDE, engine.player) ? "FLEEING" : "CHASING"}
            </span>
          }
        >
          Chases the player's tile while 8 or more tiles away; closer than that, it heads for its
          corner at the bottom left instead.
        </EnemyCard>
      </div>

      {/* The arcade's targeting overflow: set by the rules preset (Options), shown here */}
      <div className="p-2.5 rounded-xl bg-neutral-900/90 border border-purple-900/50 flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-white font-bold text-[11px] tracking-wide">
            👾 THE ARCADE'S TARGETING OVERFLOW
          </span>
          <span
            className={`text-[9px] px-1.5 py-0.2 rounded font-bold ${
              engine.rules.emulateRomQuirks
                ? "bg-purple-900 text-purple-200 border border-purple-700"
                : "bg-neutral-800 text-neutral-400"
            }`}
          >
            {engine.rules.emulateRomQuirks ? "ON (ARCADE RULES)" : "OFF (MODERN RULES)"}
          </span>
        </div>
        <p className="text-[10px] text-neutral-400 leading-tight">
          When the player faces up, the original code also shifts Pinky's target 4 tiles left and
          Inky's pivot 2 tiles left. The Arcade rules keep it, the Modern rules don't: pick them in
          Options.
        </p>
      </div>

      <div className="flex items-center justify-between border-t border-cyan-950 pt-2 text-[10px] text-neutral-400">
        <span>💡 The overlays stay on the maze after you close the Lab</span>
        <button
          onClick={onClose}
          className="text-cyan-400 hover:text-cyan-300 font-bold underline cursor-pointer"
        >
          Return to Game &rarr;
        </button>
      </div>
    </div>
  );
};
