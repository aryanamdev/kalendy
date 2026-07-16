"use client";

import { useState } from "react";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SidebarNav } from "./sidebar-nav";
import { OrgSwitcher } from "./org-switcher";
import { NotificationBell } from "./notification-bell";
import { UserMenu } from "./user-menu";
import type { PermissionKey } from "@/lib/permissions";

export function AppShell({
  organization,
  user,
  permissions,
  children,
}: {
  organization: { id: string; name: string };
  user: { name: string; email: string };
  permissions: PermissionKey[];
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen">
      <aside className="bg-sidebar border-sidebar-border hidden w-60 shrink-0 flex-col gap-4 border-r p-3 md:flex">
        <OrgSwitcher currentName={organization.name} currentId={organization.id} />
        <SidebarNav permissions={permissions} />
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-64 p-3">
          <SheetHeader className="p-0">
            <SheetTitle>Appointment OS</SheetTitle>
          </SheetHeader>
          <OrgSwitcher currentName={organization.name} currentId={organization.id} />
          <SidebarNav permissions={permissions} onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="bg-background/80 sticky top-0 z-40 flex h-12 items-center justify-between border-b px-3 backdrop-blur-sm md:justify-end">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="size-4" />
            <span className="sr-only">Open menu</span>
          </Button>
          <div className="flex items-center gap-1">
            <NotificationBell />
            <UserMenu name={user.name} email={user.email} />
          </div>
        </header>
        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
