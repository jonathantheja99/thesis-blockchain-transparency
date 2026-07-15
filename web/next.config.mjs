/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The System A base URL is injected at build/runtime; defaults to local Flask.
  env: {
    NEXT_PUBLIC_SYSTEM_A_URL: process.env.NEXT_PUBLIC_SYSTEM_A_URL || "http://127.0.0.1:5000",
  },
};

export default nextConfig;
