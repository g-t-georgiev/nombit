import { GAME_TITLE_CAPS } from "../../src/brand";
import { describe, expect, it } from "vite-plus/test";
import GameEngine from "../../src/game/GameEngine";
import { ARCADE_REFRESH_HZ, RENDER_TILE_SIZE as T } from "../../src/game/constants";
import {
  INTRO_CLOCK,
  IntroScreen,
  ROLL_CALL,
  START_HINT,
} from "../../src/game/cabinet/IntroScreen";
import { COIN_HINT, Cabinet, TWO_PLAYER_HINT } from "../../src/game/cabinet/Cabinet";

const at = (s: number) => Math.round(s * ARCADE_REFRESH_HZ);

/** A canvas context that records the text drawn (by tile) and ignores the rest. */
function recordingContext() {
  const texts: Array<{ text: string; col: number; row: number }> = [];
  const fillText = (text: string, x: number, y: number) => {
    texts.push({ text, col: Math.floor(x / T), row: Math.floor(y / T) });
  };
  const noop = () => {};
  // Every other method does nothing; every property set is kept
  const ctx = new Proxy<Record<string | symbol, unknown>>(
    {},
    {
      get: (target, key) => (key === "fillText" ? fillText : key in target ? target[key] : noop),
    }
  );
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts };
}

describe("The intro (roll-call and chase, on the measured clock)", () => {
  const intro = new IntroScreen();
  const engine = new GameEngine(0);

  function textsAt(frame: number, hint: string | null = null): string[] {
    const { ctx, texts } = recordingContext();
    intro.render(ctx, engine, frame, hint);
    return texts.map((t) => t.text);
  }

  it("lasts 20.0 s", () => {
    expect(intro.frames).toBe(at(20));
  });

  it("calls the roll: each picture, then its character name 1 s later, its nickname 0.5 s after", () => {
    expect(textsAt(0)).toEqual(["CHARACTER / NICKNAME"]);
    ROLL_CALL.forEach(({ character, nickname }, i) => {
      const picture = INTRO_CLOCK.picture(i);
      expect(textsAt(at(picture + 1) - 1)).not.toContain(`-${character}`);
      expect(textsAt(at(picture + 1))).toContain(`-${character}`);
      expect(textsAt(at(picture + 1.5) - 1)).not.toContain(`"${nickname}"`);
      expect(textsAt(at(picture + 1.5))).toContain(`"${nickname}"`);
    });
  });

  it("shows the points at 9.33 s and this project's name at 10.33 s", () => {
    expect(textsAt(at(9.33) - 1)).not.toContain("10 PTS");
    expect(textsAt(at(9.33))).toEqual(expect.arrayContaining(["10 PTS", "50 PTS"]));
    expect(textsAt(at(10.33) - 1)).not.toContain(GAME_TITLE_CAPS);
    expect(textsAt(at(10.33))).toContain(GAME_TITLE_CAPS);
  });

  it("blinks the hint it is given, and shows none without one", () => {
    expect(textsAt(0, START_HINT)).toContain(START_HINT);
    expect(textsAt(30, START_HINT)).not.toContain(START_HINT);
    expect(textsAt(0, null)).not.toContain(START_HINT);
  });

  it("the chase: the player comes in from the right at 11.6 s and eats the energizer at 14.3 s", () => {
    expect(intro.chaseAt(at(11.6) - 1)).toBeNull();
    const first = intro.chaseAt(at(11.6))!;
    expect(first.hero.x).toBeGreaterThan(224); // just off the right edge
    expect(first.hero.dir).toBe("LEFT");
    // The enemies follow him, behind him on the right, in roll-call order
    const xs = first.enemies.map((g) => g.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(xs[0]).toBeGreaterThan(first.hero.x);

    expect(intro.chaseAt(at(14.3) - 1)!.energizerEaten).toBe(false);
    const turn = intro.chaseAt(at(14.3))!;
    expect(turn.energizerEaten).toBe(true);
    expect(turn.hero.dir).toBe("RIGHT");
    expect(turn.enemies.every((g) => g.blue && g.dir === "RIGHT")).toBe(true);
  });

  it("eats the enemies at the measured times, each pause showing its points with him hidden", () => {
    INTRO_CLOCK.enemiesEaten.forEach((seconds, i) => {
      const before = intro.chaseAt(at(seconds) - 1)!;
      expect(before.enemies[i].points).toBeNull();
      expect(before.hero.visible).toBe(true);
      const caught = intro.chaseAt(at(seconds))!;
      expect(caught.enemies[i].points).toBe([200, 400, 800, 1600][i]);
      expect(caught.hero.visible).toBe(false);
      expect(Math.abs(caught.enemies[i].x - caught.hero.x)).toBeLessThanOrEqual(4);
      // Everything holds still through the pause, then the enemy is gone
      const during = intro.chaseAt(at(seconds) + 30)!;
      expect(during.hero.x).toBe(caught.hero.x);
      if (i < 3) {
        const after = intro.chaseAt(at(seconds + INTRO_CLOCK.eatPause) + 2)!;
        expect(after.enemies[i].gone).toBe(true);
        expect(after.hero.visible).toBe(true);
      }
    });
  });

  it("the blue enemies never overlap (at least a sprite apart)", () => {
    const turn = intro.chaseAt(at(14.3))!;
    for (let i = 1; i < 4; i++) {
      expect(turn.enemies[i].x - turn.enemies[i - 1].x).toBeGreaterThanOrEqual(14);
    }
  });
});

describe("The cabinet's hint", () => {
  it("1 or 2 in free play, a coin in coin mode's attract loop, then by the credits", () => {
    const engine = new GameEngine(0);
    const cabinet = new Cabinet(engine, null);
    cabinet.enterAttract();
    expect(cabinet.hint).toBe(TWO_PLAYER_HINT);
    cabinet.freePlay = false;
    expect(cabinet.hint).toBe(COIN_HINT);
    cabinet.insertCoin();
    expect(cabinet.hint).toBe(START_HINT);
    cabinet.pressStart(1);
    expect(cabinet.hint).toBeNull();
  });
});
