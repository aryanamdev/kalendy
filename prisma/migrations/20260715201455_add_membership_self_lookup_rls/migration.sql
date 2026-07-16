-- A user's own list of organization memberships spans every org they belong to by definition —
-- it can never be answered from inside one org's `app.current_org_id` RLS context. This adds a
-- second, SELECT-only permissive policy to "OrganizationMember": a row is also visible when
-- `userId` matches the `app.current_user_id` GUC (set by src/server/db/org-context.ts's
-- `withUserContext`), in addition to the existing strict per-org policy from the init migration.
-- Postgres OR-combines permissive policies for the same command, so this only ever *adds*
-- visibility for SELECT — every write (INSERT/UPDATE/DELETE) is still gated by the original
-- strict, per-org "tenant_isolation" policy alone.
CREATE POLICY self_membership_lookup ON "OrganizationMember"
  FOR SELECT
  USING ("userId" = NULLIF(current_setting('app.current_user_id', true), ''));
