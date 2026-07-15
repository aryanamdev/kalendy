/**
 * The feature/entitlement registry — see docs/ARCHITECTURE.md §11. Distinct from
 * src/lib/permissions.ts: permissions answer "is this member allowed to do X within their
 * organization," feature keys answer "does this organization's plan (or a rollout flag) include
 * X at all." `hasFeature()` in src/server/features.ts is the only place these are resolved.
 */

export const FEATURE_KEYS = ["custom_roles", "audit_log_export", "priority_support"] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];
