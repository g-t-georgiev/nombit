/**
 * The game's asset folders, where Game Studio 2D writes (see gs2d.json at the repository's root):
 *
 * - `assets/sprites/`: sprite sheets (`*.sheet.json`, or TexturePacker JSON) with their images
 *   beside them, and optional `*.animation.json`. Every sheet goes in the skin (a later one wins
 *   per clip). The game's own art is there too: a sheet for each folder of `art/`, packed from
 *   its Aseprite drawings by the dev server (gs2dPack.js).
 * - `assets/levels/`: LDtk projects (`*.ldtk`, one maze per LDtk level) and levels in the
 *   Studio's older files (`*.level.json`), the mazes the player can choose in Options.
 *
 * The files are bundled at build time. In dev builds, when LDtk saves or the Studio writes a file
 * ("Send to game", or export on save), Vite runs this module again and the new art and levels show at
 * once, without reloading the game.
 */
import { setArtProblems } from "../assets/artProblems";
import { REQUIRED_CLIPS, skin } from "../assets/skin";
import { loadSheets } from "../assets/loadSheets";
import { levelLibrary } from "./levelLibrary";

const levelFiles = import.meta.glob("/assets/levels/*.level.json", {
  eager: true,
  import: "default",
});
/** As text: Vite only parses `.json`. */
const ldtkFiles = import.meta.glob<string>("/assets/levels/*.ldtk", {
  eager: true,
  query: "?raw",
  import: "default",
});
const spriteFiles = import.meta.glob("/assets/sprites/*.json", { eager: true, import: "default" });
const spriteImages = import.meta.glob<string>("/assets/sprites/*.{png,webp,gif,jpg,jpeg}", {
  eager: true,
  query: "?url",
  import: "default",
});

/** The ids this module put in the skin last time (so files taken away go too). */
const previous: string[] =
  (import.meta.hot?.data as { spriteIds?: string[] } | undefined)?.spriteIds ?? [];

/** Reads the folders: the levels now, the sprites as their images load; reports what's wrong. */
async function loadAssetFolders(): Promise<void> {
  levelLibrary.setFiles({ ...levelFiles, ...ldtkFiles });

  // In dev builds a new address each time: for one it has seen, the page reuses the old picture
  const fresh = import.meta.hot ? `?t=${Date.now()}` : "";
  const imageUrl = (name: string) => {
    const url = spriteImages[`/assets/sprites/${name}`];
    return url && url + fresh;
  };
  const { ids, problems } = await loadSheets(skin, spriteFiles, imageUrl, REQUIRED_CLIPS);
  for (const id of previous) if (!ids.includes(id)) skin.remove(id);
  if (import.meta.hot) (import.meta.hot.data as { spriteIds?: string[] }).spriteIds = ids;
  setArtProblems(problems);
}

// Read when the game's page loads (importing this module), and again in dev builds whenever a
// file in the folders changes: Vite runs the module again, and it accepts its own new version
void loadAssetFolders();
if (import.meta.hot) import.meta.hot.accept();
