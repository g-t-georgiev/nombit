import React from "react";
import { colorOf } from "../assets/colors";
import { ENEMY_NAMES, SIM_FPS } from "../game/constants";
import type GameEngine from "../game/GameEngine";
import type { EnemyType } from "../types";
import { getElroyDotThresholds, getScatterChaseSchedule } from "../game/levelTable";
import { setSetting, useEngineSettings } from "../hooks/useEngineSettings";
import { mopeFlees } from "../controllers/EnemyAiController";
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
  const color = colorOf(type);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={`transition-transform ${active ? "scale-100 opacity-100 drop-shadow-[0_0_6px_rgba(255,255,255,0.4)]" : "scale-90 opacity-40 grayscale"}`}
    >
      {/* The wisp: its flame, the light inside it, and its eyes */}
      <path
        d="M 11 1 L 13 6 L 17 3.5 L 17 8 C 20 9.5 22 12 22 15 C 22 20 17.5 23 12 23 C 6.5 23 2 20 2 15 C 2 12 4 9.5 6 8.5 L 6 4.5 L 9.5 7 Z"
        fill={color}
      />
      <ellipse cx="12" cy="20.5" rx="3.5" ry="2" fill="#ffffff" fillOpacity="0.7" />
      <ellipse cx="8" cy="13" rx="2.5" ry="3.5" fill="#ffffff" />
      <ellipse cx="16" cy="13" rx="2.5" ry="3.5" fill="#ffffff" />
      <circle cx="7" cy="13" r="1.5" fill="#0000dd" />
      <circle cx="15" cy="13" r="1.5" fill="#0000dd" />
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
  const isElroy1 = engine.enemies.VEX.elroyStage === 1;
  const isElroy2 = engine.enemies.VEX.elroyStage === 2;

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
      VEX: enabled,
      LOOM: enabled,
      DRIFT: enabled,
      MOPE: enabled,
    };
    setSetting(engine, "overlayEnemies", nextFilters);
    if (onVisualSettingsChange) onVisualSettingsChange();
  };

  const enemyList: EnemyType[] = ["VEX", "LOOM", "DRIFT", "MOPE"];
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
          enemy&apos;s vector red when it is within {PROXIMITY_ALERT_TILES} tiles of Nibble and can
          catch him.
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
              const name = ENEMY_NAMES[enemyKey];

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
                    borderColor: active ? colorOf(enemyKey) : undefined,
                  }}
                  title={`Show or hide ${name}'s target and path`}
                >
                  <EnemyAvatar type={enemyKey} size={22} active={active} />
                  <div className="flex flex-col text-left overflow-hidden">
                    <span
                      className="font-bold text-[11px] leading-tight"
                      style={{ color: active ? colorOf(enemyKey) : "#999" }}
                    >
                      {name}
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
          enemy="VEX"
          title="VEX (Crimson / Hunter)"
          active={enemyFilters.VEX}
          target={formatTarget(engine.enemies.VEX.target)}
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
          Direct pursuer. Targets Nibble's own tile. Speeds up when dots &le; {elroyDots.elroy1}{" "}
          (Cruise Elroy) and keeps chasing during scatter!
        </EnemyCard>
        <EnemyCard
          enemy="LOOM"
          title="LOOM (Magenta / Weaver)"
          active={enemyFilters.LOOM}
          target={formatTarget(engine.enemies.LOOM.target)}
          badge={<span className="text-[9px] text-fuchsia-300">Ambush</span>}
        >
          Cuts off the way ahead. Targets 4 tiles ahead of Nibble. When Nibble faces UP, targets 4
          up + 4 left (arcade overflow bug)!
        </EnemyCard>
        <EnemyCard
          enemy="DRIFT"
          title="DRIFT (Cyan / Rover)"
          active={enemyFilters.DRIFT}
          target={formatTarget(engine.enemies.DRIFT.target)}
          badge={<span className="text-[9px] text-cyan-300">Pincer Vector</span>}
        >
          Takes 2 tiles ahead of Nibble, draws vector from Vex to that point, and doubles it to trap
          nibble!
        </EnemyCard>
        <EnemyCard
          enemy="MOPE"
          title="MOPE (Amber / Sulker)"
          active={enemyFilters.MOPE}
          target={formatTarget(engine.enemies.MOPE.target)}
          badge={
            <span
              className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                !mopeFlees(engine.enemies.MOPE, engine.nibble)
                  ? "bg-emerald-900 text-emerald-300"
                  : "bg-amber-900 text-amber-300"
              }`}
            >
              {mopeFlees(engine.enemies.MOPE, engine.nibble) ? "FLEEING" : "CHASING"}
            </span>
          }
        >
          Chases Nibble's tile while 8 or more tiles away; closer than that, it heads for its corner
          at the bottom left instead.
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
          When Nibble faces up, the original code also shifts Loom's target 4 tiles left and Drift's
          pivot 2 tiles left. The Arcade rules keep it, the Modern rules don't: pick them in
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
