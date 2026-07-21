import { db } from "@/server/db/client";
import type { z } from "zod";
import type { subscribePushSchema, unsubscribePushSchema } from "../schemas";

type SubscribeInput = z.infer<typeof subscribePushSchema>;
type UnsubscribeInput = z.infer<typeof unsubscribePushSchema>;

export function getPublicKey() {
  return process.env["VAPID_PUBLIC_KEY"] ?? null;
}

export async function subscribe(userId: string, input: SubscribeInput) {
  await db.pushSubscription.upsert({
    where: { endpoint: input.endpoint },
    create: {
      userId,
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
    },
    update: { userId, p256dh: input.keys.p256dh, auth: input.keys.auth },
  });
}

export async function unsubscribe(userId: string, input: UnsubscribeInput) {
  await db.pushSubscription.deleteMany({ where: { userId, endpoint: input.endpoint } });
}

export async function isSubscribed(userId: string, endpoint: string) {
  const row = await db.pushSubscription.findFirst({ where: { userId, endpoint } });
  return !!row;
}
