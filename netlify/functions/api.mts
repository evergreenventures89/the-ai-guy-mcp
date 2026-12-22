import type { Config, Context } from "@netlify/functions";
import { CORS_HEADERS, MCP_TOOLS, SERVER_INFO, executeTool } from "./lib/mcp.js";
import { buildOpenApiSpec } from "./lib/openapi.js";
import { checkRateLimit, clientIp } from "./lib/ratelimit.js";

function getOrigin(req: Request): string {
  const url = new URL(req.url);
  return `${url.protocol}//${url.host}`;
}


const MAX_BODY_BYTES = 16_384;

const API_CORS: Record<string, string> = {
  ...CORS_HEADERS,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export default async (req: Request, context: Context) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: API_CORS });
  }

  const rl = await checkRateLimit(clientIp(req, context?.ip));
  if (rl.limited) {
    return Response.json(
      { error: "Rate limit exceeded. Try again shortly." },
      { status: 429, headers: { ...API_CORS, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const url = new URL(req.url);
  const path = url.pathname;
  const origin = getOrigin(req);

  if (path === "/health") {
    return Response.json(
      {
        status: "ok",
        server: SERVER_INFO,
        transport: "streamable-http",
        auth: "none",
        mcp_url: `${origin}/mcp`,
        openapi_url: `${origin}/openapi.json`,
        tools: MCP_TOOLS.map((t) => t.name),
        timestamp: new Date().toISOString(),
      },
      { status: 200, headers: CORS_HEADERS }
    );
  }

  if (path === "/openapi.json") {
    return Response.json(buildOpenApiSpec(origin), {
      status: 200,
      headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=300" },
    });
  }

  if (path === "/.well-known/openai-apps-challenge") {
    const token = Netlify.env.get("OPENAI_APPS_CHALLENGE_TOKEN") || "";
    if (!token) {
      return new Response("OPENAI_APPS_CHALLENGE_TOKEN not configured yet", {
        status: 404,
        headers: { ...CORS_HEADERS, "Content-Type": "text/plain; charset=utf-8" },
      });
    }
    return new Response(token.trim(), {
      status: 200,
      headers: { ...CORS_HEADERS, "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  if (path === "/.well-known/mcp/server-card.json") {
    return Response.json(
      {
        serverInfo: SERVER_INFO,
        transport: { type: "streamable-http", url: `${origin}/mcp` },
        authentication: { type: "none" },
        tools: MCP_TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description })),
      },
      { status: 200, headers: CORS_HEADERS }
    );
  }

  const routeToTool: Record<string, string> = {
    "/api/ai-visibility": "check_ai_visibility",
    "/api/website-audit": "audit_local_website",
    "/api/gbp-review": "review_google_business_profile",
    "/api/ai-quick-wins": "find_ai_quick_wins",
  };

  const toolName = routeToTool[path];
  if (!toolName) {
    return Response.json({ error: "Not found" }, { status: 404, headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return Response.json(
      { error: "Method not allowed. Send a POST request with a JSON body." },
      { status: 405, headers: { ...API_CORS, Allow: "POST, OPTIONS" } }
    );
  }

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) {
    return Response.json({ error: "Request body too large" }, { status: 413, headers: API_CORS });
  }
  let args: Record<string, unknown> = {};
  if (raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return Response.json({ error: "Body must be a JSON object" }, { status: 400, headers: API_CORS });
      }
      args = parsed as Record<string, unknown>;
    } catch {
      return Response.json({ error: "Invalid JSON body" }, { status: 400, headers: API_CORS });
    }
  }

  try {
    const result = await executeTool(toolName, args, "custom_gpt");
    return Response.json(result, { status: 200, headers: { ...API_CORS, "Cache-Control": "no-store" } });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: message }, { status: 400, headers: API_CORS });
  }
};

export const config: Config = {
  // Platform-level per-IP limit (shared across instances): 60 requests per 60 s, returns 429.
  // @ts-expect-error windowLimit is supported by Netlify but missing from the installed @netlify/functions types
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] },
  path: [
    "/health",
    "/openapi.json",
    "/.well-known/openai-apps-challenge",
    "/.well-known/mcp/server-card.json",
    "/api/ai-visibility",
    "/api/website-audit",
    "/api/gbp-review",
    "/api/ai-quick-wins",
  ],
};
