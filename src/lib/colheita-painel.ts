import { useQuery } from "@tanstack/react-query";
import { getSupabase } from "./supabase";

/** Colheita em andamento num documento só (app_colheita_painel_rpc): por fazenda, por dia, por máquina e os talhões do momento, com GMS e terceiros separados. */
export const CULTURA: Record<string, string> = { SOYBEANS: "Soja", CORN: "Milho", COTTON: "Algodão", RICE: "Arroz" };
export type PeriodoColheita = "hoje" | "7d" | "safra";
export const PERIODOS_COLHEITA: { valor: PeriodoColheita; nome: string }[] = [{ valor: "hoje", nome: "Hoje" }, { valor: "7d", nome: "7 dias" }, { valor: "safra", nome: "Safra" }];
const IDX: Record<PeriodoColheita, 0 | 1 | 2> = { hoje: 0, "7d": 1, safra: 2 };

export interface FazendaColheita { cultura: string; fazenda: string; meta: number; feito: number; talhoes: number; concluidos: number; andamento: number; inicio: string; ultimo: string; previsto: string; hoje: number; ontem: number; ritmo: number | null; dias: number }
export interface DiaColheita { cultura: string; dia: string; gms: number; terceiros: number; sem: number; porFazenda: Record<string, { ha: number; terceiros: number; sem: number }> }
type Tres = [number, number, number];
export type Grupo = "GMS" | "TERCEIROS" | "SEM_MAQUINA";
export interface MaquinaColheita { cultura: string; grupo: Grupo; serial: string; maquina: string; modelo: string; parceiro: string; parceiroNome: string; fazenda: string; ultimo: string; dias: Tres; ha: Tres; haH: Tres; horas: Tres; haL: Tres; litros: Tres }
export interface TalhaoAtual { cultura: string; fazenda: string; talhao: string; meta: number; feito: number; pct: number; situacao: string; inicio: string; ultimo: string; previsto: string; hoje: number; maquinas: number }
export interface PainelColheita { hoje: string; /** último dia com dado de máquina recebido */ dadosAte: string; ultimoPonto: string; fazendas: FazendaColheita[]; dias: DiaColheita[]; maquinas: MaquinaColheita[]; talhoes: TalhaoAtual[] }

type J = Record<string, unknown>;
const s = (v: unknown) => (v == null ? "" : String(v));
const n = (v: unknown) => (v == null ? 0 : Number(v));
const l = (v: unknown) => (Array.isArray(v) ? (v as J[]) : []);
const tres = (v: unknown): Tres => { const a = Array.isArray(v) ? v.map(Number) : []; return [a[0] ?? 0, a[1] ?? 0, a[2] ?? 0]; };

