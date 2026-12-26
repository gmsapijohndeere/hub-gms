import { getSupabase } from "./supabase";
import type { TrabalhoDia } from "./trabalho";

/** Um cartão da Visão geral: uma operação (com a cultura, no plantio e na colheita), o total de hoje e a média dos 7 dias anteriores. */
export interface OperacaoHoje {
  chave: string; atividade: string; nome: string;
  ha: number; talhoes: number; maquinas: number;
  /** ha por hora de cada máquina, hoje */ haPorHora: number | null;
  /** ha por dia, só dos dias em que houve a operação nos 7 dias anteriores */ media: number | null; diasMedia: number;
  porFazenda: { fazenda: string; ha: number }[];
}

/** Área que a John Deere já somou na operação e que ainda não chegou no detalhe por máquina. */
export interface AreaChegando { fazenda: string; talhao: string; atividade: string; cultura: string; ha: number }
export async function listAreaChegando(): Promise<AreaChegando[]> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { data, error } = await sb.rpc("app_area_chegando_rpc");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({ fazenda: String(r["fazenda"] ?? ""), talhao: String(r["talhao"] ?? ""), atividade: String(r["atividade"] ?? ""), cultura: String(r["cultura"] ?? ""), ha: Number(r["ha_chegando"] ?? 0) }));
}

const CULTURAS: Record<string, string> = { SOYBEANS: "soja", CORN: "milho", CORN_WET: "milho", COTTON: "algodão", RICE: "arroz", RICE_LONG: "arroz", MILLET: "milheto", BARLEY: "cevada" };
const NOMES: Record<string, string> = { COLHEITA: "Colheita", PLANTIO: "Plantio", FERTILIZANTE: "Fertilizante", PULVERIZACAO: "Pulverização", PREPARO_SOLO: "Preparo de solo" };
const ORDEM = Object.keys(NOMES);
const CULT_ORDEM = ["soja", "milho", "algodão", "arroz"];

/** Operações da época: aparecem mesmo com zero. Set-nov planta soja; dez-fev colhe soja e planta milho e algodão; jun-ago colhe milho e algodão. */
export function daEpoca(dia: string): [string, string][] {
  const m = Number(dia.slice(5, 7));
  if (m >= 9 && m <= 11) return [["PLANTIO", "soja"]];
  if (m === 12 || m <= 2) return [["COLHEITA", "soja"], ["PLANTIO", "milho"], ["PLANTIO", "algodão"]];
  return m >= 6 ? [["COLHEITA", "milho"], ["COLHEITA", "algodão"]] : [];
}

const comCultura = (a: string) => a === "PLANTIO" || a === "COLHEITA";
const culturaDe = (d: { atividade: string; cultura: string }) => (comCultura(d.atividade) ? CULTURAS[d.cultura] ?? "" : "");
const pos = (l: string[], v: string) => (l.indexOf(v) < 0 ? 99 : l.indexOf(v));

export function operacoesDeHoje(linhas: TrabalhoDia[], hoje: string, chegando: AreaChegando[] = []): OperacaoHoje[] {
  const grupos = new Map<string, { atividade: string; cultura: string; hoje: TrabalhoDia[]; chegando: AreaChegando[]; dias: Map<string, number> }>();
  const grupo = (atividade: string, cultura: string) => {
    const k = `${atividade}|${cultura}`;
    let g = grupos.get(k);
    if (!g) grupos.set(k, (g = { atividade, cultura, hoje: [], chegando: [], dias: new Map() }));
    return g;
  };
  daEpoca(hoje).forEach(([a, c]) => grupo(a, c));
  for (const d of linhas) {
    const g = grupo(d.atividade, culturaDe(d));
    if (d.dia === hoje) g.hoje.push(d);
    else if (d.dia < hoje) g.dias.set(d.dia, (g.dias.get(d.dia) ?? 0) + d.ha);
  }
  chegando.forEach((c) => grupo(c.atividade, culturaDe(c)).chegando.push(c));
  const epoca = new Set(daEpoca(hoje).map(([a, c]) => `${a}|${c}`));
  return [...grupos.entries()]
    .filter(([k, g]) => epoca.has(k) || g.hoje.some((d) => d.ha > 0) || g.chegando.length > 0)
    .sort(([, a], [, b]) => pos(ORDEM, a.atividade) - pos(ORDEM, b.atividade) || pos(CULT_ORDEM, a.cultura) - pos(CULT_ORDEM, b.cultura))
    .map(([chave, g]) => {
      const medido = g.hoje.reduce((s, d) => s + d.ha, 0), ha = medido + g.chegando.reduce((s, c) => s + c.ha, 0), horas = g.hoje.reduce((s, d) => s + d.horas, 0);
      const dias = [...g.dias.values()].filter((v) => v > 0), fz = new Map<string, number>();
      [...g.hoje, ...g.chegando].forEach((d) => fz.set(d.fazenda, (fz.get(d.fazenda) ?? 0) + d.ha));
      const nome = NOMES[g.atividade] ?? g.atividade;
      return {
        chave, atividade: g.atividade, nome: g.cultura ? `${nome} de ${g.cultura}` : nome, ha,
        talhoes: new Set([...g.hoje, ...g.chegando].map((d) => d.talhao)).size, maquinas: new Set(g.hoje.map((d) => d.maquina)).size,
        haPorHora: horas > 0 && medido > 0 ? medido / horas : null,
        media: dias.length ? dias.reduce((s, v) => s + v, 0) / dias.length : null, diasMedia: dias.length,
        porFazenda: [...fz.entries()].map(([fazenda, v]) => ({ fazenda, ha: v })).sort((a, b) => b.ha - a.ha),
      };
    });
}

/** Área pequena com uma casa, para o começo do dia não virar "0 ha". */
export const casasHa = (ha: number) => (ha > 0 && ha < 100 ? 1 : 0);
