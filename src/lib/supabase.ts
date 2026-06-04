import { createClient } from "@supabase/supabase-js";

// NOTE: Once Supabase is running locally, generate a strongly-typed Database
// schema with `npm run supabase:types` and pass it as the generic below:
//   createClient<Database>(url, anonKey, { ... })
// Until then we use the default `any` schema and rely on the explicit Row
// types in `@/types/database` for consumer code.

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  throw new Error(
    "Missing Supabase env vars. Copy .env.example to .env and fill VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.",
  );
}

export const supabase = createClient(url, anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    // Passthrough lock: skip the default Web Locks API coordination. The
    // default lock serializes auth reads/writes across tabs, but if a single
    // refresh stalls (slow network, hung background tab) the lock is held
    // indefinitely and every subsequent getSession()/refreshSession() call
    // hangs — which manifests as the app logging the user out on refresh.
    // For a single-user admin app the worst case of running two refreshes
    // concurrently is fine (the endpoint is idempotent).
    lock: async (_name, _timeout, fn) => fn(),
  },
});
