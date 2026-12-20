import dotenv from 'dotenv';
import type { ApiCredentialsStatus } from '@resolver/shared';

dotenv.config();

interface RuntimeCredentials {
  apiKey: string;
  apiSecret: string;
  source: 'env' | 'runtime';
}

let runtimeCreds: RuntimeCredentials | null = null;

if (process.env.CF_API_KEY && process.env.CF_API_SECRET) {
  runtimeCreds = {
    apiKey: process.env.CF_API_KEY.trim(),
    apiSecret: process.env.CF_API_SECRET.trim(),
    source: 'env',
  };
}

export const SERVER_CONFIG = {
  port: Number.parseInt(process.env.PORT ?? '3001', 10),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  rateLimitMs: Number.parseInt(process.env.CF_RATE_LIMIT_MS ?? '2100', 10),
  cacheTtlMs: Number.parseInt(process.env.CF_CACHE_TTL_MS ?? '300000', 10),
};

export function getCredentials(): RuntimeCredentials | null {
  return runtimeCreds;
}

export function setRuntimeCredentials(apiKey: string, apiSecret: string): void {
  const key = apiKey.trim();
  const secret = apiSecret.trim();
  if (!key || !secret) {
    runtimeCreds = null;
    return;
  }
  runtimeCreds = { apiKey: key, apiSecret: secret, source: 'runtime' };
}

export function clearRuntimeCredentials(): void {
  runtimeCreds = null;
}

function maskKey(key: string): string {
  if (key.length <= 8) return '••••••••';
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

export function getCredentialsStatus(): ApiCredentialsStatus {
  if (!runtimeCreds) {
    return {
      configured: false,
      hasKey: false,
      hasSecret: false,
      source: 'none',
    };
  }
  return {
    configured: true,
    hasKey: Boolean(runtimeCreds.apiKey),
    hasSecret: Boolean(runtimeCreds.apiSecret),
    maskedKey: maskKey(runtimeCreds.apiKey),
    source: runtimeCreds.source,
  };
}
