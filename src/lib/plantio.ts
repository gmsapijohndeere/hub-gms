import { cabecalhoGms } from "./brand";
import { getSupabase } from "./supabase";
import { NOME_FAZENDA, fmt } from "./relatorio-html";
import { CSS_ADUBACAO, type GeoTalhao } from "./adubacao";
import { hh, type TurnoCfg, type TurnoDia } from "./turnos";

/**
 * Relatório de plantio (soja, milho, algodão…): andamento por fazenda, linha do tempo, mapa por variedade e eficiência das máquinas.
 * Dados: app_plantio_talhao_rpc (situação por talhão, já somando os planos de cada variedade) e app_plantio_dia_rpc (dia × máquina).
 */

import type { PoligonoPlantio } from "./plantio-geo";
export type SitPlantio = "SEM_CULTURA" | "FALTA" | "PLANTANDO" | "FINALIZADO";
export interface VarTalhao { id: number | null; nome: string; cor: string | null; ha: number }
export interface TalhaoPlantio {
  fazenda: string; talhao: string; areaHa: number; meta: number; realizado: number; pct: number | null; situacao: SitPlantio;
  primeiroDia: string; ultimoDia: string; janelaIni: string; janelaFim: string; variedades: VarTalhao[];
}
export interface DiaPlantio { dia: string; fazenda: string; talhao: string; maquina: string; operador: string; variedadeJd: string; ha: number; horas: number; litros: number }
export interface CoresStatus { sem: string; falta: string; plantando: string; finalizado: string; finalizadoPorVariedade: boolean }

/** Padrão do relatório manual do Evandro: cinza = sem cultura, verde-claro = falta plantar, verde = plantando. */
export const CORES_PADRAO: CoresStatus = { sem: "#BDBDBD", falta: "#D3E6A6", plantando: "#2E9B3E", finalizado: "#3E5923", finalizadoPorVariedade: true };
export const CHAVE_CORES = "plantio.cores_status";
export const CULTURAS_PLANTIO: Record<string, string> = { SOYBEANS: "Soja", CORN: "Milho", COTTON: "Algodão", RICE: "Arroz" };

const n = (v: unknown): number => (v == null ? 0 : Number(v));
const s = (v: unknown) => (v == null ? "" : String(v));

function sb() {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  return c;
}
async function rpcPaginado(fn: string, args: Record<string, unknown>): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await sb().rpc(fn, args).range(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Record<string, unknown>[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

const SIT: Record<string, SitPlantio> = { SEM_CULTURA: "SEM_CULTURA", NAO_INICIADO: "FALTA", EM_ANDAMENTO: "PLANTANDO", CONCLUIDO: "FINALIZADO", ENCERRADO_MANUAL: "FINALIZADO" };

export async function listTalhoesPlantio(safra: string, cultura: string): Promise<TalhaoPlantio[]> {
  const rows = await rpcPaginado("app_plantio_talhao_rpc", { p_safra: safra, p_cultura: cultura });
  return rows.map((r) => ({
    fazenda: s(r["fazenda"]), talhao: s(r["talhao"]), areaHa: n(r["area_ha"]), meta: n(r["meta_ha"]), realizado: n(r["realizado_ha"]),
    pct: r["pct"] == null ? null : Number(r["pct"]), situacao: SIT[s(r["situacao"])] ?? "SEM_CULTURA",
    primeiroDia: s(r["primeiro_dia"]), ultimoDia: s(r["ultimo_dia"]), janelaIni: s(r["janela_ini"]), janelaFim: s(r["janela_fim"]),
    variedades: ((r["variedades"] as { id: number | null; nome: string; cor: string | null; ha: number }[] | null) ?? []).map((v) => ({ id: v.id ?? null, nome: v.nome, cor: v.cor ?? null, ha: Number(v.ha ?? 0) })),
  }));
}
/** Safra sem planejamento (ex.: 25/26): monta os talhões pelo que as máquinas plantaram; a meta é a área do talhão. */
export function montarTalhoesPlantioSemPlano(dias: DiaPlantio[], geo: { fazenda: string; talhao: string; areaHa: number | null }[]): TalhaoPlantio[] {
  const area = new Map<string, number>();
  for (const g of geo) if (g.areaHa != null && g.areaHa > 0) area.set(`${g.fazenda}|${g.talhao}`, g.areaHa);
  const por = new Map<string, { fazenda: string; talhao: string; ha: number; dias: string[]; vars: Map<string, number> }>();
  for (const d of dias) {
    if (!(d.ha > 0)) continue;
    const k = `${d.fazenda}|${d.talhao}`;
    const e = por.get(k) ?? { fazenda: d.fazenda, talhao: d.talhao, ha: 0, dias: [] as string[], vars: new Map<string, number>() };
    e.ha += d.ha; e.dias.push(d.dia);
    const v = d.variedadeJd && d.variedadeJd !== "---" ? d.variedadeJd : "Outras";
    e.vars.set(v, (e.vars.get(v) ?? 0) + d.ha);
    por.set(k, e);
  }
  const out: TalhaoPlantio[] = [];
  for (const [k, e] of por) {
    const a = area.get(k) ?? e.ha;
    const realizado = Math.min(e.ha, a);
    const ds = [...e.dias].sort();
    out.push({
      fazenda: e.fazenda, talhao: e.talhao, areaHa: a, meta: a, realizado, pct: a > 0 ? (100 * realizado) / a : null,
      situacao: a > 0 && realizado >= 0.98 * a ? "FINALIZADO" : "PLANTANDO",
      primeiroDia: ds[0] ?? "", ultimoDia: ds[ds.length - 1] ?? "", janelaIni: "", janelaFim: "",
      variedades: [...e.vars.entries()].map(([nome, ha]) => ({ id: null, nome, cor: null, ha: Math.round(ha * 100) / 100 })).sort((x, y) => y.ha - x.ha),
    });
  }
  return out;
}
export async function listDiasPlantio(safra: string, cultura: string): Promise<DiaPlantio[]> {
  const rows = await rpcPaginado("app_plantio_dia_rpc", { p_safra: safra, p_cultura: cultura });
  return rows.map((r) => ({
    dia: s(r["dia"]), fazenda: s(r["fazenda"]), talhao: s(r["talhao"]), maquina: s(r["maquina"]) || "—", operador: s(r["operador"]) || "—",
    variedadeJd: s(r["variedade_jd"]), ha: n(r["ha"]), horas: n(r["horas"]), litros: n(r["litros"]),
  }));
}
export async function getCoresStatus(): Promise<CoresStatus> {
  const { data, error } = await sb().rpc("app_preferencia_get", { p_chave: CHAVE_CORES });
  if (error || !data) return CORES_PADRAO; // antes do SQL ou sem preferência salva: usa o padrão
  return { ...CORES_PADRAO, ...(data as Partial<CoresStatus>) };
}
export async function setCoresStatus(c: CoresStatus): Promise<void> {
  const { error } = await sb().rpc("app_preferencia_set", { p_chave: CHAVE_CORES, p_valor: c });
  if (error) throw new Error(error.message);
}

// ------------------------------------------------------------------------------------------------
// Cálculos
// ------------------------------------------------------------------------------------------------

const DIA_MS = 86400000;
export const ms = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return Date.UTC(y!, m! - 1, dd!); };
export const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
export const dmy = (d: string) => (d ? d.split("-").reverse().slice(0, 2).join("/") : "—");
export const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const pct1 = (v: number | null) => (v == null ? "—" : `${fmt(Math.min(v, 100))}%`);

const FALLBACK = ["#7B2FBE", "#1F4FE0", "#F28C28", "#D7263D", "#1B998B", "#E83E8C", "#8D5524", "#F2C94C", "#2EC4F1", "#1F3A93", "#B5179E", "#FF6B6B"];
export function corVariedade(v: { nome: string; cor: string | null; id: number | null }): string {
  if (v.cor) return v.cor;
  if (v.id == null) return "#9A968A";
  let h = 0;
  for (const ch of v.nome) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FALLBACK[h % FALLBACK.length]!;
}

/** As mesmas folhas servem ao plantio e à colheita: aqui ficam só as palavras e o que muda de uma para a outra. */
export interface Textos {
  oper: "PLANTIO" | "COLHEITA"; Oper: string; oper1: string; titulo: string; andamento: string; nao: string; concl: string; Feito: string; feitos: string; Fazendo: string; aFazer: string; chipFazendo: string; colFeito: string; pctTit: string; pctCol: string;
  verbo: string; emOper: string; legFalta: string; legFeito: string; fimPlano: string;
}
const T_PLANTIO: Textos = {
  oper: "PLANTIO", Oper: "Plantio", oper1: "do plantio", titulo: "Relatório de Plantio", andamento: "Andamento · Plantio", nao: "plantio não iniciado", concl: "plantio concluído", Feito: "Plantado", feitos: "plantados", Fazendo: "Plantando", aFazer: "A plantar", chipFazendo: "EM PLANTIO", colFeito: "Plantado (ha)", pctTit: "% de plantio", pctCol: "% plantio",
  verbo: "plantou", emOper: "em plantio", legFalta: "restante", legFeito: "Finalizado", fimPlano: "Fim previsto no Planejamento"
};
export const T_COLHEITA: Textos = {
  oper: "COLHEITA", Oper: "Colheita", oper1: "da colheita", titulo: "Relatório de Colheita", andamento: "Andamento · Colheita", nao: "colheita não iniciada", concl: "colheita concluída", Feito: "Colhido", feitos: "colhidos", Fazendo: "Em colheita", aFazer: "A colher", chipFazendo: "EM COLHEITA", colFeito: "Colhido (ha)", pctTit: "% colhido", pctCol: "% colhido",
  verbo: "colheu", emOper: "em colheita", legFalta: "a colher", legFeito: "Colhido", fimPlano: "Início e fim previstos no Planejamento"
};
/** Textos do relatório que está sendo montado (a montagem é síncrona). */
let T: Textos = T_PLANTIO;
const colheita = () => T.oper === "COLHEITA";

export type StatusFaz = "NAO_INICIADO" | "EM_PLANTIO" | "CONCLUIDO";
export interface ResumoFaz {
  fazenda: string; area: number; plantado: number; restante: number; pct: number | null; talhoes: number; talhoesFeitos: number; talhoesPlantando: number;
  inicio: string; ultimo: string; diasEfetivos: number; diasCalendario: number; maquinas: number; haDia: number | null; haHora: number | null; lHa: number | null;
  janelaFim: string; projecao: string; status: StatusFaz; diasMarcados: string[];
  /** ritmo (ha por dia de trabalho, últimos 7 dias efetivos) e dias que faltam: de trabalho e corridos (já considerando a frequência de dias trabalhados). */
  ritmo: number | null; diasTrab: number | null; diasRest: number | null;
  /** colheita: primeira data prevista no planejamento, para a fazenda que ainda não começou */ inicioPrev?: string;
}

const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Dia efetivo de plantio = dia em que a fazenda trabalhou pelo menos 1 ha. */
export function diasEfetivosPorFazenda(dias: DiaPlantio[]): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  for (const d of dias) {
    const m = out.get(d.fazenda) ?? new Map<string, number>();
    m.set(d.dia, (m.get(d.dia) ?? 0) + d.ha);
    out.set(d.fazenda, m);
  }
  return out;
}

