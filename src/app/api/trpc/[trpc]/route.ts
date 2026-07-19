import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter } from "@/server/api/root";
import { createContext } from "@/server/api/trpc";

function handler(req: Request) {
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext,
    // Unconditional — pre-launch audit (2026-07-18) found this only logged in development, so
    // every production server error (bug, DB failure, third-party API failure) vanished
    // silently. console.error still reaches the hosting platform's log aggregation in prod; swap
    // for a real error-tracking SDK call here once one is wired up, but never go back to no-op.
    onError: ({ path, error }) => {
      console.error(`tRPC failed on ${path ?? "<no-path>"}:`, error);
    },
  });
}

export { handler as GET, handler as POST };
