"use client";

import { useState } from "react";
import { Inbox as InboxIcon, Sparkles, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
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
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

type Channel = "EMAIL" | "SMS" | "WHATSAPP";

const CHANNEL_LABEL: Record<string, string> = {
  EMAIL: "Email",
  SMS: "SMS",
  WHATSAPP: "WhatsApp",
  CALL: "Call",
  IN_PERSON: "In person",
  OTHER: "Other",
};

export default function InboxPage() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const canManage = org.data?.permissions.includes("inbox:manage") ?? false;

  const [unreadOnly, setUnreadOnly] = useState(false);
  const [assignedToMe, setAssignedToMe] = useState(false);
  const me = api.auth.me.useQuery();

  const messages = api.inbox.list.useQuery({
    unreadOnly: unreadOnly || undefined,
    assignedToUserId: assignedToMe ? me.data?.id : undefined,
  });

  const [replyTarget, setReplyTarget] = useState<{
    customerId: string;
    customerName: string;
  } | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);

  const assign = api.inbox.assign.useMutation({ onSuccess: () => utils.inbox.list.invalidate() });
  const markRead = api.inbox.markRead.useMutation({
    onSuccess: () => utils.inbox.list.invalidate(),
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Inbox"
        description="Every customer conversation, in one place."
        action={
          canManage ? (
            <Button variant="outline" onClick={() => setTemplatesOpen(true)}>
              Manage templates
            </Button>
          ) : undefined
        }
      />

      <div className="flex items-center gap-4">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={unreadOnly} onCheckedChange={(c) => setUnreadOnly(c === true)} />
          <Label>Unread only</Label>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={assignedToMe} onCheckedChange={(c) => setAssignedToMe(c === true)} />
          <Label>Assigned to me</Label>
        </label>
      </div>

      {messages.isLoading ? (
        <Skeleton className="h-64 w-full max-w-3xl" />
      ) : messages.data?.length === 0 ? (
        <EmptyState icon={InboxIcon} title="Nothing here" />
      ) : (
        <div className="flex max-w-3xl flex-col gap-2">
          {messages.data?.map((m) => (
            <Card key={m.id} className={!m.isRead ? "ring-primary/40" : undefined}>
              <CardContent className="flex items-start justify-between gap-3 py-3">
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{m.customer.name}</span>
                    <Badge variant={m.isInternalNote ? "secondary" : "outline"}>
                      {m.isInternalNote ? "Internal note" : CHANNEL_LABEL[m.channel]}
                    </Badge>
                    {!m.isRead && <span className="bg-primary size-1.5 rounded-full" />}
                  </div>
                  {m.subject && <p className="text-sm font-medium">{m.subject}</p>}
                  <p className="text-muted-foreground line-clamp-2 text-sm">{m.body}</p>
                  <p className="text-muted-foreground text-xs">
                    {new Date(m.occurredAt).toLocaleString()}
                    {m.assignedTo && ` · assigned to ${m.assignedTo.name}`}
                  </p>
                </div>
                {canManage && (
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setReplyTarget({ customerId: m.customer.id, customerName: m.customer.name })
                      }
                    >
                      Reply
                    </Button>
                    <div className="flex gap-1">
                      {!m.isRead && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => markRead.mutate({ communicationId: m.id })}
                        >
                          Mark read
                        </Button>
                      )}
                      {!m.assignedTo && me.data && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            assign.mutate({ communicationId: m.id, assignedToUserId: me.data!.id })
                          }
                        >
                          Assign to me
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {replyTarget && (
        <ReplyDialog
          customerId={replyTarget.customerId}
          customerName={replyTarget.customerName}
          onClose={() => setReplyTarget(null)}
        />
      )}
      <TemplatesDialog open={templatesOpen} onOpenChange={setTemplatesOpen} canManage={canManage} />
    </div>
  );
}

function ReplyDialog({
  customerId,
  customerName,
  onClose,
}: {
  customerId: string;
  customerName: string;
  onClose: () => void;
}) {
  const utils = api.useUtils();
  const templates = api.messageTemplates.list.useQuery();
  const [channel, setChannel] = useState<Channel>("EMAIL");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [isInternalNote, setIsInternalNote] = useState(false);

  const send = api.inbox.send.useMutation({
    onSuccess: () => {
      utils.inbox.list.invalidate();
      onClose();
    },
  });
  const suggestReply = api.ai.suggestReply.useMutation({
    onSuccess: (draft) => setBody(draft.trim()),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reply to {customerName}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={isInternalNote}
              onCheckedChange={(c) => setIsInternalNote(c === true)}
            />
            <Label>Internal note (not sent to the customer)</Label>
          </label>

          {!isInternalNote && (
            <FormField id="reply-channel" label="Channel">
              <Select value={channel} onValueChange={(v) => setChannel(v as Channel)}>
                <SelectTrigger id="reply-channel" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="EMAIL">Email</SelectItem>
                  <SelectItem value="SMS">SMS</SelectItem>
                  <SelectItem value="WHATSAPP">WhatsApp</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
          )}

          {!isInternalNote && channel === "EMAIL" && (
            <FormField id="reply-subject" label="Subject">
              <Input
                id="reply-subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </FormField>
          )}

          {templates.data && templates.data.length > 0 && (
            <Select
              onValueChange={(v) => setBody(templates.data!.find((t) => t.id === v)?.body ?? body)}
              items={templates.data.map((t) => ({ label: t.name, value: t.id }))}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Insert a template…" />
              </SelectTrigger>
              <SelectContent>
                {templates.data.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm leading-none font-medium">Message</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={suggestReply.isPending}
                onClick={() => suggestReply.mutate({ customerId })}
              >
                <Sparkles className="size-3.5" />
                {suggestReply.isPending ? "Thinking…" : "Suggest reply"}
              </Button>
            </div>
            <Textarea rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
          </div>

          {(send.error ?? suggestReply.error) && (
            <Alert variant="destructive">
              <AlertDescription>
                {getErrorMessage(send.error ?? suggestReply.error)}
              </AlertDescription>
            </Alert>
          )}
        </div>
        <DialogFooter>
          <Button
            disabled={!body || send.isPending}
            onClick={() =>
              send.mutate({
                customerId,
                channel,
                subject: subject || undefined,
                body,
                isInternalNote,
              })
            }
          >
            {send.isPending ? "Sending…" : isInternalNote ? "Save note" : "Send"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TemplatesDialog({
  open,
  onOpenChange,
  canManage,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canManage: boolean;
}) {
  const utils = api.useUtils();
  const templates = api.messageTemplates.list.useQuery(undefined, { enabled: open });
  const [name, setName] = useState("");
  const [body, setBody] = useState("");

  const create = api.messageTemplates.create.useMutation({
    onSuccess: () => {
      utils.messageTemplates.list.invalidate();
      setName("");
      setBody("");
    },
  });
  const deleteTemplate = api.messageTemplates.delete.useMutation({
    onSuccess: () => utils.messageTemplates.list.invalidate(),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Message templates</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {templates.data?.map((t) => (
            <div
              key={t.id}
              className="ring-border flex items-start justify-between gap-2 rounded-md px-3 py-2 ring-1"
            >
              <div>
                <p className="text-sm font-medium">{t.name}</p>
                <p className="text-muted-foreground line-clamp-1 text-xs">{t.body}</p>
              </div>
              {canManage && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => deleteTemplate.mutate({ templateId: t.id })}
                >
                  <Trash2 className="text-muted-foreground size-3.5" />
                </Button>
              )}
            </div>
          ))}
        </div>
        {canManage && (
          <form
            className="flex flex-col gap-3 border-t pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ name, body });
            }}
          >
            <Input
              placeholder="Template name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Textarea
              placeholder="Template body"
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              required
            />
            {create.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
              </Alert>
            )}
            <Button type="submit" disabled={create.isPending}>
              <Plus className="size-3.5" />
              Add template
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
