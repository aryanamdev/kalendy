import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as pushService from "../service";

async function createUser(email: string) {
  const { user } = await authService.registerUser(
    { name: "Owner", email, password: "correct-horse-battery-93!" },
    freshMeta(),
  );
  return user;
}

describe("push service (phase 15)", () => {
  beforeEach(async () => {
    await db.pushSubscription.deleteMany({});
    await db.session.deleteMany({});
    await db.emailVerificationToken.deleteMany({});
    await db.user.deleteMany({});
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("subscribes, reports subscribed, then unsubscribes", async () => {
    const user = await createUser("push1@test.local");
    await pushService.subscribe(user.id, {
      endpoint: "https://push.example.com/abc",
      keys: { p256dh: "p256dh-key", auth: "auth-key" },
    });
    expect(await pushService.isSubscribed(user.id, "https://push.example.com/abc")).toBe(true);

    await pushService.unsubscribe(user.id, { endpoint: "https://push.example.com/abc" });
    expect(await pushService.isSubscribed(user.id, "https://push.example.com/abc")).toBe(false);
  });

  it("re-subscribing the same endpoint updates it instead of creating a duplicate", async () => {
    const user = await createUser("push2@test.local");
    const endpoint = "https://push.example.com/xyz";
    await pushService.subscribe(user.id, { endpoint, keys: { p256dh: "old", auth: "old" } });
    await pushService.subscribe(user.id, { endpoint, keys: { p256dh: "new", auth: "new" } });

    const rows = await db.pushSubscription.findMany({ where: { endpoint } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.p256dh).toBe("new");
  });

  it("unsubscribe only removes the calling user's own subscription", async () => {
    const owner = await createUser("push3@test.local");
    const other = await createUser("push4@test.local");
    const endpoint = "https://push.example.com/shared-attempt";
    await pushService.subscribe(owner.id, { endpoint, keys: { p256dh: "p", auth: "a" } });

    await pushService.unsubscribe(other.id, { endpoint });
    expect(await pushService.isSubscribed(owner.id, endpoint)).toBe(true);
  });
});
