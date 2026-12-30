/**
 * Desenho rápido das páginas do PDF: o próprio navegador pinta a página (o HTML vai dentro de uma imagem SVG),
 * em vez de uma biblioteca refazer o desenho peça por peça. No celular isso é de 10 a 20 vezes mais rápido.
 * Dentro dessa imagem nada é buscado na rede: fontes, figuras e estilos vão embutidos. Se o navegador não
 * aceitar (ou a página sair sem as figuras), quem chama volta para o desenho antigo, que é mais lento e seguro.
 */

const FONTES = /fonts\.(googleapis|gstatic)\.com/;
const XHTML = "http://www.w3.org/1999/xhtml";

const guardados = new Map<string, Promise<string | null>>();
/** Endereço → conteúdo embutido (data:), guardado enquanto o VAR estiver aberto. */
export function embutir(url: string): Promise<string | null> {
  let p = guardados.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error("figura"))))
      .then((b) => new Promise<string>((ok, falha) => { const l = new FileReader(); l.onload = () => ok(String(l.result)); l.onerror = () => falha(l.error); l.readAsDataURL(b); }))
      .catch(() => { guardados.delete(url); return null; });
    guardados.set(url, p);
  }
  return p;
}

/** "U+0000-00FF, U+0131, U+2000-206F" → o texto usa algum caractere dessas faixas? */
function faixaUsada(faixas: string, usados: Set<number>): boolean {
  for (const f of faixas.split(",")) {
    const m = /U\+([0-9A-Fa-f?]+)(?:-([0-9A-Fa-f]+))?/.exec(f);
    if (!m) continue;
    const de = parseInt(m[1]!.replace(/\?/g, "0"), 16), ate = m[2] ? parseInt(m[2], 16) : parseInt(m[1]!.replace(/\?/g, "F"), 16);
    for (const c of usados) if (c >= de && c <= ate) return true;
  }
  return false;
}

const cssFontes = new Map<string, Promise<string | null>>();
/**
 * As fontes da página (Google Fonts) com o arquivo embutido, só as faixas de caracteres que o relatório usa.
 * "" = a página não usa fonte da rede; null = não deu para buscar (o desenho rápido não é usado).
 */
async function fontesEmbutidas(principal: Document, usados: Set<number>): Promise<string | null> {
  const hrefs = [...principal.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].map((l) => l.href).filter((h) => FONTES.test(h));
  let saida = "";
  for (const href of hrefs) {
    let p = cssFontes.get(href);
    if (!p) { p = fetch(href).then((r) => (r.ok ? r.text() : null)).catch(() => null); cssFontes.set(href, p); }
    const css = await p;
    if (css == null) { cssFontes.delete(href); return null; }
    for (const bloco of css.match(/@font-face\s*\{[^}]*\}/g) ?? []) {
      const faixa = /unicode-range\s*:\s*([^;}]+)/.exec(bloco)?.[1];
      if (faixa && !faixaUsada(faixa, usados)) continue;
      const url = /url\(\s*["']?([^"')]+)["']?\s*\)/.exec(bloco)?.[1];
      if (!url) continue;
      const dado = await embutir(new URL(url, href).href);
      if (!dado) return null;
      // "swap" faria a página ser pintada com a fonte de reserva antes de a fonte embutida ficar pronta
      saida += bloco.replace(/url\(\s*["']?[^"')]+["']?\s*\)/, `url("${dado}")`).replace(/font-display\s*:\s*[^;}]+;?/g, "").replace(/\}\s*$/, "font-display:block;}");
    }
  }
  return saida;
}

/** Todo o CSS que vale no documento do relatório, em texto. Folhas de outro site (as fontes) ficam de fora: elas entram embutidas. */
function cssDoDocumento(doc: Document): string {
  let css = "";
  for (const folha of [...doc.styleSheets]) {
    try { for (const r of [...folha.cssRules]) css += r.cssText; } catch { /* folha de outro site */ }
  }
  return css;
}

const carregar = (src: string) => new Promise<HTMLImageElement>((ok, falha) => {
  const im = new Image();
  im.onload = () => ok(im);
  im.onerror = () => falha(new Error("o navegador não abriu a página como imagem"));
  im.src = src;
});
const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