export function resumirFazendas(talhoes: TalhaoPlantio[], dias: DiaPlantio[], base: string): Map<string, ResumoFaz> {
  const out = new Map<string, ResumoFaz>();
  const porDia = diasEfetivosPorFazenda(dias);
  const fazs = [...new Set(talhoes.filter((t) => t.meta > 0).map((t) => t.fazenda))];
  for (const f of fazs) {
    const ts = talhoes.filter((t) => t.fazenda === f && t.meta > 0);
    const area = soma(ts.map((t) => t.meta));
    const plantado = soma(ts.map((t) => Math.min(t.realizado, t.meta)));
    const restante = Math.max(area - plantado, 0);
    const pct = area > 0 ? (100 * plantado) / area : null;
    const mapa = porDia.get(f) ?? new Map<string, number>();
    const marcados = [...mapa.entries()].filter(([, ha]) => ha >= 1).map(([d]) => d).sort();
    const rows = dias.filter((d) => d.fazenda === f);
    const haMaq = soma(rows.map((r) => r.ha)), horas = soma(rows.map((r) => r.horas)), litros = soma(rows.map((r) => r.litros));
    const status: StatusFaz = pct != null && pct >= 98 ? "CONCLUIDO" : plantado > 0 ? "EM_PLANTIO" : "NAO_INICIADO";
    const inicio = marcados[0] ?? "", ultimo = marcados[marcados.length - 1] ?? "";
    const fimCal = status === "CONCLUIDO" ? ultimo : base;
    const diasCalendario = inicio && fimCal ? Math.round((ms(fimCal) - ms(inicio)) / DIA_MS) + 1 : 0;
    const janelaFim = ts.map((t) => t.janelaFim).filter(Boolean).sort().pop() ?? "";
    let projecao = "", ritmoOut: number | null = null, diasTrab: number | null = null, diasRest: number | null = null;
    if (status === "EM_PLANTIO" && restante > 0 && marcados.length) {
      const ult7 = marcados.slice(-7);
      const escala = haMaq > 0 ? plantado / haMaq : 1; // tira a sobreposição que a máquina soma duas vezes
      const ritmo = (soma(ult7.map((d) => mapa.get(d) ?? 0)) / ult7.length) * escala;
      const nos14 = marcados.filter((d) => ms(base) - ms(d) < 14 * DIA_MS).length;
      const corridos = Math.max(1, Math.min(14, Math.round((ms(base) - ms(inicio)) / DIA_MS) + 1)); // no começo do plantio ainda não há 14 dias
      const frac = Math.min(1, Math.max(0.35, nos14 / corridos));
      if (ritmo > 0) {
        ritmoOut = ritmo; diasTrab = Math.ceil(restante / ritmo); diasRest = Math.ceil(restante / ritmo / frac);
        projecao = iso(ms(base) + diasRest * DIA_MS);
      }
    }
    out.set(f, {
      fazenda: f, area, plantado, restante, pct, talhoes: ts.length, talhoesFeitos: ts.filter((t) => t.situacao === "FINALIZADO").length,
      talhoesPlantando: ts.filter((t) => t.situacao === "PLANTANDO").length, inicio, ultimo, diasEfetivos: marcados.length, diasCalendario,
      maquinas: new Set(rows.map((r) => r.maquina).filter((m) => m !== "—")).size, haDia: marcados.length ? plantado / marcados.length : null,
      haHora: horas > 0 ? haMaq / horas : null, lHa: haMaq > 0 && litros > 0 ? litros / haMaq : null, janelaFim, projecao, status, diasMarcados: marcados, ritmo: ritmoOut, diasTrab, diasRest,
    });
  }
  return out;
}

/** Área plantada por variedade numa lista de talhões (reparte o plantado do talhão pela fatia de cada variedade na máquina). */
export function haPorVariedade(ts: TalhaoPlantio[]): { id: number | null; nome: string; cor: string; ha: number }[] {
  const acc = new Map<string, { id: number | null; nome: string; cor: string; ha: number }>();
  for (const t of ts) {
    const tot = soma(t.variedades.map((v) => v.ha));
    if (tot <= 0 || t.meta <= 0) continue;
    const plantado = Math.min(t.realizado, t.meta);
    if (plantado <= 0) continue;
    for (const v of t.variedades) {
      const k = `${v.id ?? "x"}|${v.nome}`;
      const a = acc.get(k) ?? { id: v.id, nome: v.nome, cor: corVariedade(v), ha: 0 };
      a.ha += (plantado * v.ha) / tot;
      acc.set(k, a);
    }
  }
  return [...acc.values()].sort((a, b) => b.ha - a.ha);
}

// ------------------------------------------------------------------------------------------------
// HTML (tela e PDF) — A4 paisagem, padrão GMS
// ------------------------------------------------------------------------------------------------

/**
 * Cor de cada fazenda nos gráficos: as cinco cores oficiais do manual da GMS, sem alteração, e o cobre (Uirapuru) para completar as seis.
 * A sigla dentro da barra reforça quem é quem.
 */
export const COR_FAZ: Record<string, string> = { AL: "#251C10", CR: "#3E5923", MJ: "#E1B75A", SM: "#6D4B16", UI: "#B87333", VS: "#A0C64B" };
const COR_FAZ_TEXTO: Record<string, string> = { AL: "#fff", CR: "#fff", MJ: "#222", SM: "#fff", UI: "#fff", VS: "#222" };
export const topo = (titulo: string, destaque = "") => cabecalhoGms({ titulo, destaque });
/** Texto curto da estimativa de término de uma fazenda. */
function textoTermino(r: ResumoFaz): { data: string; detalhe: string } {
  if (r.status === "CONCLUIDO") return { data: dmy(r.ultimo), detalhe: T.concl };
  if (!r.projecao || r.diasRest == null) return { data: "—", detalhe: r.status === "NAO_INICIADO" ? `${T.nao}${r.inicioPrev ? ` · início previsto ${dmy(r.inicioPrev)}` : ""}` : colheita() && r.ritmo != null && r.diasEfetivos <= 3 ? "a partir do 3º dia inteiro de colheita" : "sem ritmo recente" };
  return { data: dmy(r.projecao), detalhe: `em ~${r.diasRest} dias · ${r.diasTrab} dias de ${T.Oper.toLowerCase()} a ${fmt(r.ritmo, 0)} ha/dia` };
}
const kpi = (rot: string, val: string, cor = "#A0C64B") => `<div class="kpi" style="border-top-color:${cor}"><small>${esc(rot)}</small><b>${esc(val)}</b></div>`;
const barra = (pct: number | null, cor = "#8DB63C") => `<div class="bar"><i style="width:${Math.min(100, Math.max(0, pct ?? 0)).toFixed(1)}%;background:${cor}"></i></div>`;
const chipStatus = (st: StatusFaz) => {
  const [t, bg, fg] = st === "CONCLUIDO" ? ["CONCLUÍDO", "#A0C64B", "#222"] : st === "EM_PLANTIO" ? [T.chipFazendo, "#2E9B3E", "#fff"] : ["NÃO INICIADO", "#9a968a", "#fff"];
  return `<span class="chip" style="background:${bg};color:${fg}">${t}</span>`;
};

export interface Pagina { id: string; titulo: string; html: string }
export interface EntradaRelatorio {
  cultura: string; safra: string; talhoes: TalhaoPlantio[]; dias: DiaPlantio[]; geo: GeoTalhao[]; cores: CoresStatus; gerado?: Date;
  /** Polígonos reais da área plantada por variedade (shapefile JD); quando existem, o mapa da fazenda mostra a variedade em cada trecho. */
  poligonos?: PoligonoPlantio[] | undefined;
  /** Posição do relatório (AAAA-MM-DD). Sem ela, vale o último dia com dados. */
  posicao?: string | undefined;
  /** Plantio por turno (só quando a cultura está configurada com 2 turnos e há coleta por hora). */
  turnos?: TurnoDia[] | undefined;
  turnoCfg?: TurnoCfg | undefined;
  /** Relatório de colheita: textos, resumo por fazenda com as contas da colheita, operadores e as folhas de talhões. */
  textos?: Textos | undefined; resumo?: Map<string, ResumoFaz> | undefined; operadores?: DiaPlantio[] | undefined; porTalhao?: ((fazenda: string) => string) | undefined;
}

/**
 * Volta o relatório no tempo: só conta o que as máquinas trabalharam até `data` e refaz realizado, % e situação de cada talhão.
 * O realizado de hoje é repartido pelos dias de cada talhão (tira a sobreposição que a máquina soma duas vezes).
 */
export function posicionarEm(talhoes: TalhaoPlantio[], dias: DiaPlantio[], data: string): { talhoes: TalhaoPlantio[]; dias: DiaPlantio[] } {
  const ate = dias.filter((d) => d.dia <= data);
  const totalTal = new Map<string, number>(), ateTal = new Map<string, number>();
  for (const d of dias) { const k = `${d.fazenda}|${d.talhao}`; totalTal.set(k, (totalTal.get(k) ?? 0) + d.ha); }
  for (const d of ate) { const k = `${d.fazenda}|${d.talhao}`; ateTal.set(k, (ateTal.get(k) ?? 0) + d.ha); }
  const novos = talhoes.map((t) => {
    if (t.meta <= 0) return t;
    const k = `${t.fazenda}|${t.talhao}`, tot = totalTal.get(k) ?? 0;
    const real = tot > 0 ? Math.min(((ateTal.get(k) ?? 0) * t.realizado) / tot, t.meta) : 0;
    const situacao: SitPlantio = real >= 0.98 * t.meta ? "FINALIZADO" : real > 0 ? "PLANTANDO" : "FALTA";
    return { ...t, realizado: real, pct: (100 * real) / t.meta, situacao };
  });
  return { talhoes: novos, dias: ate };
}

/** Cor do talhão no mapa: por situação; finalizado pode usar a cor da variedade (ou listras, se houver duas). */
function preenchimento(t: TalhaoPlantio, cores: CoresStatus, defs: string[]): string {
  if (t.situacao === "SEM_CULTURA" || t.meta <= 0) return cores.sem;
  if (t.situacao === "FALTA") return cores.falta;
  if (t.situacao === "PLANTANDO") return cores.plantando;
  if (!cores.finalizadoPorVariedade || !t.variedades.length) return cores.finalizado;
  const tot = soma(t.variedades.map((v) => v.ha)) || 1;
  const [a, b] = t.variedades;
  if (b && b.ha / tot >= 0.25) {
    const id = `lst${defs.length}`;
    const c1 = corVariedade(a!), c2 = corVariedade(b);
    defs.push(`<pattern id="${id}" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="14" height="14" fill="${c1}"/><rect width="7" height="14" fill="${c2}"/></pattern>`);
    return `url(#${id})`;
  }
  return corVariedade(a!);
}

// ---- centro real do polígono (pólo de inacessibilidade): é o ponto mais distante da borda ----------
type Anel = [number, number][];
function dist2Seg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  let x = ax, y = ay, dx = bx - x, dy = by - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((px - x) * dx + (py - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) { x = bx; y = by; } else if (t > 0) { x += dx * t; y += dy * t; }
  }
  dx = px - x; dy = py - y;
  return dx * dx + dy * dy;
}
/** Distância assinada (positiva dentro) de um ponto à borda; anéis = contorno + furos (regra par-ímpar). */
function distBorda(x: number, y: number, aneis: Anel[]): number {
  let dentro = false, min = Infinity;
  for (const r of aneis) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i]!, b = r[j]!;
      if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) dentro = !dentro;
      const d = dist2Seg(x, y, a[0], a[1], b[0], b[1]);
      if (d < min) min = d;
    }
  }
  return (dentro ? 1 : -1) * Math.sqrt(min);
}
function poloInterno(aneis: Anel[], precisao = 0.6): { x: number; y: number; d: number } {
  const ext = aneis[0]!;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of ext) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const w = x1 - x0, h = y1 - y0, tam = Math.min(w, h);
  const cel = (x: number, y: number, hh: number) => { const d = distBorda(x, y, aneis); return { x, y, h: hh, d, max: d + hh * Math.SQRT2 }; };
  if (tam === 0) return { x: x0, y: y0, d: 0 };
  let fila: ReturnType<typeof cel>[] = [];
  for (let x = x0; x < x1; x += tam) for (let y = y0; y < y1; y += tam) fila.push(cel(x + tam / 2, y + tam / 2, tam / 2));
  let melhor = cel(x0 + w / 2, y0 + h / 2, 0);
  for (const c of fila) if (c.d > melhor.d) melhor = c;
  let guarda = 0;
  while (fila.length && guarda++ < 4000) {
    fila.sort((a, b) => b.max - a.max);
    const c = fila.shift()!;
    if (c.d > melhor.d) melhor = c;
    if (c.max - melhor.d <= precisao) continue;
    const hh = c.h / 2;
    fila.push(cel(c.x - hh, c.y - hh, hh), cel(c.x + hh, c.y - hh, hh), cel(c.x - hh, c.y + hh, hh), cel(c.x + hh, c.y + hh, hh));
  }
  return { x: melhor.x, y: melhor.y, d: melhor.d };
}

/** Limpeza do mapa de variedade (mesmo critério usado no localizador de variedade das colheitadeiras, safra 26/27). */
const LIMPA_HA = 4; // pedaço de outra variedade até 4 ha…
const LIMPA_BORDA_M = 90; // …inteiro a até 90 m da borda do talhão = replantio de bordadura
const FECHA_M = 8; // faixas sem registro mais finas que isto, entre passadas, são fechadas

