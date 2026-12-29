/// <reference types="node" />
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import * as packer from "../../gs2dPack.js";
import { Clip, clipsFromSpriteNames } from "../../src/assets/Clip";
import { AssetError, SkinRegistry } from "../../src/assets/SkinRegistry";
import { SpriteSheet } from "../../src/assets/SpriteSheet";
import { CLIP, REQUIRED_CLIPS } from "../../src/assets/skin";
import { type AnimationAsset, type SpriteSheetAsset, validateSpriteSheet } from "@gs2d/contracts";
import { isTexturePackerJson, sheetFromTexturePacker } from "../../src/assets/texturePacker";
import { frameFor } from "../../src/game/render/skinDraw";
import { DEATH_BREAK_FRAMES, ENEMY_BODY_FRAMES } from "../../src/game/constants";
import { PHASE_FRAMES } from "../../src/game/RoundSequencer";

const IMAGE = {} as CanvasImageSource;

/** What the packer also exports (its types name the plugin alone). */
interface Packer {
  packGame(dir: string): Promise<Array<{ written: string[]; notes: string[]; error?: string }>>;
}

function sheet(id: string, sprites: string[]): SpriteSheetAsset {
  return {
    version: 1,
    kind: "spritesheet",
    id,
    name: id,
    image: `${id}.png`,
    width: Math.max(1, sprites.length) * 10,
    height: 10,
    frames: Object.fromEntries(sprites.map((s, i) => [s, { x: i * 10, y: 0, w: 10, h: 10 }])),
  };
}

function animation(id: string, sheetId: string, clips: Record<string, string[]>): AnimationAsset {
  return {
    version: 1,
    kind: "animation",
    id,
    name: id,
    sheet: sheetId,
    clips: Object.fromEntries(
      Object.entries(clips).map(([name, sprites]) => [
        name,
        { frames: sprites.map((sprite) => ({ sprite, ms: 100 })) },
      ])
    ),
  };
}

describe("Clips from the art tools' frame names", () => {
  it("a numbered series is a clip, in the numbers' order, whatever the separator and padding", () => {
    const clips = clipsFromSpriteNames([
      "nibble.move.left/2",
      "nibble.move.left/0",
      "nibble.move.left/1",
      "walk_0002",
      "walk_0001",
      "jump-1",
      "jump-3", // a gap is fine
      "spin 0",
      "spin 1",
      "fly(1)",
      "fly(2)",
      "enemy.VEX.move.up.0",
      "enemy.VEX.move.up.1",
    ]);
    expect(clips.get("nibble.move.left")!.sprites).toEqual([
      "nibble.move.left/0",
      "nibble.move.left/1",
      "nibble.move.left/2",
    ]);
    expect(clips.get("walk")!.sprites).toEqual(["walk_0001", "walk_0002"]);
    expect(clips.get("jump")!.sprites).toEqual(["jump-1", "jump-3"]);
    expect(clips.get("spin")!.sprites).toEqual(["spin 0", "spin 1"]);
    expect(clips.get("fly")!.sprites).toEqual(["fly(1)", "fly(2)"]);
    expect(clips.get("enemy.VEX.move.up")!.sprites).toHaveLength(2);
  });

  it("a sprite is its own one-frame clip; a series wins over a sprite named exactly the same", () => {
    const clips = clipsFromSpriteNames([
      "fruit.Cherry",
      "life",
      "life/0",
      "life/1",
      "score.200",
      "score.1600",
    ]);
    expect(clips.get("fruit.Cherry")!.sprites).toEqual(["fruit.Cherry"]);
    expect(clips.get("life")!.sprites).toEqual(["life/0", "life/1"]);
    // score.200 and score.1600 stay their own clips (the series "score" is never asked for)
    expect(clips.get("score.200")!.sprites).toEqual(["score.200"]);
    expect(clips.get("score.1600")!.sprites).toEqual(["score.1600"]);
  });
});

