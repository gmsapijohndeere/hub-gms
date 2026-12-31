import { toast } from "sonner";

declare const __PUBLICACAO__: string;
/** Identificador desta publicação (gravado na montagem). */
export const PUBLICACAO: string = typeof __PUBLICACAO__ === "string" ? __PUBLICACAO__ : "dev";

const CADA_MS = 5 * 60_000;
const MARCA = "var-atualizou-para";
export const REABRIR_TV = "var-reabrir-tv";

/** A pessoa está no meio de alguma coisa (digitando, ou com uma janela aberta)? */
export function ocupado(doc: Document = document): boolean {
  const a = doc.activeElement as HTMLElement | null;
  if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return true;
  return Boolean(doc.querySelector('[role="dialog"], [role="alertdialog"]'));
}

/** Só recarrega uma vez por publicação, para nunca ficar em volta. */
export function podeAtualizar(servidor: unknown, atual: string, jaTentada: string | null): servidor is string {
  return typeof servidor === "string" && servidor !== "" && atual !== "dev" && servidor !== atual && servidor !== jaTentada;
}

function recarregar(nova: string) {
  try {
    sessionStorage.setItem(MARCA, nova);
    if (document.querySelector("[data-painel-tv]")) sessionStorage.setItem(REABRIR_TV, "1");
  } catch { /* sem armazenamento: recarrega assim mesmo */ }
  window.location.reload();
}

/**
 * Atualiza a página sozinha quando sai versão nova, sem atrapalhar: na hora no painel TV; ao voltar
 * para o VAR, se não houver nada em andamento; senão na próxima troca de tela (ou no botão do aviso).
 */
export function vigiarVersao(aoTrocarDeTela: (f: () => void) => () => void): () => void {
  let nova: string | null = null, escondidoEm = 0, parado = false;
  async function conferir(voltando: boolean) {
    if (parado || document.visibilityState !== "visible") return;
    try {
      const r = await fetch("/api/versao", { cache: "no-store" });
      if (!r.ok) return;
      const { publicacao } = (await r.json()) as { publicacao?: unknown };
      let jaTentada: string | null = null;
      try { jaTentada = sessionStorage.getItem(MARCA); } catch { return; }
      if (parado || !podeAtualizar(publicacao, PUBLICACAO, jaTentada)) return;
      nova = publicacao;
      if (document.querySelector("[data-painel-tv]") || (voltando && !ocupado())) return recarregar(nova);
      toast("Saiu uma versão nova do VAR", { id: "versao-nova", duration: Infinity, action: { label: "Atualizar", onClick: () => recarregar(publicacao) } });
    } catch { /* sem sinal: tenta na próxima */ }
  }
  const aoMudarVisibilidade = () => {
    if (document.visibilityState === "hidden") { escondidoEm = Date.now(); return; }
    void conferir(escondidoEm > 0 && Date.now() - escondidoEm > 60_000);
  };
  const relogio = window.setInterval(() => void conferir(false), CADA_MS);
  document.addEventListener("visibilitychange", aoMudarVisibilidade);
  const soltar = aoTrocarDeTela(() => { if (nova && !ocupado()) recarregar(nova); });
  void conferir(true);
  return () => { parado = true; window.clearInterval(relogio); document.removeEventListener("visibilitychange", aoMudarVisibilidade); soltar(); };
}
