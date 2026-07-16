export interface SendEmailParams {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/**
 * Transactional email — ARCHITECTURE.md §9. One real interface, two implementations: Resend in
 * any environment with an API key, and a console-logging fallback everywhere else so local
 * development works without one (this reflects the sending "wire credentials later" call — it's
 * a real, honest fallback that logs instead of pretending to deliver, not a mocked network call).
 */
export interface EmailProvider {
  send(params: SendEmailParams): Promise<void>;
}
