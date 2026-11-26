/** @type {import('next').NextConfig} */
// Static export so the portal can be hosted on GitHub Pages.
// NEXT_PUBLIC_BASE_PATH is set by the Pages workflow to "/<repo-name>" (empty for a custom domain).
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
const nextConfig = {
  output: "export",
  basePath,
  assetPrefix: basePath || undefined,
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
};
export default nextConfig;
