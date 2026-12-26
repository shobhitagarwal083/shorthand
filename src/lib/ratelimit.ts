/**
 * A per-IP sliding window.
 *
 * This exists because the submission is a public URL holding an API key, and
 * the failure it prevents is a stranger spending the credits an evaluator
 * needs an hour later.
 *
 * What it is not: this is in-process memory, and on Vercel each serverless
 * instance has its own. Someone determined, hitting enough cold instances,
 * gets more than the stated limit. The honest description is a deterrent
 * against casual abuse and a cap on accidental loops, not a security control —
 * and it is written up that way in the assumptions rather than implied to be
 * something it isn't. The real ceiling is the credit balance.
 */

export interface RateLimitVerdict {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface RateLimiterOptions {
  limit: number;
  windowMs: number;
  clock?: () => number;
}

export function createRateLimiter({ limit, windowMs, clock = Date.now }: RateLimiterOptions) {
  const hits = new Map<string, number[]>();

  const sweep = (now: number) => {
    // Bounded memory: without this, every unique IP is remembered for ever.
    for (const [key, times] of hits) {
      const live = times.filter((t) => now - t < windowMs);
      if (live.length === 0) hits.delete(key);
      else hits.set(key, live);
    }
  };

  return {
    check(key: string): RateLimitVerdict {
      const now = clock();
      if (hits.size > 5_000) sweep(now);

      const times = (hits.get(key) ?? []).filter((t) => now - t < windowMs);

      if (times.length >= limit) {
        const oldest = times[0];
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000)),
        };
      }

      times.push(now);
      hits.set(key, times);
      return { allowed: true, remaining: limit - times.length, retryAfterSeconds: 0 };
    },
  };
}

/**
 * The caller's address, as far as it can be known behind a proxy.
 *
 * `x-forwarded-for` is client-supplied and trivially spoofed anywhere else, but
 * on Vercel the platform appends the real peer and we take the first entry,
 * which is the standard convention. A spoofed value spreads one attacker across
 * many buckets; the credit balance is still the real ceiling.
 */
export function callerKey(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || "unknown";
}
