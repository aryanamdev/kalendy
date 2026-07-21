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
  Scissors,
  Box,
  IdCard,
  Tags,
  PackagePlus,
  Gift,
  Contact,
  CalendarCheck,
  ListPlus,
  ShoppingCart,
  Ticket,
  Warehouse,
  Megaphone,
  BarChart3,
  Inbox,
  Zap,
  KeyRound,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: typeof Users;
  permission?: PermissionKey;
}

export const NAV_ITEMS: NavItem[] = [
  {
    href: "/calendar",
    label: "Calendar",
    icon: CalendarDays,
    permission: "appointments:view",
  },
  {
    href: "/appointments",
    label: "Appointments",
    icon: CalendarCheck,
    permission: "appointments:view",
  },
  { href: "/pos", label: "Point of Sale", icon: ShoppingCart, permission: "orders:checkout" },
  { href: "/inventory", label: "Inventory", icon: Warehouse, permission: "inventory:view" },
  { href: "/marketing", label: "Marketing", icon: Megaphone, permission: "campaigns:view" },
  { href: "/analytics", label: "Analytics", icon: BarChart3, permission: "analytics:view" },
  { href: "/inbox", label: "Inbox", icon: Inbox, permission: "inbox:view" },
  { href: "/automation", label: "Automation", icon: Zap, permission: "automation:view" },
  { href: "/waitlist", label: "Waitlist", icon: ListPlus, permission: "waitlist:view" },
  { href: "/customers", label: "Customers", icon: Contact, permission: "customers:view" },
  { href: "/team", label: "Team", icon: Users, permission: "members:view" },
  { href: "/staff", label: "Staff", icon: Users2, permission: "staff:view" },
  { href: "/scheduling", label: "Scheduling", icon: CalendarDays, permission: "scheduling:view" },
  { href: "/leave", label: "Leave", icon: CalendarClock, permission: "leave:request" },
  { href: "/attendance", label: "Attendance", icon: Clock, permission: "attendance:clock_self" },
  { href: "/services", label: "Services", icon: Scissors, permission: "services:view" },
  { href: "/packages", label: "Packages", icon: Box, permission: "packages:view" },
  { href: "/memberships", label: "Memberships", icon: IdCard, permission: "memberships:view" },
  { href: "/locations", label: "Locations", icon: MapPin, permission: "locations:view" },
  { href: "/roles", label: "Roles", icon: ShieldCheck, permission: "roles:view" },
  { href: "/settings/billing", label: "Billing", icon: CreditCard, permission: "billing:view" },
  { href: "/settings/tax", label: "Tax", icon: Percent, permission: "tax:view" },
  { href: "/settings/skills", label: "Skills", icon: Sparkles, permission: "skills:view" },
  {
    href: "/settings/categories",
    label: "Categories",
    icon: Tags,
    permission: "categories:view",
  },
  { href: "/settings/addons", label: "Add-ons", icon: PackagePlus, permission: "addons:view" },
  { href: "/settings/gift-cards", label: "Gift Cards", icon: Gift, permission: "gift_cards:view" },
  { href: "/settings/coupons", label: "Coupons", icon: Ticket, permission: "coupons:view" },
  {
    href: "/settings/developer",
    label: "Developer",
    icon: KeyRound,
    permission: "platform:view",
  },
  {
    href: "/settings/audit-log",
    label: "Audit Log",
    icon: ScrollText,
    permission: "audit_logs:view",
  },
  { href: "/settings", label: "Settings", icon: Settings, permission: "settings:view" },
];

export const HOME_ITEM: NavItem = { href: "/team", label: "Overview", icon: LayoutGrid };
