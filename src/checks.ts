// What each check of the self-check means. The wording follows the self-check README
// (supabase-rls-proof/self-check/README.md, "The checks" and "Limits") at the pinned commit.

export const CHECK_IDS = ["C01", "C02", "C03", "C04", "C05", "C06", "C07"] as const;
export type CheckId = (typeof CHECK_IDS)[number];

export interface CheckInfo {
	id: CheckId;
	/** The full check_id value the SQL returns in its first column. */
	sql_id: string;
	detects: string;
	severity_rule: string;
	advisor_overlap: string;
	why_it_matters: string;
	/** A behavioural test that confirms or rules out the finding, run as real signed-in users. */
	test_next: string;
	limits: string[];
}

export const CHECKS: Record<CheckId, CheckInfo> = {
	C01: {
		id: "C01",
		sql_id: "C01_rls_disabled",
		detects: "A table in an exposed schema with Row Level Security disabled.",
		severity_rule: "high if anon or authenticated hold any grant on the table, otherwise info.",
		advisor_overlap:
			"yes: 0013_rls_disabled_in_public flags regular tables the API roles can SELECT, plus 0007_policy_exists_rls_disabled when the table has policies.",
		why_it_matters:
			"Without RLS, any role with a grant on the table reads or writes every row through the Data API, whatever the policies say.",
		test_next:
			"With the anon key and then with a signed-in user's token, request the table through the Data API and check whether rows of other users or tenants come back.",
		limits: ["Only the schemas listed in exposed_schemas are checked; objects owned by extensions are skipped."],
	},
	C02: {
		id: "C02",
		sql_id: "C02_user_metadata_in_policy",
		detects:
			"A policy that reads user_metadata or raw_user_meta_data, in its own expression or through a function it calls.",
		severity_rule: "high; info if the policy does not apply to anon, authenticated or public.",
		advisor_overlap:
			"partial: 0015_rls_references_user_metadata matches only auth.jwt() or request.jwt.claims followed by user_metadata in the policy text. Reading auth.users.raw_user_meta_data, or going through a helper function, is not flagged.",
		why_it_matters:
			"Users can edit their own user_metadata from the client, so a policy that trusts it (for example to pick an org or a role) lets a user grant themselves access.",
		test_next:
			"As a signed-in user, update your own user_metadata to another tenant's value (for example with supabase.auth.updateUser), get a fresh token, and check whether that tenant's rows become readable or writable.",
		limits: ["Detection is a text match on the policy and on the bodies of functions it calls."],
	},
	C03: {
		id: "C03",
		sql_id: "C03_view_without_security_invoker",
		detects: "A view in an exposed schema without security_invoker, so it runs with its owner's rights and skips RLS.",
		severity_rule: "high if the API roles can SELECT it, otherwise info.",
		advisor_overlap: "yes: 0010_security_definer_view flags views the API roles can SELECT.",
		why_it_matters:
			"The view reads the underlying tables as its owner, usually a role that bypasses RLS, so every caller can see every row the view selects.",
		test_next:
			"As a signed-in user of one tenant, select from the view through the Data API and check whether rows of other tenants come back.",
		limits: ["Needs Postgres 15 or later for security_invoker (every current Supabase project)."],
	},
	C04: {
		id: "C04",
		sql_id: "C04_security_definer_function",
		detects:
			"A SECURITY DEFINER function in an exposed schema that anon or authenticated can execute (trigger functions are skipped).",
		severity_rule:
			"high: returns rows or JSON and its body never mentions auth.uid(), auth.jwt(), auth.role() or request.jwt; medium: returns data, is VOLATILE or leaves search_path unpinned; info: returns one value with search_path pinned.",
		advisor_overlap:
			"yes: 0028_anon_security_definer_function_executable, 0029_authenticated_security_definer_function_executable, and 0011_function_search_path_mutable when search_path is not pinned. The Advisor gives them all the same level; the value here is the ranking.",
		why_it_matters:
			"The function runs with its owner's rights and skips RLS, so unless its body checks the caller, anyone allowed to call it gets what it returns.",
		test_next:
			"Call the function through the Data API (rpc) as anon and as a signed-in user of another tenant, and check what it returns or changes.",
		limits: [
			"\"Reads the caller\" is a text match on the function body: a body that mentions auth.uid() or auth.jwt() may still check them wrongly, and a body that leaves the check to a helper function is reported as if it had none.",
		],
	},
	C05: {
		id: "C05",
		sql_id: "C05_update_check_skips_columns",
		detects:
			"An UPDATE or ALL policy whose WITH CHECK does not mention a column its USING reads, so a row can be saved with a new value there (for example moved into another tenant).",
		severity_rule: "medium.",
		advisor_overlap:
			"partial: no lint compares USING with WITH CHECK; 0024_rls_policy_always_true flags the policy only when its WITH CHECK is a literal true or 1=1.",
		why_it_matters:
			"USING decides which rows a user may update; WITH CHECK decides what the row may look like after the update. If the tenant or owner column is only in USING, a user can rewrite it and hand the row to someone else.",
		test_next:
			"As a signed-in user, update one of your own rows and set its tenant or owner column to another tenant's value; the update should be refused.",
		limits: [
			"Columns are found by name in the policy text Postgres prints back, so a column name inside a string literal counts as mentioned.",
		],
	},
	C06: {
		id: "C06",
		sql_id: "C06_policy_using_allows_every_row",
		detects:
			"A permissive policy for anon, authenticated or public whose USING is always true or only checks that someone is signed in: true, 1 = 1, auth.uid() IS NOT NULL, auth.jwt() IS NOT NULL, auth.role() = 'authenticated'.",
		severity_rule:
			"high if the table has an owner or tenant-looking column (org_id, user_id, created_by, ...), otherwise medium; info when a RESTRICTIVE policy also applies.",
		advisor_overlap:
			"partial: 0024_rls_policy_always_true flags a literal true or 1=1 in USING on UPDATE, DELETE and ALL only, or in WITH CHECK, and only on regular tables. It skips SELECT policies on purpose and never matches sign-in-only checks.",
		why_it_matters:
			"Being signed in is not the same as owning the row: any account, including one anyone can create, gets every row the policy covers.",
		test_next:
			"Sign up a fresh user with no data, then read (and, for UPDATE or DELETE policies, try to change) another user's rows through the Data API.",
		limits: [
			"Only a fixed list of always-true expressions is recognised, not every way to write one.",
			"The owner or tenant column is guessed from its name.",
			"Any RESTRICTIVE policy for the same command downgrades the finding to info, even an MFA check or one for another role.",
		],
	},
	C07: {
		id: "C07",
		sql_id: "C07_insert_check_allows_any_row",
		detects:
			"A permissive INSERT or ALL policy for the API roles whose WITH CHECK accepts any row (same expressions as C06).",
		severity_rule: "same as C06.",
		advisor_overlap: "partial: 0024_rls_policy_always_true flags a literal true or 1=1, not sign-in-only checks.",
		why_it_matters:
			"Any signed-in user can insert rows with any owner or tenant value, for example rows that then show up in another tenant's data.",
		test_next:
			"As a signed-in user, insert a row whose owner or tenant column is set to another tenant's value; the insert should be refused.",
		limits: [
			"Only a fixed list of always-true expressions is recognised, not every way to write one.",
			"The owner or tenant column is guessed from its name.",
		],
	},
};

/** Accepts "C05", "c05" or the full check_id the SQL returns ("C05_update_check_skips_columns"). */
export function normalizeCheckId(raw: string): CheckId | null {
	const match = /^c0([1-7])(_[a-z_]+)?$/i.exec(raw.trim());
	if (!match) return null;
	const id = `C0${match[1]}` as CheckId;
	if (match[2] && `${id}${match[2]}`.toLowerCase() !== CHECKS[id].sql_id.toLowerCase()) return null;
	return id;
}

export const GENERAL_LIMITS = [
	"This is a shape check, not proof of a leak. A finding is a pattern worth testing with a real user token: another policy, a grant or the app code may close it.",
	"An empty result is not a pass either. It means none of the seven shapes was found, not that your data is isolated. Only behavioural tests, run as real signed-in users, show that.",
	"Policies on storage.objects (Storage buckets) are not checked.",
	"It cannot see app code, Edge Functions, service_role keys shipped to clients, or what your data actually contains.",
];
