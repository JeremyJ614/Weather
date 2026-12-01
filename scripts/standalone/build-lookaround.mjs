// Builds Storm Look-Around (standalone/lookaround) into ONE self-contained HTML file:
// the Level II decoder worker, three.js and the app are all inlined. node scripts/standalone/build-lookaround.mjs
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const common = {
  bundle: true,
  minify: true,
  write: false,
  target: "es2022",
  tsconfig: "tsconfig.json",
  logLevel: "warning",
  legalComments: "none",
};
const worker = await build({
  ...common,
  entryPoints: ["src/features/replay/radar/level2/decoder.worker.ts"],
  format: "iife",
});
const app = await build({
  ...common,
  entryPoints: ["standalone/lookaround/main.ts"],
  format: "esm",
  define: {
    __DECODER_WORKER__: JSON.stringify(worker.outputFiles[0].text),
    "process.env.NODE_ENV": '"production"',
  },
});
const js = app.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const html = readFileSync("standalone/lookaround/index.html", "utf8").replace(
  "<script>/*APP*/</script>",
  () => `<script type="module">${js}</script>`,
);
mkdirSync("standalone/lookaround/dist", { recursive: true });
writeFileSync("standalone/lookaround/dist/storm-lookaround.html", html);
console.log(`storm-lookaround.html: ${(html.length / 1024).toFixed(0)} KB`);
