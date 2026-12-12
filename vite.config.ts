import { readFileSync } from "node:fs";
import type { Plugin } from "vite";

// Replace <svg data-lucide="name"> in index.html with the Lucide icon, so the
// page ships plain inline SVG. Script-rendered icons live in web/icons.ts.
const lucide: Plugin = {
  name: "lucide-html",
  transformIndexHtml: {
    order: "pre",
    handler: (html) =>
      html.replace(
        /<svg data-lucide="([a-z0-9-]+)"([^>]*)>\s*<\/svg\s*>/g,
        (_, name, attrs) => {
          const svg = readFileSync(
            new URL(
              `./node_modules/lucide-static/icons/${name}.svg`,
              import.meta.url,
            ),
            "utf8",
          );
          const body = svg.match(/<svg[^>]*>([\s\S]*)<\/svg>/)[1];
          return `<svg viewBox="0 0 24 24" aria-hidden="true"${attrs}>${body.replace(/\s*\n\s*/g, "")}</svg>`;
        },
      ),
  },
};

export default {
  base: "./",
  worker: { format: "es" },
  plugins: [lucide],
};
