import { redirect } from "next/navigation";
import { createServerCaller } from "@/server/api/caller";
import { AppShell } from "@/components/layout/app-shell";
import type { PermissionKey } from "@/lib/permissions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const caller = await createServerCaller();

  const me = await caller.auth.me().catch(() => null);
  if (!me) redirect("/login");
  if (!me.activeOrganizationId) redirect("/onboarding");

  const organization = await caller.organizations.get();

  return (
    <AppShell
      organization={{ id: organization.id, name: organization.name }}
      user={{ name: me.name, email: me.email }}
      permissions={organization.permissions as PermissionKey[]}
    >
      {children}
    </AppShell>
  );
}
