import { useState, type RefObject } from "react";
import { abrirJanelaImpressao, escreverJanelaImpressao } from "@/lib/relatorio-html";

export type EscopoOpcao = { value: string; label: string };

/**
 * Imprime/salva em PDF o conteúdo de `el` (cabeçalho GMS + conteúdo sem filtros e botões).
 * Usa um iframe oculto, então não depende do layout do app nem de pop-ups.
 */
export function imprimirElemento(el: HTMLElement, titulo: string, escopo: string, janela: Window | null = null) {
  const clone = el.cloneNode(true) as HTMLElement;
  clone.querySelectorAll(".no-print, button, input, select").forEach((n) => n.remove());
  const estilos = [...document.querySelectorAll('link[rel="stylesheet"], style')]
    .map((n) => (n instanceof HTMLLinkElement ? `<link rel="stylesheet" href="${n.href}">` : n.outerHTML))
    .join("");
  const data = new Date().toLocaleString("pt-BR");
  const html = `<!doctype html><html><head><meta charset="utf-8"><base href="${location.origin}/"><title>${titulo} — ${escopo}</title>${estilos}
<style>
  @page { size: A4 landscape; margin: 10mm; }
  html, body { background: #F1F0E7 !important; color: #222222; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .pdf-head { display:flex; align-items:center; justify-content:space-between; border-bottom:3px solid #A0C64B; padding-bottom:6px; margin-bottom:10px; }
  .pdf-head img { height:34px; }
  .pdf-head .meta { text-align:right; font-size:11px; color:#3E5923; }
  .pdf-body { padding:0 !important; } .pdf-body > div { padding:0 !important; }
  table { width:100%; font-size:10px; } thead { display: table-header-group; } tr { break-inside: avoid; }
  svg { max-width:100%; height:auto; }
</style></head><body>
<div class="pdf-head"><img src="/gms-logo.png" alt="GMS Agronegócios"><div class="meta"><b>${titulo}</b><br>${escopo}<br>Gerado em ${data}</div></div>
<div class="pdf-body">${clone.outerHTML}</div></body></html>`;
  if (janela) { escreverJanelaImpressao(janela, html); return; }
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) { iframe.remove(); return; }
  doc.open(); doc.write(html); doc.close();
  setTimeout(() => {
    win.focus();
    win.print();
    setTimeout(() => iframe.remove(), 2000);
  }, 700);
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
}

export function ExportarPdf({ titulo, areaRef, opcoes, aplicar, descricaoAtual }: Props) {
  const [escopo, setEscopo] = useState("atual");
  const [busy, setBusy] = useState(false);

  function exportar() {
    const el = areaRef.current;
    if (!el) return;
    setBusy(true);
    const janela = abrirJanelaImpressao(); // no celular precisa abrir dentro do clique
    const restaura = escopo === "atual" ? () => {} : aplicar(escopo);
    const desc = escopo === "atual" ? descricaoAtual : escopo === "todos" ? "Completo (todas as fazendas)" : opcoes.find((o) => o.value === escopo)?.label ?? escopo;
    setTimeout(() => {
      imprimirElemento(areaRef.current ?? el, titulo, desc, janela);
      restaura();
      setBusy(false);
    }, 500);
  }

  return (
    <div className="no-print flex items-center gap-2 text-sm">
      <select value={escopo} onChange={(e) => setEscopo(e.target.value)} className="rounded border px-2 py-1" aria-label="Escopo do PDF">
        <option value="atual">PDF: seleção atual</option>
        <option value="todos">PDF: completo</option>
        {opcoes.map((o) => <option key={o.value} value={o.value}>PDF: {o.label}</option>)}
      </select>
      <button onClick={exportar} disabled={busy} className="rounded px-3 py-1" style={{ background: "#3E5923", color: "#F1F0E7" }}>
        {busy ? "Gerando…" : "Exportar PDF"}
      </button>
    </div>
  );
}
