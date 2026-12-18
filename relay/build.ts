// Bundles the relayer into one ES module for Cloudflare Workers: dist-relay/worker.js
import { build } from "esbuild";
await build({
  entryPoints: ["relay/worker.ts"],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  outfile: "dist-relay/worker.js",
  loader: { ".json": "json" },
  define: { "import.meta.env": "undefined" },
});
