import { type NextRequest } from "next/server";

import { updateSession } from "@/utils/supabase/proxy";

/**
 * Root network-boundary file for Next.js 16. Named `proxy.ts` (NOT
 * `middleware.ts`) and exporting a function named `proxy` (NOT
 * `middleware`) — Next.js 16 renamed this file convention, and a
 * leftover middleware.ts is silently ignored (no build error, no route
 * protection). See: https://nextjs.org/docs/messages/middleware-to-proxy
 */
export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Run on every request EXCEPT static assets and the Next.js internals
     * below — matching Supabase's own recommended matcher.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};