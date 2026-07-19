"use client";

import {
  StickyNote,
  Paperclip,
  Palette,
  FileSignature,
  Coins,
  Wallet,
  IdCard,
  Box,
  Star,
  MessageSquare,
  CalendarDays,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/layout/empty-state";
import { api } from "@/lib/trpc/client";

const ICONS = {
  note: StickyNote,
  file: Paperclip,
  color_formula: Palette,
  consent_form: FileSignature,
  loyalty: Coins,
  wallet: Wallet,
  membership: IdCard,
  package: Box,
  review: Star,
  communication: MessageSquare,
  appointment: CalendarDays,
} as const;

type TimelineEvent =
  | { type: "note"; at: Date | string; data: { id: string; body: string } }
  | { type: "file"; at: Date | string; data: { id: string; file: { originalFilename: string } } }
  | { type: "color_formula"; at: Date | string; data: { id: string; name: string } }
  | { type: "consent_form"; at: Date | string; data: { id: string; title: string; status: string } }
  | { type: "loyalty"; at: Date | string; data: { id: string; points: number; reason: string } }
  | { type: "wallet"; at: Date | string; data: { id: string; amountMinor: number; reason: string } }
  | {
      type: "membership";
      at: Date | string;
      data: { id: string; membershipPlan: { name: string } };
    }
  | { type: "package"; at: Date | string; data: { id: string; package: { name: string } } }
  | {
      type: "review";
      at: Date | string;
      data: { id: string; rating: number; comment: string | null };
    }
  | {
      type: "communication";
      at: Date | string;
      data: { id: string; channel: string; direction: string; subject: string | null };
    }
  | {
      type: "appointment";
      at: Date | string;
      data: { id: string; status: string; services: { service: { name: string } }[] };
    };

function summarize(event: TimelineEvent): string {
  switch (event.type) {
    case "note":
      return event.data.body;
    case "file":
      return `File added: ${event.data.file.originalFilename}`;
    case "color_formula":
      return `Color formula: ${event.data.name}`;
    case "consent_form":
      return `Consent form: ${event.data.title} (${event.data.status})`;
    case "loyalty":
      return `${event.data.points > 0 ? "+" : ""}${event.data.points} loyalty points — ${event.data.reason}`;
    case "wallet":
      return `${event.data.amountMinor > 0 ? "+" : ""}$${(event.data.amountMinor / 100).toFixed(2)} wallet — ${event.data.reason}`;
    case "membership":
      return `Membership: ${event.data.membershipPlan.name}`;
    case "package":
      return `Package: ${event.data.package.name}`;
    case "review":
      return `${event.data.rating}★ review${event.data.comment ? ` — ${event.data.comment}` : ""}`;
    case "communication":
      return `${event.data.channel} (${event.data.direction.toLowerCase()})${event.data.subject ? `: ${event.data.subject}` : ""}`;
    case "appointment":
      return `Appointment: ${event.data.services.map((s) => s.service.name).join(", ")} (${event.data.status})`;
  }
}

export function TimelineTab({ customerId }: { customerId: string }) {
  const timeline = api.customers.timeline.useQuery({ customerId });

  if (timeline.isLoading) {
    return (
      <div className="mt-3 flex max-w-lg flex-col gap-3">
        {[...Array(4)].map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  if (!timeline.data || timeline.data.length === 0) {
    return (
      <div className="mt-3">
        <EmptyState
          title="No activity yet"
          description="Notes, purchases, and communications will show up here."
        />
      </div>
    );
  }

  return (
    <ul className="mt-3 flex max-w-lg flex-col gap-3">
      {timeline.data.map((event) => {
        const Icon = ICONS[event.type];
        return (
          <li key={`${event.type}-${event.data.id}`} className="flex items-start gap-3 text-sm">
            <Icon className="text-muted-foreground mt-0.5 size-4 shrink-0" />
            <div>
              <p>{summarize(event)}</p>
              <p className="text-muted-foreground text-xs">
                {/* Appointment.startAt is naive UTC standing in for the location's wall-clock
                    time (phase-6-booking-engine.md §1); every other event's timestamp is a real
                    instant — only the former needs to skip the browser's local-timezone conversion. */}
                {new Date(event.at).toLocaleString(
                  [],
                  event.type === "appointment" ? { timeZone: "UTC" } : {},
                )}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
