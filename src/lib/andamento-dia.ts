import type { Andamento } from "./andamento";
import { casasHa } from "./area";
import { nomeCultura } from "./ajustes";
import type { TrabalhoDia } from "./trabalho";

/** Plantio e colheita que estão acontecendo na fazenda, com o total dela até o dia do relatório. A conta é a mesma da tela Andamento: o que passou da meta num talhão não paga o que falta em outro. */
export interface TalhaoAberto { talhao: string; pct: number; falta: number }
export interface AndamentoFazenda { fazenda: string; atividade: "COLHEITA" | "PLANTIO"; cultura: string; meta: number; feito: number; falta: number; pct: number; talhoes: number; concluidos: number; abertos: TalhaoAberto[] }

/** Sem trabalho há mais dias que isto, a operação não está mais acontecendo. */
const RECENTE_DIAS = 7;
const TIPOS = ["COLHEITA", "PLANTIO"] as const;
const PRONTO: Record<string, number> = { COLHEITA: 0.95, PLANTIO: 0.98 };
const familia = (c: string) => c.split("_")[0] ?? "";
const mais = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
export const safraDoDia = (d: string) => { const a = Number(d.slice(2, 4)), i = Number(d.slice(5, 7)) >= 9 ? a : a - 1; return `${String(i).padStart(2, "0")}/${String(i + 1).padStart(2, "0")}`; };

const grupoDe = (a: Pick<Andamento, "fazenda" | "tipo" | "cultura">) => `${a.fazenda}|${a.tipo}|${familia(a.cultura)}`;
function gruposVivos(l: Andamento[], dia: string): Map<string, Andamento[]> {
  const m = new Map<string, Andamento[]>(), vivos = new Set<string>(), desde = mais(dia, -RECENTE_DIAS + 1);
  for (const a of l) {
    if (a.tipo !== "COLHEITA" && a.tipo !== "PLANTIO") continue;
    const k = grupoDe(a); m.set(k, [...(m.get(k) ?? []), a]);
    if (a.primeiroDia && a.primeiroDia <= dia && a.ultimoDia >= desde) vivos.add(k);
  }
  return new Map([...m].filter(([k]) => vivos.has(k)));
}
/** Até que dia é preciso buscar o trabalho feito depois do relatório, para descontar. Vazio quando não há o que descontar. */
export function descontarAte(l: Andamento[], dia: string): string {
  return [...gruposVivos(l, dia).values()].flat().map((a) => a.ultimoDia).filter((d) => d > dia).sort().pop() ?? "";
}

export function andamentoDoDia(l: Andamento[], depois: Pick<TrabalhoDia, "dia" | "fazenda" | "talhao" | "atividade" | "cultura" | "ha">[], dia: string): AndamentoFazenda[] {
  const tirar = new Map<string, number>();
  for (const t of depois) if (t.dia > dia) { const k = `${t.fazenda}|${t.atividade}|${familia(t.cultura)}|${t.talhao}`; tirar.set(k, (tirar.get(k) ?? 0) + t.ha); }
  const r: AndamentoFazenda[] = [];
  for (const [k, ls] of gruposVivos(l, dia)) {
    const [fazenda, tipo, cultura] = k.split("|") as [string, "COLHEITA" | "PLANTIO", string];
    const por = new Map<string, Andamento[]>();
    for (const a of ls) por.set(a.talhao, [...(por.get(a.talhao) ?? []), a]);
    let meta = 0, feito = 0, concluidos = 0; const abertos: (TalhaoAberto & { ultimo: string })[] = [];
    for (const [talhao, xs] of por) {
      const real = xs.reduce((s, a) => s + a.realizado, 0), fica = real > 0 ? Math.max(0, 1 - (tirar.get(`${k}|${talhao}`) ?? 0) / real) : 0;
      const mt = xs.reduce((s, a) => s + a.meta, 0), ft = xs.reduce((s, a) => s + Math.min(a.realizado * fica, a.meta), 0);
      meta += mt; feito += ft;
      const pronto = mt > 0 && xs.every((a) => a.realizado * fica >= PRONTO[tipo]! * a.meta || (a.encerradoManual && a.ultimoDia <= dia));
      if (pronto) concluidos++;
      else if (ft >= 0.5) abertos.push({ talhao, pct: (100 * ft) / mt, falta: mt - ft, ultimo: xs.map((a) => a.ultimoDia).sort().pop() ?? "" });
    }
    if (feito < 0.5 || meta <= 0) continue;
    r.push({ fazenda, atividade: tipo, cultura, meta, feito, falta: Math.max(0, meta - feito), pct: (100 * feito) / meta, talhoes: por.size, concluidos,
      abertos: abertos.sort((a, b) => b.ultimo.localeCompare(a.ultimo) || b.pct - a.pct).map(({ ultimo: _u, ...x }) => x) });
  }
  return r.sort((a, b) => TIPOS.indexOf(a.atividade) - TIPOS.indexOf(b.atividade) || b.feito - a.feito);
}

