type Bucket = { startedAt: number; count: number };

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 10;
const buckets = new Map<string, Bucket>();

// A server-wide limit cannot be bypassed by supplying a forged forwarding header.
export function consumeGuideRateLimit(now = Date.now()) {
  const key = "server";
  const current = buckets.get(key);
  if (!current || now - current.startedAt >= WINDOW_MS) {
    buckets.set(key, { startedAt: now, count: 1 });
    return { allowed: true, retryAfter: 0 };
  }
  if (current.count >= MAX_REQUESTS) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((current.startedAt + WINDOW_MS - now) / 1000)) };
  }
  current.count += 1;
  return { allowed: true, retryAfter: 0 };
}
