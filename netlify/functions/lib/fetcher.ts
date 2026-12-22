import { lookup } from "node:dns/promises";
import dns from "node:dns";
import net from "node:net";
import { Agent, fetch as undiciFetch } from "undici";

export const USER_AGENT = "TheAIGuyVisibilityChecker/1.0 (+https://theaiguyfromli.com)";

export interface FetchResult {
  ok: boolean;
  status: number | null;
  url: string;
  finalUrl: string;
  elapsedMs: number;
  body: string;
  contentType: string;
  error: string | null;
  /** True when the URL was rejected by SSRF, scheme or port validation. */
  blocked: boolean;
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n >>> 0;
}

function inCidr4(n: number, base: string, bits: number): boolean {
  const b = ipv4ToInt(base);
  if (b === null) return false;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return ((n & mask) >>> 0) === ((b & mask) >>> 0);
}

const BLOCKED_V4: [string, number][] = [
  ["0.0.0.0", 8], // "this" network
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // CGNAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local and cloud metadata
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // TEST-NET-1
  ["192.88.99.0", 24], // 6to4 relay anycast (deprecated)
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // TEST-NET-2
  ["203.0.113.0", 24], // TEST-NET-3
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved and broadcast
];

export function isPrivateIpv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  if (n === null) return true; // fail closed on malformed input
  return BLOCKED_V4.some(([base, bits]) => inCidr4(n, base, bits));
}

/** Expand an IPv6 literal (brackets and zone id allowed) into 8 hextets, or null if invalid. */
export function expandIpv6(ip: string): number[] | null {
  let s = ip.trim().toLowerCase();
  if (s.startsWith("[") && s.endsWith("]")) s = s.slice(1, -1);
  const pct = s.indexOf("%");
  if (pct >= 0) s = s.slice(0, pct);
  if (!s || !/^[0-9a-f:.]+$/.test(s)) return null;
  // Embedded dotted IPv4 tail, e.g. ::ffff:127.0.0.1
  const lastColon = s.lastIndexOf(":");
  const tail = s.slice(lastColon + 1);
  if (tail.includes(".")) {
    const v4 = ipv4ToInt(tail);
    if (v4 === null) return null;
    s = s.slice(0, lastColon + 1) + ((v4 >>> 16) & 0xffff).toString(16) + ":" + (v4 & 0xffff).toString(16);
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const parse = (part: string): number[] | null => {
    if (part === "") return [];
    const out: number[] = [];
    for (const h of part.split(":")) {
      if (!/^[0-9a-f]{1,4}$/.test(h)) return null;
      out.push(parseInt(h, 16));
    }
    return out;
  };
  const left = parse(halves[0]);
  const right = halves.length === 2 ? parse(halves[1]) : [];
  if (!left || !right) return null;
  if (halves.length === 1) return left.length === 8 ? left : null;
  const fill = 8 - left.length - right.length;
  if (fill < 1) return null;
  return [...left, ...Array(fill).fill(0), ...right];
}

function hextetsToV4(hi: number, lo: number): string {
  return [(hi >> 8) & 255, hi & 255, (lo >> 8) & 255, lo & 255].join(".");
}

export function isPrivateIpv6(ip: string): boolean {
  const h = expandIpv6(ip);
  if (!h) return true; // fail closed
  const first6Zero = h.slice(0, 6).every((x) => x === 0);
  // Unspecified :: and loopback ::1
  if (h.every((x) => x === 0)) return true;
  if (first6Zero && h[6] === 0 && h[7] === 1) return true;
  // IPv4-mapped ::ffff:0:0/96 (covers hex and dotted forms)
  if (h.slice(0, 5).every((x) => x === 0) && h[5] === 0xffff) return isPrivateIpv4(hextetsToV4(h[6], h[7]));
  // Deprecated IPv4-compatible ::/96
  if (first6Zero) return isPrivateIpv4(hextetsToV4(h[6], h[7]));
  // NAT64 well-known prefix 64:ff9b::/96 and local-use 64:ff9b:1::/48
  if (h[0] === 0x64 && h[1] === 0xff9b) {
    if (h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) return isPrivateIpv4(hextetsToV4(h[6], h[7]));
    if (h[2] === 1) return true;
  }
  // 6to4 2002::/16 embeds an IPv4 address in hextets 1 and 2
  if (h[0] === 0x2002) return isPrivateIpv4(hextetsToV4(h[1], h[2]));
  if ((h[0] & 0xfe00) === 0xfc00) return true; // unique local fc00::/7
  if ((h[0] & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
  if ((h[0] & 0xffc0) === 0xfec0) return true; // deprecated site-local fec0::/10
  if ((h[0] & 0xff00) === 0xff00) return true; // multicast ff00::/8
  if (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) return true; // discard-only 100::/64
  if (h[0] === 0x2001 && h[1] === 0x0db8) return true; // documentation 2001:db8::/32
  if (h[0] === 0x2001 && (h[1] & 0xfe00) === 0x0000) return true; // 2001::/23 IETF special use (Teredo etc.)
  return false;
}

function isBlockedHostname(hostname: string): boolean {
  let h = hostname.toLowerCase().replace(/\.$/, "");
  if (h.startsWith("[") && h.endsWith("]")) h = h.slice(1, -1);
  if (!h) return true;
  if (
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h.endsWith(".home.arpa") ||
    h.endsWith(".lan") ||
    h === "metadata.google.internal"
  ) {
    return true;
  }
  if (net.isIPv4(h)) return isPrivateIpv4(h);
  if (net.isIPv6(h)) return isPrivateIpv6(h);
  // Single-label hostnames are internal names, not public sites
  if (!h.includes(".")) return true;
  return false;
}

export class BlockedTargetError extends Error {}

async function assertSafeUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid URL format");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new BlockedTargetError("Only http and https URLs are allowed");
  }
  if (parsed.username || parsed.password) {
    throw new BlockedTargetError("URLs with embedded credentials are not allowed");
  }
  // WHATWG URL drops default ports, so any remaining port is non-standard
  if (parsed.port !== "" && parsed.port !== "80" && parsed.port !== "443") {
    throw new BlockedTargetError("Only the default web ports 80 and 443 are allowed");
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new BlockedTargetError("Private, local or reserved network addresses are not allowed");
  }
  let bare = parsed.hostname;
  if (bare.startsWith("[") && bare.endsWith("]")) bare = bare.slice(1, -1);
  if (net.isIP(bare)) return parsed; // literal already checked above
  try {
    const records = await lookup(bare, { all: true, verbatim: true });
    if (!records.length) {
      throw new Error("Domain did not resolve");
    }
    for (const rec of records) {
      if (rec.family === 4 && isPrivateIpv4(rec.address)) {
        throw new BlockedTargetError("Target resolves to a private or reserved IPv4 address");
      }
      if (rec.family === 6 && isPrivateIpv6(rec.address)) {
        throw new BlockedTargetError("Target resolves to a private or reserved IPv6 address");
      }
    }
  } catch (err) {
    if (err instanceof BlockedTargetError) throw err;
    throw new Error("Could not resolve domain DNS");
  }
  return parsed;
}

/**
 * DNS lookup used by the actual outbound connection. Every resolved address is re-validated
 * here, so the socket only connects to an address that passed the private-range checks
 * (closes the check-then-fetch DNS rebinding gap).
 */
function pinnedLookup(hostname: string, options: dns.LookupOptions, callback: (...args: unknown[]) => void): void {
  dns.lookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
    if (err) return callback(err);
    const list = addresses as dns.LookupAddress[];
    if (!list.length) return callback(new Error("Domain did not resolve"));
    for (const a of list) {
      const bad = a.family === 6 ? isPrivateIpv6(a.address) : isPrivateIpv4(a.address);
      if (bad) return callback(new BlockedTargetError("Target resolves to a private or reserved address"));
    }
    const family = (options as { family?: number }).family;
    const filtered = family === 4 || family === 6 ? list.filter((a) => a.family === family) : list;
    const chosen = filtered.length ? filtered : list;
    if ((options as { all?: boolean }).all) return callback(null, chosen);
    return callback(null, chosen[0].address, chosen[0].family);
  });
}

