import { getSupabase } from "./supabase";

/** Cadastro de operadores (nome padrão) e de-para dos nomes digitados no monitor da máquina / Operations Center. */
export interface Operador { id: number; nome: string; ativo: boolean; nomes: number; ha: number; ultimoDia: string }
export interface OperadorJd { nomeJd: string; ha: number; dias: number; ultimoDia: string; operadorId: number | null }

function sb() {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  return c;
}
const s = (v: unknown) => (v == null ? "" : String(v));

export async function listOperadores(): Promise<Operador[]> {
  const { data, error } = await sb().rpc("app_operadores_rpc");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: Number(r["id"]), nome: s(r["nome_padrao"]), ativo: Boolean(r["ativo"]), nomes: Number(r["nomes"] ?? 0), ha: Number(r["ha"] ?? 0), ultimoDia: s(r["ultimo_dia"]),
  }));
}

export async function listOperadoresJd(): Promise<OperadorJd[]> {
  const { data, error } = await sb().rpc("app_operadores_jd_rpc");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    nomeJd: s(r["nome_jd"]), ha: Number(r["ha"] ?? 0), dias: Number(r["dias"] ?? 0), ultimoDia: s(r["ultimo_dia"]),
    operadorId: r["operador_id"] == null ? null : Number(r["operador_id"]),
  }));
}

export async function salvarOperador(id: number | null, nome: string, ativo: boolean): Promise<void> {
  const { error } = await sb().rpc("app_salvar_operador", { p_id: id, p_nome: nome, p_ativo: ativo });
  if (error) throw new Error(error.message);
}
export async function salvarOperadorDepara(nomeJd: string, operadorId: number | null): Promise<void> {
  const { error } = await sb().rpc("app_salvar_operador_depara", { p_nome_jd: nomeJd, p_operador_id: operadorId });
  if (error) throw new Error(error.message);
}
export async function cadastrarOperadorDoJd(nomeJd: string): Promise<void> {
  const { error } = await sb().rpc("app_operador_cadastrar_do_jd", { p_nome_jd: nomeJd });
  if (error) throw new Error(error.message);
}
export async function importarOperadores(): Promise<{ cadastrados: number; associados: number }> {
  const { data, error } = await sb().rpc("app_operadores_importar");
  if (error) throw new Error(error.message);
  const r = (data ?? {}) as Record<string, unknown>;
  return { cadastrados: Number(r["cadastrados"] ?? 0), associados: Number(r["associados"] ?? 0) };
}

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Sugere o operador cujo primeiro nome bate com o nome digitado — só quando há um único candidato. */
export function sugerirOperador(nomeJd: string, ops: Operador[]): Operador | null {
  const prim = semAcento(nomeJd.trim()).split(/\s+/)[0] ?? "";
  if (prim.length < 4) return null;
  const c = ops.filter((o) => o.ativo && semAcento(o.nome).split(/\s+/)[0] === prim);
  return c.length === 1 ? c[0]! : null;
}
