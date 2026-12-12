/** @type {import('next').NextConfig} */
const lowMemory = process.env.NEXT_LOW_MEM === "1";

const nextConfig = {
  reactStrictMode: true,
  // NEXT_LOW_MEM=1 keeps dev/build usable on laptops with little free RAM.
  ...(lowMemory ? { experimental: { cpus: 1, workerThreads: false } } : {}),
  webpack: (config) => {
    if (lowMemory) config.cache = false;
    return config;
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Camera, mic and location only for this site.
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self)" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
