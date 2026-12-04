import { createClient } from "@supabase/supabase-js";

const url = import.meta.env["VITE_SUPABASE_URL"] as string | undefined;
const anonKey = import.meta.env["VITE_SUPABASE_ANON_KEY"] as string | undefined;

/** True when the external Supabase project (schema `hub`) is configured. */
export const isSupabaseConfigured = Boolean(url && anonKey);

function make(u: string, k: string) {
  return createClient(u, k, {
    db: { schema: "hub" },
    auth: { persistSession: true, autoRefreshToken: true },
  });
}

let client: ReturnType<typeof make> | null = null;

/** Browser Supabase client, or null while the database is not connected. */
export function getSupabase() {
  if (!url || !anonKey || typeof window === "undefined") return null;
  client ??= make(url, anonKey);
  return client;
}
