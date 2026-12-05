// Next.js config for the Bilty dashboard. @bilty/shared is a workspace package built to dist/.
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@bilty/shared'],
};

export default nextConfig;