const pinnedDispatcher = new Agent({ connect: { lookup: pinnedLookup as never } });

export function normalizeWebsiteUrl(input: string): string {
  const trimmed = (input || "").trim();
  if (!trimmed) throw new Error("website_url is required");
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export async function safeFetch(
  rawUrl: string,
  options?: { timeoutMs?: number; maxBytes?: number; maxRedirects?: number }
): Promise<FetchResult> {
  const timeoutMs = options?.timeoutMs ?? 3000;
  const maxBytes = options?.maxBytes ?? 512_000;
  const maxRedirects = options?.maxRedirects ?? 4;
  const started = Date.now();
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    let parsed: URL;
    try {
      parsed = await assertSafeUrl(currentUrl);
    } catch (err) {
      return {
        ok: false,
        status: null,
        url: rawUrl,
        finalUrl: currentUrl,
        elapsedMs: Date.now() - started,
        body: "",
        contentType: "",
        error: err instanceof Error ? err.message : String(err),
        blocked: err instanceof BlockedTargetError,
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await undiciFetch(parsed.toString(), {
        method: "GET",
        dispatcher: pinnedDispatcher,

        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": USER_AGENT,
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5",
          "Accept-Language": "en-US,en;q=0.9",
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (loc && hop < maxRedirects) {
          try { await res.body?.cancel(); } catch { /* ignore */ }
          clearTimeout(timer);
          currentUrl = new URL(loc, parsed).toString();
          continue;
        }
      }

      const contentType = res.headers.get("content-type") || "";
      const reader = res.body?.getReader();
      let body = "";
      if (reader) {
        const decoder = new TextDecoder("utf-8", { fatal: false });
        let bytesRead = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            bytesRead += value.byteLength;
            body += decoder.decode(value, { stream: true });
            if (bytesRead >= maxBytes) {
              try { await reader.cancel(); } catch { /* ignore */ }
              break;
            }
          }
        }
        body += decoder.decode();
      } else {
        body = (await res.text()).slice(0, maxBytes);
      }

      clearTimeout(timer);
      return {
        ok: res.status >= 200 && res.status < 400,
        status: res.status,
        url: rawUrl,
        finalUrl: parsed.toString(),
        elapsedMs: Date.now() - started,
        body,
        contentType,
        error: null,
        blocked: false,
      };
    } catch (err) {
      clearTimeout(timer);
      const msg = err instanceof Error && err.name === "AbortError"
        ? `Timed out after ${timeoutMs}ms`
        : (err instanceof Error ? err.message : String(err));
      return {
        ok: false,
        status: null,
        url: rawUrl,
        finalUrl: currentUrl,
        elapsedMs: Date.now() - started,
        body: "",
        contentType: "",
        error:
          err instanceof Error && (err as { cause?: unknown }).cause instanceof BlockedTargetError
            ? ((err as { cause?: Error }).cause as Error).message
            : msg,
        blocked:
          err instanceof BlockedTargetError ||
          (err instanceof Error && (err as { cause?: unknown }).cause instanceof BlockedTargetError),
      };
    }
  }

  return {
    ok: false,
    status: null,
    url: rawUrl,
    finalUrl: currentUrl,
    elapsedMs: Date.now() - started,
    body: "",
    contentType: "",
    error: "Too many redirects",
    blocked: false,
  };
}

