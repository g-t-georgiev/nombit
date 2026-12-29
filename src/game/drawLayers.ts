import type { EnemyType, MazeData } from "../types";
import { HUD_ANCHORS, type HudAnchorName } from "./hudAnchors";

/**
 * What the game draws, by the level layer it belongs to, and the order the layers are drawn in:
 * the level's `drawOrder` (back to front; the Studio's contract), as in LDtk and the engines that
 * load its levels, where layers stack and entities take their layer's place.
 *
 * - The walls and the gate belong to the `collision` grid, the dots and energizers to the one
 *   layer they are all on (`collectibles` on the built-in maze).
 * - Nibble, each enemy, the fruit and each HUD anchor belong to the layer their entity is on.
 *
 * A part whose layer the order doesn't name is drawn last, over the rest (a HUD anchor the level
 * leaves out, say). The practice and Learn overlays and the score popups are the game's own
 * aids, not level content: they go with the actors (the overlays just under the first of them,
 * the popups right over Nibble).
 */
export type DrawPart = "walls" | "dots" | "fruit" | "nibble" | EnemyType | HudAnchorName;

export interface DrawLayers {
  /** Layer names, back to front. */
  order: string[];
  /** Each part's layer. */
  parts: Record<DrawPart, string>;
}

export const COLLISION_LAYER = "collision";
export const COLLECTIBLES_LAYER = "collectibles";
/** The scatter targets: marks for the game, not drawn with the layers. */
export const TARGETS_LAYER = "targets";
export const ACTORS_LAYER = "actors";
export const HUD_LAYER = "hud";

const ENEMIES: EnemyType[] = ["VEX", "LOOM", "DRIFT", "MOPE"];

/** The game's own layers, as in its maze file: the maze, what is to eat, the actors, the HUD. */
export function defaultDrawLayers(): DrawLayers {
  const parts = {
    walls: COLLISION_LAYER,
    dots: COLLECTIBLES_LAYER,
    fruit: ACTORS_LAYER,
    nibble: ACTORS_LAYER,
  } as Record<DrawPart, string>;
  for (const type of ENEMIES) parts[type] = ACTORS_LAYER;
  for (const name of HUD_ANCHORS) parts[name] = HUD_LAYER;
  const order = [COLLISION_LAYER, COLLECTIBLES_LAYER, TARGETS_LAYER, ACTORS_LAYER, HUD_LAYER];
  return { order, parts };
}

const DEFAULT = defaultDrawLayers();

/** A maze's layers: its level's, else the game's own. */
export function drawLayersOf(maze: Pick<MazeData, "drawLayers">): DrawLayers {
  return maze.drawLayers ?? DEFAULT;
}

/**
 * The layers to draw, in order, each with its parts; a part on a layer the order doesn't name
 * comes in one more pass at the end.
 */
export function drawPasses(layers: DrawLayers): Array<Set<DrawPart>> {
  const passes = layers.order.map(() => new Set<DrawPart>());
  const last = new Set<DrawPart>();
  for (const [part, layer] of Object.entries(layers.parts) as Array<[DrawPart, string]>) {
    const i = layers.order.indexOf(layer);
    (i < 0 ? last : passes[i]).add(part);
  }
  return [...passes, last].filter((p) => p.size > 0);
}