export function lerPainelColheita(d: J): PainelColheita {
  return {
    hoje: s(d["hoje"]), dadosAte: s(d["dados_ate"]), ultimoPonto: s(d["ultimo_ponto"]),
    fazendas: l(d["fazendas"]).map((r) => ({ cultura: s(r["c"]), fazenda: s(r["f"]), meta: n(r["meta"]), feito: n(r["feito"]), talhoes: n(r["tal"]), concluidos: n(r["conc"]), andamento: n(r["and"]), inicio: s(r["ini"]), ultimo: s(r["ult"]), previsto: s(r["prev"]), hoje: n(r["hoje"]), ontem: n(r["ontem"]), ritmo: r["ritmo"] == null ? null : n(r["ritmo"]), dias: n(r["dias"]) })),
    dias: l(d["dias"]).map((r) => ({ cultura: s(r["c"]), dia: s(r["d"]), gms: n(r["gms"]), terceiros: n(r["ter"]), sem: n(r["sem"]), porFazenda: Object.fromEntries(Object.entries((r["faz"] ?? {}) as Record<string, number[]>).map(([f, v]) => [f, { ha: n(v[0]), terceiros: n(v[1]), sem: n(v[2]) }])) })),
    maquinas: l(d["maquinas"]).map((r) => ({ cultura: s(r["c"]), grupo: r["g"] === "S" ? "SEM_MAQUINA" as const : r["p"] ? "TERCEIROS" as const : "GMS" as const, serial: s(r["s"]), maquina: s(r["n"]) || "Sem identificação", modelo: s(r["mod"]), parceiro: s(r["p"]), parceiroNome: s(r["pn"]), fazenda: s(r["f"]), ultimo: s(r["ult"]), dias: tres(r["dias"]), ha: tres(r["ha"]), haH: tres(r["hah"]), horas: tres(r["h"]), haL: tres(r["hal"]), litros: tres(r["l"]) })),
    talhoes: l(d["talhoes"]).map((r) => ({ cultura: s(r["c"]), fazenda: s(r["f"]), talhao: s(r["t"]), meta: n(r["meta"]), feito: n(r["feito"]), pct: n(r["pct"]), situacao: s(r["sit"]), inicio: s(r["ini"]), ultimo: s(r["ult"]), previsto: s(r["prev"]), hoje: n(r["hoje"]), maquinas: n(r["maq"]) })),
  };
}
export async function buscarPainelColheita(safra: string): Promise<PainelColheita> {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  const { data, error } = await c.rpc("app_colheita_painel_rpc", { p_safra: safra });
  if (error) throw new Error(error.message);
  return lerPainelColheita((data ?? {}) as J);
}
export const usePainelColheita = (safra: string) => useQuery({ queryKey: ["colheita-painel", safra], queryFn: () => buscarPainelColheita(safra), retry: false });

/* ---------- contas ---------- */
const DIA = 86400000;
const ms = (d: string) => Date.parse(`${d}T12:00:00Z`);
const mais = (d: string, x: number) => new Date(ms(d) + x * DIA).toISOString().slice(0, 10);
const soma = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);

/** Culturas com colheita na safra: primeiro a que está sendo colhida, depois a que começa antes. */
export function culturasDe(p: PainelColheita): string[] {
  const ult = new Map<string, string>(), prev = new Map<string, string>();
  for (const f of p.fazendas) {
    if (f.ultimo > (ult.get(f.cultura) ?? "")) ult.set(f.cultura, f.ultimo);
    if (f.previsto && (!prev.has(f.cultura) || f.previsto < prev.get(f.cultura)!)) prev.set(f.cultura, f.previsto);
  }
  return [...new Set(p.fazendas.map((f) => f.cultura))].sort((a, b) => (ult.get(b) ?? "").localeCompare(ult.get(a) ?? "") || (prev.get(a) ?? "9").localeCompare(prev.get(b) ?? "9") || a.localeCompare(b));
}

/** Dias inteiros de colheita antes de estimar o término: com 1 ou 2 dias, um talhão só dá um ritmo que não vale para a fazenda. */
export const DIAS_PARA_TERMINO = 3;
/** Último dia inteiro que os dados cobrem: ontem ou, se a coleta parou antes, o último dia recebido. */
export const ultimoDiaInteiro = (hoje: string, dadosAte: string) => (dadosAte && dadosAte < hoje ? dadosAte : mais(hoje, -1));
/**
 * Data em que a fazenda termina, no ritmo dos últimos dias colhidos e na proporção de dias trabalhados desde o começo (até 14 dias).
 * Conta só dias inteiros com dado: a data não muda de manhã, antes de a colheita começar, nem quando a John Deere para de mandar.
 */
export function terminoDe(p: PainelColheita, f: FazendaColheita): string | null {
  const falta = f.meta - f.feito, inteiros = f.dias - (f.hoje >= 1 ? 1 : 0);
  if (!f.inicio || !f.ritmo || f.ritmo <= 0 || falta <= 0.5 || inteiros < DIAS_PARA_TERMINO) return null;
  const base = ultimoDiaInteiro(p.hoje, p.dadosAte);
  const corridos = Math.max(1, Math.min(14, Math.round((ms(base) - ms(f.inicio)) / DIA) + 1));
  const uteis = p.dias.filter((d) => d.cultura === f.cultura && d.dia <= base && (d.porFazenda[f.fazenda]?.ha ?? 0) >= 1 && ms(base) - ms(d.dia) < 14 * DIA).length;
  return mais(base, Math.ceil((falta + f.hoje) / f.ritmo / Math.min(1, Math.max(0.35, uteis / corridos))));
}

