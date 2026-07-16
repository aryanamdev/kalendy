export interface PlanLimits {
  maxStaff: number;
  maxLocations: number;
}

/**
 * phase-1-foundation.md §4.4: a plan change is blocked if the target plan's `maxStaff` is below
 * the organization's current active member count — checked against real `OrganizationMember`
 * rows, never a cached count. Pure function so the boundary condition is unit-testable.
 */
export function planChangeBlockedReason(
  activeMemberCount: number,
  targetLimits: PlanLimits,
): string | null {
  if (activeMemberCount > targetLimits.maxStaff) {
    const excess = activeMemberCount - targetLimits.maxStaff;
    return `This plan allows up to ${targetLimits.maxStaff} staff. Remove ${excess} member${excess === 1 ? "" : "s"} before switching.`;
  }
  return null;
}
