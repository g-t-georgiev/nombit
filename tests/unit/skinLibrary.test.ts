/// <reference types="node" />
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import * as packer from "../../gs2dPack.js";
import { artProblems } from "../../src/assets/artProblems";
import { colorOf } from "../../src/assets/colors";
import type { SpriteSheetAsset } from "@gs2d/contracts";
import { skin } from "../../src/assets/skin";
import { SkinRegistry } from "../../src/assets/SkinRegistry";
import { LevelLibrary, levelLibrary } from "../../src/game/levelLibrary";
import { type SkinFiles, SkinLibrary, readSkin } from "../../src/game/skinLibrary";

const json = (path: string) => JSON.parse(readFileSync(path, "utf8")) as unknown;
const IMAGE = {} as CanvasImageSource;

function sheet(id: string, sprites: string[]): SpriteSheetAsset {
  return {
    version: 1,
    kind: "spritesheet",
    id,
    name: id,
    image: `${id}.png`,
    width: 10 * sprites.length,
    height: 10,
    frames: Object.fromEntries(sprites.map((s, i) => [s, { x: i * 10, y: 0, w: 10, h: 10 }])),
  };
}

/** Two skins, "ash" and "moss", whose sheets come when the test lets them. */
function twoSkins() {
  const give: Record<string, () => void> = {};
  const later = (id: string) => () =>
    new Promise<unknown>((resolve) => {
      give[id] = () => resolve(sheet(id, ["life"]));
    });
  const files: SkinFiles = {
    about: {
      "/skins/moss/skin.json": { name: "Moss", colors: { ready: "#00ff00" } },
      "/skins/ash/skin.json": { name: "Ash" },
    },
    sheets: {
      "/skins/moss/assets/sprites/moss.sheet.json": later("moss"),
      "/skins/ash/assets/sprites/ash.sheet.json": later("ash"),
    },
    images: {
      "/skins/moss/assets/sprites/moss.png": "moss",
      "/skins/ash/assets/sprites/ash.png": "ash",
    },
  };
  const library = new SkinLibrary();
  library.setFiles(files);
  return { library, give };
}

describe("The skin library", () => {
  afterEach(() => {
    skin.clear();
    vi.unstubAllGlobals();
  });
  const images = () =>
    vi.stubGlobal(
      "Image",
      class {
        src = "";
        decode = () => (this.src ? Promise.resolve() : Promise.reject(new Error("no image")));
      }
    );
  const drawnFrom = () => skin.clip("life")?.sheet.id;

  it("lists the skins by name", () => {
    const { library } = twoSkins();
    expect(library.entries.map((s) => [s.id, s.name])).toEqual([
      ["ash", "Ash"],
      ["moss", "Moss"],
    ]);
  });

  it("shows a skin's drawings and colors together, and the game's own again", async () => {
    images();
    skin.addSheet(sheet("own", ["life"]), IMAGE);
    const { library, give } = twoSkins();
    const chosen = library.choose("moss");
    expect([library.chosen, drawnFrom(), colorOf("ready")]).toEqual(["moss", "own", "#ffff00"]);
    give.moss();
    await chosen;
    expect([drawnFrom(), colorOf("ready")]).toEqual(["moss", "#00ff00"]);
    await library.choose("no such skin");
    expect([library.chosen, drawnFrom(), colorOf("ready")]).toEqual([null, "own", "#ffff00"]);
  });

  it("the last of two choices counts, whichever is read first", async () => {
    images();
    const { library, give } = twoSkins();
    const first = library.choose("moss");
    const second = library.choose("ash");
    give.ash();
    await second;
    give.moss();
    await first;
    expect([library.chosen, drawnFrom()]).toEqual(["ash", "ash"]);
  });

  it("brings a skin's mazes with its drawings, and takes them away with it", async () => {
    images();
    const { library, give } = twoSkins();
    const maze = readFileSync("tests/fixtures/maze.ldtk", "utf8");
    library.setFiles({
      about: { "/skins/moss/skin.json": { name: "Moss" }, "/skins/ash/skin.json": { name: "Ash" } },
      sheets: {},
      images: {},
      levels: {
        "/skins/moss/assets/levels/maze.ldtk": () => Promise.resolve(maze),
        "/skins/ash/assets/levels/maze.ldtk": () => Promise.reject(new Error("no network")),
      },
    });
    expect(Object.keys(give)).toEqual([]);
    const mazes = () => levelLibrary.entries.map((e) => e.key);
    await library.choose("moss");
    expect(mazes()).toEqual(["skin:moss:classic", "classic"]);
    await library.choose("ash");
    expect(mazes()).toEqual(["classic"]);
    expect(artProblems()).toMatchObject([{ errors: ["maze.ldtk: Error: no network"] }]);
    await library.choose("moss");
    await library.choose(null);
    expect(mazes()).toEqual(["classic"]);
  });

  it("says what is wrong with a skin, and goes on with the rest of it", async () => {
    images();
    const library = new SkinLibrary();
    library.setFiles({
      about: { "/skins/bad/skin.json": { colors: { ready: "green", walls: "#000000" } } },
      sheets: {
        "/skins/bad/assets/sprites/bad.sheet.json": () => Promise.resolve(sheet("bad", ["life"])),
      },
      images: {},
    });
    await library.choose("bad");
    expect(artProblems()).toEqual([
      {
        of: "skin",
        path: "skins/bad/",
        errors: [
          "skin.json: it needs a name.",
          'skin.json: the color "ready" must be written as "#rrggbb".',
          'skin.json: the game has no color "walls".',
          "bad.sheet.json: its image bad.png is missing.",
        ],
      },
    ]);
    await library.choose(null);
    expect(artProblems()).toEqual([]);
  });
});

