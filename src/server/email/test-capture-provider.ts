import { appendFileSync } from "node:fs";
import type { EmailProvider, SendEmailParams } from "./provider";

/**
 * Test-only mailbox — ARCHITECTURE.md §15: e2e specs verify email-gated flows (verify-email,
 * invite accept) "via a test-only mailbox capture, not a real inbox." Active only when
 * `EMAIL_TEST_CAPTURE_FILE` is set (see playwright.config.ts's `webServer.env`); every send is
 * appended as one JSON line the e2e spec parses directly. Never selected in normal dev/prod —
 * see server/email/index.ts's provider selection.
 */
export class TestMailboxProvider implements EmailProvider {
  constructor(private readonly filePath: string) {}

  async send(params: SendEmailParams): Promise<void> {
    appendFileSync(this.filePath, `${JSON.stringify(params)}\n`, "utf8");
  }
}
