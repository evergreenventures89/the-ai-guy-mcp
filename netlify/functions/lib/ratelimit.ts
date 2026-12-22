// Per-client fixed-window rate limiting (IPv6 grouped by /48, IPv4 grouped by /24), 60 requests per 60 seconds per IP.
// Primary counter lives in Netlify Blobs so it is shared across function instances.
// If Blobs is unavailable, the in-memory counter is used as a best-effort fallback.
// A Netlify platform per-IP rule (60 per 60 s) is also configured on both functions.

import { getStore } from "@netlify/blobs";

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 60;
const buckets = new Map<string, { count: number; resetAt: number }>();

export function clientIp(req: Request, contextIp?: string): string {
  return (
    contextIp ||
    req.headers.get("x-nf-client-connection-ip") ||
    (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() ||
    "unknown"
  );
}

export interface RateLimitResult {
  limited: boolean;
  retryAfterSec: number;
  remaining: number;
  backend: string;
}


/** Group IPv6 clients by /48 prefix (privacy addresses rotate within a prefix); IPv4 stays per address. */
export function rateLimitKey(ip: string): string {
  const raw = (ip || "unknown").trim();
  const mapped = raw.toLowerCase().startsWith("::ffff:") ? raw.slice(7) : raw;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(mapped)) {
    // Some networks egress from a small pool of IPv4 addresses in one /24; group by /24.
    return mapped.split('.').slice(0, 3).join('.') + '.0/24';
  }
  if (raw.includes(":")) {
    const [head] = raw.split("::");
    const parts = head ? head.split(":") : [];
    const groups = [0, 1, 2].map((i) => (parts[i] ? parts[i].toLowerCase() : "0"));
    return groups.join(":") + "::/48";
  }
  return raw;
}

function memoryCount(key: string, now: number): { count: number; resetAt: number } {
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
  }
  let b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    b = { count: 0, resetAt: now + WINDOW_MS };
    buckets.set(key, b);
  }
  b.count += 1;
  return b;
}

export async function checkRateLimit(ip: string): Promise<RateLimitResult> {
  const now = Date.now();
  const windowId = Math.floor(now / WINDOW_MS);
  const resetAt = (windowId + 1) * WINDOW_MS;
  const retryAfterSec = Math.max(1, Math.ceil((resetAt - now) / 1000));
  const safeIp = rateLimitKey(ip).replace(/[^a-zA-Z0-9:._-]/g, "_").slice(0, 80);
  const mem = memoryCount(safeIp + ":" + windowId, now);

  let count = mem.count;
  let backend = "memory";
  try {
    const store = getStore({ name: "mcp-rate-limit", consistency: "strong" });
    const key = safeIp + "-" + windowId;
    const prev = Number((await store.get(key, { type: "text" })) || "0");
    count = (Number.isFinite(prev) ? prev : 0) + 1;
    await store.set(key, String(count));
    backend = "blobs";
  } catch (e) {
    backend = "memory-fallback:" + String(e instanceof Error ? e.message : e).slice(0, 80);
    // Blobs unavailable: rely on the in-memory count
  }

  return {
    limited: count > MAX_REQUESTS,
    retryAfterSec,
    remaining: Math.max(0, MAX_REQUESTS - count),
    backend,
  };
}
