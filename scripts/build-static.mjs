import { cp, mkdir, readdir, rm, stat } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(fileURLToPath(new URL("../", import.meta.url)));
const outputDir = resolve(projectRoot, "dist");
const publicExtensions = new Set([
  ".html", ".js", ".css", ".webmanifest", ".png", ".svg",
  ".jpg", ".jpeg", ".webp", ".ico", ".json", ".xml",
  ".woff", ".woff2", ".ttf"
]);

await rm(outputDir, { recursive: true, force: true });
await mkdir(outputDir, { recursive: true });

let copiedFiles = 0;
for (const entry of await readdir(projectRoot, { withFileTypes: true })) {
  if (!entry.isFile() || !publicExtensions.has(extname(entry.name).toLowerCase())) continue;
  await cp(resolve(projectRoot, entry.name), resolve(outputDir, entry.name));
  copiedFiles += 1;
}

for (const directory of ["assets", "display-nfc"]) {
  const source = resolve(projectRoot, directory);
  try {
    if ((await stat(source)).isDirectory()) {
      await cp(source, resolve(outputDir, directory), { recursive: true });
    }
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
}

console.log(`Prepared static site in dist/ (root files: ${copiedFiles}; included assets/ and display-nfc/ when present).`);
