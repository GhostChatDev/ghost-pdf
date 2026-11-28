// This app is built with Next.js, not Vite. Vite is installed only because Vitest needs it,
// and the GitHub Pages publish step runs `vite build` whenever Vite is installed. Without this
// file that step built the old root index.html design mock-up instead of the real reader.
// This plugin runs the real static Next.js build (scripts/build.mjs) after `vite build` and
// replaces dist/ with its output (out/), so Pages publishes the real reader.
// It only runs for `vite build`; Vitest and `npm run build` are not affected.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, rmSync } from "node:fs";

function nextStaticExport() {
  return {
    name: "next-static-export",
    apply: "build",
    closeBundle() {
      const result = spawnSync("node", ["scripts/build.mjs"], {
        stdio: "inherit",
        env: { ...process.env, STATIC_EXPORT: "1" },
      });
      if (result.status !== 0) throw new Error("The static Next.js build failed");
      if (!existsSync("out/index.html")) throw new Error("The static Next.js build made no out/index.html");
      rmSync("dist", { recursive: true, force: true });
      cpSync("out", "dist", { recursive: true });
    },
  };
}

export default {
  plugins: [nextStaticExport()],
};
