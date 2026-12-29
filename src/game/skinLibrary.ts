/**
 * The game's skins: the same game with other drawings, sounds, colours and mazes. Each folder in `skins/`
 * is one, and its name is the skin's id (game/assetFolders.ts reads them, audio/soundFiles.ts
 * their sounds). A skin holds only what is different in it; the rest is the game's own.
 *
 * A skin's maze is played from the next level or game on (levelLibrary.ts); replays have the maze
 * they were made on in them. Nothing else in a skin touches the simulation.
 */
import { setArtProblems } from "../assets/artProblems";
import { COLOR_NAMES, type ColorName, type SkinColors, setSkinColors } from "../assets/colors";
import { loadSheets } from "../assets/loadSheets";
import { CLIP, skin } from "../assets/skin";
import { SkinRegistry } from "../assets/SkinRegistry";
import { levelLibrary } from "./levelLibrary";
import { samplePlan } from "./render/wallPlan";

export interface SkinEntry {
  /** Its folder's name. */
  id: string;
  /** For people. */
  name: string;
  colors: SkinColors;
  /** What is wrong with its skin.json. */
  errors: string[];
}

/** The files in `skins/`, by path from the repository's root ("/skins/moss/skin.json"). */
export interface SkinFiles {
  /** Every skin's `skin.json`. */
  about: Record<string, unknown>;
  /** The sheets in their `sprites/`, read when the skin is chosen. */
  sheets: Record<string, () => Promise<unknown>>;
  /** The addresses of the images beside them. */
  images: Record<string, string>;
  /** The LDtk files in their `levels/`, read when the skin is chosen. */
  levels?: Record<string, () => Promise<unknown>>;
}

/** A skin.json as an entry; what can't be used in it is left out, and said in `errors`. */
export function readSkin(id: string, raw: unknown): SkinEntry {
  const { name, colors } = (raw ?? {}) as { name?: unknown; colors?: unknown };
  const entry: SkinEntry = { id, name: id, colors: {}, errors: [] };
  if (typeof name === "string" && name.trim() !== "") entry.name = name;
  else entry.errors.push("skin.json: it needs a name.");
  for (const [key, value] of Object.entries((colors ?? {}) as Record<string, unknown>)) {
    if (!COLOR_NAMES.includes(key as ColorName)) {
      entry.errors.push(`skin.json: the game has no color "${key}".`);
    } else if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) {
      entry.errors.push(`skin.json: the color "${key}" must be written as "#rrggbb".`);
    } else entry.colors[key as ColorName] = value;
  }
  return entry;
}

/** The walls' drawing is cut by place, so it has one size. */
function wallsProblem(drawings: SkinRegistry): string[] {
  const walls = drawings.clip(CLIP.walls);
  const [w, h] = [samplePlan.cols * 8, samplePlan.rows * 8];
  const wrong = walls?.clip.sprites.some((sprite) => {
    const size = walls.sheet.sizeOf(sprite);
    return size?.w !== w || size.h !== h;
  });
  return wrong ? [`${CLIP.walls} must be ${w} × ${h} pixels.`] : [];
}

export class SkinLibrary {
  private files: SkinFiles = { about: {}, sheets: {}, images: {} };
  private list: readonly SkinEntry[] = [];
  private id: string | null = null;
  /** Goes up with every choice, so that only the last one counts. */
  private choice = 0;
  private listeners = new Set<() => void>();

  public get entries(): readonly SkinEntry[] {
    return this.list;
  }

  /** The skin in use, or null: the game's own look. */
  public get chosen(): string | null {
    return this.id;
  }

  public has(id: string | null): boolean {
    return this.list.some((s) => s.id === id);
  }

  /** The files as they are now. The skin in use stays as it is until it is loaded again. */
  public setFiles(files: SkinFiles): void {
    this.files = files;
    this.list = Object.entries(files.about)
      .map(([path, raw]) => readSkin(path.split("/")[2], raw))
      .sort((a, b) => a.name.localeCompare(b.name));
    this.changed();
  }

  /** Chooses a skin by its id, or the game's own look (null, or one there isn't). */
  public async choose(id: string | null): Promise<void> {
    const show = await this.load(id);
    show();
  }

  /** Chooses a skin and reads its drawings; what it returns shows them. */
  public async load(id: string | null): Promise<() => void> {
    const entry = this.list.find((s) => s.id === id);
    const choice = ++this.choice;
    this.id = entry?.id ?? null;
    this.changed();
    if (!entry) {
      return () => {
        if (choice === this.choice) this.show(null, {}, {}, "", []);
      };
    }
    const folder = `/skins/${entry.id}/assets/`;
    const drawings = new SkinRegistry();
    const errors = [...entry.errors];
    const read = async (files: Record<string, () => Promise<unknown>> = {}) => {
      const contents: Record<string, unknown> = {};
      await Promise.all(
        Object.keys(files)
          .filter((path) => path.startsWith(folder))
          .map(async (path) => {
            try {
              contents[path] = await files[path]();
            } catch (error) {
              errors.push(`${path.split("/").pop()}: ${String(error)}`);
            }
          })
      );
      return contents;
    };
    const [sheets, levels] = await Promise.all([read(this.files.sheets), read(this.files.levels)]);
    const imageUrl = (name: string) => this.files.images[`${folder}sprites/${name}`];
    errors.push(...(await loadSheets(drawings, sheets, imageUrl, [])).problems);
    errors.push(...wallsProblem(drawings));
    return () => {
      if (choice === this.choice) this.show(drawings, entry.colors, levels, entry.id, errors);
    };
  }

  public onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private show(
    drawings: SkinRegistry | null,
    colors: SkinColors,
    levels: Record<string, unknown>,
    id: string,
    errors: string[]
  ): void {
    levelLibrary.setSkinFiles(levels);
    setSkinColors(colors);
    skin.wear(drawings); // the page draws again
    setArtProblems("skin", `skins/${id}/`, [...errors, ...skin.misfits()]);
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }
}

/** The game's skins. */
export const skinLibrary = new SkinLibrary();
