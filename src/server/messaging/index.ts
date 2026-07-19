import type { MessageProvider } from "./provider";
import { ConsoleMessageProvider } from "./console-provider";

export const messageProvider: MessageProvider = new ConsoleMessageProvider();

export type { MessageProvider, SendMessageParams } from "./provider";
