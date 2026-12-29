/**
 * The game's asset folders, where Game Studio 2D writes (see gs2d.json at the repository's root):
 *
 * - `assets/sprites/`: sprite sheets (`*.sheet.json`, or TexturePacker JSON) with their images
 *   beside them, and optional `*.animation.json`. Every sheet goes in the skin (a later one wins
 *   per clip). The game's own art is there too: a sheet for each pack in `workFiles/`, made from
 *   its Aseprite drawings by the dev server (gs2dPack.js).
 * - `assets/levels/`: LDtk projects (`*.ldtk`, one maze per LDtk level) and levels in the
 *   Studio's older files (`*.level.json`), the mazes the player can choose in Options.
 * - `skins/<id>/`: the skins (skinLibrary.ts), each with a `skin.json` and its own
 *   `assets/sprites/` and `assets/levels/`, which are loaded when it is chosen.
 *
 * The sounds, in `assets/sounds/` and a skin's own, are read by audio/soundFiles.ts.
 *
 * The files are bundled at build time. In dev builds, when LDtk saves or the Studio writes a file
 * ("Send to game", or export on save), Vite runs this module again and the new art and levels show at
 * once, without reloading the game. A sheet that can't be used leaves the drawings it had.
 */
import { setArtProblems } from "../assets/artProblems";
import { REQUIRED_CLIPS, skin } from "../assets/skin";
import { loadSheets } from "../assets/loadSheets";
import { skinToOpen } from "../utils/skinChoice";
import { levelLibrary } from "./levelLibrary";
import { skinLibrary } from "./skinLibrary";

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

const aboutSkins = import.meta.glob("/skins/*/skin.json", { eager: true, import: "default" });
const skinSheets = import.meta.glob("/skins/*/assets/sprites/*.json", { import: "default" });
const skinImages = import.meta.glob<string>("/skins/*/assets/sprites/*.{png,webp,gif,jpg,jpeg}", {
  eager: true,
  query: "?url",
  import: "default",
});
const skinLevels = import.meta.glob("/skins/*/assets/levels/*.ldtk", {
  query: "?raw",
  import: "default",
});

/** Kept in dev builds when Vite runs this module again: the id each file put in the skin (so files
 * taken away go too), which are there once it has run. */
const kept = (import.meta.hot?.data ?? {}) as { spriteIds?: Record<string, string> };

/** Reads the folders: the levels now, the sprites as their images load; reports what's wrong. */
async function loadAssetFolders(): Promise<void> {
  levelLibrary.setFiles({ ...levelFiles, ...ldtkFiles });

  // In dev builds a new address each time: for one it has seen, the page reuses the old picture
  const fresh = import.meta.hot ? `?t=${Date.now()}` : "";
  const imageUrl = (name: string) => {
    const url = spriteImages[`/assets/sprites/${name}`];
    return url && url + fresh;
  };
  skinLibrary.setFiles({
    about: aboutSkins,
    sheets: skinSheets,
    images: Object.fromEntries(Object.entries(skinImages).map(([p, url]) => [p, url + fresh])),
    levels: skinLevels,
  });
  const isFirst = kept.spriteIds === undefined;
  const chosen = isFirst ? skinToOpen((id) => skinLibrary.has(id)) : skinLibrary.chosen;
  // The skin's drawings are read first and shown last, so the game's own never flash by
  const showSkin = await skinLibrary.load(chosen);
  const { ids, problems } = await loadSheets(
    skin,
    spriteFiles,
    imageUrl,
    REQUIRED_CLIPS,
    kept.spriteIds
  );
  kept.spriteIds = ids;
  setArtProblems("game", "assets/sprites/", problems);
  showSkin();
}

/**
 * Settles once the drawings are read, or it is known that they can't be. They are read when the
 * game's page loads (importing this module), and again in dev builds whenever a file in the
 * folders changes: Vite runs the module again, and it accepts its own new version.
 */
export const assetsReady: Promise<void> = loadAssetFolders();
if (import.meta.hot) import.meta.hot.accept();
