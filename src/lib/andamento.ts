import { getSupabase } from "./supabase";

export type Situacao = "CONCLUIDO" | "EM_ANDAMENTO" | "NAO_INICIADO" | "ENCERRADO_MANUAL";

export type Andamento = {
  id: number;
  epoca: string;
  fazenda: string;
  talhao: string;
  tipo: string;
  cultura: string;
  variedade: string;
  situacao: Situacao;
  areaReal: number | null;
  meta: number;
  realizado: number;
  restante: number;
  sobreposicao: number;
  pct: number | null;
  primeiroDia: string;
  ultimoDia: string;
  janelaIni: string;
  janelaFim: string;
  encerradoManual: boolean;
  manualHa: number | null;
  fonte: "MAQUINA" | "MANUAL";
  maquinaHa: number | null;
};

export type ForaPlano = {
  fazenda: string;
  talhao: string;
  atividade: string;
  cultura: string;
  produtos: string;
  ha: number;
  primeiroDia: string;
  ultimoDia: string;
  maquinas: string;
};

const n = (v: unknown): number | null => (v == null ? null : Number(v));
const s = (v: unknown) => (v == null ? "" : String(v));

async function paged(fn: string, args: Record<string, unknown>): Promise<Record<string, unknown>[]> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const out: Record<string, unknown>[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await sb.rpc(fn, args).range(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Record<string, unknown>[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

export async function listAndamento(safra: string): Promise<Andamento[]> {
  const rows = await paged("app_andamento_rpc", { p_safra: safra });
  return rows.map((r) => ({
    id: Number(r["id"]),
    epoca: s(r["epoca"]),
    fazenda: s(r["fazenda"]),
    talhao: s(r["talhao"]),
    tipo: s(r["tipo"]),
    cultura: s(r["cultura"]),
    variedade: s(r["variedade"]),
    situacao: s(r["situacao"]) as Situacao,
    areaReal: n(r["area_real_ha"]),
    meta: n(r["meta_ha"]) ?? 0,
    realizado: n(r["realizado_ha"]) ?? 0,
    restante: n(r["restante_ha"]) ?? 0,
    sobreposicao: n(r["sobreposicao_ha"]) ?? 0,
    pct: n(r["pct"]),
    primeiroDia: s(r["primeiro_dia"]),
    ultimoDia: s(r["ultimo_dia"]),
    janelaIni: s(r["janela_ini"]),
    janelaFim: s(r["janela_fim"]),
    encerradoManual: s(r["status_plano"]) === "CONCLUIDO",
    manualHa: n(r["manual_ha"]),
    fonte: s(r["fonte"]) === "MANUAL" ? "MANUAL" : "MAQUINA",
    maquinaHa: n(r["maquina_ha"]),
  }));
}

export async function listForaPlano(safra: string): Promise<ForaPlano[]> {
  const rows = await paged("app_fora_plano_rpc", { p_safra: safra });
  return rows.map((r) => ({
    fazenda: s(r["fazenda"]),
    talhao: s(r["talhao"]),
    atividade: s(r["atividade"]),
    cultura: s(r["cultura"]),
    produtos: s(r["produtos"]),
    ha: n(r["ha"]) ?? 0,
    primeiroDia: s(r["primeiro_dia"]),
    ultimoDia: s(r["ultimo_dia"]),
    maquinas: s(r["maquinas"]),
  }));
}

export async function encerrarPlanejamento(id: number, concluir: boolean): Promise<void> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { error } = await sb.rpc("app_encerrar_planejamento", { p_id: id, p_concluir: concluir });
  if (error) throw new Error(error.message);
}

/** Lançamento manual de área aplicada (vale até a máquina alcançar o mesmo valor: o realizado é o maior entre os dois). */
export type LancManual = { id: number; ha: number; dia: string; observacao: string; criadoPor: string };

export async function listManual(planejamentoId: number): Promise<LancManual[]> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { data, error } = await sb.rpc("app_manual_listar", { p_planejamento_id: planejamentoId });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: Number(r["id"]), ha: Number(r["ha"]), dia: s(r["dia"]), observacao: s(r["observacao"]), criadoPor: s(r["criado_por"]),
  }));
}

export async function salvarManual(v: { planejamentoId: number; ha: number; dia: string; obs: string; id?: number | null }): Promise<void> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { error } = await sb.rpc("app_manual_salvar", { p_planejamento_id: v.planejamentoId, p_ha: v.ha, p_dia: v.dia, p_obs: v.obs || null, p_id: v.id ?? null });
  if (error) throw new Error(error.message);
}

export async function excluirManual(id: number): Promise<void> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { error } = await sb.rpc("app_manual_excluir", { p_id: id });
  if (error) throw new Error(error.message);
}
