import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Nonce-based CSP — ARCHITECTURE.md §4 claims a hardened transport/security posture, but no
 * Content-Security-Policy was actually wired up. Follows Next.js's documented App Router CSP
 * recipe: a per-request nonce goes on the response's CSP header and is forwarded as a request
 * header so the root layout can read it; Next.js auto-applies the nonce to its own injected
 * scripts once it detects `nonce-` in the response CSP header — no manual `<script nonce>` tags
 * needed anywhere in this app since it has no inline scripts today.
 */
/**
 * Pre-launch audit (2026-07-18): the file-upload widget's browser-side PUT to the presigned S3
 * URL (src/components/files/file-upload-button.tsx) was silently blocked by `connect-src 'self'`
 * — the storage endpoint is a different origin (MinIO on :9000 in dev; a real S3/R2 host in
 * prod), so the fetch never even reached the network tab's request phase, it was blocked by the
 * browser before that. Same origin needs `img-src` too, for whenever uploaded images get an
 * inline `<img src>` preview.
 */
function storageOrigins(): string[] {
  const origins = new Set<string>();
  for (const envVar of ["STORAGE_ENDPOINT", "STORAGE_PUBLIC_URL"]) {
    const value = process.env[envVar];
    if (!value) continue;
    try {
      origins.add(new URL(value).origin);
    } catch {
      // Malformed env value — CSP just won't include it; the storage calls themselves will
      // fail loudly elsewhere, this isn't the place to validate env config.
    }
  }
  return [...origins];
}

export function middleware(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV === "development";
  const storage = storageOrigins().join(" ");

  const csp = [
    "default-src 'self'",
    // 'unsafe-eval' only in dev: Next.js's dev-mode React refresh runtime needs it; never shipped to prod.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${storage ? ` ${storage}` : ""}`,
    "font-src 'self' data:",
    `connect-src 'self'${storage ? ` ${storage}` : ""}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    // Skip static assets and image optimization — CSP on those responses is a no-op and just
    // adds header overhead.
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
