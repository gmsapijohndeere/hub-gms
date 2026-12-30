import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { ptBR } from "date-fns/locale";
import { getSupabase, todasAsLinhas } from "./supabase";

/** Alertas de máquina da John Deere (Machine Alerts), coletados pelo VAR a cada 5 min nas máquinas que estão trabalhando e de hora em hora nas demais. */
export type Cat = "GRAVE" | "MEDIO" | "INFO";

export const CAT: Record<Cat, { nome: string; plural: string; cor: string; fundo: string; ordem: number }> = {
  GRAVE: { nome: "Grave", plural: "Graves", cor: "#C23B22", fundo: "#FBE9E5", ordem: 0 },
  MEDIO: { nome: "Médio", plural: "Médios", cor: "#D9822B", fundo: "#FCEFDD", ordem: 1 },
  INFO: { nome: "Informação", plural: "Informações", cor: "#2E8E9E", fundo: "#E3F2F4", ordem: 2 },
};

export interface GrupoAlerta {
  principalId: string; maquina: string; serial: string; modelo: string; tipoJd: string; fazenda: string;
  chave: string; codigo: string; descricao: string; categoria: Cat;
  eventos: number; eventos24h: number; eventos7d: number; dias7d: number; diasTotal: number;
  primeiro: string; ultimo: string; horasMotor: number | null; lat: number | null; lon: number | null;
  reconhecido: boolean; serie: number[];
}
export interface EventoAlerta { alertaId: number; inicio: string; categoria: Cat; codigo: string; descricao: string; duracaoS: number | null; horasMotor: number | null; lat: number | null; lon: number | null }
export interface AlertaGrave {
  alertaId: number; inicio: string; principalId: string; maquina: string; serial: string; modelo: string; tipoJd: string; fazenda: string;
  codigo: string; descricao: string; horasMotor: number | null; lat: number | null; lon: number | null;
}

const num = (v: unknown): number | null => (v == null ? null : Number(v));
const cat = (v: unknown): Cat => (v === "GRAVE" || v === "MEDIO" ? v : "INFO");
function sb() {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  return c;
}

export async function listAlertasGrupos(dias: number): Promise<GrupoAlerta[]> {
  return (await todasAsLinhas((a, b) => sb().rpc("app_alertas_grupos_rpc", { p_dias: dias }).range(a, b))).map((r) => ({
    principalId: String(r["principal_id"]), maquina: String(r["maquina"] ?? ""), serial: String(r["serial"] ?? ""), modelo: String(r["modelo"] ?? ""),
    tipoJd: String(r["tipo_jd"] ?? ""), fazenda: String(r["fazenda"] ?? ""), chave: String(r["chave"]), codigo: String(r["codigo"] ?? ""),
    descricao: String(r["descricao"] ?? ""), categoria: cat(r["categoria"]),
    eventos: Number(r["eventos"]), eventos24h: Number(r["eventos_24h"]), eventos7d: Number(r["eventos_7d"]), dias7d: Number(r["dias_7d"]), diasTotal: Number(r["dias_total"]),
    primeiro: String(r["primeiro"]), ultimo: String(r["ultimo"]), horasMotor: num(r["horas_motor"]), lat: num(r["lat"]), lon: num(r["lon"]),
    reconhecido: Boolean(r["reconhecido"]), serie: ((r["serie"] as unknown[]) ?? []).map(Number),
  }));
}

/** O que o painel, a visão geral e a frota precisam de cada problema: 10 vezes menor que a lista completa da página de Alertas. */
export type AlertaPainel = Pick<GrupoAlerta, "principalId" | "maquina" | "serial" | "tipoJd" | "fazenda" | "chave" | "descricao" | "categoria" | "eventos7d" | "dias7d" | "diasTotal" | "primeiro" | "ultimo"> & { terceiro: boolean };
export async function listAlertasPainel(): Promise<AlertaPainel[]> {
  return (await todasAsLinhas((a, b) => sb().rpc("app_alertas_painel_rpc", { p_dias: 60, p_recentes: 14 }).range(a, b))).map((r) => ({
    principalId: String(r["principal_id"]), maquina: String(r["maquina"] ?? ""), serial: String(r["serial"] ?? ""), tipoJd: String(r["tipo_jd"] ?? ""), fazenda: String(r["fazenda"] ?? ""),
    chave: String(r["chave"]), descricao: String(r["descricao"] ?? ""), categoria: cat(r["categoria"]), eventos7d: Number(r["eventos_7d"]), dias7d: Number(r["dias_7d"]), diasTotal: Number(r["dias_total"]),
    primeiro: String(r["primeiro"]), ultimo: String(r["ultimo"]), terceiro: Boolean(r["terceiro"]),
  }));
}

