/** @type {import('next').NextConfig} */
const nextConfig = {
  /* config options here */
  output: 'standalone',
  compress: true,
  poweredByHeader: false,
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
      {
        protocol: 'http',
        hostname: '**',
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/images/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        source: '/assets/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
    ];
  },
  onDemandEntries: {
    maxInactiveAge: 60 * 1000,
    pagesBufferLength: 4,
  },
  // Set a longer timeout for server actions to accommodate Genkit flow execution
  experimental: {
    optimizePackageImports: [
      'lucide-react',
      'framer-motion',
      'motion',
      'recharts',
      'date-fns',
      '@radix-ui/react-dialog',
      '@radix-ui/react-dropdown-menu',
      '@radix-ui/react-scroll-area',
      '@radix-ui/react-tabs',
      '@radix-ui/react-select',
      'embla-carousel-react',
    ],
    serverActions: {
      bodySizeLimit: '4.5mb',
    },
  },
  async redirects() {
    const legacyQrHosts = [
      'stoneexpert52.ai.studio',
      'www.stoneexpert52.ai.studio',
      'stoneexpert052.ai.studio',
      'www.stoneexpert052.ai.studio',
    ];
    return legacyQrHosts.flatMap((host) => [
      {
        source: '/:path*',
        has: [
          {
            type: 'host',
            value: host,
          },
        ],
        destination: 'https://stoneexpert.net/:path*',
        permanent: true,
      },
      {
        source: '/:path*',
        has: [
          {
            type: 'header',
            key: 'x-forwarded-host',
            value: host,
          },
        ],
        destination: 'https://stoneexpert.net/:path*',
        permanent: true,
      },
    ]);
  },
};

export default nextConfig;
