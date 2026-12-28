/** Quem abre o relatório diário por uma notificação quer o PDF: o toque deixa o pedido aqui e a tela do relatório atende assim que os dados chegam. */
const VALE_MS = 60_000;
let pedidoEm = 0;
export const EVENTO_PDF = "var:pdf-diario";
export function pedirPdfDiario() { pedidoEm = Date.now(); window.dispatchEvent(new Event(EVENTO_PDF)); }
/** Devolve se havia pedido e já o encerra: um toque gera um PDF só. */
export function atenderPdfDiario(): boolean { const vale = Date.now() - pedidoEm < VALE_MS; pedidoEm = 0; return vale; }
