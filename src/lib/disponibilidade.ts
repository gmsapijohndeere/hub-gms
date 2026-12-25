/**
 * Diferencia "o banco está fora do ar" de "o usuário errou". Quando a cota do Supabase estoura ele responde 402 em tudo;
 * nas quedas, 5xx; sem internet, nem responde. Em nenhum desses casos a senha está errada ou a sessão deve ser encerrada.
 */
export interface ErroServico { status?: number | null | undefined; code?: string | null | undefined; name?: string | undefined; message?: string | undefined }

const SEM_REDE = /failed to fetch|networkerror|network request failed|load failed|fetch failed|timed? ?out|err_(internet|network|connection)/i;

/** O serviço falhou (cota estourada, erro do servidor ou sem rede), e não a pessoa. */
export function servicoIndisponivel(e: ErroServico | null | undefined): boolean {
  if (!e) return false;
  // nomes usados pelo cliente do Supabase para falha de rede/servidor e para resposta que não dá para ler
  if (e.name === "AuthRetryableFetchError" || e.name === "AuthUnknownError") return true;
  const st = e.status;
  if (st != null && st > 0) return st === 402 || st >= 500;
  return st === 0 || SEM_REDE.test(e.message ?? "");
}

export const MSG_CREDENCIAL = "E-mail ou senha inválidos.";
export const MSG_FORA_DO_AR = "O banco de dados do Hub está temporariamente indisponível. Sua senha não está errada; tente de novo mais tarde.";
export const MSG_MUITAS_TENTATIVAS = "Muitas tentativas seguidas. Espere alguns minutos e tente de novo.";
export const MSG_CONVITE = "Este e-mail ainda não foi confirmado. Abra o convite que chegou na sua caixa de entrada.";

/** Texto mostrado na tela de entrada para cada tipo de erro. */
export function mensagemLogin(e: ErroServico | null | undefined): string | null {
  if (!e) return null;
  if (servicoIndisponivel(e)) return MSG_FORA_DO_AR;
  if (e.status === 429) return MSG_MUITAS_TENTATIVAS;
  if (e.code === "email_not_confirmed") return MSG_CONVITE;
  return MSG_CREDENCIAL;
}

/** Lançado quando não dá para saber o papel do usuário porque o banco não respondeu (a sessão continua valendo). */
export class HubIndisponivelError extends Error {
  constructor(message = "banco de dados indisponível") { super(message); this.name = "HubIndisponivelError"; }
}

/**
 * O cliente do Supabase apaga a sessão guardada quando a renovação do acesso responde 402, porque só entende 5xx como queda.
 * Usado no fetch do cliente: nas rotas de acesso (/auth/v1/), 402 vira 503 e a pessoa não precisa entrar de novo quando o banco volta.
 */
export function respostaDeAcesso(url: string, res: Response): Response {
  if (res.status !== 402 || !url.includes("/auth/v1/")) return res;
  return new Response(res.body, { status: 503, statusText: "Service Unavailable", headers: res.headers });
}

/** Há uma sessão guardada neste navegador? (o cliente do Supabase grava em sb-<projeto>-auth-token) */
export function temSessaoGuardada(armazem: Pick<Storage, "length" | "key"> | null = typeof window === "undefined" ? null : window.localStorage): boolean {
  if (!armazem) return false;
  try {
    for (let i = 0; i < armazem.length; i++) if (/^sb-.+-auth-token$/.test(armazem.key(i) ?? "")) return true;
  } catch { /* navegador sem armazenamento */ }
  return false;
}
