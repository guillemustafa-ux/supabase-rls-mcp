// Smoke test against a deployed endpoint, through the real MCP client:
//   node scripts/smoke-live.mjs https://<worker>.workers.dev
// Exits 1 if any check fails.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const base = (process.argv[2] || "").replace(/\/+$/, "");
if (!/^https:\/\/[^/]+$/.test(base)) {
	console.error("Usage: node scripts/smoke-live.mjs https://<worker>.workers.dev");
	process.exit(2);
}

const pinned = readFileSync(new URL("../src/self-check-sql.ts", import.meta.url), "utf8").match(
	/sha256: "([0-9a-f]{64})"/,
)?.[1];
if (!pinned) {
	console.error("Could not read the pinned sha256 from src/self-check-sql.ts");
	process.exit(2);
}

let failures = 0;
function check(name, passed, detail = "") {
	console.log(`${passed ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
	if (!passed) failures++;
}
const text = (r) => r.content.map((c) => c.text ?? "").join("\n");

const home = await fetch(`${base}/`);
check("GET / answers 200 with plain text", home.status === 200 && (home.headers.get("content-type") ?? "").startsWith("text/plain"), `status ${home.status}`);

const missing = await fetch(`${base}/nope`);
check("unknown path answers 404", missing.status === 404, `status ${missing.status}`);

const client = new Client({ name: "smoke-live", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));

const { tools } = await client.listTools();
const names = tools.map((t) => t.name).sort();
check("exactly the two expected tools", names.join(",") === "explain_checks,get_rls_self_check", names.join(","));
check("every tool is read-only", tools.every((t) => t.annotations?.readOnlyHint === true));
check("every tool has annotations.title", tools.every((t) => typeof t.annotations?.title === "string" && t.annotations.title.length > 0));

const sqlResult = await client.callTool({ name: "get_rls_self_check", arguments: {} });
const sqlText = text(sqlResult);
const marker = "\nSQL:\n";
const sql = sqlText.includes(marker) ? sqlText.slice(sqlText.indexOf(marker) + marker.length) : "";
const served = createHash("sha256").update(sql, "utf8").digest("hex");
check("get_rls_self_check succeeds", !sqlResult.isError);
check("served SQL hashes to the pinned sha256", served === pinned, served);
check("the SQL is served once, not also in structuredContent", sqlResult.structuredContent?.sql === undefined && sqlText.split(sql).length === 2);
check("declared sha256 matches the pinned one", sqlResult.structuredContent?.source?.sha256 === pinned);

const explained = await client.callTool({ name: "explain_checks", arguments: { check_ids: ["c01", "C07"] } });
check("explain_checks normalizes ids and explains them", !explained.isError && /C01/.test(text(explained)) && /C07/.test(text(explained)));

const unknown = await client.callTool({ name: "explain_checks", arguments: { check_ids: ["C08"] } });
check("explain_checks rejects an unknown id by name", unknown.isError === true && /C08/.test(text(unknown)));

await client.close();
console.log(failures === 0 ? `All checks passed against ${base}` : `${failures} check(s) failed against ${base}`);
process.exit(failures === 0 ? 0 : 1);
