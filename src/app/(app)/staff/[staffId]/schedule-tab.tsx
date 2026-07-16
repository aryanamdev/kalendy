"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

const DAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

interface Row {
  dayOfWeek: number;
  isOff: boolean;
  startTime: string;
  endTime: string;
}

function toRows(
  source: { dayOfWeek: number; isOff: boolean; startTime: string | null; endTime: string | null }[],
): Row[] {
  const byDay = new Map(source.map((r) => [r.dayOfWeek, r]));
  return Array.from({ length: 7 }, (_, dayOfWeek) => {
    const existing = byDay.get(dayOfWeek);
    return {
      dayOfWeek,
      isOff: existing?.isOff ?? true,
      startTime: existing?.startTime ?? "09:00",
      endTime: existing?.endTime ?? "18:00",
    };
  });
}

export function ScheduleTab({ staffId }: { staffId: string }) {
  const utils = api.useUtils();
  const locations = api.locations.list.useQuery();
  const org = api.organizations.get.useQuery();
  const canEdit = org.data?.permissions.includes("scheduling:manage") ?? false;
  const [locationId, setLocationId] = useState("");

  useEffect(() => {
    if (!locationId && locations.data && locations.data.length > 0) {
      setLocationId(locations.data.find((l) => l.isPrimary)?.id ?? locations.data[0]!.id);
    }
  }, [locations.data, locationId]);

  const hours = api.scheduling.getWorkingHours.useQuery(
    { staffId, locationId: locationId! },
    { enabled: !!locationId },
  );
  const [rows, setRows] = useState<Row[]>([]);

  useEffect(() => {
    if (hours.data) setRows(toRows(hours.data));
  }, [hours.data]);

  const update = api.scheduling.updateWorkingHours.useMutation({
    onSuccess: (data) => {
      setRows(toRows(data));
      utils.scheduling.getWorkingHours.invalidate({ staffId, locationId: locationId! });
    },
  });

  function setRow(dayOfWeek: number, patch: Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.dayOfWeek === dayOfWeek ? { ...r, ...patch } : r)));
  }

  if (locations.isLoading) return <Skeleton className="mt-3 h-64 w-full max-w-lg" />;
  if (!locations.data || locations.data.length === 0) {
    return (
      <p className="text-muted-foreground mt-3 text-sm">
        Add a location before setting a working-hours schedule.
      </p>
    );
  }

  return (
    <Card className="mt-3 max-w-lg">
      <CardContent className="flex flex-col gap-4 pt-4">
        <Select value={locationId} onValueChange={(v) => setLocationId(v as string)}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {locations.data.map((l) => (
              <SelectItem key={l.id} value={l.id}>
                {l.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {rows.map((row) => (
          <div key={row.dayOfWeek} className="flex flex-wrap items-center gap-3">
            <span className="w-24 shrink-0 text-sm font-medium">{DAY_LABELS[row.dayOfWeek]}</span>
            <div className="flex items-center gap-1.5">
              <Checkbox
                id={`off-${row.dayOfWeek}`}
                disabled={!canEdit}
                checked={row.isOff}
                onCheckedChange={(checked) => setRow(row.dayOfWeek, { isOff: checked === true })}
              />
              <Label htmlFor={`off-${row.dayOfWeek}`} className="text-muted-foreground text-xs">
                Off
              </Label>
            </div>
            {!row.isOff && (
              <div className="flex items-center gap-2">
                <Input
                  type="time"
                  className="w-28"
                  disabled={!canEdit}
                  value={row.startTime}
                  onChange={(e) => setRow(row.dayOfWeek, { startTime: e.target.value })}
                />
                <span className="text-muted-foreground text-xs">to</span>
                <Input
                  type="time"
                  className="w-28"
                  disabled={!canEdit}
                  value={row.endTime}
                  onChange={(e) => setRow(row.dayOfWeek, { endTime: e.target.value })}
                />
              </div>
            )}
          </div>
        ))}

        {update.error && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage(update.error)}</AlertDescription>
          </Alert>
        )}

        {canEdit && locationId && (
          <Button
            className="w-fit"
            disabled={update.isPending}
            onClick={() =>
              update.mutate({
                staffId,
                locationId,
                hours: rows.map((r) => ({
                  dayOfWeek: r.dayOfWeek,
                  isOff: r.isOff,
                  startTime: r.isOff ? undefined : r.startTime,
                  endTime: r.isOff ? undefined : r.endTime,
                })),
              })
            }
          >
            {update.isPending ? "Saving…" : "Save hours"}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
