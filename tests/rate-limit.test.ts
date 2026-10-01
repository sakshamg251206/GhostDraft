import { describe, expect, it } from 'vitest';
import { RateLimiter } from '../server/rate-limit';

describe('RateLimiter', () => {
  it('allows up to the limit per window, then resets', () => {
    let now = 0;
    const limiter = new RateLimiter(2, 60_000, () => now);
    expect(limiter.hit('a').allowed).toBe(true);
    expect(limiter.hit('a').allowed).toBe(true);
    const blocked = limiter.hit('a');
    expect(blocked).toEqual({ allowed: false, retryAfterSeconds: 60 });
    expect(limiter.hit('b').allowed).toBe(true);

    now = 60_000;
    expect(limiter.hit('a').allowed).toBe(true);
  });

  it('is disabled when the limit is 0', () => {
    const limiter = new RateLimiter(0);
    for (let i = 0; i < 100; i += 1) expect(limiter.hit('a').allowed).toBe(true);
  });
});
