import { cabecalhoGms } from "./brand";
import { NOME_FAZENDA, fmt } from "./relatorio-html";
import { DIAS_PARA_TERMINO } from "./colheita-painel";
import { CSS_ADUBACAO, type GeoTalhao } from "./adubacao";
import { ehColheitadeira, linhaPlausivel, type Andamento as AndamentoRel, type LinhaOp } from "./relatorio-operacional";
import type { Andamento } from "./andamento";
import type { TalhaoPlantio } from "./plantio";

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
const dmyFull = (d: string) => (d ? d.split("-").reverse().join("/") : "—");
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const pct1 = (v: number | null) => (v == null ? "—" : `${fmt(Math.min(v, 100))}%`);
const ordTalhao = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true });

/** Só entram leituras plausíveis de colheitadeira; linhas sem máquina identificada (a área existe, só falta o nome) também contam. Tratores e demais máquinas ficam de fora. */
export const linhaDeColheita = (r: LinhaOp) => r.ha > 0 && r.fazenda !== "" && !/estrada/i.test(r.talhao) && linhaPlausivel(r) && ((r.serial === "" && r.maquina === "") || ehColheitadeira(r));

const sitDe = (colhido: number, area: number): SitColh => (colhido <= 0 ? "NAO_INICIADO" : area > 0 && (100 * colhido) / area >= LIMITE_CONCLUIDO ? "CONCLUIDO" : "EM_COLHEITA");

export interface BaseColheita { fazenda: string; talhao: string; area: number }
/**
 * Talhões a colher: os do plano de colheita do VAR (a mesma meta do Andamento, do Mapa e do painel).
 * Safra sem plano de colheita usa o que foi plantado, um talhão por linha mesmo com mais de uma variedade.
 */
