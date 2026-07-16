import { withOrgContext } from "@/server/db/org-context";
import { rolloutBucket } from "@/lib/crypto";
import { FEATURE_KEYS, type FeatureKey } from "@/lib/features";

/**
 * ARCHITECTURE.md §11, phase-1-foundation.md §4.5. Resolution order, first match wins:
 * 1. `OrganizationFeatureOverride` — explicit per-org override, always wins.
 * 2. The org's plan `entitlements` array — a consequence of what they're paying for.
 * 3. `FeatureFlag.isEnabledGlobally` — an operational kill-switch/global-on toggle.
 * 4. Deterministic rollout bucket — stable per org, doesn't flicker as a rollout ramps.
 * 5. `false`.
 *
 * One function, called from both `permissionProcedure`-style gates (server) and
 * `features.getEffective` (UI) — see the module docstring in ARCHITECTURE.md §11.
 */
export async function hasFeature(organizationId: string, featureKey: FeatureKey): Promise<boolean> {
  // FeatureFlag itself isn't tenant-scoped, but its `overrides` relation and `Subscription` both
  // sit behind strict RLS (ARCHITECTURE.md §2) — every read here has to run inside this org's
  // session context or it silently sees zero rows, the same failure mode as orgProcedure's
  // membership lookup (see src/server/api/trpc.ts).
  const { flag, subscription } = await withOrgContext(organizationId, async (scopedDb) => {
    const flag = await scopedDb.featureFlag.findUnique({
      where: { key: featureKey },
      include: { overrides: { where: { organizationId } } },
    });
    const subscription = await scopedDb.subscription.findFirst({
      include: { plan: true },
    });
    return { flag, subscription };
  });

  const override = flag?.overrides[0];
  if (override) return override.isEnabled;

  const entitlements = (subscription?.plan.entitlements ?? []) as string[];
  if (entitlements.includes(featureKey)) return true;

  if (!flag) return false;
  if (flag.isEnabledGlobally) return true;
  if (flag.rolloutPercentage > 0) {
    return rolloutBucket(organizationId, featureKey) < flag.rolloutPercentage;
  }
  return false;
}

export async function getEffectiveFeatures(
  organizationId: string,
): Promise<Record<FeatureKey, boolean>> {
  const entries = await Promise.all(
    FEATURE_KEYS.map(async (key) => [key, await hasFeature(organizationId, key)] as const),
  );
  return Object.fromEntries(entries) as Record<FeatureKey, boolean>;
}
