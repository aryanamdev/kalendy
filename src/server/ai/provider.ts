export interface GenerateParams {
  system: string;
  prompt: string;
  maxTokens?: number;
}

/**
 * Same shape as EmailProvider/MessageProvider (phase-10-marketing.md §0): one real interface,
 * a graceful "not configured" path when there's no API key — never a mocked response pretending
 * to be a real generation.
 */
export interface AiProvider {
  generate(params: GenerateParams): Promise<string>;
}
