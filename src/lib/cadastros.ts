import { getSupabase } from "./supabase";

function sb() {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  return c;
}
async function rpc(fn: string, args: Record<string, unknown>) {
  const { error } = await sb().rpc(fn, args);
  if (error) throw new Error(error.message);
}

export type CulturaRow = { codigo: string; nome: string };
export type VariedadeRow = { id: string; nome: string; cultura: string; ativo: boolean; cor: string | null };
export type ProdutoRow = { id: string; nome: string; tipo: string; ativo: boolean };

export const TIPOS_PRODUTO: Record<string, string> = { SOLIDO: "Sólido", LIQUIDO: "Líquido", SEMENTE: "Semente", OUTRO: "Outro" };

export async function listCulturasRows(): Promise<CulturaRow[]> {
  const { data, error } = await sb().from("app_culturas").select("*").order("nome");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({ codigo: String(r.id), nome: String(r.nome) }));
}
export async function listVariedadesRows(): Promise<VariedadeRow[]> {
  const { data, error } = await sb().from("app_variedades").select("*").order("nome").limit(2000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({ id: String(r.id), nome: String(r.nome), cultura: String(r.cultura_id ?? ""), ativo: Boolean(r.ativo), cor: r.cor ? String(r.cor) : null }));
}
export async function listProdutosRows(): Promise<ProdutoRow[]> {
  const { data, error } = await sb().from("app_produtos").select("*").order("nome").limit(2000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({ id: String(r.id), nome: String(r.nome), tipo: String(r.tipo), ativo: Boolean(r.ativo) }));
}

export const salvarCultura = (codigo: string, nome: string, dias: number | null) =>
  rpc("app_salvar_cultura", { p_codigo: codigo, p_nome: nome, p_dias_emergencia: dias });
export const salvarVariedade = (id: string, nome: string, cultura: string, ciclo: number | null, emergencia: number | null, ativo: boolean) =>
  rpc("app_salvar_variedade", { p_id: id, p_nome: nome, p_cultura: cultura, p_ciclo: ciclo, p_emergencia: emergencia, p_ativo: ativo });
export const salvarProduto = (id: string, nome: string, tipo: string, ativo: boolean) =>
  rpc("app_salvar_produto", { p_id: id, p_nome: nome, p_tipo: tipo, p_ativo: ativo });
export const criarTalhao = (fazenda: string, codigo: string, area: number, obs: string) =>
  rpc("app_criar_talhao", { p_fazenda: fazenda, p_codigo: codigo, p_area: area, p_obs: obs || null });

export const salvarVariedadeCor = (id: string, cor: string | null) => rpc("app_salvar_variedade_cor", { p_id: Number(id), p_cor: cor });

/** Nome digitado na máquina (monitor John Deere) × variedade padrão do cadastro. */
export type NomeMaquina = { nomeJd: string; ha: number; talhoes: number; primeiroDia: string; ultimoDia: string; variedadeId: number | null; variedade: string; cor: string | null };
export async function listNomesMaquina(cultura: string): Promise<NomeMaquina[]> {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; from < 5000; from += 1000) {
    const { data, error } = await sb().rpc("app_variedades_jd_rpc", { p_cultura: cultura }).range(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Record<string, unknown>[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out.map((r) => ({
    nomeJd: String(r["nome_jd"] ?? ""), ha: Number(r["ha"] ?? 0), talhoes: Number(r["talhoes"] ?? 0),
    primeiroDia: String(r["primeiro_dia"] ?? ""), ultimoDia: String(r["ultimo_dia"] ?? ""),
    variedadeId: r["variedade_id"] == null ? null : Number(r["variedade_id"]), variedade: String(r["variedade"] ?? ""), cor: r["cor"] ? String(r["cor"]) : null,
  }));
}
export const salvarVariedadeDepara = (nomeJd: string, variedadeId: number | null) =>
  rpc("app_salvar_variedade_depara", { p_nome_jd: nomeJd, p_variedade_id: variedadeId });
