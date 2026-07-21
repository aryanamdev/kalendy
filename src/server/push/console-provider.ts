import type { PushProvider, SendPushParams } from "./provider";

/** Local-dev fallback used when VAPID keys aren't set — logs instead of sending. */
export class ConsolePushProvider implements PushProvider {
  async send(params: SendPushParams): Promise<void> {
    console.log(
      [
        "\n──────── Push (no VAPID keys set — logging instead of sending) ────────",
        `To endpoint: ${params.subscription.endpoint}`,
        `Title:       ${params.title}`,
        `Body:        ${params.body}`,
        "──────────────────────────────────────────────────────────────────────\n",
      ].join("\n"),
    );
  }
}
