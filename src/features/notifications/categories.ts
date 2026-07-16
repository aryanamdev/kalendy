/** The togglable notification categories — phase-1-foundation.md §4.7. Every category defaults
 * to both channels on; a user's `NotificationPreference` row can turn either off per-category. */
export const NOTIFICATION_CATEGORIES = [
  { key: "member.invited", label: "Someone is invited to your organization" },
  { key: "member.joined", label: "A teammate joins" },
  { key: "member.removed", label: "A teammate is removed" },
  { key: "member.role_changed", label: "Your role changes" },
  { key: "ownership.transferred", label: "Ownership changes" },
  { key: "subscription.trial_ending", label: "Your trial is ending" },
  { key: "subscription.past_due", label: "A payment fails" },
  { key: "security.new_login_location", label: "Sign-in from a new location" },
  { key: "security.password_changed", label: "Your password changes" },
  { key: "security.account_locked", label: "Your account is locked" },
] as const;

export type NotificationCategoryKey = (typeof NOTIFICATION_CATEGORIES)[number]["key"];
