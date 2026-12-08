/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Hide the round "N" Next.js developer badge (it only ever shows in local development).
  devIndicators: false,
  transpilePackages: ['@orvyn/ui', '@orvyn/utils', '@orvyn/shared-types'],
  experimental: {
    optimizePackageImports: ['lucide-react', 'date-fns', 'recharts'],
  },
};

module.exports = nextConfig;

