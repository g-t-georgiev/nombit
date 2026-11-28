import { describe, expect, it } from "vite-plus/test";
import GameEngine from "../../src/game/GameEngine";
import { AgentDriver } from "../../src/agent/AgentDriver";
import { SimRandom } from "../../src/core/SimRandom";
import type { Direction, EnemyType } from "../../src/types";
import { getOppositeDirection } from "../../src/game/enemyAiUtils";
import { TILE_SIZE } from "../../src/game/constants";

/**
 * Long runs with random joystick input and an invincible the player: every enemy keeps moving, never
 * stands inside a wall, and no diagnostics rule fails. Guards the tile-entry/tile-center decision
 * timing (F14) against stuck or wall-walking enemies over many reversals and frightened periods.
 *
 * It also checks two behaviors every frame that used to be live diagnostics rules (plan T2):
 * eaten eyes outside the house always head for the doorstep, or for their own slot once over
 * the door; and Cruise Elroy Blinky targets the player in a scatter wave.
 */
const DOORSTEP = { col: 13, row: 14 };
const SLOT: Record<EnemyType, { col: number; row: number }> = {
  BLINKY: { col: 13, row: 17 },
  PINKY: { col: 13, row: 17 },
  INKY: { col: 11, row: 17 },
  CLYDE: { col: 15, row: 17 },
};
describe("Enemy movement soak", () => {
  // Level 5 starts in a scatter wave with 30 dots left, under its Elroy threshold (40), so Elroy
  // meets scatter waves (every level clear restarts the same set-up)
  it.each([
    { level: 1, start: {} },
    { level: 5, start: { dotsRemaining: 30, waveIndex: 0 } },
  ])("level $level: 20k frames of random play", ({ level, start }) => {
    const engine = new GameEngine(0);
    const agent = new AgentDriver(engine);
    engine.rules.invincible = true;
    agent.scenario({ level, phase: "PLAYING", ...start });
    engine.player.invincible = true;

    const rng = new SimRandom();
    const dirs: Direction[] = ["UP", "DOWN", "LEFT", "RIGHT"];
    const lastMove: Record<EnemyType, number> = { BLINKY: 0, PINKY: 0, INKY: 0, CLYDE: 0 };
    const lastPos: Record<EnemyType, string> = { BLINKY: "", PINKY: "", INKY: "", CLYDE: "" };
    // Previous play frame per enemy, for the reversal check
    const prev = new Map<EnemyType, { dir: Direction; tile: string }>();
    let reversals = 0;
    let eyesFrames = 0;
    let elroyScatterFrames = 0;
    let lastScare = -Infinity;
    let blinkyLastScared = -Infinity; // play frame Blinky was last frightened or eaten

    let f = 0; // play frames only (pauses and freezes don't count as being stuck)
    for (let frame = 0; frame < 20_000; frame++) {
      if (frame % 45 === 0) agent.input(dirs[rng.nextInt(4)]);
      // Keep the round going: refill nothing, just restart the level when it is cleared
      if (engine.playState === "LEVEL_CLEAR" && engine.phase === "MAZE_FLASH") {
        agent.scenario({ level, phase: "PLAYING", ...start });
        engine.player.invincible = true;
        prev.clear();
      }
      // Random input alone eats an enemy only by chance (any change to the rules' timing can take
      // that away), so the eyes check is fed on purpose: now and then, when an enemy is next to
      // The player, frightened mode starts and the normal rules usually let it eat it
      const playerTile = engine.player.tileCoord;
      const close = Object.values(engine.enemies).some(
        (g) =>
          g.location === "ACTIVE" &&
          Math.abs(g.tileCoord.col - playerTile.col) + Math.abs(g.tileCoord.row - playerTile.row) <=
            1
      );
      if (close && engine.phase === "PLAYING" && frame - lastScare > 600) {
        agent.scenario({ frightened: true });
        lastScare = frame;
      }
      agent.advance(1);
      if (engine.phase !== "PLAYING") continue;
      f++;

      for (const g of Object.values(engine.enemies)) {
        if (g.location === "EYES" && g.target) {
          eyesFrames++;
          const { col, row } = g.tileCoord;
          const overDoor = (col === 13 || col === 14) && row >= 14 && row <= 17;
          expect(g.target, `${g.type} eyes at (${col}, ${row}), frame ${f}`).toEqual(
            overDoor ? SLOT[g.type] : DOORSTEP
          );
        }
        if (g.type === "BLINKY" && (g.frightened || g.location !== "ACTIVE")) blinkyLastScared = f;
        // (After a fright he keeps his last target until his next decision, a tile or two later)
        const calm = f - blinkyLastScared > 30;
        if (g.type === "BLINKY" && calm && g.elroyStage > 0 && g.mode === "SCATTER" && g.target) {
          elroyScatterFrames++;
          // Elroy's target is set at its last decision, so it is a tile the player was on lately
          const playerTile = engine.player.tileCoord;
          expect(g.target, `Elroy Blinky's target in scatter, frame ${f}`).not.toEqual(
            engine.maze.scatterTargets.BLINKY
          );
          expect(
            Math.abs(g.target.col - playerTile.col) + Math.abs(g.target.row - playerTile.row)
          ).toBeLessThan(3);
        }
        const pos = `${g.x},${g.y}`;
        if (pos !== lastPos[g.type]) {
          lastPos[g.type] = pos;
          lastMove[g.type] = f;
        }
        if (g.location !== "ACTIVE") {
          lastMove[g.type] = f; // waiting in the house is fine
          prev.delete(g.type);
          continue;
        }
        const { col, row } = g.tileCoord;
        // Dossier: an enemy obeys a reversal on entering a new tile, never in the middle of one.
        // So it turns around at a tile boundary: at most 2 px past it (the most an enemy moves
        // in one frame, e.g. entering, reversing and stepping back on a 2-px frame).
        const before = prev.get(g.type);
        // (Off-grid tunnel tiles excepted: the wrap places an enemy a few pixels into them.)
        const offGrid = col < 0 || col >= engine.maze.width;
        if (before && !offGrid && g.dir === getOppositeDirection(before.dir)) {
          reversals++;
          const along = g.dir === "LEFT" || g.dir === "RIGHT" ? g.x : g.y;
          const offset = ((along % TILE_SIZE) + TILE_SIZE) % TILE_SIZE;
          const fromBoundary = Math.min(offset, TILE_SIZE - offset);
          expect(
            fromBoundary,
            `${g.type} reversed mid-tile at (${col}, ${row}), frame ${f}`
          ).toBeLessThanOrEqual(2);
        }
        prev.set(g.type, { dir: g.dir, tile: `${col},${row}` });
        const tile = engine.maze.tiles[row]?.[col];
        expect(tile, `${g.type} inside a wall at (${col}, ${row}) on frame ${f}`).not.toBe("WALL");
        expect(f - lastMove[g.type], `${g.type} stuck at (${col}, ${row})`).toBeLessThan(60);
      }
    }
    expect(reversals).toBeGreaterThan(20); // the reversal check really ran
    expect(eyesFrames).toBeGreaterThan(50); // so did the eyes check
    if (level === 5) expect(elroyScatterFrames).toBeGreaterThan(300); // and the Elroy one
    expect(agent.diagnostics().failing).toEqual([]);
    // Every turn came from a plan; the wall safety net never had to step in
    expect(engine.movementController.fallbackTurns).toBe(0);
  });
});
