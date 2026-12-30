import { getSupabase } from "./supabase";

export type TrabalhoDia = {
  dia: string;
  fazenda: string;
  atividade: string;
  talhao: string;
  cultura: string;
  maquina: string;
  operador: string;
  produto: string;
  ha: number;
  haAplicada: number | null;
  horas: number;
  haPorHora: number | null;
  litros: number | null;
  lPorHa: number | null;
  velocidade: number | null;
  taxaAplicada: number | null;
  taxaAlvo: number | null;
  taxaUnid: string;
  desvioPct: number | null;
  alertaTaxa: boolean;
  vento: number | null;
  operationId: string;
  /** Hora do último ponto que a máquina mandou nesta linha (ISO). */
  ultimoPonto: string | null;
};

const n = (v: unknown): number | null => (v == null ? null : Number(v));

/** `so`: devolve só as linhas de um talhão (o filtro roda no banco: a resposta vem pequena). */
export async function listTrabalhoDia(ini: string, fim: string, so?: { fazenda: string; talhao: string }): Promise<TrabalhoDia[]> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const out: Record<string, unknown>[] = [];
  const page = 1000;
  for (let from = 0; from < 20000; from += page) {
    let q = sb.rpc("app_trabalho_dia_rpc", { p_ini: ini, p_fim: fim });
    if (so) q = q.eq("fazenda", so.fazenda).eq("talhao", so.talhao);
    const { data, error } = await q.range(from, from + page - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Record<string, unknown>[];
    out.push(...rows);
    if (rows.length < page) break;
  }
  return out.map((r) => ({
    dia: String(r["dia"]),
    fazenda: String(r["fazenda"] ?? ""),
    atividade: String(r["atividade"] ?? ""),
    talhao: String(r["talhao"] ?? ""),
    cultura: String(r["cultura"] ?? ""),
    maquina: String(r["maquina"] ?? ""),
    operador: String(r["operador"] ?? ""),
    produto: String(r["produto_variedade"] ?? ""),
    ha: n(r["ha_trabalhada"]) ?? 0,
    haAplicada: n(r["ha_aplicada"]),
    horas: n(r["horas"]) ?? 0,
    haPorHora: n(r["ha_por_hora"]),
    litros: n(r["combustivel_l"]),
    lPorHa: n(r["l_por_ha"]),
    velocidade: n(r["velocidade_kmh"]),
    taxaAplicada: n(r["taxa_aplicada"]),
    taxaAlvo: n(r["taxa_alvo"]),
    taxaUnid: String(r["taxa_unid"] ?? ""),
    desvioPct: n(r["desvio_taxa_pct"]),
    alertaTaxa: Boolean(r["alerta_taxa"]),
    vento: n(r["vento_kmh"]),
    operationId: String(r["operation_id"] ?? ""),
    ultimoPonto: r["ultimo_ponto"] ? String(r["ultimo_ponto"]) : null,
  }));
}
