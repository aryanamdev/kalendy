"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Filter,
  BookmarkPlus,
  Bookmark,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { PageHeader } from "@/components/layout/page-header";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";
import { toast } from "sonner";
import { BookingDialog } from "../appointments/booking-dialog";
import { AppointmentDetailDialog } from "../appointments/appointment-detail-dialog";
import { DayGrid, flattenBlocks } from "./day-grid";
import { WeekGrid, weekDays } from "./week-grid";
import { MonthGrid, monthCells } from "./month-grid";

type ViewMode = "DAY" | "WEEK" | "MONTH";
type GroupBy = "STAFF" | "ROOM";
const STATUS_OPTIONS = [
  "SCHEDULED",
  "CONFIRMED",
  "CHECKED_IN",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function shiftAnchor(anchorIso: string, mode: ViewMode, direction: 1 | -1): string {
  const d = new Date(`${anchorIso}T00:00:00.000Z`);
  if (mode === "DAY") d.setUTCDate(d.getUTCDate() + direction);
  else if (mode === "WEEK") d.setUTCDate(d.getUTCDate() + direction * 7);
  else d.setUTCMonth(d.getUTCMonth() + direction);
  return d.toISOString().slice(0, 10);
}

function formatMinor(minor: number): string {
  return (minor / 100).toLocaleString(undefined, { style: "currency", currency: "USD" });
}

export default function CalendarPage() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const locations = api.locations.list.useQuery();
  const [locationId, setLocationId] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("DAY");
  const [groupBy, setGroupBy] = useState<GroupBy>("STAFF");
  const [anchorDate, setAnchorDate] = useState(todayIso());
  const [staffFilter, setStaffFilter] = useState<string[]>([]);
  const [roomFilter, setRoomFilter] = useState<string[]>([]);
  const [serviceFilter, setServiceFilter] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [detailAppointmentId, setDetailAppointmentId] = useState<string | null>(null);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [saveViewOpen, setSaveViewOpen] = useState(false);
  const [saveViewName, setSaveViewName] = useState("");

  const permissions = org.data?.permissions ?? [];
  const canCreate = permissions.includes("appointments:create");
  const canEdit = permissions.includes("appointments:update");
  const canCancelAny = permissions.includes("appointments:cancel:any");
  const canManageViews = permissions.includes("calendar_views:manage");

  useEffect(() => {
    if (!locationId && locations.data && locations.data.length > 0) {
      setLocationId(locations.data.find((l) => l.isPrimary)?.id ?? locations.data[0]!.id);
    }
  }, [locations.data, locationId]);

  const staff = api.staff.list.useQuery();
  const rooms = api.resources.listRooms.useQuery({ locationId }, { enabled: !!locationId });
  const services = api.services.list.useQuery();
  const savedViews = api.calendarViews.list.useQuery();

  const { from, to } = useMemo(() => {
    if (viewMode === "DAY") return { from: anchorDate, to: anchorDate };
    if (viewMode === "WEEK") {
      const days = weekDays(anchorDate);
      return { from: days[0]!, to: days[6]! };
    }
    const cells = monthCells(anchorDate);
    return { from: cells[0]!, to: cells[cells.length - 1]! };
  }, [viewMode, anchorDate]);

  const appointments = api.appointments.listRange.useQuery(
    {
      locationId,
      from,
      to,
      staffIds: staffFilter.length ? staffFilter : undefined,
      roomIds: roomFilter.length ? roomFilter : undefined,
      serviceIds: serviceFilter.length ? serviceFilter : undefined,
      statuses: statusFilter.length ? (statusFilter as never) : undefined,
    },
    { enabled: !!locationId },
  );

  const occupancy = api.appointments.occupancy.useQuery(
    { locationId, from, to },
    { enabled: !!locationId && viewMode === "MONTH" },
  );
  const revenue = api.appointments.revenueSummary.useQuery(
    { locationId, from, to },
    { enabled: !!locationId && viewMode !== "MONTH" },
  );

  const invalidateAll = () => {
    void utils.appointments.listRange.invalidate();
    void utils.appointments.occupancy.invalidate();
    void utils.appointments.revenueSummary.invalidate();
  };

  const moveMutation = api.appointments.moveService.useMutation({
    onSuccess: invalidateAll,
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const resizeMutation = api.appointments.resizeService.useMutation({
    onSuccess: invalidateAll,
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const bulkCancelMutation = api.appointments.bulkCancel.useMutation({
    onSuccess: (result) => {
      invalidateAll();
      setSelected(new Set());
      toast.success(`Cancelled ${result.count} appointment${result.count === 1 ? "" : "s"}.`);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const createViewMutation = api.calendarViews.create.useMutation({
    onSuccess: () => {
      void utils.calendarViews.list.invalidate();
      setSaveViewOpen(false);
      setSaveViewName("");
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const deleteViewMutation = api.calendarViews.delete.useMutation({
    onSuccess: () => void utils.calendarViews.list.invalidate(),
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const blocks = useMemo(
    () => flattenBlocks(appointments.data, groupBy),
    [appointments.data, groupBy],
  );

  const resources = useMemo(() => {
    if (groupBy === "STAFF") {
      return (staff.data ?? []).map((s) => ({ id: s.id, name: s.member.user.name ?? "Unnamed" }));
    }
    const base = (rooms.data ?? []).map((r) => ({ id: r.id, name: r.name }));
    return blocks.some((b) => b.resourceId === "__unassigned__")
      ? [...base, { id: "__unassigned__", name: "No room" }]
      : base;
  }, [groupBy, staff.data, rooms.data, blocks]);

  const appointmentIdByService = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of blocks) map.set(b.serviceId, b.appointmentId);
    return map;
  }, [blocks]);

  const countByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of blocks) {
      const day = b.startAt.toISOString().slice(0, 10);
      map.set(day, (map.get(day) ?? 0) + 1);
    }
    return map;
  }, [blocks]);

  const occupancyByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of occupancy.data ?? []) map.set(row.date, row.ratio);
    return map;
  }, [occupancy.data]);

  function toggleSelect(serviceId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(serviceId)) next.delete(serviceId);
      else next.add(serviceId);
      return next;
    });
  }

  function applySavedView(view: NonNullable<typeof savedViews.data>[number]) {
    setViewMode(view.viewMode);
    setGroupBy(view.groupBy);
    const f = (view.filters ?? {}) as {
      staffIds?: string[];
      roomIds?: string[];
      serviceIds?: string[];
      statuses?: string[];
    };
    setStaffFilter(f.staffIds ?? []);
    setRoomFilter(f.roomIds ?? []);
    setServiceFilter(f.serviceIds ?? []);
    setStatusFilter(f.statuses ?? []);
  }

  useEffect(() => {
    function handler(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft") setAnchorDate((d) => shiftAnchor(d, viewMode, -1));
      else if (e.key === "ArrowRight") setAnchorDate((d) => shiftAnchor(d, viewMode, 1));
      else if (e.key.toLowerCase() === "t") setAnchorDate(todayIso());
      else if (e.key.toLowerCase() === "n" && canCreate) setBookingOpen(true);
      else if (e.key === "Escape") {
        setSelected(new Set());
        setDetailAppointmentId(null);
      }
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [viewMode, canCreate]);

  const isLoading =
    appointments.isLoading || staff.isLoading || (groupBy === "ROOM" && rooms.isLoading);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Calendar"
        description="Drag to move, resize to change duration, shift/cmd-click to multi-select."
        action={
          canCreate ? (
            <Button onClick={() => setBookingOpen(true)} disabled={!locationId}>
              <Plus className="size-3.5" />
              Book appointment
            </Button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <Select
          value={locationId}
          onValueChange={(v) => setLocationId(v as string)}
          items={locations.data?.map((l) => ({ label: l.name, value: l.id }))}
        >
          <SelectTrigger className="w-48">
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

        <Tabs value={viewMode} onValueChange={(v) => setViewMode(v as ViewMode)}>
          <TabsList>
            <TabsTrigger value="DAY">Day</TabsTrigger>
            <TabsTrigger value="WEEK">Week</TabsTrigger>
            <TabsTrigger value="MONTH">Month</TabsTrigger>
          </TabsList>
        </Tabs>

        {viewMode !== "MONTH" && (
          <Tabs value={groupBy} onValueChange={(v) => setGroupBy(v as GroupBy)}>
            <TabsList>
              <TabsTrigger value="STAFF">Staff</TabsTrigger>
              <TabsTrigger value="ROOM">Room</TabsTrigger>
            </TabsList>
          </Tabs>
        )}

        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            onClick={() => setAnchorDate((d) => shiftAnchor(d, viewMode, -1))}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button variant="outline" onClick={() => setAnchorDate(todayIso())}>
            Today
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={() => setAnchorDate((d) => shiftAnchor(d, viewMode, 1))}
          >
            <ChevronRight className="size-4" />
          </Button>
          {viewMode === "DAY" && (
            <Input
              type="date"
              className="w-40"
              value={anchorDate}
              onChange={(e) => setAnchorDate(e.target.value)}
            />
          )}
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" />}>
            <Filter className="size-3.5" />
            Filters
            {staffFilter.length + roomFilter.length + serviceFilter.length + statusFilter.length >
              0 && (
              <span className="bg-primary text-primary-foreground ml-1 rounded-full px-1.5 text-xs">
                {staffFilter.length +
                  roomFilter.length +
                  serviceFilter.length +
                  statusFilter.length}
              </span>
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent className="max-h-80 overflow-y-auto">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Staff</DropdownMenuLabel>
              {staff.data?.map((s) => (
                <DropdownMenuCheckboxItem
                  key={s.id}
                  checked={staffFilter.includes(s.id)}
                  onCheckedChange={(checked) =>
                    setStaffFilter((prev) =>
                      checked ? [...prev, s.id] : prev.filter((id) => id !== s.id),
                    )
                  }
                >
                  {s.member.user.name}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Services</DropdownMenuLabel>
              {services.data?.map((s) => (
                <DropdownMenuCheckboxItem
                  key={s.id}
                  checked={serviceFilter.includes(s.id)}
                  onCheckedChange={(checked) =>
                    setServiceFilter((prev) =>
                      checked ? [...prev, s.id] : prev.filter((id) => id !== s.id),
                    )
                  }
                >
                  {s.name}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Status</DropdownMenuLabel>
              {STATUS_OPTIONS.map((status) => (
                <DropdownMenuCheckboxItem
                  key={status}
                  checked={statusFilter.includes(status)}
                  onCheckedChange={(checked) =>
                    setStatusFilter((prev) =>
                      checked ? [...prev, status] : prev.filter((s) => s !== status),
                    )
                  }
                >
                  {status}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuGroup>
            {(staffFilter.length ||
              roomFilter.length ||
              serviceFilter.length ||
              statusFilter.length) > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => {
                    setStaffFilter([]);
                    setRoomFilter([]);
                    setServiceFilter([]);
                    setStatusFilter([]);
                  }}
                >
                  Clear filters
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" />}>
            <Bookmark className="size-3.5" />
            Saved views
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {savedViews.data?.length === 0 && (
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-muted-foreground font-normal">
                  No saved views yet
                </DropdownMenuLabel>
              </DropdownMenuGroup>
            )}
            {savedViews.data?.map((view) => (
              <DropdownMenuItem
                key={view.id}
                className="flex items-center justify-between gap-2"
                onClick={() => applySavedView(view)}
              >
                {view.name}
                {canManageViews && (
                  <Trash2
                    className="text-muted-foreground hover:text-destructive size-3.5"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteViewMutation.mutate({ viewId: view.id });
                    }}
                  />
                )}
              </DropdownMenuItem>
            ))}
            {canManageViews && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setSaveViewOpen(true)}>
                  <BookmarkPlus className="size-3.5" />
                  Save current view
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        {revenue.data && viewMode !== "MONTH" && (
          <div className="text-muted-foreground ml-auto text-sm">
            Booked revenue:{" "}
            <span className="text-foreground font-medium">
              {formatMinor(revenue.data.revenueMinor)}
            </span>
          </div>
        )}
      </div>

      {isLoading ? (
        <Skeleton className="h-96 w-full" />
      ) : viewMode === "MONTH" ? (
        <MonthGrid
          anchorIso={anchorDate}
          days={monthCells(anchorDate)}
          countByDay={countByDay}
          occupancyByDay={occupancyByDay}
          onSelectDay={(day) => {
            setAnchorDate(day);
            setViewMode("DAY");
          }}
        />
      ) : viewMode === "WEEK" ? (
        <WeekGrid
          days={weekDays(anchorDate)}
          resources={resources}
          blocks={blocks}
          selected={selected}
          onToggleSelect={toggleSelect}
          onOpen={setDetailAppointmentId}
          onMove={(serviceId, resourceId, startAtIso) =>
            moveMutation.mutate({
              appointmentServiceId: serviceId,
              staffId: groupBy === "STAFF" ? resourceId : undefined,
              roomId:
                groupBy === "ROOM"
                  ? resourceId === "__unassigned__"
                    ? null
                    : resourceId
                  : undefined,
              startAt: startAtIso,
            })
          }
          canEdit={canEdit}
        />
      ) : (
        <DayGrid
          date={anchorDate}
          resources={resources}
          blocks={blocks}
          selected={selected}
          onToggleSelect={toggleSelect}
          onOpen={setDetailAppointmentId}
          onMove={(serviceId, resourceId, startAtIso) =>
            moveMutation.mutate({
              appointmentServiceId: serviceId,
              staffId: groupBy === "STAFF" ? resourceId : undefined,
              roomId:
                groupBy === "ROOM"
                  ? resourceId === "__unassigned__"
                    ? null
                    : resourceId
                  : undefined,
              startAt: startAtIso,
            })
          }
          onResize={(serviceId, endAtIso) =>
            resizeMutation.mutate({ appointmentServiceId: serviceId, endAt: endAtIso })
          }
          canEdit={canEdit}
        />
      )}

      {selected.size > 0 && (
        <div className="bg-card ring-border fixed bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full px-4 py-2 shadow-lg ring-1">
          <span className="text-sm">{selected.size} selected</span>
          {canCancelAny && (
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                const appointmentIds = [
                  ...new Set([...selected].map((id) => appointmentIdByService.get(id)!)),
                ];
                bulkCancelMutation.mutate({ appointmentIds });
              }}
            >
              Cancel {selected.size}
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            <X className="size-3.5" />
          </Button>
        </div>
      )}

      {locationId && (
        <BookingDialog
          open={bookingOpen}
          onOpenChange={setBookingOpen}
          locationId={locationId}
          defaultDate={anchorDate}
        />
      )}
      {detailAppointmentId && (
        <AppointmentDetailDialog
          appointmentId={detailAppointmentId}
          open={!!detailAppointmentId}
          onOpenChange={(open) => !open && setDetailAppointmentId(null)}
        />
      )}

      <Dialog open={saveViewOpen} onOpenChange={setSaveViewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save current view</DialogTitle>
          </DialogHeader>
          <Input
            placeholder="View name"
            value={saveViewName}
            onChange={(e) => setSaveViewName(e.target.value)}
          />
          <DialogFooter>
            <Button
              disabled={!saveViewName.trim() || createViewMutation.isPending}
              onClick={() =>
                createViewMutation.mutate({
                  name: saveViewName.trim(),
                  viewMode,
                  groupBy,
                  filters: {
                    staffIds: staffFilter,
                    roomIds: roomFilter,
                    serviceIds: serviceFilter,
                    statuses: statusFilter,
                  },
                })
              }
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
