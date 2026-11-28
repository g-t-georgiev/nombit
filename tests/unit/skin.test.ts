import { afterEach, describe, expect, it } from "vite-plus/test";
import { Clip } from "../../src/assets/Clip";
import { AssetError, SkinRegistry } from "../../src/assets/SkinRegistry";
import { SpriteSheet } from "../../src/assets/SpriteSheet";
import { CLIP, REQUIRED_CLIPS, skin } from "../../src/assets/skin";
import {
  type AnimationAsset,
  type SpriteSheetAsset,
  validateAnimation,
  validateSpriteSheet,
} from "../../src/assets/contracts";
import {
  DEFAULT_SHEET_ID,
  bakeDefaultSkin,
  installDefaultSkin,
} from "../../src/game/render/defaultSkin";

/** A canvas that draws nothing (the unit tests have no real canvas). */
const fakeCanvas = (width: number, height: number) => {
  const target: Record<string | symbol, unknown> = {};
  const ctx = new Proxy(target, {
    get: (t, key): unknown => (key in t ? t[key] : () => undefined),
    set: (t, key, value: unknown) => {
      t[key] = value;
      return true;
    },
  });
  return { width, height, getContext: () => ctx } as unknown as HTMLCanvasElement;
};

const IMAGE = {} as CanvasImageSource;

function sheet(id: string, sprites: string[]): SpriteSheetAsset {
  return {
    version: 1,
    kind: "spritesheet",
    id,
    name: id,
    image: `${id}.png`,
    width: sprites.length * 10,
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

describe("Clips", () => {
  const frames = (n: number) => Array.from({ length: n }, (_, i) => ({ sprite: `f${i}`, ms: 100 }));

  it("loop, once and pingpong pick frames by time", () => {
    const loop = new Clip({ frames: frames(3) });
    expect([0, 99, 100, 250, 300, 650].map((ms) => loop.indexAt({ ms }))).toEqual([
      0, 0, 1, 2, 0, 0,
    ]);
    const once = new Clip({ frames: frames(3), playback: "once" });
    expect([0, 150, 299, 5000].map((ms) => once.indexAt({ ms }))).toEqual([0, 1, 2, 2]);
    const ping = new Clip({ frames: frames(4), playback: "pingpong" });
    // 0 1 2 3 2 1 | 0 1 ...
    expect([0, 100, 200, 300, 400, 500, 600].map((ms) => ping.indexAt({ ms }))).toEqual([
      0, 1, 2, 3, 2, 1, 0,
    ]);
  });

  it("durations in frames follow the timing's frame rate", () => {
    const clip = new Clip(
      {
        frames: [
          { sprite: "a", frames: 6 },
          { sprite: "b", frames: 6 },
        ],
      },
      { fpsBasis: 60 }
    );
    expect(clip.totalMs).toBeCloseTo(200);
    expect(clip.spriteAt({ ms: 150 })).toBe("b");
  });

  it("by index (wrapped, or held for once) and by progress", () => {
    const loop = new Clip({ frames: frames(3) });
    expect([0, 2, 3, -1].map((index) => loop.indexAt({ index }))).toEqual([0, 2, 0, 2]);
    const once = new Clip({ frames: frames(3), playback: "once" });
    expect(once.indexAt({ index: 7 })).toBe(2);
    expect([0, 0.34, 0.99, 1].map((progress) => once.indexAt({ progress }))).toEqual([0, 1, 2, 2]);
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
    r.addSheet(sheet("s", ["a"]), IMAGE);
    expect(() => r.addAnimation(animation("x", "s", { clip: ["missing"] }))).toThrow(
      /isn't on the sheet/
    );
    expect(r.version).toBe(1);
  });

  it("later assets win per clip; the default sits underneath; same id replaces in place", () => {
    const r = new SkinRegistry();
    r.addSheet(sheet("base", ["b1", "b2"]), IMAGE);
    r.addSheet(sheet("mod", ["m1"]), IMAGE);
    r.addAnimation(animation("mod-anim", "mod", { player: ["m1"] }));
    r.addAnimation(animation("base-anim", "base", { player: ["b1"], enemy: ["b2"] }), {
      underneath: true,
    });
    expect(r.clip("player")!.sheet.id).toBe("mod");
    expect(r.clip("enemy")!.sheet.id).toBe("base");
    // The Studio sends a new version of the mod: it replaces it, still on top
    r.addSheet(sheet("mod", ["m1", "m2"]), IMAGE);
    r.addAnimation(animation("mod-anim", "mod", { player: ["m2"] }));
    expect(r.clip("player")!.clip.sprites).toEqual(["m2"]);
    r.remove("mod-anim");
    expect(r.clip("player")!.sheet.id).toBe("base");
  });

  it("variants first, then the plain clip; clips without their sheet don't count", () => {
    const r = new SkinRegistry();
    r.addAnimation(animation("a", "later", { "enemy.X": ["x"] })); // its sheet comes later
    expect(r.has("enemy.X")).toBe(false);
    r.addSheet(sheet("later", ["x", "y"]), IMAGE);
    expect(r.has("enemy.X")).toBe(true);
    r.addAnimation(animation("b", "later", { "enemy.X.colorblind": ["y"] }));
    expect(r.clip("enemy.X", "colorblind")!.clip.sprites).toEqual(["y"]);
    expect(r.clip("enemy.Y", "colorblind")).toBeNull();
    expect(r.missing(["enemy.X", "enemy.Y"])).toEqual(["enemy.Y"]);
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

describe("The default skin", () => {
  afterEach(() => skin.clear());

  it("is a valid sheet and animation in the Studio's contracts, with every clip the game needs", () => {
    const { sheet: s, animation: a } = bakeDefaultSkin(fakeCanvas);
    expect(validateSpriteSheet(s)).toEqual({ valid: true, errors: [] });
    expect(validateAnimation(a, Object.keys(s.frames))).toEqual({ valid: true, errors: [] });
    const clips = Object.keys(a.clips);
    expect(REQUIRED_CLIPS.filter((name) => !clips.includes(name))).toEqual([]);
    // The colorblind palette and reduced flashing have their own looks
    expect(clips).toContain(`${CLIP.enemyMove("BLINKY", "LEFT")}.colorblind`);
    expect(clips).toContain(`${CLIP.enemyFrightened}.colorblind`);
    expect(clips).toContain(CLIP.enemyFrightenedEnding);
    expect(a.timing?.fpsBasis).toBeCloseTo(60.606, 2);
  });

  it("is installed once, underneath a skin that came first", () => {
    skin.addSheet(sheet("mine", ["p"]), IMAGE);
    skin.addAnimation(animation("mine-anim", "mine", { [CLIP.life]: ["p"] }));
    installDefaultSkin(skin, fakeCanvas);
    installDefaultSkin(skin, fakeCanvas);
    expect(skin.clip(CLIP.life)!.sheet.id).toBe("mine");
    expect(skin.clip(CLIP.playerDeath)!.sheet.id).toBe(DEFAULT_SHEET_ID);
    expect(skin.missing(REQUIRED_CLIPS)).toEqual([]);
  });
});
