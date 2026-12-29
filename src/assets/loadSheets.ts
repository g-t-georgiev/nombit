import type { AnimationAsset, SpriteSheetAsset } from "@gs2d/contracts";
import { AssetError, type SkinRegistry } from "./SkinRegistry";
import { isTexturePackerJson, sheetFromTexturePacker } from "./texturePacker";

const reason = (error: unknown): string =>
  error instanceof AssetError ? error.errors.join(" ") : String(error);

/**
 * Loads sprite sheets (the Studio's or TexturePacker JSON) with their images, then animation
 * files, into `registry`: `files` is path → parsed JSON, `imageUrl` the address of an image beside
 * them. Returns the id each file gave (`ids`, by path) and what is wrong: every file that failed,
 * and every clip in `required` that nothing loaded can draw.
 *
 * Files read again bring the `ids` of the time before: one that can't be used now leaves what it
 * gave then in place, and what no file gives any more is taken off. The first time, a file that
 * can't be used is left out.
 */
export async function loadSheets(
  registry: SkinRegistry,
  files: Record<string, unknown>,
  imageUrl: (name: string) => string | undefined,
  required: readonly string[],
  before: Readonly<Record<string, string>> = {}
): Promise<{ ids: Record<string, string>; problems: string[] }> {
  const ids: Record<string, string> = {};
  const problems: string[] = [];
  const animations: Array<[string, AnimationAsset]> = [];
  const failed = (path: string, problem: string) => {
    const old = before[path];
    if (old !== undefined) ids[path] = old;
    problems.push(old === undefined ? problem : `${problem} The old drawings stay.`);
  };
  for (const [path, raw] of Object.entries(files)) {
    const file = path.split("/").pop() ?? path;
    const kind = (raw as { kind?: unknown })?.kind;
    if (kind === "animation") {
      animations.push([path, raw as AnimationAsset]);
      continue;
    }
    try {
      const sheet = isTexturePackerJson(raw)
        ? sheetFromTexturePacker(raw)
        : (raw as SpriteSheetAsset);
      if (sheet?.kind !== "spritesheet") continue; // not an asset of ours
      const url = typeof sheet.image === "string" ? imageUrl(sheet.image) : undefined;
      if (!url) {
        failed(path, `${file}: its image ${sheet.image} is missing.`);
        continue;
      }
      // Loaded first for its own message: the browser's doesn't say which image it was
      const image = new Image();
      image.src = url;
      try {
        await image.decode();
      } catch {
        failed(path, `${file}: its image ${sheet.image} can't be loaded, or isn't an image.`);
        continue;
      }
      await registry.replace(sheet, image);
      ids[path] = sheet.id;
    } catch (error) {
      failed(path, `${file}: ${reason(error)}`);
    }
  }
  for (const [path, animation] of animations) {
    try {
      await registry.replace(animation);
      ids[path] = animation.id;
    } catch (error) {
      failed(path, `The animation "${animation.id}": ${reason(error)}`);
    }
  }
  const given = new Set(Object.values(ids));
  for (const id of Object.values(before)) if (!given.has(id)) registry.remove(id);
  const missing = registry.missing(required);
  if (missing.length > 0 && missing.length === required.length) {
    problems.push("There is no drawing for anything in the game.");
  } else problems.push(...missing.map((clip) => `There is no drawing called ${clip}.`));
  return { ids, problems };
}
