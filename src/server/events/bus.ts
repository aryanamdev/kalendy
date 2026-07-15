/**
 * Domain events — ARCHITECTURE.md §8. Every event name here is also a legitimate audit-log
 * `action` value (src/server/audit.ts uses the same names) so "what happened" and "what got
 * logged" can't drift apart. This in-process implementation is correct for Phase 1's synchronous
 * workloads; a queue-backed implementation of the same interface is the upgrade path for Phase
 * 10+ (see ARCHITECTURE.md §17) — nothing that publishes an event needs to change when that
 * happens.
 */
export interface DomainEvents {
  "member.invited": {
    organizationId: string;
    invitedEmail: string;
    roleId: string;
    invitedByUserId: string;
  };
  "member.joined": { organizationId: string; userId: string; roleId: string };
  "member.removed": { organizationId: string; userId: string; removedByUserId: string };
  "member.role_changed": {
    organizationId: string;
    userId: string;
    oldRoleId: string;
    newRoleId: string;
    changedByUserId: string;
  };
  "ownership.transferred": { organizationId: string; fromUserId: string; toUserId: string };
  "subscription.trial_ending": { organizationId: string; trialEndsAt: string };
  "subscription.past_due": { organizationId: string };
  "security.new_login_location": { userId: string; ipAddress: string | null };
  "security.password_changed": { userId: string };
}

export type DomainEventName = keyof DomainEvents;

export interface EventBus {
  publish<E extends DomainEventName>(event: E, payload: DomainEvents[E]): Promise<void>;
  subscribe<E extends DomainEventName>(
    event: E,
    handler: (payload: DomainEvents[E]) => Promise<void> | void,
  ): void;
}

type AnyHandler = (payload: unknown) => Promise<void> | void;

class InProcessEventBus implements EventBus {
  private readonly handlers = new Map<DomainEventName, AnyHandler[]>();

  subscribe<E extends DomainEventName>(
    event: E,
    handler: (payload: DomainEvents[E]) => Promise<void> | void,
  ): void {
    const list = this.handlers.get(event) ?? [];
    list.push(handler as AnyHandler);
    this.handlers.set(event, list);
  }

  async publish<E extends DomainEventName>(event: E, payload: DomainEvents[E]): Promise<void> {
    const list = this.handlers.get(event) ?? [];
    for (const handler of list) {
      await handler(payload);
    }
  }
}

export const eventBus: EventBus = new InProcessEventBus();
