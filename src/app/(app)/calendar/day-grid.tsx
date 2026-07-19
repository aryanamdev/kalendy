"use client";

import { useState } from "react";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/api/root";

// ponytail: fixed display window rather than deriving from each location's actual working hours
// per day — a booking outside 07:00–21:00 still exists and is listed, it just renders clipped to
// the window edge. Upgrade path: derive from Location.WorkingHour min/max across the visible range.
const WINDOW_START_MIN = 7 * 60;
const WINDOW_END_MIN = 21 * 60;
const STEP_MIN = 15;
const HOUR_PX = 64;
const PX_PER_MIN = HOUR_PX / 60;

const STATUS_TONE: Record<string, string> = {
  SCHEDULED: "bg-card border-border",
  CONFIRMED: "bg-card border-border",
  CHECKED_IN: "bg-primary/15 border-primary/50",
  COMPLETED: "bg-muted border-border opacity-70",
  CANCELLED: "bg-destructive/10 border-destructive/30 opacity-50 line-through",
  NO_SHOW: "bg-destructive/10 border-destructive/30 opacity-50",
};

type AppointmentWithServices = inferRouterOutputs<AppRouter>["appointments"]["listRange"][number];

export interface CalendarBlock {
  serviceId: string;
  appointmentId: string;
  resourceId: string;
  serviceName: string;
  customerName: string;
  status: string;
  startAt: Date;
  endAt: Date;
}

export function flattenBlocks(
  appointments: AppointmentWithServices[] | undefined,
  groupBy: "STAFF" | "ROOM",
): CalendarBlock[] {
  const blocks: CalendarBlock[] = [];
  for (const appt of appointments ?? []) {
    for (const svc of appt.services) {
      const resourceId = groupBy === "STAFF" ? svc.staffId : (svc.roomId ?? "__unassigned__");
      blocks.push({
        serviceId: svc.id,
        appointmentId: appt.id,
        resourceId,
        serviceName: svc.service.name,
        customerName: appt.customer.name,
        status: svc.status,
        startAt: new Date(svc.startAt),
        endAt: new Date(svc.endAt),
      });
    }
  }
  return blocks;
}

function minutesSinceMidnightUTC(date: Date): number {
  return date.getUTCHours() * 60 + date.getUTCMinutes();
}

function fmtTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
}

