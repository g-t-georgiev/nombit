import { describe, expect, it } from "vite-plus/test";
import { getMazeData } from "../../src/game/mazes";
import { levelFromMaze, mazeFromLevel } from "../../src/game/levels";
import { defaultDrawLayers, drawLayersOf, drawPasses } from "../../src/game/drawLayers";
import type { LevelAsset } from "../../src/assets/contracts";

const classic = () => levelFromMaze(getMazeData(), "classic", "Classic");
const read = (level: LevelAsset) => {
  const r = mazeFromLevel(level);
  expect(r.errors).toBeUndefined();
  return drawLayersOf(r.maze!);
};

describe("Drawing in the level's drawOrder (its layers, back to front)", () => {
  it("the arcade's maze: the walls, the dots, the actors, then the HUD over them", () => {
    const passes = drawPasses(drawLayersOf(getMazeData()));
    expect(passes.map((p) => [...p][0])).toEqual(["walls", "dots", "fruit", "oneUpLabel"]);
    expect(passes[2]).toEqual(new Set(["fruit", "player", "BLINKY", "PINKY", "INKY", "CLYDE"]));
    expect(passes[3].has("message")).toBe(true);
  });

  it("the classic level reads back with the same layers", () => {
    expect(read(classic())).toEqual(defaultDrawLayers());
  });

  it("a level that puts the HUD under the actors gets it drawn under them", () => {
    const level = classic();
    level.drawOrder = ["collision", "collectibles", "hud", "entities"];
    const passes = drawPasses(read(level));
    const at = (part: string) => passes.findIndex((p) => p.has(part as never));
    expect(at("message")).toBeLessThan(at("player"));
    expect(at("dots")).toBeLessThan(at("message"));
  });

  it("each part takes its entity's layer: Blinky on a layer of his own, over the HUD", () => {
    const level = classic();
    level.entities!.find((e) => e.id === "blinky")!.layer = "boss";
    level.drawOrder = ["collision", "collectibles", "entities", "hud", "boss"];
    const layers = read(level);
    expect(layers.parts.BLINKY).toBe("boss");
    const passes = drawPasses(layers);
    expect(passes.at(-1)).toEqual(new Set(["BLINKY"]));
    // Written back out, the level keeps its layers
    const again = levelFromMaze(mazeFromLevel(level).maze!, "again", "Again");
    expect(again.drawOrder).toEqual(["collision", "collectibles", "entities", "hud", "boss"]);
    expect(again.entities!.find((e) => e.id === "blinky")!.layer).toBe("boss");
  });

  it("without drawOrder: the game's order (the grids, the actors' layers, then the HUD's)", () => {
    const level = classic();
    delete level.drawOrder;
    for (const e of level.entities!) if (e.layer === "hud") e.layer = "texts";
    expect(read(level).order).toEqual(["collision", "collectibles", "entities", "texts"]);
  });

  it("a part on a layer the order doesn't name is drawn last, over the rest", () => {
    const layers = defaultDrawLayers();
    layers.parts.replay = "elsewhere";
    expect(drawPasses(layers).at(-1)).toEqual(new Set(["replay"]));
  });
});
