/**
 * The game's asset folders, where Game Studio 2D writes (see gs2d.json at the repository's root):
 *
 * - `assets/sprites/`: sprite sheets (`*.sheet.json`, or TexturePacker JSON) with their images
 *   beside them, and optional `*.animation.json`. Every sheet goes in the skin (a later one wins
 *   per clip). `sprites.sheet.json` is the game's own art, packed from the Aseprite drawings in
 *   `art/` by the dev server (gs2dPack.js).
 * - `assets/levels/`: LDtk projects (`*.ldtk`, one maze per LDtk level) and levels in the
 *   Studio's older files (`*.level.json`), the mazes the player can choose in Options.
 *
 * The files are bundled at build time. In dev builds, when LDtk saves or the Studio writes a file
 * ("Send to game", or export on save), Vite runs this module again and the new art and levels show at
 * once, without reloading the game.
 */
import { type AnimationAsset, type SpriteSheetAsset } from "../assets/contracts";
import { setArtProblems } from "../assets/artProblems";
import { REQUIRED_CLIPS, skin } from "../assets/skin";
import { isTexturePackerJson, sheetFromTexturePacker } from "../assets/texturePacker";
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

  const problems: string[] = [];
  const ids: string[] = [];
  // In dev builds a new address each time: for one it has seen, the page reuses the old picture
  const fresh = import.meta.hot ? `?t=${Date.now()}` : "";
  const imageUrl = (name: string) => {
    const url = spriteImages[`/assets/sprites/${name}`];
    return url && url + fresh;
  };
  const animations: AnimationAsset[] = [];
  for (const [path, raw] of Object.entries(spriteFiles)) {
    const kind = (raw as { kind?: unknown })?.kind;
    if (kind === "animation") {
      animations.push(raw as AnimationAsset);
      continue;
    }
    const sheet = isTexturePackerJson(raw)
      ? sheetFromTexturePacker(raw)
      : (raw as SpriteSheetAsset);
    if (sheet?.kind !== "spritesheet") continue; // not an asset of ours
    const url = typeof sheet.image === "string" ? imageUrl(sheet.image) : undefined;
    if (!url) {
      problems.push(`${path}: its image "${sheet.image}" isn't beside it`);
      continue;
    }
    try {
      await skin.replace(sheet, url);
      ids.push(sheet.id);
    } catch (error) {
      problems.push(`${path}: ${String(error)}`);
    }
  }
  for (const animation of animations) {
    try {
      await skin.replace(animation);
      ids.push(animation.id);
    } catch (error) {
      problems.push(`animation "${animation.id}": ${String(error)}`);
    }
  }
  for (const id of previous) if (!ids.includes(id)) skin.remove(id);
  if (import.meta.hot) (import.meta.hot.data as { spriteIds?: string[] }).spriteIds = ids;
  const missing = skin.missing(REQUIRED_CLIPS);
  if (missing.length > 0) problems.push(`No sheet has: ${missing.join(", ")}`);
  setArtProblems(problems);
}

// Read when the game's page loads (importing this module), and again in dev builds whenever a
// file in the folders changes: Vite runs the module again, and it accepts its own new version
void loadAssetFolders();
if (import.meta.hot) import.meta.hot.accept();