export function DayGrid({
  date,
  resources,
  blocks,
  selected,
  onToggleSelect,
  onOpen,
  onMove,
  onResize,
  canEdit,
}: {
  date: string;
  resources: { id: string; name: string }[];
  blocks: CalendarBlock[];
  selected: Set<string>;
  onToggleSelect: (serviceId: string) => void;
  onOpen: (appointmentId: string) => void;
  onMove: (serviceId: string, resourceId: string, startAtIso: string) => void;
  onResize: (serviceId: string, endAtIso: string) => void;
  canEdit: boolean;
}) {
  const [resizing, setResizing] = useState<{ serviceId: string; previewMinutes: number } | null>(
    null,
  );

  const rows = (WINDOW_END_MIN - WINDOW_START_MIN) / STEP_MIN;
  const totalHeight = (WINDOW_END_MIN - WINDOW_START_MIN) * PX_PER_MIN;

  function handleResizePointerDown(e: React.PointerEvent, block: CalendarBlock) {
    if (!canEdit) return;
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const startDuration = (block.endAt.getTime() - block.startAt.getTime()) / 60000;
    setResizing({ serviceId: block.serviceId, previewMinutes: startDuration });

    function onPointerMove(ev: PointerEvent) {
      const deltaMin = Math.round((ev.clientY - startY) / PX_PER_MIN / STEP_MIN) * STEP_MIN;
      const next = Math.max(STEP_MIN, startDuration + deltaMin);
      setResizing({ serviceId: block.serviceId, previewMinutes: next });
    }
    function onPointerUp(ev: PointerEvent) {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      const deltaMin = Math.round((ev.clientY - startY) / PX_PER_MIN / STEP_MIN) * STEP_MIN;
      const next = Math.max(STEP_MIN, startDuration + deltaMin);
      setResizing(null);
      if (next !== startDuration) {
        const endAt = new Date(block.startAt.getTime() + next * 60000);
        onResize(block.serviceId, endAt.toISOString());
      }
    }
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  }

  return (
    <div className="ring-border flex overflow-x-auto rounded-md ring-1">
      <div className="bg-card sticky left-0 z-10 w-14 shrink-0 border-r">
        <div className="h-8 border-b" />
        <div className="relative" style={{ height: totalHeight }}>
          {Array.from({ length: rows / 4 + 1 }).map((_, i) => (
            <div
              key={i}
              className="text-muted-foreground absolute right-2 -translate-y-1/2 text-xs"
              style={{ top: i * HOUR_PX }}
            >
              {String((WINDOW_START_MIN / 60 + i) % 24).padStart(2, "0")}:00
            </div>
          ))}
        </div>
      </div>

      {resources.map((resource) => (
        <div key={resource.id} className="min-w-40 flex-1 border-r last:border-r-0">
          <div className="bg-card sticky top-0 z-10 flex h-8 items-center border-b px-2 text-xs font-medium">
            {resource.name}
          </div>
          <div className="relative" style={{ height: totalHeight }}>
            {Array.from({ length: rows }).map((_, i) => {
              const slotMinute = WINDOW_START_MIN + i * STEP_MIN;
              const slotStart = new Date(`${date}T00:00:00.000Z`);
              slotStart.setUTCMinutes(slotMinute);
              return (
                <div
                  key={i}
                  data-resource-id={resource.id}
                  data-start-at={slotStart.toISOString()}
                  className={`absolute w-full ${i % 4 === 0 ? "border-t" : ""}`}
                  style={{ top: i * STEP_MIN * PX_PER_MIN, height: STEP_MIN * PX_PER_MIN }}
                  onDragOver={(e) => canEdit && e.preventDefault()}
                  onDrop={(e) => {
                    if (!canEdit) return;
                    e.preventDefault();
                    const serviceId = e.dataTransfer.getData("text/plain");
                    if (serviceId) onMove(serviceId, resource.id, slotStart.toISOString());
                  }}
                />
              );
            })}

            {blocks
              .filter((b) => b.resourceId === resource.id)
              .map((block) => {
                const startMin = minutesSinceMidnightUTC(block.startAt);
                const isResizingThis = resizing?.serviceId === block.serviceId;
                const durationMin = isResizingThis
                  ? resizing.previewMinutes
                  : (block.endAt.getTime() - block.startAt.getTime()) / 60000;
                const top = (startMin - WINDOW_START_MIN) * PX_PER_MIN;
                const height = Math.max(durationMin * PX_PER_MIN, 18);
                const isSelected = selected.has(block.serviceId);

                return (
                  <div
                    key={block.serviceId}
                    draggable={canEdit}
                    onDragStart={(e) => e.dataTransfer.setData("text/plain", block.serviceId)}
                    onClick={(e) => {
                      if (e.ctrlKey || e.metaKey || e.shiftKey) {
                        onToggleSelect(block.serviceId);
                      } else {
                        onOpen(block.appointmentId);
                      }
                    }}
                    className={`absolute right-0.5 left-0.5 cursor-pointer overflow-hidden rounded border px-1.5 py-0.5 text-xs shadow-none transition-shadow ${STATUS_TONE[block.status] ?? "bg-card border-border"} ${isSelected ? "ring-primary ring-2" : ""}`}
                    style={{ top, height }}
                  >
                    <p className="truncate font-medium">{block.customerName}</p>
                    <p className="text-muted-foreground truncate">
                      {fmtTime(block.startAt)} · {block.serviceName}
                    </p>
                    {canEdit && (
                      <div
                        role="presentation"
                        onPointerDown={(e) => handleResizePointerDown(e, block)}
                        className="absolute right-0 bottom-0 left-0 h-1.5 cursor-ns-resize"
                      />
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      ))}
    </div>
  );
}
