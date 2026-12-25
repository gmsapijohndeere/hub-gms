import { getSupabase } from "./supabase";
import type { Role } from "./types";

function sb() {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  return c;
}

export type SituacaoUsuario = "ATIVO" | "CONVITE_PENDENTE" | "SEM_CONVITE";
export interface Usuario {
  email: string; nome: string; papel: Role; ativo: boolean; /** fazendas que a pessoa vê; nulo = todas */ fazendas: string[] | null;
  convidadoEm: string | null; ultimoAcesso: string | null; situacao: SituacaoUsuario;
}

export const PAPEIS: Record<Role, { nome: string; desc: string }> = {
  admin: { nome: "Administrador", desc: "Vê tudo, edita cadastros e gerencia usuários." },
  editor: { nome: "Editor", desc: "Vê tudo e edita cadastros, planejamento e lançamentos." },
  leitor: { nome: "Leitor", desc: "Só consulta. Escolha as fazendas que a pessoa pode ver." },
};

export async function listUsuarios(): Promise<Usuario[]> {
  const { data, error } = await sb().rpc("app_usuarios_acesso_rpc");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    email: String(r["email"] ?? ""), nome: String(r["nome"] ?? ""), papel: String(r["papel"]) as Role, ativo: Boolean(r["ativo"]), fazendas: Array.isArray(r["fazendas"]) ? (r["fazendas"] as string[]) : null,
    convidadoEm: r["convidado_em"] ? String(r["convidado_em"]) : null, ultimoAcesso: r["ultimo_acesso"] ? String(r["ultimo_acesso"]) : null,
    situacao: String(r["situacao"]) as SituacaoUsuario,
  }));
}

/** Grava papel e fazendas. Só o leitor pode ficar limitado; administrador e editor veem todas. */
export async function salvarUsuario(email: string, nome: string, papel: Role, ativo: boolean, fazendas: string[] | null): Promise<void> {
  const { error } = await sb().rpc("app_salvar_acesso", { p_email: email, p_nome: nome, p_papel: papel, p_ativo: ativo, p_fazendas: papel === "leitor" ? fazendas : null });
  if (error) throw new Error(error.message);
}

export type AcaoConvite = "convidar" | "reenviar" | "redefinir" | "link";
export interface ResultadoConvite { ok: boolean; modo: "convite" | "redefinicao" | "link"; link?: string }

/** Cadastra a pessoa já com as fazendas dela e só depois envia o convite: o acesso nunca nasce mais aberto do que o escolhido. */
export async function cadastrarEConvidar(email: string, nome: string, papel: Role, fazendas: string[] | null): Promise<ResultadoConvite> {
  await salvarUsuario(email, nome, papel, true, fazendas);
  return convidarUsuario("reenviar", email, nome);
}

/** Envia o convite por e-mail (a pessoa abre o link e cria a senha). Só administrador; a pessoa já precisa estar cadastrada. */
export async function convidarUsuario(acao: Exclude<AcaoConvite, "convidar">, email: string, nome = ""): Promise<ResultadoConvite> {
  const { data, error } = await sb().functions.invoke("convidar-usuario", { body: { acao, email, nome } });
  if (error) {
    // a função devolve { erro } com status 4xx; o texto vem no corpo da resposta
    let msg = error.message;
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      try { const j = (await ctx.json()) as { erro?: string }; if (j.erro) msg = j.erro; } catch { /* mantém a mensagem padrão */ }
    }
    throw new Error(msg);
  }
  const r = data as { erro?: string } & Partial<ResultadoConvite>;
  if (r?.erro) throw new Error(r.erro);
  return r as ResultadoConvite;
}
