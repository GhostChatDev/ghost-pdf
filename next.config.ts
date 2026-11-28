import type { NextConfig } from "next";

// The "Ghost Pages" workflow publishes a static copy to GitHub Pages, which has no server.
// In that build (see scripts/build.mjs) the app is exported as static files under /ghost-pdf
// and the server-only AI route is left out; the page says the guide is off there.
const staticSite = process.env.GITHUB_WORKFLOW === "Ghost Pages" || process.env.STATIC_EXPORT === "1";
// GitHub Pages serves a project site at /<repository>, and a <owner>.github.io site at the root.
const repository = (process.env.GITHUB_REPOSITORY || "GhostChatDev/ghost-pdf").split("/").pop() || "";
const pagesPath = repository.toLowerCase().endsWith(".github.io") ? "" : `/${repository}`;
const basePath = staticSite ? pagesPath : "";

const nextConfig: NextConfig = staticSite
  ? {
      output: "export",
      basePath,
      images: { unoptimized: true },
      env: { NEXT_PUBLIC_BASE_PATH: basePath, NEXT_PUBLIC_STATIC_SITE: "1" },
    }
  : { env: { NEXT_PUBLIC_BASE_PATH: "", NEXT_PUBLIC_STATIC_SITE: "" } };

export default nextConfig;
