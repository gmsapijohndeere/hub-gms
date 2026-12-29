import { casasHa } from "./area";
import { NOME_FAZENDA, fmt } from "./relatorio-html";
import { DIAS_PARA_TERMINO } from "./colheita-painel";
import type { GeoTalhao } from "./adubacao";
import { ehColheitadeira, linhaPlausivel, type Andamento as AndamentoRel, type LinhaOp } from "./relatorio-operacional";
import type { Andamento } from "./andamento";
import { CORES_PADRAO, CSS_PLANTIO, T_COLHEITA, montarRelatorioPlantio, type CoresStatus, type DiaPlantio, type Pagina, type ResumoFaz, type SitPlantio, type TalhaoPlantio } from "./plantio";
import type { TrabalhoDia } from "./trabalho";

/**
 * Relatório de andamento da colheita (soja, milho, algodão…): área colhida × área do talhão, por fazenda e por talhão.
 * Dados: app_operacao_maquina_rpc (exportações de operação da John Deere) e área do talhão do cadastro.
 */

export type SitColh = "CONCLUIDO" | "EM_COLHEITA" | "NAO_INICIADO";
export interface TalhaoColh { fazenda: string; talhao: string; area: number; colhido: number; pct: number | null; situacao: SitColh; inicio: string; fim: string; dias: number; colhedoras: number }
export interface ResumoColh {
  fazenda: string; area: number; colhido: number; restante: number; pct: number | null; talhoes: number; concluidos: number; emColheita: number; naoIniciados: number;
  inicio: string; ultimo: string; diasEfetivos: number; ritmo: number | null; diasRest: number | null; projecao: string; status: SitColh;
}
export const LIMITE_CONCLUIDO = 95;

const DIA_MS = 86400000;
const ms = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return Date.UTC(y!, m! - 1, dd!); };
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const dmy = (d: string) => (d ? d.split("-").reverse().slice(0, 2).join("/") : "—");
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const pct1 = (v: number | null) => (v == null ? "—" : `${fmt(Math.min(v, 100))}%`);
const ordTalhao = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true });

/** Só entram leituras plausíveis de colheitadeira; linhas sem máquina identificada (a área existe, só falta o nome) também contam. Tratores e demais máquinas ficam de fora. */
export const linhaDeColheita = (r: LinhaOp) => r.ha > 0 && r.fazenda !== "" && !/estrada/i.test(r.talhao) && linhaPlausivel(r) && ((r.serial === "" && r.maquina === "") || ehColheitadeira(r));

const sitDe = (colhido: number, area: number): SitColh => (colhido <= 0 ? "NAO_INICIADO" : area > 0 && (100 * colhido) / area >= LIMITE_CONCLUIDO ? "CONCLUIDO" : "EM_COLHEITA");

export interface BaseColheita { fazenda: string; talhao: string; area: number; /** finalizado à mão: terminou no campo, falta dado da máquina */ encerrado?: boolean }
/**
 * Talhões a colher: os do plano de colheita do VAR (a mesma meta do Andamento, do Mapa e do painel).
 * Safra sem plano de colheita usa o que foi plantado, um talhão por linha mesmo com mais de uma variedade.
 */
export function baseDeColheita(cultura: string, plano: (Pick<Andamento, "tipo" | "cultura" | "fazenda" | "talhao" | "meta"> & { encerradoManual?: boolean })[] | null, plantados: TalhaoPlantio[] | null, geo: GeoTalhao[]): BaseColheita[] | null {
  const doPlano = (plano ?? []).filter((a) => a.tipo === "COLHEITA" && a.cultura === cultura && a.meta > 0);
  if (doPlano.length) return doPlano.map((a) => ({ fazenda: a.fazenda, talhao: a.talhao, area: a.meta, ...(a.encerradoManual ? { encerrado: true } : {}) }));
  if (!plantados) return null;
  const cad = new Map(geo.filter((g) => (g.areaHa ?? 0) > 0).map((g) => [`${g.fazenda}|${g.talhao}`, g.areaHa!]));
  const por = new Map<string, BaseColheita>();
  for (const t of plantados) {
    if (t.situacao === "SEM_CULTURA" || t.realizado <= 0 || /estrada/i.test(t.talhao)) continue;
    const k = `${t.fazenda}|${t.talhao}`, x = por.get(k);
    if (!x) por.set(k, { fazenda: t.fazenda, talhao: t.talhao, area: cad.get(k) ?? t.realizado });
    else if (!cad.has(k)) x.area += t.realizado;
  }
  return [...por.values()];
}

