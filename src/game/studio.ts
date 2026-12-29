/**
 * The game's end of the link with Game Studio 2D, in dev builds (`connectStudio`, and the
 * dev-server plugin `gs2dStudioLink`, both of `@gs2d/contracts`): the Studio shows which maze is
 * played, and its Play button starts a level of an LDtk file here. A sound it writes is read again
 * and played.
 *
 * The link is made once, when this module loads; the page puts its game behind it. So a page that
 * mounts again (React, hot updates) never listens twice, and Vite drops this module's listeners
 * when the module itself is replaced. A production build has no `import.meta.hot`, and leaves the
 * link's code out.
 */
import { type LevelRef, connectStudio } from "@gs2d/contracts";
import { reloadSounds } from "../audio/soundFiles";
import { GAME_TITLE } from "../brand";

/** What the page does for the Studio. */
export interface StudioGame {
  /** The level being played, or null (the built-in maze). */
  currentLevel(): LevelRef | null;
  /** Starts a level from its beginning; throws the reason when it can't. */
  playLevel(level: LevelRef): Promise<void>;
}

let game: StudioGame | null = null;

const link =
  import.meta.hot &&
  connectStudio(import.meta.hot, {
    name: GAME_TITLE,
    currentLevel: () => game?.currentLevel() ?? null,
    playLevel: async (level) => {
      if (!game) throw new Error("The game isn't running on its page: see the page for why.");
      await game.playLevel(level);
    },
    // Sounds only: the sprites and levels come with Vite's hot updates (assetFolders.ts)
    reloadAssets: reloadSounds,
  });

/** Puts the page's game behind the link; returns the way to take it off. */
export function linkGame(linked: StudioGame): () => void {
  game = linked;
  link?.changed();
  return () => {
    if (game === linked) game = null;
  };
}

/** Tells the Studio that another level may be playing. */
export const levelChanged = (): void => link?.changed();
