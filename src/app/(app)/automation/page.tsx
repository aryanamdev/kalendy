"use client";

import { useState } from "react";
import { Plus, Zap, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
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

type TriggerType =
  | "APPOINTMENT_CANCELLED"
  | "APPOINTMENT_COMPLETED"
  | "CUSTOMER_CREATED"
  | "ORDER_COMPLETED"
  | "LOW_STOCK";
type ActionType = "NOTIFY_OWNER" | "SEND_CUSTOMER_MESSAGE" | "ADD_CUSTOMER_TAG" | "NOTIFY_WAITLIST";
type Channel = "EMAIL" | "SMS" | "WHATSAPP";

interface ActionDraft {
  actionType: ActionType;
  message: string;
  channel: Channel;
  tag: string;
}

const TRIGGER_LABEL: Record<TriggerType, string> = {
  APPOINTMENT_CANCELLED: "Appointment cancelled",
  APPOINTMENT_COMPLETED: "Appointment completed",
  CUSTOMER_CREATED: "New customer",
  ORDER_COMPLETED: "Sale completed",
  LOW_STOCK: "Product low on stock",
};
const ACTION_LABEL: Record<ActionType, string> = {
  NOTIFY_OWNER: "Notify owner",
  SEND_CUSTOMER_MESSAGE: "Message the customer",
  ADD_CUSTOMER_TAG: "Add a tag to the customer",
  NOTIFY_WAITLIST: "Notify the waitlist",
};

function emptyAction(): ActionDraft {
  return { actionType: "NOTIFY_OWNER", message: "", channel: "EMAIL", tag: "" };
}

function toActionInput(action: ActionDraft) {
  switch (action.actionType) {
    case "NOTIFY_OWNER":
      return { actionType: "NOTIFY_OWNER" as const, message: action.message || undefined };
    case "SEND_CUSTOMER_MESSAGE":
      return {
        actionType: "SEND_CUSTOMER_MESSAGE" as const,
        channel: action.channel,
        message: action.message,
      };
    case "ADD_CUSTOMER_TAG":
      return { actionType: "ADD_CUSTOMER_TAG" as const, tag: action.tag };
    case "NOTIFY_WAITLIST":
      return { actionType: "NOTIFY_WAITLIST" as const };
  }
}

export default function AutomationPage() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const canManage = org.data?.permissions.includes("automation:manage") ?? false;
  const workflows = api.workflows.list.useQuery();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [triggerType, setTriggerType] = useState<TriggerType>("APPOINTMENT_CANCELLED");
  const [actions, setActions] = useState<ActionDraft[]>([emptyAction()]);
  const [runsId, setRunsId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const runs = api.workflows.listRuns.useQuery({ workflowId: runsId! }, { enabled: !!runsId });

  const create = api.workflows.create.useMutation({
    onSuccess: async () => {
      await utils.workflows.list.invalidate();
      setDialogOpen(false);
      setName("");
      setActions([emptyAction()]);
    },
  });
  const toggle = api.workflows.toggle.useMutation({
    onSuccess: () => utils.workflows.list.invalidate(),
  });
  const del = api.workflows.delete.useMutation({
    onSuccess: () => {
      utils.workflows.list.invalidate();
      setDeleteTarget(null);
    },
  });

  function updateAction(index: number, patch: Partial<ActionDraft>) {
    setActions((prev) => prev.map((a, i) => (i === index ? { ...a, ...patch } : a)));
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Automation"
        description="Workflows that run automatically when something happens in your business."
        action={
          canManage ? (
            <Button onClick={() => setDialogOpen(true)}>
              <Plus className="size-3.5" />
              New workflow
            </Button>
          ) : undefined
        }
      />

      {workflows.isLoading ? (
        <Skeleton className="h-40 w-full max-w-2xl" />
      ) : workflows.data?.length === 0 ? (
        <EmptyState
          icon={Zap}
          title="No workflows yet"
          action={
            canManage ? (
              <Button onClick={() => setDialogOpen(true)}>New workflow</Button>
            ) : undefined
          }
        />
      ) : (
        <div className="flex max-w-2xl flex-col gap-2">
          {workflows.data?.map((w) => (
            <Card key={w.id}>
              <CardContent className="flex items-center justify-between gap-2 py-3">
                <button type="button" className="flex-1 text-left" onClick={() => setRunsId(w.id)}>
                  <p className="text-sm font-medium">{w.name}</p>
                  <p className="text-muted-foreground text-xs">
                    {TRIGGER_LABEL[w.triggerType as TriggerType]} · {w.actions.length} action
                    {w.actions.length === 1 ? "" : "s"}
                  </p>
                </button>
                <div className="flex items-center gap-2">
                  <Badge variant={w.isActive ? "outline" : "secondary"}>
                    {w.isActive ? "Active" : "Paused"}
                  </Badge>
                  {canManage && (
                    <>
                      <Switch
                        checked={w.isActive}
                        onCheckedChange={(checked) =>
                          toggle.mutate({ workflowId: w.id, isActive: checked })
                        }
                      />
                      <Button variant="ghost" size="icon-sm" onClick={() => setDeleteTarget(w.id)}>
                        <Trash2 className="text-muted-foreground size-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New workflow</DialogTitle>
          </DialogHeader>
          <form
            className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ name, triggerType, actions: actions.map(toActionInput) });
            }}
          >
            <FormField id="workflow-name" label="Name">
              <Input
                id="workflow-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>

            <FormField id="workflow-trigger" label="When">
              <Select
                value={triggerType}
                onValueChange={(v) => setTriggerType(v as TriggerType)}
                items={Object.entries(TRIGGER_LABEL).map(([value, label]) => ({ value, label }))}
              >
                <SelectTrigger id="workflow-trigger" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(TRIGGER_LABEL).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <div className="flex flex-col gap-3">
              <p className="text-sm leading-none font-medium">Then</p>
              {actions.map((action, index) => (
                <div key={index} className="flex flex-col gap-2 rounded-md border p-3">
                  <div className="flex items-center gap-2">
                    <Select
                      value={action.actionType}
                      onValueChange={(v) => updateAction(index, { actionType: v as ActionType })}
                      items={Object.entries(ACTION_LABEL).map(([value, label]) => ({
                        value,
                        label,
                      }))}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(ACTION_LABEL).map(([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {actions.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => setActions((prev) => prev.filter((_, i) => i !== index))}
                      >
                        <X className="size-3.5" />
                      </Button>
                    )}
                  </div>

                  {action.actionType === "NOTIFY_OWNER" && (
                    <Input
                      placeholder="Message (optional)"
                      value={action.message}
                      onChange={(e) => updateAction(index, { message: e.target.value })}
                    />
                  )}
                  {action.actionType === "SEND_CUSTOMER_MESSAGE" && (
                    <>
                      <Select
                        value={action.channel}
                        onValueChange={(v) => updateAction(index, { channel: v as Channel })}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="EMAIL">Email</SelectItem>
                          <SelectItem value="SMS">SMS</SelectItem>
                          <SelectItem value="WHATSAPP">WhatsApp</SelectItem>
                        </SelectContent>
                      </Select>
                      <Input
                        placeholder="Hi {{name}}, ..."
                        value={action.message}
                        onChange={(e) => updateAction(index, { message: e.target.value })}
                        required
                      />
                    </>
                  )}
                  {action.actionType === "ADD_CUSTOMER_TAG" && (
                    <Input
                      placeholder="Tag"
                      value={action.tag}
                      onChange={(e) => updateAction(index, { tag: e.target.value })}
                      required
                    />
                  )}
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="self-start"
                onClick={() => setActions((prev) => [...prev, emptyAction()])}
              >
                <Plus className="size-3.5" />
                Add action
              </Button>
            </div>

            {create.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Saving…" : "Save workflow"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!runsId} onOpenChange={(open) => !open && setRunsId(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Run history</DialogTitle>
          </DialogHeader>
          <div className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto text-sm">
            {runs.isLoading && <Skeleton className="h-20 w-full" />}
            {runs.data?.length === 0 && (
              <p className="text-muted-foreground text-xs">This workflow hasn&apos;t run yet.</p>
            )}
            {runs.data?.map((run) => (
              <div key={run.id} className="rounded-md border p-2">
                <p className="text-muted-foreground text-xs">
                  {new Date(run.ranAt).toLocaleString()}
                </p>
                {(
                  run.actionResults as { actionType: string; success: boolean; error?: string }[]
                ).map((result, i) => (
                  <p key={i} className="text-xs">
                    {ACTION_LABEL[result.actionType as ActionType] ?? result.actionType} —{" "}
                    {result.success ? (
                      <span className="text-muted-foreground">done</span>
                    ) : (
                      <span className="text-destructive">{result.error}</span>
                    )}
                  </p>
                ))}
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRunsId(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this workflow?</AlertDialogTitle>
            <AlertDialogDescription>This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={del.isPending}
              onClick={() => deleteTarget && del.mutate({ workflowId: deleteTarget })}
            >
              {del.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