describe("Clips play on whole numbers the game counts", () => {
  const clip = (n: number, playback?: "loop" | "once" | "pingpong") =>
    new Clip(
      Array.from({ length: n }, (_, i) => `f${i}`),
      playback
    );

  it("by step: loop wraps, once holds the last, pingpong goes back without repeating the ends", () => {
    expect([0, 1, 2, 3, 4, -1].map((s) => clip(3).indexAt(s))).toEqual([0, 1, 2, 0, 1, 0]);
    expect([0, 2, 9].map((s) => clip(3, "once").indexAt(s))).toEqual([0, 2, 2]);
    expect([0, 1, 2, 3, 4, 5, 6].map((s) => clip(4, "pingpong").indexAt(s))).toEqual([
      0, 1, 2, 3, 2, 1, 0,
    ]);
  });

  it("over a timed phase's frames: evenly spread, the last drawing at the end", () => {
    const death = clip(12);
    expect(death.spriteOver(0, 110)).toBe("f0");
    expect(death.spriteOver(55, 110)).toBe("f6");
    expect(death.spriteOver(109, 110)).toBe("f11");
    expect(death.spriteOver(500, 110)).toBe("f11");
  });

  it("the game's timing: the mouth by position, the enemies' body every few frames, the death by phase", () => {
    // 3 mouth drawings: closed, half, wide, as Nibble's mouth frame
    expect(frameFor(CLIP.nibbleMove("LEFT"), 3, { mouth: { frame: 2, position: 2 } })).toEqual({
      step: 2,
    });
    // 4 drawings (closed, half, wide, half): spread over the chomp's 8 pixels
    expect(
      [0, 1, 2, 3, 4, 5, 6, 7].map(
        (position) =>
          (
            frameFor(CLIP.nibbleMove("LEFT"), 4, { mouth: { frame: 0, position } }) as {
              step: number;
            }
          ).step
      )
    ).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    // Before it first moves: the first drawing
    expect(frameFor(CLIP.nibbleMove("UP"), 4, { mouth: { frame: 0, position: -1 } })).toEqual({
      step: 0,
    });
    // The enemies' body: the next drawing every ENEMY_BODY_FRAMES game frames
    const body = (frame: number) =>
      (frameFor(CLIP.enemyBody("VEX"), 2, { frame }) as { step: number }).step;
    expect([0, ENEMY_BODY_FRAMES - 1, ENEMY_BODY_FRAMES, 2 * ENEMY_BODY_FRAMES].map(body)).toEqual([
      0, 0, 1, 2,
    ]);
    expect(frameFor(CLIP.snag, 5, { phase: { done: 1, total: 3 } })).toEqual({
      done: 1,
      total: 3,
    });
    expect(frameFor(CLIP.fruit("Cherry"), 1, { frame: 99 })).toEqual({ step: 0 });
  });

  it("the death: the last three drawings at their frames, the others spread up to them", () => {
    const total = PHASE_FRAMES.DEATH_ANIM;
    const [broken, pile, fragments] = DEATH_BREAK_FRAMES;
    /** The frame each drawing begins at. */
    const begins = (drawings: number) => {
      const shown = Array.from(
        { length: total },
        (_, done) =>
          (frameFor(CLIP.nibbleDeath, drawings, { phase: { done, total } }) as { step: number })
            .step
      );
      expect(shown).toEqual([...shown].sort((a, b) => a - b));
      return Array.from({ length: drawings }, (_, i) => shown.indexOf(i));
    };
    expect(begins(12)).toEqual([0, 8, 16, 23, 31, 38, 46, 53, 61, broken, pile, fragments]);
    // More drawings of him turning to stone take the same time
    expect(begins(15).slice(-3)).toEqual([broken, pile, fragments]);
    // A skin with too few drawings has them evenly spread; at rest it is the first
    expect(frameFor(CLIP.nibbleDeath, 3, { phase: { done: 80, total } })).toEqual({
      done: 80,
      total,
    });
    expect(frameFor(CLIP.nibbleDeath, 12, {})).toEqual({ step: 0 });
  });
});

describe("TexturePacker JSON", () => {
  const hash = {
    frames: {
      "nibble.move.left/0.png": {
        frame: { x: 0, y: 0, w: 16, h: 16 },
        rotated: false,
        trimmed: false,
        spriteSourceSize: { x: 0, y: 0, w: 16, h: 16 },
        sourceSize: { w: 16, h: 16 },
      },
      "nibble.move.left/1.png": {
        frame: { x: 16, y: 0, w: 12, h: 14 },
        rotated: true,
        trimmed: true,
        spriteSourceSize: { x: 2, y: 1, w: 12, h: 14 },
        sourceSize: { w: 16, h: 16 },
        pivot: { x: 0.5, y: 1 },
      },
    },
    meta: { image: "hero.png", size: { w: 32, h: 16 }, scale: "2" },
  };

  it("reads Hash and Array into the Studio's sheet contract", () => {
    expect(isTexturePackerJson(hash)).toBe(true);
    const s = sheetFromTexturePacker(hash);
    expect(validateSpriteSheet(s)).toEqual({ valid: true, errors: [] });
    expect(s).toMatchObject({ id: "hero", image: "hero.png", width: 32, height: 16, scale: 2 });
    expect(s.frames["nibble.move.left/0"]).toEqual({ x: 0, y: 0, w: 16, h: 16 });
    expect(s.frames["nibble.move.left/1"]).toEqual({
      x: 16,
      y: 0,
      w: 12,
      h: 14,
      rotated: true,
      source: { x: 2, y: 1, w: 16, h: 16 },
      pivot: { x: 0.5, y: 1 },
    });
    const array = {
      frames: Object.entries(hash.frames).map(([filename, f]) => ({ filename, ...f })),
      meta: hash.meta,
    };
    expect(sheetFromTexturePacker(array)).toEqual(s);
    expect(isTexturePackerJson(sheet("x", ["a"]))).toBe(false); // the Studio's own contract
  });

  it("is loaded like a sheet: its frame names make the clips", async () => {
    const r = new SkinRegistry();
    await r.replace(hash, IMAGE);
    expect(r.clip("nibble.move.left")!.clip.sprites).toEqual([
      "nibble.move.left/0",
      "nibble.move.left/1",
    ]);
  });
});