/** Uma operação somando todas as fazendas, inclusive as que ainda não começaram, e quem está trabalhando nela. */
export interface OperacaoGeral { atividade: "COLHEITA" | "PLANTIO"; cultura: string; meta: number; feito: number; falta: number; pct: number; talhoes: number; concluidos: number; fazendas: AndamentoFazenda[] }
export function geralDoDia(l: Andamento[], curso: AndamentoFazenda[], dia: string): OperacaoGeral[] {
  const m = new Map<string, OperacaoGeral>();
  for (const c of curso) {
    const k = `${c.atividade}|${c.cultura}`, g = m.get(k) ?? { atividade: c.atividade, cultura: c.cultura, meta: 0, feito: 0, falta: 0, pct: 0, talhoes: 0, concluidos: 0, fazendas: [] };
    g.meta += c.meta; g.feito += c.feito; g.talhoes += c.talhoes; g.concluidos += c.concluidos; g.fazendas.push(c); m.set(k, g);
  }
  // fazendas em que a operação não está acontecendo agora: ou já terminaram, ou ainda vão começar
  const fora = new Map<string, Andamento[]>();
  for (const a of l) {
    const g = m.get(`${a.tipo}|${familia(a.cultura)}`);
    if (!g || g.fazendas.some((f) => f.fazenda === a.fazenda)) continue;
    const k = `${a.tipo}|${familia(a.cultura)}|${a.fazenda}|${a.talhao}`; fora.set(k, [...(fora.get(k) ?? []), a]);
  }
  for (const [k, xs] of fora) {
    const [tipo, cultura] = k.split("|") as [string, string], g = m.get(`${tipo}|${cultura}`)!, vale = (a: Andamento) => (a.primeiroDia && a.primeiroDia <= dia ? a.realizado : 0);
    g.talhoes++; for (const a of xs) { g.meta += a.meta; g.feito += Math.min(vale(a), a.meta); }
    if (xs.every((a) => a.meta > 0 && (vale(a) >= PRONTO[tipo]! * a.meta || (a.encerradoManual && vale(a) > 0)))) g.concluidos++;
  }
  return [...m.values()].map((g) => ({ ...g, falta: Math.max(0, g.meta - g.feito), pct: g.meta > 0 ? (100 * g.feito) / g.meta : 0, fazendas: [...g.fazendas].sort((a, b) => b.feito - a.feito) }));
}

/** O que falta em cada talhão na data do relatório: o resumo do dia traz a falta de agora. */
export function faltaNoDia<T extends { fazenda: string; talhoes: { talhao: string; atividade: string; cultura: string; falta: number | null }[] }>(rs: T[], curso: AndamentoFazenda[]): T[] {
  return rs.map((r) => ({ ...r, talhoes: r.talhoes.map((t) => {
    const a = curso.find((c) => c.fazenda === r.fazenda && c.atividade === t.atividade && c.cultura === familia(t.cultura));
    return a ? { ...t, falta: a.abertos.find((x) => x.talhao === t.talhao)?.falta ?? null } : t;
  }) }));
}

/* textos iguais na tela e no PDF */
const n = (v: number, d = 0) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const nHa = (v: number) => n(v, casasHa(v));
export const haTexto = nHa;
export const pctTexto = (v: number) => `${n(v, v > 0 && v < 10 ? 1 : 0)}%`;
type Total = Pick<AndamentoFazenda, "atividade" | "cultura" | "feito" | "meta" | "falta" | "talhoes" | "concluidos">;
export const nomeOperacao = (a: Pick<Total, "atividade" | "cultura">) => `${a.atividade === "COLHEITA" ? "Colheita" : "Plantio"} de ${nomeCultura(a.cultura).toLowerCase()}`;
export const tituloAndamento = (a: AndamentoFazenda) => `${nomeOperacao(a)} · total da fazenda`;
export const feitoTexto = (a: Total) => `${nHa(a.feito)} de ${nHa(a.meta)} ha ${a.atividade === "COLHEITA" ? "colhidos" : "plantados"}`;
export const faltaTexto = (a: Total) => (a.falta < 0.5 ? "Concluído" : `Faltam ${nHa(a.falta)} ha`);
export const talhoesTexto = (a: Total) => `${a.concluidos} de ${a.talhoes} ${a.talhoes === 1 ? "talhão concluído" : "talhões concluídos"}`;
export const abertosTexto = (a: AndamentoFazenda, max = 4) => a.abertos.slice(0, max).map((t) => `${t.talhao} (${pctTexto(t.pct)}, faltam ${nHa(t.falta)} ha)`).join(" · ") + (a.abertos.length > max ? ` · mais ${a.abertos.length - max}` : "");
export const rotuloAbertos = (a: Pick<Total, "atividade">) => (a.atividade === "COLHEITA" ? "Colhendo" : "Plantando");
