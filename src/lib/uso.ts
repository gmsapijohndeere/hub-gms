import { useQuery } from "@tanstack/react-query";
import { getSupabase } from "./supabase";

/** Limites do plano do Supabase, medidos dentro do VAR (hub.medir_uso a cada 15 min: banco, chamadas e mapas guardados; a saída de dados, com a parte que foi mapa, é contada no navegador e enviada no pulso). */
export type NivelUso = "OK" | "ATENCAO" | "CRITICO";
export interface Uso {
  metrica: string; nome: string; unidade: string; descricao: string; limite: number; cicloIni: string; cicloFim: string;
  usado: number; atual: number; pct: number; projecao: number; projecaoPct: number; nivel: NivelUso; atualizadoEm: string;
}
export interface UsoDia { dia: string; metrica: string; valor: number }
export type SituacaoFonte = "OK" | "ATRASADO" | "PARADO";
export interface Frescor { fonte: string; nome: string; ultimo: string; esperadoMin: number; detalhe: string; situacao: SituacaoFonte }
export interface AvisoSistema { id: number; tipo: string; nivel: "AVISO" | "CRITICO"; mensagem: string; valor: number | null; criadoEm: string; resolvidoEm: string }

const s = (v: unknown) => (v == null ? "" : String(v));
const n = (v: unknown) => (v == null ? 0 : Number(v));

async function rpc(fn: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>[]> {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  const { data, error } = await c.rpc(fn, args);
  if (error) throw new Error(error.message);
  return (data ?? []) as Record<string, unknown>[];
}

export const listUso = async (): Promise<Uso[]> => (await rpc("app_uso_rpc")).map((r) => ({
  metrica: s(r["metrica"]), nome: s(r["nome"]), unidade: s(r["unidade"]), descricao: s(r["descricao"]), limite: n(r["limite"]), cicloIni: s(r["ciclo_ini"]), cicloFim: s(r["ciclo_fim"]),
  usado: n(r["usado"]), atual: n(r["atual"]), pct: n(r["pct"]), projecao: n(r["projecao"]), projecaoPct: n(r["projecao_pct"]), nivel: (s(r["nivel"]) || "OK") as NivelUso, atualizadoEm: s(r["atualizado_em"]),
}));
export const listUsoDias = async (dias = 35): Promise<UsoDia[]> => (await rpc("app_uso_dias_rpc", { p_dias: dias })).map((r) => ({ dia: s(r["dia"]), metrica: s(r["metrica"]), valor: n(r["valor"]) }));
export const listFrescor = async (): Promise<Frescor[]> => (await rpc("app_frescor_rpc")).map((r) => ({
  fonte: s(r["fonte"]), nome: s(r["nome"]), ultimo: s(r["ultimo"]), esperadoMin: n(r["esperado_min"]), detalhe: s(r["detalhe"]), situacao: (s(r["situacao"]) || "PARADO") as SituacaoFonte,
}));
export const listAvisosSistema = async (): Promise<AvisoSistema[]> => (await rpc("app_avisos_sistema_rpc")).map((r) => ({
  id: n(r["id"]), tipo: s(r["tipo"]), nivel: s(r["nivel"]) === "CRITICO" ? "CRITICO" : "AVISO", mensagem: s(r["mensagem"]), valor: r["valor"] == null ? null : Number(r["valor"]), criadoEm: s(r["criado_em"]), resolvidoEm: s(r["resolvido_em"]),
}));

export const useUso = () => useQuery({ queryKey: ["uso"], queryFn: listUso, staleTime: 10 * 60_000, retry: false });
export const useUsoDias = () => useQuery({ queryKey: ["uso-dias"], queryFn: () => listUsoDias(35), staleTime: 10 * 60_000, retry: false });
export const useFrescor = () => useQuery({ queryKey: ["frescor"], queryFn: listFrescor, staleTime: 2 * 60_000, retry: false });
export const useAvisosSistema = () => useQuery({ queryKey: ["avisos-sistema"], queryFn: listAvisosSistema, staleTime: 10 * 60_000, retry: false });

export const COR_NIVEL: Record<NivelUso, string> = { OK: "#5DB534", ATENCAO: "#E1B75A", CRITICO: "#C23B22" };
export const NOME_NIVEL: Record<NivelUso, string> = { OK: "Normal", ATENCAO: "Atenção", CRITICO: "Crítico" };
