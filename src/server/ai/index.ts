import type { AiProvider } from "./provider";
import { AnthropicAiProvider } from "./anthropic-provider";
import { UnconfiguredAiProvider } from "./unconfigured-provider";

const apiKey = process.env["ANTHROPIC_API_KEY"];

export const aiProvider: AiProvider = apiKey
  ? new AnthropicAiProvider(apiKey)
  : new UnconfiguredAiProvider();

export type { AiProvider, GenerateParams } from "./provider";
