import { describe, expect, it, vi } from 'vitest';
import { ApiError, requestDrafts } from '../src/lib/api';
import { joinSpoken } from '../src/lib/dictation';
import { parseRoute } from '../src/router';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('requestDrafts', () => {
  const request = { transcript: 'notes' };

  it('returns validated drafts', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(json({ drafts: [{ angle: 'insight', hook: 'H', body: 'B', cta: '' }] }));
    await expect(requestDrafts(request, { fetchImpl })).resolves.toEqual([
      { angle: 'insight', hook: 'H', body: 'B', cta: '' },
    ]);
    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/generate',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('surfaces the server error message and code', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(json({ error: { code: 'rate_limited', message: 'Slow down' } }, 429));
    await expect(requestDrafts(request, { fetchImpl })).rejects.toMatchObject({
      code: 'rate_limited',
      message: 'Slow down',
    });
  });

  it('handles non-JSON error responses', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('Bad gateway', { status: 502 }));
    await expect(requestDrafts(request, { fetchImpl })).rejects.toThrow(/502/);
  });

  it('reports network failures and cancellations distinctly', async () => {
    const failing = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(requestDrafts(request, { fetchImpl: failing })).rejects.toMatchObject({
      code: 'network_error',
    });

    const controller = new AbortController();
    controller.abort();
    const aborted = vi.fn().mockRejectedValue(new DOMException('Aborted', 'AbortError'));
    const error = await requestDrafts(request, {
      fetchImpl: aborted,
      signal: controller.signal,
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('aborted');
  });

  it('rejects malformed success payloads', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ drafts: 'nope' }));
    await expect(requestDrafts(request, { fetchImpl })).rejects.toMatchObject({
      code: 'upstream_error',
    });
  });
});

describe('parseRoute', () => {
  it('maps app hashes to screens and everything else to the landing page', () => {
    expect(parseRoute('#/studio')).toBe('studio');
    expect(parseRoute('#/library?x=1')).toBe('library');
    expect(parseRoute('#/profile/')).toBe('profile');
    expect(parseRoute('#faq')).toBe('landing');
    expect(parseRoute('')).toBe('landing');
    expect(parseRoute('#/unknown')).toBe('landing');
  });
});

describe('joinSpoken', () => {
  it('joins speech chunks with a single space', () => {
    expect(joinSpoken('hello ', ' world')).toBe('hello world');
    expect(joinSpoken('', 'world')).toBe('world');
    expect(joinSpoken('hello', '')).toBe('hello');
  });
});
