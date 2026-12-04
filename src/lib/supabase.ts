import { createClient } from "@supabase/supabase-js";

// URL e chave PÚBLICA (publishable) do projeto gms-jd-ops-2. São feitas para ficar no navegador:
// o acesso aos dados é controlado no banco (views app_* só respondem a usuários logados com papel).
// Podem ser sobrescritas por VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.
const DEFAULT_URL = "https://smcqpshsighimqceumbc.supabase.co";
const DEFAULT_KEY = "sb_publishable_V-fwnXAe33z6X3JhssylWA_3VAlb7hk";

const url = (import.meta.env["VITE_SUPABASE_URL"] as string | undefined) || DEFAULT_URL;
const anonKey = (import.meta.env["VITE_SUPABASE_ANON_KEY"] as string | undefined) || DEFAULT_KEY;

/** True when the external Supabase project is configured. */
export const isSupabaseConfigured = Boolean(url && anonKey);

function make(u: string, k: string) {
  // O app lê as views app_* e chama as funções app_* (schema public); o schema hub não é exposto.
  return createClient(u, k, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
}

let client: ReturnType<typeof make> | null = null;

/** Browser Supabase client, or null on the server. */
export function getSupabase() {
  if (!url || !anonKey || typeof window === "undefined") return null;
  client ??= make(url, anonKey);
  return client;
}
