import { getSupabase } from "./supabase";

export type MaqRel = {
  maquina: string;
  serial: string;
  grupo: "PULVERIZADOR" | "DISTRIBUIDOR";
  fazenda: string;
  haMed: number | null;
  haEst: number | null;
  horas: number | null;
  vel: number | null;
  litros: number | null;
  hTot: number | null;
  hTrab: number | null;
  hOc: number | null;
};

const n = (v: unknown): number | null => (v == null ? null : Number(v));

export async function listRelatorioMaquinas(ini: string, fim: string): Promise<MaqRel[]> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { data, error } = await sb.rpc("app_relatorio_maquinas_rpc", { p_ini: ini, p_fim: fim }).range(0, 999);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    maquina: String(r.maquina),
    serial: String(r.serial),
    grupo: String(r.grupo) as MaqRel["grupo"],
    fazenda: String(r.fazenda ?? ""),
    haMed: n(r.ha_med),
    haEst: n(r.ha_est),
    horas: n(r.horas),
    vel: n(r.vel),
    litros: n(r.litros),
    hTot: n(r.h_tot_util),
    hTrab: n(r.h_trab_util),
    hOc: n(r.h_oc_util),
  }));
}
