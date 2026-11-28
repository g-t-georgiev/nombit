import { GAME_TITLE_CAPS } from "../../brand";
import type GameEngine from "../GameEngine";
import { CANVAS_WIDTH, EXTRA_LIFE_SCORE, RENDER_TILE_SIZE as T, arcadeFont } from "../constants";
import { AttractScreen } from "./AttractScreen";

/**
 * The start screen (coin mode, with credits in): as on the original, on black with the score rows
 * on top and "CREDIT n" at the bottom. It waits for start
 * however long it takes. With one credit it says "1 PLAYER ONLY", with two or more "1 OR 2
 * PLAYERS", as the original does; the original's copyright line is replaced by this project's
 * name, and a hint tells which keys start.
 */
export class StartScreen extends AttractScreen {
  constructor(
    /** The credits in now. */
    private readonly credits: () => number = () => 1
  ) {
    super();
  }

  /** It has no end: it waits for start. */
  public readonly frames = Number.POSITIVE_INFINITY;

  public render(
    ctx: CanvasRenderingContext2D,
    _engine: GameEngine,
    frame: number,
    hint: string | null
  ): void {
    const line = (text: string, row: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillText(text, CANVAS_WIDTH / 2, row * T);
    };
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = arcadeFont(16);
    line("PUSH START BUTTON", 16, "#ffb852");
    line(this.credits() >= 2 ? "1 OR 2 PLAYERS" : "1 PLAYER ONLY", 20, "#00ffff");
    line(`BONUS PLAYER FOR ${EXTRA_LIFE_SCORE} PTS`, 24, "#ffb8ae");
    line(GAME_TITLE_CAPS, 28, "#ffb8ff");
    // The hint blinks: about half a second on, half off
    if (hint && Math.floor(frame / 30) % 2 === 0) line(hint, 31, "#ffffff");
    ctx.restore();
  }
}
