import { GAME_TITLE_CAPS } from "../../brand";
import type GameEngine from "../GameEngine";
import type { Direction, EnemyType } from "../../types";
import {
  ARCADE_REFRESH_HZ,
  CANVAS_WIDTH,
  ENERGIZER_BLINK_FRAMES,
  RENDER_SCALE,
  RENDER_TILE_SIZE as T,
  arcadeFont,
} from "../constants";
import { frightenedColors, enemyBodyColor } from "../accessibility";
import { drawEnergizerAt, drawEnemyAt, drawPlayerAt, mouthAfter } from "../render/sprites";
import { AttractScreen } from "./AttractScreen";

/** The keys that start a game, as the attract screens tell the player. */
export const START_HINT = "PRESS 1 OR ENTER";

/** A time on the original's clock (seconds) as a frame of ours. */
const at = (seconds: number) => Math.round(seconds * ARCADE_REFRESH_HZ);

/**
 * When things happen, in seconds from the start of the intro, as measured on footage of the original.
 */
export const INTRO_CLOCK = {
  /** Enemy i's picture; its character name 1 s later, its nickname 1.5 s later. */
  picture: (i: number) => 0.95 + 2 * i,
  points: 9.33,
  bottomLine: 10.33,
  /** The chase row's energizer appears, blinking. */
  energizer: 10.3,
  /** The player comes in from the right, the enemies after him. */
  chaseIn: 11.6,
  /** He eats the energizer: the enemies turn blue and he chases them back to the right. */
  energizerEaten: 14.3,
  /** He eats them in turn, each followed by a pause showing its points. */
  enemiesEaten: [14.8, 16.3, 17.6, 19.1],
  eatPause: 1.0,
  /** The whole intro: the demo follows. */
  length: 20.0,
} as const;

/** The roll-call, in order: who, and the two names shown (the Midway texts, as our enemies'). */
export const ROLL_CALL: ReadonlyArray<{ enemy: EnemyType; character: string; nickname: string }> = [
  { enemy: "BLINKY", character: "SHADOW", nickname: "BLINKY" },
  { enemy: "PINKY", character: "SPEEDY", nickname: "PINKY" },
  { enemy: "INKY", character: "BASHFUL", nickname: "INKY" },
  { enemy: "CLYDE", character: "POKEY", nickname: "CLYDE" },
];

/** The enemies' points in the chase, in the order he eats them. */
const CHASE_POINTS = [200, 400, 800, 1600];

/** The rows (tiles) the roll-call and the rest sit on. */
const ROWS = { header: 4, enemies: [6, 9, 12, 15], chase: 20, dotPoints: 25, energizerPoints: 27 };
/** The bottom line: this project's name, in place of the original's copyright line. */
const BOTTOM_ROW = 31;
/** The start hint, below everything, blinking. */
const HINT_ROW = 33;

/** Sim pixels (8 to a tile) on the chase row. */
const CHASE = {
  /** The energizer on the left, where he turns. */
  energizerX: 4 * 8 + 4,
  /** Where the player comes in, just off the right edge. */
  enterX: 28 * 8 + 8,
  y: ROWS.chase * 8 + 4,
  /** How close he gets to an enemy to eat it. */
  contact: 4,
  /** How much faster he is than the blue enemies: sets how far apart they are. */
  closing: 16 / 18,
} as const;

/** The player on one frame of the chase. */
export interface ChasePlayer {
  x: number;
  dir: Direction;
  visible: boolean;
  /** Distance he has moved: the mouth opens and closes with it. */
  moved: number;
}

/** An enemy on one frame of the chase. */
export interface ChaseEnemy {
  enemy: EnemyType;
  x: number;
  dir: Direction;
  blue: boolean;
  /** Gone: eaten, after its points have shown. */
  gone: boolean;
  /** Its points while the pause after eating it lasts, else null. */
  points: number | null;
}

/** One frame of the chase: null before it starts. */
export interface ChaseFrame {
  hero: ChasePlayer;
  enemies: ChaseEnemy[];
  energizerEaten: boolean;
}

/**
 * Works out the chase, frame by frame, from the measured clock. The player comes in from the right
 * at a steady speed and reaches the energizer at `energizerEaten`; the enemies follow, spaced so
 * that after he turns (faster, and they slower, blue) he catches each one exactly at its measured
 * time. Everything holds still through the pause after each catch, as in a game.
 */
