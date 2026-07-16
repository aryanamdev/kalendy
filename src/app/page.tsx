import { redirect } from "next/navigation";
import { createServerCaller } from "@/server/api/caller";

export default async function RootPage() {
  const caller = await createServerCaller();

  const me = await caller.auth.me().catch(() => null);
  if (!me) redirect("/login");

  redirect(me.activeOrganizationId ? "/team" : "/onboarding");
}
