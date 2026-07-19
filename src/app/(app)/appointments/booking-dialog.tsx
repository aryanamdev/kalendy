"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

const ANY_STAFF = "__any__";

export function BookingDialog({
  open,
  onOpenChange,
  locationId,
  defaultDate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locationId: string;
  defaultDate: string;
}) {
  const utils = api.useUtils();
  const customers = api.customers.list.useQuery({}, { enabled: open });
  const services = api.services.list.useQuery(undefined, { enabled: open });

  const [customerId, setCustomerId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [preferredStaffId, setPreferredStaffId] = useState(ANY_STAFF);
  const [date, setDate] = useState(defaultDate);
  const [chosen, setChosen] = useState<{ staffId: string; start: string } | null>(null);
  const [isWalkIn, setIsWalkIn] = useState(false);
  const [notes, setNotes] = useState("");
  const [repeat, setRepeat] = useState(false);
  const [frequency, setFrequency] = useState<"WEEKLY" | "BIWEEKLY" | "MONTHLY">("WEEKLY");
  const [count, setCount] = useState(4);

  useEffect(() => {
    setChosen(null);
  }, [serviceId, preferredStaffId, date]);

  useEffect(() => {
    if (!open) {
      setCustomerId("");
      setServiceId("");
      setPreferredStaffId(ANY_STAFF);
      setDate(defaultDate);
      setChosen(null);
      setIsWalkIn(false);
      setNotes("");
      setRepeat(false);
      setCount(4);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const availability = api.appointments.getAvailability.useQuery(
    {
      locationId,
      serviceId,
      staffId: preferredStaffId === ANY_STAFF ? undefined : preferredStaffId,
      date,
    },
    { enabled: open && !!serviceId && !!date },
  );

  const create = api.appointments.create.useMutation({
    onSuccess: async () => {
      await utils.appointments.list.invalidate();
      onOpenChange(false);
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Book an appointment</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <FormField id="booking-customer" label="Customer">
            <Select value={customerId} onValueChange={(v) => setCustomerId(v as string)}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select a customer" />
              </SelectTrigger>
              <SelectContent>
                {customers.data?.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>

          <div className="grid grid-cols-2 gap-4">
            <FormField id="booking-service" label="Service">
              <Select value={serviceId} onValueChange={(v) => setServiceId(v as string)}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select a service" />
                </SelectTrigger>
                <SelectContent>
                  {services.data?.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name} ({s.durationMinutes}m)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="booking-staff" label="Staff">
              <Select
                value={preferredStaffId}
                onValueChange={(v) => setPreferredStaffId(v as string)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY_STAFF}>Any qualified staff</SelectItem>
                  {availability.data?.map((a) => (
                    <SelectItem key={a.staffId} value={a.staffId}>
                      {a.staffName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          </div>

          <FormField id="booking-date" label="Date">
            <Input
              id="booking-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </FormField>

          {serviceId && date && (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">Available times</p>
              {availability.isLoading ? (
                <p className="text-muted-foreground text-sm">Loading…</p>
              ) : !availability.data || availability.data.length === 0 ? (
                <p className="text-muted-foreground text-sm">No availability for this day.</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {availability.data.map((staffSlots) => (
                    <div key={staffSlots.staffId} className="flex flex-col gap-1.5">
                      <p className="text-muted-foreground text-xs">{staffSlots.staffName}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {staffSlots.slots.map((slot) => {
                          const isChosen =
                            chosen?.staffId === staffSlots.staffId && chosen.start === slot.start;
                          return (
                            <Button
                              key={slot.start}
                              type="button"
                              size="sm"
                              variant={isChosen ? "default" : "outline"}
                              onClick={() =>
                                setChosen({ staffId: staffSlots.staffId, start: slot.start })
                              }
                            >
                              {slot.start}
                            </Button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <FormField id="booking-notes" label="Notes (optional)">
            <Textarea
              id="booking-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </FormField>

          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={isWalkIn} onCheckedChange={(c) => setIsWalkIn(c === true)} />
            <Label>Walk-in</Label>
          </label>

          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={repeat} onCheckedChange={(c) => setRepeat(c === true)} />
              <Label>Repeat this appointment</Label>
            </label>
            {repeat && (
              <div className="grid grid-cols-2 gap-4 pl-6">
                <Select
                  value={frequency}
                  onValueChange={(v) => setFrequency(v as typeof frequency)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="WEEKLY">Weekly</SelectItem>
                    <SelectItem value="BIWEEKLY">Biweekly</SelectItem>
                    <SelectItem value="MONTHLY">Monthly</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  type="number"
                  min={2}
                  max={52}
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                />
              </div>
            )}
          </div>

          {create.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
            </Alert>
          )}
        </div>
        <DialogFooter>
          <Button
            disabled={!customerId || !serviceId || !chosen || create.isPending}
            onClick={() =>
              chosen &&
              create.mutate({
                locationId,
                customerId,
                notes: notes || undefined,
                source: isWalkIn ? "WALK_IN" : "STAFF_BOOKED",
                services: [
                  {
                    serviceId,
                    staffId: chosen.staffId,
                    startAt: `${date}T${chosen.start}:00.000Z`,
                    addOnIds: [],
                  },
                ],
                recurrence: repeat ? { frequency, count } : undefined,
              })
            }
          >
            {create.isPending ? "Booking…" : "Book appointment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
