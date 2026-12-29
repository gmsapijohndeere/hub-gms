import { getSupabase } from "./supabase";

export type PlanRow = {
  id: number;
  safra: string;
  talhao: string;
  fazenda: string;
  tipo: "PLANTIO" | "APLICACAO" | "COLHEITA";
  /** field_id do talhão (mesmo id de Talhao.id). */
  talhaoId: string;
  janelaIni: string;
  janelaFim: string;
  cultura: string;
  variedade: string;
  produto: string;
  variedadeId: number | null;
  produtoId: number | null;
  populacao: number | null;
  dose: number | null;
  forma: "SOLIDO" | "LIQUIDO" | null;
  area: number | null;
  status: string;
  obs: string;
  /** época da aplicação: Pré-plantio, 40 DAE, V4… */
  aplicacaoNome: string;
};

const num = (v: unknown): number | null => (v == null ? null : Number(v));

export async function listPlanejamentos(safra: string): Promise<PlanRow[]> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const out: PlanRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("app_planejamentos").select("*").eq("safra", safra).order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Record<string, unknown>[];
    for (const r of rows) {
      out.push({
        id: Number(r.id), safra: String(r.safra), talhaoId: String(r.talhao_id ?? ""), janelaIni: String(r.janela_ini ?? ""), janelaFim: String(r.janela_fim ?? ""), talhao: String(r.talhao ?? ""), fazenda: String(r.fazenda_id ?? ""),
        tipo: String(r.tipo) as PlanRow["tipo"], cultura: String(r.cultura_id ?? ""),
        variedade: String(r.variedade ?? ""), produto: String(r.produto ?? ""),
        variedadeId: num(r.variedade_id), produtoId: num(r.produto_id),
        populacao: num(r.populacao_alvo), dose: num(r.dose),
        forma: (r.forma_aplicacao as PlanRow["forma"]) ?? null, area: num(r.area_prevista_ha),
        status: String(r.status), obs: String(r.observacao ?? ""), aplicacaoNome: String(r.aplicacao_nome ?? ""),
      });
    }
    if (rows.length < 1000) break;
  }
  return out;
}

export async function atualizarPlanejamento(p: {
  id: number; variedadeId: number | null; produtoId: number | null; populacao: number | null; dose: number | null;
  forma: string | null; area: number | null; status: string; obs: string;
}) {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { error } = await sb.rpc("app_atualizar_planejamento", {
    p_id: p.id, p_variedade_id: p.variedadeId, p_produto_id: p.produtoId, p_populacao: p.populacao, p_dose: p.dose,
    p_forma: p.forma, p_area: p.area, p_status: p.status, p_obs: p.obs || null,
  });
  if (error) throw new Error(error.message);
}

/** Define (ou limpa, com null) a janela de datas de vários planejamentos de uma vez. */
export async function definirJanela(ids: number[], ini: string | null, fim: string | null) {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { error } = await sb.rpc("app_planejar_janela", { p_ids: ids, p_ini: ini, p_fim: fim });
  if (error) throw new Error(error.message);
}
