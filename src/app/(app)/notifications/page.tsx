"use client";

import { useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { Bell, BellRing } from "lucide-react";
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

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const base64Safe = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64Safe);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

function PushSubscriptionCard() {
  const [supported, setSupported] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const publicKey = api.push.publicKey.useQuery();
  const subscribe = api.push.subscribe.useMutation();
  const unsubscribe = api.push.unsubscribe.useMutation();

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
    setSupported(true);
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setSubscribed(!!sub))
      .catch(() => {});
  }, []);

  if (!supported) return null;

  async function toggle() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      if (subscribed) {
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          await unsubscribe.mutateAsync({ endpoint: sub.endpoint });
          await sub.unsubscribe();
        }
        setSubscribed(false);
      } else {
        const key = publicKey.data?.publicKey ?? (await publicKey.refetch()).data?.publicKey;
        if (!key) {
          toast.error("Push isn't configured for this environment.");
          return;
        }
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          toast.error("Notification permission was denied.");
          return;
        }
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(key),
        });
        const json = sub.toJSON();
        await subscribe.mutateAsync({
          endpoint: sub.endpoint,
          keys: { p256dh: json.keys!.p256dh!, auth: json.keys!.auth! },
        });
        setSubscribed(true);
      }
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="max-w-lg">
      <CardHeader>
        <CardTitle>Push notifications</CardTitle>
        <CardDescription>Get notified on this device, even when the tab is closed.</CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="outline" disabled={busy} onClick={toggle}>
          <BellRing className="size-3.5" />
          {subscribed ? "Disable on this device" : "Enable on this device"}
        </Button>
      </CardContent>
    </Card>
  );
}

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
                        pushEnabled: pref.pushEnabled,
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
                        pushEnabled: pref.pushEnabled,
                      })
                    }
                  />
                </label>
                <label className="text-muted-foreground flex items-center gap-1.5 text-xs">
                  Push
                  <Switch
                    size="sm"
                    checked={pref.pushEnabled}
                    onCheckedChange={(checked) =>
                      updatePreference.mutate({
                        category: pref.category,
                        inAppEnabled: pref.inAppEnabled,
                        emailEnabled: pref.emailEnabled,
                        pushEnabled: checked,
                      })
                    }
                  />
                </label>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <PushSubscriptionCard />
    </div>
  );
}
