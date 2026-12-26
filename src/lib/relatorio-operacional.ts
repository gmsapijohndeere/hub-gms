import { casasHa } from "./area";
import { getSupabase } from "./supabase";
import { COR_JD, FAZ, ORDEM, PADRAO, br, esc, f } from "./relatorio-semanal";
import { LEGENDA, legendaHtml } from "./relatorio-legenda";
import type { UtilizacaoColheitaDia, UtilizacaoDia } from "./utilizacao";
import type { TalhaoPlantio } from "./plantio";

/**
 * Relatório operacional de máquinas por operação (plantio e colheita), no layout do modelo "Semeadura de soja".
 * Dados por máquina/dia vêm de app_operacao_maquina_rpc (exportações de operação da John Deere); a utilização do motor vem da Machine Measurements.
 */

export type Atividade = "PLANTIO" | "COLHEITA";
export const CULTURA_NOME: Record<string, string> = { SOYBEANS: "SOJA", CORN: "MILHO", COTTON: "ALGODÃO", RICE: "ARROZ" };

export type LinhaOp = {
  dia: string; fazenda: string; cultura: string; talhao: string; maquina: string; modelo: string; tipo: string; serial: string;
  implSerial: string; largura: number | null; ha: number; horas: number; litros: number | null; vel: number | null; operationId: string;
  /** colheitadeira de parceiro: conta nos totais e tem tabela própria */ terceiro?: boolean;
};

const num = (v: unknown): number | null => (v == null ? null : Number(v));
const str = (v: unknown) => (v == null ? "" : String(v));

/** A John Deere nomeia a cultura de forma mais específica que o VAR (milho = CORN_WET, arroz = RICE_LONG); sem esta tradução o relatório de milho e de arroz voltava vazio. */
export const CULTURA_JD: Record<string, string> = { CORN: "CORN_WET", RICE: "RICE_LONG" };