const fontesConferidas = new Map<string, Promise<boolean>>();
/**
 * A fonte embutida vale mesmo dentro da imagem? Escreve uma frase na imagem SVG e compara a largura com a da mesma
 * frase na página (onde a fonte já está em uso). Sem isso, o navegador poderia pintar o relatório com outra fonte
 * e ninguém perceberia. Confere uma vez por conjunto de fontes.
 */
function fontesValem(fontes: string, principal: Document): Promise<boolean> {
  let p = fontesConferidas.get(fontes);
  if (!p) {
    p = (async () => {
      const familia = /font-family\s*:\s*["']?([^"';}]+)["']?/.exec(fontes)?.[1]?.trim();
      if (!familia) return true;
      const frase = "Relatório 0123456789 hectares", px = 40, fonte = `400 ${px}px "${familia}"`;
      if (!principal.fonts?.check(fonte)) await Promise.race([principal.fonts?.load(fonte, frase).catch(() => []), sleep(2500)]);
      if (!principal.fonts?.check(fonte)) return false;
      const tela = principal.createElement("canvas");
      tela.width = 1100; tela.height = 80;
      const ctx = tela.getContext("2d", { willReadFrequently: true });
      if (!ctx) return false;
      ctx.font = fonte;
      const esperada = ctx.measureText(frase).width;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${tela.width}" height="${tela.height}"><foreignObject x="0" y="0" width="${tela.width}" height="${tela.height}"><div xmlns="${XHTML}" style="font:400 ${px}px '${familia}', monospace;white-space:nowrap;color:#000;line-height:${tela.height}px;padding-left:20px"><style>${fontes.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</style>${frase}</div></foreignObject></svg>`;
      const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      for (let tentativa = 0; tentativa < 5; tentativa++) {
        if (tentativa) await sleep(40 * 2 ** tentativa);
        const im = await carregar(src);
        ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, tela.width, tela.height);
        ctx.drawImage(im, 0, 0);
        const d = ctx.getImageData(0, 0, tela.width, tela.height).data;
        let de = -1, ate = -1;
        for (let x = 0; x < tela.width; x++) for (let y = 0; y < tela.height; y += 2) if (d[(y * tela.width + x) * 4]! < 110) { if (de < 0) de = x; ate = x; break; }
        if (de >= 0 && Math.abs(ate - de - esperada) <= esperada * 0.04 + 4) return true;
      }
      return false;
    })().catch(() => false);
    fontesConferidas.set(fontes, p);
  }
  return p;
}

export interface Rapido {
  /** Desenha uma página na nitidez pedida. Lança erro quando o navegador não desenhou direito. */
  desenhar: (el: HTMLElement, escala: number, fundo: string) => Promise<HTMLCanvasElement>;
}

/** Há tinta (algo diferente do fundo) no retângulo? Serve para saber se as figuras da página foram mesmo pintadas. */
function temTinta(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): boolean {
  const d = ctx.getImageData(Math.max(0, Math.floor(x)), Math.max(0, Math.floor(y)), Math.max(1, Math.floor(w)), Math.max(1, Math.floor(h))).data;
  let min = 255, max = 0;
  for (let i = 0; i < d.length; i += 16) { // um ponto a cada quatro
    const v = (d[i]! + d[i + 1]! + d[i + 2]!) / 3;
    if (v < min) min = v;
    if (v > max) max = v;
    if (max - min > 40) return true;
  }
  return false;
}

/**
 * Prepara o documento do relatório (o iframe isolado) para o desenho rápido: embute as figuras e as fontes.
 * Devolve null quando não dá para garantir o mesmo resultado (sem as fontes, por exemplo).
 */