/**
 * Um talhão por linha: os da base (a colher) e os que já têm colheita registrada.
 * A área colhida de um talhão nunca passa da área dele (a sobreposição da máquina não conta duas vezes).
 */
export function montarTalhoesColheita(rows: LinhaOp[], geo: GeoTalhao[], base: BaseColheita[] | null): TalhaoColh[] {
  const area = new Map<string, number>();
  for (const g of geo) if (g.areaHa != null && g.areaHa > 0) area.set(`${g.fazenda}|${g.talhao}`, g.areaHa);
  for (const b of base ?? []) if (b.area > 0) area.set(`${b.fazenda}|${b.talhao}`, b.area);
  const por = new Map<string, { fazenda: string; talhao: string; ha: number; dias: Set<string>; maq: Set<string> }>();
  for (const r of rows.filter(linhaDeColheita)) {
    const k = `${r.fazenda}|${r.talhao}`;
    const e = por.get(k) ?? { fazenda: r.fazenda, talhao: r.talhao, ha: 0, dias: new Set(), maq: new Set() };
    e.ha += r.ha; e.dias.add(r.dia); if (r.serial) e.maq.add(r.serial);
    por.set(k, e);
  }
  const encerrados = new Set((base ?? []).filter((b) => b.encerrado).map((b) => `${b.fazenda}|${b.talhao}`));
  const out: TalhaoColh[] = [];
  const dia = new Map<string, string[]>();
  for (const r of rows.filter(linhaDeColheita)) { const k = `${r.fazenda}|${r.talhao}`; const l = dia.get(k) ?? []; l.push(r.dia); dia.set(k, l); }
  const feitos = new Set<string>();
  for (const [k, e] of por) {
    const a = area.get(k) ?? e.ha;
    const ds = (dia.get(k) ?? []).sort();
    const colhido = Math.min(e.ha, a);
    out.push({ fazenda: e.fazenda, talhao: e.talhao, area: a, colhido, pct: a > 0 ? (100 * colhido) / a : null, situacao: colhido > 0 && encerrados.has(k) ? "CONCLUIDO" : sitDe(colhido, a), inicio: ds[0] ?? "", fim: ds[ds.length - 1] ?? "", dias: e.dias.size, colhedoras: e.maq.size });
    feitos.add(k);
  }
  for (const t of base ?? []) {
    const k = `${t.fazenda}|${t.talhao}`;
    if (feitos.has(k)) continue;
    feitos.add(k);
    out.push({ fazenda: t.fazenda, talhao: t.talhao, area: t.area, colhido: 0, pct: 0, situacao: "NAO_INICIADO", inicio: "", fim: "", dias: 0, colhedoras: 0 });
  }
  return out.sort((x, y) => x.fazenda.localeCompare(y.fazenda) || ordTalhao(x.talhao, y.talhao));
}

/** Andamento por fazenda para o relatório de máquinas, com a mesma conta do relatório de colheita. */
export function andamentoColheita(talhoes: TalhaoColh[]): AndamentoRel {
  const mk = (fazenda: string, ts: TalhaoColh[]) => { const plan = soma(ts.map((t) => t.area)), feito = soma(ts.map((t) => t.colhido)); return { fazenda, plan, feito, rest: Math.max(plan - feito, 0), pct: plan > 0 ? Math.min((100 * feito) / plan, 100) : null }; };
  const fs = Object.keys(NOME_FAZENDA).filter((f) => talhoes.some((t) => t.fazenda === f));
  return { linhas: fs.map((f) => mk(f, talhoes.filter((t) => t.fazenda === f))), total: mk("", talhoes) };
}

