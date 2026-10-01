export interface ServerConfig {
  port: number;
  geminiApiKey: string | undefined;
  geminiModel: string;
  rateLimitPerMinute: number;
  trustProxy: boolean;
  /** Absolute path to the built client, served in production. */
  staticDir: string | undefined;
  /** Upstream request timeout for the model call. */
  upstreamTimeoutMs: number;
}

export const DEFAULT_MODEL = 'gemini-2.5-flash';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  return {
    port: parseInteger(env.PORT, 8787, 'PORT'),
    geminiApiKey: env.GEMINI_API_KEY?.trim() || undefined,
    geminiModel: env.GEMINI_MODEL?.trim() || DEFAULT_MODEL,
    rateLimitPerMinute: parseInteger(env.RATE_LIMIT_PER_MINUTE, 10, 'RATE_LIMIT_PER_MINUTE'),
    trustProxy: env.TRUST_PROXY === 'true' || env.TRUST_PROXY === '1',
    staticDir: env.STATIC_DIR?.trim() || undefined,
    upstreamTimeoutMs: parseInteger(env.UPSTREAM_TIMEOUT_MS, 45_000, 'UPSTREAM_TIMEOUT_MS'),
  };
}

function parseInteger(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`Invalid ${name}: expected a non-negative integer, got "${raw}".`);
  }
  return value;
}
