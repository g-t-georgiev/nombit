import { renderFruit, renderEnemies, renderNibble } from "./render/actors";
import { drawDotAt, drawEnergizerAt } from "./render/sprites";
import { WallPictures } from "./render/walls";
import { renderPlayerOverlay } from "./render/playerOverlay";
import type { ScorePopups } from "./scorePopups";
import type { LatencyMeter } from "./latencyMeter";
import type { PracticeTools } from "./practiceTools";
import { mazeFlashWallColor } from "./accessibility";
import type GameEngine from "./GameEngine";
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  arcadeFont,
  RENDER_SCALE,
  RENDER_TILE_SIZE as TILE_SIZE,
} from "./constants";
import { renderDebugOverlay } from "./debugOverlay";
import { HUD_ANCHORS, type HudAnchorName, hudOf } from "./hudAnchors";
import { type DrawPart, drawLayersOf, drawPasses } from "./drawLayers";
import type { EnemyType } from "../types";
import { renderArcadeHud } from "./arcadeHud";
import type { Cabinet } from "./cabinet/Cabinet";

/** Sim pixels to canvas pixels. All tile drawing below already uses canvas-sized tiles. */
const px = (simPx: number) => simPx * RENDER_SCALE;

export default class GameRenderer {
  private ctx: CanvasRenderingContext2D;
  /** The current maze's walls, in their normal and flash colors. */
  private readonly walls = new WallPictures();

  constructor(ctx: CanvasRenderingContext2D) {
    this.ctx = ctx;
  }

  /** Practice overlays (pattern trail, first-death heatmap), owned by the runner. */
  public practice: PracticeTools | null = null;
  /** The floating fruit points (plan P2), owned by the runner. */
  public popups: ScorePopups | null = null;
  /** Input latency readout for the debug overlay (Phase 5), owned by the runner. */
  public latency: LatencyMeter | null = null;
  public cabinet: Cabinet | null = null;

  /**
   * The canvas's pixels per canvas unit changed (the page resized it, or moved to a screen with
   * another pixel ratio): draw at that scale.
   */
  public setScale(scale: number): void {
    this.ctx.setTransform(scale, 0, 0, scale, 0, 0);
  }

  public render(engine: GameEngine) {
    const ctx = this.ctx;
    ctx.save();

    // Clear background
    ctx.fillStyle = engine.maze.bgColor || "#000000";
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    const { crtFilter } = engine.settings;

    // The attract loop: no game, the cabinet's screen and its HUD (the credits at the bottom)
    const attract = this.cabinet?.screen;
    if (attract && this.cabinet) {
      attract.render(ctx, engine, this.cabinet.screenFrame, this.cabinet.hint);
      renderArcadeHud(ctx, engine, { credits: this.cabinet.creditText, twoUp: true });
      if (crtFilter) this.renderCRTFilter();
      ctx.restore();
      return;
    }

    // An intermission draws its own scene; the HUD rows it keeps go on top
    const intermission = engine.intermission;
    if (intermission) {
      intermission.render(ctx, engine, engine.intermissionFrame);
      renderArcadeHud(ctx, engine, { scoreRows: intermission.showsScoreRows });
      if (crtFilter) this.renderCRTFilter();
      ctx.restore();
      return;
    }

    // The black screen before a level's READY: everything goes, the score rows too (as on the
    // original)
    if (!engine.boardVisible) {
      if (crtFilter) this.renderCRTFilter();
      ctx.restore();
      return;
    }

    // The level's layers, back to front (its drawOrder; drawLayers.ts): the walls, the dots, the
    // actors, the HUD, each drawn when its layer comes. On the arcade's maze: the walls, the dots,
    // the actors, then the HUD over them
    const enemyTypes = Object.keys(engine.enemies) as EnemyType[];
    let actorsBegun = false;
    let learnDrawn = false;
    for (const pass of drawPasses(drawLayersOf(engine.maze))) {
      if (pass.has("walls")) this.renderWalls(engine);
      if (pass.has("dots")) this.renderDots(engine);
      const enemies = new Set(enemyTypes.filter((t) => pass.has(t)));
      const actors = pass.has("fruit") || pass.has("nibble") || enemies.size > 0;
      if (actors && !actorsBegun) {
        // Practice overlays (the saved pattern, the first-death heatmap; Phase 5) under the actors
        this.practice?.render(ctx, engine, px);
        actorsBegun = true;
      }
      if (pass.has("fruit")) renderFruit(ctx, engine);
      // The Learn overlays (enemy targets and paths) under the enemies, over the fruit
      if (enemies.size > 0 && !learnDrawn) {
        renderPlayerOverlay(ctx, engine);
        learnDrawn = true;
      }
      if (enemies.size > 0) renderEnemies(ctx, engine, enemies);
      if (pass.has("nibble")) {
        renderNibble(ctx, engine);
        // The points an eaten enemy or fruit is worth, over the actors
        this.popups?.render(ctx, px);
      }
      const anchors = new Set(HUD_ANCHORS.filter((n) => pass.has(n as DrawPart)));
      if (anchors.size > 0) {
        this.renderHud(engine, anchors);
        this.renderStateBanners(engine, anchors);
      }
    }

    // Debug overlay layers (F1, dev builds; plan T1-T3), over everything
    if (engine.settings.debugOverlay) renderDebugOverlay(ctx, engine, this.latency?.stats ?? null);

    // Render CRT Scanlines if enabled
    if (crtFilter) {
      this.renderCRTFilter();
    }

    ctx.restore();
  }

