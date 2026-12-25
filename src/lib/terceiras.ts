import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getSupabase } from "./supabase";

/**
 * Máquinas de terceiros que colhem para a GMS (AGRO JK, Edenir Alencar…). Elas são de outra organização na John Deere:
 * entram no Hub com um nome genérico, que pode ser trocado em Cadastros › Máquinas e vale em todos os relatórios.
 * Os hectares contam nos totais; eficiência e meta de utilização são mostradas separadas da frota GMS.
 */
export interface Terceira {
  serial: string; principalId: string; maquina: string; nomeOriginal: string; modelo: string; parceiro: string; parceiroNome: string; fazenda: string;
  emUso: boolean; emUsoManual: boolean | null; nomeManual: boolean; ultimaPresenca: string; ultimoSinal: string; primeiraColheita: string; ultimaColheita: string;
  haTotal: number; temUtilizacao: boolean; temAlertas: boolean;
}
export type Conexao = "PENDENTE" | "SEM_ACESSO" | "CONECTADA";
export interface Parceiro {
  codigo: string; nome: string; sigla: string; orgId: string; orgNome: string; fazendas: string[]; ativo: boolean; conexao: Conexao; conexaoEm: string;
  maquinas: number; emUso: number; ultimaColheita: string; observacao: string;
}

const s = (v: unknown) => (v == null ? "" : String(v));
const num = (v: unknown) => (v == null ? 0 : Number(v));
const bool = (v: unknown): boolean | null => (v == null ? null : Boolean(v));
function sb() {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  return c;
}

export async function listTerceiras(): Promise<Terceira[]> {
  const { data, error } = await sb().rpc("app_terceiras_rpc");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    serial: s(r["serial"]), principalId: s(r["principal_id"]), maquina: s(r["maquina"]) || s(r["serial"]), nomeOriginal: s(r["nome_original"]), modelo: s(r["modelo"]),
    parceiro: s(r["parceiro"]), parceiroNome: s(r["parceiro_nome"]), fazenda: s(r["fazenda"]), emUso: Boolean(r["em_uso"]), emUsoManual: bool(r["em_uso_manual"]), nomeManual: Boolean(r["nome_manual"]),
    ultimaPresenca: s(r["ultima_presenca"]), ultimoSinal: s(r["ultimo_sinal"]), primeiraColheita: s(r["primeira_colheita"]), ultimaColheita: s(r["ultima_colheita"]),
    haTotal: num(r["ha_total"]), temUtilizacao: Boolean(r["tem_utilizacao"]), temAlertas: Boolean(r["tem_alertas"]),
  }));
}

export async function listParceiros(): Promise<Parceiro[]> {
  const { data, error } = await sb().rpc("app_parceiros_rpc");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    codigo: s(r["codigo"]), nome: s(r["nome"]), sigla: s(r["sigla"]), orgId: s(r["org_id"]), orgNome: s(r["org_nome"]), fazendas: ((r["fazendas"] as unknown[]) ?? []).map(String),
    ativo: Boolean(r["ativo"]), conexao: (s(r["conexao"]) || "PENDENTE") as Conexao, conexaoEm: s(r["conexao_em"]), maquinas: num(r["maquinas"]), emUso: num(r["em_uso"]),
    ultimaColheita: s(r["ultima_colheita"]), observacao: s(r["observacao"]),
  }));
}

async function chamar(fn: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { data, error } = await sb().rpc(fn, args);
  if (error) throw new Error(error.message);
  return (data ?? {}) as Record<string, unknown>;
}
/** Nome vazio volta ao nome genérico automático. */
export const definirNomeMaquina = (serial: string, nome: string) => chamar("app_definir_maquina_nome", { p_serial: serial, p_nome: nome });
/** true = sempre no Hub · false = nunca · null = automático (enquanto trabalha em área da GMS). */
export const definirUsoMaquina = (serial: string, emUso: boolean | null) => chamar("app_definir_maquina_uso", { p_serial: serial, p_em_uso: emUso });
export const definirParceiroMaquina = (serial: string, parceiro: string) => chamar("app_definir_maquina_parceiro", { p_serial: serial, p_parceiro: parceiro });
export const salvarParceiro = (p: { codigo: string | null; nome: string; sigla: string; fazendas: string[]; ativo: boolean; orgId?: string | null }) =>
  chamar("app_salvar_parceiro", { p_codigo: p.codigo, p_nome: p.nome, p_sigla: p.sigla, p_fazendas: p.fazendas, p_ativo: p.ativo, p_org_id: p.orgId ? Number(p.orgId) : null });

export const QK_TERCEIRAS = ["terceiras"] as const;
export const QK_PARCEIROS = ["parceiros"] as const;

/** Mapa das terceiras por série e por principal_id, para separar GMS × terceiros em qualquer tela. */
export function useTerceiras() {
  const q = useQuery({ queryKey: QK_TERCEIRAS, queryFn: listTerceiras, staleTime: 30 * 60_000, retry: false });
  return useMemo(() => {
    const lista = q.data ?? [];
    const porSerial = new Map(lista.map((t) => [t.serial, t]));
    const porPid = new Map(lista.filter((t) => t.principalId).map((t) => [t.principalId, t]));
    const de = (m: { serial?: string | null; principalId?: string | null }): Terceira | null =>
      (m.serial ? porSerial.get(m.serial) : undefined) ?? (m.principalId ? porPid.get(m.principalId) : undefined) ?? null;
    return { lista, porSerial, de, ehTerceira: (m: { serial?: string | null; principalId?: string | null }) => de(m) != null, carregando: q.isLoading, erro: q.error as Error | null };
  }, [q.data, q.isLoading, q.error]);
}
