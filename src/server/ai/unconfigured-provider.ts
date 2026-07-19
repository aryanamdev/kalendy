import { TRPCError } from "@trpc/server";
import type { AiProvider } from "./provider";

/** No ANTHROPIC_API_KEY set — fails clearly instead of returning a fabricated response. */
export class UnconfiguredAiProvider implements AiProvider {
  async generate(): Promise<string> {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "AI isn't configured for this environment.",
    });
  }
}
