import { describe, expect, it } from "vite-plus/test";
import { letterClip } from "../../src/assets/font";
import { GAME_TITLE_CAPS } from "../../src/brand";
import { COIN_HINT, TWO_PLAYER_HINT } from "../../src/game/cabinet/Cabinet";
import { ROLL_CALL, START_HINT } from "../../src/game/cabinet/IntroScreen";
import { drawText } from "../../src/game/render/text";
import { lettersDrawn } from "../letters";

const draw = (...args: Parameters<typeof drawText> extends [unknown, ...infer R] ? R : never) =>
  lettersDrawn(() => drawText({} as CanvasRenderingContext2D, ...args));

describe("The game's own letters", () => {
  it("one per tile from the left edge, in the color asked for; a space takes its place", () => {
    expect(
      draw("1 UP", 32, 8, "#ff0000").map(({ clip, x, y, color }) => ({ clip, x, y, color }))
    ).toEqual([
      { clip: "font.1", x: 40, y: 8, color: "#ff0000" },
      { clip: "font.U", x: 72, y: 8, color: "#ff0000" },
      { clip: "font.P", x: 88, y: 8, color: "#ff0000" },
    ]);
  });

  it("aligned on the middle or the right edge, and larger", () => {
    expect(draw("AB", 100, 8, "#fff", { align: "center" }).map((d) => d.x)).toEqual([92, 108]);
    expect(draw("AB", 100, 8, "#fff", { align: "right" }).map((d) => d.x)).toEqual([76, 92]);
    expect(draw("AB", 100, 16, "#fff", { align: "center", scale: 2 }).map((d) => d.x)).toEqual([
      84, 116,
    ]);
  });

  it("stays on whole level pixels wherever it is put", () => {
    for (const x of [100, 100.3, 101.7]) {
      const [first] = draw("200", x, 50.9, "#fff", { align: "center", size: "small" });
      // The letter's left and top edges, in level pixels
      expect(Number.isInteger(first.x / 2 - 2.5)).toBe(true);
      expect(Number.isInteger(first.y / 2 - 3.5)).toBe(true);
    }
  });

  it("has a drawing for every character of the texts", () => {
    const texts = [
      GAME_TITLE_CAPS,
      START_HINT,
      TWO_PLAYER_HINT,
      COIN_HINT,
      ...ROLL_CALL.flatMap((r) => [`-${r.character}`, `"${r.nickname}"`]),
      "CHARACTER / NICKNAME",
      "INTERMISSION #1",
      "READY! GAME OVER LEVEL CLEARED! DEMO PLAY FREE PLAY CREDIT",
      "BONUS PLAYER FOR 10000 PTS",
    ];
    const without = (text: string, size?: "small") =>
      text.split("").filter((c) => c !== " " && !letterClip(c, size));
    expect(texts.flatMap((t) => without(t))).toEqual([]);
    expect(without("● REPLAY 0123456789", "small")).toEqual([]);
    expect(letterClip("a")).toBe("font.A");
    expect(letterClip(" ")).toBeNull();
  });
});
