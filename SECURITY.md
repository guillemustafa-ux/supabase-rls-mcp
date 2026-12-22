# Security policy

Please report a vulnerability privately through GitHub:
[Report a vulnerability](https://github.com/guillemustafa-ux/supabase-rls-mcp/security/advisories/new)
(in the repository's security tab). Do not open a public issue for it.

Include what you found, how to reproduce it and the impact you expect. Reports
are acknowledged as soon as they are read, and the fix and its advisory are
published in this repository.

The Worker holds no secrets and stores nothing itself; the only records are
Cloudflare's request logs (see [PRIVACY.md](PRIVACY.md)). The most relevant
reports are about what the tools return, the pinned SQL and its hash, and the
Worker's handling of requests.
