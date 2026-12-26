import { useQuery } from "@tanstack/react-query";
import { usePulso } from "./pulso";
import { getSupabase } from "./supabase";
import { resumoAlertaPt } from "./alertas";

/** Central de notificações: o banco cria os avisos por fazenda e só devolve os que a pessoa pode ver. */
export type TipoNotificacao = "RESUMO" | "GRAVE" | "ANDAMENTO" | "TESTE";
export interface Notificacao { id: number; criadoEm: string; tipo: TipoNotificacao; fazenda: string; titulo: string; corpo: string; url: string; dados: Record<string, unknown>; lida: boolean }
export interface Aparelho { id: number; nome: string; desde: string; ultimoEnvio: string | null; /** fim do endereço, para reconhecer este aparelho */ final: string }
export interface Preferencias { resumo: boolean; graves: boolean; andamento: boolean; fazendas: string[] | null }
export interface ConfigNotificacao extends Preferencias { chave: string | null; aparelhos: Aparelho[] }
export interface PessoaNotificada extends Preferencias { email: string; nome: string; papel: string; acesso: string[] | null; aparelhos: number; ultimoEnvio: string | null }

const s = (v: unknown) => (v == null ? "" : String(v));
const lista = (v: unknown) => (Array.isArray(v) ? (v as string[]) : null);
async function rpc(fn: string, args?: Record<string, unknown>): Promise<unknown> {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  const { data, error } = await c.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
}

export async function listNotificacoes(dias = 30): Promise<Notificacao[]> {
  return ((await rpc("app_notificacoes_rpc", { p_dias: dias })) as Record<string, unknown>[] ?? []).map((r) => ({
    id: Number(r["id"]), criadoEm: s(r["criado_em"]), tipo: s(r["tipo"]) as TipoNotificacao, fazenda: s(r["fazenda"]), titulo: s(r["titulo"]), corpo: s(r["corpo"]), url: s(r["url"]) || "/notificacoes",
    dados: (r["dados"] ?? {}) as Record<string, unknown>, lida: Boolean(r["lida"]),
  }));
}
/** Sem lista, marca todas. */
export const lerNotificacoes = async (ids: number[] | null) => Number(await rpc("app_notificacao_ler", { p_ids: ids }));
export async function getConfigNotificacao(): Promise<ConfigNotificacao> {
  const r = ((await rpc("app_notificacao_config_rpc")) ?? {}) as Record<string, unknown>;
  return {
    chave: r["chave"] ? s(r["chave"]) : null, resumo: r["resumo"] !== false, graves: r["graves"] !== false, andamento: r["andamento"] !== false, fazendas: lista(r["fazendas"]),
    aparelhos: ((r["aparelhos"] ?? []) as Record<string, unknown>[]).map((a) => ({ id: Number(a["id"]), nome: s(a["nome"]), desde: s(a["desde"]), ultimoEnvio: a["ultimo_envio"] ? s(a["ultimo_envio"]) : null, final: s(a["final"]) })),
  };
}
/** Sem e-mail, grava a da própria pessoa; a de outra, só o administrador. */
export const salvarPreferencias = (p: Preferencias, email: string | null = null) => rpc("app_notificacao_preferencia", { p_email: email, p_resumo: p.resumo, p_graves: p.graves, p_andamento: p.andamento, p_fazendas: p.fazendas });
export const enviarTeste = () => rpc("app_notificacao_teste");
export async function listPessoasNotificadas(): Promise<PessoaNotificada[]> {
  return ((await rpc("app_notificacao_equipe_rpc")) as Record<string, unknown>[] ?? []).map((r) => ({
    email: s(r["email"]), nome: s(r["nome"]), papel: s(r["papel"]), acesso: lista(r["fazendas"]), resumo: r["resumo"] !== false, graves: r["graves"] !== false, andamento: r["andamento"] !== false,
    fazendas: lista(r["pref_fazendas"]), aparelhos: Number(r["aparelhos"] ?? 0), ultimoEnvio: r["ultimo_envio"] ? s(r["ultimo_envio"]) : null,
  }));
}

