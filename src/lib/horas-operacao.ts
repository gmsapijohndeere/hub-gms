import { getSupabase } from "./supabase";

/** Períodos de motor ligado ("Horas de Operação") por máquina, como no Operations Center. */
export interface HoraOp { principalId: string; maquina: string; serial: string; tipo: string; fazenda: string; inicio: number; fim: number }

export async function listHorasOperacao(ini: string, fim: string): Promise<HoraOp[]> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const out: Record<string, unknown>[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await sb.rpc("app_horas_operacao_rpc", { p_ini: ini, p_fim: fim }).range(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Record<string, unknown>[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out.map((r) => ({
    principalId: String(r["principal_id"]), maquina: String(r["maquina"] ?? r["serial"] ?? r["principal_id"]), serial: String(r["serial"] ?? ""),
    tipo: String(r["tipo_jd"] ?? ""), fazenda: String(r["fazenda"] ?? ""), inicio: Date.parse(String(r["inicio"])), fim: Date.parse(String(r["fim"])),
  }));
}
