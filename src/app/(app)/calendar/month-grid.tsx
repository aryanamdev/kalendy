"use client";

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Full weeks covering the month, Monday-start, so the grid is always a clean 5-6 row rectangle. */
export function monthCells(anchorIso: string): string[] {
  const anchor = new Date(`${anchorIso}T00:00:00.000Z`);
  const firstOfMonth = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1));
  const start = new Date(firstOfMonth.getTime() - ((firstOfMonth.getUTCDay() + 6) % 7) * 86400000);
  const lastOfMonth = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0));
  const end = new Date(
    lastOfMonth.getTime() + (7 - ((lastOfMonth.getUTCDay() + 6) % 7) - 1) * 86400000,
  );

  const days: string[] = [];
  for (let d = start; d <= end; d = new Date(d.getTime() + 86400000)) {
    days.push(isoDay(d));
  }
  return days;
}

export function MonthGrid({
  anchorIso,
  days,
  countByDay,
  occupancyByDay,
  onSelectDay,
}: {
  anchorIso: string;
  days: string[];
  countByDay: Map<string, number>;
  occupancyByDay: Map<string, number>;
  onSelectDay: (date: string) => void;
}) {
  const currentMonth = new Date(`${anchorIso}T00:00:00.000Z`).getUTCMonth();

  return (
    <div className="ring-border grid grid-cols-7 gap-px overflow-hidden rounded-md ring-1">
      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label) => (
        <div
          key={label}
          className="bg-card text-muted-foreground p-2 text-center text-xs font-medium"
        >
          {label}
        </div>
      ))}
      {days.map((day) => {
        const inMonth = new Date(`${day}T00:00:00.000Z`).getUTCMonth() === currentMonth;
        const ratio = occupancyByDay.get(day) ?? 0;
        const count = countByDay.get(day) ?? 0;
        return (
          <button
            key={day}
            type="button"
            onClick={() => onSelectDay(day)}
            className={`hover:ring-primary flex min-h-24 flex-col items-start gap-1 p-2 text-left transition-shadow hover:ring-1 hover:ring-inset ${inMonth ? "bg-card" : "bg-muted/40"}`}
            style={{
              backgroundColor:
                ratio > 0
                  ? `color-mix(in oklch, var(--primary) ${Math.round(ratio * 60)}%, var(--card))`
                  : undefined,
            }}
          >
            <span className={`text-xs ${inMonth ? "" : "text-muted-foreground"}`}>
              {Number(day.slice(8, 10))}
            </span>
            {count > 0 && (
              <span className="text-muted-foreground text-xs">
                {count} booking{count === 1 ? "" : "s"}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
