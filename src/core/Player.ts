import { Actor } from "./Actor";
import { tileAt } from "../game/mazeAnalysis";
import type { Direction, LevelSpeedConfig, MazeData, PlayerState } from "../types";
import { CORNER_WINDOW_LOW, TILE_SIZE } from "../game/constants";
import { getDirectionVector, getOppositeDirection } from "../game/enemyAiUtils";
import { getSpeedConfigForLevel } from "../game/levelTable";

/**
 * Mouth frame per pixel inside the tile (0 = the tile's left/top edge, 4 = its center). A blocked
 * The player stops on pixel 3 moving right or down (wide open) and on pixel 4 moving left or up
 * (half open), as on footage of the original.
 */
const MOUTH_FRAMES: ReadonlyArray<0 | 1 | 2> = [1, 1, 2, 2, 1, 1, 0, 0];

/**
 * The player Actor specialized with player input buffering, responsive cornering,
 * immediate 180-degree directional reversal, and chomp animation properties.
 */
export class Player extends Actor {
  /** He has moved since this life began: until then he is drawn as a closed circle. */
  public hasMoved: boolean = false;
  public isDying: boolean = false;
  public deathProgress: number = 0;
  public invincible: boolean = false;
  public eatingFreezeFrames: number = 0;
  /**
   * During a pre- or post-turn, the coordinate on the old axis (x for a vertical turn, y for a
   * horizontal one) that the player is easing onto, 1 px per px traveled. Null when on-axis.
   */
  public cornerTarget: number | null = null;

  constructor(x: number, y: number, dir: Direction = "LEFT") {
    super(x, y, dir);
  }

  /**
   * Sets player input direction.
   * If input is exactly 180° opposite to current movement, the player reverses immediately mid-tile!
   */
  public setRequestedDirection(dir: Direction): void {
    this.nextDir = dir;
    if (getOppositeDirection(this.dir) === dir) {
      this.dir = dir;
    }
  }

  /**
   * Tries to turn into the buffered direction (arcade cornering, Dossier "Cornering").
   *
   * The turn is allowed anywhere inside the turn window around the center of the tile
   * The player is passing (see CORNER_WINDOW_LOW / CORNER_WINDOW_HIGH), as long as that tile is open
   * in the new direction. The player does not snap: it keeps its position and eases onto the new
   * lane diagonally while moving (see stepOnePixel).
   */
  public tryTurn(maze: MazeData): boolean {
    if (this.nextDir === this.dir || this.nextDir === "NONE") return false;

    const vertical = this.nextDir === "UP" || this.nextDir === "DOWN";
    // Coordinate on the axis being left, and the turn center whose window contains it.
    const along = vertical ? this.x : this.y;
    const center = Player.turnCenter(along);
    // Lane the player currently travels on (its target lane if it is still finishing a turn).
    const across = this.cornerTarget ?? (vertical ? this.y : this.x);

    const turnCol = Math.floor((vertical ? center : across) / TILE_SIZE);
    const turnRow = Math.floor((vertical ? across : center) / TILE_SIZE);
    const { dx, dy } = getDirectionVector(this.nextDir);
    if (!Player.isOpen(turnCol + dx, turnRow + dy, maze)) return false;

    // Finish any turn in progress on the other axis first, then start this one.
    if (this.cornerTarget !== null) {
      if (vertical) this.y = this.cornerTarget;
      else this.x = this.cornerTarget;
    }
    this.dir = this.nextDir;
    this.cornerTarget = along === center ? null : center;
    return true;
  }

  /** Center pixel of the turn whose window contains coordinate `v`. */
  public static turnCenter(v: number): number {
    const half = TILE_SIZE / 2;
    const col = Math.floor((v - half + CORNER_WINDOW_LOW) / TILE_SIZE);
    return col * TILE_SIZE + half;
  }

  /** Whether the player may occupy a tile. Off-grid columns are open only on tunnel rows. */
  public static isOpen(col: number, row: number, maze: MazeData): boolean {
    const tile = tileAt(maze, col, row);
    return tile !== "WALL" && tile !== "GATE" && tile !== "ENEMY_HOUSE";
  }