/** Os dados pararam antes de hoje: "colhido hoje" não é zero, é sem dado. */
export const semDadoDeHoje = (p: Pick<PainelColheita, "hoje" | "dadosAte">, coletaParada: boolean) => coletaParada && !!p.dadosAte && p.dadosAte < p.hoje;

/** dd/mm, com o ano quando a data está a mais de seis meses. */
export const dataPrevista = (d: string | null, hoje: string) => (!d ? "—" : `${d.slice(8, 10)}/${d.slice(5, 7)}${ms(d) - ms(hoje) > 180 * DIA ? `/${d.slice(0, 4)}` : ""}`);

export interface ResumoColheita {
  meta: number; feito: number; falta: number; pct: number | null; hoje: number; hojeGms: number; hojeTerceiros: number; ontem: number; ritmo: number; talhoes: number; concluidos: number; andamento: number;
  /** primeiro dia colhido, ou vazio se ainda não começou */ inicio: string; /** próximo talhão previsto */ previsto: string; termino: string | null; fazendas: FazendaColheita[]; colhendo: FazendaColheita[];
}
export function resumirPainel(p: PainelColheita, cultura: string, fazenda = ""): ResumoColheita {
  const fs = p.fazendas.filter((f) => f.cultura === cultura && (!fazenda || f.fazenda === fazenda));
  const colhendo = fs.filter((f) => f.inicio && f.meta - f.feito > 0.5);
  const meta = soma(fs, (f) => f.meta), feito = soma(fs, (f) => f.feito);
  const dia = p.dias.find((d) => d.cultura === cultura && d.dia === p.hoje);
  const hojeFaz = Object.entries(dia?.porFazenda ?? {}).filter(([f]) => !fazenda || f === fazenda).map(([, v]) => v);
  const terminos = colhendo.map((f) => terminoDe(p, f)).filter((x): x is string => !!x).sort();
  const menor = (xs: string[]) => xs.filter(Boolean).sort()[0] ?? "";
  return {
    meta, feito, falta: Math.max(0, meta - feito), pct: meta > 0 ? (100 * feito) / meta : null, hoje: soma(fs, (f) => f.hoje), ontem: soma(fs, (f) => f.ontem),
    hojeTerceiros: soma(hojeFaz, (v) => v.terceiros), hojeGms: soma(hojeFaz, (v) => v.ha - v.terceiros - v.sem),
    ritmo: soma(colhendo, (f) => f.ritmo ?? 0), talhoes: soma(fs, (f) => f.talhoes), concluidos: soma(fs, (f) => f.concluidos), andamento: soma(fs, (f) => f.andamento),
    inicio: menor(fs.map((f) => f.inicio)), previsto: menor(fs.map((f) => f.previsto)), termino: terminos[terminos.length - 1] ?? null, fazendas: fs, colhendo,
  };
}

export const NOME_GRUPO: Record<Grupo, string> = { GMS: "GMS", TERCEIROS: "Terceiros", SEM_MAQUINA: "Sem identificação" };
export const COR_GRUPO: Record<Grupo, string> = { GMS: "#A0C64B", TERCEIROS: "#E1B75A", SEM_MAQUINA: "#9A968A" };
/** Lançamento à mão sem máquina, ou área que a John Deere mandou sem dizer a máquina: entra na área, não na contagem de máquinas. */
export const semMaquina = (m: Pick<MaquinaColheita, "serial">) => m.serial === "";

