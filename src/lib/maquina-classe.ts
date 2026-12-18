import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getSupabase } from "./supabase";
import { listMaquinas } from "./maquina";

/**
 * Tipo da máquina (em português) para filtros e relatórios. Vem de regras cadastradas em Cadastros > Tipos de máquina
 * (nome ou modelo da máquina), com a possibilidade de forçar o tipo de uma máquina específica.
 * Enquanto o SQL classes_maquina_v1 não foi rodado, vale o padrão abaixo (as mesmas regras da carga inicial).
 */
export interface ClasseMaquina { codigo: string; nome: string; ordem: number; ativo: boolean }
export interface RegraClasse { id: number; classe: string; campo: "nome" | "modelo"; operador: "contem" | "comeca" | "igual"; valor: string; prioridade: number; ativo: boolean }

export const CLASSE_OUTROS = "OUTROS";
export const CLASSES_PADRAO: ClasseMaquina[] = [
  { codigo: "PULVERIZADORES", nome: "Pulverizadores", ordem: 10, ativo: true },
  { codigo: "DISTRIBUIDORES", nome: "Distribuidores", ordem: 20, ativo: true },
  { codigo: "TRATORES", nome: "Tratores", ordem: 30, ativo: true },
  { codigo: "COLH_GRAOS", nome: "Colheitadeiras de grãos", ordem: 40, ativo: true },
  { codigo: "COLH_ALGODAO", nome: "Colheitadeiras de algodão", ordem: 50, ativo: true },
  { codigo: CLASSE_OUTROS, nome: "Outros", ordem: 90, ativo: true },
];
const r = (id: number, classe: string, campo: RegraClasse["campo"], operador: RegraClasse["operador"], valor: string, prioridade: number): RegraClasse => ({ id: -id, classe, campo, operador, valor, prioridade, ativo: true });
export const REGRAS_PADRAO: RegraClasse[] = [
  r(1, "DISTRIBUIDORES", "modelo", "contem", "DN", 10), r(2, "DISTRIBUIDORES", "nome", "contem", "DN", 10),
  r(3, "TRATORES", "nome", "comeca", "TR", 20),
  r(4, "PULVERIZADORES", "modelo", "igual", "400R", 30), r(5, "PULVERIZADORES", "modelo", "igual", "440R", 30), r(6, "PULVERIZADORES", "modelo", "igual", "M4040", 30), r(7, "PULVERIZADORES", "nome", "contem", "4040M", 30),
  r(8, "COLH_GRAOS", "modelo", "igual", "S690", 40), r(9, "COLH_GRAOS", "modelo", "igual", "S780", 40),
  // colheitadeiras da parceira AGRO JK COLHEITAS (colhem a Cristalina)
  r(11, "COLH_GRAOS", "modelo", "igual", "S770", 40), r(12, "COLH_GRAOS", "modelo", "igual", "S680", 40), r(13, "COLH_GRAOS", "modelo", "igual", "9770 STS", 40),
  r(10, "COLH_ALGODAO", "modelo", "igual", "CP770", 50),
];

const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

function casa(regra: RegraClasse, m: { nome: string; modelo: string }): boolean {
  const alvo = norm(regra.campo === "nome" ? m.nome : m.modelo), v = norm(regra.valor);
  if (!v) return false;
  return regra.operador === "igual" ? alvo === v : regra.operador === "comeca" ? alvo.startsWith(v) : alvo.includes(v);
}

/** Código do tipo: o forçado para a máquina, senão a primeira regra (por prioridade) que combina, senão "Outros". */
export function classificar(m: { nome: string; modelo: string; manual?: string | null | undefined }, regras: RegraClasse[]): string {
  if (m.manual) return m.manual;
  for (const g of [...regras].filter((x) => x.ativo).sort((a, b) => a.prioridade - b.prioridade || a.id - b.id)) if (casa(g, m)) return g.classe;
  return CLASSE_OUTROS;
}

function sb() {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  return c;
}
const s = (v: unknown) => (v == null ? "" : String(v));

