import type { TrabalhoDia } from "./trabalho";

/** Um cartão da Visão geral: uma operação (com a cultura, no plantio e na colheita), o total de hoje e a média dos 7 dias anteriores. */
export interface OperacaoHoje {
  chave: string; atividade: string; nome: string;
  ha: number; talhoes: number; maquinas: number;
  /** ha por hora de cada máquina, hoje */ haPorHora: number | null;
  /** ha por dia, só dos dias em que houve a operação nos 7 dias anteriores */ media: number | null; diasMedia: number;
  porFazenda: { fazenda: string; ha: number }[];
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
const culturaDe = (d: Pick<TrabalhoDia, "atividade" | "cultura">) => (comCultura(d.atividade) ? CULTURAS[d.cultura] ?? "" : "");
/** "soja", "milho"… a partir do código da John Deere ou do plano; vazio quando não conhece. */
export const culturaNome = (c: string) => CULTURAS[c] ?? CULTURAS[c.split("_")[0] ?? ""] ?? "";
/** "Colheita de soja", "Pulverização"… */
export const nomeOperacao = (atividade: string, cultura = "") => { const c = comCultura(atividade) ? culturaNome(cultura) : "", x = NOMES[atividade] ?? atividade; return c ? `${x} de ${c}` : x; };
const pos = (l: string[], v: string) => (l.indexOf(v) < 0 ? 99 : l.indexOf(v));

export function operacoesDeHoje(linhas: TrabalhoDia[], hoje: string): OperacaoHoje[] {
  const grupos = new Map<string, { atividade: string; cultura: string; hoje: TrabalhoDia[]; dias: Map<string, number> }>();
  const grupo = (atividade: string, cultura: string) => {
    const k = `${atividade}|${cultura}`;
    let g = grupos.get(k);
    if (!g) grupos.set(k, (g = { atividade, cultura, hoje: [], dias: new Map() }));
    return g;
  };
  daEpoca(hoje).forEach(([a, c]) => grupo(a, c));
  for (const d of linhas) {
    const g = grupo(d.atividade, culturaDe(d));
    if (d.dia === hoje) g.hoje.push(d);
    else if (d.dia < hoje) g.dias.set(d.dia, (g.dias.get(d.dia) ?? 0) + d.ha);
  }
  const epoca = new Set(daEpoca(hoje).map(([a, c]) => `${a}|${c}`));
  return [...grupos.entries()]
    .filter(([k, g]) => epoca.has(k) || g.hoje.some((d) => d.ha > 0))
    .sort(([, a], [, b]) => pos(ORDEM, a.atividade) - pos(ORDEM, b.atividade) || pos(CULT_ORDEM, a.cultura) - pos(CULT_ORDEM, b.cultura))
    .map(([chave, g]) => {
      const ha = g.hoje.reduce((s, d) => s + d.ha, 0), horas = g.hoje.reduce((s, d) => s + d.horas, 0);
      const dias = [...g.dias.values()].filter((v) => v > 0), fz = new Map<string, number>();
      g.hoje.forEach((d) => fz.set(d.fazenda, (fz.get(d.fazenda) ?? 0) + d.ha));
      const nome = NOMES[g.atividade] ?? g.atividade;
      return {
        chave, atividade: g.atividade, nome: g.cultura ? `${nome} de ${g.cultura}` : nome, ha,
        talhoes: new Set(g.hoje.map((d) => d.talhao)).size, maquinas: new Set(g.hoje.map((d) => d.maquina)).size,
        haPorHora: horas > 0 && ha > 0 ? ha / horas : null,
        media: dias.length ? dias.reduce((s, v) => s + v, 0) / dias.length : null, diasMedia: dias.length,
        porFazenda: [...fz.entries()].map(([fazenda, v]) => ({ fazenda, ha: v })).sort((a, b) => b.ha - a.ha),
      };
    });
}
