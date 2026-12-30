import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isDemoMode } from "./api";
import { devolverUso, retirarUso } from "./medidor";
import { getSupabase } from "./supabase";

/**
 * Pulso: a cada 2 minutos o VAR pergunta ao banco só "mudou alguma coisa?" (uma resposta de meio KB) e baixa de novo apenas o que mudou.
 * Assim o painel fica atualizado sem gastar a cota de saída do Supabase. Em modo econômico (85% da cota) o intervalo passa a 10 minutos.
 */
export interface Pulso {
  operacoes: string; utilizacao: string; alertas: string; status: string; plano: string; ajustes: string; cadastro: string; mapa: string;
  /** hora do último dado de máquina recebido da John Deere */
  ultimoDado: string; avisos: number; economia: boolean;
  /** "última-não lidas" das notificações que a pessoa pode ver */ notificacoes: string;
}
export type Fonte = "operacoes" | "utilizacao" | "alertas" | "status" | "plano" | "ajustes" | "cadastro" | "mapa" | "avisos" | "notificacoes";

const s = (v: unknown) => (v == null ? "" : String(v));
let recente: Pulso | null = null;

export async function buscarPulso(): Promise<Pulso> {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  const uso = retirarUso();
  const { data, error } = await c.rpc("app_pulso2", { p_bytes: uso.bytes, p_requisicoes: uso.reqs, p_mapas: uso.mapas });
  if (error || !data) { devolverUso(uso); throw new Error(error?.message ?? "sem resposta do banco"); }
  const r = data as Record<string, unknown>;
  recente = {
    operacoes: s(r["operacoes"]), utilizacao: s(r["utilizacao"]), alertas: s(r["alertas"]), status: s(r["status"]), plano: s(r["plano"]), ajustes: s(r["ajustes"]),
    cadastro: s(r["cadastro"]), mapa: s(r["mapa"]), ultimoDado: s(r["ultimo_dado"]), avisos: Number(r["avisos"] ?? 0), economia: Boolean(r["economia"]), notificacoes: s(r["notificacoes"]),
  };
  return recente;
}

/** Versão do desenho dos talhões e do plantio (para guardar no navegador em vez de baixar 10 MB a cada visita). */
export async function versaoMapa(): Promise<string | null> {
  if (recente) return recente.mapa || null;
  if (isDemoMode()) return null;
  try { return (await buscarPulso()).mapa || null; } catch { return null; }
}

/** Que telas dependem de cada fonte (primeiro item da chave da consulta). */
export const CONSULTAS: Record<Fonte, string[]> = {
  operacoes: ["resumo-dia", "andamento", "colheita-painel", "inicio-colheita", "trabalho-dia", "fora-plano", "plantio-talhoes", "plantio-dias", "prazos-plantio-dias", "plantio-turnos", "colheita-op", "op-maq", "adubacao", "maquina-dia", "rel-maquinas", "economia-seletiva", "ajustes-linhas", "ajustes-regras", "ajuste-previa", "terceiras", "operacao-linhas", "pendencias"],
  utilizacao: ["conectividade", "maquinas-status", "utilizacao", "utilizacao-colheita", "util-op", "util-colh", "util-semanal", "horas-operacao"],
  alertas: ["alertas-grupos", "alertas-graves", "alertas-painel", "alertas-eventos"],
  status: ["conectividade", "maquinas-status", "terceiras"],
  plano: ["andamento", "colheita-painel", "colheita-prevista", "planejamentos", "fora-plano", "adubacao", "plantio-talhoes"],
  ajustes: ["andamento", "colheita-painel", "inicio-colheita", "trabalho-dia", "fora-plano", "plantio-talhoes", "plantio-dias", "prazos-plantio-dias", "colheita-op", "op-maq", "adubacao", "maquina-dia", "economia-seletiva", "ajustes-linhas", "ajustes-regras", "utilizacao", "utilizacao-colheita", "util-op", "util-colh"],
  cadastro: ["maquinas", "terceiras", "parceiros", "conectividade", "maquinas-status", "colheita-painel", "utilizacao", "utilizacao-colheita", "alertas-painel", "trabalho-dia", "pendencias", "variedades-rows", "produtos-rows", "nomes-maquina"],
  mapa: ["plantio-poligonos", "geo-talhoes", "talhoes"],
  avisos: ["avisos-sistema", "uso", "uso-dias", "frescor"],
  notificacoes: ["notificacoes"],
};
/** Minutos mínimos entre duas buscas da mesma consulta (as pesadas esperam mais). */
const MINIMO: Record<string, number> = {
  andamento: 10, "inicio-colheita": 10, "fora-plano": 10, "trabalho-dia": 8, utilizacao: 8, "utilizacao-colheita": 8, "maquina-dia": 10, "alertas-painel": 3, "alertas-grupos": 5, "alertas-graves": 2, "alertas-eventos": 2, "economia-seletiva": 15, "resumo-dia": 15, notificacoes: 0,
  "plantio-talhoes": 15, "plantio-dias": 30, "prazos-plantio-dias": 30, "plantio-poligonos": 60, "geo-talhoes": 60, "colheita-op": 6, "op-maq": 6, terceiras: 10, conectividade: 10, "maquinas-status": 8, pendencias: 15,
};
const PADRAO = 4;

