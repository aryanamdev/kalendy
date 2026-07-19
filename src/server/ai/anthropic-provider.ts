import Anthropic from "@anthropic-ai/sdk";
import type { AiProvider, GenerateParams } from "./provider";

export class AnthropicAiProvider implements AiProvider {
  private client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey });
  }

  async generate(params: GenerateParams): Promise<string> {
    const message = await this.client.messages.create({
      model: "claude-sonnet-5",
      max_tokens: params.maxTokens ?? 1024,
      system: params.system,
      messages: [{ role: "user", content: params.prompt }],
    });
    const textBlock = message.content.find((block) => block.type === "text");
    return textBlock?.text ?? "";
  }
}