export const useNotificacoes = () => useQuery({ queryKey: ["notificacoes"], queryFn: () => listNotificacoes(30), retry: false, staleTime: 60_000 });
/** Quantas a pessoa ainda não leu; vem no pulso, sem baixar a lista. */
export function useNaoLidas(): number {
  const { data } = usePulso();
  return Number(data?.notificacoes?.split("-")[1] ?? 0) || 0;
}

export const textoDe = (n: Pick<Notificacao, "tipo" | "corpo" | "dados">) => (n.tipo === "GRAVE" ? resumoAlertaPt(s(n.dados["descricao"]) || n.corpo) : n.corpo);
const diaDe = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Cuiaba" });

/** Uma linha da central: um aviso, ou os resumos do mesmo dia de várias fazendas juntos. */
export interface LinhaCentral { chave: string; tipo: TipoNotificacao; titulo: string; corpo: string; url: string; fazendas: string[]; quando: string; ids: number[]; lida: boolean }
export function montarCentral(ns: Notificacao[]): { dia: string; linhas: LinhaCentral[] }[] {
  const dias = new Map<string, LinhaCentral[]>(), resumos = new Map<string, Notificacao[]>();
  const por = (dia: string, l: LinhaCentral) => dias.set(dia, [...(dias.get(dia) ?? []), l]);
  for (const n of ns) {
    if (n.tipo === "RESUMO") { const k = `${diaDe(n.criadoEm)}|${s(n.dados["dia"])}`; resumos.set(k, [...(resumos.get(k) ?? []), n]); continue; }
    por(diaDe(n.criadoEm), { chave: String(n.id), tipo: n.tipo, titulo: n.titulo, corpo: textoDe(n), url: n.url, fazendas: n.fazenda ? [n.fazenda] : [], quando: n.criadoEm, ids: [n.id], lida: n.lida });
  }
  for (const [k, l] of resumos) {
    const [dia, ref] = k.split("|") as [string, string], um = l[0]!;
    if (l.length === 1) { por(dia, { chave: k, tipo: "RESUMO", titulo: um.titulo, corpo: um.corpo, url: um.url, fazendas: [um.fazenda], quando: um.criadoEm, ids: [um.id], lida: um.lida }); continue; }
    const ha = new Map<string, number>(); let trab = 0, motor = 0, graves = 0;
    for (const n of l) {
      for (const [op, v] of Object.entries((n.dados["ha"] ?? {}) as Record<string, number>)) ha.set(op, (ha.get(op) ?? 0) + Number(v));
      trab += Number(n.dados["trab_s"] ?? 0); motor += Number(n.dados["motor_s"] ?? 0); graves += Number(n.dados["graves"] ?? 0);
    }
    const ops = [...ha].sort((a, b) => b[1] - a[1]).map(([op, v]) => `${op} ${Math.round(v).toLocaleString("pt-BR")} ha`);
    por(dia, {
      chave: k, tipo: "RESUMO", titulo: `Resumo de ${ref.split("-").reverse().slice(0, 2).join("/")} · ${l.length} fazendas`,
      corpo: [ops.join(" · ") || "Sem operação em talhão", motor >= 3600 ? `utilização ${Math.round((100 * trab) / motor)}%` : "", graves ? `${graves} ${graves > 1 ? "alertas graves" : "alerta grave"}` : ""].filter(Boolean).join(" · "),
      url: `/resumo-diario?dia=${ref}`, fazendas: l.map((n) => n.fazenda).sort(), quando: um.criadoEm, ids: l.map((n) => n.id), lida: l.every((n) => n.lida),
    });
  }
  return [...dias].sort((a, b) => b[0].localeCompare(a[0])).map(([dia, linhas]) => ({ dia, linhas: linhas.sort((a, b) => b.quando.localeCompare(a.quando)) }));
}
