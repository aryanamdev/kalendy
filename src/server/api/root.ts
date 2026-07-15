import { createTRPCRouter, publicProcedure } from "@/server/api/trpc";

/**
 * Root router. Feature routers (auth, organizations, members, roles, billing, ...) are merged in
 * here as each is implemented — see docs/phase-1-foundation.md §3 for the full planned surface.
 */
export const appRouter = createTRPCRouter({
  system: createTRPCRouter({
    health: publicProcedure.query(() => ({
      status: "ok" as const,
      time: new Date().toISOString(),
    })),
  }),
});

export type AppRouter = typeof appRouter;