/** Fontes que mudaram entre dois pulsos. */
export function mudancas(antes: Pulso, depois: Pulso): Fonte[] {
  return (Object.keys(CONSULTAS) as Fonte[]).filter((f) => antes[f] !== depois[f]);
}
/** Decide o que buscar agora: junta o que mudou com o que estava esperando o intervalo mínimo. */
export function decidir(pendentes: Set<string>, ultima: Map<string, number>, agora: number, economia: boolean): string[] {
  const fator = economia ? 4 : 1;
  return [...pendentes].filter((k) => agora - (ultima.get(k) ?? 0) >= (MINIMO[k] ?? PADRAO) * 60_000 * fator);
}

export function usePulso() {
  return useQuery({
    queryKey: ["pulso"], queryFn: buscarPulso, enabled: !isDemoMode(), retry: false, staleTime: 60_000, refetchOnWindowFocus: true, refetchOnReconnect: true,
    refetchInterval: (q) => (q.state.data?.economia ? 600_000 : 120_000),
  });
}

/** Horas sem coleta a partir das quais "sem dado" deixa de querer dizer "sem trabalho". */
const HORAS_SEM_COLETA = 3;
export interface EstadoDado { /** último dado de máquina recebido */ ate: Date | null; /** a coleta da John Deere parou */ parado: boolean }
export function estadoDoDado(p: Pick<Pulso, "utilizacao" | "ultimoDado"> | undefined, agora: number): EstadoDado {
  const coleta = Number(p?.utilizacao || 0) * 1000;
  return { ate: p?.ultimoDado ? new Date(p.ultimoDado) : null, parado: coleta > 0 && agora - coleta > HORAS_SEM_COLETA * 3_600_000 };
}
export const useEstadoDado = (): EstadoDado => estadoDoDado(usePulso().data, Date.now());

/** Um só por página (fica no layout): transforma o pulso em buscas. */
export function useSincronia(): void {
  const qc = useQueryClient();
  const { data, dataUpdatedAt } = usePulso();
  const antes = useRef<Pulso | null>(null);
  const pendentes = useRef(new Set<string>());
  const ultima = useRef(new Map<string, number>());
  useEffect(() => {
    if (!data) return;
    if (antes.current && antes.current !== data) for (const f of mudancas(antes.current, data)) for (const k of CONSULTAS[f]) pendentes.current.add(k);
    antes.current = data;
    const agora = Date.now();
    for (const k of decidir(pendentes.current, ultima.current, agora, data.economia)) {
      pendentes.current.delete(k); ultima.current.set(k, agora);
      void qc.invalidateQueries({ queryKey: [k] });
    }
  }, [data, dataUpdatedAt, qc]); // dataUpdatedAt: resposta igual à anterior também precisa soltar o que estava esperando o intervalo mínimo
}
