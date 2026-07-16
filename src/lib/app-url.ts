/** Base URL for links sent in emails (verification, password reset, invites). */
export function getAppUrl(): string {
  return process.env["AUTH_URL"] ?? "http://localhost:3000";
}