  /**
   * The arcade score and status texts (T13) for the anchors on this layer. In the demo the score
   * stays 00 and the bottom row shows the credits, as on the original; in a two-player game both
   * scores show and the playing player's label blinks.
   */
  private renderHud(engine: GameEngine, only: ReadonlySet<HudAnchorName>) {
    const cabinet = this.cabinet;
    if (cabinet?.inDemo) {
      renderArcadeHud(this.ctx, engine, {
        credits: cabinet.creditText,
        demo: { highScore: cabinet.shownHighScore },
        twoUp: true,
        only,
      });
      return;
    }
    const scores = cabinet?.scores;
    renderArcadeHud(this.ctx, engine, {
      players: scores && cabinet ? { current: cabinet.currentPlayer, scores } : undefined,
      only,
    });
  }

  /** The walls and the gate (the collision grid). */
  private renderWalls(engine: GameEngine) {
    const maze = engine.maze;
    const wallColor = mazeFlashWallColor(engine) ?? maze.wallColor;
    const ctx = this.ctx;
    ctx.save();
    ctx.imageSmoothingEnabled = false; // pixel art: sharp squares at any size
    const picture = this.walls.get(maze, wallColor);
    ctx.drawImage(picture, 0, 0, maze.width * TILE_SIZE, maze.height * TILE_SIZE);
    ctx.restore();
  }

  /** The dots and energizers (the `collectibles` layer). */
  private renderDots(engine: GameEngine) {
    const ctx = this.ctx;
    const maze = engine.maze;
    // The energizers blink on game frames (they hold still while paused and slow with the
    // practice speed); always lit with reduced flashing
    const energizerFrame = engine.settings.reducedFlash ? 0 : engine.energizerFrame;

    for (let r = 0; r < maze.height; r++) {
      for (let c = 0; c < maze.width; c++) {
        const tile = maze.tiles[r][c];
        const x = (c + 0.5) * TILE_SIZE;
        const y = (r + 0.5) * TILE_SIZE;

        if (tile === "DOT") {
          drawDotAt(ctx, x, y);
        } else if (tile === "ENERGIZER") {
          drawEnergizerAt(ctx, x, y, energizerFrame);
        }
      }
    }
  }

  /** The board's messages; `only`: just the anchors on the layer being drawn. */
  private renderStateBanners(engine: GameEngine, only?: ReadonlySet<HudAnchorName>) {
    const ctx = this.ctx;
    ctx.save();
    ctx.textBaseline = "middle";

    // Where the level puts them (its HudAnchor entities; the arcade's places by default:
    // "READY!" and "GAME OVER" under the house, "PLAYER ONE" where Vex starts)
    const hud = hudOf(engine.maze);
    const say = (text: string, name: HudAnchorName) => {
      if (only && !only.has(name)) return;
      const at = hud[name];
      ctx.textAlign = at.align;
      ctx.fillText(text, px(at.x), px(at.y));
    };

    // The attract loop's demo: READY! as a game starts, then "DEMO PLAY" in its place to the end
    // (the original shows "GAME OVER" there all along; this one says what it is)
    if (this.cabinet?.inDemo) {
      ctx.font = arcadeFont(16);
      const ready = engine.playState === "READY";
      ctx.fillStyle = ready ? "#ffff00" : "#ff0000";
      say(ready ? "READY!" : "DEMO PLAY", "message");
      ctx.restore();
      return;
    }

    // Watching a replay (T12): a marker between the lives and the fruit in the bottom rows
    if (engine.watchingReplay) {
      ctx.font = arcadeFont(12);
      ctx.fillStyle = "#ff3b3b";
      say("● REPLAY", "replay");
    }

    if (engine.playState === "READY") {
      ctx.font = arcadeFont(16);
      // A new game (or turn) first shows "PLAYER ONE" (or TWO), before the actors appear
      if (engine.phase === "PLAYER_ONE") {
        ctx.fillStyle = "#00ffff";
        say(this.cabinet?.playerLabel ?? "PLAYER ONE", "playerLabel");
      }
      ctx.fillStyle = "#ffff00";
      say("READY!", "message");
    } else if (engine.playState === "GAME_OVER") {
      ctx.font = arcadeFont(16);
      // Two players: whose game is over
      if (this.cabinet?.players === 2) {
        ctx.fillStyle = "#00ffff";
        say(this.cabinet.playerLabel, "playerLabel");
      }
      ctx.fillStyle = "#ff0000";
      say("GAME OVER", "message");
    } else if (engine.playState === "LEVEL_CLEAR") {
      ctx.font = arcadeFont(16);
      ctx.fillStyle = "#00ff88";
      say("LEVEL CLEARED!", "message");
    }

    ctx.restore();
  }

  private renderCRTFilter() {
    const ctx = this.ctx;
    // Scanlines
    ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
    for (let y = 0; y < CANVAS_HEIGHT; y += 3) {
      ctx.fillRect(0, y, CANVAS_WIDTH, 1.2);
    }

    // Subtle CRT vignette
    const grad = ctx.createRadialGradient(
      CANVAS_WIDTH / 2,
      CANVAS_HEIGHT / 2,
      CANVAS_WIDTH * 0.4,
      CANVAS_WIDTH / 2,
      CANVAS_HEIGHT / 2,
      CANVAS_WIDTH * 0.75
    );
    grad.addColorStop(0, "rgba(0, 0, 0, 0)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0.45)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }
}
