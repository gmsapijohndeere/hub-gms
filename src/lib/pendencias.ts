import { useQuery } from "@tanstack/react-query";
import { getSupabase } from "./supabase";

/** Itens que chegaram da John Deere (variedade, produto, máquina, talhão) e ainda não foram parametrizados no Hub. */
export type TipoPend = "VARIEDADE_USO" | "VARIEDADE_NOVA" | "PRODUTO_NOVO" | "MAQUINA" | "TALHAO" | "OPERADOR_NOVO";
export interface Pendencia { tipo: TipoPend; chave: string; nome: string; detalhe: string; cultura: string; ha: number | null; primeiroVisto: string }

export const TITULO_PEND: Record<TipoPend, { plural: string; singular: string; titulo: string }> = {
  VARIEDADE_USO: { singular: "variedade em uso", plural: "variedades em uso", titulo: "Variedades usadas no plantio sem associação" },
  VARIEDADE_NOVA: { singular: "variedade nova", plural: "variedades novas", titulo: "Variedades novas no catálogo da John Deere" },
  PRODUTO_NOVO: { singular: "produto novo", plural: "produtos novos", titulo: "Produtos novos no catálogo da John Deere" },
  OPERADOR_NOVO: { singular: "operador novo", plural: "operadores novos", titulo: "Operadores do Operations Center sem cadastro" },
  MAQUINA: { singular: "máquina", plural: "máquinas", titulo: "Máquinas sem fazenda definida" },
  TALHAO: { singular: "talhão", plural: "talhões", titulo: "Talhões novos ou com dados incompletos" },
};
export const ORDEM_PEND: TipoPend[] = ["VARIEDADE_USO", "VARIEDADE_NOVA", "PRODUTO_NOVO", "OPERADOR_NOVO", "MAQUINA", "TALHAO"];

function sb() {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  return c;
}

export async function listPendencias(): Promise<Pendencia[]> {
  const { data, error } = await sb().rpc("app_pendencias_rpc");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    tipo: String(r["tipo"]) as TipoPend, chave: String(r["chave"]), nome: String(r["nome"] ?? ""), detalhe: String(r["detalhe"] ?? ""),
    cultura: String(r["cultura"] ?? ""), ha: r["ha"] == null ? null : Number(r["ha"]), primeiroVisto: String(r["primeiro_visto"] ?? ""),
  }));
}
export async function atualizarPendencias(): Promise<void> {
  const { error } = await sb().rpc("app_pendencias_atualizar");
  if (error) throw new Error(error.message);
}
export async function conferirPendencia(tipo: string, chave: string): Promise<void> {
  const { error } = await sb().rpc("app_pendencia_conferir", { p_tipo: tipo, p_chave: chave });
  if (error) throw new Error(error.message);
}

/** Lista de pendências abertas (vazia enquanto o SQL de pendências não foi instalado). Atualiza a cada 5 minutos. */
export function usePendencias() {
  return useQuery({ queryKey: ["pendencias"], queryFn: listPendencias, refetchInterval: 300_000, staleTime: 60_000, retry: false });
}
