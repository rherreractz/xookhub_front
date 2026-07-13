import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Session-refresh + route-protection logic, called from the root
 * `proxy.ts` (Next.js 16 renamed the middleware.ts file convention to
 * proxy.ts — this helper is named to match, so nothing in this project
 * still says "middleware" and confuses the two).
 *
 * "Thin Proxy" pattern: this layer only checks whether a valid session
 * exists and redirects if not. It does NOT do role/ownership checks or
 * DB lookups — those belong in Server Components / Route Handlers, closer
 * to the data. Two reasons:
 *   1. Next.js 16 restricts this network-boundary layer to lightweight
 *      work by design (it runs on every matched request).
 *   2. proxy.ts is explicitly NOT a full security boundary on its own —
 *      treat it as UX (redirect early so users don't see a flash of
 *      protected content), and re-verify the session server-side inside
 *      the protected layout too (see app/(dashboard)/layout.tsx).
 */

// Routes that must stay reachable without a session. Everything else in
// this app is currently the (dashboard) route group, so this allowlist is
// equivalent to "protect (dashboard)" — add new public routes here as they
// appear (a marketing page, a public docs page, etc.).
const PUBLIC_PATHS = ["/login", "/register", "/forgot-password"];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          // Cookies must land on a FRESH response built from the mutated
          // request, then be re-applied to it — reusing the original
          // `response` here would silently drop the refreshed session.
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // getUser() (never getSession()) — this sends a real request to
  // Supabase's Auth server to revalidate the token. getSession() only
  // reads the local cookie and can't be trusted here.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const publicPath = isPublicPath(pathname);

  if (!user && !publicPath) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // Logged-in users shouldn't land back on the auth screens.
  if (user && publicPath) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return response;
}