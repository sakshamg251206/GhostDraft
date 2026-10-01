import { describe, expect, it, vi } from 'vitest';
import { buildUserPrompt, generateDrafts, parseJsonLoosely, UpstreamError } from '../server/gemini';

const request = { transcript: 'We cut onboarding from three weeks to two days.' };
const options = { apiKey: 'secret-key', model: 'gemini-test', timeoutMs: 1_000 };
const drafts = [
  { angle: 'story', hook: 'H1', body: 'B1', cta: 'C1' },
  { angle: 'contrarian', hook: 'H2', body: 'B2', cta: 'C2' },
  { angle: 'insight', hook: 'H3', body: 'B3', cta: '' },
];

function geminiResponse(text: string, init: ResponseInit = { status: 200 }) {
  return new Response(
    JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] }),
    init,
  );
}

describe('buildUserPrompt', () => {
  it('wraps notes and samples in delimiters', () => {
    const prompt = buildUserPrompt({ transcript: 'notes', styleProfile: 'samples' });
    expect(prompt).toContain('<notes>\nnotes\n</notes>');
    expect(prompt).toContain('<writing_samples>\nsamples\n</writing_samples>');
  });
  it('marks missing samples explicitly', () => {
    expect(buildUserPrompt({ transcript: 'notes' })).toContain('(none provided)');
  });
});

describe('generateDrafts', () => {
  it('sends the key in a header (never the URL) and parses structured output', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(geminiResponse(JSON.stringify({ drafts })));
    const result = await generateDrafts(request, { ...options, fetchImpl });

    expect(result).toHaveLength(3);
    expect(result[0]).toEqual(drafts[0]);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent',
    );
    expect(String(url)).not.toContain('secret-key');
    expect(init.headers['x-goog-api-key']).toBe('secret-key');
    const body = JSON.parse(init.body);
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.responseSchema).toBeDefined();
  });

  it('ignores "thought" parts from thinking models', async () => {
    const response = new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ text: 'thinking…', thought: true }, { text: JSON.stringify({ drafts }) }],
            },
          },
        ],
      }),
    );
    const result = await generateDrafts(request, {
      ...options,
      fetchImpl: vi.fn().mockResolvedValue(response),
    });
    expect(result).toHaveLength(3);
  });

  it('raises a generic error for HTTP failures without leaking provider details', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ error: { message: 'API key not valid' } }), { status: 400 }),
      );
    const error = await generateDrafts(request, { ...options, fetchImpl }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UpstreamError);
    expect((error as UpstreamError).status).toBe(502);
    expect((error as Error).message).not.toContain('API key');
  });

  it('reports timeouts as 504', async () => {
    const timeout = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    const error = await generateDrafts(request, {
      ...options,
      fetchImpl: vi.fn().mockRejectedValue(timeout),
    }).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 504, code: 'upstream_timeout' });
  });

  it('handles blocked prompts, empty output and malformed JSON', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const blocked = new Response(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } }));
    await expect(
      generateDrafts(request, { ...options, fetchImpl: vi.fn().mockResolvedValue(blocked) }),
    ).rejects.toThrow(/declined/);
    await expect(
      generateDrafts(request, {
        ...options,
        fetchImpl: vi.fn().mockResolvedValue(geminiResponse('')),
      }),
    ).rejects.toThrow(/empty/);
    await expect(
      generateDrafts(request, {
        ...options,
        fetchImpl: vi.fn().mockResolvedValue(geminiResponse('not json')),
      }),
    ).rejects.toThrow(/unexpected format/);
  });
});

describe('parseJsonLoosely', () => {
  it('strips Markdown code fences', () => {
    expect(parseJsonLoosely('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });
  it('returns undefined for invalid JSON', () => {
    expect(parseJsonLoosely('{')).toBeUndefined();
  });
});
