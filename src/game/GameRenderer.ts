import { renderFruit, renderEnemies, renderPlayer } from "./render/actors";
import { renderPlayerOverlay } from "./render/playerOverlay";
import type { ScorePopups } from "./scorePopups";
import type { LatencyMeter } from "./latencyMeter";
import type { PracticeTools } from "./practiceTools";
import { mazeFlashWallColor } from "./accessibility";
import type { MazeData } from "../types";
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

/** An energizer's radius in canvas pixels: nearly its whole tile. */
const ENERGIZER_RADIUS = 7;

export default class GameRenderer {
  private ctx: CanvasRenderingContext2D;
  /** Cached wall layers (A6): the current maze in its normal and flash colors. */
  private wallCache: Array<{ maze: MazeData; wallColor: string; canvas: HTMLCanvasElement }> = [];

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
   * another pixel ratio): draw at that scale, and redraw the cached walls at it.
   */
  public setScale(scale: number): void {
    this.ctx.setTransform(scale, 0, 0, scale, 0, 0);
    this.wallCache = [];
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
      const actors = pass.has("fruit") || pass.has("player") || enemies.size > 0;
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
      if (pass.has("player")) {
        renderPlayer(ctx, engine);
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
   * The static walls and gate, drawn once per maze and wall color into an offscreen canvas
   * (plan A6). Walls never change within a maze; only dots do, and those are drawn per frame.
   */
  private wallLayer(maze: MazeData, wallColor: string): HTMLCanvasElement {
    const cached = this.wallCache.find((c) => c.maze === maze && c.wallColor === wallColor);
    if (cached) return cached.canvas;

    // Match the main canvas's pixel ratio so the cached walls stay sharp
    const scale = this.ctx.getTransform().a || 1;
    const canvas = document.createElement("canvas");
    canvas.width = CANVAS_WIDTH * scale;
    canvas.height = CANVAS_HEIGHT * scale;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(scale, scale);

    for (let r = 0; r < maze.height; r++) {
      for (let c = 0; c < maze.width; c++) {
        const tile = maze.tiles[r][c];
        const x = c * TILE_SIZE;
        const y = r * TILE_SIZE;
        if (tile === "WALL") {
          ctx.fillStyle = wallColor;
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          // Hollow the inside of thick walls for the double-line look
          const hasTop = r > 0 && maze.tiles[r - 1][c] === "WALL";
          const hasBot = r < maze.height - 1 && maze.tiles[r + 1][c] === "WALL";
          const hasLeft = c > 0 && maze.tiles[r][c - 1] === "WALL";
          const hasRight = c < maze.width - 1 && maze.tiles[r][c + 1] === "WALL";
          if (hasTop && hasBot && hasLeft && hasRight) {
            ctx.fillStyle = maze.bgColor || "#000000";
            ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          }
        } else if (tile === "GATE") {
          ctx.fillStyle = maze.gateColor || "#ffb8ff";
          ctx.fillRect(x, y + TILE_SIZE / 2 - 2, TILE_SIZE, 4);
        }
      }
    }

    // Keep the normal and the flash-white layer of the current maze only
    this.wallCache = this.wallCache.filter((c) => c.maze === maze);
    this.wallCache.push({ maze, wallColor, canvas });
    return canvas;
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
    this.ctx.drawImage(this.wallLayer(maze, wallColor), 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  /** The dots and energizers (the `collectibles` layer). */
  private renderDots(engine: GameEngine) {
    const ctx = this.ctx;
    const maze = engine.maze;

    for (let r = 0; r < maze.height; r++) {
      for (let c = 0; c < maze.width; c++) {
        const tile = maze.tiles[r][c];
        const x = c * TILE_SIZE;
        const y = r * TILE_SIZE;

        if (tile === "DOT") {
          ctx.fillStyle = maze.dotColor;
          ctx.fillRect(x + TILE_SIZE / 2 - 2, y + TILE_SIZE / 2 - 2, 4, 4);
        } else if (tile === "ENERGIZER") {
          // Blinks on and off on game frames (it holds still while paused and slows with the
          // practice speed); always on with reduced flashing
          if (!engine.energizersShown && !engine.settings.reducedFlash) continue;
          const radius = ENERGIZER_RADIUS;

          ctx.fillStyle = maze.dotColor;
          ctx.beginPath();
          ctx.arc(x + TILE_SIZE / 2, y + TILE_SIZE / 2, radius, 0, Math.PI * 2);
          ctx.fill();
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
    // "READY!" and "GAME OVER" under the house, "PLAYER ONE" where Blinky starts)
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
