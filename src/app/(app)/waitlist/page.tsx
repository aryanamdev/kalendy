"use client";

import { useEffect, useState } from "react";
import { Plus, ListPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";
import { AddWaitlistDialog } from "./add-waitlist-dialog";

export default function WaitlistPage() {
  const org = api.organizations.get.useQuery();
  const locations = api.locations.list.useQuery();
  const [locationId, setLocationId] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const canManage = org.data?.permissions.includes("waitlist:manage") ?? false;

  useEffect(() => {
    if (!locationId && locations.data && locations.data.length > 0) {
      setLocationId(locations.data.find((l) => l.isPrimary)?.id ?? locations.data[0]!.id);
    }
  }, [locations.data, locationId]);

  const waitlist = api.waitlist.list.useQuery({ locationId }, { enabled: !!locationId });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Waitlist"
        description="Customers waiting for an opening."
        action={
          canManage ? (
            <Button onClick={() => setAddOpen(true)} disabled={!locationId}>
              <Plus className="size-3.5" />
              Add to waitlist
            </Button>
          ) : undefined
        }
      />

      <Select value={locationId} onValueChange={(v) => setLocationId(v as string)}>
        <SelectTrigger className="w-56">
          <SelectValue placeholder="Location" />
        </SelectTrigger>
        <SelectContent>
          {locations.data?.map((l) => (
            <SelectItem key={l.id} value={l.id}>
              {l.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {waitlist.isLoading ? (
        <div className="flex max-w-lg flex-col gap-3">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : waitlist.data?.length === 0 ? (
        <EmptyState icon={ListPlus} title="No one on the waitlist" />
      ) : (
        <div className="flex max-w-lg flex-col gap-3">
          {waitlist.data?.map((entry) => (
            <WaitlistRow key={entry.id} entry={entry} canManage={canManage} />
          ))}
        </div>
      )}

      <AddWaitlistDialog open={addOpen} onOpenChange={setAddOpen} locationId={locationId} />
    </div>
  );
}

interface WaitlistEntryRow {
  id: string;
  customer: { name: string };
  service: { name: string; durationMinutes: number };
  staff: { member: { user: { name: string } } } | null;
  status: string;
}

function WaitlistRow({ entry, canManage }: { entry: WaitlistEntryRow; canManage: boolean }) {
  const utils = api.useUtils();
  const [promoting, setPromoting] = useState(false);
  const [staffId, setStaffId] = useState("");
  const [startAt, setStartAt] = useState("");
  const staffOptions = api.staff.list.useQuery(undefined, { enabled: promoting });

  const promote = api.waitlist.promote.useMutation({
    onSuccess: async () => {
      await utils.waitlist.list.invalidate();
      await utils.appointments.list.invalidate();
      setPromoting(false);
    },
  });
  const remove = api.waitlist.remove.useMutation({
    onSuccess: () => utils.waitlist.list.invalidate(),
  });

  return (
    <Card>
      <CardContent className="flex flex-col gap-3 py-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-medium">{entry.customer.name}</p>
            <p className="text-muted-foreground text-xs">
              {entry.service.name} ({entry.service.durationMinutes}m)
              {entry.staff && ` · prefers ${entry.staff.member.user.name}`}
            </p>
          </div>
          <Badge variant="secondary">{entry.status}</Badge>
        </div>
        {canManage && (
          <div className="flex items-center gap-2">
            {promoting ? (
              <>
                <Select value={staffId} onValueChange={(v) => setStaffId(v as string)}>
                  <SelectTrigger className="w-36">
                    <SelectValue placeholder="Staff" />
                  </SelectTrigger>
                  <SelectContent>
                    {staffOptions.data?.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.member.user.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  type="datetime-local"
                  className="w-48"
                  value={startAt}
                  onChange={(e) => setStartAt(e.target.value)}
                />
                <Button
                  size="sm"
                  disabled={!staffId || !startAt || promote.isPending}
                  onClick={() =>
                    promote.mutate({
                      waitlistEntryId: entry.id,
                      staffId,
                      startAt: `${startAt}:00.000Z`,
                    })
                  }
                >
                  Confirm
                </Button>
              </>
            ) : (
              <>
                <Button size="sm" variant="outline" onClick={() => setPromoting(true)}>
                  Promote to booking
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => remove.mutate({ waitlistEntryId: entry.id })}
                >
                  Remove
                </Button>
              </>
            )}
          </div>
        )}
        {promote.error && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage(promote.error)}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
