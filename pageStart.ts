import type { Plugin } from "vite-plus";

/**
 * Lets index.html's loading screen show at once, and makes it shorter. A browser draws nothing
 * until the stylesheets in the head are there, so they go after the screen (the app's code still
 * waits for them). The pictures in the folder `art` are asked for together with the code, which
 * would otherwise ask for them once it runs.
 */
export function pageStart(art: string): Plugin {
  let base = "/";
  return {
    name: "page-start",
    apply: "build",
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: "post",
      handler(html, { bundle = {} }) {
        const pictures = Object.values(bundle).filter(
          (file) =>
            file.type === "asset" && file.originalFileNames.some((name) => name.startsWith(art))
        );
        const styles: string[] = [];
        const page = html.replace(/\s*<link rel="stylesheet"[^>]*>/g, (link) => {
          styles.push(link);
          return "";
        });
        return {
          html: page.replace(/\s*<\/body>/, (end) => styles.join("") + end),
          tags: pictures.map(({ fileName }) => ({
            tag: "link",
            attrs: { rel: "preload", as: "image", href: base + fileName },
            injectTo: "head" as const,
          })),
        };
      },
    },
  };
}
