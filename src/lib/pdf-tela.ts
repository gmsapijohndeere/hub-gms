/**
 * Prepara a cópia de uma tela do VAR (cartões, gráficos e tabelas) para virar PDF no próprio aparelho:
 * troca as cores modernas do app por RGB e divide o conteúdo em folhas A4 deitadas, repetindo o cabeçalho das tabelas.
 */
const MODERNA = /okl(ab|ch)\(|color\(|color-mix\(|\blab\(|\blch\(/;
const CORES = ["color", "background-color", "border-top-color", "border-right-color", "border-bottom-color", "border-left-color", "text-decoration-color", "-webkit-text-stroke-color", "outline-color", "fill", "stroke"];

export function resolverCores(doc: Document) {
  const win = doc.defaultView, tela = doc.createElement("canvas"), ctx = tela.getContext("2d", { willReadFrequently: true });
  if (!win || !ctx) return;
  tela.width = tela.height = 1;
  const feitas = new Map<string, string>();
  const rgb = (c: string) => {
    let r = feitas.get(c);
    if (!r) { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = "rgba(0,0,0,0)"; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const [a, b, d, o] = ctx.getImageData(0, 0, 1, 1).data; r = `rgba(${a},${b},${d},${((o ?? 255) / 255).toFixed(3)})`; feitas.set(c, r); }
    return r;
  };
  const trocas: [HTMLElement | SVGElement, string, string][] = [];
  for (const el of doc.querySelectorAll<HTMLElement | SVGElement>("html, body, body *")) {
    const e = win.getComputedStyle(el), noSvg = !!el.closest("svg");
    for (const p of CORES) { const v = e.getPropertyValue(p); if (v && (MODERNA.test(v) || (noSvg && (p === "fill" || p === "stroke" || p === "color") && v !== "none"))) trocas.push([el, p, MODERNA.test(v) ? rgb(v) : v]); }
    for (const p of ["box-shadow", "background-image", "text-shadow"]) if (MODERNA.test(e.getPropertyValue(p))) trocas.push([el, p, "none"]);
    if (noSvg) for (const p of ["font-size", "font-family", "font-weight", "stroke-width", "stroke-dasharray"]) { const v = e.getPropertyValue(p); if (v && v !== "none") trocas.push([el, p, v]); }
  }
  for (const [el, p, v] of trocas) el.style.setProperty(p, v, "important");
}

/** Divide o conteúdo do corpo em folhas `.pgx`; linha de tabela, cartão e gráfico nunca são cortados ao meio. */
export function paginarTela(doc: Document) {
  const raiz = doc.body, blocos = [...raiz.children].filter((x) => !["STYLE", "SCRIPT", "LINK"].includes(x.tagName));
  // larguras das colunas fixadas antes de dividir: a tabela fica alinhada de uma folha para a outra
  for (const t of doc.querySelectorAll("table")) {
    const ths = [...t.querySelectorAll<HTMLElement>("thead th")], w = ths.map((h) => h.getBoundingClientRect().width), tot = w.reduce((a, b) => a + b, 0);
    if (tot > 0) { ths.forEach((h, i) => { h.style.width = `${((100 * w[i]!) / tot).toFixed(2)}%`; }); t.style.tableLayout = "fixed"; t.style.width = "100%"; }
  }
  let folha: HTMLElement, dentro: HTMLElement;
  const nova = () => { folha = doc.createElement("div"); folha.className = "pgx"; dentro = doc.createElement("div"); dentro.className = "pgx-c"; folha.append(dentro); raiz.append(folha); };
  const util = () => folha.clientHeight - 2 * parseFloat(getComputedStyle(folha).paddingTop);
  const cheia = () => dentro.scrollHeight > util() + 1;
  const casca = (el: Element) => {
    const c = el.cloneNode(false) as Element;
    if (el.tagName === "TABLE") for (const x of el.querySelectorAll(":scope > colgroup, :scope > thead")) c.append(x.cloneNode(true));
    return c;
  };
  /** cadeia de contêineres abertos, do mais externo para o mais interno: na folha nova ela é refeita */
  const cadeia: { de: Element; em: Element }[] = [];
  const abrir = () => { nova(); let pai: Element = dentro; for (const n of cadeia) { n.em = casca(n.de); pai.append(n.em); pai = n.em; } };
  const destino = () => cadeia[cadeia.length - 1]?.em ?? dentro;
  const inteiro = (el: Element) => ["TR", "SVG", "IMG", "THEAD", "LI", "P"].includes(el.tagName.toUpperCase()) || !el.children.length;
  let vazia = true;
  const por = (el: Element) => {
    destino().append(el);
    if (!cheia()) { vazia = false; return; }
    const maior = el.getBoundingClientRect().height > util(); // não cabe em folha nenhuma: tem de dividir
    el.remove();
    const divide = !inteiro(el) && (!!el.querySelector("table") || el.tagName === "TABLE" || el.tagName === "TBODY" || maior || vazia);
    if (divide) {
      const filhos = [...el.children].filter((c) => el.tagName !== "TABLE" || c.tagName === "TBODY" || c.tagName === "TFOOT");
      const n = { de: el, em: casca(el) };
      destino().append(n.em); cadeia.push(n);
      if (cheia()) { n.em.remove(); abrir(); vazia = true; }
      for (const f of filhos) por(f);
      cadeia.pop();
      return;
    }
    if (vazia) { destino().append(el); vazia = false; return; } // maior que uma folha e não dá para dividir
    abrir(); vazia = true; destino().append(el); vazia = false;
  };
  nova();
  for (const b of blocos) { b.remove(); por(b); }
  // casca que ficou só com o cabeçalho no pé da folha
  for (const t of raiz.querySelectorAll(".pgx table")) if (!t.querySelector("tbody tr, tfoot tr")) t.remove();
}
export const CSS_PGX = `.pgx { width:297mm; height:210mm; box-sizing:border-box; padding:9mm 10mm; background:#F1F0E7; overflow:hidden; } .pgx-c { width:100%; }`;
