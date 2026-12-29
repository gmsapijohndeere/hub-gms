import { createClient } from "@supabase/supabase-js";
import { respostaDeAcesso } from "./disponibilidade";
import { criarFila, esperaNaFila } from "./fila";
import { contarResposta } from "./medidor";

// URL e chave PÚBLICA (publishable) do projeto gms-jd-ops-2. São feitas para ficar no navegador:
// o acesso aos dados é controlado no banco (views app_* só respondem a usuários logados com papel).
// Podem ser sobrescritas por VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.
const DEFAULT_URL = "https://smcqpshsighimqceumbc.supabase.co";
const DEFAULT_KEY = "sb_publishable_V-fwnXAe33z6X3JhssylWA_3VAlb7hk";

const url = (import.meta.env["VITE_SUPABASE_URL"] as string | undefined) || DEFAULT_URL;
const anonKey = (import.meta.env["VITE_SUPABASE_ANON_KEY"] as string | undefined) || DEFAULT_KEY;

/** True when the external Supabase project is configured. */
export const isSupabaseConfigured = Boolean(url && anonKey);

/** Toda chamada ao banco passa por aqui: mede o que foi baixado e não deixa a sessão cair quando a cota estoura (402). */
const naFila = criarFila(3);
const chamada: typeof fetch = async (input, init) => {
  const alvo = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const res = await (esperaNaFila(alvo) ? naFila(() => fetch(input, init), init?.signal) : fetch(input, init));
  contarResposta(res);
  return respostaDeAcesso(alvo, res);
};

function make(u: string, k: string) {
  // O app lê as views app_* e chama as funções app_* (schema public); o schema hub não é exposto.
  return createClient(u, k, {
    auth: { persistSession: true, autoRefreshToken: true },
    global: { fetch: chamada },
  });
}

let client: ReturnType<typeof make> | null = null;

/** Browser Supabase client, or null on the server. */
export function getSupabase() {
  if (!url || !anonKey || typeof window === "undefined") return null;
  client ??= make(url, anonKey);
  return client;
}

/** O banco devolve no máximo 1.000 linhas por resposta: busca página por página até o fim. */
export async function todasAsLinhas(pagina: (de: number, ate: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (let de = 0; de < 30000; de += 1000) {
    const { data, error } = await pagina(de, de + 999);
    if (error) throw new Error(error.message);
    const l = (data ?? []) as Record<string, unknown>[];
    out.push(...l);
    if (l.length < 1000) break;
  }
  return out;
}
