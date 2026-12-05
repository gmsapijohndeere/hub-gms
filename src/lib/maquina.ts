import { getSupabase } from "./supabase";

export type MaquinaDia = {
  dia: string;
  serial: string;
  maquina: string;
  tipo: string;
  fazenda: string;
  atividades: string;
  haDentro: number;
  litrosDentro: number;
  litrosTotal: number | null;
  horasDentro: number;
  horasTotal: number | null;
  horasFora: number | null;
  horasOciosas: number | null;
  lPorHa: number | null;
  lPorHora: number | null;
  parcial: boolean;
};

const n = (v: unknown): number | null => (v == null ? null : Number(v));

export async function listMaquinaDia(ini: string, fim: string): Promise<MaquinaDia[]> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { data, error } = await sb
    .from("app_maquina_dia")
    .select("*")
    .gte("dia", ini)
    .lte("dia", fim)
    .order("dia", { ascending: false })
    .limit(5000);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: Record<string, unknown>) => ({
    dia: String(r.dia),
    serial: String(r.serial ?? ""),
    maquina: String(r.maquina ?? r.serial ?? ""),
    tipo: String(r.tipo_maquina ?? ""),
    fazenda: String(r.fazenda ?? ""),
    atividades: String(r.atividades ?? ""),
    haDentro: n(r.ha_dentro) ?? 0,
    litrosDentro: n(r.litros_dentro) ?? 0,
    litrosTotal: n(r.litros_total),
    horasDentro: n(r.horas_dentro) ?? 0,
    horasTotal: n(r.horas_total),
    horasFora: n(r.horas_fora),
    horasOciosas: n(r.horas_ociosas),
    lPorHa: n(r.l_por_ha_dentro),
    lPorHora: n(r.l_por_hora_dentro),
    parcial: Boolean(r.total_parcial),
  }));
}
