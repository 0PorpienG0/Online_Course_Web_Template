import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pin the workspace root to this app dir. The repo root holds unrelated
  // tooling lockfiles; without this Next infers the wrong root.
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
