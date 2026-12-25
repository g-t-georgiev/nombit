import { describe, expect, it } from "vite-plus/test";
import type { LevelAsset } from "../../src/assets/contracts";
import { getMazeData } from "../../src/game/mazes";
import { levelFromMaze, mazeFromLevel } from "../../src/game/levels";
import { houseOf } from "../../src/game/enemyHouse";
import GameEngine from "../../src/game/GameEngine";
import { AgentDriver } from "../../src/agent/AgentDriver";
import { Enemy } from "../../src/core/Enemy";
import { MovementController } from "../../src/controllers/MovementController";
import { frightenEnemies } from "../../src/game/practiceActions";
import { TILE_SIZE } from "../../src/game/constants";
import type { MazeData } from "../../src/types";
import { randomInput } from "../helpers";

const COLS = 28;
const seam = (leftCol: number, row: number) => ({
  x: (leftCol + 1) * TILE_SIZE,
  y: row * TILE_SIZE + TILE_SIZE / 2,
});

/**
 * A maze unlike the arcade's: a ring of corridor (rows 4 and 32, columns 1 and 26) crossed by row
 * 10, the enemy house on the left under that crossing (its door the gate cells (5, 11) and
 * (6, 11), inside rows 12-14, columns 2-9, the seats on row 13), the fruit at the top right.
 */
function boxLevel(): LevelAsset {
  const level = levelFromMaze(getMazeData(), "box", "Box");
  const walls = level.grids.collision;
  walls.cells.fill(walls.values.wall);
  const dot = level.entities!.find((e) => e.type === "Dot")!;
  level.entities = level.entities!.filter((e) => e.layer !== dot.layer);
  const dots = new Set<string>();
  const set = (col: number, row: number, wall: string, item = "") => {
    walls.cells[row * COLS + col] = wall ? walls.values[wall] : 0;
    if (item) dots.add(`${col},${row}`);
  };
  for (const row of [0, 1, 2, 34, 35]) for (let col = 0; col < COLS; col++) set(col, row, "");
  for (let col = 1; col <= 26; col++) for (const row of [4, 10, 32]) set(col, row, "", "dot");
  for (let row = 4; row <= 32; row++) for (const col of [1, 26]) set(col, row, "", "dot");
  set(5, 11, "gate");
  set(6, 11, "gate");
  for (let row = 12; row <= 14; row++)
    for (let col = 2; col <= 9; col++) set(col, row, "enemy_house");
  for (const id of dots) {
    const [col, row] = id.split(",").map(Number);
    level.entities.push({ ...dot, id: `dot-${id}`, x: col * 8 + 4, y: row * 8 + 4 });
  }

  const place = (id: string, at: { x: number; y: number }) => {
    const e = level.entities!.find((x) => x.id === id)!;
    e.x = at.x;
    e.y = at.y;
  };
  place("player", seam(13, 32));
  place("blinky", seam(5, 10)); // on the doorstep
  place("pinky", seam(5, 13)); // under the door
  place("inky", seam(3, 13));
  place("clyde", seam(7, 13));
  place("fruit", seam(20, 4));
  return level;
}

function boxMaze(): MazeData {
  const read = mazeFromLevel(boxLevel());
  expect(read.errors).toBeUndefined();
  return read.maze!;
}

