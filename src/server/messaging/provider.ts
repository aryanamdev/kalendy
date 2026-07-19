export interface SendMessageParams {
  to: string;
  channel: "SMS" | "WHATSAPP";
  body: string;
}

/**
 * SMS/WhatsApp — same shape as src/server/email/provider.ts: one real interface, a console
 * fallback when no provider is configured. This app has no Twilio/WhatsApp Business API
 * credentials, so the only implementation today is the console one; a real provider slots in
 * later without touching call sites, exactly like ResendEmailProvider did for email.
 */
export interface MessageProvider {
  send(params: SendMessageParams): Promise<void>;
}
