import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import { DIGEST_FREQUENCY_KEY, type updateSettingsSchema } from "../schemas";
import type { z } from "zod";

type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;

/**
 * phase-1-foundation.md §4.10: most org settings are named columns on `Organization` (see the
 * organizations feature); this key/value table exists for the long tail. Phase 1 uses it for
 * exactly one real setting to prove the mechanism end-to-end, not as an empty abstraction.
 */
export async function getSettings(scopedDb: TenantScopedClient) {
  const row = await scopedDb.setting.findFirst({ where: { key: DIGEST_FREQUENCY_KEY } });
  return { digestFrequency: (row?.value as string | undefined) ?? "weekly" };
}

export async function updateSettings(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateSettingsInput,
) {
  await scopedDb.$transaction(async (tx) => {
    await tx.setting.upsert({
      where: { organizationId_key: { organizationId, key: DIGEST_FREQUENCY_KEY } },
      create: {
        organizationId,
        key: DIGEST_FREQUENCY_KEY,
        value: input.digestFrequency,
        updatedByUserId: actorUserId,
      },
      update: { value: input.digestFrequency, updatedByUserId: actorUserId },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "settings.updated",
      entityType: "Setting",
      entityId: DIGEST_FREQUENCY_KEY,
      after: { digestFrequency: input.digestFrequency },
    });
  });
}