/** Posição do andamento: o último dia com colheita no período (o mesmo do relatório), para a previsão não mudar em dia sem dado. */
export const posicaoDaColheita = (rows: LinhaOp[], fim: string) => rows.filter(linhaDeColheita).reduce((u, r) => (r.dia > u ? r.dia : u), "") || fim;
const hojeCuiaba = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Cuiaba" });
export function resumirColheita(talhoes: TalhaoColh[], rows: LinhaOp[], base: string, hoje = hojeCuiaba()): Map<string, ResumoColh> {
  const out = new Map<string, ResumoColh>();
  const lin = rows.filter(linhaDeColheita);
  for (const f of [...new Set(talhoes.map((t) => t.fazenda))]) {
    const ts = talhoes.filter((t) => t.fazenda === f);
    const area = soma(ts.map((t) => t.area)), colhido = soma(ts.map((t) => t.colhido));
    const restante = Math.max(area - colhido, 0);
    const pct = area > 0 ? (100 * colhido) / area : null;
    const rf = lin.filter((r) => r.fazenda === f);
    const porDia = new Map<string, number>();
    for (const r of rf) porDia.set(r.dia, (porDia.get(r.dia) ?? 0) + r.ha);
    const marcados = [...porDia.entries()].filter(([, ha]) => ha >= 1).map(([d]) => d).sort();
    const haBruto = soma(rf.map((r) => r.ha));
    const status: SitColh = (pct != null && pct >= LIMITE_CONCLUIDO) || ts.every((t) => t.situacao === "CONCLUIDO") ? "CONCLUIDO" : colhido > 0 ? "EM_COLHEITA" : "NAO_INICIADO";
    let ritmo: number | null = null, diasRest: number | null = null, projecao = "";
    if (status === "EM_COLHEITA" && restante > 0 && marcados.length) {
      const completos = marcados.length > 1 && marcados[marcados.length - 1] === hoje ? marcados.slice(0, -1) : marcados; // o dia de hoje ainda está pela metade
      const ult7 = completos.slice(-7);
      const escala = haBruto > 0 ? colhido / haBruto : 1; // tira a sobreposição que a máquina soma duas vezes
      const r7 = (soma(ult7.map((d) => porDia.get(d) ?? 0)) / ult7.length) * escala;
      const parcial = marcados[marcados.length - 1] === hoje && base === hoje;
      const ref = parcial ? iso(ms(hoje) - DIA_MS) : base; // último dia inteiro
      const nos14 = marcados.filter((d) => d <= ref && ms(ref) - ms(d) < 14 * DIA_MS).length;
      const corridos = Math.max(1, Math.min(14, Math.round((ms(ref) - ms(marcados[0]!)) / DIA_MS) + 1)); // no começo da colheita ainda não há 14 dias
      const frac = Math.min(1, Math.max(0.35, nos14 / corridos));
      const inteiros = marcados[marcados.length - 1] === hoje ? marcados.length - 1 : marcados.length;
      if (r7 > 0) ritmo = r7;
      if (r7 > 0 && inteiros >= DIAS_PARA_TERMINO) {
        const falta = restante + (parcial ? (porDia.get(hoje) ?? 0) * escala : 0); // o que faltava no fim do último dia inteiro
        projecao = iso(ms(ref) + Math.ceil(falta / r7 / frac) * DIA_MS);
        diasRest = Math.max(1, Math.round((ms(projecao) - ms(base)) / DIA_MS));
      }
    }
    out.set(f, {
      fazenda: f, area, colhido, restante, pct, talhoes: ts.length, concluidos: ts.filter((t) => t.situacao === "CONCLUIDO").length,
      emColheita: ts.filter((t) => t.situacao === "EM_COLHEITA").length, naoIniciados: ts.filter((t) => t.situacao === "NAO_INICIADO").length,
      inicio: marcados[0] ?? "", ultimo: marcados[marcados.length - 1] ?? "", diasEfetivos: marcados.length, ritmo, diasRest, projecao, status,
    });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------
// HTML: as mesmas folhas do relatório de plantio, com as contas da colheita
// ------------------------------------------------------------------------------------------------
const barraMini = (pct: number | null, cor: string) => `<div class="bar mini"><i style="width:${Math.min(100, Math.max(0, pct ?? 0)).toFixed(1)}%;background:${cor}"></i></div>`;
const chip = (st: SitColh) => {
  const [t, bg, fg] = st === "CONCLUIDO" ? ["CONCLUÍDO", "#A0C64B", "#222"] : st === "EM_COLHEITA" ? ["EM COLHEITA", "#2E9B3E", "#fff"] : ["NÃO INICIADO", "#9a968a", "#fff"];
  return `<span class="chip" style="background:${bg};color:${fg}">${t}</span>`;
};
/** Mapa: laranja da John Deere em colheita, verde-claro ainda no campo, verde-escuro colhido. */

const SIT_P: Record<SitColh, SitPlantio> = { CONCLUIDO: "FINALIZADO", EM_COLHEITA: "PLANTANDO", NAO_INICIADO: "FALTA" };
/** Talhões da colheita no formato das folhas; variedades vêm do plantio e os talhões sem a cultura completam o mapa. */
function talhoesDaFolha(ts: TalhaoColh[], plantados: TalhaoPlantio[] | null, geo: GeoTalhao[]): TalhaoPlantio[] {
  const vars = new Map((plantados ?? []).map((t) => [`${t.fazenda}|${t.talhao}`, t.variedades.filter((v) => /[a-z0-9]/i.test(v.nome))])), feitos = new Set(ts.map((t) => `${t.fazenda}|${t.talhao}`)), fazendas = new Set(ts.map((t) => t.fazenda));
  const vazio = { janelaIni: "", janelaFim: "" };
  return [
    ...ts.map((t) => ({ ...vazio, fazenda: t.fazenda, talhao: t.talhao, areaHa: t.area, meta: t.area, realizado: t.colhido, pct: t.pct, situacao: SIT_P[t.situacao], primeiroDia: t.inicio, ultimoDia: t.fim, variedades: vars.get(`${t.fazenda}|${t.talhao}`) ?? [] })),
    ...geo.filter((g) => fazendas.has(g.fazenda) && !feitos.has(`${g.fazenda}|${g.talhao}`)).map((g) => ({ ...vazio, fazenda: g.fazenda, talhao: g.talhao, areaHa: g.areaHa ?? 0, meta: 0, realizado: 0, pct: null, situacao: "SEM_CULTURA" as const, primeiroDia: "", ultimoDia: "", variedades: [] })),
  ];
}
/** Uma linha por dia, talhão e máquina, no formato das folhas. */
const diasDaFolha = (rows: LinhaOp[]): DiaPlantio[] => rows.filter(linhaDeColheita).map((r) => ({ dia: r.dia, fazenda: r.fazenda, talhao: r.talhao, maquina: r.maquina || "—", operador: "—", variedadeJd: "", ha: r.ha, horas: r.horas, litros: r.litros ?? 0 }));

export interface PeriodoPrev { ini: string; fim: string }
/** Período planejado da colheita em cada fazenda: do primeiro ao último talhão. */
export function periodosPrevistos(plano: { tipo: string; cultura: string; fazenda: string; janelaIni: string }[], cultura: string): Map<string, PeriodoPrev> {
  const m = new Map<string, PeriodoPrev>();
  for (const a of plano) {
    if (a.tipo !== "COLHEITA" || a.cultura !== cultura || !a.janelaIni) continue;
    const x = m.get(a.fazenda);
    m.set(a.fazenda, x ? { ini: a.janelaIni < x.ini ? a.janelaIni : x.ini, fim: a.janelaIni > x.fim ? a.janelaIni : x.fim } : { ini: a.janelaIni, fim: a.janelaIni });
  }
  return m;
}
/** Colheita parada há mais de 15 dias (safra encerrada) ou previsão além de 4 meses: a data não diz nada e fica de fora. */
const previsaoVale = (r: ResumoColh, base: string, hoje = hojeCuiaba()) => ms(hoje) - ms(base) <= 15 * DIA_MS && (r.diasRest ?? 0) <= 120;
function resumoDaFolha(res: Map<string, ResumoColh>, rows: LinhaOp[], base: string, previstos: Map<string, PeriodoPrev>): Map<string, ResumoFaz> {
  const lin = rows.filter(linhaDeColheita), out = new Map<string, ResumoFaz>();
  for (const [f, r0] of res) {
    const r = previsaoVale(r0, base) ? r0 : { ...r0, ritmo: null, projecao: "", diasRest: null };
    const rf = lin.filter((x) => x.fazenda === f), comH = rf.filter((x) => x.horas > 0), comL = rf.filter((x) => x.litros != null && x.litros > 0), horas = soma(comH.map((x) => x.horas)), haL = soma(comL.map((x) => x.ha));
    const fimCal = r.status === "CONCLUIDO" ? r.ultimo : base, porDia = new Map<string, number>();
    for (const x of rf) porDia.set(x.dia, (porDia.get(x.dia) ?? 0) + x.ha);
    out.set(f, {
      fazenda: f, area: r.area, plantado: r.colhido, restante: r.restante, pct: r.pct, talhoes: r.talhoes, talhoesFeitos: r.concluidos, talhoesPlantando: r.emColheita, inicio: r.inicio, ultimo: r.ultimo, diasEfetivos: r.diasEfetivos,
      diasCalendario: r.inicio && fimCal ? Math.round((ms(fimCal) - ms(r.inicio)) / DIA_MS) + 1 : 0, maquinas: new Set(rf.map((x) => x.serial).filter(Boolean)).size,
      haDia: r.diasEfetivos ? r.colhido / r.diasEfetivos : null, haHora: horas > 0 ? soma(comH.map((x) => x.ha)) / horas : null, lHa: haL > 0 ? soma(comL.map((x) => x.litros ?? 0)) / haL : null,
      janelaFim: previstos.get(f)?.fim ?? "", projecao: r.projecao, status: r.status === "EM_COLHEITA" ? "EM_PLANTIO" : r.status, diasMarcados: [...porDia].filter(([, ha]) => ha >= 1).map(([d]) => d).sort(),
      ritmo: r.ritmo, diasTrab: r.ritmo ? Math.ceil(r.restante / r.ritmo) : null, diasRest: r.projecao ? r.diasRest : null, inicioPrev: previstos.get(f)?.ini ?? "",
    });
  }
  return out;
}

const POR_COLUNA = 24;
/** Situação de cada talhão da fazenda, em até 3 colunas. */
function tabelaTalhoes(ts: TalhaoColh[]): string {
  const linha = (x: TalhaoColh) => `<tr><td><b>${esc(x.talhao)}</b></td><td>${fmt(x.area, casasHa(x.area))}</td><td>${fmt(x.colhido, casasHa(x.colhido))}</td><td>${x.situacao === "NAO_INICIADO" ? "—" : `${pct1(x.pct)}${barraMini(x.pct, x.situacao === "CONCLUIDO" ? "#A0C64B" : "#2E9B3E")}`}</td><td>${x.inicio ? `${dmy(x.inicio)}${x.fim && x.fim !== x.inicio ? ` a ${dmy(x.fim)}` : ""}` : "—"}</td><td>${chip(x.situacao)}</td></tr>`;
  const cols = Math.min(3, Math.max(1, Math.ceil(ts.length / POR_COLUNA))), por = Math.ceil(ts.length / cols), partes = Array.from({ length: cols }, (_, i) => ts.slice(i * por, (i + 1) * por));
  return `<div class="tabs c${cols}">${partes.map((c) => `<div class="cartao"><table class="tb tbc${cols === 1 ? " gr" : ""}"><thead><tr><th>Talhão</th><th>Área (ha)</th><th>Colhido (ha)</th><th>% colhido</th><th>Período</th><th>Situação</th></tr></thead><tbody>${c.map(linha).join("")}</tbody></table></div>`).join("")}</div>`;
}

export interface EntradaColheita {
  cultura: string; nomeCultura: string; safra: string; ini: string; fim: string; talhoes: TalhaoColh[]; rows: LinhaOp[]; geo: GeoTalhao[];
  /** plantio da mesma safra: traz a variedade de cada talhão */ plantados?: TalhaoPlantio[] | null | undefined;
  /** cores do mapa por situação: as mesmas salvas para o plantio */ cores?: CoresStatus | undefined;
  /** primeira e última data prevista de colheita por fazenda, do Planejamento */ previstos?: Map<string, PeriodoPrev> | undefined;
  /** trabalho por operador; sem ele a folha sai só com as máquinas */ operadores?: Pick<TrabalhoDia, "dia" | "fazenda" | "talhao" | "maquina" | "operador" | "atividade" | "cultura" | "ha" | "horas" | "litros">[] | undefined;
}
export type PaginaColh = Pagina;

/** Vale do Sol: VS 20 a VS 30 não têm planejamento de colheita; só entram se a máquina colher ou o plano passar a ter a cultura neles. */
const foraDaColheita = (fazenda: string, talhao: string) => { const n = Number(/\d+/.exec(talhao)?.[0]); return fazenda === "VS" && n >= 20 && n <= 30; };

export function montarRelatorioColheita(e0: EntradaColheita): PaginaColh[] {
  const comColheita = new Set(e0.talhoes.map((t) => `${t.fazenda}|${t.talhao}`));
  const e = { ...e0, geo: e0.geo.filter((g) => !foraDaColheita(g.fazenda, g.talhao) || comColheita.has(`${g.fazenda}|${g.talhao}`)) };
  const base = posicaoDaColheita(e.rows, e.fim), res = resumirColheita(e.talhoes, e.rows, base);
  const ops = (e.operadores ?? []).filter((o) => o.atividade === "COLHEITA" && o.cultura.split("_")[0] === e.cultura && o.dia >= e.ini && o.dia <= e.fim && o.ha > 0);
  return montarRelatorioPlantio({
    cultura: e.cultura, safra: e.safra, talhoes: talhoesDaFolha(e.talhoes, e.plantados ?? null, e.geo), dias: diasDaFolha(e.rows), geo: e.geo, cores: e.cores ?? CORES_PADRAO, posicao: base,
    textos: T_COLHEITA, resumo: resumoDaFolha(res, e.rows, base, e.previstos ?? new Map()),
    operadores: ops.length ? ops.map((o) => ({ dia: o.dia, fazenda: o.fazenda, talhao: o.talhao, maquina: o.maquina, operador: o.operador || "—", variedadeJd: "", ha: o.ha, horas: o.horas ?? 0, litros: o.litros ?? 0 })) : undefined,
    porTalhao: (f) => tabelaTalhoes(e.talhoes.filter((t) => t.fazenda === f)),
  });
}

export const nomeArquivoColheita = (nomeCultura: string, safra: string) => `Andamento da Colheita ${nomeCultura} - Safra ${safra}`;

export const CSS_COLHEITA = `${CSS_PLANTIO}
.adb .bar.mini { height:3px; margin-top:2px; }
.adb .duas.uma { grid-template-columns:1fr; }
.adb .tabs { display:grid; grid-template-columns:1fr; gap:8px; min-height:0; align-content:start; } .adb .tabs.c2 { grid-template-columns:1fr 1fr; } .adb .tabs.c3 { grid-template-columns:1fr 1fr 1fr; }
.adb .tbc td, .adb .tbc th { padding:3.2px 6px; white-space:nowrap; } .adb .tbc td:nth-child(4) { min-width:46px; }
.adb .tbc.gr td, .adb .tbc.gr th { padding:4.6px 8px; font-size:9.5px; } .adb .tbc td:last-child { padding-right:9px; }
`;
