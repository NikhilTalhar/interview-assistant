export interface RateLimitDecision {
  allowed: boolean;
  retryAfterMs: number;
  used: number;
  limit: number;
}

/**
 * Sliding-window rate limiter to stay safely under Groq Whisper's 10 RPM free-tier limit.
 */
export class SlidingWindowRateLimiter {
  private timestamps: number[] = [];
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private cooldownUntil = 0;

  constructor(options: { maxRequests?: number; windowMs?: number } = {}) {
    this.maxRequests = options.maxRequests ?? 9;
    this.windowMs = options.windowMs ?? 60_000;
  }

  public tryAcquire(now = Date.now()): RateLimitDecision {
    this.prune(now);

    if (now < this.cooldownUntil) {
      return {
        allowed: false,
        retryAfterMs: this.cooldownUntil - now,
        used: this.timestamps.length,
        limit: this.maxRequests,
      };
    }

    if (this.timestamps.length >= this.maxRequests) {
      const oldest = this.timestamps[0];
      const retryAfterMs = Math.max(250, oldest + this.windowMs - now);
      return {
        allowed: false,
        retryAfterMs,
        used: this.timestamps.length,
        limit: this.maxRequests,
      };
    }

    this.timestamps.push(now);
    return {
      allowed: true,
      retryAfterMs: 0,
      used: this.timestamps.length,
      limit: this.maxRequests,
    };
  }

  /**
   * Applies an explicit backoff cooldown (e.g. after receiving a 429 from Groq).
   */
  public applyBackoff(waitMs: number, now = Date.now()): void {
    const safeWait = Math.max(1000, waitMs);
    this.cooldownUntil = Math.max(this.cooldownUntil, now + safeWait);
  }

  public reset(): void {
    this.timestamps = [];
    this.cooldownUntil = 0;
  }

  private prune(now: number): void {
    const cutoff = now - this.windowMs;
    this.timestamps = this.timestamps.filter((t) => t > cutoff);
  }
}

/**
 * Parses Groq's "Please try again in 6s" hint from a 429 error message.
 */
export function parseRetryAfterMs(message: string, fallbackMs = 6000): number {
  const match = message.match(/try again in\s+([\d.]+)\s*(ms|s|m)/i);
  if (!match) return fallbackMs;
  const value = Number.parseFloat(match[1]);
  if (!Number.isFinite(value) || value <= 0) return fallbackMs;
  const unit = match[2].toLowerCase();
  if (unit === 'ms') return Math.ceil(value);
  if (unit === 'm') return Math.ceil(value * 60_000);
  return Math.ceil(value * 1000);
}