let contadorMapa = 0;
export function svgMapaPlantio(geo: GeoTalhao[], talhoes: TalhaoPlantio[], fazenda: string, cores: CoresStatus, pol: PoligonoPlantio[] = [], modo: "status" | "variedade" | "misto" = "status"): string {
  const g = geo.filter((x) => x.fazenda === fazenda && x.aneis.length);
  if (!g.length) return `<div class="vazio">Contornos não disponíveis para esta fazenda.</div>`;
  const porTal = new Map(talhoes.filter((t) => t.fazenda === fazenda).map((t) => [t.talhao, t] as const));
  // a fazenda inteira aparece: talhões sem a cultura (sem plantio, colheita ou operação) ficam na cor "Sem plantio" com contorno tracejado
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const t of g) for (const a of t.aneis) for (const [x, y] of a) { if (x! < minX) minX = x!; if (x! > maxX) maxX = x!; if (y! < minY) minY = y!; if (y! > maxY) maxY = y!; }
  const k = Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
  const W = (maxX - minX) * k, H = maxY - minY;
  const esc1000 = 1000 / Math.max(W, H);
  const pw = W * esc1000, ph = H * esc1000, m = 12;
  const Pn = (x: number, y: number): [number, number] => [(x - minX) * k * esc1000 + m, (maxY - y) * esc1000 + m];
  const P = (x: number, y: number) => { const [a, b] = Pn(x, y); return `${a.toFixed(1)},${b.toFixed(1)}`; };
  const fs = Math.min(24, Math.max(8, 1000 / (Math.sqrt(g.length) * 10)));
  const doisNiveis = g.length <= 36;
  const defs: string[] = [];
  let paths = "", rotulos = "";
  contadorMapa++;
  const prefixo = `m${contadorMapa}_`;
  const clips: string[] = [];
  const polDe = new Map<string, PoligonoPlantio[]>();
  if (modo !== "status") for (const q of pol) if (q.fazenda === fazenda) { const l = polDe.get(q.talhao); if (l) l.push(q); else polDe.set(q.talhao, [q]); }
  for (const t of g) {
    const info = porTal.get(t.talhao);
    const sem = !info || info.meta <= 0;
    const d = t.aneis.map((a) => `M${a.map(([x, y]) => P(x!, y!)).join("L")}Z`).join("");
    const pols = modo !== "status" && !sem ? (polDe.get(t.talhao) ?? []).filter((q) => q.aneis.length) : [];
    if (modo !== "status" && !sem && pols.length) {
      // Limpeza igual à do localizador de variedade das colheitadeiras:
      // 1) variedade principal do talhão = a de maior área;
      // 2) pedaços pequenos (até LIMPA_HA) de outra variedade, inteiros a até LIMPA_BORDA_M da borda (replantio na bordadura), ganham a cor da principal;
      // 3) falhas: talhão finalizado tem o fundo na cor da principal (curvas, terraços e cantos sem registro somem);
      //    em plantio, faixas finas sem registro (até FECHA_M) entre passadas são fechadas com a cor da própria variedade.
      const mUn = 111320 / esc1000; // metros por unidade do desenho
      const aneisT: Anel[] = t.aneis.map((a) => a.map(([x, y]) => Pn(x!, y!)));
      const porVar = new Map<string, { ha: number; cor: string }>();
      for (const q of pols) { const c = corVariedade({ nome: q.variedade, cor: q.cor, id: q.variedadeId }); const a = porVar.get(q.variedade); if (a) a.ha += q.ha; else porVar.set(q.variedade, { ha: q.ha, cor: c }); }
      const [principal, dp] = [...porVar.entries()].sort((a, b) => b[1].ha - a[1].ha)[0]!;
      const corP = dp.cor;
      const finalizado = info!.situacao === "FINALIZADO";
      const fecha = (FECHA_M / mUn).toFixed(2);
      const anelD = (a: number[][]) => `M${a.map(([x, y]) => P(x!, y!)).join("L")}Z`;
      const idc = `${prefixo}c${clips.length}`;
      clips.push(`<clipPath id="${idc}"><path d="${d}" clip-rule="evenodd"/></clipPath>`);
      paths += `<path d="${d}" fill="${finalizado ? corP : modo === "misto" ? cores.falta : "#E4E2D6"}" fill-rule="evenodd"/><g clip-path="url(#${idc})">`;
      let limpos = "";
      for (const q of [...pols].sort((a, b) => b.ha - a.ha)) {
        const c = corVariedade({ nome: q.variedade, cor: q.cor, id: q.variedadeId });
        let manter = q.aneis;
        if (q.variedade !== principal) {
          manter = [];
          for (const a of q.aneis) {
            const pa = a.map(([x, y]) => Pn(x!, y!));
            let ar = 0;
            for (let i = 0, j = pa.length - 1; i < pa.length; j = i++) ar += (pa[j]![0] + pa[i]![0]) * (pa[j]![1] - pa[i]![1]);
            const ha = (Math.abs(ar) / 2) * mUn * mUn / 10000;
            const naBorda = pa.every(([x, y]) => Math.abs(distBorda(x, y, aneisT)) * mUn <= LIMPA_BORDA_M);
            if (ha <= LIMPA_HA && naBorda) limpos += anelD(a); else manter.push(a);
          }
        }
        if (manter.length) paths += `<path d="${manter.map(anelD).join("")}" fill="${c}" fill-rule="evenodd" stroke="${c}" stroke-width="${fecha}" stroke-linejoin="round"/>`;
      }
      if (limpos) paths += `<path d="${limpos}" fill="${corP}" stroke="${corP}" stroke-width="${fecha}" stroke-linejoin="round"/>`;
      paths += `</g><path d="${d}" fill="none" stroke="#2d3a1a" stroke-width="1.1"/>`;
    } else {
      const fill = modo === "variedade" ? (sem ? cores.sem : "#E4E2D6") : info ? preenchimento(info, cores, defs) : cores.sem;
      paths += `<path d="${d}" fill="${fill}" fill-rule="evenodd" stroke="${sem ? "#8d8a7e" : "#2d3a1a"}" stroke-width="${sem ? 0.8 : 1.1}"${sem ? ' stroke-dasharray="3 2"' : ""}/>`;
    }
    // contorno maior + furos que ficam dentro dele; o rótulo vai no ponto mais afastado da borda (centro visual)
    const proj: Anel[] = t.aneis.map((a) => a.map(([x, y]) => Pn(x!, y!)));
    const caixa = (a: Anel) => { const xs = a.map((p) => p[0]), ys = a.map((p) => p[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };
    let iMaior = 0, areaMax = -1;
    proj.forEach((a, i) => { const c = caixa(a); const ar = (c.x1 - c.x0) * (c.y1 - c.y0); if (ar > areaMax) { areaMax = ar; iMaior = i; } });
    const cm = caixa(proj[iMaior]!);
    const furos = proj.filter((a, i) => { if (i === iMaior) return false; const c = caixa(a); return c.x0 >= cm.x0 && c.x1 <= cm.x1 && c.y0 >= cm.y0 && c.y1 <= cm.y1; });
    const aneisPol: Anel[] = [proj[iMaior]!, ...furos];
    const polo = poloInterno(aneisPol);
    const X = polo.x.toFixed(1), Y = polo.y;
    const polsT = modo !== "status" && info && info.meta > 0 ? polDe.get(t.talhao) ?? [] : [];
    const porVarT = new Map<string, number>();
    for (const q of polsT) porVarT.set(q.variedade, (porVarT.get(q.variedade) ?? 0) + q.ha);
    const varsT = [...porVarT.entries()].sort((a, b) => b[1] - a[1]);
    const nomeVar = varsT.length ? `${varsT[0]![0].slice(0, 12)}${varsT.length > 1 ? " +" + (varsT.length - 1) : ""}` : "";
    const dois = doisNiveis && !!info && info.meta > 0 && (modo !== "variedade" || !!nomeVar);
    const pctTxt = dois ? (modo === "variedade" ? nomeVar : `${Math.round(Math.min(info!.pct ?? 0, 100))}%`) : "";
    // encolhe a letra até o bloco de texto (retângulo) caber inteiro dentro do polígono
    const larg = (sz: number) => Math.max(t.talhao.length * 0.62 * sz, dois ? pctTxt.length * 0.6 * sz * 0.82 : 0);
    const meia = (sz: number) => (dois ? 0.86 : 0.36) * sz;
    const cabe = (sz: number) => {
      const hw = larg(sz) / 2 + 0.6, hh = meia(sz) + 0.6;
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]] as const) if (distBorda(polo.x + dx * hw, Y + dy * hh, aneisPol) < 0) return false;
      return true;
    };
    let tam = fs;
    while (tam > 4.5 && !cabe(tam)) tam *= 0.94;
    const txt = (y: number, t1: string, sz: number) => `<text x="${X}" y="${y.toFixed(1)}" font-size="${sz.toFixed(1)}" text-anchor="middle" font-weight="700" fill="#111" stroke="#fff" stroke-width="${(sz * 0.12).toFixed(1)}" stroke-linejoin="round" paint-order="stroke">${esc(t1)}</text>`;
    if (dois) rotulos += txt(Y - tam * 0.14, t.talhao, tam) + txt(Y + tam * 0.86, pctTxt, tam * 0.82);
    else rotulos += txt(Y + tam * 0.36, t.talhao, tam);
  }
  const norte = `<g transform="translate(${(pw + m - 16).toFixed(0)},${m + 4})"><path d="M0,0 L-5,14 L0,11 L5,14Z" fill="#222"/><text y="26" font-size="11" text-anchor="middle" font-weight="700" fill="#222">N</text></g>`;
  const defsTxt = defs.length || clips.length ? `<defs>${defs.join("").replace(/id="lst/g, `id="${prefixo}lst`)}${clips.join("")}</defs>` : "";
  const body = (defsTxt + paths + rotulos + norte).replace(/url\(#lst/g, `url(#${prefixo}lst`);
  return `<svg viewBox="0 0 ${(pw + 2 * m).toFixed(0)} ${(ph + 2 * m).toFixed(0)}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%" preserveAspectRatio="xMidYMid meet">${body}</svg>`;
}

/**
 * Quadro "Cultivares plantadas" do mapa da fazenda: TODAS as variedades, com área, % e todos os talhões em que foram plantadas
 * (em negrito o talhão em que ela é a principal). O quadro vai ao lado do mapa (mapa alto) ou embaixo (mapa largo), o que deixar
 * o mapa maior, e a letra é ajustada para tudo caber sem cortar.
 */
interface ItemVar { nome: string; cor: string; ha: number; pct: number; /** colheita: ha já colhidos dessa variedade */ feito?: number; tals: { nome: string; principal: boolean }[] }
function itensVariedades(ts0: TalhaoPlantio[]): ItemVar[] {
  if (colheita()) {
    // na colheita a lista traz tudo o que foi plantado e quanto já saiu de cada variedade
    const feito = new Map(haPorVariedade(ts0).map((v) => [`${v.id ?? "x"}|${v.nome}`, v.ha]));
    return listarVariedades(ts0.map((t) => ({ ...t, realizado: t.meta }))).map((v) => ({ ...v, feito: feito.get(v.chave) ?? 0 }));
  }
  return listarVariedades(ts0);
}
function listarVariedades(ts: TalhaoPlantio[]): (ItemVar & { chave: string })[] {
  const base = haPorVariedade(ts.filter((t) => t.meta > 0)).filter((v) => v.ha > 0);
  const total = soma(base.map((v) => v.ha));
  const porK = new Map(base.map((v) => [`${v.id ?? "x"}|${v.nome}`, { ...v, tals: new Map<string, boolean>() }] as const));
  for (const t of ts) {
    if (t.meta <= 0 || t.realizado <= 0) continue;
    const vs = t.variedades.filter((v) => v.ha > 0);
    const top = [...vs].sort((a, b) => b.ha - a.ha)[0];
    for (const v of vs) porK.get(`${v.id ?? "x"}|${v.nome}`)?.tals.set(t.talhao, v === top);
  }
  return [...porK.entries()].map(([chave, v]) => ({
    chave, nome: v.nome, cor: v.cor, ha: v.ha, pct: total > 0 ? (100 * v.ha) / total : 0,
    tals: [...v.tals.entries()].sort((a, b) => a[0].localeCompare(b[0], "pt-BR", { numeric: true })).map(([nome, principal]) => ({ nome, principal })),
  }));
}
/** Maior letra (px) e nº de colunas em que a lista cabe na caixa larg × alt (px). */
function ajustarLista(itens: ItemVar[], larg: number, alt: number, colunas: number[]): { f: number; cols: number; alt: number } {
  // menos colunas primeiro (lista mais legível); só divide em mais colunas se a letra ficaria abaixo de 7,5 px
  for (const [k, cols] of colunas.entries()) {
    for (let f = 10.5; f >= (k === colunas.length - 1 ? 5 : 7.5); f -= 0.25) {
      const w = (larg - (cols - 1) * 12) / cols - 14;
      const ft = f * 0.86;
      const alturas = itens.map((it) => {
        const chars = it.tals.reduce((a, t) => a + t.nome.length + 3, 0);
        const linhas = it.tals.length ? Math.ceil((chars * 0.56 * ft) / w) : 0;
        const cab = Math.ceil(((it.nome.length + (it.feito == null ? 15 : 22)) * 0.6 * f + 16) / w);
        return cab * f * 1.3 + linhas * ft * 1.28 + 4;
      });
      // colunas preenchidas em ordem (como o CSS column-count), equilibradas
      const tot = soma(alturas);
      let col = 0, acc = 0, maxCol = 0;
      for (const h of alturas) { if (acc + h > tot / cols + 1 && col < cols - 1 && acc > 0) { maxCol = Math.max(maxCol, acc); acc = 0; col++; } acc += h; }
      maxCol = Math.max(maxCol, acc);
      const h = maxCol + f * 1.4 + 6;
      if (h <= alt) return { f, cols, alt: h };
    }
  }
  return { f: 5, cols: colunas[colunas.length - 1]!, alt };
}
function htmlVariedades(itens: ItemVar[], f: number, cols: number): string {
  if (!itens.length) return `<div class="ovt">Cultivares plantadas</div><div class="vt">Sem plantio registrado.</div>`;
  const lin = itens.map((v) => `<div class="vl"><div class="vh"><em><i style="background:${v.cor}"></i><b>${esc(v.nome)}</b></em><span>${v.feito != null ? `${fmt(v.feito, 0)} de ${fmt(v.ha, 0)} ha · ${pct1(v.ha > 0 ? (100 * v.feito) / v.ha : 0)}` : `${v.ha < 0.5 ? "< 1" : fmt(v.ha, 0)} ha · ${v.pct < 0.5 ? "< 1" : fmt(v.pct, 0)}%`}</span></div>${v.tals.length ? `<div class="vt">${v.tals.map((t) => { const n = esc(t.nome).replace(/ /g, "&nbsp;"); return t.principal ? `<b>${n}</b>` : n; }).join(" · ")}</div>` : ""}</div>`).join("");
  return `<div class="ovt">${colheita() ? "Colhido por cultivar" : "Cultivares plantadas"} · ${itens.length} <span>negrito = variedade principal do talhão</span></div><div class="ovg" style="font-size:${f.toFixed(2)}px;column-count:${cols}">${lin}</div>`;
}
/** Caixa do mapa da fazenda (700 × 466 px úteis no A4 paisagem): escolhe lado ou embaixo para a lista de variedades. */
function mapaComVariedades(svg: string, ts: TalhaoPlantio[]): string {
  const itens = itensVariedades(ts);
  if (colheita() && !itens.length) return `<div class="mapa mapaov"><div class="mapasvg">${svg}</div></div>`;
  const W = 700, H = 466; // área útil dentro do cartão do mapa (px, A4 paisagem)
  const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  const mw = vb ? Number(vb[1]) : 1, mh = vb ? Number(vb[2]) : 1;
  // lado: a lista ocupa só a largura de que precisa (entre 30% e 46%)
  let lado = { esc: 0, larg: 0, f: 0, cols: 1 };
  for (const fr of [0.3, 0.34, 0.38, 0.42, 0.46]) {
    const a = ajustarLista(itens, W * fr - 16, H - 16, [1, 2]);
    const esc1 = Math.min((W * (1 - fr)) / mw, H / mh);
    const nota = esc1 * Math.sqrt(Math.min(a.f, 9.5) / 9.5); // mapa maior, sem deixar a letra pequena demais
    if (nota > lado.esc) lado = { esc: nota, larg: fr, f: a.f, cols: a.cols };
  }
  let baixo = { esc: 0, alt: 0, f: 0, cols: 3 };
  for (const fr of [0.22, 0.28, 0.34, 0.4, 0.46]) {
    const a = ajustarLista(itens, W - 16, H * fr - 8, [2, 3, 4]);
    const esc1 = Math.min(W / mw, (H - a.alt) / mh);
    const nota = esc1 * Math.sqrt(Math.min(a.f, 9.5) / 9.5);
    if (nota > baixo.esc) baixo = { esc: nota, alt: a.alt, f: a.f, cols: a.cols };
  }
  if (lado.esc >= baixo.esc) return `<div class="mapa mapaov lado"><div class="mapasvg">${svg}</div><div class="ovvar" style="width:${(lado.larg * 100).toFixed(0)}%">${htmlVariedades(itens, lado.f, lado.cols)}</div></div>`;
  return `<div class="mapa mapaov baixo"><div class="mapasvg">${svg}</div><div class="ovvar">${htmlVariedades(itens, baixo.f, baixo.cols)}</div></div>`;
}

function legendaStatus(cores: CoresStatus, nomeCultura: string, porVariedade = false): string {
  const it = (c: string, t: string) => `<span><i style="background:${c}"></i>${esc(t)}</span>`;
  const sem = it(cores.sem, colheita() ? `Talhão sem ${nomeCultura.toLowerCase()}` : `Sem plantio (talhão sem ${nomeCultura.toLowerCase()})`);
  if (porVariedade) return `<div class="legmapa">${it("linear-gradient(90deg,#7B2FBE,#F28C28)", "Área plantada (cor da variedade)")}${it(cores.falta, `${nomeCultura} restante`)}${sem}</div>`;
  return `<div class="legmapa">${it(cores.plantando, T.Fazendo)}${it(cores.falta, `${nomeCultura} ${T.legFalta}`)}${it(cores.finalizadoPorVariedade ? "linear-gradient(90deg,#7B2FBE,#F28C28)" : cores.finalizado, T.legFeito)}${sem}</div>`;
}

// ---- linha do tempo ---------------------------------------------------------------------------
const ICONE_PLANTA = (x: number, y: number) => `<path d="M${x} ${y}V${y - 13}M${x} ${y - 6}q-5 -1 -6 -6q5 0 6 6M${x} ${y - 9}q5 -1 6 -6q-5 0 -6 6" stroke="#4C8F2A" stroke-width="1.3" fill="#8DB63C" stroke-linecap="round"/>`;
/** Trator 8R puxando a plantadeira, parado no último dia de plantio (a frente é para a direita). `x` = último dia, `yb` = chão. */
const CONJUNTO_PLANTIO = (x: number, yb: number) =>
  `<image href="/icones/maquinas/plantadeira.png?v=3" x="${x + 2}" y="${yb - 17}" width="24" height="17" preserveAspectRatio="xMidYMax meet"/><image href="/icones/maquinas/trator.png?v=3" x="${x + 24}" y="${yb - 24}" width="35" height="24" preserveAspectRatio="xMidYMax meet"/>`;

/** Colheita: feixe colhido no dia e a colheitadeira parada no último dia. */
const FEIXE = (x: number, y: number) => `<path d="M${x} ${y}V${y - 9}" stroke="#8A5A1C" stroke-width="1.2" stroke-linecap="round"/><path d="M${x} ${y - 15}q3 3.5 0 7q-3 -3.5 0 -7M${x} ${y - 5}q-5 -.5 -5 -5.5q5 .5 5 5.5M${x} ${y - 5}q5 -.5 5 -5.5q-5 .5 -5 5.5" fill="#E1B75A" stroke="#8A5A1C" stroke-width=".7"/>`;
/** Planta de soja seca, sem folhas, com as vagens (desenho com o chão em y = 0 e 30 de altura). */
const SOJA_SECA = `<path d="M0 0C.5 -9 -.5 -18 0 -29M0 -9L-5 -15M0 -13L5 -19M0 -20L-4 -26M0 -23L4 -28" stroke="#8A5A1C" stroke-width="1.8" fill="none" stroke-linecap="round"/><g transform="translate(-5 -15.5) rotate(14) scale(0.85)"><path d="M0 0C2.6 1.6 3.1 4 2.9 6.2C2.8 8.6 1.9 10.9 -.6 12.6C-.9 10.9 -1.5 9.7 -1.4 8.1C-1.9 6.9 -1.6 5.8 -1.2 4.8C-1.5 3.2 -1 1.4 0 0Z" fill="#D9A441" stroke="#8A5A1C" stroke-width=".9" stroke-linejoin="round"/><circle cx=".9" cy="3.6" r="1" fill="#8A5A1C" opacity=".45"/><circle cx=".9" cy="6.4" r="1" fill="#8A5A1C" opacity=".45"/><circle cx=".5" cy="9" r=".9" fill="#8A5A1C" opacity=".45"/></g><g transform="translate(5 -19.5) rotate(-14) scale(0.85)"><path d="M0 0C2.6 1.6 3.1 4 2.9 6.2C2.8 8.6 1.9 10.9 -.6 12.6C-.9 10.9 -1.5 9.7 -1.4 8.1C-1.9 6.9 -1.6 5.8 -1.2 4.8C-1.5 3.2 -1 1.4 0 0Z" fill="#D9A441" stroke="#8A5A1C" stroke-width=".9" stroke-linejoin="round"/><circle cx=".9" cy="3.6" r="1" fill="#8A5A1C" opacity=".45"/><circle cx=".9" cy="6.4" r="1" fill="#8A5A1C" opacity=".45"/><circle cx=".5" cy="9" r=".9" fill="#8A5A1C" opacity=".45"/></g><g transform="translate(-4 -26.5) rotate(16) scale(0.75)"><path d="M0 0C2.6 1.6 3.1 4 2.9 6.2C2.8 8.6 1.9 10.9 -.6 12.6C-.9 10.9 -1.5 9.7 -1.4 8.1C-1.9 6.9 -1.6 5.8 -1.2 4.8C-1.5 3.2 -1 1.4 0 0Z" fill="#E8BE62" stroke="#8A5A1C" stroke-width=".9" stroke-linejoin="round"/><circle cx=".9" cy="3.6" r="1" fill="#8A5A1C" opacity=".45"/><circle cx=".9" cy="6.4" r="1" fill="#8A5A1C" opacity=".45"/><circle cx=".5" cy="9" r=".9" fill="#8A5A1C" opacity=".45"/></g><g transform="translate(4 -28.5) rotate(-16) scale(0.75)"><path d="M0 0C2.6 1.6 3.1 4 2.9 6.2C2.8 8.6 1.9 10.9 -.6 12.6C-.9 10.9 -1.5 9.7 -1.4 8.1C-1.9 6.9 -1.6 5.8 -1.2 4.8C-1.5 3.2 -1 1.4 0 0Z" fill="#E8BE62" stroke="#8A5A1C" stroke-width=".9" stroke-linejoin="round"/><circle cx=".9" cy="3.6" r="1" fill="#8A5A1C" opacity=".45"/><circle cx=".9" cy="6.4" r="1" fill="#8A5A1C" opacity=".45"/><circle cx=".5" cy="9" r=".9" fill="#8A5A1C" opacity=".45"/></g>`;
let culturaTl = "SOYBEANS";
/** Soqueira: hastes cortadas e palha, o que fica depois que a colheitadeira passa. */
const SOQUEIRA = `<path d="M-3.6 0L-4.4 -13M3 0L3.8 -18" stroke="#A8752B" stroke-width="3" /><path d="M-6.1 -12L-2.7 -14.4M2 -17L5.7 -19.4" stroke="#F1D58E" stroke-width="1.9"/><path d="M3.4 -8L7 -12M-4 -5L-7 -8.4" stroke="#A8752B" stroke-width="1.7" stroke-linecap="round"/><path d="M-8 -.8L0 -2.4M-1 .2L8 -1.6" stroke="#E1B75A" stroke-width="1.8" stroke-linecap="round"/>`;
/** Marca do dia colhido (atrás da colheitadeira) e da soja que ainda está em pé, no período planejado (à frente dela). */
const ICONE_COLHEU = (x: number, y: number) => (culturaTl === "SOYBEANS" ? `<g transform="translate(${x} ${y}) scale(.46)">${SOQUEIRA}</g>` : FEIXE(x, y));
const ICONE_EM_PE = (x: number, y: number) => `<g transform="translate(${x} ${y}) scale(.4)">${SOJA_SECA}</g>`;
let temEmPe = false; // a legenda só cita a soja em pé quando ela aparece no desenho
/** Soja em pé do dia seguinte à colheitadeira (ou do início previsto) até o fim do período. */
function sojaEmPe(r: ResumoFaz, es: EscalaTl, y: number): string {
  if (!colheita() || culturaTl !== "SOYBEANS" || r.status === "CONCLUIDO") return "";
  const de = r.ultimo || r.inicioPrev || "", ate = r.janelaFim && r.janelaFim > de ? r.janelaFim : r.projecao;
  if (!de || !ate || ate <= de) return "";
  const pxDia = es.X(ms(de) + DIA_MS) - es.X(de), passo = Math.max(1, Math.ceil(8 / pxDia)) * DIA_MS;
  const livre = r.ultimo ? es.X(r.ultimo) + larguraColhedora(es) + 8 : -Infinity; // espaço da colheitadeira
  let out = "";
  for (let t = ms(de) + (r.ultimo ? DIA_MS : 0); t <= ms(ate); t += passo) if (es.X(t) >= livre) { temEmPe = true; out += ICONE_EM_PE(+es.X(t).toFixed(1), y); }
  return out;
}
let imgColheita = "/icones/maquinas/colheitadeira-soja.png?v=3";
/** Largura da colheitadeira: maior que a soja; a folha da fazenda é desenhada numa régua mais larga e por isso pede mais. */
const larguraColhedora = (es: EscalaTl) => Math.round(es.W * 0.081);
const CONJUNTO = (x: number, yb: number, larg: number) => (colheita() ? `<image href="${imgColheita}" x="${x + 3}" y="${yb - 34}" width="${larg}" height="34" preserveAspectRatio="xMidYMax meet"/>` : CONJUNTO_PLANTIO(x, yb));
const ICONE_DIA = (x: number, y: number) => (colheita() ? ICONE_COLHEU(x, y) : ICONE_PLANTA(x, y));

interface EscalaTl { ini: number; fim: number; W: number; pad: number; X: (d: string | number) => number }
function escalaTl(ini: number, fim: number, W = 740, pad = 14): EscalaTl {
  return { ini, fim, W, pad, X: (d) => pad + (((typeof d === "number" ? d : ms(d)) - ini) / (fim - ini)) * (W - 2 * pad) };
}
function eixoTl(es: EscalaTl): string {
  let ticks = "";
  const semanas = Math.max(1, Math.ceil((es.fim - es.ini) / DIA_MS / 7 / 16)); // período longo: menos datas, para não encavalar
  for (let t = es.ini; t <= es.fim; t += DIA_MS) {
    const dt = new Date(t), dia = dt.getUTCDate();
    if (Math.round((t - es.ini) / DIA_MS) % (7 * semanas) === 0) ticks += `<line x1="${es.X(t).toFixed(1)}" x2="${es.X(t).toFixed(1)}" y1="14" y2="20" stroke="#999"/><text x="${es.X(t).toFixed(1)}" y="10" font-size="8" text-anchor="middle" fill="#555">${String(dia).padStart(2, "0")}/${String(dt.getUTCMonth() + 1).padStart(2, "0")}</text>`;
  }
  return `<svg viewBox="0 0 ${es.W} 22" style="width:100%;display:block">${ticks}<line x1="${es.pad}" x2="${es.W - es.pad}" y1="20" y2="20" stroke="#bbb"/></svg>`;
}
/** Uma linha da linha do tempo: marcas dos dias de plantio, fim previsto, projeção e dados da fazenda. */
function linhaTl(f: string, r: ResumoFaz, es: EscalaTl, H = 60): string {
  const { X } = es, y0 = 40;
  let svg = `<line x1="${es.pad}" x2="${es.W - es.pad}" y1="${y0}" y2="${y0}" stroke="#D9D4C7" stroke-width="2"/>`;
  for (let t = es.ini; t <= es.fim; t += DIA_MS) { if (Math.round((t - es.ini) / DIA_MS) % 7 === 0) svg += `<line x1="${X(t).toFixed(1)}" x2="${X(t).toFixed(1)}" y1="6" y2="${y0}" stroke="#EDEAE0"/>`; }
  svg += sojaEmPe(r, es, y0 - 1);
  for (const d of r.diasMarcados) svg += ICONE_DIA(+X(d).toFixed(1), y0 - (colheita() ? 1 : 2));
  if (r.inicio) svg += `<text x="${X(r.inicio).toFixed(1)}" y="${y0 + 14}" font-size="8" text-anchor="middle" fill="#3E5923" font-weight="700">${dmy(r.inicio)}</text>`;
  if (r.ultimo && r.ultimo !== r.inicio && !r.projecao) svg += `<text x="${X(r.ultimo).toFixed(1)}" y="${y0 + 14}" font-size="8" text-anchor="middle" fill="#3E5923" font-weight="700">${dmy(r.ultimo)}</text>`;
  if (r.ultimo && r.ultimo !== r.inicio && r.projecao) svg += `<text x="${(X(r.ultimo) - 2).toFixed(1)}" y="${y0 + 14}" font-size="8" text-anchor="middle" fill="#3E5923" font-weight="700">${dmy(r.ultimo)}</text>`;
  if (r.status === "EM_PLANTIO" && r.ultimo) svg += CONJUNTO(+X(r.ultimo).toFixed(1), y0 + 3, larguraColhedora(es));
  if (r.status === "NAO_INICIADO" && r.inicioPrev) svg += `<line x1="${X(r.inicioPrev).toFixed(1)}" x2="${X(r.inicioPrev).toFixed(1)}" y1="6" y2="${y0 + 4}" stroke="#C9A23D" stroke-width="1.4" stroke-dasharray="3 2"/><path d="M${X(r.inicioPrev).toFixed(1)} 6l9 4l-9 4z" fill="#E1B75A"/><text x="${(X(r.inicioPrev) + 11).toFixed(1)}" y="12" font-size="8.5" font-weight="700" fill="#6D4B16">início ${dmy(r.inicioPrev)}</text>`;
  const fimPrev = r.janelaFim;
  if (fimPrev && r.status !== "CONCLUIDO") svg += `<line x1="${X(fimPrev).toFixed(1)}" x2="${X(fimPrev).toFixed(1)}" y1="6" y2="${y0 + 4}" stroke="#C9A23D" stroke-width="1.4" stroke-dasharray="3 2"/><path d="M${X(fimPrev).toFixed(1)} 6l9 4l-9 4z" fill="#E1B75A"/><text x="${(X(fimPrev) + 11).toFixed(1)}" y="12" font-size="8.5" font-weight="700" fill="#6D4B16">${colheita() ? "fim " : ""}${dmy(fimPrev)}</text>`;
  if (r.projecao) svg += `<line x1="${X(r.projecao).toFixed(1)}" x2="${X(r.projecao).toFixed(1)}" y1="16" y2="${y0 + 4}" stroke="#4A90A4" stroke-width="1.2" stroke-dasharray="1.5 2"/><text x="${X(r.projecao).toFixed(1)}" y="${y0 + 14}" font-size="8" text-anchor="middle" fill="#2c6c80" font-weight="700">proj. ${dmy(r.projecao)}</text>`;
  if (r.status === "CONCLUIDO" && r.ultimo) svg += `<circle cx="${(X(r.ultimo) + 9).toFixed(1)}" cy="${y0 - 8}" r="6" fill="#3E5923"/><path d="M${(X(r.ultimo) + 6).toFixed(1)} ${y0 - 8}l2.2 2.4l4 -4.4" stroke="#fff" stroke-width="1.5" fill="none"/>`;
  const cal = r.diasCalendario ? `${r.diasCalendario} dias corridos` : "";
  return `<div class="tl"><div class="tln"><b>${esc(f)}</b><small>${esc(NOME_FAZENDA[f] ?? f)}</small></div><div class="tls"><svg viewBox="0 0 ${es.W} ${H}" style="width:100%;display:block">${svg}</svg></div>
<div class="tli"><div><b>${r.diasEfetivos}</b> dias ${T.emOper} <small>${esc(cal)}</small></div><div><b>${r.maquinas}</b> máquinas</div><div><b>${fmt(r.plantado, 0)}</b> de ${fmt(r.area, 0)} ha</div><div>${r.inicio || !r.inicioPrev ? `Início ${dmy(r.inicio)} · último ${dmy(r.ultimo)}` : `Início previsto ${dmy(r.inicioPrev)}`}</div><div>Término est. <b>${textoTermino(r).data}</b></div><div class="tlp">${pct1(r.pct)} ${chipStatus(r.status)}</div></div></div>`;
}
const legendaTl = () => colheita()
  ? `<div class="legmapa"><span><svg width="12" height="14" viewBox="-7 -12 14 14" style="vertical-align:-3px">${ICONE_COLHEU(0, 0)}</svg> Dia colhido (≥ 1 ha)</span>${temEmPe ? `<span><svg width="12" height="14" viewBox="-6 -13 12 14" style="vertical-align:-3px">${ICONE_EM_PE(0, 0)}</svg> Soja a colher (período planejado)</span>` : ""}<span><svg width="12" height="12" viewBox="0 0 12 12"><path d="M0 0l9 4l-9 4z" fill="#E1B75A"/></svg> ${T.fimPlano}</span><span><i style="background:#4A90A4"></i>Projeção pelo ritmo atual</span><span><img src="${imgColheita}" alt="" style="height:12px;width:auto;vertical-align:-2px"> Colheita em andamento (última posição)</span></div>`
  : `<div class="legmapa"><span><svg width="12" height="14" viewBox="-8 -15 16 16" style="vertical-align:-3px">${ICONE_PLANTA(0, 0)}</svg> Dia efetivo de plantio (≥ 1 ha)</span><span><svg width="12" height="12" viewBox="0 0 12 12"><path d="M0 0l9 4l-9 4z" fill="#E1B75A"/></svg> Fim previsto no Planejamento</span><span><i style="background:#4A90A4"></i>Projeção pelo ritmo atual</span><span><img src="/icones/maquinas/trator.png?v=3" alt="" style="height:11px;width:auto;vertical-align:-2px"> Plantio em andamento (última posição)</span></div>`;
const tlInicio = (safra: string) => ms(`20${safra.slice(0, 2)}-09-01`);
/** Janela da linha do tempo: no plantio começa em 01/09; na colheita, uma semana antes do primeiro início (real ou previsto). */
function janelaTl(e: EntradaRelatorio, rs: ResumoFaz[], base: string): [number, number] {
  const fins = rs.flatMap((r) => [r.ultimo, r.janelaFim, r.projecao, base]).filter(Boolean).map(ms);
  if (!colheita()) return [tlInicio(e.safra), Math.max(ms(`20${e.safra.slice(0, 2)}-11-15`), ...fins) + 5 * DIA_MS];
  const ini = Math.min(...rs.flatMap((r) => [r.inicio, r.inicioPrev ?? ""]).filter(Boolean).map(ms), ms(base)) - 5 * DIA_MS;
  const prev = rs.map((r) => (r.status === "NAO_INICIADO" ? r.inicioPrev ?? "" : "")).filter(Boolean).map((d) => ms(d) + 4 * DIA_MS);
  return [ini, Math.max(ini + 42 * DIA_MS, ...fins, ...prev) + 5 * DIA_MS];
}

function paginaTimeline(e: EntradaRelatorio, res: Map<string, ResumoFaz>, base: string, titulo: string, rodape: string, nomeCultura: string): Pagina {
  const lista = Object.keys(NOME_FAZENDA).filter((f) => res.has(f));
  const [ini, fim] = janelaTl(e, lista.map((f) => res.get(f)!), base);
  const es = escalaTl(ini, fim);
  temEmPe = false;
  const linhas = lista.map((f) => linhaTl(f, res.get(f)!, es)).join("");
  const html = `<div class="pgA">${topo(titulo)}<div class="corpo"><h2>Linha do tempo — ${T.Oper} ${esc(nomeCultura)} ${esc(e.safra)}</h2><div class="sub">Posição em ${dmy(base)} · ${temEmPe ? "atrás da colheitadeira, os dias já colhidos; à frente, o período planejado para colher" : `cada marca é um dia em que a fazenda ${T.verbo} pelo menos 1 ha`}</div>
<div class="cartao" style="padding:8px 12px 8px"><div class="tl"><div class="tln"></div><div class="tls">${eixoTl(es)}</div><div class="tli"></div></div>${linhas}${legendaTl()}</div>
</div>${rodape}</div>`;
  return { id: "timeline", titulo: "Linha do tempo", html };
}

/** Linha do tempo só da fazenda, para ficar no pé da página dela. */
function blocoTimelineFazenda(e: EntradaRelatorio, f: string, r: ResumoFaz, base: string): string {
  const [ini, fim] = janelaTl(e, [r], base);
  const es = escalaTl(ini, fim, 1000, 14);
  temEmPe = false;
  return `<div class="cartao tlcard"><div class="ct">Linha do tempo — ${T.Oper.toLowerCase()} da fazenda</div><div style="padding:0 10px"><div class="tl"><div class="tln"></div><div class="tls">${eixoTl(es)}</div><div class="tli"></div></div>${linhaTl(f, r, es, 54)}${legendaTl()}</div></div>`;
}

/** Eficiência da fazenda (no lugar da lista de cultivares do painel esquerdo). */
function cartaoEficienciaFazenda(dias: DiaPlantio[], f: string, r: ResumoFaz): string {
  const rows = dias.filter((d) => d.fazenda === f);
  const porDia = new Map<string, number>();
  for (const d of rows) porDia.set(d.dia, (porDia.get(d.dia) ?? 0) + d.ha);
  let melhor: [string, number] = ["", 0];
  for (const [d, v] of porDia) if (v > melhor[1]) melhor = [d, v];
  const tile = (rot: string, val: string, sub = "") => `<div class="ef"><small>${esc(rot)}</small><b>${esc(val)}</b>${sub ? `<em>${esc(sub)}</em>` : ""}</div>`;
  const maq = ranking(rows, (d) => d.maquina).filter((x) => x.nome !== "—").slice(0, 6);
  const tab = maq.length
    ? `<table class="tb"><thead><tr><th>Máquina</th><th>ha</th><th>ha/h</th><th>L/ha</th></tr></thead><tbody>${maq.map((x) => `<tr><td><b>${esc(x.nome)}</b></td><td>${fmt(x.ha, 0)}</td><td>${x.horas > 0 ? fmt(x.haH / x.horas) : "—"}</td><td>${x.ha > 0 && x.litros > 0 ? fmt(x.litros / x.ha) : "—"}</td></tr>`).join("")}</tbody></table>`
    : `<div class="vt" style="padding:4px 10px">Sem dados de máquinas.</div>`;
  return `<div class="cartao" style="flex:1"><div class="ct">Eficiência ${T.oper1}</div><div class="efi">${tile("Área por dia", r.haDia != null ? `${fmt(r.haDia, 0)} ha` : "—", "dia efetivo")}${tile("Rendimento", r.haHora != null ? `${fmt(r.haHora)} ha/h` : "—", "máquina trabalhando")}${tile("Combustível", r.lHa != null ? `${fmt(r.lHa)} L/ha` : "—")}${tile(`Dias ${T.emOper}`, String(r.diasEfetivos), r.diasCalendario ? `${r.diasCalendario} dias corridos` : "")}${tile("Máquinas", String(r.maquinas))}${tile("Melhor dia", melhor[0] ? `${fmt(melhor[1], 0)} ha` : "—", melhor[0] ? dmy(melhor[0]) : "")}</div>${tab}</div>`;
}

// ---- gráficos de eficiência -------------------------------------------------------------------
/** Moldura dos gráficos por dia: linhas horizontais com o valor em hectares, linhas verticais e datas, legíveis no papel e no celular. */
interface Moldura { W: number; H: number; pl: number; pb: number; pt: number; bw: number; nd: number; topo: number; y: (v: number) => number; x: (i: number) => number; fs: number; /** largura do maior total: ou todos os totais cabem, ou nenhum aparece */ rot: number; svg: string }
function molduraDiaria(t0: number, nd: number, max: number, W: number, H: number, fs: number): Moldura {
  const passo = [5, 10, 20, 30, 40, 50, 100, 150, 200, 300, 400, 500, 600, 800, 1000].find((p) => (max * 1.08) / p <= 5) ?? 2000, topo = Math.ceil((max * 1.08) / passo) * passo;
  const pl = fs * 3.6, pb = fs * 1.9, pt = fs * 0.8, bw = Math.min(W > 600 ? 54 : 46, (W - pl - 6) / nd);
  const y = (v: number) => H - pb - (v / topo) * (H - pb - pt), x = (i: number) => pl + i * bw;
  let svg = "";
  for (let v = 0; v <= topo; v += passo) svg += `<line x1="${pl}" x2="${W - 2}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${v ? "#CFCAB8" : "#3E5923"}" stroke-width="${v ? 0.8 : 1.4}"/><text x="${(pl - 5).toFixed(1)}" y="${(y(v) + fs * 0.35).toFixed(1)}" font-size="${fs}" font-weight="700" text-anchor="end" fill="#3E5923">${fmt(v, 0)}</text>`;
  const cada = [1, 2, 3, 7, 14, 28].find((k) => k * bw >= fs * 3.4) ?? 28; // uma data a cada quantos dias, sem encostar
  for (let i = 0; i < nd; i += cada) { const c = (x(i) + bw / 2).toFixed(1); svg += `<line x1="${c}" x2="${c}" y1="${pt}" y2="${(H - pb + 4).toFixed(1)}" stroke="#CFCAB8" stroke-width=".8" stroke-dasharray="3 3"/><text x="${c}" y="${(H - fs * 0.35).toFixed(1)}" font-size="${fs}" font-weight="700" text-anchor="middle" fill="#3E5923">${dmy(iso(t0 + i * DIA_MS))}</text>`; }
  return { W, H, pl, pb, pt, bw, nd, topo, y, x, fs, rot: fmt(max, 0).length * fs * 0.6, svg };
}
/** Barras empilhadas de um dia, com a sigla dentro da fatia e o total em cima quando cabem. */
function barraDia(m: Moldura, i: number, fatias: { ha: number; cor: string; texto: string; sigla: string }[]): string {
  let acc = 0, out = "";
  const vao = m.bw > 8 ? 1.5 : 0.4, larg = Math.max(m.bw - 2 * vao, 0.8);
  for (const f of fatias) {
    if (f.ha <= 0) continue;
    const y1 = m.y(acc + f.ha), h = m.y(acc) - y1; acc += f.ha;
    out += `<rect x="${(m.x(i) + vao).toFixed(1)}" y="${y1.toFixed(1)}" width="${larg.toFixed(1)}" height="${h.toFixed(1)}" fill="${f.cor}" stroke="#fff" stroke-width="${m.bw > 8 ? 1 : 0.3}"/>`;
    if (f.sigla && larg >= m.fs * 1.7 && h >= m.fs * 1.35) out += `<text x="${(m.x(i) + m.bw / 2).toFixed(1)}" y="${(y1 + h / 2 + m.fs * 0.35).toFixed(1)}" font-size="${m.fs}" font-weight="700" text-anchor="middle" fill="${f.texto}">${esc(f.sigla)}</text>`;
  }
  const t = fmt(acc, 0);
  if (acc > 0 && m.bw >= m.rot) out += `<text x="${(m.x(i) + m.bw / 2).toFixed(1)}" y="${(m.y(acc) - m.fs * 0.35).toFixed(1)}" font-size="${m.fs}" font-weight="700" text-anchor="middle" fill="#222" stroke="#fff" stroke-width="2.4" stroke-linejoin="round" paint-order="stroke">${t}</text>`;
  return out;
}
/** O desenho encolhe para caber no cartão: a data e a legenda nunca são cortadas. */
const quadroGrafico = (m: Moldura, barras: string, legenda: string) => `<div class="graf"><svg viewBox="0 0 ${m.W} ${m.H}" preserveAspectRatio="xMidYMid meet">${m.svg}${barras}</svg><div class="legmapa">${legenda}</div></div>`;

function graficoDiario(dias: DiaPlantio[], fazs: string[], W = 900, H = 300): string {
  if (!dias.length) return "";
  const porDia = new Map<string, Map<string, number>>();
  for (const d of dias) {
    const m = porDia.get(d.dia) ?? new Map<string, number>();
    m.set(d.fazenda, (m.get(d.fazenda) ?? 0) + d.ha);
    porDia.set(d.dia, m);
  }
  const ds = [...porDia.keys()].sort(), t0 = ms(ds[0]!), nd = Math.round((ms(ds[ds.length - 1]!) - t0) / DIA_MS) + 1;
  const m = molduraDiaria(t0, nd, Math.max(...ds.map((d) => soma([...porDia.get(d)!.values()])), 1), W, H, W > 600 ? 10.5 : 9.5);
  const barras = ds.map((d) => barraDia(m, Math.round((ms(d) - t0) / DIA_MS), fazs.map((f) => ({ ha: porDia.get(d)!.get(f) ?? 0, cor: COR_FAZ[f] ?? "#999", texto: COR_FAZ_TEXTO[f] ?? "#222", sigla: f })))).join("");
  return quadroGrafico(m, barras, fazs.map((f) => `<span><i style="background:${COR_FAZ[f] ?? "#999"}"></i>${esc(NOME_FAZENDA[f] ?? f)}</span>`).join(""));
}

interface Rank { nome: string; fazs: string; ha: number; /** ha das linhas com horas: base do ha/h */ haH: number; horas: number; litros: number; dias: number }
function ranking(dias: DiaPlantio[], chave: (d: DiaPlantio) => string): Rank[] {
  const m = new Map<string, { ha: number; haH: number; horas: number; litros: number; dias: Set<string>; fz: Set<string> }>();
  for (const d of dias) {
    const k = chave(d);
    const a = m.get(k) ?? { ha: 0, haH: 0, horas: 0, litros: 0, dias: new Set<string>(), fz: new Set<string>() };
    a.ha += d.ha; a.horas += d.horas; if (d.horas > 0) a.haH += d.ha; a.litros += d.litros; if (d.ha >= 0.5) a.dias.add(d.dia); a.fz.add(d.fazenda);
    m.set(k, a);
  }
  return [...m.entries()].map(([nome, a]) => ({ nome, fazs: [...a.fz].sort().join(", "), ha: a.ha, haH: a.haH, horas: a.horas, litros: a.litros, dias: a.dias.size })).sort((a, b) => b.ha - a.ha);
}
const tabelaRank = (titulo: string, col: string, rs: Rank[]) => `<div class="cartao"><div class="ct">${esc(titulo)}</div><table class="tb"><thead><tr><th>${esc(col)}</th><th>Faz.</th><th>ha</th><th>Horas</th><th>ha/h</th><th>L/ha</th><th>Dias</th></tr></thead><tbody>${rs.map((r) => `<tr><td><b>${esc(r.nome)}</b></td><td>${esc(r.fazs)}</td><td>${fmt(r.ha, 0)}</td><td>${fmt(r.horas, 0)}</td><td>${r.horas > 0 ? fmt(r.haH / r.horas) : "—"}</td><td>${r.ha > 0 && r.litros > 0 ? fmt(r.litros / r.ha) : "—"}</td><td>${r.dias}</td></tr>`).join("")}</tbody></table></div>`;

function paginasEficiencia(e: EntradaRelatorio, res: Map<string, ResumoFaz>, titulo: string, rodape: string, nomeCultura: string, lista: string[]): Pagina[] {
  const rows = e.dias.filter((d) => res.has(d.fazenda));
  const totHa = soma(rows.map((r) => r.ha)), totHaH = soma(rows.filter((r) => r.horas > 0).map((r) => r.ha)), totH = soma(rows.map((r) => r.horas)), totL = soma(rows.map((r) => r.litros));
  const efet = soma(lista.map((f) => res.get(f)!.diasEfetivos));
  const plantadoGms = soma(lista.map((f) => res.get(f)!.plantado));
  const melhor = (() => { const m = new Map<string, number>(); for (const r of rows) m.set(r.dia, (m.get(r.dia) ?? 0) + r.ha); let b = ["", 0] as [string, number]; for (const [d, v] of m) if (v > b[1]) b = [d, v]; return b; })();
  const tabela = `<table class="tb"><thead><tr><th>Fazenda</th><th>Dias efetivos</th><th>ha/dia</th><th>Máquinas</th><th>ha/h</th><th>L/ha</th><th>Início</th><th>Último dia</th></tr></thead><tbody>${lista.map((f) => { const r = res.get(f)!; return `<tr><td><b>${esc(NOME_FAZENDA[f] ?? f)}</b></td><td>${r.diasEfetivos}</td><td>${fmt(r.haDia, 0)}</td><td>${r.maquinas}</td><td>${fmt(r.haHora)}</td><td>${fmt(r.lHa)}</td><td>${dmy(r.inicio)}</td><td>${dmy(r.ultimo)}</td></tr>`; }).join("")}<tr class="tot"><td>GMS</td><td>${efet}</td><td>${efet ? fmt(plantadoGms / efet, 0) : "—"}</td><td>${new Set(rows.map((r) => r.maquina)).size}</td><td>${totH > 0 ? fmt(totHaH / totH) : "—"}</td><td>${totHa > 0 && totL > 0 ? fmt(totL / totHa) : "—"}</td><td></td><td></td></tr></tbody></table>`;
  const p1 = `<div class="pgA">${topo(titulo)}<div class="corpo"><h2>Eficiência ${T.oper1} — ${esc(nomeCultura)} ${esc(e.safra)}</h2><div class="sub">Dados das máquinas John Deere · ha/dia usa a área ${colheita() ? "colhida" : "plantada"} sem sobreposição; ha/h e L/ha usam a área trabalhada pela máquina</div>
<div class="kpis">${kpi("Dias efetivos (soma)", String(efet))}${kpi("Média ha/dia por fazenda", efet ? `${fmt(plantadoGms / efet, 0)} ha` : "—")}${kpi("Eficiência", totH > 0 ? `${fmt(totHaH / totH)} ha/h` : "—", "#E1B75A")}${kpi("Melhor dia (GMS)", melhor[0] ? `${fmt(melhor[1], 0)} ha · ${dmy(melhor[0])}` : "—", "#9a968a")}</div>
<div class="cartao"><div class="ct">Resumo por fazenda</div>${tabela}</div>
<div class="cartao cgraf" style="margin-top:8px"><div class="ct">Área trabalhada por dia (ha) — por fazenda</div>${graficoDiario(rows, lista)}</div></div>${rodape}</div>`;
  const maq = ranking(colheita() ? rows.filter((d) => d.maquina !== "—") : rows, (d) => d.maquina).slice(0, colheita() ? 24 : 14), ope = ranking(e.operadores?.filter((d) => res.has(d.fazenda) && d.operador !== "—") ?? (colheita() ? [] : rows), (d) => d.operador).slice(0, colheita() ? 24 : 14);
  const p2 = `<div class="pgA">${topo(titulo)}<div class="corpo"><h2>Máquinas e operadores — ${T.Oper} ${esc(nomeCultura)} ${esc(e.safra)}</h2><div class="sub">Maiores áreas trabalhadas · ha/h = área trabalhada ÷ horas de máquina · L/ha = combustível ÷ área</div><div class="duas${ope.length ? " iguais" : " uma"}">${tabelaRank("Por máquina", "Máquina", maq)}${ope.length ? tabelaRank("Por operador", "Operador", ope) : ""}</div></div>${rodape}</div>`;
  return [{ id: "eficiencia", titulo: "Eficiência", html: p1 }, { id: "maquinas", titulo: "Máquinas e operadores", html: p2 }];
}

/** Coluna da direita da 1ª página: andamento do GMS e estimativa de término (GMS e por fazenda). */
function painelAndamentoGeral(talhoes: TalhaoPlantio[], lista: string[], res: Map<string, ResumoFaz>, area: number, plantado: number, restante: number, pct: number | null, base: string): string {
  const emPlantio = lista.filter((f) => res.get(f)!.status === "EM_PLANTIO");
  const naoIni = lista.filter((f) => res.get(f)!.status === "NAO_INICIADO");
  const projs = emPlantio.map((f) => res.get(f)!.projecao).filter(Boolean).sort();
  const ultimosConc = lista.map((f) => res.get(f)!).filter((r) => r.status === "CONCLUIDO").map((r) => r.ultimo).sort();
  let termGms = "—", detGms = "";
  if (restante <= (colheita() ? 0.05 : 0.02) * area && ultimosConc.length === lista.length) { termGms = dmy(ultimosConc[ultimosConc.length - 1]!); detGms = `${T.concl} em todas as fazendas`; }
  else if (naoIni.length) { detGms = `${naoIni.length} fazenda(s) ainda não iniciada(s)`; if (projs.length) { termGms = dmy(projs[projs.length - 1]!); detGms = `fazendas ${T.emOper} · ${detGms}`; } }
  else if (projs.length) { const maxP = projs[projs.length - 1]!; termGms = dmy(maxP); detGms = `última fazenda a terminar · em ~${Math.max(0, Math.round((ms(maxP) - ms(base)) / DIA_MS))} dias`; }
  const iniciaGms = lista.map((f) => res.get(f)!.inicio).filter(Boolean).sort()[0] ?? "";
  const linhas = lista.map((f) => {
    const r = res.get(f)!, t = textoTermino(r);
    return `<tr><td><b>${esc(NOME_FAZENDA[f] ?? f)}</b></td><td>${r.haDia != null ? fmt(r.haDia, 0) : "—"}</td><td>${r.ritmo != null ? fmt(r.ritmo, 0) : "—"}</td><td>${fmt(r.restante, 0)}</td><td>${r.diasRest != null ? r.diasRest : "—"}</td><td><b>${r.status === "NAO_INICIADO" && r.inicioPrev ? `começa ${dmy(r.inicioPrev)}` : t.data}</b></td></tr>`;
  }).join("");
  const cont = (f: string, sit: SitPlantio) => talhoes.filter((t) => t.fazenda === f && t.situacao === sit).length;
  const situ = lista.map((f) => `<tr><td><b>${esc(NOME_FAZENDA[f] ?? f)}</b></td><td>${cont(f, "FINALIZADO")}</td><td>${cont(f, "PLANTANDO")}</td><td>${cont(f, "FALTA")}</td><td>${cont(f, "SEM_CULTURA")}</td></tr>`).join("");
  return `<div class="dir"><div class="big"><small>${T.pctTit.toUpperCase()} — GMS</small><b>${pct1(pct)}</b>${barra(pct, "#A0C64B")}<div class="bigi"><span>${fmt(plantado, 0)} de ${fmt(area, 0)} ha ${T.feitos} · ${fmt(restante, 0)} ha restantes</span></div></div>
<div class="term"><small>TÉRMINO ESTIMADO ${T.oper1.toUpperCase()} (GMS)</small><b>${termGms}</b><em>${esc(detGms)}</em>${iniciaGms ? `<em>Início ${T.oper1}: ${dmy(iniciaGms)}</em>` : ""}</div>
<div class="cartao"><div class="ct">Estimativa de término por fazenda</div><table class="tb"><thead><tr><th>Fazenda</th><th>ha/dia (média)</th><th>ha/dia (últ. 7)</th><th>Restante (ha)</th><th>Dias</th><th>Término</th></tr></thead><tbody>${linhas}</tbody></table>
</div>
<div class="cartao" style="flex:1"><div class="ct">Talhões por situação</div><table class="tb"><thead><tr><th>Fazenda</th><th>Finalizados</th><th>${T.Fazendo}</th><th>${T.aFazer}</th><th>Sem cultura</th></tr></thead><tbody>${situ}</tbody></table></div></div>`;
}

/** Página "Por turno": só existe quando a cultura tem 2 turnos configurados e há área coletada por hora. */
function paginaTurnos(e: EntradaRelatorio, lista: string[], base: string, titulo: string, rodape: string, nomeCultura: string): Pagina | null {
  const c = e.turnoCfg;
  if (!c?.doisTurnos || !e.turnos?.length) return null;
  const rows = e.turnos.filter((t) => lista.includes(t.fazenda) && t.dia <= base);
  if (!rows.length) return null;
  const nome = (n: 1 | 2) => (n === 1 ? c.t1Nome : c.t2Nome);
  const soT = (rs: TurnoDia[], n: number) => rs.filter((r) => r.turno === n);
  const ha = (rs: TurnoDia[], n: number) => soma(soT(rs, n).map((r) => r.ha)), hr = (rs: TurnoDia[], n: number) => soma(soT(rs, n).map((r) => r.horas));
  const totHa = soma(rows.map((r) => r.ha));
  const pc = (v: number, t: number) => (t > 0 ? `${fmt((100 * v) / t, 0)}%` : "—");
  const rend = (rs: TurnoDia[], n: number) => (hr(rs, n) > 0 ? fmt(ha(rs, n) / hr(rs, n)) : "—");
  const linhas = lista.map((f) => {
    const rs = rows.filter((r) => r.fazenda === f); if (!rs.length) return "";
    const t = soma(rs.map((r) => r.ha));
    return `<tr><td><b>${esc(NOME_FAZENDA[f] ?? f)}</b></td><td>${fmt(ha(rs, 1), 0)}</td><td>${pc(ha(rs, 1), t)}</td><td>${rend(rs, 1)}</td><td>${fmt(ha(rs, 2), 0)}</td><td>${pc(ha(rs, 2), t)}</td><td>${rend(rs, 2)}</td><td>${fmt(t, 0)}</td></tr>`;
  }).join("");
  const porDia = new Map<string, [number, number]>();
  for (const r of rows) { const a = porDia.get(r.dia) ?? [0, 0]; a[r.turno === 1 ? 0 : 1] += r.ha; porDia.set(r.dia, a); }
  const ds = [...porDia.keys()].sort();
  const t0 = ms(ds[0]!), nd = Math.round((ms(ds[ds.length - 1]!) - t0) / DIA_MS) + 1;
  const m = molduraDiaria(t0, nd, Math.max(...ds.map((d) => porDia.get(d)![0] + porDia.get(d)![1]), 1), 900, 260, 10.5);
  const barras = ds.map((d) => barraDia(m, Math.round((ms(d) - t0) / DIA_MS), porDia.get(d)!.map((h, k) => ({ ha: h, cor: k ? "#3E5923" : "#E1B75A", texto: k ? "#fff" : "#222", sigla: "" })))).join("");
  const html = `<div class="pgA">${topo(titulo)}<div class="corpo"><h2>Plantio por turno — ${esc(nomeCultura)} ${esc(e.safra)}</h2><div class="sub">${esc(c.t1Nome)} ${hh(c.t1Inicio)}–${hh(c.t2Inicio)} · ${esc(c.t2Nome)} ${hh(c.t2Inicio)}–${hh(c.t1Inicio)} (a madrugada conta no dia em que o turno começou) · posição em ${dmy(base)} · área trabalhada pelas máquinas</div>
<div class="kpis">${kpi(`${nome(1)} (ha)`, `${fmt(ha(rows, 1), 0)} · ${pc(ha(rows, 1), totHa)}`, "#E1B75A")}${kpi(`${nome(2)} (ha)`, `${fmt(ha(rows, 2), 0)} · ${pc(ha(rows, 2), totHa)}`, "#3E5923")}${kpi(`${nome(1)} ha/h`, rend(rows, 1), "#E1B75A")}${kpi(`${nome(2)} ha/h`, rend(rows, 2), "#3E5923")}</div>
<div class="cartao"><div class="ct">Por fazenda</div><table class="tb"><thead><tr><th>Fazenda</th><th>${esc(nome(1))} ha</th><th>%</th><th>ha/h</th><th>${esc(nome(2))} ha</th><th>%</th><th>ha/h</th><th>Total ha</th></tr></thead><tbody>${linhas}<tr class="tot"><td>GMS</td><td>${fmt(ha(rows, 1), 0)}</td><td>${pc(ha(rows, 1), totHa)}</td><td>${rend(rows, 1)}</td><td>${fmt(ha(rows, 2), 0)}</td><td>${pc(ha(rows, 2), totHa)}</td><td>${rend(rows, 2)}</td><td>${fmt(totHa, 0)}</td></tr></tbody></table></div>
<div class="cartao cgraf" style="margin-top:8px"><div class="ct">Área trabalhada por dia e turno (ha) — GMS</div>${quadroGrafico(m, barras, `<span><i style="background:#E1B75A"></i>${esc(nome(1))}</span><span><i style="background:#3E5923"></i>${esc(nome(2))}</span>`)}</div></div>${rodape}</div>`;
  return { id: "turnos", titulo: "Por turno", html };
}

// ---- páginas principais ------------------------------------------------------------------------
export function montarRelatorioPlantio(e: EntradaRelatorio): Pagina[] {
  T = e.textos ?? T_PLANTIO; culturaTl = e.cultura;
  imgColheita = `/icones/maquinas/${e.cultura === "COTTON" ? "algodao" : e.cultura === "CORN" ? "colheitadeira-milho" : "colheitadeira-soja"}.png?v=3`;
  try { return montar(e); } finally { T = T_PLANTIO; }
}
function montar(e: EntradaRelatorio): Pagina[] {
  contadorMapa = 0;
  const nomeCultura = CULTURAS_PLANTIO[e.cultura] ?? e.cultura;
  const titulo = `${T.titulo} ${nomeCultura} · Safra ${e.safra}`;
  const rodape = `<div class="rod">Mecanização Agrícola GMS</div>`;
  const base = e.posicao ?? e.dias.map((d) => d.dia).sort().pop() ?? iso(Date.now());
  const res = e.resumo ?? resumirFazendas(e.talhoes, e.dias, base);
  const lista = Object.keys(NOME_FAZENDA).filter((f) => res.has(f));
  if (!lista.length) return [{ id: "geral", titulo: "Visão geral", html: `<div class="pgA">${topo(titulo)}<div class="corpo"><h2>Sem planejamento de ${T.Oper.toLowerCase()} de ${esc(nomeCultura.toLowerCase())} na safra ${esc(e.safra)}</h2><div class="sub">Cadastre em Planejamento (${T.Oper} · ${esc(nomeCultura)}) para acompanhar aqui.</div></div></div>` }];
  const area = soma(lista.map((f) => res.get(f)!.area)), plantado = soma(lista.map((f) => res.get(f)!.plantado)), restante = Math.max(area - plantado, 0);
  const pctGms = area > 0 ? (100 * plantado) / area : null;
  const linhasFaz = lista.map((f) => { const r = res.get(f)!; return `<tr><td><b>${esc(NOME_FAZENDA[f] ?? f)}</b></td><td>${fmt(r.area)}</td><td>${fmt(r.plantado)}</td><td>${fmt(r.restante)}</td><td>${pct1(r.pct)}</td><td style="width:22%">${barra(r.pct)}</td><td>${chipStatus(r.status)}</td></tr>`; }).join("");
  const geral: Pagina = { id: "geral", titulo: "Visão geral", html: `<div class="pgA">${topo(titulo)}<div class="corpo"><h2>${T.andamento} ${esc(nomeCultura)} ${esc(e.safra)}</h2><div class="sub">Consolidado das ${lista.length} fazendas · posição em ${dmy(base)}</div>
<div class="kpis">${kpi("Área total", `${fmt(area)} ha`)}${kpi(T.Feito, `${fmt(plantado)} ha`, "#2E9B3E")}${kpi("Restante", `${fmt(restante)} ha`, "#E1B75A")}${kpi(T.pctTit, pctGms != null ? `${fmt(pctGms)} %` : "—", "#3E5923")}</div>
<div class="duas" style="grid-template-columns:1.25fr 1fr;grid-template-rows:minmax(0,1fr)"><div style="display:flex;flex-direction:column;gap:8px;min-height:0"><div class="cartao"><div class="ct">Resumo por fazenda</div><table class="tb"><thead><tr><th>Fazenda</th><th>Área (ha)</th><th>${T.colFeito}</th><th>Restante (ha)</th><th>${T.pctCol}</th><th></th><th>Status</th></tr></thead><tbody>${linhasFaz}<tr class="tot"><td>GMS GERAL</td><td>${fmt(area)}</td><td>${fmt(plantado)}</td><td>${fmt(restante)}</td><td>${pct1(pctGms)}</td><td>${barra(pctGms, "#3E5923")}</td><td></td></tr></tbody></table></div>
<div class="cartao cgraf"><div class="ct">Área trabalhada por dia (ha)</div>${graficoDiario(e.dias.filter((d) => res.has(d.fazenda)), lista, 450, 270)}</div></div>
${painelAndamentoGeral(e.talhoes, lista, res, area, plantado, restante, pctGms, base)}</div></div>${rodape}</div>` };

  const tl = paginaTimeline(e, res, base, titulo, rodape, nomeCultura);

  const porFaz: Pagina[] = lista.flatMap((f) => {
    const r = res.get(f)!, nome = NOME_FAZENDA[f] ?? f;
    const ts = e.talhoes.filter((t) => t.fazenda === f);
    const semCult = ts.filter((t) => t.meta <= 0);
    // polígonos reais do plantio (por variedade, dentro do talhão), até a posição do relatório
    const polsF = (e.poligonos ?? []).filter((q) => q.fazenda === f && (!e.posicao || q.dia <= e.posicao));
    const tm = textoTermino(r);
    const html = `<div class="pgA">${topo(titulo, `FAZENDA ${nome.toUpperCase()}`)}<div class="corpo"><div class="fz"><div class="lat">
<div><h2>Fazenda ${esc(nome)}</h2><div class="sub">${dmy(base)} · ${r.talhoes} talhões com ${esc(nomeCultura.toLowerCase())}${semCult.length ? ` · ${semCult.length} sem` : ""}</div></div>
<div class="kpi3">${kpi("Área total", `${fmt(r.area, 0)} ha`)}${kpi(T.Feito, `${fmt(r.plantado, 0)} ha`, "#2E9B3E")}${kpi("Restante", `${fmt(r.restante, 0)} ha`, "#E1B75A")}</div>
<div class="big"><small>${T.pctTit.toUpperCase()}</small><b>${pct1(r.pct)}</b>${barra(r.pct, "#A0C64B")}<div class="bigi">${chipStatus(r.status)}</div></div>
<div class="term"><small>${r.status === "CONCLUIDO" ? T.concl.toUpperCase() + " EM" : "TÉRMINO ESTIMADO"}</small><b>${tm.data}</b><em>${esc(tm.detalhe)}</em></div>
${cartaoEficienciaFazenda(e.dias, f, r)}</div>
<div class="cartao mapacard"><div class="ct">Mapa — ${esc(nome)}</div>${mapaComVariedades(svgMapaPlantio(e.geo, e.talhoes, f, e.cores, polsF, polsF.length ? "misto" : "status"), ts)}${legendaStatus(e.cores, nomeCultura, polsF.length > 0)}</div></div>
${blocoTimelineFazenda(e, f, r, base)}</div>${rodape}</div>`;
    const tab = e.porTalhao?.(f);
    const talhoesPg: Pagina[] = tab ? [{ id: `faz:${f}:talhoes`, titulo: `Fazenda ${nome} · talhões`, html: `<div class="pgA">${topo(titulo, `FAZENDA ${nome.toUpperCase()}`)}<div class="corpo"><h2>Talhões — Fazenda ${esc(nome)}</h2><div class="sub">Posição em ${dmy(base)} · ${r.talhoesFeitos} concluídos · ${r.talhoesPlantando} ${T.emOper} · ${r.talhoes - r.talhoesFeitos - r.talhoesPlantando} ${T.aFazer.toLowerCase()}</div>${tab}</div>${rodape}</div>` }] : [];
    return [{ id: `faz:${f}`, titulo: `Fazenda ${nome}`, html }, ...talhoesPg];
  });

  const efi = paginasEficiencia(e, res, titulo, rodape, nomeCultura, lista);
  const pt = paginaTurnos(e, lista, base, titulo, rodape, nomeCultura);
  return [geral, tl, ...porFaz, ...efi, ...(pt ? [pt] : [])];
}

export const CSS_PLANTIO = `${CSS_ADUBACAO}
.adb .fz { display:grid; grid-template-columns:86mm 1fr; gap:8px; flex:1; min-height:0; }
.adb .corpo:has(> .fz) { gap:6px; }
.adb .cartao.cgraf { flex:1 1 0; min-height:0; display:flex; flex-direction:column; } .adb .graf { flex:1 1 0; min-height:0; display:flex; flex-direction:column; padding:5px 10px 2px; } .adb .graf svg { flex:1 1 0; min-height:0; width:100%; display:block; } .adb .graf .legmapa { flex:none; }
.adb .lat { display:flex; flex-direction:column; gap:6px; min-height:0; }
.adb .kpi3 { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; }
.adb .kpi3 .kpi b { font-size:13px; }
.adb .term { background:#fff; border-left:4px solid #E1B75A; border-radius:5px; padding:5px 10px; } .adb .term small { display:block; font-size:7.5px; letter-spacing:.4px; color:#6b6b60; } .adb .term b { display:block; font-size:19px; color:#6D4B16; line-height:1.15; } .adb .term em { display:block; font-size:7.5px; color:#555; font-style:normal; }
.adb .dir { display:flex; flex-direction:column; gap:8px; min-height:0; }
.adb .big { background:#3E5923; color:#F1F0E7; border-radius:5px; padding:7px 10px 8px; } .adb .big small { display:block; font-size:7.5px; letter-spacing:.4px; opacity:.85; } .adb .big b { display:block; font-size:30px; line-height:1.1; margin-bottom:4px; }
.adb .big .bar { background:rgba(255,255,255,.25); } .adb .bigi { display:flex; flex-wrap:wrap; gap:6px; align-items:center; margin-top:6px; font-size:8px; }
.adb .bar { height:8px; background:#D9D4C7; border-radius:4px; overflow:hidden; } .adb .bar i { display:block; height:100%; }
.adb .cvs { padding:0 10px; overflow:hidden; } .adb .cv { display:grid; grid-template-columns:12px 1fr auto; gap:6px; align-items:center; padding:2.5px 0; font-size:8.5px; border-bottom:.5px solid #EEEDE3; } .adb .cv i { width:10px; height:10px; border-radius:2px; display:block; }
.adb .mapaov { display:flex; flex-direction:column; }
.adb .mapasvg { flex:1; min-height:0; }
.adb .ovvar { flex:none; overflow:hidden; background:#fff; padding:4px 8px 3px; }
.adb .mapaov.lado { flex-direction:row; } .adb .mapaov.lado .ovvar { border-left:.5px solid #cfcab8; }
.adb .mapaov.baixo .ovvar { border-top:.5px solid #cfcab8; }
.adb .ovg { column-gap:12px; column-fill:balance; }
.adb .ovt { font-size:7px; font-weight:700; text-transform:uppercase; letter-spacing:.3px; color:#3E5923; margin-bottom:3px; } .adb .ovt span { font-weight:400; text-transform:none; color:#6b6b60; margin-left:6px; letter-spacing:0; }
.adb .vl { break-inside:avoid; padding:1.5px 0 2px; border-bottom:.5px solid #EEEDE3; } .adb .vh { display:flex; flex-wrap:wrap; gap:0 .4em; align-items:center; } .adb .vh em { display:flex; gap:.4em; align-items:center; font-style:normal; } .adb .vh i { width:.85em; height:.85em; border-radius:2px; display:block; flex:none; } .adb .vh b { color:#222; } .adb .vh span { color:#555; white-space:nowrap; margin-left:auto; }
.adb .vt { font-size:.86em; color:#6b6b60; line-height:1.28; padding-left:1.3em; } .adb .vt b { color:#222; font-weight:700; }
.adb .efi { display:grid; grid-template-columns:repeat(3,1fr); gap:5px; padding:0 8px 4px; } .adb .ef { background:#F6F5EE; border-radius:4px; padding:3px 6px; } .adb .ef small { display:block; font-size:6.5px; text-transform:uppercase; color:#6b6b60; letter-spacing:.2px; } .adb .ef b { font-size:11px; color:#3E5923; } .adb .ef em { display:block; font-size:6.5px; color:#888; font-style:normal; }
.adb .tlcard { flex:none; } .adb .tlcard .tl { padding:0; } .adb .tlcard .legmapa { padding-top:1px; } .adb .tlcard .tli { display:flex; flex-wrap:wrap; gap:2px 8px; align-items:center; }
.adb .tl { display:grid; grid-template-columns:72px 1fr 150px; gap:8px; align-items:center; border-bottom:.5px solid #EEEDE3; padding:2px 0; }
.adb .tln b { display:block; font-size:14px; color:#3E5923; } .adb .tln small { color:#6b6b60; font-size:8px; }
.adb .tli { font-size:8px; line-height:1.45; color:#444; } .adb .tli b { font-size:10px; color:#222; } .adb .tli small { color:#888; } .adb .tlp { font-weight:700; font-size:12px; color:#3E5923; display:flex; gap:6px; align-items:center; }
.adb .obs { margin-top:5px; font-size:7.5px; color:#6b6b60; font-style:italic; }
`;
