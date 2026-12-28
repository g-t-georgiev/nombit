/// <reference types="node" />
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, normalizePath, type Plugin, type ViteDevServer } from "vite-plus";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { assetHotUpdate } from "../../assetHotUpdate";

describe("An asset's file deleted and written again (dev server)", () => {
  let server: ViteDevServer | undefined;
  let root = "";
  afterEach(async () => {
    await server?.close();
    rmSync(root, { recursive: true, force: true });
  });

  /** What the page is told when a file it reads by a glob is deleted, then written again. */
  async function deleteAndReturn(file: string, query: string, plugins: Plugin[]) {
    root = realpathSync.native(mkdtempSync(join(tmpdir(), "asset-returns-")));
    mkdirSync(join(root, "assets"));
    const path = join(root, "assets", file);
    writeFileSync(path, '{"name":"first"}');
    writeFileSync(
      join(root, "main.ts"),
      `export default import.meta.glob("./assets/*", { eager: true, query: "${query}" });
import.meta.hot?.accept();
`
    );
    server = await createServer({
      root,
      configFile: false,
      logLevel: "silent",
      plugins,
      appType: "custom",
      optimizeDeps: { noDiscovery: true },
      server: { middlewareMode: true, ws: false, watch: null },
    });
    const { client } = server.environments;
    const told: string[] = [];
    vi.spyOn(client.hot, "send").mockImplementation((...args: unknown[]) => {
      const [message] = args;
      const { type } = message as { type?: string };
      if (type && type !== "prune") told.push(type); // prune: a module nothing imports now
    });
    const load = async () => {
      await client.transformRequest("/main.ts");
      return (await client.transformRequest(`/assets/${file}${query}`))?.code;
    };
    const changed = async (event: "add" | "unlink", messages: number) => {
      server!.watcher.emit(event, normalizePath(path));
      await vi.waitFor(() => expect(told).toHaveLength(messages), { timeout: 3000 });
    };
    expect(await load()).toContain("first");
    rmSync(path);
    await changed("unlink", 1);
    await client.transformRequest("/main.ts"); // the page runs it again, without the file
    writeFileSync(path, '{"name":"second"}');
    await changed("add", 2);
    return { told, code: await load() };
  }

  // Once a "page reloads" case fails, Vite no longer needs the plugin for it
  it.each([
    ["a sound", "coin.sound.json", "", ["update", "full-reload"]],
    ["a level, read as text", "maze.ldtk", "?raw", ["full-reload", "full-reload"]],
  ])(
    "%s: hot updates, where the page reloads without the plugin",
    async (_what, file, query, without) => {
      const { told, code } = await deleteAndReturn(file, query, [assetHotUpdate()]);
      expect(told).toEqual(["update", "update"]);
      expect(code).toContain("second");

      await server?.close();
      rmSync(root, { recursive: true, force: true });
      expect((await deleteAndReturn(file, query, [])).told).toEqual(without);
    }
  );
});
