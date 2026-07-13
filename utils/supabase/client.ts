import { createBrowserClient } from "@supabase/ssr";

/**
 * Supabase client for use inside Client Components (forms, event handlers,
 * anything running in the browser). Reads the two public env vars — safe
 * to expose, they're meant to ship in browser code.
 *
 * NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (not ANON_KEY): Supabase is
 * migrating from the legacy JWT-based anon key to the new sb_publishable_…
 * key format; legacy anon keys are being phased out by end of 2026. Either
 * value works here functionally — if your project only has a legacy anon
 * key so far, paste that value into this same env var name.
 */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
  );
}