export async function listClasses(): Promise<ClasseMaquina[]> {
  const { data, error } = await sb().rpc("app_maquina_classes_rpc");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((x) => ({ codigo: s(x["codigo"]), nome: s(x["nome"]), ordem: Number(x["ordem"] ?? 100), ativo: Boolean(x["ativo"]) }));
}
export async function listRegrasClasse(): Promise<RegraClasse[]> {
  const { data, error } = await sb().rpc("app_maquina_classe_regras_rpc");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((x) => ({
    id: Number(x["id"]), classe: s(x["classe_codigo"]), campo: s(x["campo"]) === "modelo" ? "modelo" : "nome",
    operador: s(x["operador"]) === "igual" ? "igual" : s(x["operador"]) === "comeca" ? "comeca" : "contem", valor: s(x["valor"]), prioridade: Number(x["prioridade"] ?? 100), ativo: Boolean(x["ativo"]),
  }));
}
export async function listClasseManual(): Promise<Record<string, string>> {
  const { data, error } = await sb().rpc("app_maquina_classe_manual_rpc");
  if (error) throw new Error(error.message);
  return Object.fromEntries(((data ?? []) as Record<string, unknown>[]).map((x) => [s(x["serial"]), s(x["classe_codigo"])]));
}
export async function salvarClasse(codigo: string | null, nome: string, ordem: number, ativo: boolean): Promise<void> {
  const { error } = await sb().rpc("app_salvar_maquina_classe", { p_codigo: codigo, p_nome: nome, p_ordem: ordem, p_ativo: ativo });
  if (error) throw new Error(error.message);
}
export async function salvarRegraClasse(g: Omit<RegraClasse, "id"> & { id: number | null }): Promise<void> {
  const { error } = await sb().rpc("app_salvar_maquina_regra", { p_id: g.id, p_classe: g.classe, p_campo: g.campo, p_operador: g.operador, p_valor: g.valor, p_prioridade: g.prioridade, p_ativo: g.ativo });
  if (error) throw new Error(error.message);
}
export async function removerRegraClasse(id: number): Promise<void> {
  const { error } = await sb().rpc("app_remover_maquina_regra", { p_id: id });
  if (error) throw new Error(error.message);
}
export async function definirClasseMaquina(serial: string, classe: string): Promise<void> {
  const { error } = await sb().rpc("app_definir_maquina_classe", { p_serial: serial, p_classe: classe });
  if (error) throw new Error(error.message);
}

export const QK_CLASSES = ["maquina-classes"] as const;

/** Classes, regras e tipos forçados (com o padrão quando o SQL ainda não foi rodado). */
export function useClassesMaquina() {
  const cl = useQuery({ queryKey: [...QK_CLASSES, "classes"], queryFn: listClasses, retry: false, staleTime: 5 * 60_000 });
  const rg = useQuery({ queryKey: [...QK_CLASSES, "regras"], queryFn: listRegrasClasse, retry: false, staleTime: 5 * 60_000 });
  const mn = useQuery({ queryKey: [...QK_CLASSES, "manual"], queryFn: listClasseManual, retry: false, staleTime: 5 * 60_000 });
  const mq = useQuery({ queryKey: ["maquinas"], queryFn: listMaquinas, staleTime: 5 * 60_000 });
  const faltaSql = Boolean(cl.error || rg.error);
  const classes = faltaSql || !cl.data?.length ? CLASSES_PADRAO : cl.data;
  const regras = faltaSql || !rg.data ? REGRAS_PADRAO : rg.data;
  const manual = mn.data ?? {};
  const nomePorCodigo = useMemo(() => new Map(classes.map((c) => [c.codigo, c.nome])), [classes]);
  const modeloPorSerial = useMemo(() => new Map((mq.data ?? []).map((m) => [m.serial, m.modelo])), [mq.data]);
  /** Nome do tipo (em português) de uma máquina; aceita o que cada tela tiver (serial, nome, modelo). */
  const tipoDe = useMemo(() => (m: { serial?: string; nome: string; modelo?: string }): string => {
    const modelo = m.modelo || (m.serial ? modeloPorSerial.get(m.serial) : "") || "";
    const cod = classificar({ nome: m.nome, modelo, manual: m.serial ? manual[m.serial] : null }, regras);
    return nomePorCodigo.get(cod) ?? "Outros";
  }, [modeloPorSerial, manual, regras, nomePorCodigo]);
  /** Tipo pelas regras, ignorando o que foi forçado à mão (para mostrar "automático: X" no cadastro). */
  const tipoAutoDe = useMemo(() => (m: { serial?: string; nome: string; modelo?: string }): string => {
    const modelo = m.modelo || (m.serial ? modeloPorSerial.get(m.serial) : "") || "";
    return nomePorCodigo.get(classificar({ nome: m.nome, modelo }, regras)) ?? "Outros";
  }, [modeloPorSerial, regras, nomePorCodigo]);
  return { classes, regras, manual, faltaSql, tipoDe, tipoAutoDe, carregando: cl.isLoading || rg.isLoading || mq.isLoading };
}
