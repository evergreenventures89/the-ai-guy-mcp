export function buildOpenApiSpec(baseUrl: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: "The AI Guy Local Business Diagnostics API",
      version: "1.1.0",
      description:
        "Public, zero-login diagnostic endpoints by The AI Guy (theaiguyfromli.com) for AI search visibility, local website audits, public Google Business Profile signal reviews and SMB AI workflow quick wins.",
      contact: {
        name: "Matt Malley - The AI Guy",
        url: "https://theaiguyfromli.com",
        email: "matt@theaiguyfromli.com",
      },
    },
    servers: [{ url: baseUrl }],
    paths: {
      "/api/ai-visibility": {
        post: {
          operationId: "checkAiVisibility",
          summary: "Check AI search readiness of a local business website",
          description:
            "POST only. Checks AI search readiness: HTTPS, AI crawler access in robots.txt (OAI-SearchBot, GPTBot, PerplexityBot, ClaudeBot, Google-Extended), LocalBusiness/Organization schema, FAQPage/Service schema, llms.txt, sitemap.xml and local signals. Measures technical readiness on the site, not which businesses AI assistants recommend. Returns could_not_assess with score null if the site cannot be loaded.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["website_url"],
                  properties: {
                    website_url: { type: "string", description: "Website URL to check" },
                    business_name: { type: "string", description: "Optional business name" },
                    city: { type: "string", description: "Optional primary city or town" },
                    industry: { type: "string", description: "Optional industry or trade" },
                  },
                },
              },
            },
          },
          responses: {
            "400": { description: "Invalid input or invalid JSON body" },
            "405": { description: "Method not allowed. Only POST is supported." },
            "429": { description: "Rate limit exceeded. See the Retry-After header." },
            "200": {
              description: "AI search readiness score, check breakdown and top 3 fixes, or could_not_assess with score null",
              content: { "application/json": { schema: { type: "object" } } },
            },
          },
        },
      },
      "/api/website-audit": {
        post: {
          operationId: "auditLocalWebsite",
          summary: "Audit a local business website for conversion and local SEO",
          description:
            "POST only. Checks HTTPS, page speed, mobile viewport, title, meta description, H1, click-to-call tel: link, phone visibility, city clarity, primary CTA or contact form, image alt text and Open Graph tags. Returns could_not_assess with score null if the site cannot be loaded.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["website_url"],
                  properties: {
                    website_url: { type: "string", description: "Website URL to audit" },
                    city: { type: "string", description: "Optional primary city" },
                    industry: { type: "string", description: "Optional industry or trade" },
                  },
                },
              },
            },
          },
          responses: {
            "400": { description: "Invalid input or invalid JSON body" },
            "405": { description: "Method not allowed. Only POST is supported." },
            "429": { description: "Rate limit exceeded. See the Retry-After header." },
            "200": {
              description: "Website conversion/SEO score, checks and top 3 fixes",
              content: { "application/json": { schema: { type: "object" } } },
            },
          },
        },
      },
      "/api/gbp-review": {
        post: {
          operationId: "reviewGoogleBusinessProfile",
          summary: "Review public Google Business Profile signals and NAP consistency",
          description:
            "Public-data GBP review with no Google login. Checks on-site Google Maps/GBP links, schema and NAP consistency, never fabricates star ratings and returns direct verification links plus a 7-point checklist.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["business_name", "city"],
                  properties: {
                    business_name: { type: "string", description: "Business name" },
                    city: { type: "string", description: "City and state" },
                    website_url: { type: "string", description: "Optional website URL" },
                    phone: { type: "string", description: "Optional business phone number" },
                  },
                },
              },
            },
          },
          responses: {
            "400": { description: "Invalid input or invalid JSON body" },
            "405": { description: "Method not allowed. Only POST is supported." },
            "429": { description: "Rate limit exceeded. See the Retry-After header." },
            "200": {
              description: "On-site GBP signals, direct Google links and 7-point checklist",
              content: { "application/json": { schema: { type: "object" } } },
            },
          },
        },
      },
      "/api/ai-quick-wins": {
        post: {
          operationId: "findAiQuickWins",
          summary: "Find top 3 AI workflow quick wins for an SMB or local service business",
          description:
            "Returns the top 3 repeatable workflows to automate first based on industry, team size, bottleneck and current tools, plus what not to automate yet.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["industry", "team_size"],
                  properties: {
                    industry: { type: "string", description: "Industry or trade" },
                    team_size: { type: "string", description: "Team size" },
                    biggest_bottleneck: { type: "string", description: "Optional main bottleneck" },
                    current_tools: { type: "string", description: "Optional current software stack" },
                  },
                },
              },
            },
          },
          responses: {
            "400": { description: "Invalid input or invalid JSON body" },
            "405": { description: "Method not allowed. Only POST is supported." },
            "429": { description: "Rate limit exceeded. See the Retry-After header." },
            "200": {
              description: "Top 3 workflows, typical weekly hour ranges and next step",
              content: { "application/json": { schema: { type: "object" } } },
            },
          },
        },
      },
    },
  };
}
