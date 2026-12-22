import { createMcpHandler } from "agents/mcp/server";
import { createServer } from "./server";

const mcpHandler = createMcpHandler(() => createServer());

const HOME = `Supabase RLS self-check: a free, read-only MCP server.

Connect this URL's /mcp path as a remote MCP server (Streamable HTTP, no sign-in).
Tools:
- get_rls_self_check: the published read-only SQL that lists risky Row Level Security shapes (C01-C07), with how to run it in your own project.
- explain_checks: what each check id means, how to test it, and its limits.

No tool takes a Supabase key, a database URL or query results; explain_checks takes only check ids.
Source and docs: https://github.com/guillemustafa-ux/supabase-rls-mcp
Privacy: https://github.com/guillemustafa-ux/supabase-rls-mcp/blob/main/PRIVACY.md
`;

export default {
	async fetch(request: Request, env: unknown, ctx: ExecutionContext): Promise<Response> {
		const { pathname } = new URL(request.url);
		if (pathname === "/mcp") return mcpHandler(request, env, ctx);
		if (pathname === "/" && (request.method === "GET" || request.method === "HEAD")) {
			return new Response(request.method === "HEAD" ? null : HOME, {
				headers: { "Content-Type": "text/plain; charset=utf-8" },
			});
		}
		return new Response("Not found. The MCP endpoint is /mcp.", { status: 404 });
	},
};
