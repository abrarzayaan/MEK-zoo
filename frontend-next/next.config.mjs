/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    proxyTimeout: 120000,
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: 'http://127.0.0.1:8000/api/:path*',
      },
      {
        source: '/r/:path*',
        destination: 'http://127.0.0.1:8000/r/:path*',
      },
      {
        source: '/v/:path*',
        destination: 'http://127.0.0.1:8000/v/:path*',
      },
    ];
  },
};

export default nextConfig;
