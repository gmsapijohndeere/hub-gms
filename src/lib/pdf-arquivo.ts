/**
 * PDF como arquivo, gerado no próprio aparelho (celular, tablet, app instalado e computador).
 * A janela de impressão não serve: no app do iPhone ela não abre e, no Windows, a "Microsoft Print to PDF"
 * gira a folha deitada e pede o nome em branco. Então cada página do relatório é desenhada numa imagem e
 * juntada num PDF A4 paisagem, já com o nome do relatório.
 */

const PAGINAS = ".sp, .up, .pg, .pgA, .pgx";
const FUNDO = "#F1F0E7";
const LARGURA_PX = 1123; // 297 mm a 96 dpi
const FONTES = /fonts\.(googleapis|gstatic)\.com/;

const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

/** O CSS de impressão traz regras de página e de html/body que não valem dentro do app. */
const cssParaTela = (css: string) => css.replace(/@page[^{]*\{[^}]*\}/g, "").replace(/html, body \{[^}]*\}/g, "");

const comRepeticao = async <T>(fn: () => Promise<T>) => { try { return await fn(); } catch { await sleep(600); return fn(); } };
const msgErro = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

/** Como desenhar: `escalas` = nitidez a tentar, da maior para a menor; `cabeca` = estilos extras; `preparar` = ajuste do documento antes de desenhar. */
export interface OpcoesPdf { escalas?: number[]; cabeca?: string; preparar?: (doc: Document) => void }
export async function gerarPdfArquivo(corpo: string, css: string, nome: string, aoProgredir?: (feito: number, total: number) => void, op: OpcoesPdf = {}): Promise<File> {
  let etapa = "carregar bibliotecas";
  try {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([comRepeticao(() => import("html2canvas")), comRepeticao(() => import("jspdf"))]);
    // As páginas são desenhadas num iframe isolado, só com o CSS do relatório: o CSS do app usa cores
    // modernas (oklch) que a biblioteca de captura não entende.
    const quadro = document.createElement("iframe");
    quadro.style.cssText = `position:fixed;left:-20000px;top:0;width:${LARGURA_PX}px;height:900px;border:0`;
    document.body.appendChild(quadro);
    const doc = quadro.contentDocument;
    if (!doc) { quadro.remove(); throw new Error("sem iframe"); }
    doc.open();
    doc.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=${LARGURA_PX}"><base href="${location.origin}/">${op.cabeca ?? ""}<style>html{-webkit-text-size-adjust:100%;text-size-adjust:100%}html,body{margin:0;background:${FUNDO};font-family:Gilroy,Montserrat,Poppins,'Helvetica Neue',Arial,sans-serif;color:#222}${cssParaTela(css)}</style></head><body>${corpo}</body></html>`);
    doc.close();
    const raiz = doc.body;
    // a biblioteca mede a altura da letra com uma imagem no documento do app; o CSS do app deixa imagem em bloco e o texto saía mais baixo que a linha
    const medida = document.createElement("style");
    medida.textContent = 'body > div > img[width="1"][height="1"] { display: inline !important; }';
    document.head.appendChild(medida);
    try {
      // mesmas fontes da página (Google Fonts): se o iframe medir o texto com outra fonte, o desenho sai com palavras coladas
      etapa = "carregar fontes";
      const fontes = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].map((l) => l.href).filter((h) => FONTES.test(h));
      await Promise.all(fontes.map((href) => new Promise<void>((ok) => {
        const l = doc.createElement("link");
        l.rel = "stylesheet"; l.href = href;
        l.onload = l.onerror = () => ok();
        doc.head.appendChild(l);
        setTimeout(ok, 6000);
      })));
      if (fontes.length) {
        await Promise.race([Promise.all(["400", "500", "600", "700", "800"].map((w) => doc.fonts.load(`${w} 12px Montserrat`).catch(() => []))), sleep(4000)]);
      }
      if (op.cabeca) for (let k = 0; k < 80 && [...doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].some((l) => !l.sheet); k++) await sleep(100);
      etapa = "carregar imagens";
      // figura dentro de desenho SVG (máquinas da linha do tempo): só aparece no PDF se for embutida no próprio desenho
      const embutidas = new Map<string, Promise<string | null>>();
      const embutir = (u: string) => {
        if (!embutidas.has(u)) embutidas.set(u, fetch(u).then((r) => (r.ok ? r.blob() : Promise.reject(new Error("figura")))).then((b) => new Promise<string>((ok, falha) => { const l = new FileReader(); l.onload = () => ok(String(l.result)); l.onerror = falha; l.readAsDataURL(b); })).catch(() => null));
        return embutidas.get(u)!;
      };
      await Promise.all([...doc.querySelectorAll("svg image")].map(async (i) => {
        const h = i.getAttribute("href") ?? "";
        if (!h || h.startsWith("data:")) return;
        const d = await embutir(new URL(h, location.origin).href);
        if (d) i.setAttribute("href", d);
      }));
      const imgs = [...doc.images];
      await Promise.race([
        Promise.all(imgs.map((im) => (im.complete ? Promise.resolve() : new Promise<void>((ok) => { im.onload = im.onerror = () => ok(); })))),
        sleep(8000),
      ]);
      await Promise.all(imgs.map((im) => im.decode().catch(() => undefined)));
      void doc.body.offsetHeight; // força o layout para as fontes usadas começarem a carregar
      if (doc.fonts?.ready) await Promise.race([doc.fonts.ready, sleep(6000)]);
      await sleep(150);

      op.preparar?.(doc);
      let paginas = [...doc.querySelectorAll<HTMLElement>(PAGINAS)].filter((p) => !p.parentElement?.closest(PAGINAS));
      if (!paginas.length) paginas = [raiz];

      etapa = "montar o PDF";
      const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
      pdf.setProperties({ title: nome });
      const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight();
      // a biblioteca copia o documento inteiro a cada página: deixando as outras de fora, o relatório completo sai bem mais rápido
      const outras = new Set<Element>(paginas);
      for (let i = 0; i < paginas.length; i++) {
        aoProgredir?.(i, paginas.length);
        const el = paginas[i]!;
        etapa = `desenhar a página ${i + 1}`;
        // iPhone tem pouca memória para canvas: se falhar, tenta de novo em resolução menor
        let canvas: HTMLCanvasElement | null = null;
        let ultimoErro: unknown;
        for (const escala of op.escalas ?? [1.6, 1.2, 1]) {
          try {
            // o canvas nasce no iframe: assim as fontes usadas para desenhar são as mesmas usadas para medir o texto
            const base = doc.createElement("canvas");
            const caixa = el.getBoundingClientRect();
            base.width = Math.floor(caixa.width * escala); base.height = Math.floor(caixa.height * escala);
            canvas = await html2canvas(el, { canvas: base, scale: escala, backgroundColor: FUNDO, useCORS: true, logging: false, windowWidth: LARGURA_PX, ignoreElements: (x) => x !== el && outras.has(x) });
            if (canvas.width > 0 && canvas.height > 0) break;
            canvas = null;
          } catch (e) { ultimoErro = e; canvas = null; }
          await sleep(200);
        }
        if (!canvas) throw ultimoErro ?? new Error("página vazia");
        etapa = `gravar a página ${i + 1}`;
        // se o conteúdo for mais comprido que uma página, fatia na proporção da folha
        const fatiaH = Math.round((canvas.width * H) / W);
        const n = Math.max(1, Math.ceil(canvas.height / fatiaH - 0.02));
        for (let k = 0; k < n; k++) {
          const alt = Math.min(fatiaH, canvas.height - k * fatiaH);
          const parte = document.createElement("canvas");
          parte.width = canvas.width; parte.height = alt;
          const ctx = parte.getContext("2d");
          if (!ctx) throw new Error("sem suporte a canvas");
          ctx.fillStyle = FUNDO; ctx.fillRect(0, 0, parte.width, parte.height);
          ctx.drawImage(canvas, 0, k * fatiaH, canvas.width, alt, 0, 0, canvas.width, alt);
          if (i > 0 || k > 0) pdf.addPage("a4", "landscape");
          pdf.setFillColor(241, 240, 231); pdf.rect(0, 0, W, H, "F");
          const ratio = Math.min(W / canvas.width, H / alt);
          const w = canvas.width * ratio, h = alt * ratio;
          pdf.addImage(parte.toDataURL("image/jpeg", 0.9), "JPEG", (W - w) / 2, 0, w, h, undefined, "FAST");
          parte.width = parte.height = 0;
        }
        canvas.width = canvas.height = 0;
      }
      aoProgredir?.(paginas.length, paginas.length);
      etapa = "criar o arquivo";
      return new File([pdf.output("blob")], `${nome}.pdf`, { type: "application/pdf" });
    } finally {
      quadro.remove();
      medida.remove();
    }
  } catch (e) {
    throw new Error(`Falhou ao ${etapa} (${msgErro(e)})`);
  }
}

