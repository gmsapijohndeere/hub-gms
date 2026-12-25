import { useFiltros } from "@/lib/filtros";
import { useRef, useState, type RefObject } from "react";
import { abrirJanelaImpressao, escreverJanelaImpressao, imprimirHtml } from "@/lib/relatorio-html";
import { CSS_CABECALHO_GMS, cabecalhoGms, dataHoje, imprimirComNome, nomeArquivoPdf } from "@/lib/brand";

export type EscopoOpcao = { value: string; label: string };

/**
 * Imprime/salva em PDF o conteúdo de `el` (cabeçalho GMS + conteúdo sem filtros e botões).
 * Usa um iframe oculto, então não depende do layout do app nem de pop-ups.
 */
export function imprimirElemento(el: HTMLElement, titulo: string, escopo: string, janela: Window | null = null) {
  const clone = el.cloneNode(true) as HTMLElement;
  // o cabeçalho das tabelas é um botão de ordenar: vira texto; e a tabela sai inteira, sem a altura da tela
  clone.querySelectorAll("th button").forEach((b) => b.replaceWith(document.createTextNode(b.textContent ?? "")));
  clone.querySelectorAll<HTMLElement>("[style*='max-height']").forEach((d) => { d.style.maxHeight = "none"; d.style.overflow = "visible"; });
  clone.querySelectorAll("details").forEach((d) => d.setAttribute("open", ""));
  clone.querySelectorAll(".no-print, button, input, select").forEach((n) => n.remove());
  const estilos = [...document.querySelectorAll('link[rel="stylesheet"], style')]
    .map((n) => (n instanceof HTMLLinkElement ? `<link rel="stylesheet" href="${n.href}">` : n.outerHTML))
    .join("");
  const data = new Date().toLocaleString("pt-BR");
  const nome = nomeArquivoPdf(titulo, escopo, dataHoje());
  const html = `<!doctype html><html><head><meta charset="utf-8"><base href="${location.origin}/"><title>${nome}</title>${estilos}
<style>
  @page { size: A4 landscape; margin: 9mm 10mm; }
  html, body { background: #F1F0E7 !important; color: #222222; font-family: Gilroy, Montserrat, Poppins, 'Helvetica Neue', Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  ${CSS_CABECALHO_GMS}
  .gh { margin-bottom: 12px; }
  .pdf-body { padding:0 !important; } .pdf-body > div { padding:0 !important; }
  table { width:100%; font-size:10px; } thead { display: table-header-group; position: static !important; } td, th { padding: 3px 6px !important; } tr { break-inside: avoid; }
  svg { max-width:100%; height:auto; }
</style></head><body>
${cabecalhoGms({ titulo, sub: escopo, meta: [["Gerado em", data]] })}
<div class="pdf-body">${clone.outerHTML}</div></body></html>`;
  if (janela) { escreverJanelaImpressao(janela, html); return; }
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;left:-10000px;top:0;width:1047px;height:740px;border:0;visibility:hidden";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) { iframe.remove(); return; }
  doc.open(); doc.write(html); doc.close();
  setTimeout(() => imprimirComNome(win, nome, () => iframe.remove()), 700);
}

interface Props {
  titulo: string;
  areaRef: RefObject<HTMLElement | null>;
  /** Fazendas/máquinas disponíveis para exportar individualmente. */
  opcoes: EscopoOpcao[];
  /** Ajusta os filtros da tela para o escopo escolhido e devolve a função que restaura os filtros anteriores. */
  aplicar: (escopo: string) => () => void;
  /** Descrição do filtro atual (usada no PDF quando o escopo é "seleção atual"). */
  descricaoAtual: string;
  /** Relatório próprio (HTML + CSS) no lugar da cópia da tela. Chamado depois de aplicar o escopo, com os dados já atualizados. */
  gerar?: ((escopo: string) => { html: string; css: string; nome: string } | null) | undefined;
}

export function ExportarPdf({ titulo, areaRef, opcoes, aplicar, descricaoAtual, gerar }: Props) {
  const gerarRef = useRef(gerar);
  gerarRef.current = gerar;
  const { limitado, fazendas } = useFiltros();
  const [escopo, setEscopo] = useState("atual");
  const [busy, setBusy] = useState(false);

  function exportar() {
    const el = areaRef.current;
    if (!el) return;
    setBusy(true);
    const janela = abrirJanelaImpressao(); // no celular precisa abrir dentro do clique
    const restaura = escopo === "atual" ? () => {} : aplicar(escopo);
    const desc = escopo === "atual" ? descricaoAtual : escopo === "todos" ? `Completo (${limitado ? fazendas.map((x) => x.nome).join(", ") : "todas as fazendas"})` : opcoes.find((o) => o.value === escopo)?.label ?? escopo;
    setTimeout(() => {
      const proprio = gerarRef.current?.(desc);
      if (proprio) imprimirHtml(proprio.html, proprio.nome, proprio.css, janela);
      else imprimirElemento(areaRef.current ?? el, titulo, desc, janela);
      restaura();
      setBusy(false);
    }, 500);
  }

  return (
    <div className="no-print flex w-full min-w-0 items-center gap-2 text-sm sm:w-auto">
      <select value={escopo} onChange={(e) => setEscopo(e.target.value)} className="min-w-0 flex-1 rounded border px-2 py-1 sm:flex-none" aria-label="Escopo do PDF">
        <option value="atual">PDF: seleção atual</option>
        <option value="todos">PDF: completo</option>
        {opcoes.map((o) => <option key={o.value} value={o.value}>PDF: {o.label}</option>)}
      </select>
      <button onClick={exportar} disabled={busy} className="shrink-0 whitespace-nowrap rounded px-3 py-1" style={{ background: "#3E5923", color: "#F1F0E7" }}>
        {busy ? "Gerando…" : "Exportar PDF"}
      </button>
    </div>
  );
}
