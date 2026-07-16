"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { NAV_ITEMS } from "./nav-items";
import type { PermissionKey } from "@/lib/permissions";

export function SidebarNav({
  permissions,
  onNavigate,
}: {
  permissions: PermissionKey[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const permissionSet = new Set(permissions);

  return (
    <nav className="flex flex-col gap-0.5">
      {NAV_ITEMS.filter((item) => !item.permission || permissionSet.has(item.permission)).map(
        (item) => {
          const Icon = item.icon;
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors",
                active
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {item.label}
            </Link>
          );
        },
      )}
    </nav>
  );
}
