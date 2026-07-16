import type { EmailProvider } from "./provider";
import { ResendEmailProvider } from "./resend-provider";
import { ConsoleEmailProvider } from "./console-provider";
import { TestMailboxProvider } from "./test-capture-provider";

const apiKey = process.env["RESEND_API_KEY"];
const from = process.env["EMAIL_FROM"] ?? "Appointment OS <onboarding@resend.dev>";
const testCaptureFile = process.env["EMAIL_TEST_CAPTURE_FILE"];

export const emailProvider: EmailProvider = testCaptureFile
  ? new TestMailboxProvider(testCaptureFile)
  : apiKey
    ? new ResendEmailProvider(apiKey, from)
    : new ConsoleEmailProvider();

export type { EmailProvider, SendEmailParams } from "./provider";
