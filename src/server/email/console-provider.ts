import type { EmailProvider, SendEmailParams } from "./provider";

/** Local-dev fallback used when RESEND_API_KEY isn't set — logs instead of sending. */
export class ConsoleEmailProvider implements EmailProvider {
  async send(params: SendEmailParams): Promise<void> {
    console.log(
      [
        "\n──────── Email (no RESEND_API_KEY set — logging instead of sending) ────────",
        `To:      ${params.to}`,
        `Subject: ${params.subject}`,
        "",
        params.text,
        "───────────────────────────────────────────────────────────────────────────\n",
      ].join("\n"),
    );
  }
}