export interface TotalColheita { ha: number; horas: number; litros: number; haHora: number | null; lHa: number | null; maquinas: number; diasMaquina: number; haDiaMaquina: number | null }
export function totalizar(ms: MaquinaColheita[], periodo: PeriodoColheita): TotalColheita {
  const i = IDX[periodo], com = ms.filter((m) => m.ha[i] > 0), id = com.filter((m) => !semMaquina(m));
  const horas = soma(com, (m) => m.horas[i]), litros = soma(com, (m) => m.litros[i]), haL = soma(com, (m) => m.haL[i]), dias = soma(id, (m) => m.dias[i]);
  return {
    ha: soma(com, (m) => m.ha[i]), horas, litros, haHora: horas > 0 ? soma(com, (m) => m.haH[i]) / horas : null, lHa: haL > 0 ? litros / haL : null,
    maquinas: new Set(id.map((m) => m.serial)).size, diasMaquina: dias, haDiaMaquina: dias > 0 ? soma(id, (m) => m.ha[i]) / dias : null,
  };
}
export function porGrupo(p: PainelColheita, cultura: string, periodo: PeriodoColheita, fazenda = ""): Record<Grupo, TotalColheita> {
  const ms = p.maquinas.filter((m) => m.cultura === cultura && (!fazenda || m.fazenda === fazenda));
  const de = (g: Grupo) => totalizar(ms.filter((m) => m.grupo === g), periodo);
  return { GMS: de("GMS"), TERCEIROS: de("TERCEIROS"), SEM_MAQUINA: de("SEM_MAQUINA") };
}

export interface LinhaMaquina extends TotalColheita { serial: string; maquina: string; modelo: string; grupo: Grupo; parceiroNome: string; fazendas: string[]; ultimo: string; dias: number }
/** Uma linha por máquina no período, somando as fazendas em que ela colheu; a que mais colheu primeiro. */
export function linhasMaquina(p: PainelColheita, cultura: string, periodo: PeriodoColheita, fazenda = ""): LinhaMaquina[] {
  const por = new Map<string, MaquinaColheita[]>();
  for (const m of p.maquinas) {
    if (m.cultura !== cultura || (fazenda && m.fazenda !== fazenda) || m.ha[IDX[periodo]] <= 0) continue;
    const k = m.serial || `${m.grupo}|${m.maquina}`; por.set(k, [...(por.get(k) ?? []), m]);
  }
  return [...por.values()].map((ms) => {
    const a = ms[0]!, t = totalizar(ms, periodo);
    return { ...t, serial: a.serial, maquina: a.maquina, modelo: a.modelo, grupo: a.grupo, parceiroNome: a.parceiroNome, fazendas: [...new Set(ms.map((m) => m.fazenda))].sort(), ultimo: ms.map((m) => m.ultimo).sort().pop() ?? "", dias: t.diasMaquina };
  }).sort((x, y) => y.ha - x.ha);
}
export interface LinhaParceiro extends TotalColheita { parceiro: string; nome: string }
export function porParceiro(p: PainelColheita, cultura: string, periodo: PeriodoColheita, fazenda = ""): LinhaParceiro[] {
  const ms = p.maquinas.filter((m) => m.cultura === cultura && m.parceiro && (!fazenda || m.fazenda === fazenda));
  return [...new Set(ms.map((m) => m.parceiro))].map((c) => { const xs = ms.filter((m) => m.parceiro === c); return { parceiro: c, nome: xs[0]?.parceiroNome || "Outros terceiros", ...totalizar(xs, periodo) }; }).filter((x) => x.ha > 0).sort((a, b) => b.ha - a.ha);
}
/** A colheita merece destaque na abertura do VAR: já começou e não acabou, ou começa nos próximos `dias`. */
export function emEvidencia(p: PainelColheita, cultura: string, dias = 7): boolean {
  const r = resumirPainel(p, cultura);
  if (r.inicio) return r.falta > 0.5 && r.fazendas.some((f) => f.ultimo && ms(p.hoje) - ms(f.ultimo) <= 21 * DIA);
  return !!r.previsto && ms(r.previsto) - ms(p.hoje) <= dias * DIA;
}
