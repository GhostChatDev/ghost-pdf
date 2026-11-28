import type { NextConfig } from "next";

// The "Ghost Pages" workflow publishes a static copy to GitHub Pages, which has no server.
// In that build (see scripts/build.mjs) the app is exported as static files under /ghost-pdf
// and the server-only AI route is left out; the page says the guide is off there.
const staticSite = process.env.GITHUB_WORKFLOW === "Ghost Pages" || process.env.STATIC_EXPORT === "1";
// GitHub Pages serves a project site under /<repository>, and a <owner>.github.io site at the root.
export function pagesBasePath(repository = process.env.GITHUB_REPOSITORY ?? ""): string {
  const name = repository.split("/").pop() ?? "";
  if (!name || name.toLowerCase().endsWith(".github.io")) return "";
  return `/${name}`;
}
const basePath = staticSite ? pagesBasePath() || (process.env.GITHUB_REPOSITORY ? "" : "/ghost-pdf") : "";

const nextConfig: NextConfig = staticSite
  ? {
      output: "export",
      basePath,
      images: { unoptimized: true },
      env: { NEXT_PUBLIC_BASE_PATH: basePath, NEXT_PUBLIC_STATIC_SITE: "1" },
    }
  : { env: { NEXT_PUBLIC_BASE_PATH: "", NEXT_PUBLIC_STATIC_SITE: "" } };

export default nextConfig;
