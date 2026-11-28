/// <reference types="node" />
// Writes the default skin as Game Studio 2D's tools write a skin, for the Studio to test against:
//   vp run skin:export [-- <out dir>]          (default: exports/default-skin/)
//
//   default-sprites.png                the sheet's image
//   default-sprites.sheet.json         kind "spritesheet"
//   default-animations.animation.json  kind "animation"
//
// The default skin is drawn with the Canvas API (src/game/render/defaultSkin.ts), so this bakes it
// in Chromium (Playwright's, as the e2e tests use): a dev server serves the game's modules, the
// page bakes the skin, and the files come back here. The fruit are emoji: they look like the
// system's emoji font where it runs.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite-plus";
import { validateAnimation, validateSpriteSheet } from "../src/assets/contracts";
import type { AnimationAsset, SpriteSheetAsset } from "../src/assets/contracts";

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
        animation: unknown;
        image: HTMLCanvasElement;
      };
    };
    await document.fonts.ready;
    const { sheet, animation, image } = bakeDefaultSkin();
    return { sheet, animation, png: image.toDataURL("image/png") };
  });

  const sheet = baked.sheet as SpriteSheetAsset;
  const animation = baked.animation as AnimationAsset;
  const problems = [
    ...validateSpriteSheet(sheet).errors,
    ...validateAnimation(animation, Object.keys(sheet.frames)).errors,
  ];
  if (problems.length > 0)
    throw new Error(`The baked skin isn't valid:\n- ${problems.join("\n- ")}`);

  mkdirSync(outDir, { recursive: true });
  const png = Buffer.from(baked.png.replace(/^data:image\/png;base64,/, ""), "base64");
  writeFileSync(join(outDir, sheet.image), png);
  writeFileSync(join(outDir, `${sheet.id}.sheet.json`), `${JSON.stringify(sheet, null, 2)}\n`);
  writeFileSync(
    join(outDir, `${animation.id}.animation.json`),
    `${JSON.stringify(animation, null, 2)}\n`
  );
  console.log(
    `Wrote ${outDir}: ${sheet.image} (${sheet.width}×${sheet.height}, ${Object.keys(sheet.frames).length} sprites), ` +
      `${sheet.id}.sheet.json, ${animation.id}.animation.json (${Object.keys(animation.clips).length} clips)`
  );
} finally {
  await browser.close();
  await server.close();
}
