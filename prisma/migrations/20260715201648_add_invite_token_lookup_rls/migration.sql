-- Accepting an invite starts from a bearer token, not an org membership — the caller can't know
-- which organization a token belongs to until they've looked it up, so this can't be answered
-- from inside any single `app.current_org_id` RLS context either (same class of problem as
-- membership self-lookup, see the previous migration). This adds a second, SELECT-only
-- permissive policy to "OrganizationInvite": a row is visible when its own `tokenHash` matches
-- the `app.lookup_token_hash` GUC (set by src/server/db/org-context.ts's
-- `withInviteTokenLookupContext`). Because the match is against that row's own token, this can
-- only ever reveal the one invite the caller already holds an unguessable token for — it does
-- not allow enumerating an organization's invites. Writes remain gated by the strict, per-org
-- "tenant_isolation" policy alone.
CREATE POLICY invite_token_lookup ON "OrganizationInvite"
  FOR SELECT
  USING ("tokenHash" = NULLIF(current_setting('app.lookup_token_hash', true), ''));
