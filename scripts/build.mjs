// Builds every plugin in plugins/ into dist/<name>/{manifest.json,plugin.js}:
// one ESM file with no imports, as Buzz plugin API v1 requires.
import { build } from "esbuild";
import { copyFile, mkdir, readdir, rm } from "node:fs/promises";

await rm("dist", { recursive: true, force: true });
for (const name of await readdir("plugins")) {
  const out = `dist/${name}`;
  await mkdir(out, { recursive: true });
  await copyFile(`plugins/${name}/manifest.json`, `${out}/manifest.json`);
  await build({
    entryPoints: [`plugins/${name}/src/plugin.ts`],
    outfile: `${out}/plugin.js`,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
  });
}