export function baseDeColheita(cultura: string, plano: Pick<Andamento, "tipo" | "cultura" | "fazenda" | "talhao" | "meta">[] | null, plantados: TalhaoPlantio[] | null, geo: GeoTalhao[]): BaseColheita[] | null {
  const doPlano = (plano ?? []).filter((a) => a.tipo === "COLHEITA" && a.cultura === cultura && a.meta > 0);
  if (doPlano.length) return doPlano.map((a) => ({ fazenda: a.fazenda, talhao: a.talhao, area: a.meta }));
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
  const out: TalhaoColh[] = [];
  const dia = new Map<string, string[]>();
  for (const r of rows.filter(linhaDeColheita)) { const k = `${r.fazenda}|${r.talhao}`; const l = dia.get(k) ?? []; l.push(r.dia); dia.set(k, l); }
  const feitos = new Set<string>();
  for (const [k, e] of por) {
    const a = area.get(k) ?? e.ha;
    const ds = (dia.get(k) ?? []).sort();
    const colhido = Math.min(e.ha, a);
    out.push({ fazenda: e.fazenda, talhao: e.talhao, area: a, colhido, pct: a > 0 ? (100 * colhido) / a : null, situacao: sitDe(colhido, a), inicio: ds[0] ?? "", fim: ds[ds.length - 1] ?? "", dias: e.dias.size, colhedoras: e.maq.size });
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
    const status: SitColh = pct != null && pct >= LIMITE_CONCLUIDO ? "CONCLUIDO" : colhido > 0 ? "EM_COLHEITA" : "NAO_INICIADO";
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
// HTML
// ------------------------------------------------------------------------------------------------
const CORES_FAZ: Record<string, string> = { AL: "#3E5923", CR: "#A0C64B", MJ: "#E1B75A", SM: "#6D4B16", UI: "#2E9B3E", VS: "#8D8A7A" };
const kpi = (rot: string, val: string, cor = "#A0C64B") => `<div class="kpi" style="border-top-color:${cor}"><small>${esc(rot)}</small><b>${esc(val)}</b></div>`;
const barra = (pct: number | null, cor = "#8DB63C") => `<div class="bar"><i style="width:${Math.min(100, Math.max(0, pct ?? 0)).toFixed(1)}%;background:${cor}"></i></div>`;
const chip = (st: SitColh) => {
  const [t, bg, fg] = st === "CONCLUIDO" ? ["CONCLUÍDO", "#A0C64B", "#222"] : st === "EM_COLHEITA" ? ["EM COLHEITA", "#2E9B3E", "#fff"] : ["NÃO INICIADO", "#9a968a", "#fff"];
  return `<span class="chip" style="background:${bg};color:${fg}">${t}</span>`;
};

function graficoDiario(rows: LinhaOp[], fazendas: string[], largura: number): string {
  const lin = rows.filter(linhaDeColheita);
  const dias = [...new Set(lin.map((r) => r.dia))].sort();
  if (!dias.length) return `<div class="vazio">Sem dados.</div>`;
  const dMin = ms(dias[0]!), dMax = ms(dias[dias.length - 1]!);
  const todos: string[] = [];
  for (let t = dMin; t <= dMax; t += DIA_MS) todos.push(iso(t));
  const val = new Map<string, Map<string, number>>();
  for (const r of lin) { const m = val.get(r.dia) ?? new Map<string, number>(); m.set(r.fazenda, (m.get(r.fazenda) ?? 0) + r.ha); val.set(r.dia, m); }
  const tot = (d: string) => soma([...(val.get(d)?.values() ?? [])]);
  const max = Math.max(...todos.map(tot), 1);
  const H = 170, pl = 38, pb = 18, W = largura, bw = (W - pl - 6) / todos.length;
  let g = "";
  for (let i = 0; i <= 4; i++) { const y = 6 + ((H - pb - 6) * i) / 4; g += `<line x1="${pl}" x2="${W}" y1="${y}" y2="${y}" stroke="#E4E2D6" stroke-width=".6"/><text x="${pl - 4}" y="${y + 3}" text-anchor="end" font-size="7.5" fill="#6b6b60">${fmt(max * (1 - i / 4), 0)}</text>`; }
  todos.forEach((d, i) => {
    let y = H - pb;
    for (const f of fazendas) {
      const v = val.get(d)?.get(f) ?? 0;
      if (v <= 0) continue;
      const h = ((H - pb - 6) * v) / max;
      y -= h;
      g += `<rect x="${(pl + i * bw + 0.5).toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(bw - 1, 1).toFixed(1)}" height="${h.toFixed(1)}" fill="${CORES_FAZ[f] ?? "#888"}"/>`;
    }
  });
  const passo = Math.max(1, Math.ceil(todos.length / 12));
  todos.forEach((d, i) => { if (i % passo === 0) g += `<text x="${(pl + i * bw + bw / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="7.5" fill="#6b6b60">${dmy(d)}</text>`; });
  const leg = fazendas.map((f) => `<span><i style="background:${CORES_FAZ[f] ?? "#888"}"></i>${esc(NOME_FAZENDA[f] ?? f)}</span>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block">${g}</svg><div class="legmapa">${leg}</div>`;
}

/** Colheita acumulada (% da área da fazenda) ao longo dos dias, uma linha por fazenda. */
function graficoAcumulado(rows: LinhaOp[], res: Map<string, ResumoColh>, fazendas: string[], W: number, H: number): string {
  const lin = rows.filter(linhaDeColheita);
  const dias = [...new Set(lin.map((r) => r.dia))].sort();
  if (!dias.length) return `<div class="vazio">Sem dados.</div>`;
  const dMin = ms(dias[0]!), dMax = Math.max(ms(dias[dias.length - 1]!), dMin + DIA_MS);
  const pl = 34, pb = 18, pt = 8, pr = 54;
  const X = (t: number) => pl + ((t - dMin) / (dMax - dMin)) * (W - pl - pr);
  const Y = (v: number) => pt + (H - pt - pb) * (1 - v / 100);
  let g = "";
  for (let i = 0; i <= 4; i++) { const v = i * 25; g += `<line x1="${pl}" x2="${W - pr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="#E4E2D6" stroke-width=".6"/><text x="${pl - 4}" y="${(Y(v) + 3).toFixed(1)}" text-anchor="end" font-size="7.5" fill="#6b6b60">${v}%</text>`; }
  const passo = Math.max(1, Math.ceil(((dMax - dMin) / DIA_MS) / 12));
  for (let t = dMin, i = 0; t <= dMax; t += DIA_MS, i++) if (i % passo === 0) g += `<text x="${X(t).toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="7.5" fill="#6b6b60">${dmy(iso(t))}</text>`;
  for (const f of fazendas) {
    const r = res.get(f)!;
    const rf = lin.filter((x) => x.fazenda === f);
    const bruto = soma(rf.map((x) => x.ha));
    if (r.area <= 0 || bruto <= 0) continue;
    const escala = r.colhido / bruto;
    const porDia = new Map<string, number>();
    for (const x of rf) porDia.set(x.dia, (porDia.get(x.dia) ?? 0) + x.ha);
    let ac = 0;
    const pts: string[] = [`${X(dMin).toFixed(1)},${Y(0).toFixed(1)}`];
    for (const d of [...porDia.keys()].sort()) { ac += (porDia.get(d) ?? 0) * escala; pts.push(`${X(ms(d)).toFixed(1)},${Y(Math.min(100, (100 * ac) / r.area)).toFixed(1)}`); }
    const cor = CORES_FAZ[f] ?? "#888";
    g += `<polyline points="${pts.join(" ")}" fill="none" stroke="${cor}" stroke-width="1.8" stroke-linejoin="round"/>`;
    const ult = pts[pts.length - 1]!.split(",");
    g += `<text x="${(Number(ult[0]) + 4).toFixed(1)}" y="${(Number(ult[1]) + 3).toFixed(1)}" font-size="8" font-weight="700" fill="${cor}">${f}</text>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block">${g}</svg>`;
}

function termino(r: ResumoColh, base: string): { rot: string; data: string; det: string } {
  if (r.status === "CONCLUIDO") return { rot: "COLHEITA CONCLUÍDA EM", data: dmyFull(r.ultimo), det: `${r.diasEfetivos} dias de colheita` };
  if (r.status === "NAO_INICIADO") return { rot: "TÉRMINO ESTIMADO", data: "—", det: "Colheita não iniciada" };
  if (!r.projecao) return { rot: "TÉRMINO ESTIMADO", data: "—", det: r.diasEfetivos <= DIAS_PARA_TERMINO ? `A partir do ${DIAS_PARA_TERMINO}º dia inteiro de colheita` : "Sem ritmo recente para estimar" };
  return { rot: "TÉRMINO ESTIMADO", data: dmyFull(r.projecao), det: `${fmt(r.ritmo, 0)} ha/dia · cerca de ${r.diasRest} dias a partir de ${dmy(base)}` };
}

export interface EntradaColheita {
  cultura: string; nomeCultura: string; safra: string; ini: string; fim: string; talhoes: TalhaoColh[]; rows: LinhaOp[]; gerado?: Date;
}
export interface PaginaColh { id: string; titulo: string; html: string }

const POR_COLUNA = 24;

export function montarRelatorioColheita(e: EntradaColheita): PaginaColh[] {
  const nomeCultura = e.nomeCultura;
  const titulo = `Andamento da Colheita · ${nomeCultura} · Safra ${e.safra}`;
  const rodape = `<div class="rod">Mecanização Agrícola GMS</div>`;
  const topo = (destaque = "") => cabecalhoGms({ titulo, destaque });
  const lin = e.rows.filter(linhaDeColheita);
  const base = posicaoDaColheita(e.rows, e.fim);
  const res = resumirColheita(e.talhoes, e.rows, base);
  const lista = Object.keys(NOME_FAZENDA).filter((f) => res.has(f));
  if (!lista.length) return [{ id: "geral", titulo: "Visão geral", html: `<div class="pgA">${topo()}<div class="corpo"><h2>Sem colheita de ${esc(nomeCultura.toLowerCase())} registrada no período</h2><div class="sub">${dmyFull(e.ini)} a ${dmyFull(e.fim)}</div></div>${rodape}</div>` }];

  const area = soma(lista.map((f) => res.get(f)!.area)), colhido = soma(lista.map((f) => res.get(f)!.colhido)), restante = Math.max(area - colhido, 0);
  const pct = area > 0 ? (100 * colhido) / area : null;
  const nT = soma(lista.map((f) => res.get(f)!.talhoes)), nC = soma(lista.map((f) => res.get(f)!.concluidos)), nE = soma(lista.map((f) => res.get(f)!.emColheita)), nN = soma(lista.map((f) => res.get(f)!.naoIniciados));
  const linhasFaz = lista.map((f) => {
    const r = res.get(f)!;
    return `<tr><td><b>${esc(NOME_FAZENDA[f] ?? f)}</b></td><td>${fmt(r.area, 0)}</td><td>${fmt(r.colhido, 0)}</td><td>${fmt(r.restante, 0)}</td><td>${pct1(r.pct)}</td><td style="width:20%">${barra(r.pct)}</td><td>${r.concluidos}/${r.talhoes}</td><td>${chip(r.status)}</td></tr>`;
  }).join("");
  const geral: PaginaColh = { id: "geral", titulo: "Visão geral", html: `<div class="pgA">${topo()}<div class="corpo"><h2>Andamento · Colheita de ${esc(nomeCultura.toLowerCase())} ${esc(e.safra)}</h2><div class="sub">Consolidado das ${lista.length} fazendas · ${dmyFull(e.ini)} a ${dmyFull(base)}</div>
<div class="kpis">${kpi("Área a colher", `${fmt(area, 0)} ha`)}${kpi("Colhido", `${fmt(colhido, 0)} ha`, "#2E9B3E")}${kpi("Restante", `${fmt(restante, 0)} ha`, "#E1B75A")}${kpi("% colhido", pct != null ? `${fmt(pct)} %` : "—", "#3E5923")}</div>
<div class="duas" style="grid-template-columns:1.3fr 1fr;flex:none"><div class="cartao"><div class="ct">Resumo por fazenda</div><table class="tb"><thead><tr><th>Fazenda</th><th>Área (ha)</th><th>Colhido (ha)</th><th>Restante (ha)</th><th>% colhido</th><th></th><th>Talhões</th><th>Status</th></tr></thead><tbody>${linhasFaz}<tr class="tot"><td>GMS GERAL</td><td>${fmt(area, 0)}</td><td>${fmt(colhido, 0)}</td><td>${fmt(restante, 0)}</td><td>${pct1(pct)}</td><td>${barra(pct, "#3E5923")}</td><td>${nC}/${nT}</td><td></td></tr></tbody></table>
<div class="legmapa" style="justify-content:flex-start;padding:6px 10px 0"><span>${nC} concluídos</span><span>${nE} em colheita</span><span>${nN} não iniciados</span></div></div>
<div class="cartao"><div class="ct">Área colhida por dia (ha)</div><div style="padding:2px 10px">${graficoDiario(e.rows, lista, 460)}</div></div></div>
<div class="cartao" style="flex:1;margin-top:8px"><div class="ct">Colheita acumulada (% da área da fazenda)</div><div style="padding:2px 10px">${graficoAcumulado(e.rows, res, lista, 1020, 215)}</div></div>
<div class="leg">Talhão concluído: ${LIMITE_CONCLUIDO}% ou mais da área colhida · Área a colher conforme o planejamento</div></div>${rodape}</div>` };

  const porFaz: PaginaColh[] = [];
  for (const f of lista) {
    const r = res.get(f)!, nome = NOME_FAZENDA[f] ?? f, t = termino(r, base);
    const ts = e.talhoes.filter((x) => x.fazenda === f);
    const linha = (x: TalhaoColh) => `<tr><td><b>${esc(x.talhao)}</b></td><td>${fmt(x.area, 0)}</td><td>${fmt(x.colhido, 0)}</td><td>${x.situacao === "NAO_INICIADO" ? "—" : pct1(x.pct)}${x.situacao === "NAO_INICIADO" ? "" : barra(x.pct, x.situacao === "CONCLUIDO" ? "#3E5923" : "#8DB63C").replace('class="bar"', 'class="bar mini"')}</td><td>${x.inicio ? `${dmy(x.inicio)}${x.fim && x.fim !== x.inicio ? `–${dmy(x.fim)}` : ""}` : "—"}</td><td>${chip(x.situacao)}</td></tr>`;
    const cab = `<thead><tr><th>Talhão</th><th>Área (ha)</th><th>Colhido (ha)</th><th>% colhido</th><th>Período</th><th>Situação</th></tr></thead>`;
    const porPagina = POR_COLUNA * 2;
    const paginas = Math.max(1, Math.ceil(ts.length / porPagina));
    for (let p = 0; p < paginas; p++) {
      const fatia = ts.slice(p * porPagina, (p + 1) * porPagina);
      const colunas = fatia.length > POR_COLUNA ? [fatia.slice(0, Math.ceil(fatia.length / 2)), fatia.slice(Math.ceil(fatia.length / 2))] : [fatia];
      const tabelas = colunas.map((c) => `<div class="cartao"><table class="tb tbc${colunas.length === 1 && fatia.length <= 24 ? " gr" : ""}">${cab}<tbody>${c.map(linha).join("")}</tbody></table></div>`).join("");
      const lateral = p === 0 ? `<div class="lat">
<div><h2>Fazenda ${esc(nome)}</h2><div class="sub">${r.talhoes} talhões com ${esc(nomeCultura.toLowerCase())} · posição em ${dmy(base)}</div></div>
<div class="kpi3">${kpi("Área", `${fmt(r.area, 0)} ha`)}${kpi("Colhido", `${fmt(r.colhido, 0)} ha`, "#2E9B3E")}${kpi("Restante", `${fmt(r.restante, 0)} ha`, "#E1B75A")}</div>
<div class="big"><small>% COLHIDO</small><b>${pct1(r.pct)}</b>${barra(r.pct, "#A0C64B")}<div class="bigi">${chip(r.status)}<span>${r.concluidos} concluídos · ${r.emColheita} em colheita · ${r.naoIniciados} não iniciados</span></div></div>
<div class="term"><small>${t.rot}</small><b>${t.data}</b><em>${esc(t.det)}</em></div>
${r.diasEfetivos ? `<div class="efi" style="grid-template-columns:repeat(2,1fr);padding:0"><div class="ef"><small>Início</small><b>${dmyFull(r.inicio)}</b></div><div class="ef"><small>Última colheita</small><b>${dmyFull(r.ultimo)}</b></div><div class="ef"><small>Dias de colheita</small><b>${r.diasEfetivos}</b></div><div class="ef"><small>Ritmo recente</small><b>${r.ritmo != null ? `${fmt(r.ritmo, 0)} ha/dia` : "—"}</b></div></div>` : ""}</div>`
        : `<div class="lat"><div><h2>Fazenda ${esc(nome)}</h2><div class="sub">continuação</div></div></div>`;
      porFaz.push({ id: `faz:${f}${p ? `:${p}` : ""}`, titulo: `Fazenda ${nome}${p ? ` (${p + 1})` : ""}`, html: `<div class="pgA">${topo(`FAZENDA ${nome.toUpperCase()}`)}<div class="corpo"><div class="fz colh">${lateral}<div class="tabs ${colunas.length > 1 ? "c2" : ""}">${tabelas}</div></div><div class="leg">Talhão concluído: ${LIMITE_CONCLUIDO}% ou mais da área colhida · Área a colher conforme o planejamento</div></div>${rodape}</div>` });
    }
  }
  return [geral, ...porFaz];
}

export const nomeArquivoColheita = (nomeCultura: string, safra: string) => `Andamento da Colheita ${nomeCultura} - Safra ${safra}`;

export const CSS_COLHEITA = `${CSS_ADUBACAO}
.adb .fz { display:grid; grid-template-columns:86mm 1fr; gap:8px; flex:1; min-height:0; }
.adb .lat { display:flex; flex-direction:column; gap:6px; min-height:0; }
.adb .kpi3 { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; } .adb .kpi3 .kpi b { font-size:13px; }
.adb .term { background:#fff; border-left:4px solid #E1B75A; border-radius:5px; padding:5px 10px; } .adb .term small { display:block; font-size:7.5px; letter-spacing:.4px; color:#6b6b60; } .adb .term b { display:block; font-size:19px; color:#6D4B16; line-height:1.15; } .adb .term em { font-size:8px; color:#6b6b60; font-style:normal; }
.adb .big { background:#3E5923; color:#F1F0E7; border-radius:5px; padding:7px 10px 8px; } .adb .big small { display:block; font-size:7.5px; letter-spacing:.4px; opacity:.85; } .adb .big b { display:block; font-size:30px; line-height:1.1; margin-bottom:4px; }
.adb .big .bar { background:rgba(255,255,255,.25); } .adb .bigi { display:flex; flex-wrap:wrap; gap:6px; align-items:center; margin-top:6px; font-size:8px; }
.adb .bar { height:8px; background:#D9D4C7; border-radius:4px; overflow:hidden; } .adb .bar i { display:block; height:100%; } .adb .bar.mini { height:3px; margin-top:2px; }
.adb .efi { display:grid; gap:5px; } .adb .ef { background:#fff; border-radius:4px; padding:3px 8px; } .adb .ef small { display:block; font-size:6.5px; text-transform:uppercase; color:#6b6b60; letter-spacing:.3px; } .adb .ef b { font-size:11px; }
.adb .tabs { display:grid; grid-template-columns:1fr; gap:8px; min-height:0; align-content:start; } .adb .tabs.c2 { grid-template-columns:1fr 1fr; }
.adb .tbc td, .adb .tbc th { padding:2.6px 6px; white-space:nowrap; } .adb .tbc td:nth-child(4) { min-width:46px; }
.adb .tbc.gr td, .adb .tbc.gr th { padding:4.6px 8px; font-size:9.5px; } .adb .tbc td:last-child { padding-right:9px; }
.adb .leg { margin-top:auto; padding-top:4px; font-size:7px; color:#8a8678; }
`;
