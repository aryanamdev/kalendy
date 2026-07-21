import type { PushProvider } from "./provider";
import { WebPushProvider } from "./web-push-provider";
import { ConsolePushProvider } from "./console-provider";

const publicKey = process.env["VAPID_PUBLIC_KEY"];
const privateKey = process.env["VAPID_PRIVATE_KEY"];
const subject = process.env["VAPID_SUBJECT"] ?? "mailto:support@appointmentos.example";

export const pushProvider: PushProvider =
  publicKey && privateKey
    ? new WebPushProvider(publicKey, privateKey, subject)
    : new ConsolePushProvider();

export type { PushProvider, SendPushParams, PushSubscriptionTarget } from "./provider";