export function chaseScript(): Array<ChaseFrame | null> {
  const total = at(INTRO_CLOCK.length);
  const inAt = at(INTRO_CLOCK.chaseIn);
  const turnAt = at(INTRO_CLOCK.energizerEaten);
  const pause = at(INTRO_CLOCK.eatPause);
  const eatAt = INTRO_CLOCK.enemiesEaten.map(at);

  const speedIn = (CHASE.enterX - CHASE.energizerX) / (turnAt - inAt);
  const speedOut = speedIn * 1.125; // as his speed goes up when frightened time starts
  const blueSpeed = speedOut - CHASE.closing;
  // Moving frames after the turn (pauses left out) until each catch, and the gaps they need
  const catchMoving = eatAt.map((f, i) => f - turnAt - i * pause);
  const behind = catchMoving.map((m) => CHASE.contact + CHASE.closing * m);

  const frames: Array<ChaseFrame | null> = [];
  let playerX = CHASE.enterX;
  let moved = 0;
  let movingOut = 0; // moving frames since the turn
  let pauseLeft = 0;
  let pausing = -1; // which enemy's points show
  const gone = [false, false, false, false];

  for (let f = 0; f < total; f++) {
    if (f < inAt) {
      frames.push(null);
      continue;
    }
    const out = f >= turnAt;
    if (pauseLeft > 0) {
      pauseLeft--;
      if (pauseLeft === 0) {
        gone[pausing] = true;
        pausing = -1;
      }
    } else if (!out) {
      playerX = CHASE.enterX - speedIn * (f - inAt);
      moved = speedIn * (f - inAt);
    } else {
      movingOut = f - turnAt - gone.filter(Boolean).length * pause;
      playerX = CHASE.energizerX + speedOut * movingOut;
      moved = CHASE.enterX - CHASE.energizerX + speedOut * movingOut;
      const next = eatAt.findIndex((e, i) => !gone[i] && f === e);
      if (next >= 0) {
        pausing = next;
        pauseLeft = pause;
      }
    }
    const enemies = ROLL_CALL.map(({ enemy }, i): ChaseEnemy => {
      // Coming in they keep his speed, so the gaps hold; going out they are slower, blue
      const x = out ? CHASE.energizerX + behind[i] + blueSpeed * movingOut : playerX + behind[i];
      return {
        enemy,
        x,
        dir: out ? "RIGHT" : "LEFT",
        blue: out,
        gone: gone[i],
        points: pausing === i ? CHASE_POINTS[i] : null,
      };
    });
    frames.push({
      hero: { x: playerX, dir: out ? "RIGHT" : "LEFT", visible: pausing < 0, moved },
      enemies,
      energizerEaten: out,
    });
  }
  return frames;
}

/**
 * The intro, as on the original, 20.0 s: the enemies'
 * roll-call (each one's picture, then its character name and nickname), the points of a dot and
 * an energizer, this project's name, then a short chase: the player comes in from the right with the
 * enemies after him, eats the energizer and eats them in turn. The original's copyright line is
 * left out; a blinking hint at the bottom says how to start.
 */
export class IntroScreen extends AttractScreen {
  /** 20.0 s at the arcade's 60.606 Hz. */
  public readonly frames = at(INTRO_CLOCK.length);
  private readonly chase = chaseScript();

  /** The chase on `frame`: null before it starts. */
  public chaseAt(frame: number): ChaseFrame | null {
    return this.chase[frame] ?? null;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    frame: number,
    hint: string | null
  ): void {
    const reached = (seconds: number) => frame >= at(seconds);
    const energizerOn =
      engine.settings.reducedFlash || Math.floor(frame / ENERGIZER_BLINK_FRAMES) % 2 === 0;
    const text = (s: string, col: number, row: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillText(s, col * T, (row + 0.5) * T);
    };

    ctx.save();
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.font = arcadeFont(16);

    // The roll-call
    text("CHARACTER / NICKNAME", 7, ROWS.header, "#ffffff");
    ROLL_CALL.forEach(({ enemy, character, nickname }, i) => {
      const start = INTRO_CLOCK.picture(i);
      if (!reached(start)) return;
      const row = ROWS.enemies[i];
      const color = enemyBodyColor(enemy, engine.settings);
      drawEnemyAt(ctx, 5 * T, (row + 0.5) * T, color, "RIGHT", frame);
      if (reached(start + 1)) text(`-${character}`, 7, row, color);
      if (reached(start + 1.5)) text(`"${nickname}"`, 18, row, color);
    });

    // The points
    if (reached(INTRO_CLOCK.points)) {
      const dot = engine.maze.dotColor;
      ctx.fillStyle = dot;
      ctx.fillRect(10.5 * T - 2, (ROWS.dotPoints + 0.5) * T - 2, 4, 4);
      if (energizerOn) drawEnergizerAt(ctx, 10.5 * T, (ROWS.energizerPoints + 0.5) * T, dot);
      text("10 PTS", 12, ROWS.dotPoints, "#ffffff");
      text("50 PTS", 12, ROWS.energizerPoints, "#ffffff");
    }

    ctx.textAlign = "center";
    if (reached(INTRO_CLOCK.bottomLine)) {
      ctx.fillStyle = "#ffb8ff";
      ctx.fillText(GAME_TITLE_CAPS, CANVAS_WIDTH / 2, (BOTTOM_ROW + 0.5) * T);
    }
    // The hint blinks: about half a second on, half off
    if (hint && Math.floor(frame / 30) % 2 === 0) {
      ctx.fillStyle = "#ffb852";
      ctx.fillText(hint, CANVAS_WIDTH / 2, (HINT_ROW + 0.5) * T);
    }

    // The chase
    const chase = this.chaseAt(frame);
    const chaseY = CHASE.y * RENDER_SCALE;
    if (reached(INTRO_CLOCK.energizer) && !chase?.energizerEaten && energizerOn) {
      drawEnergizerAt(ctx, CHASE.energizerX * RENDER_SCALE, chaseY, engine.maze.dotColor);
    }
    if (chase) {
      const fright = frightenedColors(engine.settings);
      for (const g of chase.enemies) {
        if (g.gone) continue;
        const x = g.x * RENDER_SCALE;
        if (g.points !== null) {
          ctx.font = arcadeFont(12);
          ctx.fillStyle = "#00ffff";
          ctx.fillText(String(g.points), x, chaseY);
          ctx.font = arcadeFont(16);
          continue;
        }
        const color = g.blue ? fright.body : enemyBodyColor(g.enemy, engine.settings);
        drawEnemyAt(ctx, x, chaseY, color, g.dir, frame, g.blue ? fright.face : null);
      }
      if (chase.hero.visible) {
        const { hero } = chase;
        drawPlayerAt(ctx, hero.x * RENDER_SCALE, chaseY, hero.dir, mouthAfter(hero.moved));
      }
    }
    ctx.restore();
  }
}
