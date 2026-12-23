import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { CHECK_IDS, CHECKS, type CheckId, GENERAL_LIMITS, normalizeCheckId } from "./checks";
import { SELF_CHECK_SOURCE, SELF_CHECK_SQL } from "./self-check-sql";

type ToolResult = {
	content: { type: "text"; text: string }[];
	structuredContent?: Record<string, unknown>;
	isError?: boolean;
};

const ok = (text: string, structuredContent: Record<string, unknown>): ToolResult => ({
	content: [{ type: "text", text }],
	structuredContent,
});

const fail = (text: string): ToolResult => ({ content: [{ type: "text", text }], isError: true });

const sourceUrl = `${SELF_CHECK_SOURCE.repo}/blob/${SELF_CHECK_SOURCE.commit}/${SELF_CHECK_SOURCE.path}`;

export const HOW_TO_RUN = [
	"Run it in your own Supabase project. No tool of this server takes its results: explain_checks takes only check_id values.",
	"Option 1, SQL Editor: Supabase Dashboard > SQL Editor > New query > paste the whole SQL > Run.",
	"Option 2, the official Supabase MCP server, if you already connected it: run the SQL with its execute_sql tool, preferably on a server URL with read_only=true (queries then run as a read-only Postgres user), and keep manual approval of tool calls on. Supabase documents that server for the project's developers, not for their end users.",
	"If your Data API exposes schemas other than public, add one row per schema to the first CTE before running, e.g. values ('public'::name), ('api'::name).",
	"The SQL is one SELECT over the Postgres system catalog (pg_catalog): it reads the shape of the schema (RLS switches, policies, grants, views, functions), never a row of your tables, and changes nothing.",
	"Result columns: check_id, severity, object, detail, why, advisor_overlap. Call explain_checks with the check_id values you got for what each one means and how to test it.",
];

export function createServer(): McpServer {
	const server = new McpServer({ name: "supabase-rls-self-check", version: "0.1.0" });

	server.registerTool(
		"get_rls_self_check",
		{
			title: "Get the Supabase RLS self-check SQL",
			description:
				"Returns a read-only SQL script that lists risky Supabase Row Level Security shapes (checks C01-C07), with instructions to run it in the user's own project. " +
				"Takes no input: the user runs the SQL in their own SQL Editor or database tool.",
			inputSchema: z.object({}),
			annotations: { title: "Get the Supabase RLS self-check SQL", readOnlyHint: true, openWorldHint: false },
		},
		async () => {
			const text = [
				"Supabase RLS self-check (read-only SQL).",
				`Source: ${sourceUrl} (sha256 ${SELF_CHECK_SOURCE.sha256}).`,
				"",
				"How to run it:",
				...HOW_TO_RUN.map((line) => `- ${line}`),
				"",
				"How to read the result:",
				...GENERAL_LIMITS.slice(0, 2).map((line) => `- ${line}`),
				"",
				"SQL:",
				SELF_CHECK_SQL,
			].join("\n");
			return ok(text, {
				sql: SELF_CHECK_SQL,
				source: { ...SELF_CHECK_SOURCE, url: sourceUrl },
				how_to_run: HOW_TO_RUN,
				result_columns: ["check_id", "severity", "object", "detail", "why", "advisor_overlap"],
				check_ids: CHECK_IDS,
			});
		},
	);

	server.registerTool(
		"explain_checks",
		{
			title: "Explain self-check findings",
			description:
				"Explains checks of the Supabase RLS self-check by their id: what each detects, how severity is set, whether Supabase's Security Advisor already flags it, why it matters, a test that confirms or rules it out, and its limits. " +
				"Pass only check ids (C01-C07, or the full check_id values from the result); never pass result rows, object names or policy text.",
			inputSchema: z.object({
				check_ids: z
					.array(z.string().max(64).describe("A check id such as C05 or C05_update_check_skips_columns."))
					.min(1)
					.max(14)
					.describe("The check ids to explain."),
			}),
			annotations: { title: "Explain self-check findings", readOnlyHint: true, openWorldHint: false },
		},
		async ({ check_ids }) => {
			const unknown = check_ids.filter((raw) => normalizeCheckId(raw) === null);
			if (unknown.length) {
				return fail(
					`Unknown check id(s): ${unknown.map((u) => JSON.stringify(u.slice(0, 64))).join(", ")}. ` +
						`Valid ids are ${CHECK_IDS.join(", ")} or the full check_id values the SQL returns (for example ${CHECKS.C05.sql_id}).`,
				);
			}
			const ids = [...new Set(check_ids.map((raw) => normalizeCheckId(raw)!))].sort() as CheckId[];
			const sections = ids.map((id) => {
				const c = CHECKS[id];
				return [
					`${c.sql_id}`,
					`Detects: ${c.detects}`,
					`Severity: ${c.severity_rule}`,
					`Security Advisor overlap: ${c.advisor_overlap}`,
					`Why it matters: ${c.why_it_matters}`,
					`Test it: ${c.test_next}`,
					...c.limits.map((l) => `Limit: ${l}`),
				].join("\n");
			});
			const text = `${sections.join("\n\n")}\n\nFor every check:\n${GENERAL_LIMITS.map((l) => `- ${l}`).join("\n")}`;
			return ok(text, { checks: ids.map((id) => CHECKS[id]), general_limits: GENERAL_LIMITS });
		},
	);

	return server;
}
