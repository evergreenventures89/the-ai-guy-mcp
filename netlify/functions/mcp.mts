import type { Config, Context } from "@netlify/functions";
import { CORS_HEADERS, MCP_TOOLS, SERVER_INFO, handleJsonRpcMessage } from "./lib/mcp.js";
import { checkRateLimit, clientIp } from "./lib/ratelimit.js";

const MAX_BATCH = 10;
const MAX_BODY_BYTES = 65_536;

export default async (req: Request, context: Context) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const rl = await checkRateLimit(clientIp(req, context?.ip));
  if (rl.limited) {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32000, message: "Rate limit exceeded. Try again shortly." } },
      { status: 429, headers: { ...CORS_HEADERS, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  if (req.method === "DELETE") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (req.method === "GET") {
    const accept = (req.headers.get("accept") || "").toLowerCase();
    // Per MCP Streamable HTTP spec, stateless servers without SSE return 405 for SSE requests
    if (accept.includes("text/event-stream")) {
      return new Response("SSE stream not supported on stateless endpoint", {
        status: 405,
        headers: { ...CORS_HEADERS, Allow: "POST, OPTIONS, DELETE" },
      });
    }
    return Response.json(
      {
        server: SERVER_INFO,
        transport: "streamable-http",
        auth: { type: "none" },
        tools: MCP_TOOLS.map((t) => ({ name: t.name, title: t.title })),
      },
      { status: 200, headers: CORS_HEADERS }
    );
  }

  if (req.method !== "POST") {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Method not allowed" } },
      { status: 405, headers: { ...CORS_HEADERS, Allow: "POST, OPTIONS, DELETE" } }
    );
  }

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request body too large" } },
      { status: 413, headers: CORS_HEADERS }
    );
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error: invalid JSON" } },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  if (Array.isArray(body)) {
    if (body.length > MAX_BATCH) {
      return Response.json(
        { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Too many requests in batch (max " + MAX_BATCH + ")" } },
        { status: 400, headers: CORS_HEADERS }
      );
    }
    const responses = (
      await Promise.all(body.map((item) => handleJsonRpcMessage(item)))
    ).filter((r) => r !== null);
    if (responses.length === 0) {
      return new Response(null, { status: 202, headers: CORS_HEADERS });
    }
    return Response.json(responses, { status: 200, headers: CORS_HEADERS });
  }

  const response = await handleJsonRpcMessage(body as Record<string, unknown>);
  if (response === null) {
    return new Response(null, { status: 202, headers: CORS_HEADERS });
  }
  return Response.json(response, { status: 200, headers: CORS_HEADERS });
};

export const config: Config = {
  // Platform-level per-IP limit (shared across instances): 60 requests per 60 s, returns 429.
  // @ts-expect-error windowLimit is supported by Netlify but missing from the installed @netlify/functions types
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] },
  path: "/mcp",
};