export function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function stripTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  );
}

export function extractTagText(html: string, tag: string): string[] {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "gi");
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const clean = stripTags(m[1] || "");
    if (clean) out.push(clean);
  }
  return out;
}

export function extractMetaContent(html: string, key: string, attr: "name" | "property" = "name"): string {
  const metaRe = /<meta\s+[^>]*>/gi;
  let m: RegExpExecArray | null;
  const target = key.toLowerCase();
  while ((m = metaRe.exec(html)) !== null) {
    const tag = m[0];
    const attrMatch = tag.match(new RegExp(`${attr}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
    const val = (attrMatch?.[1] || attrMatch?.[2] || attrMatch?.[3] || "").toLowerCase().trim();
    if (val === target) {
      const contentMatch = tag.match(/content\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const content = contentMatch?.[1] ?? contentMatch?.[2] ?? contentMatch?.[3] ?? "";
      return decodeHtmlEntities(content);
    }
  }
  return "";
}

export function extractJsonLdObjects(html: string): Record<string, unknown>[] {
  const re = /<script\s+[^>]*type\s*=\s*(?:"application\/ld\+json"|'application\/ld\+json'|application\/ld\+json)[^>]*>([\s\S]*?)<\/script>/gi;
  const objects: Record<string, unknown>[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const raw = (m[1] || "").trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      const stack: unknown[] = Array.isArray(parsed) ? [...parsed] : [parsed];
      while (stack.length) {
        const item = stack.pop();
        if (!item || typeof item !== "object") continue;
        const rec = item as Record<string, unknown>;
        objects.push(rec);
        if (Array.isArray(rec["@graph"])) {
          for (const g of rec["@graph"]) stack.push(g);
        }
      }
    } catch {
      // ignore malformed JSON-LD blocks
    }
  }
  return objects;
}

export function extractJsonLdTypes(objects: Record<string, unknown>[]): string[] {
  const types = new Set<string>();
  for (const obj of objects) {
    const t = obj["@type"];
    if (Array.isArray(t)) {
      for (const x of t) if (typeof x === "string") types.add(x);
    } else if (typeof t === "string") {
      types.add(t);
    }
  }
  return [...types];
}

export function parseRobotsBotStatus(robotsTxt: string, botNames: string[]): Record<string, "allowed" | "blocked"> {
  const result: Record<string, "allowed" | "blocked"> = {};
  for (const b of botNames) result[b] = "allowed";
  if (!robotsTxt) return result;

  const blocks: { agents: string[]; disallow: string[]; allow: string[] }[] = [];
  let current: { agents: string[]; disallow: string[]; allow: string[] } | null = null;

  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const line = rawLine.split("#")[0].trim();
    if (!line) {
      if (current && current.agents.length) {
        blocks.push(current);
        current = null;
      }
      continue;
    }
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (key === "user-agent") {
      if (current && (current.disallow.length || current.allow.length)) {
        blocks.push(current);
        current = null;
      }
      if (!current) current = { agents: [], disallow: [], allow: [] };
      current.agents.push(val.toLowerCase());
    } else if (key === "disallow" && current) {
      current.disallow.push(val);
    } else if (key === "allow" && current) {
      current.allow.push(val);
    }
  }
  if (current && current.agents.length) blocks.push(current);

  for (const bot of botNames) {
    const low = bot.toLowerCase();
    const specific = blocks.filter((b) => b.agents.includes(low));
    const applicable = specific.length ? specific : blocks.filter((b) => b.agents.includes("*"));
    const blocked = applicable.some((b) =>
      b.disallow.some((d) => d === "/" || d === "/*") &&
      !b.allow.some((a) => a === "/" || a === "/*")
    );
    result[bot] = blocked ? "blocked" : "allowed";
  }
  return result;
}
