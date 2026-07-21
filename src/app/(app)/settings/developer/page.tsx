"use client";

import { useState } from "react";
import { Plus, Trash2, Copy, KeyRound, Webhook as WebhookIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

type EventType =
  | "APPOINTMENT_CANCELLED"
  | "APPOINTMENT_COMPLETED"
  | "CUSTOMER_CREATED"
  | "ORDER_COMPLETED"
  | "LOW_STOCK";

const EVENT_LABEL: Record<EventType, string> = {
  APPOINTMENT_CANCELLED: "Appointment cancelled",
  APPOINTMENT_COMPLETED: "Appointment completed",
  CUSTOMER_CREATED: "New customer",
  ORDER_COMPLETED: "Sale completed",
  LOW_STOCK: "Product low on stock",
};
const ALL_EVENTS = Object.keys(EVENT_LABEL) as EventType[];

export default function DeveloperSettingsPage() {
  const org = api.organizations.get.useQuery();
  const canManage = org.data?.permissions.includes("platform:manage") ?? false;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Developer"
        description="API keys and webhooks for integrating with Appointment OS."
      />
      <Tabs defaultValue="keys">
        <TabsList>
          <TabsTrigger value="keys">API Keys</TabsTrigger>
          <TabsTrigger value="webhooks">Webhooks</TabsTrigger>
        </TabsList>
        <TabsContent value="keys" className="flex flex-col gap-4">
          <ApiKeysTab canManage={canManage} />
        </TabsContent>
        <TabsContent value="webhooks" className="flex flex-col gap-4">
          <WebhooksTab canManage={canManage} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ApiKeysTab({ canManage }: { canManage: boolean }) {
  const utils = api.useUtils();
  const keys = api.apiKeys.list.useQuery();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [revokeTarget, setRevokeTarget] = useState<string | null>(null);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);

  const create = api.apiKeys.create.useMutation({
    onSuccess: (created) => {
      utils.apiKeys.list.invalidate();
      setDialogOpen(false);
      setName("");
      setRevealedKey(created.rawKey);
    },
  });
  const revoke = api.apiKeys.revoke.useMutation({
    onSuccess: () => {
      utils.apiKeys.list.invalidate();
      setRevokeTarget(null);
    },
  });

  return (
    <>
      <div className="flex justify-end">
        {canManage && (
          <Button onClick={() => setDialogOpen(true)}>
            <Plus className="size-3.5" />
            New API key
          </Button>
        )}
      </div>

      {keys.isLoading ? (
        <Skeleton className="h-24 w-full max-w-2xl" />
      ) : keys.data?.length === 0 ? (
        <EmptyState
          icon={KeyRound}
          title="No API keys yet"
          action={
            canManage ? <Button onClick={() => setDialogOpen(true)}>New API key</Button> : undefined
          }
        />
      ) : (
        <div className="flex max-w-2xl flex-col gap-2">
          {keys.data?.map((key) => (
            <Card key={key.id}>
              <CardContent className="flex items-center justify-between gap-2 py-3">
                <div>
                  <p className="text-sm font-medium">{key.name}</p>
                  <p className="text-muted-foreground font-mono text-xs">{key.keyPrefix}…</p>
                  <p className="text-muted-foreground text-xs">
                    {key.lastUsedAt
                      ? `Last used ${new Date(key.lastUsedAt).toLocaleDateString()}`
                      : "Never used"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={key.revokedAt ? "secondary" : "outline"}>
                    {key.revokedAt ? "Revoked" : "Active"}
                  </Badge>
                  {canManage && !key.revokedAt && (
                    <Button variant="ghost" size="icon-sm" onClick={() => setRevokeTarget(key.id)}>
                      <Trash2 className="text-muted-foreground size-3.5" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>New API key</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ name });
            }}
          >
            <FormField id="key-name" label="Name">
              <Input
                id="key-name"
                placeholder="e.g. Zapier integration"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>
            {create.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Creating…" : "Create key"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!revealedKey} onOpenChange={(open) => !open && setRevealedKey(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Your new API key</DialogTitle>
            <DialogDescription>
              Copy this now — it won&apos;t be shown again. If you lose it, revoke it and create a
              new one.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2">
            <code className="bg-muted flex-1 overflow-x-auto rounded-md p-2 text-xs">
              {revealedKey}
            </code>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => {
                if (revealedKey) navigator.clipboard.writeText(revealedKey);
                toast.success("Copied.");
              }}
            >
              <Copy className="size-3.5" />
            </Button>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevealedKey(null)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!revokeTarget} onOpenChange={(open) => !open && setRevokeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke this API key?</AlertDialogTitle>
            <AlertDialogDescription>
              Any integration using it will immediately stop working.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={revoke.isPending}
              onClick={() => revokeTarget && revoke.mutate({ apiKeyId: revokeTarget })}
            >
              {revoke.isPending ? "Revoking…" : "Revoke"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function WebhooksTab({ canManage }: { canManage: boolean }) {
  const utils = api.useUtils();
  const webhooks = api.webhooks.list.useQuery();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [eventTypes, setEventTypes] = useState<EventType[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [deliveriesId, setDeliveriesId] = useState<string | null>(null);

  const deliveries = api.webhooks.listDeliveries.useQuery(
    { webhookEndpointId: deliveriesId! },
    { enabled: !!deliveriesId },
  );

  const create = api.webhooks.create.useMutation({
    onSuccess: (created) => {
      utils.webhooks.list.invalidate();
      setDialogOpen(false);
      setUrl("");
      setEventTypes([]);
      setRevealedSecret(created.secret);
    },
  });
  const toggle = api.webhooks.toggle.useMutation({
    onSuccess: () => utils.webhooks.list.invalidate(),
  });
  const del = api.webhooks.delete.useMutation({
    onSuccess: () => {
      utils.webhooks.list.invalidate();
      setDeleteTarget(null);
    },
  });

  return (
    <>
      <div className="flex justify-end">
        {canManage && (
          <Button onClick={() => setDialogOpen(true)}>
            <Plus className="size-3.5" />
            New webhook
          </Button>
        )}
      </div>

      {webhooks.isLoading ? (
        <Skeleton className="h-24 w-full max-w-2xl" />
      ) : webhooks.data?.length === 0 ? (
        <EmptyState
          icon={WebhookIcon}
          title="No webhooks yet"
          action={
            canManage ? <Button onClick={() => setDialogOpen(true)}>New webhook</Button> : undefined
          }
        />
      ) : (
        <div className="flex max-w-2xl flex-col gap-2">
          {webhooks.data?.map((hook) => (
            <Card key={hook.id}>
              <CardContent className="flex items-center justify-between gap-2 py-3">
                <button
                  type="button"
                  className="flex-1 text-left"
                  onClick={() => setDeliveriesId(hook.id)}
                >
                  <p className="truncate text-sm font-medium">{hook.url}</p>
                  <p className="text-muted-foreground text-xs">
                    {hook.eventTypes.map((e) => EVENT_LABEL[e as EventType] ?? e).join(", ")}
                  </p>
                </button>
                <div className="flex items-center gap-2">
                  <Badge variant={hook.isActive ? "outline" : "secondary"}>
                    {hook.isActive ? "Active" : "Paused"}
                  </Badge>
                  {canManage && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() =>
                        toggle.mutate({ webhookEndpointId: hook.id, isActive: !hook.isActive })
                      }
                    >
                      {hook.isActive ? "Pause" : "Resume"}
                    </Button>
                  )}
                  {canManage && (
                    <Button variant="ghost" size="icon-sm" onClick={() => setDeleteTarget(hook.id)}>
                      <Trash2 className="text-muted-foreground size-3.5" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New webhook</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ url, eventTypes });
            }}
          >
            <FormField id="webhook-url" label="URL">
              <Input
                id="webhook-url"
                type="url"
                placeholder="https://example.com/webhooks/appointment-os"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                required
              />
            </FormField>
            <div className="flex flex-col gap-2">
              <span className="text-sm leading-none font-medium">Events</span>
              {ALL_EVENTS.map((event) => (
                <label key={event} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={eventTypes.includes(event)}
                    onCheckedChange={(checked) =>
                      setEventTypes((prev) =>
                        checked ? [...prev, event] : prev.filter((e) => e !== event),
                      )
                    }
                  />
                  {EVENT_LABEL[event]}
                </label>
              ))}
            </div>
            {create.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={create.isPending || eventTypes.length === 0}>
                {create.isPending ? "Creating…" : "Create webhook"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!revealedSecret} onOpenChange={(open) => !open && setRevealedSecret(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Signing secret</DialogTitle>
            <DialogDescription>
              Copy this now — it won&apos;t be shown again. Use it to verify the
              <code> X-AppointmentOS-Signature</code> header (HMAC-SHA256 of the raw request body).
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2">
            <code className="bg-muted flex-1 overflow-x-auto rounded-md p-2 text-xs">
              {revealedSecret}
            </code>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => {
                if (revealedSecret) navigator.clipboard.writeText(revealedSecret);
                toast.success("Copied.");
              }}
            >
              <Copy className="size-3.5" />
            </Button>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevealedSecret(null)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deliveriesId} onOpenChange={(open) => !open && setDeliveriesId(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delivery log</DialogTitle>
          </DialogHeader>
          <div className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto text-sm">
            {deliveries.isLoading && <Skeleton className="h-20 w-full" />}
            {deliveries.data?.length === 0 && (
              <p className="text-muted-foreground text-xs">No deliveries yet.</p>
            )}
            {deliveries.data?.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between rounded-md border p-2 text-xs"
              >
                <div>
                  <p className="font-medium">
                    {EVENT_LABEL[d.eventType as EventType] ?? d.eventType}
                  </p>
                  <p className="text-muted-foreground">
                    {new Date(d.deliveredAt).toLocaleString()}
                  </p>
                </div>
                <Badge variant={d.success ? "outline" : "destructive"}>
                  {d.statusCode ?? d.error ?? "Failed"}
                </Badge>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeliveriesId(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this webhook?</AlertDialogTitle>
            <AlertDialogDescription>This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={del.isPending}
              onClick={() => deleteTarget && del.mutate({ webhookEndpointId: deleteTarget })}
            >
              {del.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
