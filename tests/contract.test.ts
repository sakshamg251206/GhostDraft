import { describe, expect, it } from 'vitest';
import {
  LIMITS,
  countWords,
  draftToText,
  parseDrafts,
  validateGenerateRequest,
} from '../shared/contract';

const enoughWords = 'one two three four five six seven eight nine ten';

describe('countWords', () => {
  it('counts words separated by any whitespace', () => {
    expect(countWords('  hello \n world\tagain ')).toBe(3);
  });
  it('returns 0 for blank input', () => {
    expect(countWords('   ')).toBe(0);
  });
});

describe('validateGenerateRequest', () => {
  it('rejects non-object bodies', () => {
    expect(validateGenerateRequest(null).ok).toBe(false);
    expect(validateGenerateRequest('text').ok).toBe(false);
  });

  it('requires a transcript with the minimum number of words', () => {
    const result = validateGenerateRequest({ transcript: 'too short' });
    expect(result).toMatchObject({ ok: false });
  });

  it('rejects overly long transcripts and profiles', () => {
    const long = 'word '.repeat(LIMITS.maxTranscriptChars);
    expect(validateGenerateRequest({ transcript: long }).ok).toBe(false);
    expect(
      validateGenerateRequest({
        transcript: enoughWords,
        styleProfile: 'x'.repeat(LIMITS.maxStyleProfileChars + 1),
      }).ok,
    ).toBe(false);
  });

  it('rejects a non-string style profile', () => {
    expect(validateGenerateRequest({ transcript: enoughWords, styleProfile: 42 }).ok).toBe(false);
  });

  it('trims input and omits an empty profile', () => {
    const result = validateGenerateRequest({
      transcript: `  ${enoughWords}  `,
      styleProfile: '   ',
    });
    expect(result).toEqual({ ok: true, value: { transcript: enoughWords } });
  });

  it('keeps a provided profile', () => {
    const result = validateGenerateRequest({ transcript: enoughWords, styleProfile: ' my post ' });
    expect(result).toEqual({
      ok: true,
      value: { transcript: enoughWords, styleProfile: 'my post' },
    });
  });
});

describe('parseDrafts', () => {
  it('accepts a { drafts } wrapper or a bare array', () => {
    const draft = { angle: 'story', hook: 'Hook', body: 'Body', cta: 'CTA' };
    expect(parseDrafts({ drafts: [draft] })).toEqual({ ok: true, value: [draft] });
    expect(parseDrafts([draft])).toEqual({ ok: true, value: [draft] });
  });

  it('rejects empty or malformed lists', () => {
    expect(parseDrafts({ drafts: [] }).ok).toBe(false);
    expect(parseDrafts({ drafts: [{ hook: 'only a hook' }] }).ok).toBe(false);
    expect(parseDrafts('nope').ok).toBe(false);
  });

  it('falls back to positional angles, defaults a missing CTA and normalises newlines', () => {
    const result = parseDrafts([
      { hook: ' A ', body: 'line one\\nline two' },
      { angle: 'unknown', hook: 'B', body: 'b', cta: 7 },
    ]);
    expect(result).toEqual({
      ok: true,
      value: [
        { angle: 'story', hook: 'A', body: 'line one\nline two', cta: '' },
        { angle: 'contrarian', hook: 'B', body: 'b', cta: '' },
      ],
    });
  });
});

describe('draftToText', () => {
  it('joins parts with blank lines and skips an empty CTA', () => {
    expect(draftToText({ hook: 'H', body: 'B', cta: 'C' })).toBe('H\n\nB\n\nC');
    expect(draftToText({ hook: 'H', body: 'B', cta: '' })).toBe('H\n\nB');
  });
});
