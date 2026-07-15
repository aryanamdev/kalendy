import "server-only";
import { headers } from "next/headers";
import { appRouter } from "./root";
import { createContext } from "./trpc";

/**
 * Server-side tRPC caller for React Server Components — calls procedures directly without an
 * HTTP round trip. Cookie-based session resolution still applies (readSessionTokenFromCookieHeader
 * reads the incoming request's Cookie header), so auth/org context behaves identically to a
 * client-issued call.
 */
export async function createServerCaller() {
  const headersList = await headers();
  const ctx = await createContext({
    req: new Request("http://localhost", { headers: headersList }),
    resHeaders: new Headers(),
  });
  return appRouter.createCaller(ctx);
}
