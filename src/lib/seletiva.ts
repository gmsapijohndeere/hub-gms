import { useQuery } from "@tanstack/react-query";
import { getSupabase } from "./supabase";
import { addDias, segunda } from "./colheita-prevista";

/**
 * Pulverização seletiva: SaveFarm e See & Spray.
 * Economia de calda = volume previsto (área trabalhada × taxa alvo) − volume utilizado.
 * Onde a taxa alvo não foi registrada na máquina, usa-se a taxa mais comum de cada sistema e a área entra como "estimada".
 */
export type Sistema = "SAVEFARM" | "SEA_SPRAY";
export const SISTEMAS: Record<Sistema, { nome: string; alvoPadrao: number; cor: string }> = {
  SAVEFARM: { nome: "SaveFarm", alvoPadrao: 80, cor: "#A0C64B" },
  SEA_SPRAY: { nome: "See & Spray", alvoPadrao: 100, cor: "#E1B75A" },
};
export const LISTA_SISTEMAS: Sistema[] = ["SAVEFARM", "SEA_SPRAY"];

/** Uma linha por dia × fazenda × máquina × sistema, com os talhões do maior para o menor (função app_economia_seletiva_v2_rpc). */
export interface LinhaSeletiva {
  dia: string; fazenda: string; talhoes: { talhao: string; ha: number }[]; maquina: string; sistema: Sistema; operacoes: number;
  ha: number; haAplicada: number; horas: number;
  litros: number; litrosPrevMedidos: number; litrosUsadosMedidos: number; haMedida: number; haSemAlvo: number; litrosSemAlvo: number;
}

const num = (v: unknown) => (v == null ? 0 : Number(v) || 0);