export async function listOperacaoMaquina(atividade: Atividade, cultura: string, ini: string, fim: string): Promise<LinhaOp[]> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const out: Record<string, unknown>[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await sb.rpc("app_operacao_maquina_rpc", { p_atividade: atividade, p_cultura: CULTURA_JD[cultura] ?? cultura, p_ini: ini, p_fim: fim }).range(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Record<string, unknown>[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out.map((r) => ({
    dia: str(r["dia"]), fazenda: str(r["fazenda"]), cultura: str(r["cultura"]), talhao: str(r["talhao"]), maquina: str(r["maquina"]), modelo: str(r["modelo"]),
    tipo: str(r["tipo_maquina"]), serial: str(r["serial"]) || (str(r["maquina"]) ? `${PREFIXO_NOME}${str(r["maquina"])}` : ""), implSerial: str(r["implemento_serial"]), largura: num(r["largura_m"]),
    ha: num(r["ha_trabalhada"]) ?? 0, horas: num(r["horas"]) ?? 0, litros: num(r["combustivel_l"]), vel: num(r["velocidade_kmh"]), operationId: str(r["operation_id"]),
  }));
}

/** Plantadeiras reconhecidas pelo início do número de série do implemento (ordem = ordem dos grupos no relatório). */
export const IMPLEMENTOS: { prefixo: string; rotulo: string; linhas: number }[] = [
  { prefixo: "1CQDB50E", rotulo: "EXACT EMERGE DB 50 EE", linhas: 34 },
  { prefixo: "13918", rotulo: "XINGU 2130 (TERRAÇOS)", linhas: 34 },
];
export const implementoDe = (serial: string) => IMPLEMENTOS.find((i) => serial.startsWith(i.prefixo));

export type MaqOp = {
  grupo: string; fazenda: string; nome: string; serial: string; ha: number; /** hectares das linhas que têm horas: é a base da eficiência */ haH: number; horas: number; ef: number | null; vel: number | null; lha: number | null; rs: number | null;
  implementos: Set<string>;
};
export type GrupoOp = { rotulo: string; linhas: number | null; maqs: MaqOp[] };
export type Tot = { ha: number; haH: number; horas: number; ef: number | null; vel: number | null; lha: number | null; rs: number | null };

type Acc = { ha: number; h: number; haH: number; l: number; haL: number; velH: number; hV: number };
const novo = (): Acc => ({ ha: 0, h: 0, haH: 0, l: 0, haL: 0, velH: 0, hV: 0 });
function somar(a: Acc, r: LinhaOp) {
  a.ha += r.ha; a.h += r.horas;
  if (r.horas > 0) a.haH += r.ha; // área sem horas (lançada à mão) conta no total, mas não infla o ha/h
  if (r.litros != null) { a.l += r.litros; a.haL += r.ha; }
  if (r.vel != null && r.horas > 0) { a.velH += r.vel * r.horas; a.hV += r.horas; }
}
const fecha = (a: Acc, diesel: number): Tot => {
  const lha = a.haL > 0 ? a.l / a.haL : null;
  return { ha: a.ha, haH: a.haH, horas: a.h, ef: a.h > 0 ? a.haH / a.h : null, vel: a.hV > 0 ? a.velH / a.hV : null, lha, rs: lha != null ? lha * diesel : null };
};

/** Máquinas sem número de série na exportação (operações lançadas só com o nome) são identificadas pelo nome, com este prefixo no lugar do serial. */
export const PREFIXO_NOME = "NOME:";
/** Colheitadeiras reconhecidas só pelo nome (S550, S650 a S690, S750 a S790 e 9570 a 9970 STS), com ou sem prefixo de frota (ex.: "TC 420 - S670", "670", "s680"). */
export const colheitadeiraPorNome = (nome: string) => /(?:^|[^A-Z0-9])(?:S?(?:5[05]0|6[5-9]0|7[5-9]0)|9[5-9]70(?: STS)?)(?:[^0-9]|$)/i.test(nome);
export const ehColheitadeira = (r: LinhaOp) => r.tipo === "COLHEDORA" || r.tipo === "COLHEDORA_ALGODAO" || (r.serial.startsWith(PREFIXO_NOME) && colheitadeiraPorNome(r.maquina));

/** Velocidade e eficiência fisicamente impossíveis indicam leitura corrompida da exportação (ex.: GPS com valor absurdo); a linha é descartada. */
const VEL_MAX_KMH = 40, EF_MAX_HA_H = 80;
export const linhaPlausivel = (r: LinhaOp) => (r.vel == null || r.vel <= VEL_MAX_KMH) && (r.horas <= 0 || r.ha / r.horas <= EF_MAX_HA_H);

/** Só entram linhas com leitura plausível e, no plantio, com máquina identificada; na colheita, só colheitadeiras e área sem máquina informada. */
export function filtrarLinhas(rows: LinhaOp[], atividade: Atividade): LinhaOp[] {
  const semNome = (r: LinhaOp) => atividade === "COLHEITA" && r.serial === "" && r.maquina === ""; // colheu, mas a exportação não diz a máquina
  return rows.filter((r) => (r.serial !== "" || semNome(r)) && (atividade === "COLHEITA" || !r.serial.startsWith(PREFIXO_NOME)) && r.fazenda !== "" && r.ha > 0 && linhaPlausivel(r) && (atividade === "PLANTIO" || ehColheitadeira(r) || semNome(r)));
}
const SEM_MAQUINA = "SEM MÁQUINA IDENTIFICADA";
export const semMaquina = (r: Pick<LinhaOp, "serial">) => r.serial === "" || r.serial.startsWith(`${PREFIXO_NOME}Lançamento manual`);

function rotuloGrupo(atividade: Atividade, r: LinhaOp): { rotulo: string; linhas: number | null } {
  if (atividade === "PLANTIO") {
    const i = implementoDe(r.implSerial);
    return i ? { rotulo: i.rotulo, linhas: i.linhas } : { rotulo: "OUTRAS PLANTADEIRAS", linhas: null };
  }
  if (semMaquina(r)) return { rotulo: SEM_MAQUINA, linhas: null };
  return { rotulo: `COLHEITADEIRAS DE ${r.tipo === "COLHEDORA_ALGODAO" ? "ALGODÃO" : "GRÃOS"}${r.terceiro ? " · TERCEIROS" : " · GMS"}`, linhas: null };
}

export function montarGrupos(rows: LinhaOp[], atividade: Atividade, diesel: number): GrupoOp[] {
  const mapa = new Map<string, { linhas: number | null; porMaq: Map<string, { m: MaqOp; a: Acc }> }>();
  for (const r of rows) {
    const g = rotuloGrupo(atividade, r);
    const grupo = mapa.get(g.rotulo) ?? { linhas: g.linhas, porMaq: new Map() };
    mapa.set(g.rotulo, grupo);
    const k = `${r.fazenda}|${r.serial}`;
    const e = grupo.porMaq.get(k) ?? { m: { grupo: g.rotulo, fazenda: r.fazenda, nome: r.maquina || r.serial || "Sem identificação", serial: r.serial, ha: 0, haH: 0, horas: 0, ef: null, vel: null, lha: null, rs: null, implementos: new Set() }, a: novo() };
    grupo.porMaq.set(k, e);
    somar(e.a, r);
    if (r.implSerial) e.m.implementos.add(r.implSerial);
  }
  const ordemRotulo = (r: string) => { const i = IMPLEMENTOS.findIndex((x) => x.rotulo === r); return i < 0 ? 99 : i; };
  return [...mapa.entries()].sort((a, b) => ordemRotulo(a[0]) - ordemRotulo(b[0]) || a[0].localeCompare(b[0])).map(([rotulo, g]) => ({
    rotulo, linhas: g.linhas,
    maqs: [...g.porMaq.values()].map(({ m, a }) => { const t = fecha(a, diesel); return { ...m, ha: t.ha, haH: t.haH, horas: t.horas, ef: t.ef, vel: t.vel, lha: t.lha, rs: t.rs }; })
      .sort((x, y) => ORDEM.indexOf(x.fazenda) - ORDEM.indexOf(y.fazenda) || x.nome.localeCompare(y.nome, "pt-BR", { numeric: true })),
  }));
}

export function totalDe(maqs: MaqOp[], rows: LinhaOp[], diesel: number, atividade: Atividade): Tot {
  const seriais = new Set(maqs.map((m) => `${m.fazenda}|${m.serial}`));
  const grupo = maqs[0]?.grupo;
  const a = novo();
  for (const r of rows) if (seriais.has(`${r.fazenda}|${r.serial}`) && rotuloGrupo(atividade, r).rotulo === grupo) somar(a, r);
  return fecha(a, diesel);
}

const nomeFaz = (z: string) => (z ? FAZ[z] ?? z : "Sem fazenda");

// ------------------------------------------------------------------------------------------------
// Andamento
// ------------------------------------------------------------------------------------------------
export type AndFaz = { fazenda: string; plan: number; feito: number; rest: number; pct: number | null };
export type Andamento = { linhas: AndFaz[]; total: AndFaz };

/** Plantio: planejado × plantado (por talhão). Colheita: área plantada da cultura × área colhida no período. */
export function montarAndamento(atividade: Atividade, talhoes: TalhaoPlantio[], rows: LinhaOp[]): Andamento {
  const por = new Map<string, { plan: number; feito: number }>();
  const pega = (z: string) => { const e = por.get(z) ?? { plan: 0, feito: 0 }; por.set(z, e); return e; };
  if (atividade === "PLANTIO") {
    for (const t of talhoes) { if (t.situacao === "SEM_CULTURA") continue; const e = pega(t.fazenda); e.plan += t.meta; e.feito += t.realizado; }
  } else {
    for (const t of talhoes) { if (t.situacao === "SEM_CULTURA") continue; pega(t.fazenda).plan += t.realizado; }
    const vistos = new Set<string>();
    for (const r of rows) {
      // área colhida por talhão = maior soma diária não duplicada; aqui soma simples das passadas das máquinas identificadas
      const k = `${r.fazenda}|${r.talhao}|${r.dia}|${r.serial}|${r.operationId}|${r.ha}`;
      if (vistos.has(k)) continue;
      vistos.add(k); pega(r.fazenda).feito += r.ha;
    }
  }
  const mk = (fazenda: string, plan: number, feito: number): AndFaz => ({ fazenda, plan, feito, rest: Math.max(plan - feito, 0), pct: plan > 0 ? Math.min((100 * feito) / plan, 100) : null });
  const linhas = ORDEM.filter((z) => por.has(z)).map((z) => mk(z, por.get(z)!.plan, por.get(z)!.feito));
  const plan = linhas.reduce((s, l) => s + l.plan, 0), feito = linhas.reduce((s, l) => s + l.feito, 0);
  return { linhas, total: mk("", plan, feito) };
}

// ------------------------------------------------------------------------------------------------
// HTML
// ------------------------------------------------------------------------------------------------
export interface ParamsRel {
  atividade: Atividade; cultura: string; ini: string; fim: string; inicioOperacao: string; diesel: number; andamento: Andamento | null;
}

function anoSafra(fim: string) {
  const d = new Date(fim + "T12:00:00");
  const a = d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1;
  return `${a}/${a + 1}`;
}
const tituloRel = (p: ParamsRel) => `${p.atividade === "PLANTIO" ? "SEMEADURA" : "COLHEITA"} DE ${CULTURA_NOME[p.cultura] ?? p.cultura} ${anoSafra(p.fim)}`;
export const nomeArquivoOperacional = (p: Pick<ParamsRel, "atividade" | "cultura" | "ini" | "fim">) => {
  const c = (CULTURA_NOME[p.cultura] ?? p.cultura).toLowerCase().replace("ã", "a").replace(/^./, (x) => x.toUpperCase());
  return `Relatorio Operacional GMS - ${p.atividade === "PLANTIO" ? "Plantio" : "Colheita"} de ${c} - ${br(p.ini).replace(/\//g, "-")} a ${br(p.fim).replace(/\//g, "-")}`;
};

function cabecalho(p: ParamsRel, sub: string): string {
  const acum = p.ini <= p.inicioOperacao;
  return `<header class="sh"><img src="/gms-logo.png" alt="GMS Agronegócios"><div class="sv"></div>
<div class="st"><div class="stt">${esc(tituloRel(p))}</div><div class="sss">${esc(sub)}</div></div>
<div class="sm"><span>${acum ? "Início da operação" : "Início do período"}</span><b>${br(acum ? p.inicioOperacao : p.ini)}</b></div><div class="sm"><span>${acum ? "Atualizado em" : "Fim do período"}</span><b>${br(p.fim)}</b></div><div class="sm"><span>Diesel</span><b>R$ ${f(p.diesel)}</b></div></header>`;
}
const pagina = (p: ParamsRel, sub: string, corpo: string, legenda = "") =>
  `<section class="sp"><svg class="deco" viewBox="0 0 400 400" aria-hidden="true"><circle cx="300" cy="100" r="190" fill="none" stroke="#E3E2D2" stroke-width="1.2"/><circle cx="330" cy="70" r="140" fill="none" stroke="#E7E6D8" stroke-width="1"/></svg>
${cabecalho(p, sub)}${corpo}${legenda}<div class="sf"><span></span><span>Mecanização Agrícola GMS</span></div></section>`;

type LinhaTab = { html: string };
const cab = (rotulo: string, comProd: boolean) => `<div class="ssec"><b>${esc(rotulo)}</b></div>
<table class="stab"><thead><tr><th class="l">Fazenda / ${comProd ? "colheitadeira" : "trator"}</th><th>Área (ha)</th><th>Ef. operacional (ha/h)</th><th>Velocidade (km/h)</th><th>Consumo (l/ha)</th><th>Custo (R$/ha)</th></tr></thead><tbody>`;
const celulas = (t: Tot) => `<td>${f(t.ha)}</td><td>${f(t.ef)}</td><td>${f(t.vel)}</td><td>${f(t.lha)}</td><td>${f(t.rs)}</td>`;

/** Linhas da tabela de um grupo, agrupadas por fazenda; cada elemento é um bloco indivisível (fazenda + máquinas) quebrado em páginas pelo chamador. */
function linhasGrupo(g: GrupoOp, rows: LinhaOp[], diesel: number, atividade: Atividade): { fazenda: string; linhas: string[] }[] {
  const faz = ORDEM.filter((z) => g.maqs.some((m) => m.fazenda === z));
  return faz.map((z) => {
    const ms = g.maqs.filter((m) => m.fazenda === z);
    const t = totalDe(ms, rows, diesel, atividade);
    return { fazenda: z, linhas: [`<tr class="sfz"><td>${esc(nomeFaz(z))}</td>${celulas(t)}</tr>`, ...ms.map((m) => `<tr><td class="ind">${esc(m.nome)}</td>${celulas(m)}</tr>`)] };
  });
}

function painelAndamento(p: ParamsRel, a: Andamento, dias: number): string {
  const rotFeito = p.atividade === "PLANTIO" ? "Plantada" : "Colhida", rotPlan = p.atividade === "PLANTIO" ? "Planejada" : "A colher";
  const pct = a.total.pct ?? 0;
  const lin = a.linhas.map((l) => `<tr><td>${esc(nomeFaz(l.fazenda).replace("Faz ", ""))}</td><td>${f(l.plan, casasHa(l.plan))}</td><td>${f(l.feito, casasHa(l.feito))}</td><td>${f(l.rest, casasHa(l.rest))}</td><td class="pc">${l.pct == null ? "-" : f(l.pct, 1) + "%"}</td></tr>`).join("");
  return `<div class="ssec"><b>ANDAMENTO DA OPERAÇÃO</b></div>
<div class="apct">${f(pct, 2)}%</div><div class="sbar abar"><div style="width:${Math.min(pct, 100)}%;background:#9DC83F"></div></div>
<div class="akp"><div><span>Área ${p.atividade === "PLANTIO" ? "plantada" : "colhida"}</span><b>${f(a.total.feito, casasHa(a.total.feito))} ha</b></div><div><span>Área restante</span><b>${f(a.total.rest, casasHa(a.total.rest))} ha</b></div><div><span>Dias corridos</span><b>${dias}</b></div></div>
<table class="stab atab"><thead><tr><th class="l">Fazenda</th><th>${rotPlan}</th><th>${rotFeito}</th><th>Restante</th><th>%</th></tr></thead><tbody>${lin}
<tr class="stot"><td>Total</td><td>${f(a.total.plan, casasHa(a.total.plan))}</td><td>${f(a.total.feito, casasHa(a.total.feito))}</td><td>${f(a.total.rest, casasHa(a.total.rest))}</td><td class="pc">${a.total.pct == null ? "-" : f(a.total.pct, 1) + "%"}</td></tr></tbody></table>`;
}

function painelResumoSemAndamento(p: ParamsRel, ha: number, dias: number, maqs: number): string {
  return `<div class="ssec"><b>${p.atividade === "PLANTIO" ? "PLANTIO" : "COLHEITA"} NO PERÍODO</b></div>
<div class="apct">${f(ha, casasHa(ha))} <small>ha</small></div>
<div class="akp"><div><span>Dias corridos</span><b>${dias}</b></div><div><span>Máquinas</span><b>${maqs}</b></div></div>`;
}

function destaques(p: ParamsRel, g: GrupoOp, rows: LinhaOp[], diesel: number): string {
  const tot = totalDe(g.maqs, rows, diesel, p.atividade);
  const impl = new Set<string>();
  for (const m of g.maqs) m.implementos.forEach((i) => impl.add(i));
  const unidades = p.atividade === "PLANTIO" ? Math.max(impl.size, 1) : new Set(g.maqs.map((m) => m.serial)).size;
  const mediaUn = tot.ha / unidades;
  const minimo = tot.ha * 0.02;
  const cand = g.maqs.filter((m) => m.ha >= minimo);
  const ef = cand.filter((m) => m.ef != null).sort((a, b) => (b.ef ?? 0) - (a.ef ?? 0))[0];
  const cons = cand.filter((m) => m.lha != null).sort((a, b) => (a.lha ?? 0) - (b.lha ?? 0))[0];
  const card = (k: string, v: string, s = "") => `<div class="dc"><span>${k}</span><b>${v}</b>${s ? `<em>${s}</em>` : ""}</div>`;
  const cards = [
    card(p.atividade === "PLANTIO" ? "Média por plantadeira" : "Média por colheitadeira", `${f(mediaUn)} ha`),
    p.atividade === "PLANTIO" && g.linhas ? card("Média por linha", `${f(mediaUn / g.linhas)} ha`) : card("Área total", `${f(tot.ha)} ha`),
    card("Maior ef. operacional", esc(ef?.nome ?? "-"), ef?.ef != null ? `${f(ef.ef)} ha/h` : ""),
    card("Menor consumo", esc(cons?.nome ?? "-"), cons?.lha != null ? `${f(cons.lha)} l/ha` : ""),
  ].join("");
  return `<div class="ssec dh"><b>DESTAQUES ${esc(g.rotulo)}</b></div><div class="dgrid">${cards}</div>`;
}

// a primeira página reserva espaço para a legenda discreta no rodapé
const LIN_P1 = 34, LIN_PX = 36;

function paginasTabelas(p: ParamsRel, grupos: GrupoOp[], rows: LinhaOp[], lateral: string): string {
  const comProd = p.atividade === "COLHEITA";
  type Bloco = { rotulo: string; primeiro: boolean; linhas: string[]; ultimo: boolean; total: string };
  const blocos: { grupo: GrupoOp; faz: { fazenda: string; linhas: string[] }[]; total: string }[] = grupos.map((g) => ({
    grupo: g, faz: linhasGrupo(g, rows, p.diesel, p.atividade),
    total: `<tr class="stot"><td>Total</td>${celulas(totalDe(g.maqs, rows, p.diesel, p.atividade))}</tr>`,
  }));
  // distribui as fazendas em páginas respeitando a capacidade de linhas; cada fazenda não se divide
  const paginas: string[][] = [[]];
  let usadas = 0, cap = LIN_P1;
  const abre = (rotulo: string) => cab(rotulo, comProd);
  for (const b of blocos) {
    let aberto = false;
    const fecharTab = (total: boolean) => (total ? b.total : "") + "</tbody></table>";
    b.faz.forEach((fz, i) => {
      const custo = fz.linhas.length + (aberto ? 0 : 3);
      if (usadas + custo > cap && usadas > 0) {
        if (aberto) paginas[paginas.length - 1]!.push(fecharTab(false));
        paginas.push([]); usadas = 0; cap = LIN_PX; aberto = false;
      }
      if (!aberto) { paginas[paginas.length - 1]!.push(abre(b.grupo.rotulo + (i > 0 ? " (continuação)" : ""))); aberto = true; usadas += 3; }
      paginas[paginas.length - 1]!.push(...fz.linhas); usadas += fz.linhas.length;
    });
    if (aberto) { paginas[paginas.length - 1]!.push(fecharTab(true)); usadas += 1; }
    usadas += 1;
  }
  const sub = p.atividade === "PLANTIO" ? "Andamento e eficiência operacional por fazenda e trator" : "Andamento e eficiência operacional por fazenda e colheitadeira";
  return paginas.map((conteudo, i) => pagina(p, sub, i === 0
    ? `<div class="op1"><div>${conteudo.join("")}</div><div class="opl">${lateral}</div></div>`
    : `<div>${conteudo.join("")}</div>`, i === 0 ? legendaHtml(LEGENDA.tabelaOperacao) : "")).join("");
}

// ------------------------------------------------------------------------------------------------
// Desempenho (utilização do motor + eficiência)
// ------------------------------------------------------------------------------------------------
type Ut = { pT: number; pTr: number; pO: number } | null;
/** Colheitadeira de grãos: Colhendo, Manobra, Descarregando parado, Ocioso e Deslocamento (% do tempo de motor). */
type UtColh = { colhendo: number; manobra: number; descarga: number; ocioso: number; desloc: number };
const COR_COLHEITA = { colhendo: COR_JD.trabalho, manobra: "#2E8E9E", descarga: "#B5CC3C", ocioso: COR_JD.ocioso, desloc: COR_JD.transporte };
function utilColheitaPorSerial(util: UtilizacaoColheitaDia[]): Map<string, UtColh> {
  const m = new Map<string, [number, number, number, number, number]>();
  for (const u of util) {
    if (u.grosso) continue;
    const a = m.get(u.serial) ?? ([0, 0, 0, 0, 0] as [number, number, number, number, number]);
    a[0] += u.colhendoS; a[1] += u.manobraS; a[2] += u.descargaParadoS; a[3] += u.ociosoS; a[4] += u.deslocamentoS; m.set(u.serial, a);
  }
  const out = new Map<string, UtColh>();
  for (const [k, a] of m) { const tot = a.reduce((x, y) => x + y, 0); if (tot > 0) out.set(k, { colhendo: (100 * a[0]) / tot, manobra: (100 * a[1]) / tot, descarga: (100 * a[2]) / tot, ocioso: (100 * a[3]) / tot, desloc: (100 * a[4]) / tot }); }
  return out;
}
function utilPorSerial(util: UtilizacaoDia[]): Map<string, Ut> {
  const m = new Map<string, { t: number; tr: number; o: number }>();
  for (const u of util) {
    if (u.grosso) continue;
    const a = m.get(u.serial) ?? { t: 0, tr: 0, o: 0 };
    a.t += u.trabalhandoS; a.tr += u.transporteS; a.o += u.ociosoS; m.set(u.serial, a);
  }
  const out = new Map<string, Ut>();
  for (const [k, a] of m) { const tot = a.t + a.tr + a.o; out.set(k, tot > 0 ? { pT: (100 * a.t) / tot, pTr: (100 * a.tr) / tot, pO: (100 * a.o) / tot } : null); }
  return out;
}

function paginasDesempenho(p: ParamsRel, grupos: GrupoOp[], rows: LinhaOp[], util: UtilizacaoDia[], utilColh: UtilizacaoColheitaDia[], frota = ""): string {
  const ut = utilPorSerial(util);
  const utc = p.atividade === "COLHEITA" ? utilColheitaPorSerial(utilColh) : new Map<string, UtColh>();
  // uma linha por máquina (somando as fazendas em que trabalhou)
  const porSerial = new Map<string, { nome: string; serial: string; haH: number; h: number }>();
  for (const g of grupos) for (const m of g.maqs) { const e = porSerial.get(m.serial) ?? { nome: m.nome, serial: m.serial, haH: 0, h: 0 }; e.haH += m.haH; e.h += m.horas; porSerial.set(m.serial, e); }
  const maqs = [...porSerial.values()].map((m) => ({ ...m, ef: m.h > 0 ? m.haH / m.h : null, u: ut.get(m.serial) ?? null, c: utc.get(m.serial) ?? null }))
    .sort((a, b) => (b.c?.colhendo ?? b.u?.pT ?? -1) - (a.c?.colhendo ?? a.u?.pT ?? -1) || a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
  if (maqs.length === 0) return "";
  const efs = maqs.map((m) => m.ef).filter((v): v is number => v != null);
  const efMax = Math.max(...efs, 1);
  const comHoras = rows.filter((r) => r.horas > 0), horasTot = comHoras.reduce((s, r) => s + r.horas, 0);
  const efMed = horasTot > 0 ? comHoras.reduce((s, r) => s + r.ha, 0) / horasTot : null;
  const seg = (v: number, cor: string) => (v > 0 ? `<div style="width:${v}%;background:${cor};color:#fff">${v >= 6 ? `${f(v, 1)}%` : ""}</div>` : "");
  const POR = 22;
  const fatias: (typeof maqs)[] = [];
  for (let i = 0; i < maqs.length; i += POR) fatias.push(maqs.slice(i, i + POR));
  const sub = `Desempenho das máquinas${frota ? ` · ${frota}` : ""}`;
  const detalhe = maqs.some((m) => m.c);
  const legenda = legendaHtml(p.atividade === "COLHEITA" ? (detalhe ? LEGENDA.desempenhoColheitaDetalhe : LEGENDA.desempenhoColheita) : LEGENDA.desempenhoPlantio);
  const barra = (m: (typeof maqs)[number]) => (m.c
    ? seg(m.c.colhendo, COR_COLHEITA.colhendo) + seg(m.c.manobra, COR_COLHEITA.manobra) + seg(m.c.descarga, COR_COLHEITA.descarga) + seg(m.c.ocioso, COR_COLHEITA.ocioso) + seg(m.c.desloc, COR_COLHEITA.desloc)
    : m.u ? seg(m.u.pT, COR_JD.trabalho) + seg(m.u.pTr, COR_JD.transporte) + seg(m.u.pO, COR_JD.ocioso) : "");
  const itensLeg = detalhe
    ? [["Colhendo", COR_COLHEITA.colhendo], ["Manobra", COR_COLHEITA.manobra], ["Descarregando parado", COR_COLHEITA.descarga], ["Ocioso", COR_COLHEITA.ocioso], ["Deslocamento", COR_COLHEITA.desloc]]
    : [["Trabalhando", COR_JD.trabalho], ["Transporte", COR_JD.transporte], ["Ocioso", COR_JD.ocioso]];
  const legBarras = `<div class="sleg">${itensLeg.map(([n, c]) => `<span><i style="background:${c}"></i>${n}</span>`).join("")}</div>`;
  const subtitulo = detalhe ? "tempo em cada estado da colheitadeira no período" : "tempo trabalhando, em transporte e ocioso no período";
  return fatias.map((fa, idx) => {
    const esq = fa.map((m) => `<div class="sub"><span class="sul2">${esc(m.nome)}</span><div class="subar${m.u || m.c ? "" : " vz"}">${barra(m)}</div></div>`).join("");
    const dir = fa.map((m) => `<div class="sub"><span class="sul2">${esc(m.nome)}</span><div class="ebar"><div style="width:${m.ef != null ? (100 * m.ef) / efMax : 0}%"></div></div><b class="ev">${m.ef != null ? f(m.ef) : "-"}</b></div>`).join("");
    const linha = efMed != null ? `<i class="slin" style="left:calc(${(100 * efMed) / efMax}% * .84 + 0px)"></i>` : "";
    const corpo = `<div class="s2 s2b"><div><div class="ssec"><b>Utilização do motor</b> <span>${subtitulo}</span></div>
<div class="sgraf g2">${esq}</div>
${legBarras}</div>
<div><div class="ssec"><b>Eficiência operacional</b> <span>ha por hora trabalhada${efMed != null ? `, linha tracejada na média (${f(efMed)} ha/h)` : ""}</span></div>
<div class="sgraf g2 ge">${dir}${linha}</div></div></div>`;
    return pagina(p, sub, corpo, idx === 0 ? legenda : "");
  }).join("");
}

export function htmlOperacional(p: ParamsRel, rowsBrutas: LinhaOp[], util: UtilizacaoDia[], utilColh: UtilizacaoColheitaDia[] = []): string {
  const rows = filtrarLinhas(rowsBrutas, p.atividade);
  if (rows.length === 0) return "";
  const grupos = montarGrupos(rows, p.atividade, p.diesel);
  const dias = Math.max(1, Math.round((new Date(p.fim + "T12:00:00").getTime() - new Date((p.ini <= p.inicioOperacao ? p.inicioOperacao : p.ini) + "T12:00:00").getTime()) / 86400000) + 1);
  const totHa = grupos.reduce((s, g) => s + g.maqs.reduce((a, m) => a + m.ha, 0), 0);
  const nMaq = new Set(rows.filter((r) => !semMaquina(r)).map((r) => r.serial)).size;
  const comMaq = rows.filter((r) => !semMaquina(r)), proprias = comMaq.filter((r) => !r.terceiro), terceiros = comMaq.filter((r) => r.terceiro);
  const desempenho = (rs: LinhaOp[], frota: string) => (rs.length ? paginasDesempenho(p, montarGrupos(rs, p.atividade, p.diesel), rs, util, utilColh, frota) : "");
  const lateral = [
    p.andamento && p.andamento.linhas.length > 0 && p.andamento.total.plan > 0 ? painelAndamento(p, p.andamento, dias) : painelResumoSemAndamento(p, totHa, dias, nMaq),
    ...grupos.filter((g) => g.rotulo !== SEM_MAQUINA).map((g) => destaques(p, g, rows, p.diesel)),
  ].join("");
  return `<div class="sem">${paginasTabelas(p, grupos, rows, lateral)}${desempenho(proprias, terceiros.length ? "frota GMS" : "")}${desempenho(terceiros, "terceiros")}</div>`;
}

export const CSS_OPERACIONAL = `
.sem .op1 { position:relative; display:grid; grid-template-columns:1.62fr 1fr; gap:22px; align-items:start; }
.sem .opl { min-width:0; }
.sem .opl .ssec { margin-top:0; } .sem .opl .dh { margin-top:12px; }
.sem .apct { font-size:30px; font-weight:800; color:#3E5923; line-height:1; margin:2px 0 6px; } .sem .apct small { font-size:14px; font-weight:600; color:#555; }
.sem .abar { height:9px; margin:4px 0 10px; } .sem .abar>div { height:9px; }
.sem .akp { display:flex; gap:22px; margin-bottom:8px; } .sem .akp>div { display:flex; flex-direction:column; font-size:9px; color:#777; } .sem .akp b { font-size:15px; color:#222; }
.sem .atab td.pc { font-weight:800; color:#3E5923; }
.sem .dgrid { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
.sem .dc { background:#FAF9F4; border:1px solid #E3E0D3; border-radius:8px; padding:6px 10px; display:flex; flex-direction:column; min-width:0; }
.sem .dc span { font-size:8.5px; color:#777; } .sem .dc b { font-size:13px; margin-top:1px; } .sem .dc em { font-style:normal; font-size:8.5px; color:#777; }
.sem .g2 { margin-left:96px; } .sem .g2 .sub { height:15px; margin-bottom:5px; }
.sem .sul2 { position:absolute; left:-96px; width:92px; font-size:9.5px; white-space:nowrap; }
.sem .subar.vz { background:#E1DFD2; }
.sem .ge { margin-left:96px; } .sem .ge .sub { position:relative; }
.sem .ebar { flex:1; height:15px; margin-right:44px; } .sem .ebar>div { height:15px; background:#3E5923; border-radius:0 4px 4px 0; }
.sem .ev { position:absolute; right:0; width:40px; text-align:right; font-size:9.5px; }
.sem .ge .slin { top:0; bottom:0; }
`;
