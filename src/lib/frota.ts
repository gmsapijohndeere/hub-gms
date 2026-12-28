import type { UtilizacaoColheitaDia, UtilizacaoDia } from "./utilizacao";
import type { MaquinaStatus } from "./status-maquinas";
import { estadoMaquina, monitoradas } from "./status-maquinas";
import { situacaoDe, tituloPt, type AlertaPainel } from "./alertas";

/** Indicadores de eficiência e disponibilidade da frota, calculados no navegador com os dados que o VAR já tem. */

export const META_UTILIZACAO = 70; // % do tempo ligado que a máquina deve estar trabalhando (mesma meta dos relatórios de utilização)
const D = 86400000;

export interface Estados { trabalhando: number; transporte: number; ocioso: number }
export interface LinhaUso extends Estados { chave: string; nome: string; maquinas: number; ociosoL: number }
export const totalEstados = (e: Estados) => e.trabalhando + e.transporte + e.ocioso;
export const pctUso = (e: Estados) => { const t = totalEstados(e); return t > 0 ? (100 * e.trabalhando) / t : null; };
export const pctOcioso = (e: Estados) => { const t = totalEstados(e); return t > 0 ? (100 * e.ocioso) / t : null; };

/** Soma os estados de utilização agrupando por `chaveDe` (fazenda, tipo…). */
export function agruparUso(rows: UtilizacaoDia[], chaveDe: (u: UtilizacaoDia) => string, nomeDe: (c: string) => string = (c) => c): LinhaUso[] {
  const m = new Map<string, LinhaUso & { ids: Set<string> }>();
  for (const u of rows) {
    if (u.trabalhandoS + u.transporteS + u.ociosoS <= 0) continue;
    const k = chaveDe(u);
    const x = m.get(k) ?? { chave: k, nome: nomeDe(k), trabalhando: 0, transporte: 0, ocioso: 0, maquinas: 0, ociosoL: 0, ids: new Set<string>() };
    x.trabalhando += u.trabalhandoS; x.transporte += u.transporteS; x.ocioso += u.ociosoS; x.ociosoL += u.combOciosoL ?? 0; x.ids.add(u.principalId);
    m.set(k, x);
  }
  return [...m.values()].map(({ ids, ...x }) => ({ ...x, maquinas: ids.size }));
}

export interface MaquinaAbaixo { principalId: string; maquina: string; fazenda: string; tipo: string; usoPct: number; totalS: number; trabalhandoS: number; faltaS: number }
/** Máquinas abaixo da meta de utilização (70%), entre as que ficaram ligadas pelo menos `minH` horas. `faltaS` = tempo de trabalho que faltou para chegar na meta. */
export function abaixoDaMeta(rows: UtilizacaoDia[], tipoDe: (u: UtilizacaoDia) => string, minH = 4): { lista: MaquinaAbaixo[]; avaliadas: number } {
  const m = new Map<string, MaquinaAbaixo>();
  for (const u of rows) {
    const t = u.trabalhandoS + u.transporteS + u.ociosoS; if (t <= 0) continue;
    const x = m.get(u.principalId) ?? { principalId: u.principalId, maquina: u.maquina, fazenda: u.fazenda, tipo: tipoDe(u), usoPct: 0, totalS: 0, trabalhandoS: 0, faltaS: 0 };
    x.totalS += t; x.trabalhandoS += u.trabalhandoS; m.set(u.principalId, x);
  }
  const todas = [...m.values()].filter((x) => x.totalS >= minH * 3600).map((x) => ({ ...x, usoPct: (100 * x.trabalhandoS) / x.totalS, faltaS: Math.max(0, (META_UTILIZACAO / 100) * x.totalS - x.trabalhandoS) }));
  return { lista: todas.filter((x) => x.usoPct < META_UTILIZACAO).sort((a, b) => b.faltaS - a.faltaS), avaliadas: todas.length };
}

export interface MaquinaOciosa { principalId: string; maquina: string; fazenda: string; tipo: string; ociosoPct: number; ociosoS: number; ociosoL: number; totalS: number }
/** Máquinas com mais tempo ocioso (ligadas e paradas), só as que ficaram ligadas pelo menos `minH` horas no período. */
export function maisOciosas(rows: UtilizacaoDia[], tipoDe: (u: UtilizacaoDia) => string, minH = 4, limite = 8): MaquinaOciosa[] {
  const m = new Map<string, MaquinaOciosa>();
  for (const u of rows) {
    const t = u.trabalhandoS + u.transporteS + u.ociosoS; if (t <= 0) continue;
    const x = m.get(u.principalId) ?? { principalId: u.principalId, maquina: u.maquina, fazenda: u.fazenda, tipo: tipoDe(u), ociosoPct: 0, ociosoS: 0, ociosoL: 0, totalS: 0 };
    x.ociosoS += u.ociosoS; x.ociosoL += u.combOciosoL ?? 0; x.totalS += t; m.set(u.principalId, x);
  }
  return [...m.values()].filter((x) => x.totalS >= minH * 3600).map((x) => ({ ...x, ociosoPct: (100 * x.ociosoS) / x.totalS }))
    .sort((a, b) => b.ociosoS - a.ociosoS).slice(0, limite);
}