export async function listEconomiaSeletiva(ini: string, fim: string): Promise<LinhaSeletiva[]> {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  const out: Record<string, unknown>[] = [];
  const page = 1000;
  for (let from = 0; from < 20000; from += page) {
    const { data, error } = await c.rpc("app_economia_seletiva_v2_rpc", { p_ini: ini, p_fim: fim }).range(from, from + page - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Record<string, unknown>[];
    out.push(...rows);
    if (rows.length < page) break;
  }
  return out
    .filter((r) => r["tecnologia"] === "SAVEFARM" || r["tecnologia"] === "SEA_SPRAY")
    .map((r) => ({
      dia: String(r["dia"]), fazenda: String(r["fazenda"] ?? ""), talhoes: ((r["talhoes"] ?? []) as { t: string; ha: number }[]).map((t) => ({ talhao: t.t, ha: num(t.ha) })), maquina: String(r["maquina"] ?? ""), sistema: r["tecnologia"] as Sistema,
      operacoes: num(r["operacoes"]), ha: num(r["ha_trabalhada"]), haAplicada: num(r["ha_aplicada"]), horas: num(r["horas"]),
      litros: num(r["litros_usados"]), litrosPrevMedidos: num(r["litros_previstos_medidos"]), litrosUsadosMedidos: num(r["litros_usados_medidos"]),
      haMedida: num(r["ha_medida"]), haSemAlvo: num(r["ha_sem_alvo"]), litrosSemAlvo: num(r["litros_sem_alvo"]),
    }));
}

export interface ResumoSeletiva {
  ha: number; haAplicada: number; horas: number; diasMaquina: number; maquinas: number; dias: number;
  litrosUsados: number; litrosPrevistos: number; litrosEconomizados: number;
  /** economia sobre o volume previsto (medido + estimado); null sem dados */
  economiaPct: number | null;
  /** economia só nas operações com taxa alvo registrada */
  economiaMedidaPct: number | null;
  haMedida: number; haEstimada: number;
  /** % da área com taxa alvo registrada */
  coberturaPct: number | null;
  /** % da área trabalhada que não recebeu calda (relevante no See & Spray) */
  naoAplicadaPct: number | null;
  haPorHora: number | null;
}

export function resumir(rows: LinhaSeletiva[]): ResumoSeletiva {
  let ha = 0, haAplicada = 0, horas = 0, usados = 0, previstos = 0, haMedida = 0, haEstimada = 0, prevMed = 0, usadosMed = 0;
  const maq = new Set<string>(), dias = new Set<string>(), dm = new Set<string>();
  for (const r of rows) {
    ha += r.ha; haAplicada += r.haAplicada; horas += r.horas; usados += r.litros;
    prevMed += r.litrosPrevMedidos; usadosMed += r.litrosUsadosMedidos;
    previstos += r.litrosPrevMedidos + r.haSemAlvo * SISTEMAS[r.sistema].alvoPadrao;
    haMedida += r.haMedida; haEstimada += r.haSemAlvo;
    maq.add(`${r.fazenda}|${r.maquina}`); dias.add(r.dia); dm.add(`${r.dia}|${r.fazenda}|${r.maquina}`);
  }
  return {
    ha, haAplicada, horas, diasMaquina: dm.size, maquinas: maq.size, dias: dias.size,
    litrosUsados: usados, litrosPrevistos: previstos, litrosEconomizados: previstos - usados,
    economiaPct: previstos > 0 ? (100 * (previstos - usados)) / previstos : null,
    economiaMedidaPct: prevMed > 0 ? (100 * (prevMed - usadosMed)) / prevMed : null,
    haMedida, haEstimada,
    coberturaPct: ha > 0 ? (100 * haMedida) / ha : null,
    naoAplicadaPct: ha > 0 ? Math.max(0, (100 * (ha - haAplicada)) / ha) : null,
    haPorHora: horas > 0 ? ha / horas : null,
  };
}

/** Talhões da aplicação em poucas palavras: "SM 18, SM 19" ou "VS 08, VS 07 +1". Passagem e sobra (menos de 5% da área) ficam de fora. */
export function talhoesCurto(l: Pick<LinhaSeletiva, "talhoes">, max = 2): string {
  const total = l.talhoes.reduce((a, t) => a + t.ha, 0);
  const uteis = l.talhoes.filter((t) => !/estrada/i.test(t.talhao));
  const base = uteis.filter((t) => t.ha >= 0.05 * total), mostra = base.length ? base : uteis.slice(0, 1);
  const resto = mostra.length - max;
  return mostra.slice(0, max).map((t) => t.talhao).join(", ") + (resto > 0 ? ` +${resto}` : "");
}

export function agrupar<K extends string>(rows: LinhaSeletiva[], chave: (r: LinhaSeletiva) => K): Map<K, LinhaSeletiva[]> {
  const m = new Map<K, LinhaSeletiva[]>();
  for (const r of rows) { const k = chave(r); const a = m.get(k); if (a) a.push(r); else m.set(k, [r]); }
  return m;
}

export interface SemanaSeletiva { ini: string; rotulo: string; SAVEFARM: number; SEA_SPRAY: number; econSAVEFARM: number | null; econSEA_SPRAY: number | null }
/** Hectares e economia por semana (segunda a domingo), do primeiro ao último dia com dados. */
export function porSemana(rows: LinhaSeletiva[]): SemanaSeletiva[] {
  if (!rows.length) return [];
  const dias = rows.map((r) => r.dia).sort();
  const ini = segunda(dias[0]!), fim = dias[dias.length - 1]!;
  const por = agrupar(rows, (r) => segunda(r.dia));
  const out: SemanaSeletiva[] = [];
  for (let s = ini; s <= fim; s = addDias(s, 7)) {
    const rs = por.get(s) ?? [];
    const sf = resumir(rs.filter((r) => r.sistema === "SAVEFARM")), ss = resumir(rs.filter((r) => r.sistema === "SEA_SPRAY"));
    out.push({ ini: s, rotulo: `${s.slice(8, 10)}/${s.slice(5, 7)}`, SAVEFARM: Math.round(sf.ha), SEA_SPRAY: Math.round(ss.ha), econSAVEFARM: sf.economiaPct, econSEA_SPRAY: ss.economiaPct });
  }
  return out;
}

/** % da área pulverizada que já é feita com sistema seletivo (hectares convencionais vêm de app_trabalho_dia_rpc). */
export const participacaoPct = (haSeletiva: number, haConvencional: number) => (haSeletiva + haConvencional > 0 ? (100 * haSeletiva) / (haSeletiva + haConvencional) : null);

export function useEconomiaSeletiva(ini: string, fim: string) {
  return useQuery({
    queryKey: ["economia-seletiva", ini, fim],
    queryFn: () => listEconomiaSeletiva(ini, fim),
    retry: false,
  });
}
