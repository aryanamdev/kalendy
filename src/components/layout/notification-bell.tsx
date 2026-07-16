"use client";

import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/trpc/client";

export function NotificationBell() {
  const utils = api.useUtils();
  const unread = api.notifications.unreadCount.useQuery(undefined, { refetchInterval: 30_000 });
  const list = api.notifications.list.useQuery({ limit: 6 });
  const markAllRead = api.notifications.markAllRead.useMutation({
    onSuccess: () => utils.notifications.invalidate(),
  });

  const count = unread.data ?? 0;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="relative" />}>
        <Bell className="size-4" />
        {count > 0 && (
          <Badge className="absolute -top-1 -right-1 h-4 min-w-4 justify-center px-1 text-[10px]">
            {count > 9 ? "9+" : count}
          </Badge>
        )}
        <span className="sr-only">Notifications</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-80" align="end">
        <div className="flex items-center justify-between px-1.5 py-1">
          <DropdownMenuLabel className="p-0">Notifications</DropdownMenuLabel>
          {count > 0 && (
            <button
              onClick={() => markAllRead.mutate()}
              className="text-primary text-xs hover:underline"
            >
              Mark all read
            </button>
          )}
        </div>
        <DropdownMenuSeparator />
        {list.data?.rows.length === 0 && (
          <p className="text-muted-foreground px-1.5 py-6 text-center text-sm">
            You&apos;re all caught up
          </p>
        )}
        {list.data?.rows.map((n) => (
          <DropdownMenuItem key={n.id} className="flex-col items-start gap-0.5">
            <span className="font-medium">{n.title}</span>
            <span className="text-muted-foreground line-clamp-2 text-xs">{n.body}</span>
            <span className="text-muted-foreground text-[11px]">
              {formatDistanceToNow(n.createdAt, { addSuffix: true })}
            </span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/notifications" />}>View all</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
