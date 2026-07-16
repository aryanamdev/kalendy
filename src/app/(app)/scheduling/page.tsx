"use client";

import { useState } from "react";
import { CalendarDays, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function startOfWeek(offsetWeeks: number): Date {
  const now = new Date();
  const day = now.getUTCDay();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - day + offsetWeeks * 7),
  );
}

export default function SchedulingPage() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const staff = api.staff.list.useQuery();
  const locations = api.locations.list.useQuery();
  const canManage = org.data?.permissions.includes("scheduling:manage") ?? false;
  const [weekOffset, setWeekOffset] = useState(0);
  const [open, setOpen] = useState(false);
  const [staffId, setStaffId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [date, setDate] = useState("");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("17:00");

  const from = startOfWeek(weekOffset);
  const to = new Date(from.getTime() + 6 * 24 * 60 * 60 * 1000);

  const shifts = api.scheduling.listShifts.useQuery({
    dateFrom: isoDate(from),
    dateTo: isoDate(to),
  });

  const create = api.scheduling.createShift.useMutation({
    onSuccess: async () => {
      await utils.scheduling.listShifts.invalidate();
      setOpen(false);
      setDate("");
    },
  });
  const remove = api.scheduling.deleteShift.useMutation({
    onSuccess: () => utils.scheduling.listShifts.invalidate(),
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Scheduling"
        description="Shifts for the week."
        action={
          canManage ? (
            <Button onClick={() => setOpen(true)}>
              <Plus className="size-3.5" />
              Add shift
            </Button>
          ) : undefined
        }
      />

      <div className="flex items-center gap-3">
        <Button variant="outline" size="sm" onClick={() => setWeekOffset((w) => w - 1)}>
          Previous week
        </Button>
        <span className="text-muted-foreground text-sm">
          {from.toLocaleDateString(undefined, { timeZone: "UTC" })} –{" "}
          {to.toLocaleDateString(undefined, { timeZone: "UTC" })}
        </span>
        <Button variant="outline" size="sm" onClick={() => setWeekOffset((w) => w + 1)}>
          Next week
        </Button>
      </div>

      {shifts.isLoading ? (
        <Skeleton className="h-64 w-full max-w-3xl" />
      ) : shifts.data?.length === 0 ? (
        <EmptyState icon={CalendarDays} title="No shifts scheduled this week" />
      ) : (
        <div className="flex max-w-3xl flex-col gap-2">
          {shifts.data?.map((shift) => (
            <Card key={shift.id}>
              <CardContent className="flex items-center justify-between gap-2 py-3 text-sm">
                <div className="flex items-center gap-3">
                  <span className="font-medium">{shift.staff.member.user.name}</span>
                  <span className="text-muted-foreground">
                    {new Date(shift.date).toLocaleDateString(undefined, {
                      timeZone: "UTC",
                      weekday: "short",
                    })}{" "}
                    · {shift.startTime}–{shift.endTime}
                  </span>
                  <span className="text-muted-foreground">{shift.location.name}</span>
                  <Badge variant={shift.status === "SCHEDULED" ? "outline" : "secondary"}>
                    {shift.status}
                  </Badge>
                </div>
                {canManage && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate({ shiftId: shift.id })}
                  >
                    <Trash2 className="size-3.5" />
                    <span className="sr-only">Delete shift</span>
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add a shift</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!staffId || !locationId) return;
              create.mutate({ staffId, locationId, date, startTime, endTime });
            }}
          >
            <FormField id="shift-staff" label="Staff">
              <Select value={staffId} onValueChange={(v) => setStaffId(v as string)}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select staff" />
                </SelectTrigger>
                <SelectContent>
                  {staff.data?.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.member.user.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="shift-location" label="Location">
              <Select value={locationId} onValueChange={(v) => setLocationId(v as string)}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select location" />
                </SelectTrigger>
                <SelectContent>
                  {locations.data?.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="shift-date" label="Date">
              <Input
                id="shift-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </FormField>
            <div className="grid grid-cols-2 gap-4">
              <FormField id="shift-start" label="Start">
                <Input
                  id="shift-start"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  required
                />
              </FormField>
              <FormField id="shift-end" label="End">
                <Input
                  id="shift-end"
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  required
                />
              </FormField>
            </div>
            {create.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={create.isPending || !staffId || !locationId}>
                {create.isPending ? "Adding…" : "Add shift"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
