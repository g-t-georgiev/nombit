import type GameEngine from "../game/GameEngine";
import { houseOf } from "../game/enemyHouse";
import { TILE_SIZE } from "../game/constants";

export interface DiagnosticRule {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  passes: number;
  failures: number;
  lastFailureMessage?: string;
  evaluate: (engine: GameEngine) => { pass: boolean; message?: string };
}

/**
 * Runtime invariants: states that must never happen, checked every frame in dev builds or with
 * the diagnostics console open (T8). Behavior specs (wave timer paused while frightened,
 * reversals on tile entry, Elroy's target in scatter, the eyes' route home, ...) live in the
 * tests instead (plan T2: `tests/integration/enemySoak.test.ts` checks the last two every frame).
 */
export function createDefaultDiagnosticRules(): DiagnosticRule[] {
  return [
    {
      id: "RULE_INTEGER_TILE_COLLISION",
      name: "Single-Point Anchor Integer Tile Collision",
      description:
        "The player and enemies only collide when sharing the exact same integer tile coordinate",
      enabled: true,
      passes: 0,
      failures: 0,
      evaluate: (engine: GameEngine) => {
        if (engine.player.isDying) return { pass: true };
        const playerTile = {
          col: Math.floor(engine.player.x / TILE_SIZE),
          row: Math.floor(engine.player.y / TILE_SIZE),
        };
        for (const type of Object.keys(engine.enemies) as Array<keyof typeof engine.enemies>) {
          const g = engine.enemies[type];
          if (g.inHouse || g.mode === "EATEN") continue;
          const gTile = {
            col: Math.floor(g.x / TILE_SIZE),
            row: Math.floor(g.y / TILE_SIZE),
          };
          if (
            (g.mode === "CHASE" || g.mode === "SCATTER") &&
            !engine.rules.invincible &&
            !engine.player.invincible
          ) {
            if (playerTile.col === gTile.col && playerTile.row === gTile.row) {
              if (!engine.player.isDying && engine.playState === "PLAYING") {
                return {
                  pass: false,
                  message: `The player and ${type} share integer tile (${playerTile.col}, ${playerTile.row}) without collision triggered!`,
                };
              }
            }
          }
        }
        return { pass: true };
      },
    },
    {
      id: "RULE_EATEN_DESCENT_SEAM_ALIGNMENT",
      name: "Eaten Eyes Door Seam Alignment",
      description:
        "Eaten eyes descending through the door must align with the door's seam (between cols 13 and 14 on the arcade)",
      enabled: true,
      passes: 0,
      failures: 0,
      evaluate: (engine: GameEngine) => {
        for (const type of Object.keys(engine.enemies) as Array<keyof typeof engine.enemies>) {
          const g = engine.enemies[type];
          if (g.mode === "EATEN" && g.enteringHousePhase === "DESCENDING_DOOR") {
            const seamX = houseOf(engine.maze).doorX;
            if (Math.abs(g.x - seamX) > 1) {
              return {
                pass: false,
                message: `${type} descending door at x=${g.x.toFixed(1)} instead of seam x=${seamX}!`,
              };
            }
          }
        }
        return { pass: true };
      },
    },
    {
      id: "RULE_PLAYER_EATING_FREEZE",
      name: "The player Eating Freeze Frames",
      description:
        "The player eating freeze counter must never exceed authentic arcade limit (3 frames)",
      enabled: true,
      passes: 0,
      failures: 0,
      evaluate: (engine: GameEngine) => {
        const freeze = engine.player?.eatingFreezeFrames ?? 0;
        if (freeze > 3 || freeze < 0) {
          return {
            pass: false,
            message: `The player eatingFreezeFrames (${freeze}) is outside valid arcade range [0, 3]!`,
          };
        }
        return { pass: true };
      },
    },
    {
      id: "RULE_PLAYER_COORDINATE_BOUNDS",
      name: "The player Stays Within Maze Boundaries",
      description:
        "The player's coordinates must always stay within valid maze bounds or warp tunnels",
      enabled: true,
      passes: 0,
      failures: 0,
      evaluate: (engine: GameEngine) => {
        const p = engine.player;
        const curRow = Math.floor(p.y / TILE_SIZE);
        const inTunnel = engine.maze.tunnels.some((t) => t.y === curRow);
        if (!inTunnel) {
          if (
            p.x < 0 ||
            p.x > engine.maze.width * TILE_SIZE ||
            p.y < 0 ||
            p.y > engine.maze.height * TILE_SIZE
          ) {
            return {
              pass: false,
              message: `The player coordinates (${p.x.toFixed(1)}, ${p.y.toFixed(1)}) out of maze bounds!`,
            };
          }
        }
        return { pass: true };
      },
    },
  ];
}
