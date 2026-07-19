"use client";

import { formatDistanceToNow } from "date-fns";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { cn } from "@/lib/utils";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

export default function NotificationsPage() {
  const utils = api.useUtils();
  const list = api.notifications.list.useQuery({ limit: 30 });
  const preferences = api.notifications.getPreferences.useQuery();
  const markRead = api.notifications.markRead.useMutation({
    onSuccess: () => utils.notifications.invalidate(),
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const markAllRead = api.notifications.markAllRead.useMutation({
    onSuccess: () => utils.notifications.invalidate(),
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const updatePreference = api.notifications.updatePreferences.useMutation({
    onSuccess: () => utils.notifications.getPreferences.invalidate(),
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Notifications"
        action={
          <Button variant="outline" onClick={() => markAllRead.mutate()}>
            Mark all read
          </Button>
        }
      />

      {list.isLoading ? (
        <div className="flex flex-col gap-2">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : list.data?.rows.length === 0 ? (
        <EmptyState icon={Bell} title="You're all caught up" />
      ) : (
        <ul className="flex flex-col gap-1">
          {list.data?.rows.map((n) => (
            <li
              key={n.id}
              className={cn(
                "flex flex-col gap-0.5 rounded-lg border p-3",
                !n.readAt && "bg-primary/5 border-primary/20",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{n.title}</span>
                {!n.readAt && (
                  <button
                    className="text-primary shrink-0 text-xs hover:underline"
                    onClick={() => markRead.mutate({ notificationId: n.id })}
                  >
                    Mark read
                  </button>
                )}
              </div>
              <p className="text-muted-foreground text-sm">{n.body}</p>
              <span className="text-muted-foreground text-xs">
                {formatDistanceToNow(n.createdAt, { addSuffix: true })}
              </span>
            </li>
          ))}
        </ul>
      )}

      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle>Preferences</CardTitle>
          <CardDescription>Choose how you want to hear about each type of event.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {preferences.data?.map((pref) => (
            <div key={pref.category} className="flex items-center justify-between gap-4">
              <span className="text-sm">{pref.label}</span>
              <div className="flex items-center gap-4">
                <label className="text-muted-foreground flex items-center gap-1.5 text-xs">
                  In-app
                  <Switch
                    size="sm"
                    checked={pref.inAppEnabled}
                    onCheckedChange={(checked) =>
                      updatePreference.mutate({
                        category: pref.category,
                        inAppEnabled: checked,
                        emailEnabled: pref.emailEnabled,
                      })
                    }
                  />
                </label>
                <label className="text-muted-foreground flex items-center gap-1.5 text-xs">
                  Email
                  <Switch
                    size="sm"
                    checked={pref.emailEnabled}
                    onCheckedChange={(checked) =>
                      updatePreference.mutate({
                        category: pref.category,
                        inAppEnabled: pref.inAppEnabled,
                        emailEnabled: checked,
                      })
                    }
                  />
                </label>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
