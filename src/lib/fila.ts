/**
 * Fila das consultas ao banco. O plano do Supabase tem pouco processamento: vinte consultas juntas ao abrir uma tela
 * faziam cada uma passar de 1 para mais de 8 segundos, estourar o limite e tirar o VAR do ar (29/12/2026).
 * Em fila, poucas por vez, a tela inteira chega antes e nada é cancelado.
 */
export function criarFila(maximo: number) {
  let rodando = 0;
  const espera: (() => void)[] = [];
  const proxima = () => { if (rodando < maximo) { const f = espera.shift(); if (f) { rodando++; f(); } } };
  return async function naFila<T>(tarefa: () => Promise<T>, sinal?: AbortSignal | null): Promise<T> {
    await new Promise<void>((ok, falha) => {
      const entrar = () => { sinal?.removeEventListener("abort", desistir); ok(); };
      const desistir = () => { const i = espera.indexOf(entrar); if (i >= 0) { espera.splice(i, 1); falha(sinal?.reason ?? new DOMException("Aborted", "AbortError")); } };
      if (sinal?.aborted) { falha(sinal.reason); return; }
      sinal?.addEventListener("abort", desistir, { once: true });
      espera.push(entrar); proxima();
    });
    try { return await tarefa(); } finally { rodando--; proxima(); }
  };
}
/** Só as leituras de dados esperam na fila: entrada, conferência do acesso e gravações passam direto. */
export const esperaNaFila = (url: string) => url.includes("/rest/v1/") && !/\/rpc\/app_(meu_acesso|salvar|definir|arquivar|lancamento_salvar|push|notificacao_(ler|lida))/.test(url);
/** Espera antes de repetir uma consulta que falhou: dá tempo de o banco respirar e não repete todas no mesmo instante. */
export const esperaRepetir = (n: number, sorte = Math.random()) => Math.min(20_000, 3_000 * 2 ** n) + Math.round(sorte * 2_000);