export async function listAlertasEventos(principalId: string, dias: number): Promise<EventoAlerta[]> {
  const { data, error } = await sb().rpc("app_alertas_eventos_rpc", { p_principal: principalId, p_dias: dias });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    alertaId: Number(r["alerta_id"]), inicio: String(r["inicio"]), categoria: cat(r["categoria"]), codigo: String(r["codigo"] ?? ""),
    descricao: String(r["descricao"] ?? ""), duracaoS: num(r["duracao_s"]), horasMotor: num(r["horas_motor"]), lat: num(r["lat"]), lon: num(r["lon"]),
  }));
}

export async function listAlertasGraves(limite: number, dias: number): Promise<AlertaGrave[]> {
  const { data, error } = await sb().rpc("app_alertas_graves_rpc", { p_limite: limite, p_dias: dias });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    alertaId: Number(r["alerta_id"]), inicio: String(r["inicio"]), principalId: String(r["principal_id"]), maquina: String(r["maquina"] ?? ""),
    serial: String(r["serial"] ?? ""), modelo: String(r["modelo"] ?? ""), tipoJd: String(r["tipo_jd"] ?? ""), fazenda: String(r["fazenda"] ?? ""),
    codigo: String(r["codigo"] ?? ""), descricao: String(r["descricao"] ?? ""), horasMotor: num(r["horas_motor"]), lat: num(r["lat"]), lon: num(r["lon"]),
  }));
}

/** Quantos dias de alertas a tela Alertas carrega: as contagens de registros e de dias valem para essa janela. */
export const JANELA_ALERTAS = 60;
/** Lista completa, só para a página de Alertas. */
export function useAlertasGrupos(dias = JANELA_ALERTAS) {
  return useQuery({ queryKey: ["alertas-grupos", dias], queryFn: () => listAlertasGrupos(dias), retry: false });
}
export function useAlertasPainel() {
  return useQuery({ queryKey: ["alertas-painel"], queryFn: listAlertasPainel, retry: false });
}
/** Folga para o mês inteiro: com limite curto, a contagem de 30 dias sairia menor que a real. */
export const LIMITE_GRAVES = 500;
export function useAlertasGraves(limite = 10, dias = 30) {
  return useQuery({ queryKey: ["alertas-graves", limite, dias], queryFn: () => listAlertasGraves(limite, dias), retry: false });
}
export function useAlertasEventos(principalId: string | null, dias = JANELA_ALERTAS) {
  return useQuery({ queryKey: ["alertas-eventos", principalId, dias], queryFn: () => listAlertasEventos(principalId!, dias), enabled: !!principalId, retry: false });
}

/* ---------- situação: ativo, recorrente, persistente ---------- */
const H = 3600_000, D = 24 * H;
export interface Situacao { ativo: boolean; recorrente: boolean; persistente: boolean }
/**
 * Ativo: houve registro nas últimas 24 h.
 * Recorrente: apareceu em 3 ou mais dos últimos 7 dias.
 * Persistente: aparece há 14+ dias, em 10+ dias diferentes, e ainda ocorreu nos últimos 3 dias.
 */
export function situacaoDe(g: Pick<GrupoAlerta, "ultimo" | "primeiro" | "dias7d" | "diasTotal">, agora = Date.now()): Situacao {
  const ult = new Date(g.ultimo).getTime(), pri = new Date(g.primeiro).getTime();
  return {
    ativo: agora - ult <= D,
    recorrente: g.dias7d >= 3,
    persistente: g.diasTotal >= 10 && ult - pri >= 14 * D && agora - ult <= 3 * D,
  };
}
export const haQuanto = (iso: string) => formatDistanceToNowStrict(new Date(iso), { locale: ptBR, addSuffix: true });
export const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Cuiaba", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
export const urlMapa = (lat: number, lon: number) => `https://www.google.com/maps?q=${lat},${lon}`;

export const TIPO_MAQUINA: Record<string, string> = {
  Combine: "Colheitadeira", "Cotton Harvester": "Colhedora de algodão", Tractor: "Trator", Sprayer: "Pulverizador", Planter: "Plantadeira",
  "Dry Spreader": "Distribuidor", "Self-Propelled Forage Harvester": "Forrageira", Loader: "Carregadeira", Truck: "Caminhão",
};
export const tipoMaquina = (t: string) => TIPO_MAQUINA[t] ?? (t || "Outro");

/* texto em português: src/lib/alertas-pt.ts */
export { detalheOriginal, orientacaoPt, resumoAlertaPt, tituloPt } from "./alertas-pt";
