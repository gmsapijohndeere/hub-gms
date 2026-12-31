import { estaContando, lancamentoVazio, numeroPt, textoPt, type LancamentoForm, type LinhaAjuste } from "./ajustes";
import { getSupabase } from "./supabase";

/** Lançamento de hectares pela fazenda: para quando o terceiro está sem sinal ou a máquina não enviou. */
export const MOTIVOS_LANCAMENTO = ["Terceiro sem sinal", "Máquina não enviou", "Dado veio incompleto"] as const;
/** "Quem fez": frota da GMS, um parceiro cadastrado (pelo código) ou outro terceiro, com o nome digitado. */
export const GMS = "__gms__", OUTRO = "__outro__";

/** Quem pode lançar: administrador, usuário principal (editor) e a equipe da fazenda. */
export const podeLancar = (u: { role: string; fazendas?: string[] | null } | null | undefined) => !!u && (u.role === "admin" || u.role === "editor" || u.fazendas != null);

export interface Lancamento {
  id: number; dia: string; fazenda: string; talhao: string; atividade: string; cultura: string; serial: string; maquinaNome: string; maquina: string; parceiro: string; operador: string;
  variedadeId: string; produtoId: string; item: string; ha: number; haConta: number; situacao: string; horas: number | null; combustivel: number | null; dose: number | null; produtividadeSc: number | null;
  observacao: string; criadoPor: string; podeAlterar: boolean;
}
const s = (v: unknown) => (v == null ? "" : String(v));
const n = (v: unknown): number | null => (v == null ? null : Number(v));

export async function listLancamentos(): Promise<Lancamento[]> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { data, error } = await sb.rpc("app_lancamentos_rpc");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: Number(r["id"]), dia: s(r["dia"]), fazenda: s(r["fazenda"]), talhao: s(r["talhao"]), atividade: s(r["atividade"]), cultura: s(r["cultura"]), serial: s(r["serial"]), maquinaNome: s(r["maquina_nome"]),
    maquina: s(r["maquina"]), parceiro: s(r["parceiro"]), operador: s(r["operador"]), variedadeId: s(r["variedade_id"]), produtoId: s(r["produto_id"]), item: s(r["item"]),
    ha: n(r["ha"]) ?? 0, haConta: n(r["ha_conta"]) ?? 0, situacao: s(r["situacao"]), horas: n(r["horas"]), combustivel: n(r["combustivel_l"]), dose: n(r["dose"]), produtividadeSc: n(r["produtividade_sc"]),
    observacao: s(r["observacao"]), criadoPor: s(r["criado_por"]), podeAlterar: Boolean(r["pode_alterar"]),
  }));
}

/** O motivo vai no começo da observação, para a equipe ver por que foi lançado. */
export function juntarObservacao(motivo: string, obs: string): string {
  return [motivo, obs.trim()].filter(Boolean).join(" · ").slice(0, 300);
}
export function separarObservacao(texto: string): { motivo: string; obs: string } {
  const motivo = MOTIVOS_LANCAMENTO.find((m) => texto === m || texto.startsWith(`${m} · `)) ?? "";
  return { motivo, obs: motivo ? texto.slice(motivo.length + 3) : texto };
}

export function quemDoLancamento(l: Pick<Lancamento, "parceiro" | "serial" | "maquinaNome">): string {
  if (l.parceiro) return l.parceiro;
  return !l.serial && l.maquinaNome ? OUTRO : GMS;
}
export function formDoLancamento(l: Lancamento): LancamentoForm {
  return lancamentoVazio({
    id: l.id, dia: l.dia, fazenda: l.fazenda, talhao: l.talhao, atividade: l.atividade, cultura: l.cultura, serial: l.serial, maquinaNome: l.maquinaNome, parceiro: l.parceiro, operador: l.operador,
    variedadeId: l.variedadeId, produtoId: l.produtoId, item: l.item, ha: textoPt(l.ha), horas: textoPt(l.horas), combustivel: textoPt(l.combustivel), dose: textoPt(l.dose), produtividadeSc: textoPt(l.produtividadeSc), observacao: l.observacao,
  });
}

/** Hectares que já contam no mesmo talhão, dia e operação (para ninguém lançar em dobro). */
export function jaConta(linhas: Pick<LinhaAjuste, "atividade" | "situacao" | "haConta" | "lancamentoId">[], atividade: string, editando: number | null): number {
  return linhas.filter((l) => l.atividade === atividade && estaContando(l) && (editando == null || l.lancamentoId !== editando)).reduce((t, l) => t + l.haConta, 0);
}
/** Mais de 110% da área do talhão o banco não aceita de quem é da fazenda. */
export function passaDoTalhao(ha: string, area: number): boolean {
  const v = numeroPt(ha);
  return v != null && !Number.isNaN(v) && area > 0 && v > area * 1.1;
}
export function situacaoLancamento(l: Pick<Lancamento, "situacao" | "haConta">): { texto: string; cor: string } {
  if (l.situacao === "SUBSTITUIDO") return { texto: "A máquina enviou o dado; vale o dela", cor: "#2E8E9E" };
  if (l.situacao === "MANUAL_PARCIAL") return { texto: `Contando ${l.haConta.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ha (a máquina enviou parte)`, cor: "#E1B75A" };
  return { texto: "Contando no VAR", cor: "#5DB534" };
}
