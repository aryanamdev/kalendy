"use client";

import { useState } from "react";
import { Plus, Megaphone, Trash2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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

type Channel = "EMAIL" | "SMS" | "WHATSAPP";
type AudienceType = "ALL" | "TAG" | "BIRTHDAY_MONTH" | "INACTIVE_DAYS";

const STATUS_VARIANT: Record<string, "outline" | "secondary"> = {
  DRAFT: "secondary",
  SENT: "outline",
};
const AUDIENCE_LABEL: Record<AudienceType, string> = {
  ALL: "All customers",
  TAG: "Customers tagged",
  BIRTHDAY_MONTH: "Birthdays this month",
  INACTIVE_DAYS: "Inactive for",
};

export default function MarketingPage() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const canManage = org.data?.permissions.includes("campaigns:manage") ?? false;
  const campaigns = api.campaigns.list.useQuery();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [channel, setChannel] = useState<Channel>("EMAIL");
  const [audienceType, setAudienceType] = useState<AudienceType>("ALL");
  const [audienceTag, setAudienceTag] = useState("");
  const [audienceInactiveDays, setAudienceInactiveDays] = useState(90);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const audienceFilter = {
    audienceType,
    audienceTag: audienceType === "TAG" ? audienceTag || undefined : undefined,
    audienceInactiveDays: audienceType === "INACTIVE_DAYS" ? audienceInactiveDays : undefined,
  };
  const preview = api.campaigns.previewAudience.useQuery(audienceFilter, { enabled: dialogOpen });

  const selected = api.campaigns.get.useQuery(
    { campaignId: selectedId! },
    { enabled: !!selectedId },
  );

  const create = api.campaigns.create.useMutation({
    onSuccess: async () => {
      await utils.campaigns.list.invalidate();
      setDialogOpen(false);
      setName("");
      setSubject("");
      setBody("");
      setAudienceTag("");
    },
  });
  const suggestMessage = api.ai.suggestCampaignMessage.useMutation({
    onSuccess: (draft) => {
      if (channel === "EMAIL") {
        const [subjectLine, ...rest] = draft.split("\n\n");
        setSubject((subjectLine ?? "").replace(/^subject:\s*/i, "").trim());
        setBody(rest.join("\n\n").trim() || draft);
      } else {
        setBody(draft.trim());
      }
    },
  });
  const deleteCampaign = api.campaigns.delete.useMutation({
    onSuccess: () => {
      utils.campaigns.list.invalidate();
      setDeleteTarget(null);
    },
  });
  const send = api.campaigns.send.useMutation({
    onSuccess: () => {
      utils.campaigns.list.invalidate();
      utils.campaigns.get.invalidate({ campaignId: selectedId! });
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Marketing"
        description="Email, SMS, and WhatsApp campaigns to your customer list."
        action={
          canManage ? (
            <Button onClick={() => setDialogOpen(true)}>
              <Plus className="size-3.5" />
              New campaign
            </Button>
          ) : undefined
        }
      />

      {campaigns.isLoading ? (
        <Skeleton className="h-40 w-full max-w-2xl" />
      ) : campaigns.data?.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="No campaigns yet"
          action={
            canManage ? (
              <Button onClick={() => setDialogOpen(true)}>New campaign</Button>
            ) : undefined
          }
        />
      ) : (
        <div className="flex max-w-2xl flex-col gap-2">
          {campaigns.data?.map((c) => (
            <Card
              key={c.id}
              className="hover:bg-muted/50 cursor-pointer transition-colors"
              onClick={() => setSelectedId(c.id)}
            >
              <CardContent className="flex items-center justify-between gap-2 py-3">
                <div>
                  <p className="text-sm font-medium">{c.name}</p>
                  <p className="text-muted-foreground text-xs">
                    {c.channel} · {AUDIENCE_LABEL[c.audienceType]}
                    {c.status === "SENT" && ` · ${c.sentCount} sent, ${c.failedCount} failed`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={STATUS_VARIANT[c.status] ?? "outline"}>{c.status}</Badge>
                  {canManage && c.status === "DRAFT" && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteTarget(c.id);
                      }}
                    >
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
            <DialogTitle>New campaign</DialogTitle>
          </DialogHeader>
          <form
            className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({
                name,
                channel,
                audienceType,
                audienceTag: audienceType === "TAG" ? audienceTag : undefined,
                audienceInactiveDays:
                  audienceType === "INACTIVE_DAYS" ? audienceInactiveDays : undefined,
                subject: channel === "EMAIL" ? subject : undefined,
                body,
              });
            }}
          >
            <FormField id="campaign-name" label="Name">
              <Input
                id="campaign-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>

            <div className="grid grid-cols-2 gap-4">
              <FormField id="campaign-channel" label="Channel">
                <Select value={channel} onValueChange={(v) => setChannel(v as Channel)}>
                  <SelectTrigger id="campaign-channel" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="EMAIL">Email</SelectItem>
                    <SelectItem value="SMS">SMS</SelectItem>
                    <SelectItem value="WHATSAPP">WhatsApp</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
              <FormField id="campaign-audience" label="Audience">
                <Select
                  value={audienceType}
                  onValueChange={(v) => setAudienceType(v as AudienceType)}
                >
                  <SelectTrigger id="campaign-audience" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All customers</SelectItem>
                    <SelectItem value="TAG">Tagged</SelectItem>
                    <SelectItem value="BIRTHDAY_MONTH">Birthday this month</SelectItem>
                    <SelectItem value="INACTIVE_DAYS">Inactive for…</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
            </div>

            {audienceType === "TAG" && (
              <FormField id="campaign-tag" label="Tag">
                <Input
                  id="campaign-tag"
                  value={audienceTag}
                  onChange={(e) => setAudienceTag(e.target.value)}
                  required
                />
              </FormField>
            )}
            {audienceType === "INACTIVE_DAYS" && (
              <FormField id="campaign-inactive-days" label="Days since last appointment">
                <Input
                  id="campaign-inactive-days"
                  type="number"
                  min={1}
                  value={audienceInactiveDays}
                  onChange={(e) => setAudienceInactiveDays(Number(e.target.value))}
                />
              </FormField>
            )}

            <p className="text-muted-foreground text-xs">
              {preview.isLoading
                ? "Estimating audience…"
                : `${preview.data?.count ?? 0} recipient${preview.data?.count === 1 ? "" : "s"}${
                    preview.data?.sample.length ? ` — e.g. ${preview.data.sample.join(", ")}` : ""
                  }`}
            </p>

            {channel === "EMAIL" && (
              <FormField id="campaign-subject" label="Subject">
                <Input
                  id="campaign-subject"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  required
                />
              </FormField>
            )}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="campaign-body" className="text-sm leading-none font-medium">
                  Message
                </label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!name || suggestMessage.isPending}
                  onClick={() => suggestMessage.mutate({ name, channel, audienceType })}
                >
                  <Sparkles className="size-3.5" />
                  {suggestMessage.isPending ? "Thinking…" : "Suggest with AI"}
                </Button>
              </div>
              <Textarea
                id="campaign-body"
                rows={4}
                placeholder="Hi {{name}}, ..."
                value={body}
                onChange={(e) => setBody(e.target.value)}
                required
              />
            </div>
            <p className="text-muted-foreground text-xs">
              Placeholders: <code>{"{{name}}"}</code>, <code>{"{{loyaltyPoints}}"}</code>,{" "}
              <code>{"{{walletBalance}}"}</code>
            </p>

            {suggestMessage.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(suggestMessage.error)}</AlertDescription>
              </Alert>
            )}
            {create.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Saving…" : "Save draft"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!selectedId} onOpenChange={(open) => !open && setSelectedId(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{selected.data?.name}</DialogTitle>
          </DialogHeader>
          {selected.data && (
            <div className="flex flex-col gap-3 text-sm">
              <Badge variant={STATUS_VARIANT[selected.data.status] ?? "outline"} className="w-fit">
                {selected.data.status}
              </Badge>
              {selected.data.subject && <p className="font-medium">{selected.data.subject}</p>}
              <p className="text-muted-foreground whitespace-pre-wrap">{selected.data.body}</p>

              {selected.data.status === "SENT" && (
                <div className="flex flex-col gap-1">
                  <p className="text-muted-foreground text-xs font-medium">
                    {selected.data.sentCount} sent, {selected.data.failedCount} failed
                  </p>
                  {selected.data.recipients
                    .filter((r) => r.status === "FAILED")
                    .map((r) => (
                      <p key={r.id} className="text-destructive text-xs">
                        {r.customer.name}: {r.error}
                      </p>
                    ))}
                </div>
              )}

              {send.error && (
                <Alert variant="destructive">
                  <AlertDescription>{getErrorMessage(send.error)}</AlertDescription>
                </Alert>
              )}
            </div>
          )}
          <DialogFooter>
            {canManage && selected.data?.status === "DRAFT" && (
              <Button
                disabled={send.isPending}
                onClick={() => selectedId && send.mutate({ campaignId: selectedId })}
              >
                {send.isPending ? "Sending…" : "Send now"}
              </Button>
            )}
            <Button variant="outline" onClick={() => setSelectedId(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this draft?</AlertDialogTitle>
            <AlertDialogDescription>This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteCampaign.isPending}
              onClick={() => deleteTarget && deleteCampaign.mutate({ campaignId: deleteTarget })}
            >
              {deleteCampaign.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