describe("The enemy house and the fruit's spot come from the level", () => {
  it("a level's house is read from its gate and house cells and the enemies waiting in it", () => {
    const maze = boxMaze();
    const house = houseOf(maze);
    expect(house.door).toEqual([
      { col: 5, row: 11 },
      { col: 6, row: 11 },
    ]);
    expect(house.doorstep).toEqual([
      { col: 5, row: 10 },
      { col: 6, row: 10 },
    ]);
    expect(house.seatRow).toBe(13);
    expect(house.doorX).toBe(6 * TILE_SIZE);
    expect(house.seatX).toEqual({ BLINKY: 48, PINKY: 48, INKY: 32, CLYDE: 64 });
    expect(maze.fruitSpawn?.candidates).toEqual([
      { col: 20, row: 4 },
      { col: 21, row: 4 },
    ]);
  });

  it("the arcade's house is where the arcade has it", () => {
    const house = houseOf(getMazeData());
    expect(house.doorstep[0]).toEqual({ col: 13, row: 14 });
    expect(house.seatRow).toBe(17);
    expect(house.doorX).toBe(14 * TILE_SIZE);
  });

  it("enemies leave through the level's door, and the fruit appears on its spot", () => {
    const engine = new GameEngine(0);
    engine.setMaze(boxMaze(), "file:box");
    engine.initGame(1);
    engine.enterPhase("PLAYING");
    const pinky = engine.enemies.PINKY;
    for (let f = 0; f < 300 && pinky.location !== "ACTIVE"; f++) engine.update();
    expect(pinky.location).toBe("ACTIVE");
    expect(pinky.x).toBe(6 * TILE_SIZE);
    expect(pinky.y).toBe(10 * TILE_SIZE + TILE_SIZE / 2); // on the doorstep row
    expect(pinky.dir).toBe("LEFT");

    engine.spawnFruit();
    expect(engine.fruit).toMatchObject({ col: 20, row: 4, active: true });
  });

  it("eaten eyes find the level's door and drop to their seat", () => {
    const maze = boxMaze();
    const movement = new MovementController();
    const inky = new Enemy("INKY", 5 * TILE_SIZE + 4, 10 * TILE_SIZE + 4, "RIGHT", false);
    inky.location = "EYES";
    for (let i = 0; i < 200 && !inky.inHouse; i++) movement.handleEatenDescent(inky, 1, maze);
    expect(inky.location).toBe("HOUSE");
    expect(inky.x).toBe(4 * TILE_SIZE); // his seat, the 3/4 seam
    expect(inky.y).toBe(13 * TILE_SIZE + TILE_SIZE / 2);
  });

  it("in play: an eaten enemy's eyes route home through the level's door", () => {
    const agent = new AgentDriver(new GameEngine(0));
    const engine = agent.engine;
    engine.setMaze(boxMaze(), "file:box");
    engine.rules.invincible = true;
    agent.scenario({ level: 1, phase: "PLAYING" });
    agent.step(5);
    frightenEnemies(engine);
    // The player on Blinky's tile: he is eaten
    const b = agent.view().enemies.BLINKY;
    agent.scenario({ player: { col: b.col, row: b.row, dir: "LEFT" } });
    agent.runUntil((v) => v.enemies.BLINKY.location === "EYES", 30);
    expect(engine.enemies.BLINKY.location).toBe("EYES");
    agent.runUntil((v) => v.enemies.BLINKY.location === "HOUSE", 3000);
    expect(engine.enemies.BLINKY.location).toBe("HOUSE");
    expect(engine.enemies.BLINKY.y).toBe(13 * TILE_SIZE + TILE_SIZE / 2);
  });

  it("random play on a level with its own house stays inside the corridors", () => {
    const agent = new AgentDriver(new GameEngine(0));
    const engine = agent.engine;
    engine.setMaze(boxMaze(), "file:box");
    engine.rules.invincible = true;
    agent.scenario({ level: 1, phase: "PLAYING" });
    const input = randomInput(7, 23);
    for (let f = 0; f < 6000; f++) {
      const dir = input(engine.tick);
      if (dir) engine.setInputDirection(dir);
      engine.update();
      for (const g of Object.values(engine.enemies)) {
        if (g.location !== "ACTIVE") continue;
        const { col, row } = g.tileCoord;
        expect(engine.maze.tiles[row]?.[col] ?? "TUNNEL").not.toBe("WALL");
      }
    }
    expect(engine.movementController.fallbackTurns).toBe(0);
  });
});

describe("A level's house and fruit must follow the arcade's rules", () => {
  const errors = (edit: (level: LevelAsset) => void) => {
    const level = boxLevel();
    edit(level);
    return (mazeFromLevel(level).errors ?? []).join(" ");
  };
  const collision = (level: LevelAsset, col: number, row: number, name: string) => {
    const g = level.grids.collision;
    g.cells[row * COLS + col] = name ? g.values[name] : 0;
    level.entities = level.entities!.filter((e) => e.id !== `dot-${col},${row}`);
  };
  const entity = (level: LevelAsset, id: string) => level.entities!.find((e) => e.id === id)!;

  it("the door: two gate cells side by side, open maze above them", () => {
    expect(errors((l) => collision(l, 7, 11, "gate"))).toMatch(
      /door must be two gate cells side by side \(the maze has 3/
    );
    expect(errors((l) => collision(l, 6, 11, "wall"))).toMatch(/has 1 gate cell\)/);
    expect(errors((l) => collision(l, 5, 10, "wall"))).toMatch(
      /cells above the enemy house door, \(5, 10\) and \(6, 10\), must be open maze/
    );
  });

  it("the seats: on one row below the door, with room to bob and a way to the door", () => {
    expect(errors((l) => (entity(l, "inky").y = 14 * TILE_SIZE + 4))).toMatch(
      /must sit on one row \(they are on rows 13, 14\)/
    );
    expect(errors((l) => collision(l, 3, 12, "wall"))).toMatch(
      /INKY's seat and the rows above and below it must be enemy house cells \(not \(3, 12\)\)/
    );
    expect(errors((l) => collision(l, 5, 12, "wall"))).toMatch(
      /the way down from the door to the seats must be enemy house cells/
    );
  });

  it("Blinky starts outside, the other three inside", () => {
    expect(errors((l) => (entity(l, "blinky").fields = { name: "BLINKY", inHouse: true }))).toMatch(
      /BLINKY must start outside the enemy house/
    );
    expect(errors((l) => (entity(l, "clyde").fields = { name: "CLYDE", inHouse: false }))).toMatch(
      /CLYDE must start in the enemy house/
    );
  });

  it("the fruit: on the seam of two corridor tiles", () => {
    expect(errors((l) => (entity(l, "fruit").y = 6 * TILE_SIZE + 4))).toMatch(
      /fruit spot \(20, 6\) must be a corridor the player can reach/
    );
    expect(errors((l) => (entity(l, "fruit").x += 3))).toMatch(
      /Fruit "fruit" must stand on the seam between two tiles/
    );
  });
});
