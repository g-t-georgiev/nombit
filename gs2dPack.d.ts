// Written by Game Studio 2D (vp run game:plugin); don't edit, write it again to update.
// Packs the Aseprite drawings beside a .gs2dpack file while the dev server runs.
export interface PackOptions {
  /** The game's folder, where its gs2d.json is. Defaults to Vite's root. */
  dir?: string;
}
export function gs2dPack(options?: PackOptions): {
  name: string;
  apply: "serve";
  configureServer(server: {
    config: {
      root: string;
      logger: { info(text: string): void; warn(text: string): void; error(text: string): void };
    };
    watcher: {
      add(path: string): unknown;
      on(event: "all", listener: (event: string, path: string) => void): unknown;
    };
  }): void;
};
