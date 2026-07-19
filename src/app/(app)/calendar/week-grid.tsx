"use client";

import type { CalendarBlock } from "./day-grid";

const STATUS_TONE: Record<string, string> = {
  SCHEDULED: "bg-card border-border",
  CONFIRMED: "bg-card border-border",
  CHECKED_IN: "bg-primary/15 border-primary/50",
  COMPLETED: "bg-muted border-border opacity-70",
  CANCELLED: "bg-destructive/10 border-destructive/30 opacity-50 line-through",
  NO_SHOW: "bg-destructive/10 border-destructive/30 opacity-50",
};

function fmtTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
}

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function weekDays(anchorIso: string): string[] {
  const anchor = new Date(`${anchorIso}T00:00:00.000Z`);
  const monday = new Date(anchor.getTime() - ((anchor.getUTCDay() + 6) % 7) * 86400000);
  return Array.from({ length: 7 }, (_, i) => isoDay(new Date(monday.getTime() + i * 86400000)));
}

export function WeekGrid({
  days,
  resources,
  blocks,
  selected,
  onToggleSelect,
  onOpen,
  onMove,
  canEdit,
}: {
  days: string[];
  resources: { id: string; name: string }[];
  blocks: CalendarBlock[];
  selected: Set<string>;
  onToggleSelect: (serviceId: string) => void;
  onOpen: (appointmentId: string) => void;
  onMove: (serviceId: string, resourceId: string, startAtIso: string) => void;
  canEdit: boolean;
}) {
  return (
    <div className="ring-border overflow-x-auto rounded-md ring-1">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            <th className="bg-card sticky left-0 z-10 w-32 border-r border-b p-2 text-left font-medium">
              {resources.length === 0 ? "—" : "Resource"}
            </th>
            {days.map((d) => (
              <th
                key={d}
                className="bg-card min-w-36 border-r border-b p-2 text-left font-medium last:border-r-0"
              >
                {new Date(`${d}T00:00:00.000Z`).toLocaleDateString([], {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  timeZone: "UTC",
                })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {resources.map((resource) => (
            <tr key={resource.id}>
              <td className="bg-card sticky left-0 z-10 border-r border-b p-2 align-top font-medium">
                {resource.name}
              </td>
              {days.map((day) => {
                const dayBlocks = blocks.filter(
                  (b) => b.resourceId === resource.id && isoDay(b.startAt) === day,
                );
                return (
                  <td
                    key={day}
                    data-resource-id={resource.id}
                    data-day={day}
                    className="border-r border-b p-1 align-top last:border-r-0"
                    onDragOver={(e) => canEdit && e.preventDefault()}
                    onDrop={(e) => {
                      if (!canEdit) return;
                      e.preventDefault();
                      const serviceId = e.dataTransfer.getData("text/plain");
                      const block = blocks.find((b) => b.serviceId === serviceId);
                      if (!block) return;
                      const hhmm = block.startAt.toISOString().slice(11, 16);
                      onMove(serviceId, resource.id, `${day}T${hhmm}:00.000Z`);
                    }}
                  >
                    <div className="flex flex-col gap-1">
                      {dayBlocks.map((block) => (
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
                          className={`cursor-pointer truncate rounded border px-1.5 py-0.5 ${STATUS_TONE[block.status] ?? "bg-card border-border"} ${selected.has(block.serviceId) ? "ring-primary ring-2" : ""}`}
                        >
                          {fmtTime(block.startAt)} {block.customerName}
                        </div>
                      ))}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
