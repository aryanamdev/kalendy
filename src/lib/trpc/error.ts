import { TRPCClientError } from "@trpc/client";

/** UI code switches on this string for display only — never on error codes for logic
 * (ARCHITECTURE.md §7 reserves that for `error.data.code`). */
export function getErrorMessage(
  error: unknown,
  fallback = "Something went wrong. Try again.",
): string {
  if (error instanceof TRPCClientError) return error.message || fallback;
  if (error instanceof Error) return error.message || fallback;
  return fallback;
}
