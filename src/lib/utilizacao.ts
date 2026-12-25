import { getSupabase } from "./supabase";

/** Utilização por estado (Trabalhando / Transporte / Ocioso) por máquina e dia de Cuiabá — coletada da API Machine Measurements da John Deere. */
export type UtilizacaoDia = {
  dia: string; principalId: string; maquina: string; serial: string; modelo: string; tipo: string; fazenda: string;
  trabalhandoS: number; transporteS: number; ociosoS: number; motorS: number;
  combTrabalhandoL: number | null; combTransporteL: number | null; combOciosoL: number | null;
  velTrabalhandoKmh: number | null; velTransporteKmh: number | null;
  ultimoDado: string | null; provisorio: boolean; grosso: boolean;
};
const n = (v: unknown): number | null => (v == null ? null : Number(v));
const s = (v: unknown) => (v == null ? "" : String(v));

export async function listUtilizacao(ini: string, fim: string): Promise<UtilizacaoDia[]> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const out: Record<string, unknown>[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await sb.rpc("app_utilizacao_dia_rpc", { p_ini: ini, p_fim: fim }).order("dia").order("principal_id").range(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Record<string, unknown>[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out.map((r) => ({
    dia: s(r["dia"]), principalId: s(r["principal_id"]), maquina: s(r["maquina"]) || s(r["serial"]), serial: s(r["serial"]), modelo: s(r["modelo"]), tipo: s(r["tipo_jd"]), fazenda: s(r["fazenda"]) || s(r["fazenda_codigo"]),
    trabalhandoS: n(r["trabalhando_s"]) ?? 0, transporteS: n(r["transporte_s"]) ?? 0, ociosoS: n(r["ocioso_s"]) ?? 0, motorS: n(r["motor_s"]) ?? 0,
    combTrabalhandoL: n(r["comb_trabalhando_l"]), combTransporteL: n(r["comb_transporte_l"]), combOciosoL: n(r["comb_ocioso_l"]),
    velTrabalhandoKmh: n(r["vel_trabalhando_kmh"]), velTransporteKmh: n(r["vel_transporte_kmh"]),
    ultimoDado: r["ultimo_dado"] == null ? null : s(r["ultimo_dado"]), provisorio: Boolean(r["provisorio"]), grosso: Boolean(r["grosso"]),
  }));
}

/** Estados detalhados da colheitadeira de grãos (Detailed Utilization by Machine State), por máquina e dia de Cuiabá. */
export type UtilizacaoColheitaDia = {
  dia: string; principalId: string; maquina: string; serial: string; modelo: string; fazenda: string;
  colhendoS: number; manobraS: number; descargaParadoS: number; ociosoS: number; deslocamentoS: number;
  ultimoDado: string | null; provisorio: boolean; grosso: boolean;
};

export async function listUtilizacaoColheita(ini: string, fim: string): Promise<UtilizacaoColheitaDia[]> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const out: Record<string, unknown>[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await sb.rpc("app_utilizacao_colheita_rpc", { p_ini: ini, p_fim: fim }).order("dia").order("principal_id").range(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Record<string, unknown>[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out.map((r) => ({
    dia: s(r["dia"]), principalId: s(r["principal_id"]), maquina: s(r["maquina"]) || s(r["serial"]), serial: s(r["serial"]), modelo: s(r["modelo"]), fazenda: s(r["fazenda"]),
    colhendoS: n(r["colhendo_s"]) ?? 0, manobraS: n(r["manobra_s"]) ?? 0, descargaParadoS: n(r["descarga_parado_s"]) ?? 0, ociosoS: n(r["ocioso_s"]) ?? 0, deslocamentoS: n(r["deslocamento_s"]) ?? 0,
    ultimoDado: r["ultimo_dado"] == null ? null : s(r["ultimo_dado"]), provisorio: Boolean(r["provisorio"]), grosso: Boolean(r["grosso"]),
  }));
}

/** 12345 s -> "3h26" */
export const hhmm = (s: number) => { const m = Math.round(s / 60); return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`; };
