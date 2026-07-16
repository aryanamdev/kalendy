"use client";

import { useState } from "react";
import { CalendarOff, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { FormField } from "@/components/layout/form-field";
import { EmptyState } from "@/components/layout/empty-state";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

interface Holiday {
  id: string;
  name: string;
  date: string | Date;
  isRecurringAnnually: boolean;
}

export function HolidaysCard({
  locationId,
  holidays,
  canEdit,
}: {
  locationId: string;
  holidays: Holiday[];
  canEdit: boolean;
}) {
  const utils = api.useUtils();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [recurring, setRecurring] = useState(false);

  const addHoliday = api.locations.addHoliday.useMutation({
    onSuccess: async () => {
      await utils.locations.get.invalidate({ locationId });
      setOpen(false);
      setName("");
      setDate("");
      setRecurring(false);
    },
  });
  const removeHoliday = api.locations.removeHoliday.useMutation({
    onSuccess: () => utils.locations.get.invalidate({ locationId }),
  });

  return (
    <div className="flex flex-col gap-3">
      {holidays.length === 0 ? (
        <EmptyState icon={CalendarOff} title="No holidays added" className="py-8" />
      ) : (
        <ul className="flex flex-col gap-2">
          {holidays.map((h) => (
            <li key={h.id} className="flex items-center justify-between gap-2 text-sm">
              <span>
                {h.name} —{" "}
                {new Date(h.date).toLocaleDateString(undefined, {
                  timeZone: "UTC",
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
                {h.isRecurringAnnually && (
                  <span className="text-muted-foreground"> · repeats yearly</span>
                )}
              </span>
              {canEdit && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={removeHoliday.isPending}
                  onClick={() => removeHoliday.mutate({ holidayId: h.id })}
                >
                  <Trash2 className="size-3.5" />
                  <span className="sr-only">Remove holiday</span>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <Button variant="outline" size="sm" className="w-fit" onClick={() => setOpen(true)}>
          <Plus className="size-3.5" />
          Add holiday
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add a holiday</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              addHoliday.mutate({
                locationId,
                name,
                date,
                isRecurringAnnually: recurring,
              });
            }}
          >
            <FormField id="holiday-name" label="Name">
              <Input
                id="holiday-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>
            <FormField id="holiday-date" label="Date">
              <Input
                id="holiday-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </FormField>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={recurring} onCheckedChange={(c) => setRecurring(c === true)} />
              Repeats every year
            </label>
            {addHoliday.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(addHoliday.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={addHoliday.isPending}>
                {addHoliday.isPending ? "Adding…" : "Add holiday"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
