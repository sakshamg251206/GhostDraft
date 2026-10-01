import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  validateGenerateRequest,
  type Draft,
  type GenerateRequest,
  type GenerateResponse,
} from '../shared/contract.js';
import type { ServerConfig } from './config.js';
import { generateDrafts, UpstreamError } from './gemini.js';
import { clientIp, HttpError, readJsonBody, sendError, sendJson } from './http.js';
import { RateLimiter } from './rate-limit.js';
import { serveStatic } from './static.js';

export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  // Allow the microphone for this origin only; the voice dictation needs it.
  'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

export interface AppDependencies {
  /** Injectable for tests; defaults to the real Gemini call. */
  generate?: (request: GenerateRequest) => Promise<Draft[]>;
  rateLimiter?: RateLimiter;
}

export function createApp(config: ServerConfig, deps: AppDependencies = {}) {
  const limiter = deps.rateLimiter ?? new RateLimiter(config.rateLimitPerMinute);
  const generate =
    deps.generate ??
    ((request: GenerateRequest) =>
      generateDrafts(request, {
        apiKey: config.geminiApiKey ?? '',
        model: config.geminiModel,
        timeoutMs: config.upstreamTimeoutMs,
      }));

  async function handleGenerate(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!config.geminiApiKey && !deps.generate) {
      sendError(
        res,
        503,
        'not_configured',
        'The server has no GEMINI_API_KEY configured. See README → Environment variables.',
      );
      return;
    }

    const { allowed, retryAfterSeconds } = limiter.hit(clientIp(req, config.trustProxy));
    if (!allowed) {
      sendError(
        res,
        429,
        'rate_limited',
        `Too many requests. Please wait ${retryAfterSeconds}s and try again.`,
        {
          'Retry-After': String(retryAfterSeconds),
        },
      );
      return;
    }

    const validation = validateGenerateRequest(await readJsonBody(req));
    if (!validation.ok) {
      sendError(res, 400, 'invalid_request', validation.message);
      return;
    }

    const drafts = await generate(validation.value);
    const body: GenerateResponse = { drafts };
    sendJson(res, 200, body);
  }

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);

    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    try {
      if (pathname === '/api/health') {
        if (req.method !== 'GET') throw new HttpError(405, 'method_not_allowed', 'Use GET.');
        sendJson(res, 200, {
          status: 'ok',
          configured: Boolean(config.geminiApiKey),
          model: config.geminiModel,
        });
        return;
      }
      if (pathname === '/api/generate') {
        if (req.method !== 'POST') throw new HttpError(405, 'method_not_allowed', 'Use POST.');
        await handleGenerate(req, res);
        return;
      }
      if (pathname.startsWith('/api/')) {
        throw new HttpError(404, 'not_found', 'Unknown API endpoint.');
      }
      if (config.staticDir && (await serveStatic(req, res, config.staticDir))) return;
      throw new HttpError(404, 'not_found', 'Not found.');
    } catch (error) {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      if (error instanceof HttpError) {
        sendError(
          res,
          error.status,
          error.code,
          error.message,
          error.status === 405 ? { Allow: pathname === '/api/health' ? 'GET' : 'POST' } : {},
        );
      } else if (error instanceof UpstreamError) {
        sendError(res, error.status, error.code, error.message);
      } else {
        console.error('[server] Unhandled error:', error);
        sendError(
          res,
          500,
          'internal_error',
          'Something went wrong on our side. Please try again.',
        );
      }
    }
  };
}
