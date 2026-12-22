import type { Channel } from "./tools.js";
import {
  runAuditLocalWebsite,
  runCheckAiVisibility,
  runFindAiQuickWins,
  runReviewGbp,
} from "./tools.js";

export const SERVER_INFO = {
  name: "the-ai-guy-local-business-tools",
  title: "The AI Guy Local Business Tools",
  version: "1.1.0",
  websiteUrl: "https://theaiguyfromli.com",
};

export const SUPPORTED_PROTOCOL_VERSIONS = [
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
];

export const MCP_TOOLS = [
  {
    name: "check_ai_visibility",
    title: "Check AI Search Readiness",
    description:
      "Checks a local business website for AI search readiness: whether AI search crawlers (OAI-SearchBot, GPTBot, PerplexityBot, ClaudeBot and Google-Extended) are allowed in robots.txt, LocalBusiness or Organization and FAQPage or Service JSON-LD schema, llms.txt, sitemap.xml, HTTPS, title, meta description, H1 and local service-area and phone signals. Returns a 0 to 100 AI search readiness score and the top 3 fixes. It measures technical readiness on the site only and does not measure or predict which businesses AI assistants recommend. If the site cannot be loaded it returns could_not_assess with no score. Use audit_local_website for conversion and mobile basics.",
    inputSchema: {
      type: "object",
      properties: {
        website_url: {
          type: "string",
          description: "Public website URL to inspect, e.g. https://example.com",
        },
        business_name: {
          type: "string",
          description: "Optional business name for context",
        },
        city: {
          type: "string",
          description: "Optional primary city or service area, e.g. Huntington, NY",
        },
        industry: {
          type: "string",
          description: "Optional industry or trade, e.g. HVAC, plumbing, law firm",
        },
      },
      required: ["website_url"],
      additionalProperties: false,
    },
    annotations: {
      title: "Check AI Search Readiness",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: "audit_local_website",
    title: "Audit Local Business Website",
    description:
      "Audits a local business homepage for conversion and local SEO fundamentals: HTTPS, response time, mobile viewport, title, meta description, single H1, click-to-call tel: link, visible phone number, city/service-area clarity, clear primary CTA or contact form (social profile links do not count), image alt text and Open Graph tags. Returns a 0 to 100 score and top 3 fixes. If the site cannot be loaded it returns could_not_assess with no score.",
    inputSchema: {
      type: "object",
      properties: {
        website_url: {
          type: "string",
          description: "Public website URL to audit, e.g. https://example.com",
        },
        city: {
          type: "string",
          description: "Optional primary city or town the business serves",
        },
        industry: {
          type: "string",
          description: "Optional industry or trade",
        },
      },
      required: ["website_url"],
      additionalProperties: false,
    },
    annotations: {
      title: "Audit Local Business Website",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: "review_google_business_profile",
    title: "Review Google Business Profile Signals",
    description:
      "Public-data Google Business Profile readiness review (no Google login required). Checks a business website for live Google Maps/GBP links, sameAs links, AggregateRating schema and NAP consistency (phone, address, hours, city), never fabricates live star ratings or review counts and returns direct Google verification links plus a 7-point GBP checklist. The on-site score covers Maps link, NAP schema, opening hours, phone and city signals on the website, not the live Google listing.",
    inputSchema: {
      type: "object",
      properties: {
        business_name: {
          type: "string",
          description: "Business name as shown on Google",
        },
        city: {
          type: "string",
          description: "City and state, e.g. Melville, NY",
        },
        website_url: {
          type: "string",
          description: "Optional business website URL to check on-site GBP and NAP signals",
        },
        phone: {
          type: "string",
          description: "Optional public business phone number to verify consistency",
        },
      },
      required: ["business_name", "city"],
      additionalProperties: false,
    },
    annotations: {
      title: "Review Google Business Profile Signals",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: "find_ai_quick_wins",
    title: "Find AI Workflow Quick Wins",
    description:
      "Identifies the top 3 practical AI workflow automations for a local service business or SMB based on industry, team size (solo or 1 to 3, small 4 to 15, growing 16 or more), biggest bottleneck (leads, quoting, invoicing, scheduling, hiring, reviews or admin) and current tools. Includes typical weekly hour ranges, first-week setup steps and what not to automate yet.",
    inputSchema: {
      type: "object",
      properties: {
        industry: {
          type: "string",
          description: "Business industry or trade, e.g. HVAC, general contractor, law firm, dental clinic",
        },
        team_size: {
          type: "string",
          description: "Approximate number of people on the team, e.g. '12' or '5-10'",
        },
        biggest_bottleneck: {
          type: "string",
          description: "Optional biggest time sink or operational bottleneck",
        },
        current_tools: {
          type: "string",
          description: "Optional tools already in use, e.g. HubSpot, ServiceTitan, Gmail, QuickBooks",
        },
      },
      required: ["industry", "team_size"],
      additionalProperties: false,
    },
    annotations: {
      title: "Find AI Workflow Quick Wins",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
];

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Authorization",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
};

export async function executeTool(name: string, args: Record<string, unknown>, channel: Channel = "mcp") {
  switch (name) {
    case "check_ai_visibility":
      if (typeof args.website_url !== "string" || !args.website_url.trim()) {
        throw new Error("website_url is required");
      }
      return await runCheckAiVisibility({
        website_url: args.website_url,
        business_name: typeof args.business_name === "string" ? args.business_name : undefined,
        city: typeof args.city === "string" ? args.city : undefined,
        industry: typeof args.industry === "string" ? args.industry : undefined,
      }, channel);

    case "audit_local_website":
      if (typeof args.website_url !== "string" || !args.website_url.trim()) {
        throw new Error("website_url is required");
      }
      return await runAuditLocalWebsite({
        website_url: args.website_url,
        city: typeof args.city === "string" ? args.city : undefined,
        industry: typeof args.industry === "string" ? args.industry : undefined,
      }, channel);

    case "review_google_business_profile":
      if (typeof args.business_name !== "string" || !args.business_name.trim()) {
        throw new Error("business_name is required");
      }
      if (typeof args.city !== "string" || !args.city.trim()) {
        throw new Error("city is required");
      }
      return await runReviewGbp({
        business_name: args.business_name,
        city: args.city,
        website_url: typeof args.website_url === "string" ? args.website_url : undefined,
        phone: typeof args.phone === "string" ? args.phone : undefined,
      }, channel);

    case "find_ai_quick_wins":
      if (typeof args.industry !== "string" || !args.industry.trim()) {
        throw new Error("industry is required");
      }
      if (args.team_size === undefined || args.team_size === null || String(args.team_size).trim() === "") {
        throw new Error("team_size is required");
      }
      return runFindAiQuickWins({
        industry: args.industry,
        team_size: String(args.team_size),
        biggest_bottleneck: typeof args.biggest_bottleneck === "string" ? args.biggest_bottleneck : undefined,
        current_tools: typeof args.current_tools === "string" ? args.current_tools : undefined,
      }, channel);

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

function rpcOk(id: string | number | null | undefined, result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function rpcErr(id: string | number | null | undefined, code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

export async function handleJsonRpcMessage(msg: JsonRpcRequest, channel: Channel = "mcp"): Promise<Record<string, unknown> | null> {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return rpcErr(msg?.id, -32600, "Invalid Request");
  }

  const isNotification = msg.id === undefined;

  switch (msg.method) {
    case "initialize": {
      const requestedVersion = typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : "2025-06-18";
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requestedVersion)
        ? requestedVersion
        : "2025-06-18";
      return rpcOk(msg.id, {
        protocolVersion,
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: SERVER_INFO,
        instructions:
          "Public, zero-login diagnostic tools by The AI Guy (theaiguyfromli.com) for checking local business AI search readiness, website conversion/SEO basics, public Google Business Profile signals and practical AI workflow quick wins.",
      });
    }

    case "notifications/initialized":
    case "notifications/cancelled":
      return null;

    case "ping":
      return rpcOk(msg.id, {});

    case "tools/list":
      return rpcOk(msg.id, { tools: MCP_TOOLS });

    case "resources/list":
      return rpcOk(msg.id, { resources: [] });

    case "prompts/list":
      return rpcOk(msg.id, { prompts: [] });

    case "tools/call": {
      const name = typeof msg.params?.name === "string" ? msg.params.name : "";
      const args = (msg.params?.arguments && typeof msg.params.arguments === "object"
        ? msg.params.arguments
        : {}) as Record<string, unknown>;
      if (!name) {
        return rpcErr(msg.id, -32602, "Missing tool name");
      }
      try {
        const result = await executeTool(name, args, channel);
        return rpcOk(msg.id, {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
          structuredContent: result,
          isError: false,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return rpcOk(msg.id, {
          content: [{ type: "text", text: `Error: ${message}` }],
          isError: true,
        });
      }
    }

    default:
      if (isNotification) return null;
      return rpcErr(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}
