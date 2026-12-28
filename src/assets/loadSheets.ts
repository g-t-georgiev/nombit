import type { AnimationAsset, SpriteSheetAsset } from "@gs2d/contracts";
import { AssetError, type SkinRegistry } from "./SkinRegistry";
import { isTexturePackerJson, sheetFromTexturePacker } from "./texturePacker";

const reason = (error: unknown): string =>
  error instanceof AssetError ? error.errors.join(" ") : String(error);

/**
 * Loads sprite sheets (the Studio's or TexturePacker JSON) with their images, then animation
 * files, into `registry`: `files` is path → parsed JSON, `imageUrl` the address of an image beside
 * them. One that can't be used is left out. Returns the ids loaded and what is wrong: every file
 * that failed, and every clip in `required` that nothing loaded can draw.
 */
export async function loadSheets(
  registry: SkinRegistry,
  files: Record<string, unknown>,
  imageUrl: (name: string) => string | undefined,
  required: readonly string[]
): Promise<{ ids: string[]; problems: string[] }> {
  const ids: string[] = [];
  const problems: string[] = [];
  const animations: AnimationAsset[] = [];
  for (const [path, raw] of Object.entries(files)) {
    const file = path.split("/").pop() ?? path;
    const kind = (raw as { kind?: unknown })?.kind;
    if (kind === "animation") {
      animations.push(raw as AnimationAsset);
      continue;
    }
    try {
      const sheet = isTexturePackerJson(raw)
        ? sheetFromTexturePacker(raw)
        : (raw as SpriteSheetAsset);
      if (sheet?.kind !== "spritesheet") continue; // not an asset of ours
      const url = typeof sheet.image === "string" ? imageUrl(sheet.image) : undefined;
      if (!url) {
        problems.push(`${file}: its image ${sheet.image} is missing.`);
        continue;
      }
      // Loaded first for its own message: the browser's doesn't say which image it was
      const image = new Image();
      image.src = url;
      try {
        await image.decode();
      } catch {
        problems.push(`${file}: its image ${sheet.image} can't be loaded, or isn't an image.`);
        continue;
      }
      await registry.replace(sheet, image);
      ids.push(sheet.id);
    } catch (error) {
      problems.push(`${file}: ${reason(error)}`);
    }
  }
  for (const animation of animations) {
    try {
      await registry.replace(animation);
      ids.push(animation.id);
    } catch (error) {
      problems.push(`The animation "${animation.id}": ${reason(error)}`);
    }
  }
  const missing = registry.missing(required);
  if (missing.length > 0 && missing.length === required.length) {
    problems.push("There is no drawing for anything in the game.");
  } else problems.push(...missing.map((clip) => `There is no drawing called ${clip}.`));
  return { ids, problems };
}
