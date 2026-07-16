import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { readSessionTokenFromCookieHeader, resolveSessionAndUser } from "@/server/auth/session";
import { can, type PermissionKey } from "@/lib/permissions";

export interface CreateContextOptions {
  req: Request;
  resHeaders: Headers;
}

/**
 * Request context. `resHeaders` lets procedures set cookies (credentials login/logout — see
 * src/features/auth/server/router.ts) from within the fetch adapter, the same mechanism
 * Route Handlers use. See docs/ARCHITECTURE.md §7 for the procedure hierarchy this file builds.
 *
 * Only depends on `req`/`resHeaders`, not the fetch adapter's full context-options shape, so the
 * RSC-side caller (src/server/api/caller.ts) can build a context without fabricating adapter
 * internals it doesn't have.
 */
export async function createContext({ req, resHeaders }: CreateContextOptions) {
  const sessionToken = readSessionTokenFromCookieHeader(req.headers.get("cookie"));
  const session = sessionToken ? await resolveSessionAndUser(sessionToken) : null;

  return {
    req,
    resHeaders,
    db,
    session,
    user: session?.user ?? null,
  };
}

export type Context = Awaited<ReturnType<typeof createContext>>;

const t = initTRPC.context<Context>().create({
  transformer: superjson,
});

export const createTRPCRouter = t.router;
export const middleware = t.middleware;

/** No session required. */
export const publicProcedure = t.procedure;

/** Valid, active-user session required. */
export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "You must be signed in." });
  }
  if (ctx.user.status !== "ACTIVE") {
    throw new TRPCError({ code: "FORBIDDEN", message: "This account is suspended." });
  }
  return next({ ctx: { ...ctx, user: ctx.user, session: ctx.session! } });
});

/**
 * Valid session + an active organization membership required. `ctx.db` is replaced with the
 * tenant-scoped, RLS-backed client for the caller's active organization (ARCHITECTURE.md §2) —
 * feature routers reached through this procedure never see another tenant's rows, at either
 * layer, even by omission.
 */
export const orgProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  const organizationId = ctx.session.activeOrganizationId;
  if (!organizationId) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "No active organization selected.",
    });
  }

  // The membership lookup itself must run *inside* the RLS session context, not before it:
  // OrganizationMember sits behind strict tenant-isolation RLS with no bypass (ARCHITECTURE.md
  // §2), so a lookup on the raw, unscoped `db` would silently see zero rows and this procedure
  // would reject every caller as "not a member" — including legitimate ones.
  return withOrgContext(organizationId, async (scopedDb) => {
    // findFirst, not findUnique: the tenant-scoping extension's findUnique path (tenant-scope.ts)
    // only supports lookup by primary key "id" (it does a verify-then-act by id); the natural key
    // here is the compound organizationId+userId unique, so findFirst (which the extension
    // handles by ANDing organizationId into the where clause) is the correct op.
    const member = await scopedDb.organizationMember.findFirst({
      where: { userId: ctx.user.id },
      include: {
        organization: true,
        role: { include: { permissions: { include: { permission: true } } } },
      },
    });

    if (!member || member.status !== "ACTIVE" || member.organization.status !== "ACTIVE") {
      throw new TRPCError({ code: "FORBIDDEN", message: "Not a member of this organization." });
    }

    const permissions = new Set(
      member.role.permissions.map((rp) => rp.permission.key),
    ) as Set<PermissionKey>;

    return next({
      ctx: {
        ...ctx,
        db: scopedDb,
        organization: member.organization,
        member,
        permissions,
      },
    });
  });
});

/** `orgProcedure` plus a permission check — the only sanctioned authorization gate (ARCHITECTURE.md §3). */
export function permissionProcedure(required: PermissionKey | readonly PermissionKey[]) {
  return orgProcedure.use(({ ctx, next }) => {
    if (!can(ctx.permissions, required)) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Missing required permission." });
    }
    return next({ ctx });
  });
}