/** Painel simples por cima do app: gerando → pronto (compartilhar/salvar) ou erro. */
type JanelaSalvar = Window & { showSaveFilePicker?: (o: unknown) => Promise<{ createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }> }> };
export function painelPdf(titulo: string, versaoImpressao: () => void, tentarDeNovo: () => void = () => {}, movel = true) {
  const fundo = document.createElement("div");
  fundo.style.cssText = "position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:20px;font-family:system-ui,sans-serif";
  const caixa = document.createElement("div");
  caixa.style.cssText = "background:#F1F0E7;color:#222;border-radius:16px;padding:22px;width:100%;max-width:380px;box-shadow:0 10px 40px rgba(0,0,0,.35)";
  fundo.appendChild(caixa);
  document.body.appendChild(fundo);
  let url: string | null = null;
  // no computador o PDF pode ter ficado aberto noutra aba: o endereço dele só é liberado mais tarde
  const fechar = () => { if (url) { const u = url; setTimeout(() => URL.revokeObjectURL(u), movel ? 0 : 600_000); } fundo.remove(); };
  const botao = (rotulo: string, principal: boolean, acao: () => void) => {
    const b = document.createElement("button");
    b.textContent = rotulo;
    b.style.cssText = `display:block;width:100%;margin-top:10px;padding:14px;border-radius:12px;border:${principal ? "0" : "1px solid #cfcdbd"};font:600 16px system-ui,sans-serif;background:${principal ? "#3E5923" : "#fff"};color:${principal ? "#F1F0E7" : "#222"}`;
    b.onclick = acao;
    return b;
  };
  const montar = (t: string, texto: string, ...botoes: HTMLElement[]) => {
    caixa.innerHTML = "";
    const h = document.createElement("div"); h.textContent = t; h.style.cssText = "font:800 18px system-ui,sans-serif;color:#3E5923";
    const p = document.createElement("div"); p.textContent = texto; p.style.cssText = "font-size:14px;margin-top:6px;color:#444;word-break:break-word";
    caixa.append(h, p, ...botoes);
  };
  montar("Gerando o PDF…", titulo);
  return {
    progresso: (feito: number, total: number) => montar("Gerando o PDF…", `${titulo} · página ${Math.min(feito + 1, total)} de ${total}`),
    pronto: (arq: File) => {
      url = URL.createObjectURL(arq);
      const baixar = () => { const a = document.createElement("a"); a.href = url!; a.download = arq.name; document.body.appendChild(a); a.click(); a.remove(); };
      const compartilhar = async () => {
        try {
          if (navigator.canShare?.({ files: [arq] })) await navigator.share({ files: [arq], title: arq.name });
          else baixar();
        } catch (e) { if ((e as Error).name !== "AbortError") baixar(); }
      };
      if (!movel) {
        baixar(); // já com o nome do relatório; se o navegador estiver configurado para perguntar, ele sugere o mesmo nome
        const escolher = async () => {
          try {
            const alvo = await (window as JanelaSalvar).showSaveFilePicker!({ suggestedName: arq.name, types: [{ description: "PDF", accept: { "application/pdf": [".pdf"] } }] });
            const w = await alvo.createWritable(); await w.write(arq); await w.close(); fechar();
          } catch (e) { if ((e as Error).name !== "AbortError") baixar(); }
        };
        const temEscolha = !!(window as JanelaSalvar).showSaveFilePicker;
        montar("PDF pronto", `${arq.name} foi para a pasta de downloads.`,
          temEscolha ? botao("Salvar em outra pasta", true, () => void escolher()) : botao("Baixar de novo", true, baixar),
          botao("Abrir para ver ou imprimir", false, () => { window.open(url!, "_blank"); }),
          botao("Fechar", false, fechar));
        return;
      }
      montar("PDF pronto", arq.name,
        botao("Compartilhar / salvar em Arquivos", true, () => void compartilhar()),
        botao("Baixar", false, baixar),
        botao("Fechar", false, fechar));
    },
    erro: (msg: string) => montar("Não consegui gerar o PDF", msg,
      botao("Tentar de novo", true, () => { fechar(); tentarDeNovo(); }),
      botao("Abrir pré-visualização", false, () => { fechar(); versaoImpressao(); }),
      botao("Fechar", false, fechar)),
  };
}
