# Privacy policy

Applies to the Supabase RLS self-check MCP server at
`https://supabase-rls-mcp.guille-mustafa.workers.dev/mcp`, operated by
Guillermo Mustafa (GitHub: [guillemustafa-ux](https://github.com/guillemustafa-ux)).
Last updated: 2026-12-22.

## What the server asks for

Nothing personal. There is no sign-in, no account and no API key.

- `get_rls_self_check` has no parameters.
- `explain_checks` has one parameter, a list of check ids such as `C05`. An
  entry that is not a check id returns an error, and any other field is
  ignored.

No tool has a parameter for a Supabase key, a database URL, a schema dump,
result rows, object names or policy text. You run the self-check SQL in your
own Supabase project. The only part of a result a tool takes is the check id
you ask about. The server's code stores nothing it receives; what Cloudflare
logs about each request is described below.

## What is recorded

The server is one Cloudflare Worker with no database, no key-value store and no
cookies. Its code writes no logs.

Cloudflare Workers Logs is enabled on the Worker. For each request it ingests,
Cloudflare records an invocation log with the request URL, the HTTP method, the
request headers and selected Cloudflare request properties. The headers can
include your IP address (for example in `cf-connecting-ip`) and your client's
user agent. Some MCP clients also send the method and the tool name as request
headers (`Mcp-Method`, `Mcp-Name`), so which tool was called can appear in the
log. Invocation logs do not include request bodies, so tool
arguments and results are not recorded.

Cloudflare keeps these logs for up to 7 days. The operator reads them in the
Cloudflare dashboard, and the Worker's configuration sets up no log export.
They are used to keep the server running and to count usage, and they are not
sold or shared.

Cloudflare processes requests as the hosting provider under its own privacy
policy: <https://www.cloudflare.com/privacypolicy/>.

## What is not done

No tracking, no advertising, no profiling and no use of your data to train
models. There are no analytics other than the logs above and Cloudflare's
aggregate Worker metrics (request counts, errors, CPU time).

## Questions and changes

Open an issue at
<https://github.com/guillemustafa-ux/supabase-rls-mcp/issues>. Changes to this
policy are made in this file, and its history is public.
