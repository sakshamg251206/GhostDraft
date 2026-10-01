/**
 * A small fixed-window rate limiter keyed by client IP.
 *
 * In-memory state is deliberate: GhostDraft runs as a single process, and this
 * is a guard against accidental or casual abuse of the shared API key rather
 * than a distributed quota system.
 */
export class RateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs = 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  /** Records a hit and returns whether it is allowed plus seconds until reset. */
  hit(key: string): { allowed: boolean; retryAfterSeconds: number } {
    if (this.limit === 0) return { allowed: true, retryAfterSeconds: 0 };

    const now = this.now();
    this.sweep(now);

    const current = this.windows.get(key);
    if (!current || now - current.start >= this.windowMs) {
      this.windows.set(key, { start: now, count: 1 });
      return { allowed: true, retryAfterSeconds: 0 };
    }

    const retryAfterSeconds = Math.ceil((current.start + this.windowMs - now) / 1000);
    if (current.count >= this.limit) return { allowed: false, retryAfterSeconds };

    current.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  /** Drops expired windows so memory stays bounded by active clients. */
  private sweep(now: number): void {
    if (this.windows.size < 1_000) return;
    for (const [key, window] of this.windows) {
      if (now - window.start >= this.windowMs) this.windows.delete(key);
    }
  }
}
