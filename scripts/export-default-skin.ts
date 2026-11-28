/// <reference types="node" />
// Writes the default skin as Game Studio 2D's tools write a skin, for the Studio to test against:
//   vp run skin:export [-- <out dir>]          (default: exports/default-skin/)
//
//   default-sprites.png         the sheet's image
//   default-sprites.sheet.json  kind "spritesheet": its sprites named by the art tools' frame
//                               naming ("player.move.left/0"...), so the clips come from the names
//
// The default skin is drawn with the Canvas API (src/game/render/defaultSkin.ts), so this bakes it
// in Chromium (Playwright's, as the e2e tests use): a dev server serves the game's modules, the
// page bakes the skin, and the files come back here. The fruit are emoji: they look like the
// system's emoji font where it runs.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite-plus";
import { type SpriteSheetAsset, validateSpriteSheet } from "../src/assets/contracts";
import { clipsFromSpriteNames } from "../src/assets/Clip";
import { REQUIRED_CLIPS } from "../src/assets/skin";

const outDir = resolve(process.argv.slice(2).find((a) => a !== "--") ?? "exports/default-skin");

process.env.NO_LAN_QR = "1"; // no QR code of the LAN address for this server
const server = await createServer({ logLevel: "error", server: { port: 0, strictPort: false } });
await server.listen();
const url = server.resolvedUrls?.local[0];
if (!url) throw new Error("The dev server didn't say where it listens.");

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  await page.goto(url);
  const baked = await page.evaluate(async () => {
    // Runs in the page: the dev server compiles the module on request
    const path = "/src/game/render/defaultSkin.ts";
    const { bakeDefaultSkin } = (await import(/* @vite-ignore */ path)) as {
      bakeDefaultSkin: () => {
        sheet: unknown;
        image: HTMLCanvasElement;
      };
    };
    await document.fonts.ready;
    const { sheet, image } = bakeDefaultSkin();
    return { sheet, png: image.toDataURL("image/png") };
  });

  const sheet = baked.sheet as SpriteSheetAsset;
  const problems = [
    ...validateSpriteSheet(sheet).errors,
    ...REQUIRED_CLIPS.filter((c) => !clipsFromSpriteNames(Object.keys(sheet.frames)).has(c)).map(
      (c) => `no sprites for the clip ${c}`
    ),
  ];
  if (problems.length > 0)
    throw new Error(`The baked skin isn't valid:\n- ${problems.join("\n- ")}`);

  mkdirSync(outDir, { recursive: true });
  const png = Buffer.from(baked.png.replace(/^data:image\/png;base64,/, ""), "base64");
  writeFileSync(join(outDir, sheet.image), png);
  writeFileSync(join(outDir, `${sheet.id}.sheet.json`), `${JSON.stringify(sheet, null, 2)}\n`);
  console.log(
    `Wrote ${outDir}: ${sheet.image} (${sheet.width}×${sheet.height}, ${Object.keys(sheet.frames).length} sprites), ` +
      `${sheet.id}.sheet.json (gives all ${REQUIRED_CLIPS.length} required clips by name)`
  );
} finally {
  await browser.close();
  await server.close();
}
