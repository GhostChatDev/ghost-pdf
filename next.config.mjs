const isStatic = process.env.STATIC_EXPORT === "1";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

/** @type {import('next').NextConfig} */
const nextConfig = isStatic
  ? { output: "export", basePath, images: { unoptimized: true }, trailingSlash: true, env: { NEXT_PUBLIC_STATIC: "1" } }
  : {};

export default nextConfig;