export async function prepararRapido(doc: Document, principal: Document): Promise<Rapido | null> {
  const win = doc.defaultView;
  if (!win || typeof XMLSerializer === "undefined") return null;
  // figuras da página: dentro da imagem SVG só vale o que estiver embutido
  const figuras = [...doc.querySelectorAll<HTMLImageElement>("img")].filter((i) => i.getAttribute("src") && !i.src.startsWith("data:"));
  const feitas = await Promise.all(figuras.map(async (i) => {
    const d = await embutir(i.src);
    if (!d) return false;
    await new Promise<void>((ok) => { i.onload = i.onerror = () => ok(); i.src = d; setTimeout(ok, 3000); });
    return true;
  }));
  if (feitas.includes(false)) return null;
  if ([...doc.querySelectorAll("svg image")].some((i) => { const h = i.getAttribute("href") ?? i.getAttribute("xlink:href") ?? ""; return h !== "" && !h.startsWith("data:"); })) return null;
  if (doc.querySelector("canvas, video, iframe")) return null;

  const usados = new Set<number>();
  for (const ch of doc.body.textContent ?? "") usados.add(ch.codePointAt(0)!);
  const fontes = await fontesEmbutidas(principal, usados);
  if (fontes == null) return null;
  if (fontes && !(await fontesValem(fontes, principal))) return null;
  const css = fontes + cssDoDocumento(doc);
  if (/url\(\s*["']?(?!data:|#)[^)]*\)/.test(css.replace(/@font-face\s*\{[^}]*\}/g, ""))) return null; // figura de fundo vinda da rede: não apareceria

  const serial = new XMLSerializer();
  const casca = (de: Element) => {
    const c = doc.createElementNS(XHTML, de.localName);
    for (const a of ["class", "style", "lang", "dir"]) { const v = de.getAttribute(a); if (v) c.setAttribute(a, v); }
    return c;
  };

  return {
    async desenhar(el, escala, fundo) {
      const caixa = el.getBoundingClientRect(), W = Math.ceil(caixa.width), H = Math.ceil(caixa.height);
      if (!(W > 0 && H > 0)) throw new Error("página vazia");
      // a página sozinha, dentro das mesmas "cascas" (html, body e contêineres) para o CSS valer igual
      let no: Element = el.cloneNode(true) as Element;
      for (let p = el.parentElement; p && p !== doc.body; p = p.parentElement) {
        const c = casca(p);
        (c as HTMLElement).style.cssText += ";display:block;position:static;margin:0;padding:0;border:0;width:auto;height:auto;min-height:0;max-height:none;transform:none;overflow:visible";
        c.append(no); no = c;
      }
      const corpo = casca(doc.body);
      (corpo as HTMLElement).style.cssText += `;margin:0;padding:0;width:${W}px;height:${H}px;overflow:hidden`;
      const estilo = doc.createElementNS(XHTML, "style");
      estilo.textContent = css;
      corpo.append(estilo, no);
      const raiz = casca(doc.documentElement);
      (raiz as HTMLElement).style.cssText += `;display:block;margin:0;padding:0;width:${W}px;height:${H}px;overflow:hidden`;
      raiz.append(corpo);
      // eslint-disable-next-line no-control-regex
      const xml = serial.serializeToString(raiz).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(W * escala)}" height="${Math.round(H * escala)}" viewBox="0 0 ${W} ${H}"><foreignObject x="0" y="0" width="${W}" height="${H}">${xml}</foreignObject></svg>`;
      const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

      const tela = principal.createElement("canvas");
      tela.width = Math.round(W * escala); tela.height = Math.round(H * escala);
      const ctx = tela.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("sem suporte a canvas");
      // figuras grandes o bastante para conferir se foram pintadas (o Safari às vezes pinta a página sem elas na primeira vez)
      const conferir = [...el.querySelectorAll<Element>("img, svg image")].map((i) => i.getBoundingClientRect()).filter((r) => r.width >= 16 && r.height >= 16 && r.bottom <= caixa.bottom + 1 && r.right <= caixa.right + 1).slice(0, 3);
      for (let tentativa = 0; ; tentativa++) {
        const im = await carregar(src);
        if (im.decode) await im.decode().catch(() => undefined);
        ctx.fillStyle = fundo; ctx.fillRect(0, 0, tela.width, tela.height);
        ctx.drawImage(im, 0, 0, tela.width, tela.height);
        // lança erro se o navegador não deixar ler o desenho (aí não serviria para o PDF)
        const completo = conferir.every((r) => temTinta(ctx, (r.left - caixa.left) * escala, (r.top - caixa.top) * escala, r.width * escala, r.height * escala));
        if (completo && temTinta(ctx, 0, 0, tela.width, tela.height)) return tela;
        if (tentativa >= 3) { tela.width = tela.height = 0; throw new Error("a página saiu incompleta"); }
        await sleep(120 * (tentativa + 1));
      }
    },
  };
}
