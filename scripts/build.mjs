// Runs `next build`. For the static GitHub Pages copy (no server), the server-only
// app/api folder is moved aside during the build and always put back afterwards.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, renameSync } from "node:fs";

// The browser needs the real PDF.js worker, matching the installed pdfjs-dist version.
mkdirSync("public", { recursive: true });
copyFileSync("node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs", "public/pdf.worker.min.mjs");
// `npm run dev` only needs the worker file, not a full build.
if (process.argv.includes("--prepare-worker-only")) process.exit(0);

const staticSite = process.env.GITHUB_WORKFLOW === "Ghost Pages" || process.env.STATIC_EXPORT === "1";
const api = "app/api";
const parked = ".api-parked";
const park = staticSite && existsSync(api);

if (park) renameSync(api, parked);
let status = 1;
try {
  const result = spawnSync("npx", ["next", "build"], { stdio: "inherit", shell: process.platform === "win32" });
  status = result.status ?? 1;
} finally {
  if (park) renameSync(parked, api);
}
process.exit(status);
