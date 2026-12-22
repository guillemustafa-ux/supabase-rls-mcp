# Supabase RLS self-check MCP

A free, read-only MCP server that gives Claude (or any MCP client) the
[Supabase RLS self-check](https://github.com/guillemustafa-ux/supabase-rls-proof/tree/main/self-check)
SQL for you to run in your own project, and explains each check.

The self-check is one `SELECT` over the Postgres system catalog. It lists the
Row Level Security shapes most often behind real Supabase data leaks (checks
C01 to C07), including several that Supabase's Security Advisor does not flag.

**Status: live** at `https://supabase-rls-mcp.guille-mustafa.workers.dev/mcp`.
The directory listings come next.

## What it does, and what it never does

- **Two tools, both read-only:**
  - `get_rls_self_check` returns the published SQL, pinned to a commit and a
    SHA-256, with instructions to run it in your own project.
  - `explain_checks` takes check ids (`C05`, or the full
    `C05_update_check_skips_columns` the SQL returns) and explains each one:
    what it detects, how severity is set, whether the Security Advisor already
    flags it, why it matters, a behavioural test that confirms or rules it out,
    and its limits.
- **No sign-in, no keys, no project data.** The server never asks for a
  Supabase key, a database URL or a schema dump, and no tool has a parameter
  for result rows, object names or policy text. You run the SQL in your own SQL
  Editor (or through the official Supabase MCP server, ideally with
  `read_only=true`), and the only part of the result a tool takes is the check
  ids you ask about.
- **Stateless.** One Cloudflare Worker with no storage. Cloudflare Workers Logs
  keeps each request's URL, method and headers (not its body, so not your tool
  arguments) for up to 7 days. Details in [PRIVACY.md](PRIVACY.md).

## How to read the result

From the self-check README, and repeated by the tools:

- **A finding is a shape check, not proof of a leak.** Another policy, a grant
  or your app code may close it. Test it with real signed-in users.
- **An empty result is not a pass.** It means none of the seven shapes was
  found, not that your tenants are isolated.

## Connect it

Add this URL as a remote MCP server (Streamable HTTP, no authentication):

```
https://supabase-rls-mcp.guille-mustafa.workers.dev/mcp
```

In claude.ai: open your connectors, choose Add > Add custom connector, paste the
URL and keep the sign-in method it detects ("No sign-in"). Then, in a chat with
the connector on, ask Claude for the Supabase RLS self-check.

Example prompts:

- "Give me the Supabase RLS self-check and tell me how to run it in my project."
- "I ran the self-check and got C05 and C06. Explain both and how to test them."
- "What does C02 detect, and does Supabase's Security Advisor already flag it?"

If the tools do not appear, check that the URL ends in `/mcp` and that the
connector is turned on for the chat. Opening the URL in a browser returns
`Method not allowed`, which is expected: MCP clients send POST requests.

## Develop

```
npm install
npm test             # 11 tests: tool surface, pinned SQL, explanations, no promotion in tools
npm run type-check
npm run check-sql    # compares src/self-check-sql.ts with the source repo at the pinned commit
npm run dev          # local Worker on http://localhost:8787/mcp
node scripts/smoke-live.mjs https://<worker-host>   # checks a deployed endpoint through a real MCP client
```

`npm run sync-sql` regenerates `src/self-check-sql.ts` from a sibling checkout
of `supabase-rls-proof` (or the path in `SELF_CHECK_REPO`), reading the file
with `git show <commit>:<path>` so line endings never change the hash.

## Limits

- It inherits every limit of the self-check: heuristics, only the schemas you
  list, no Storage policies, no view of app code or Edge Functions. See the
  [self-check README](https://github.com/guillemustafa-ux/supabase-rls-proof/blob/main/self-check/README.md#limits).
- The "Test it" lines are suggestions for a behavioural test, not a test
  suite. The suite that actually proves tenant isolation is in
  [supabase-rls-proof](https://github.com/guillemustafa-ux/supabase-rls-proof).

## Support, security and privacy

- **Support:** open an issue in
  [this repository](https://github.com/guillemustafa-ux/supabase-rls-mcp/issues).
- **Security:** report privately as described in [SECURITY.md](SECURITY.md).
- **Privacy:** what is and is not recorded is in [PRIVACY.md](PRIVACY.md).

## Want the isolation proven, not just the shapes listed?

The behavioural tenant-isolation test (real signed-in users, PASS or HOLD
verdict, fixes as an SQL file) is a fixed-price service on Upwork:
[Tenant isolation test of your Supabase RLS](https://www.upwork.com/services/product/development-it-a-tenant-isolation-test-of-your-supabase-rls-with-a-pass-or-hold-verdict-2131957839988033336).
The connector itself never mentions it.

## About

Built by Guillermo Mustafa with Claude Code. MIT license.
