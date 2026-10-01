import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Draft } from '../shared/contract';
import { createApp, type AppDependencies } from '../server/app';
import { loadConfig, type ServerConfig } from '../server/config';
import { UpstreamError } from '../server/gemini';
import { RateLimiter } from '../server/rate-limit';

const TRANSCRIPT = 'one two three four five six seven eight nine ten eleven';
const DRAFTS: Draft[] = [{ angle: 'story', hook: 'Hook', body: 'Body', cta: 'CTA' }];

let server: Server | undefined;

afterEach(async () => {
  server?.closeAllConnections();
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

async function start(overrides: Partial<ServerConfig> = {}, deps: AppDependencies = {}) {
  const config = { ...loadConfig({}), geminiApiKey: 'test-key', ...overrides };
  server = createServer(createApp(config, deps));
  await new Promise<void>((resolve) => server!.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}

const post = (base: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

function rawGet(base: string, path: string): Promise<{ status: number; body: string }> {
  const { hostname, port } = new URL(base);
  return new Promise((resolve, reject) => {
    request({ hostname, port, path, method: 'GET' }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
    })
      .on('error', reject)
      .end();
  });
}

describe('GET /api/health', () => {
  it('reports status and whether a key is configured, without leaking it', async () => {
    const base = await start();
    const res = await fetch(`${base}/api/health`);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json).toEqual({ status: 'ok', configured: true, model: 'gemini-2.5-flash' });
    expect(JSON.stringify(json)).not.toContain('test-key');
  });

  it('sets security headers', async () => {
    const base = await start();
    const res = await fetch(`${base}/api/health`);
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });
});

describe('POST /api/generate', () => {
  it('returns drafts for a valid request', async () => {
    const generate = vi.fn().mockResolvedValue(DRAFTS);
    const base = await start({}, { generate });
    const res = await post(base, { transcript: TRANSCRIPT, styleProfile: 'My voice' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ drafts: DRAFTS });
    expect(generate).toHaveBeenCalledWith({ transcript: TRANSCRIPT, styleProfile: 'My voice' });
  });

  it('returns 503 when no API key is configured', async () => {
    const base = await start({ geminiApiKey: undefined });
    const res = await post(base, { transcript: TRANSCRIPT });
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe('not_configured');
  });

  it('validates the body', async () => {
    const base = await start({}, { generate: vi.fn() });
    expect((await post(base, { transcript: 'short' })).status).toBe(400);
    expect((await post(base, '{bad json')).status).toBe(400);
    const wrongType = await post(
      base,
      { transcript: TRANSCRIPT },
      { 'Content-Type': 'text/plain' },
    );
    expect(wrongType.status).toBe(415);
  });

  it('rejects oversized bodies', async () => {
    const base = await start({}, { generate: vi.fn() });
    const res = await post(base, { transcript: 'x'.repeat(70 * 1024) });
    expect(res.status).toBe(413);
  });

  it('rate-limits per client', async () => {
    const base = await start(
      {},
      { generate: vi.fn().mockResolvedValue(DRAFTS), rateLimiter: new RateLimiter(2) },
    );
    expect((await post(base, { transcript: TRANSCRIPT })).status).toBe(200);
    expect((await post(base, { transcript: TRANSCRIPT })).status).toBe(200);
    const limited = await post(base, { transcript: TRANSCRIPT });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('maps upstream failures to a safe error response', async () => {
    const generate = vi
      .fn()
      .mockRejectedValue(new UpstreamError('Model timed out.', 504, 'upstream_timeout'));
    const base = await start({}, { generate });
    const res = await post(base, { transcript: TRANSCRIPT });
    expect(res.status).toBe(504);
    expect(await res.json()).toEqual({
      error: { code: 'upstream_timeout', message: 'Model timed out.' },
    });
  });

  it('hides unexpected internal errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const base = await start(
      {},
      { generate: vi.fn().mockRejectedValue(new Error('secret stack detail')) },
    );
    const res = await post(base, { transcript: TRANSCRIPT });
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain('secret');
  });

  it('rejects other methods and unknown endpoints', async () => {
    const base = await start();
    const get = await fetch(`${base}/api/generate`);
    expect(get.status).toBe(405);
    expect(get.headers.get('allow')).toBe('POST');
    expect((await fetch(`${base}/api/nope`)).status).toBe(404);
  });
});

describe('static file serving', () => {
  const parent = mkdtempSync(join(tmpdir(), 'ghostdraft-static-'));
  const dir = join(parent, 'public');
  mkdirSync(dir);
  writeFileSync(join(parent, 'secret.txt'), 'TOP-SECRET');
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>GhostDraft</title>');
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'assets', 'app-123.js'), 'console.log(1)');

  it('serves files with long-lived caching for hashed assets', async () => {
    const base = await start({ staticDir: dir });
    const res = await fetch(`${base}/assets/app-123.js`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/javascript');
    expect(res.headers.get('cache-control')).toContain('immutable');
  });

  it('falls back to index.html for client routes but 404s missing files', async () => {
    const base = await start({ staticDir: dir });
    const route = await fetch(`${base}/studio`);
    expect(route.status).toBe(200);
    expect(await route.text()).toContain('GhostDraft');
    expect((await fetch(`${base}/missing.png`)).status).toBe(404);
  });

  it('refuses path traversal', async () => {
    const base = await start({ staticDir: dir });
    // fetch() normalises "..", so send raw paths with node:http instead.
    for (const path of [
      '/../secret.txt',
      '/%2e%2e/secret.txt',
      '/assets/..%2f..%2fsecret.txt',
      '/..%5csecret.txt',
    ]) {
      const { status, body } = await rawGet(base, path);
      expect(body, path).not.toContain('TOP-SECRET');
      expect(status, path).toBe(404);
    }
  });
});

describe('loadConfig', () => {
  it('applies defaults and parses values', () => {
    const config = loadConfig({ PORT: '9000', GEMINI_API_KEY: ' k ', TRUST_PROXY: 'true' });
    expect(config).toMatchObject({
      port: 9000,
      geminiApiKey: 'k',
      trustProxy: true,
      rateLimitPerMinute: 10,
    });
  });

  it('rejects invalid numbers', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/PORT/);
  });
});
