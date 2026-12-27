/** Padrão visual GMS dos relatórios em PDF: cabeçalho, cores dos estados da John Deere, nome sugerido do arquivo e impressão. */

/** Cores dos estados de trabalho (as mesmas do Operations Center e da aba Utilização por estado). */
export const COR_JD = { trabalho: "#4FB233", transporte: "#7A7A7A", ocioso: "#EE8A2E" };

export const escHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** dd-mm-aaaa no fuso de Cuiabá. */
export const dataHoje = () => new Date().toLocaleDateString("pt-BR", { timeZone: "America/Cuiaba", day: "2-digit", month: "2-digit", year: "numeric" }).replace(/\//g, "-");

/**
 * Nome sugerido ao salvar o PDF: partes separadas por " - ", sem acentos nem caracteres que o sistema de arquivos recusa.
 * Ex.: nomeArquivoPdf("Relatório de Plantio Soja", "Safra 26/27", "18-12-2026") -> "Relatorio de Plantio Soja - Safra 26-27 - 18-12-2026"
 */
export function nomeArquivoPdf(...partes: (string | null | undefined)[]): string {
  return partes
    .filter((p): p is string => !!p && p.trim() !== "")
    .map((p) => p.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\\/:*?"<>|&#'’]+/g, "-").replace(/\s+/g, " ").replace(/[—–·]/g, "-").replace(/-{2,}/g, "-").replace(/(^[\s-]+|[\s-]+$)/g, ""))
    .filter(Boolean)
    .join(" - ")
    .slice(0, 150);
}

/** Cabeçalho padrão: logo colorido, divisor, título em verde GMS, subtítulo e dados à direita. */
export function cabecalhoGms(o: { titulo: string; sub?: string; meta?: [string, string][]; destaque?: string; /** desenho à direita do título, como o mapa da fazenda */ figura?: string }): string {
  const meta = (o.meta ?? []).map(([k, v]) => `<div class="gm"><span>${escHtml(k)}</span><b>${escHtml(v)}</b></div>`).join("");
  return `<header class="gh"><img src="/gms-logo.png" alt="GMS Agronegócios"><div class="gv"></div><div class="gt"><div class="gtt">${escHtml(o.titulo)}</div>${o.sub ? `<div class="gs">${escHtml(o.sub)}</div>` : ""}</div>${o.figura ? `<div class="gf">${o.figura}</div>` : ""}${o.destaque ? `<div class="gz">${escHtml(o.destaque)}</div>` : ""}${meta}</header>`;
}

export const CSS_CABECALHO_GMS = `
.gh { position:relative; display:flex; align-items:center; gap:12px; flex:none; }
.gh img { height:40px; width:auto; }
.gh .gv { width:1px; align-self:stretch; background:#D3D2C3; margin:0 6px; }
.gh .gt { flex:1; min-width:0; }
.gh .gtt { font-size:21px; font-weight:800; color:#3E5923; line-height:1.05; text-transform:uppercase; }
.gh .gs { font-size:12px; color:#444; margin-top:3px; }
.gh .gm { text-align:right; display:flex; flex-direction:column; font-size:9px; color:#777; margin-left:8px; }
.gh .gm b { font-size:13px; color:#222; }
.gh .gf { flex:none; line-height:0; margin-right:6px; }
.gh .gz { background:#A0C64B; color:#1d2b0e; border-radius:5px; padding:3px 12px; font-weight:800; font-size:12px; letter-spacing:.4px; }
`;

/** Pode ser chamada no clique ou depois de carregar as imagens; o Chrome usa o título da página principal como nome do PDF. */
export function imprimirComNome(win: Window, nome: string, limpar?: () => void) {
  const antes = document.title;
  document.title = nome;
  const volta = () => { document.title = antes; };
  win.addEventListener("afterprint", volta, { once: true });
  win.focus();
  win.print();
  setTimeout(() => { volta(); limpar?.(); }, 3000);
}