describe("The skin registry", () => {
  it("refuses an invalid asset with every problem, and changes nothing", async () => {
    const r = new SkinRegistry();
    const bad = { ...sheet("s", ["a"]), version: 2, width: 0 } as unknown as SpriteSheetAsset;
    await expect(r.replace(bad, IMAGE)).rejects.toBeInstanceOf(AssetError);
    try {
      r.addSheet(bad, IMAGE);
    } catch (error) {
      expect((error as AssetError).errors.length).toBeGreaterThanOrEqual(2);
    }
    await expect(r.replace({ hello: "world" }, IMAGE)).rejects.toBeInstanceOf(AssetError);
    r.addSheet(sheet("s", ["a"]), IMAGE);
    expect(() => r.addAnimation(animation("x", "s", { clip: ["missing"] }))).toThrow(
      /isn't on the sheet/
    );
    expect(r.version).toBe(1);
  });

  it("later sheets win per clip; same id replaces in place", () => {
    const r = new SkinRegistry();
    r.addSheet(sheet("base", ["nibble/0", "nibble/1", "enemy/0"]), IMAGE);
    r.addSheet(sheet("mod", ["nibble/0"]), IMAGE);
    expect(r.clip("nibble")!.sheet.id).toBe("mod");
    expect(r.clip("enemy")!.sheet.id).toBe("base");
    // The Studio sends a new version of the mod: it replaces it, still on top
    r.addSheet(sheet("mod", ["nibble/0", "nibble/1", "nibble/2"]), IMAGE);
    expect(r.clip("nibble")!.clip.length).toBe(3);
    r.remove("mod");
    expect(r.clip("nibble")!.sheet.id).toBe("base");
  });

  it("an animation file overrides the name-derived clips it names (its frames and playback)", () => {
    const r = new SkinRegistry();
    r.addAnimation(animation("a", "later", { walk: ["b", "a"] })); // its sheet comes later
    expect(r.has("walk")).toBe(false);
    r.addSheet(sheet("later", ["walk/0", "walk/1", "a", "b"]), IMAGE);
    // The sheet came after the animation: its own clips win
    expect(r.clip("walk")!.clip.sprites).toEqual(["walk/0", "walk/1"]);
    r.addAnimation(animation("a2", "later", { walk: ["b", "a"] }));
    expect(r.clip("walk")!.clip.sprites).toEqual(["b", "a"]);
  });

  it("variants first, then the plain clip", () => {
    const r = new SkinRegistry();
    r.addSheet(sheet("s", ["enemy.X/0", "enemy.X.colorblind/0"]), IMAGE);
    expect(r.clip("enemy.X", "colorblind")!.clip.sprites).toEqual(["enemy.X.colorblind/0"]);
    expect(r.clip("enemy.X")!.clip.sprites).toEqual(["enemy.X/0"]);
    expect(r.clip("enemy.Y", "colorblind")).toBeNull();
    expect(r.missing(["enemy.X", "enemy.Y"])).toEqual(["enemy.Y"]);
  });

  it("a skin goes over everything, and what it lacks is drawn as before", () => {
    const r = new SkinRegistry();
    const over = new SkinRegistry();
    over.addSheet(sheet("base", ["nibble/0", "nibble/1"]), IMAGE); // the same id is no clash
    r.wear(over);
    r.addSheet(sheet("base", ["nibble/0", "nibble/1", "enemy/0"]), IMAGE); // it may come later
    const [own, skins] = [r.clip("enemy")!.sheet, r.clip("nibble")!.sheet];
    expect(skins).not.toBe(own);
    expect(r.misfits()).toEqual([]);
    r.wear(null);
    expect(r.clip("nibble")!.sheet).toBe(own);
  });

  it("a skin's clip with another number of drawings is left out, and said", () => {
    const r = new SkinRegistry();
    r.addSheet(sheet("base", ["death/0", "death/1", "death/2", "life"]), IMAGE);
    const over = new SkinRegistry();
    over.addSheet(sheet("over", ["death/0", "death/1", "life"]), IMAGE);
    r.wear(over);
    expect(r.clip("death")!.clip.length).toBe(3);
    expect(r.clip("life")!.sheet.id).toBe("over");
    expect(r.misfits()).toEqual(["death needs 3 drawings, and has 2."]);
  });

  it("tells listeners about every change", () => {
    const r = new SkinRegistry();
    let calls = 0;
    const stop = r.onChange(() => calls++);
    r.addSheet(sheet("s", ["a"]), IMAGE);
    stop();
    r.remove("s");
    expect(calls).toBe(1);
  });
});

