// Token-bucket rate limiter per client (ADR 031 §5). Memory stays bounded: at most `maxKeys`
// clients are tracked; full buckets are forgotten first, then the least recently seen.

import type { RateSetting } from "./config.ts";

interface Bucket {
  tokens: number;
  at: number;
}

export interface TakeResult {
  readonly allowed: boolean;
  /** Seconds until one token is back (0 when allowed). */
  readonly retryAfterS: number;
}

export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly perMs: number;
  private readonly setting: RateSetting;
  private readonly now: () => number;
  private readonly maxKeys: number;

  constructor(setting: RateSetting, now: () => number = Date.now, maxKeys = 10_000) {
    this.setting = setting;
    this.now = now;
    this.maxKeys = maxKeys;
    this.perMs = setting.perMinute / 60_000;
  }

  get tracked(): number {
    return this.buckets.size;
  }

  private refill(bucket: Bucket, at: number): void {
    bucket.tokens = Math.min(this.setting.burst, bucket.tokens + (at - bucket.at) * this.perMs);
    bucket.at = at;
  }

  take(key: string): TakeResult {
    const at = this.now();
    let bucket = this.buckets.get(key);
    if (bucket) {
      this.buckets.delete(key); // re-inserted below: most recently seen last
      this.refill(bucket, at);
    } else {
      this.makeRoom(at);
      bucket = { tokens: this.setting.burst, at };
    }
    this.buckets.set(key, bucket);
    if (bucket.tokens < 1) {
      const waitMs = (1 - bucket.tokens) / this.perMs;
      return { allowed: false, retryAfterS: Math.max(1, Math.ceil(waitMs / 1000)) };
    }
    bucket.tokens -= 1;
    return { allowed: true, retryAfterS: 0 };
  }

  private makeRoom(at: number): void {
    if (this.buckets.size < this.maxKeys) return;
    for (const [key, bucket] of this.buckets) {
      this.refill(bucket, at);
      if (bucket.tokens >= this.setting.burst) this.buckets.delete(key);
    }
    while (this.buckets.size >= this.maxKeys) {
      const oldest = this.buckets.keys().next();
      if (oldest.done) break;
      this.buckets.delete(oldest.value);
    }
  }
}
