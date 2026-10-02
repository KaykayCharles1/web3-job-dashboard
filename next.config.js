import tailwindcss from '@tailwindcss/postcss';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // 🟩 SILENCES THE ERROR: Informs Next.js v16 that we are tracking Turbopack rules
  turbopack: {},
  webpack: (config) => {
    config.plugins = config.plugins || [];
    return config;
  },
};

export default nextConfig;