describe("The skins the game ships", () => {
  const ids = readdirSync("skins").filter((id) => existsSync(`skins/${id}/skin.json`));

  it.each(ids)("%s: every drawing fits in place of the game's own", (id) => {
    expect(readSkin(id, json(`skins/${id}/skin.json`)).errors).toEqual([]);
    const own = new SkinRegistry();
    own.addSheet(json("assets/sprites/sprites.sheet.json") as SpriteSheetAsset, IMAGE);
    const over = new SkinRegistry();
    for (const file of readdirSync(`skins/${id}/assets/sprites`)) {
      if (file.endsWith(".json")) {
        over.addSheet(json(`skins/${id}/assets/sprites/${file}`) as SpriteSheetAsset, IMAGE);
      }
    }
    expect(over.missing(own.clipNames()).length).toBeLessThan(own.clipNames().length);
    expect(own.missing(over.clipNames()), "drawings the game has no use for").toEqual([]);
    own.wear(over);
    expect(own.misfits()).toEqual([]);
  });

  it.each(ids)("%s: its gs2d.json names the folders the game reads", (id) => {
    expect(json(`skins/${id}/gs2d.json`)).toMatchObject({
      skin: true, // the Studio's check doesn't ask for what a skin leaves to the game
      contracts: { level: 2 }, // LDtk projects
      assets: {
        spritesheet: { dir: "assets/sprites" },
        level: "assets/levels",
        sound: "assets/sounds",
      },
      workFiles: "workFiles",
      // Its mazes have to hold what the game's do
      requires: { level: (json("gs2d.json") as { requires: { level: unknown } }).requires.level },
    });
  });

  it.each(ids)("%s: its mazes, if it has any, can be played", (id) => {
    const folder = `skins/${id}/assets/levels`;
    const files = existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith(".ldtk")) : [];
    const library = new LevelLibrary();
    library.setSkinFiles(
      Object.fromEntries(
        files.map((f) => [`/${folder}/${f}`, readFileSync(`${folder}/${f}`, "utf8")])
      )
    );
    const wrong = library.entries.filter((e) => e !== library.own && e.errors);
    expect(wrong.map((e) => [e.file, e.errors])).toEqual([]);
  });

  it.each(ids)(
    "%s: is packed from its drawings as they are now",
    async (id) => {
      const dir = mkdtempSync(join(tmpdir(), "skin-art-"));
      try {
        cpSync(`skins/${id}`, dir, { recursive: true });
        const { packGame } = packer as unknown as {
          packGame(dir: string): Promise<Array<{ written: string[]; error?: string }>>;
        };
        for (const report of await packGame(dir)) {
          expect(report).toMatchObject({ written: [] });
          expect(report.error).toBeUndefined();
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    30_000
  ); // it packs every drawing: slow on a busy computer
});
