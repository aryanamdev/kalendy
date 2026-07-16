import { readFileSync } from "node:fs";
import { EMAIL_TEST_CAPTURE_FILE } from "../../playwright.config";

interface CapturedEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/** Polls the test mailbox file (src/server/email/test-capture-provider.ts) for the most recent
 * email to `to`, and pulls the first URL out of its body — the pattern every e2e spec needs for
 * verify-email/invite links. Polls instead of reading once: the send happens asynchronously
 * relative to the UI action that triggered it. */
export async function waitForEmailLink(to: string, timeoutMs = 10_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const email = readLatestEmailTo(to);
    if (email) {
      const match = email.text.match(/https?:\/\/\S+/);
      if (match) return match[0];
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`No email with a link arrived for ${to} within ${timeoutMs}ms`);
}

function readLatestEmailTo(to: string): CapturedEmail | null {
  let raw: string;
  try {
    raw = readFileSync(EMAIL_TEST_CAPTURE_FILE, "utf8");
  } catch {
    return null;
  }
  const lines = raw.trim().split("\n").filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const email = JSON.parse(lines[i]!) as CapturedEmail;
    if (email.to === to) return email;
  }
  return null;
}
