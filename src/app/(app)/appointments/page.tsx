"use client";

import { useEffect, useState } from "react";
import { Plus, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { api } from "@/lib/trpc/client";
import { BookingDialog } from "./booking-dialog";
import { AppointmentDetailDialog } from "./appointment-detail-dialog";

const STATUS_VARIANT: Record<string, "outline" | "secondary" | "destructive"> = {
  SCHEDULED: "outline",
  CONFIRMED: "outline",
  CHECKED_IN: "secondary",
  COMPLETED: "secondary",
  CANCELLED: "destructive",
  NO_SHOW: "destructive",
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function AppointmentsPage() {
  const org = api.organizations.get.useQuery();
  const locations = api.locations.list.useQuery();
  const [locationId, setLocationId] = useState("");
  const [date, setDate] = useState(todayIso());
  const [bookingOpen, setBookingOpen] = useState(false);
  const [selectedAppointmentId, setSelectedAppointmentId] = useState<string | null>(null);
  const canCreate = org.data?.permissions.includes("appointments:create") ?? false;

  useEffect(() => {
    if (!locationId && locations.data && locations.data.length > 0) {
      setLocationId(locations.data.find((l) => l.isPrimary)?.id ?? locations.data[0]!.id);
    }
  }, [locations.data, locationId]);

  const appointments = api.appointments.list.useQuery(
    { locationId, date },
    { enabled: !!locationId },
  );

  const grouped = new Map<string, typeof appointments.data>();
  for (const appt of appointments.data ?? []) {
    for (const svc of appt.services) {
      const key = svc.staff.member.user.name;
      grouped.set(key, [...(grouped.get(key) ?? []), appt]);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Appointments"
        description="Today's bookings, by staff member."
        action={
          canCreate ? (
            <Button onClick={() => setBookingOpen(true)} disabled={!locationId}>
              <Plus className="size-3.5" />
              Book appointment
            </Button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-end gap-3">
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
        <Input
          type="date"
          className="w-44"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </div>

      {appointments.isLoading ? (
        <div className="flex flex-col gap-3">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-16 w-full max-w-2xl" />
          ))}
        </div>
      ) : (appointments.data?.length ?? 0) === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No appointments for this day"
          action={
            canCreate ? (
              <Button onClick={() => setBookingOpen(true)}>Book appointment</Button>
            ) : undefined
          }
        />
      ) : (
        <div className="flex max-w-2xl flex-col gap-6">
          {[...grouped.entries()].map(([staffName, list]) => (
            <div key={staffName} className="flex flex-col gap-2">
              <h2 className="text-sm font-medium">{staffName}</h2>
              <div className="flex flex-col gap-2">
                {list?.map((appt) => (
                  <Card
                    key={appt.id}
                    className="hover:bg-muted/50 cursor-pointer transition-colors"
                    onClick={() => setSelectedAppointmentId(appt.id)}
                  >
                    <CardContent className="flex items-center justify-between gap-2 py-3">
                      <div>
                        <p className="text-sm font-medium">{appt.customer.name}</p>
                        <p className="text-muted-foreground text-xs">
                          {new Date(appt.startAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                            // This app stores naive UTC timestamps as wall-clock time at the
                            // location (phase-6-booking-engine.md §1) — the browser's local
                            // timezone must not re-interpret it, or a 9am booking shows as 2:30pm.
                            timeZone: "UTC",
                          })}{" "}
                          · {appt.services.map((s) => s.service.name).join(", ")}
                        </p>
                      </div>
                      <Badge variant={STATUS_VARIANT[appt.status] ?? "outline"}>
                        {appt.status}
                      </Badge>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {locationId && (
        <BookingDialog
          open={bookingOpen}
          onOpenChange={setBookingOpen}
          locationId={locationId}
          defaultDate={date}
        />
      )}
      {selectedAppointmentId && (
        <AppointmentDetailDialog
          appointmentId={selectedAppointmentId}
          open={!!selectedAppointmentId}
          onOpenChange={(open) => !open && setSelectedAppointmentId(null)}
        />
      )}
    </div>
  );
}
