import type { NextConfig } from 'next';
import { devTunnelHost } from './src/lib/request-origin';

const host = devTunnelHost();
const config: NextConfig = host ? {
  allowedDevOrigins: [host],
  experimental: { serverActions: { allowedOrigins: [host] } },
} : {};

export default config;
