import { build } from "esbuild";
await import("./build-icon.mjs");
import { mkdir, copyFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
const require = createRequire(import.meta.url);
await mkdir("native/ocr-data", { recursive: true });
await build({entryPoints:['shared/ocr.ts'],bundle:true,platform:'node',format:'cjs',outfile:'native/ocr-labels.cjs'});
await copyFile("build/icon.png", "native/tray.png");
for (const lang of ["eng", "chi_sim"]) {
  const { langPath } = require(`@tesseract.js-data/${lang}`);
  await copyFile(
    join(langPath, `${lang}.traineddata.gz`),
    `native/ocr-data/${lang}.traineddata.gz`,
  );
}
await build({
  entryPoints: ["electron/main.ts"],
  bundle: true,
  platform: "node",
  target: "node24",
  format: "cjs",
  outfile: "dist-electron/main.cjs",
  external: ["electron"],
  packages: "external",
});
await build({
  entryPoints: ["electron/preload.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: "dist-electron/preload.cjs",
  external: ["electron"],
});
