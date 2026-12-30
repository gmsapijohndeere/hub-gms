const CHAVE_MODO = "var-gms:pdf";
/**
 * Como as folhas são desenhadas: "rapido" (o próprio navegador pinta a página) ou "reserva" (biblioteca, o jeito antigo).
 * No iPhone/iPad e no Safari o rápido ainda não foi conferido em aparelho de verdade: ficam no jeito antigo até alguém
 * abrir o VAR com ?pdf=rapido para testar (e ?pdf=reserva ou ?pdf=auto para voltar).
 */
export function modoDesenho(): "rapido" | "reserva" {
  let pedido: string | null = null;
  try { pedido = localStorage.getItem(CHAVE_MODO); } catch { /* sem armazenamento */ }
  if (pedido === "rapido" || pedido === "reserva") return pedido;
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const webkit = /AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg\/|OPR\/|Android/.test(ua);
  return webkit ? "reserva" : "rapido";
}
export type EscolhaPdf = "auto" | "rapido" | "reserva";
/** O que este aparelho escolheu (tela Sistema ou ?pdf= no endereço). */
export function escolhaPdf(): EscolhaPdf {
  try { const v = localStorage.getItem(CHAVE_MODO); return v === "rapido" || v === "reserva" ? v : "auto"; } catch { return "auto"; }
}
export function definirEscolhaPdf(v: EscolhaPdf) {
  try { if (v === "auto") localStorage.removeItem(CHAVE_MODO); else localStorage.setItem(CHAVE_MODO, v); } catch { /* sem armazenamento */ }
}
/** Lê ?pdf=rapido|reserva|auto do endereço (uma vez, na abertura do VAR) e guarda a escolha neste aparelho. */
export function capturarModoPdf() {
  try {
    const v = new URLSearchParams(location.search).get("pdf");
    if (v === "rapido" || v === "reserva") localStorage.setItem(CHAVE_MODO, v);
    else if (v === "auto") localStorage.removeItem(CHAVE_MODO);
  } catch { /* sem armazenamento */ }
}
// lido já na carga do VAR, antes de o endereço ser arrumado pela navegação
if (typeof window !== "undefined") capturarModoPdf();
