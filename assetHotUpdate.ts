import type { EnvironmentModuleNode, Plugin } from "vite-plus";

/** The game's data files, which code reads with `import.meta.glob`. */
const ASSET = /\.(json|ldtk|png|webp|gif|jpe?g)$/;

/**
 * Keeps the page, and the game in progress, when an asset's file is deleted or written again (a
 * sound set's sound, a level, a sheet). Vite reloads the page for a file with a module that
 * nothing imports: one left from before the file was deleted, or the plain twin of a file read
 * with `?raw`. Without those, only the modules whose glob matches the file run again.
 */
export function assetHotUpdate(): Plugin {
  return {
    name: "asset-hot-update",
    apply: "serve",
    hotUpdate({ type, file, modules, timestamp }) {
      if (type === "update" || !ASSET.test(file)) return;
      const { moduleGraph } = this.environment;
      const unused = (m: EnvironmentModuleNode) => m.importers.size === 0 && !m.isSelfAccepting;
      // Read anew once something imports it again
      for (const m of modules) {
        if (unused(m)) moduleGraph.invalidateModule(m, new Set(), timestamp, true);
      }
      return modules.filter((m) => !unused(m));
    },
  };
}
