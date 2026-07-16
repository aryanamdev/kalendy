import type { PermissionKey } from "@/lib/permissions";
import {
  Users,
  ShieldCheck,
  CreditCard,
  ScrollText,
  Settings,
  LayoutGrid,
  MapPin,
  Percent,
  Users2,
  CalendarDays,
  CalendarClock,
  Clock,
  Sparkles,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: typeof Users;
  permission?: PermissionKey;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/team", label: "Team", icon: Users, permission: "members:view" },
  { href: "/staff", label: "Staff", icon: Users2, permission: "staff:view" },
  { href: "/scheduling", label: "Scheduling", icon: CalendarDays, permission: "scheduling:view" },
  { href: "/leave", label: "Leave", icon: CalendarClock, permission: "leave:request" },
  { href: "/attendance", label: "Attendance", icon: Clock, permission: "attendance:clock_self" },
  { href: "/locations", label: "Locations", icon: MapPin, permission: "locations:view" },
  { href: "/roles", label: "Roles", icon: ShieldCheck, permission: "roles:view" },
  { href: "/settings/billing", label: "Billing", icon: CreditCard, permission: "billing:view" },
  { href: "/settings/tax", label: "Tax", icon: Percent, permission: "tax:view" },
  { href: "/settings/skills", label: "Skills", icon: Sparkles, permission: "skills:view" },
  {
    href: "/settings/audit-log",
    label: "Audit Log",
    icon: ScrollText,
    permission: "audit_logs:view",
  },
  { href: "/settings", label: "Settings", icon: Settings, permission: "settings:view" },
];

export const HOME_ITEM: NavItem = { href: "/team", label: "Overview", icon: LayoutGrid };