  /**
   * Moves one pixel in the current direction, plus one pixel toward the lane while cornering.
   *
   * @returns false (without moving) when a wall blocks the way.
   */
  public stepOnePixel(maze: MazeData): boolean {
    const { dx, dy } = getDirectionVector(this.dir);
    const vertical = dy !== 0;
    // Probe from the lane the player is heading onto, half a tile + 1 px ahead.
    const laneX = vertical ? (this.cornerTarget ?? this.x) : this.x;
    const laneY = vertical ? this.y : (this.cornerTarget ?? this.y);
    const reach = TILE_SIZE / 2 + 1;
    const probeCol = Math.floor((laneX + dx * reach) / TILE_SIZE);
    const probeRow = Math.floor((laneY + dy * reach) / TILE_SIZE);

    if (!Player.isOpen(probeCol, probeRow, maze)) {
      // Blocked: settle onto the lane center and stop.
      if (this.cornerTarget !== null) {
        if (vertical) this.x = this.cornerTarget;
        else this.y = this.cornerTarget;
        this.cornerTarget = null;
      }
      this.snapToAxis(this.dir);
      return false;
    }

    this.x += dx;
    this.y += dy;

    if (this.cornerTarget !== null) {
      if (vertical) this.x += Math.sign(this.cornerTarget - this.x);
      else this.y += Math.sign(this.cornerTarget - this.y);
      if ((vertical ? this.x : this.y) === this.cornerTarget) this.cornerTarget = null;
    }

    this.handleTunnelWrap(maze);
    return true;
  }

  /**
   * The mouth frame to draw: 0 closed, 1 half open, 2 wide open. Closed until he first moves;
   * then it follows his position inside the tile along the axis he faces (closed, half, open,
   * half every 8 px), so it chomps only while he moves and holds its frame when he stops. Against a
   * wall it is wide open facing right or down and half open facing left or up, as on footage of
   * the original (17 stops); the arcade's own pixel-to-frame table is not documented.
   */
  public get mouthFrame(): 0 | 1 | 2 {
    const position = this.mouthPosition;
    return position < 0 ? 0 : MOUTH_FRAMES[position];
  }

  /**
   * Where the mouth is in its 8-pixel chomp: the position inside the tile along the axis it
   * faces (0-7), or -1 until it first moves (closed). A skin with other than 3 mouth drawings
   * spreads them over these 8 pixels.
   */
  public get mouthPosition(): number {
    if (!this.hasMoved) return -1;
    const along = this.dir === "UP" || this.dir === "DOWN" ? this.y : this.x;
    return ((along % TILE_SIZE) + TILE_SIZE) % TILE_SIZE;
  }

  /**
   * Exports plain state representation for snapshots and renderers.
   */
  public toState(): PlayerState {
    return {
      x: this.x,
      y: this.y,
      dir: this.dir,
      nextDir: this.nextDir,
      speed: this.speed,
      hasMoved: this.hasMoved,
      isDying: this.isDying,
      deathProgress: this.deathProgress,
      invincible: this.invincible,
      eatingFreezeFrames: this.eatingFreezeFrames,
      cornerTarget: this.cornerTarget,
    };
  }

  /**
   * Restores state from a snapshot.
   */
  public restoreFromState(state: PlayerState): void {
    this.x = state.x;
    this.y = state.y;
    this.dir = state.dir;
    this.nextDir = state.nextDir;
    this.speed = state.speed;
    this.hasMoved = state.hasMoved ?? true;
    this.isDying = state.isDying;
    this.deathProgress = state.deathProgress;
    this.invincible = state.invincible;
    this.eatingFreezeFrames = state.eatingFreezeFrames ?? 0;
    this.cornerTarget = state.cornerTarget ?? null;
  }

  /**
   * Computes the authentic speed percentage for the player based on state and level.
   */
  public getSpeedPercentage(
    level: number,
    isFrightened: boolean,
    levelOrConfig: number | LevelSpeedConfig
  ): number {
    const config =
      typeof levelOrConfig === "number" ? getSpeedConfigForLevel(level) : levelOrConfig;

    return isFrightened ? config.playerFright : config.playerNormal;
  }
}
