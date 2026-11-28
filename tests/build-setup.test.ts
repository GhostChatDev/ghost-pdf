import { afterEach, describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("PDF worker setup", () => {
  it("prepares the worker before dev without running a production build", () => {
    const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
    expect(pkg.scripts.predev).toBe("node scripts/build.mjs --prepare-worker-only");
    const directory = mkdtempSync(path.join(tmpdir(), "pdf-dev-"));
    try {
      mkdirSync(path.join(directory, "node_modules/pdfjs-dist/legacy/build"), { recursive: true });
      const source = "// fixture worker bytes\n";
      writeFileSync(path.join(directory, "node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs"), source);
      const result = spawnSync(process.execPath, [path.join(root, "scripts/build.mjs"), "--prepare-worker-only"], {
        cwd: directory, encoding: "utf8",
      });
      expect(result.status, result.stderr).toBe(0);
      expect(readFileSync(path.join(directory, "public/pdf.worker.min.mjs"), "utf8")).toBe(source);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe("static repository paths", () => {
  async function config(repository: string, staticExport = "1") {
    vi.stubEnv("GITHUB_REPOSITORY", repository);
    vi.stubEnv("GITHUB_WORKFLOW", "");
    vi.stubEnv("STATIC_EXPORT", staticExport);
    vi.resetModules();
    return (await import("../next.config")).default;
  }

  it("uses a renamed repository for assets and the PDF worker", async () => {
    const result = await config("example/renamed-reader");
    expect(result.basePath).toBe("/renamed-reader");
    expect(result.env?.NEXT_PUBLIC_BASE_PATH).toBe("/renamed-reader");
  });

  it("serves account Pages repositories at the root", async () => {
    expect((await config("example/example.github.io")).basePath).toBe("");
  });

  it("keeps local server builds at the root", async () => {
    const result = await config("example/renamed-reader", "");
    expect(result.env?.NEXT_PUBLIC_BASE_PATH).toBe("");
    expect(result.output).toBeUndefined();
  });
});
