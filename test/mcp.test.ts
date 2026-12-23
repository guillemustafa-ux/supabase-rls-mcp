import { createHash } from "node:crypto";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { describe, expect, it } from "vitest";
import { CHECK_IDS, CHECKS } from "../src/checks";
import worker from "../src/index";
import { SELF_CHECK_SOURCE, SELF_CHECK_SQL } from "../src/self-check-sql";

type CallResult = {
	content: { type: string; text?: string }[];
	structuredContent?: Record<string, any>;
	isError?: boolean;
};

const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} } as unknown as ExecutionContext;

/** Requests go through the Worker's own fetch, so routing is part of what is tested. */
function workerFetch(url: string | URL, init?: RequestInit): Promise<Response> {
	const request = new Request(url, init);
	// Node's Request does not add a Host header; the handler validates it like workerd sees it.
	request.headers.set("host", "localhost");
	return worker.fetch(request, {}, ctx);
}

async function connect() {
	const transport = new StreamableHTTPClientTransport(new URL("http://localhost/mcp"), { fetch: workerFetch });
	const client = new Client({ name: "test-client", version: "1.0.0" });
	await client.connect(transport);
	return {
		client,
		call: async (name: string, args: Record<string, unknown> = {}) =>
			(await client.callTool({ name, arguments: args })) as CallResult,
	};
}

const text = (r: CallResult) => r.content.map((c) => c.text ?? "").join("\n");

describe("tool surface (S4, S6)", () => {
	it("exposes exactly two read-only tools with titles and short names", async () => {
		const { client } = await connect();
		const { tools } = await client.listTools();
		expect(tools.map((t) => t.name).sort()).toEqual(["explain_checks", "get_rls_self_check"]);
		for (const t of tools) {
			expect(t.annotations?.readOnlyHint).toBe(true);
			expect(t.annotations?.destructiveHint).not.toBe(true);
			expect(t.title).toBeTruthy();
			expect(t.annotations?.title).toBe(t.title);
			expect(t.name.length).toBeLessThanOrEqual(64);
		}
	});

	it("accepts no customer data: no input for the SQL tool, only check ids for the other (S2)", async () => {
		const { client } = await connect();
		const { tools } = await client.listTools();
		const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
		expect(Object.keys(byName.get_rls_self_check.inputSchema.properties ?? {})).toEqual([]);
		expect(Object.keys(byName.explain_checks.inputSchema.properties ?? {})).toEqual(["check_ids"]);
	});
});

describe("get_rls_self_check (S3)", () => {
	it("serves the pinned SQL whose sha256 matches the declared one", async () => {
		const { call } = await connect();
		const r = await call("get_rls_self_check");
		expect(r.isError).toBeFalsy();
		expect(r.structuredContent?.sql).toBeUndefined();
		expect(text(r).split(SELF_CHECK_SQL)).toHaveLength(2);
		expect(text(r).endsWith(`\nSQL:\n${SELF_CHECK_SQL}`)).toBe(true);
		expect(JSON.stringify(r).length).toBeLessThan(1.5 * SELF_CHECK_SQL.length);
		expect(createHash("sha256").update(SELF_CHECK_SQL, "utf8").digest("hex")).toBe(SELF_CHECK_SOURCE.sha256);
		expect(text(r)).toContain(SELF_CHECK_SOURCE.commit);
		expect(text(r)).toContain(SELF_CHECK_SOURCE.sha256);
		expect(text(r)).toContain(SELF_CHECK_SQL);
	});

	it("is one read-only SELECT: starts with WITH after comments and has no DDL or DML", () => {
		const code = SELF_CHECK_SQL.split("\n")
			.filter((line) => !line.trimStart().startsWith("--"))
			.join("\n")
			.replace(/'(?:[^']|'')*'/g, "''");
		expect(code.trimStart().toLowerCase().startsWith("with ")).toBe(true);
		expect(code.replace(/;\s*$/, "")).not.toContain(";");
		expect(code).not.toMatch(/\b(insert|update|delete|create|alter|drop|grant|revoke|truncate|copy|do)\s+/i);
	});

	it("tells the user how to run it safely and how to read an empty result", async () => {
		const { call } = await connect();
		const t = text(await call("get_rls_self_check"));
		expect(t).toContain("SQL Editor");
		expect(t).toContain("read_only=true");
		expect(t).toContain("not proof of a leak");
		expect(t).toContain("An empty result is not a pass");
	});
});

describe("explain_checks", () => {
	it("explains short and full ids, case-insensitive, deduplicated and sorted", async () => {
		const { call } = await connect();
		const r = await call("explain_checks", { check_ids: ["c05", "C01_rls_disabled", "C05_update_check_skips_columns"] });
		expect(r.isError).toBeFalsy();
		expect(r.structuredContent?.checks.map((c: { id: string }) => c.id)).toEqual(["C01", "C05"]);
		const t = text(r);
		expect(t).toContain("C05_update_check_skips_columns");
		expect(t).toContain("Security Advisor overlap: partial");
		expect(t).toContain("Test it:");
		expect(t).toContain("not proof of a leak");
	});

	it("covers all seven checks with every field filled", async () => {
		const { call } = await connect();
		const r = await call("explain_checks", { check_ids: [...CHECK_IDS] });
		expect(r.structuredContent?.checks).toHaveLength(7);
		for (const c of Object.values(CHECKS)) {
			for (const field of [c.detects, c.severity_rule, c.advisor_overlap, c.why_it_matters, c.test_next]) {
				expect(field.trim().length).toBeGreaterThan(0);
			}
			expect(c.sql_id.startsWith(c.id)).toBe(true);
		}
	});

	it("returns a specific error naming the bad ids and the valid ones", async () => {
		const { call } = await connect();
		const r = await call("explain_checks", { check_ids: ["C08", "C05_wrong_name"] });
		expect(r.isError).toBe(true);
		expect(text(r)).toContain('"C08"');
		expect(text(r)).toContain('"C05_wrong_name"');
		expect(text(r)).toContain("C01, C02, C03, C04, C05, C06, C07");
	});

	it("rejects an empty list before the handler runs", async () => {
		const { call } = await connect();
		const r = await call("explain_checks", { check_ids: [] });
		expect(r.isError).toBe(true);
	});
});

describe("no promotion inside the tools (S5)", () => {
	// The source link to the public self-check repo is attribution, not promotion, so the author's
	// GitHub handle is allowed; mentions of the marketplace, prices or buying are not.
	const banned = /upwork|catalog offer|\$\s?\d|\bprice|\bhire\b|\bbuy\b|\bpaid\b|\bpurchase|\bservices?\b/i;

	it("no tool title, description or output mentions the paid offer", async () => {
		const { client, call } = await connect();
		const { tools } = await client.listTools();
		const surfaces = tools.flatMap((t) => [t.title ?? "", t.description ?? "", JSON.stringify(t.inputSchema)]);
		surfaces.push(JSON.stringify(await call("get_rls_self_check")));
		surfaces.push(JSON.stringify(await call("explain_checks", { check_ids: [...CHECK_IDS] })));
		surfaces.push(JSON.stringify(await call("explain_checks", { check_ids: ["C99"] })));
		for (const s of surfaces) expect(s).not.toMatch(banned);
	});
});

describe("routing", () => {
	it("serves a plain home page and 404 elsewhere", async () => {
		const home = await workerFetch("http://localhost/");
		expect(home.status).toBe(200);
		expect(await home.text()).toContain("/mcp");
		const other = await workerFetch("http://localhost/admin");
		expect(other.status).toBe(404);
	});
});
