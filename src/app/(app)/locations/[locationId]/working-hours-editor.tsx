"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

const DAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

interface Row {
  dayOfWeek: number;
  isClosed: boolean;
  openTime: string;
  closeTime: string;
}

export function WorkingHoursEditor({
  locationId,
  initial,
  canEdit,
}: {
  locationId: string;
  initial: {
    dayOfWeek: number;
    isClosed: boolean;
    openTime: string | null;
    closeTime: string | null;
  }[];
  canEdit: boolean;
}) {
  const utils = api.useUtils();
  const [rows, setRows] = useState<Row[]>(() => toRows(initial));

  useEffect(() => setRows(toRows(initial)), [initial]);

  const update = api.locations.updateWorkingHours.useMutation({
    onSuccess: (data) => {
      setRows(toRows(data));
      utils.locations.get.invalidate({ locationId });
    },
  });

  function setRow(dayOfWeek: number, patch: Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.dayOfWeek === dayOfWeek ? { ...r, ...patch } : r)));
  }

  return (
    <div className="flex flex-col gap-3">
      {rows.map((row) => (
        <div key={row.dayOfWeek} className="flex flex-wrap items-center gap-3">
          <span className="w-24 shrink-0 text-sm font-medium">{DAY_LABELS[row.dayOfWeek]}</span>
          <div className="flex items-center gap-1.5">
            <Checkbox
              id={`closed-${row.dayOfWeek}`}
              disabled={!canEdit}
              checked={row.isClosed}
              onCheckedChange={(checked) => setRow(row.dayOfWeek, { isClosed: checked === true })}
            />
            <Label htmlFor={`closed-${row.dayOfWeek}`} className="text-muted-foreground text-xs">
              Closed
            </Label>
          </div>
          {!row.isClosed && (
            <div className="flex items-center gap-2">
              <Input
                type="time"
                className="w-28"
                disabled={!canEdit}
                value={row.openTime}
                onChange={(e) => setRow(row.dayOfWeek, { openTime: e.target.value })}
              />
              <span className="text-muted-foreground text-xs">to</span>
              <Input
                type="time"
                className="w-28"
                disabled={!canEdit}
                value={row.closeTime}
                onChange={(e) => setRow(row.dayOfWeek, { closeTime: e.target.value })}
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
      {canEdit && (
        <Button
          className="w-fit"
          disabled={update.isPending}
          onClick={() =>
            update.mutate({
              locationId,
              hours: rows.map((r) => ({
                dayOfWeek: r.dayOfWeek,
                isClosed: r.isClosed,
                openTime: r.isClosed ? undefined : r.openTime,
                closeTime: r.isClosed ? undefined : r.closeTime,
              })),
            })
          }
        >
          {update.isPending ? "Saving…" : "Save hours"}
        </Button>
      )}
    </div>
  );
}

function toRows(
  source: {
    dayOfWeek: number;
    isClosed: boolean;
    openTime: string | null;
    closeTime: string | null;
  }[],
): Row[] {
  const byDay = new Map(source.map((r) => [r.dayOfWeek, r]));
  return Array.from({ length: 7 }, (_, dayOfWeek) => {
    const existing = byDay.get(dayOfWeek);
    return {
      dayOfWeek,
      isClosed: existing?.isClosed ?? true,
      openTime: existing?.openTime ?? "09:00",
      closeTime: existing?.closeTime ?? "18:00",
    };
  });
}
