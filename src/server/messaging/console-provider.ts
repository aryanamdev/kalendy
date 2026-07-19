import type { MessageProvider, SendMessageParams } from "./provider";

/** No SMS/WhatsApp provider is configured in this environment — logs instead of sending. */
export class ConsoleMessageProvider implements MessageProvider {
  async send(params: SendMessageParams): Promise<void> {
    console.log(
      [
        `\n──────── ${params.channel} (no provider configured — logging instead of sending) ────────`,
        `To:   ${params.to}`,
        "",
        params.body,
        "───────────────────────────────────────────────────────────────────────────\n",
      ].join("\n"),
    );
  }
}
