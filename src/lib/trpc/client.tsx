"use client";

import { useEffect, useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createTRPCReact, getQueryKey } from "@trpc/react-query";
import { httpBatchLink, loggerLink } from "@trpc/client";
import superjson from "superjson";
import type { AppRouter } from "@/server/api/root";
import { getQueryClient } from "./query-client";

export const api = createTRPCReact<AppRouter>();

function getBaseUrl() {
  if (typeof window !== "undefined") return "";
  if (process.env["VERCEL_URL"]) return `https://${process.env["VERCEL_URL"]}`;
  return `http://localhost:${process.env["PORT"] ?? 3000}`;
}

export function TRPCReactProvider({ children }: { children: React.ReactNode }) {
  const queryClient = getQueryClient();
  const [trpcClient] = useState(() =>
    api.createClient({
      links: [
        loggerLink({
          enabled: (op) =>
            process.env.NODE_ENV === "development" ||
            (op.direction === "down" && op.result instanceof Error),
        }),
        httpBatchLink({
          url: `${getBaseUrl()}/api/trpc`,
          transformer: superjson,
          fetch(url, options) {
            return fetch(url, { ...options, credentials: "include" });
          },
        }),
      ],
    }),
  );

  useEffect(() => {
    // Pre-launch audit (2026-07-18): `organizations.get`'s `permissions` array drives what
    // every page renders/allows client-side. The app-wide 30s staleTime (query-client.ts) is
    // fine for most data, but a role change made by someone else takes up to that long to reach
    // this caller's own next render — the server always re-checks on the actual mutation, so
    // this is a UI-lag fix, not a security boundary, but a shorter window here narrows how long
    // the UI can show actions the server would now reject.
    queryClient.setQueryDefaults(getQueryKey(api.organizations.get), { staleTime: 5 * 1000 });
  }, [queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <api.Provider client={trpcClient} queryClient={queryClient}>
        {children}
      </api.Provider>
    </QueryClientProvider>
  );
}