describe("Drawing a sprite", () => {
  function recorder() {
    const calls: string[] = [];
    const ctx = new Proxy(
      {},
      {
        get:
          (_t, key) =>
          (...args: unknown[]) => {
            calls.push(`${String(key)}(${args.filter((a) => typeof a === "number").join(",")})`);
          },
      }
    ) as unknown as CanvasRenderingContext2D;
    return { ctx, calls };
  }

  it("places the pivot at the position, and trimmed sprites inside their untrimmed box", () => {
    const s = new SpriteSheet(
      {
        ...sheet("s", []),
        width: 64,
        height: 64,
        scale: 2,
        frames: {
          a: {
            x: 4,
            y: 6,
            w: 10,
            h: 12,
            source: { x: 3, y: 2, w: 16, h: 16 },
            pivot: { x: 0.5, y: 1 },
          },
        },
      },
      IMAGE
    );
    const { ctx, calls } = recorder();
    expect(s.draw(ctx, "a", 100, 50, { unitsPerArtPixel: 2 })).toBe(true);
    // 2 units per art pixel / sheet scale 2 = 1 unit per sheet pixel; pivot (8, 16) of the box
    expect(calls).toEqual([
      "save()",
      "translate(100,50)",
      "scale(1,1)",
      "drawImage(4,6,10,12,-5,-14,10,12)",
      "restore()",
    ]);
    expect(s.sizeOf("a")).toEqual({ w: 8, h: 8 });
    expect(s.draw(ctx, "nope", 0, 0)).toBe(false);
  });

  it("turns a sprite stored rotated back upright, and mirrors with flipX", () => {
    const s = new SpriteSheet(
      {
        ...sheet("s", []),
        width: 64,
        height: 64,
        frames: { r: { x: 0, y: 0, w: 10, h: 4, rotated: true } },
      },
      IMAGE
    );
    const { ctx, calls } = recorder();
    s.draw(ctx, "r", 0, 0, { flipX: true });
    expect(calls).toEqual([
      "save()",
      "translate(0,0)",
      "scale(-1,1)",
      "translate(-5,2)",
      `rotate(${-Math.PI / 2})`,
      "drawImage(0,0,4,10,0,0,4,10)",
      "restore()",
    ]);
  });
});

describe("The game's own art (workFiles/, packed into assets/sprites/)", () => {
  const packs = readdirSync("workFiles", { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".gs2dpack"))
    .map((path) => basename(path, ".gs2dpack"));
  const sheets = packs.map(
    (name) =>
      JSON.parse(readFileSync(`assets/sprites/${name}.sheet.json`, "utf8")) as SpriteSheetAsset
  );
  const clips = clipsFromSpriteNames(sheets.flatMap((s) => Object.keys(s.frames)));

  it("is valid sheets with every clip the game needs, and the optional ones", () => {
    for (const packed of sheets) {
      expect(validateSpriteSheet(packed)).toEqual({ valid: true, errors: [] });
      expect(existsSync(`assets/sprites/${packed.image}`)).toBe(true);
    }
    expect(REQUIRED_CLIPS.filter((name) => !clips.has(name))).toEqual([]);
    // Closed, half and wide open; two body drawings; both palettes
    expect(clips.get(CLIP.nibbleMove("UP"))!.length).toBe(3);
    expect(clips.get(CLIP.nibbleGiant("RIGHT"))!.length).toBe(3);
    expect(clips.get(CLIP.enemyBody("VEX"))!.length).toBe(2);
    expect(clips.has(`${CLIP.enemyBody("VEX")}.colorblind`)).toBe(true);
    expect(clips.has(`${CLIP.enemyFrightened}.colorblind`)).toBe(true);
  });

  it("is packed from the drawings as they are now (else: run the dev server, which packs them)", async () => {
    // The Studio's packer writes only what would change: in a copy, nothing does
    const dir = mkdtempSync(join(tmpdir(), "maze-art-"));
    try {
      for (const path of ["gs2d.json", "workFiles", "assets/sprites"]) {
        cpSync(path, join(dir, path), { recursive: true });
      }
      const reports = await (packer as unknown as Packer).packGame(dir);
      expect(reports).toHaveLength(packs.length);
      for (const report of reports) {
        expect(report.error).toBeUndefined();
        expect(report.notes).toEqual([]);
        expect(report.written).toEqual([]);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000); // it packs every drawing: slow on a busy computer
});
