import { getSupabase } from "./supabase";
import type { Role } from "./types";

function sb() {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  return c;
}

export type SituacaoUsuario = "ATIVO" | "CONVITE_PENDENTE" | "SEM_CONVITE";
export interface Usuario {
  email: string; nome: string; papel: Role; ativo: boolean;
  convidadoEm: string | null; ultimoAcesso: string | null; situacao: SituacaoUsuario;
}

export const PAPEIS: Record<Role, { nome: string; desc: string }> = {
  admin: { nome: "Administrador", desc: "Vê tudo, edita cadastros e gerencia usuários." },
  editor: { nome: "Editor", desc: "Vê tudo e edita cadastros, planejamento e lançamentos." },
  leitor: { nome: "Leitor", desc: "Somente consulta." },
};

export async function listUsuarios(): Promise<Usuario[]> {
  const { data, error } = await sb().rpc("app_usuarios_rpc");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    email: String(r["email"] ?? ""), nome: String(r["nome"] ?? ""), papel: String(r["papel"]) as Role, ativo: Boolean(r["ativo"]),
    convidadoEm: r["convidado_em"] ? String(r["convidado_em"]) : null, ultimoAcesso: r["ultimo_acesso"] ? String(r["ultimo_acesso"]) : null,
    situacao: String(r["situacao"]) as SituacaoUsuario,
  }));
}

export async function salvarUsuario(email: string, nome: string, papel: Role, ativo: boolean): Promise<void> {
  const { error } = await sb().rpc("app_salvar_usuario", { p_email: email, p_nome: nome, p_papel: papel, p_ativo: ativo });
  if (error) throw new Error(error.message);
}

export type AcaoConvite = "convidar" | "reenviar" | "redefinir" | "link";
export interface ResultadoConvite { ok: boolean; modo: "convite" | "redefinicao" | "link"; link?: string }

/** Envia o convite por e-mail (a pessoa abre o link e cria a senha). Só administrador. */
export async function convidarUsuario(acao: AcaoConvite, email: string, nome = "", papel: Role = "leitor"): Promise<ResultadoConvite> {
  const { data, error } = await sb().functions.invoke("convidar-usuario", { body: { acao, email, nome, papel } });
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
