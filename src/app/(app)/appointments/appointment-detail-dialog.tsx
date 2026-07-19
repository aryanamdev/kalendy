"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

export function AppointmentDetailDialog({
  appointmentId,
  open,
  onOpenChange,
}: {
  appointmentId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const appointment = api.appointments.get.useQuery({ appointmentId }, { enabled: open });
  const [newStartAt, setNewStartAt] = useState("");
  const [cancelReason, setCancelReason] = useState("");

  const permissions = org.data?.permissions ?? [];
  const canUpdate = permissions.includes("appointments:update");
  const canCancel =
    permissions.includes("appointments:cancel:any") ||
    permissions.includes("appointments:cancel:own");

  const invalidate = async () => {
    await utils.appointments.list.invalidate();
    await utils.appointments.get.invalidate({ appointmentId });
  };

  const checkIn = api.appointments.checkIn.useMutation({ onSuccess: invalidate });
  const checkOut = api.appointments.checkOut.useMutation({ onSuccess: invalidate });
  const reschedule = api.appointments.reschedule.useMutation({
    onSuccess: async () => {
      await invalidate();
      setNewStartAt("");
    },
  });
  const cancel = api.appointments.cancel.useMutation({
    onSuccess: async () => {
      await invalidate();
      onOpenChange(false);
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Appointment</DialogTitle>
        </DialogHeader>
        {appointment.isLoading || !appointment.data ? (
          <Skeleton className="h-48 w-full" />
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">{appointment.data.customer.name}</p>
                <p className="text-muted-foreground text-sm">
                  {new Date(appointment.data.startAt).toLocaleString([], { timeZone: "UTC" })}
                </p>
              </div>
              <Badge variant="outline">{appointment.data.status}</Badge>
            </div>

            <ul className="flex flex-col gap-1 text-sm">
              {appointment.data.services.map((s) => (
                <li key={s.id} className="flex items-center justify-between">
                  <span>
                    {s.service.name} — {s.staff.member.user.name}
                  </span>
                  <span className="text-muted-foreground">${(s.priceMinor / 100).toFixed(2)}</span>
                </li>
              ))}
            </ul>

            {(checkIn.error ?? checkOut.error ?? reschedule.error ?? cancel.error) && (
              <Alert variant="destructive">
                <AlertDescription>
                  {getErrorMessage(
                    (checkIn.error ?? checkOut.error ?? reschedule.error ?? cancel.error)!,
                  )}
                </AlertDescription>
              </Alert>
            )}

            {canUpdate &&
              (appointment.data.status === "SCHEDULED" ||
                appointment.data.status === "CONFIRMED") && (
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={checkIn.isPending}
                    onClick={() => checkIn.mutate({ appointmentId })}
                  >
                    Check in
                  </Button>
                </div>
              )}
            {canUpdate && appointment.data.status === "CHECKED_IN" && (
              <Button
                variant="outline"
                size="sm"
                disabled={checkOut.isPending}
                onClick={() => checkOut.mutate({ appointmentId })}
              >
                Check out
              </Button>
            )}

            {canUpdate &&
              appointment.data.status !== "CANCELLED" &&
              appointment.data.status !== "COMPLETED" && (
                <FormField id="reschedule-time" label="Reschedule to">
                  <div className="flex gap-2">
                    <Input
                      id="reschedule-time"
                      type="datetime-local"
                      value={newStartAt}
                      onChange={(e) => setNewStartAt(e.target.value)}
                    />
                    <Button
                      variant="outline"
                      disabled={!newStartAt || reschedule.isPending}
                      onClick={() =>
                        reschedule.mutate({ appointmentId, newStartAt: `${newStartAt}:00.000Z` })
                      }
                    >
                      Move
                    </Button>
                  </div>
                </FormField>
              )}

            {canCancel &&
              appointment.data.status !== "CANCELLED" &&
              appointment.data.status !== "COMPLETED" && (
                <FormField id="cancel-reason" label="Cancel">
                  <div className="flex gap-2">
                    <Input
                      id="cancel-reason"
                      placeholder="Reason (optional)"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                    />
                    <Button
                      variant="destructive"
                      disabled={cancel.isPending}
                      onClick={() =>
                        cancel.mutate({ appointmentId, reason: cancelReason || undefined })
                      }
                    >
                      Cancel
                    </Button>
                  </div>
                </FormField>
              )}
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