export interface EstadosColheita { colhendo: number; manobra: number; descarga: number; ocioso: number; deslocamento: number }
export const totalColheita = (e: EstadosColheita) => e.colhendo + e.manobra + e.descarga + e.ocioso + e.deslocamento;
export function agruparColheita(rows: UtilizacaoColheitaDia[], chaveDe: (u: UtilizacaoColheitaDia) => string = () => ""): Map<string, EstadosColheita & { maquinas: number }> {
  const m = new Map<string, EstadosColheita & { ids: Set<string> }>();
  for (const u of rows) {
    const k = chaveDe(u);
    const x = m.get(k) ?? { colhendo: 0, manobra: 0, descarga: 0, ocioso: 0, deslocamento: 0, ids: new Set<string>() };
    x.colhendo += u.colhendoS; x.manobra += u.manobraS; x.descarga += u.descargaParadoS; x.ocioso += u.ociosoS; x.deslocamento += u.deslocamentoS; x.ids.add(u.principalId);
    m.set(k, x);
  }
  return new Map([...m.entries()].map(([k, { ids, ...x }]) => [k, { ...x, maquinas: ids.size }]));
}

/** Junta o motor de um grupo de máquinas (as que colheram no período), a partir dos mapas por série. */
export function motorDe(seriais: Iterable<string>, uso: Map<string, LinhaUso>[], colheita: Map<string, EstadosColheita & { maquinas: number }>): { uso: Estados | null; colheita: EstadosColheita | null } {
  const u: Estados = { trabalhando: 0, transporte: 0, ocioso: 0 }, c: EstadosColheita = { colhendo: 0, manobra: 0, descarga: 0, ocioso: 0, deslocamento: 0 };
  for (const s of new Set(seriais)) {
    const x = uso.map((m) => m.get(s)).find((v) => v != null), y = colheita.get(s);
    if (x) { u.trabalhando += x.trabalhando; u.transporte += x.transporte; u.ocioso += x.ocioso; }
    if (y) for (const k of Object.keys(c) as (keyof EstadosColheita)[]) c[k] += y[k];
  }
  return { uso: totalEstados(u) > 0 ? u : null, colheita: totalColheita(c) > 0 ? c : null };
}

export interface MaquinaRisco { principalId: string; maquina: string; fazenda: string; tipoJd: string; falha: string; graves: number; ativo: boolean; persistente: boolean; ultimo: string; terceiro: boolean }
/** Máquinas em risco de parar: alerta grave nos últimos 7 dias, ou alerta médio ativo que se repete (recorrente ou persistente). */
export function frotaEmRisco(grupos: (Omit<AlertaPainel, "terceiro"> & { terceiro?: boolean })[], agora = Date.now()): MaquinaRisco[] {
  const m = new Map<string, MaquinaRisco>();
  for (const g of grupos) {
    const s = situacaoDe(g, agora);
    const grave = g.categoria === "GRAVE" && agora - new Date(g.ultimo).getTime() <= 7 * D;
    const medioRepete = g.categoria === "MEDIO" && s.ativo && (s.recorrente || s.persistente);
    if (!grave && !medioRepete) continue;
    const x = m.get(g.principalId);
    const falha = tituloPt(g.descricao).texto;
    if (!x) m.set(g.principalId, { principalId: g.principalId, maquina: g.maquina, fazenda: g.fazenda, tipoJd: g.tipoJd, falha, graves: grave ? 1 : 0, ativo: s.ativo, persistente: s.persistente, ultimo: g.ultimo, terceiro: g.terceiro ?? false });
    else {
      // com alerta grave, a falha, a hora e o "últimas 24 h" são os do grave: um médio mais novo não pode passar por grave recente
      const troca = grave ? !x.graves || g.ultimo > x.ultimo : !x.graves && g.ultimo > x.ultimo;
      x.ativo = grave ? (x.graves ? x.ativo || s.ativo : s.ativo) : x.graves ? x.ativo : x.ativo || s.ativo;
      x.graves += grave ? 1 : 0; x.persistente ||= s.persistente;
      if (troca) { x.ultimo = g.ultimo; x.falha = falha; }
    }
  }
  return [...m.values()].sort((a, b) => b.graves - a.graves || Number(b.ativo) - Number(a.ativo) || b.ultimo.localeCompare(a.ultimo));
}

/** Máquinas acompanhadas (leitura nos últimos 30 dias) que não enviam sinal há 7 dias ou mais. */
export const semSinal = (st: MaquinaStatus[], agora = Date.now()) =>
  monitoradas(st, agora).filter((m) => agora - new Date(m.lidoEm).getTime() >= 7 * D).sort((a, b) => a.lidoEm.localeCompare(b.lidoEm));

export interface Disponibilidade { online: number; hoje: number; offline: number; total: number }
export function disponibilidade(st: MaquinaStatus[], agora = Date.now()): Disponibilidade {
  const l = monitoradas(st, agora);
  const r = { online: 0, hoje: 0, offline: 0, total: l.length };
  for (const m of l) r[estadoMaquina(m.lidoEm, agora)]++;
  return r;
}
