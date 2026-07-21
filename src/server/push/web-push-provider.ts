import webpush from "web-push";
import type { PushProvider, SendPushParams } from "./provider";

export class WebPushProvider implements PushProvider {
  constructor(publicKey: string, privateKey: string, subject: string) {
    webpush.setVapidDetails(subject, publicKey, privateKey);
  }

  async send(params: SendPushParams): Promise<void> {
    await webpush.sendNotification(
      {
        endpoint: params.subscription.endpoint,
        keys: { p256dh: params.subscription.p256dh, auth: params.subscription.auth },
      },
      JSON.stringify({ title: params.title, body: params.body, linkUrl: params.linkUrl }),
    );
  }
}
