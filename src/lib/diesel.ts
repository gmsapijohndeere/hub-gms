import { getSupabase } from "./supabase";

export type DieselPreco = { vigenciaIni: string; preco: number; observacao: string; atualizadoPor: string };

export async function listDiesel(): Promise<DieselPreco[]> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { data, error } = await sb.from("app_diesel_preco").select("*").order("vigencia_ini", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    vigenciaIni: String(r.vigencia_ini),
    preco: Number(r.preco),
    observacao: String(r.observacao ?? ""),
    atualizadoPor: String(r.atualizado_por ?? ""),
  }));
}

export async function salvarDiesel(data: string, preco: number, obs: string): Promise<void> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { error } = await sb.rpc("app_salvar_diesel", { p_data: data, p_preco: preco, p_obs: obs || null });
  if (error) throw new Error(error.message);
}

/** Preço vigente na data (última vigência iniciada em ou antes de `dia`). */
export function precoNaData(lista: DieselPreco[], dia: string): number | null {
  const v = lista.filter((p) => p.vigenciaIni <= dia).sort((a, b) => b.vigenciaIni.localeCompare(a.vigenciaIni))[0];
  return v ? v.preco : null;
}
