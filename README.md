# The AI Guy Local Business Tools

A public, no-login MCP server and REST API with four read-only tools for local businesses. Built by [The AI Guy](https://theaiguyfromli.com).

- Remote MCP endpoint (Streamable HTTP, no auth): `https://mcp.theaiguyfromli.com/mcp`
- OpenAPI 3.1 schema for Custom GPT Actions and REST clients: `https://mcp.theaiguyfromli.com/openapi.json`
- Docs and example prompts: `https://mcp.theaiguyfromli.com/`
- MCP Registry metadata: [`server.json`](server.json)
- Server card: [`.well-known/mcp/server-card.json`](.well-known/mcp/server-card.json)

## Tools

| Tool | What it does |
| --- | --- |
| `check_ai_visibility` | AI search readiness check: HTTPS, speed, AI crawler rules in robots.txt, LocalBusiness and FAQ schema, llms.txt, sitemap.xml and service-area clarity. It measures technical readiness on the site, not which businesses AI assistants recommend. |
| `audit_local_website` | Local website audit: mobile viewport, speed, title, meta description, H1, click-to-call links, city clarity, primary call to action and image alt text, with the top 3 fixes ranked by points lost. |
| `review_google_business_profile` | Public-data Google Business Profile review (no Google login): on-site Maps links, name, address and phone schema, opening hours and a 7-point checklist. |
| `find_ai_quick_wins` | Top 3 AI workflow ideas based on industry, team size, biggest bottleneck and current tools. |

## Example prompts

- "Check the AI search readiness of https://example.com for a plumber in Huntington, NY."
- "Audit https://example.com for mobile, speed and contact gaps."
- "Review the Google Business Profile signals for Example Plumbing in Huntington, NY using https://example.com."
- "Find the top 3 AI quick wins for a lawn care company with 5 people that struggles with invoicing."

## Connect

Claude Code:

```bash
claude mcp add --transport http the-ai-guy https://mcp.theaiguyfromli.com/mcp
```

Cursor, Claude Desktop or any MCP client that supports remote servers:

```json
{
  "mcpServers": {
    "the-ai-guy": {
      "type": "streamable-http",
      "url": "https://mcp.theaiguyfromli.com/mcp"
    }
  }
}
```

REST example (the `/api/*` routes accept POST only):

```bash
curl -X POST https://mcp.theaiguyfromli.com/api/ai-visibility \
  -H "Content-Type: application/json" \
  -d '{"website_url":"https://example.com"}'
```

## Limits and safety

- Read-only. The tools fetch public pages and public files only.
- Only `http` and `https` on ports 80 and 443 are fetched. Private, loopback, link-local and reserved addresses are blocked, including after redirects and at connection time.
- Rate limit: 60 requests per minute per client. Over the limit the server returns HTTP 429 with `Retry-After`.
- JSON-RPC batches are capped at 10 messages and request bodies at 64 KB.
- If a site cannot be read, the tools return `status: "could_not_assess"` with no score.
- Website checks read the homepage HTML as served. Scores follow our own checks and are not a Google ranking.

## Privacy

The tools analyze only the public website address, business name, city and industry details you submit. They never ask for account credentials and do not store the pages they check. See the [Privacy Policy](https://theaiguyfromli.com/privacy-policy) and [Terms of Service](https://theaiguyfromli.com/terms-of-service).

## Run locally

```bash
npm install
npx netlify dev
```

## Support

Email [matt@theaiguyfromli.com](mailto:matt@theaiguyfromli.com).

## License

[MIT](LICENSE)
