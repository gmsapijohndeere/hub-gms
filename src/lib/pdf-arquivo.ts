/**
 * PDF como arquivo, gerado no próprio aparelho (celular/tablet e app instalado na tela de início).
 * O botão de imprimir do iOS não funciona no app instalado, então cada página do relatório é
 * desenhada numa imagem e juntada num PDF A4 paisagem, entregue pelo menu de compartilhar/salvar.
 */

const PAGINAS = ".sp, .up, .pg, .pgA";
const FUNDO = "#F1F0E7";
const LARGURA_PX = 1123; // 297 mm a 96 dpi

const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

/** O CSS de impressão traz regras de página e de html/body que não valem dentro do app. */
const cssParaTela = (css: string) => css.replace(/@page[^{]*\{[^}]*\}/g, "").replace(/html, body \{[^}]*\}/g, "");

export async function gerarPdfArquivo(corpo: string, css: string, nome: string, aoProgredir?: (feito: number, total: number) => void): Promise<File> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  const raiz = document.createElement("div");
  raiz.style.cssText = `position:fixed;left:-20000px;top:0;width:${LARGURA_PX}px;background:${FUNDO};font-family:Gilroy,Montserrat,Poppins,'Helvetica Neue',Arial,sans-serif;color:#222`;
  raiz.innerHTML = `<style>${cssParaTela(css)}</style>${corpo}`;
  document.body.appendChild(raiz);
  try {
    const imgs = [...raiz.querySelectorAll("img")];
    await Promise.all(imgs.map((im) => (im.complete ? Promise.resolve() : new Promise<void>((ok) => { im.onload = im.onerror = () => ok(); }))));
    await Promise.all(imgs.map((im) => im.decode().catch(() => undefined)));
    if (document.fonts?.ready) await Promise.race([document.fonts.ready, sleep(3000)]);
    await sleep(150);

    let paginas = [...raiz.querySelectorAll<HTMLElement>(PAGINAS)].filter((p) => !p.parentElement?.closest(PAGINAS));
    if (!paginas.length) paginas = [raiz];

    const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
    const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight();
    for (let i = 0; i < paginas.length; i++) {
      aoProgredir?.(i, paginas.length);
      const el = paginas[i]!;
      const canvas = await html2canvas(el, { scale: 2, backgroundColor: FUNDO, useCORS: true, logging: false, windowWidth: LARGURA_PX });
      // se o conteúdo for mais comprido que uma página, fatia na proporção da folha
      const fatiaH = Math.round((canvas.width * H) / W);
      const n = Math.max(1, Math.ceil(canvas.height / fatiaH - 0.02));
      for (let k = 0; k < n; k++) {
        const alt = Math.min(fatiaH, canvas.height - k * fatiaH);
        const parte = document.createElement("canvas");
        parte.width = canvas.width; parte.height = alt;
        const ctx = parte.getContext("2d");
        if (!ctx) throw new Error("Sem suporte a canvas");
        ctx.fillStyle = FUNDO; ctx.fillRect(0, 0, parte.width, parte.height);
        ctx.drawImage(canvas, 0, k * fatiaH, canvas.width, alt, 0, 0, canvas.width, alt);
        if (i > 0 || k > 0) pdf.addPage("a4", "landscape");
        pdf.setFillColor(241, 240, 231); pdf.rect(0, 0, W, H, "F");
        const ratio = Math.min(W / canvas.width, H / alt);
        const w = canvas.width * ratio, h = alt * ratio;
        pdf.addImage(parte.toDataURL("image/jpeg", 0.92), "JPEG", (W - w) / 2, 0, w, h, undefined, "FAST");
        parte.width = parte.height = 0;
      }
      canvas.width = canvas.height = 0;
    }
    aoProgredir?.(paginas.length, paginas.length);
    return new File([pdf.output("blob")], `${nome}.pdf`, { type: "application/pdf" });
  } finally {
    raiz.remove();
  }
}

/** Painel simples por cima do app: gerando → pronto (compartilhar/salvar) ou erro. */
export function painelPdf(titulo: string, versaoImpressao: () => void) {
  const fundo = document.createElement("div");
  fundo.style.cssText = "position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:20px;font-family:system-ui,sans-serif";
  const caixa = document.createElement("div");
  caixa.style.cssText = "background:#F1F0E7;color:#222;border-radius:16px;padding:22px;width:100%;max-width:380px;box-shadow:0 10px 40px rgba(0,0,0,.35)";
  fundo.appendChild(caixa);
  document.body.appendChild(fundo);
  let url: string | null = null;
  const fechar = () => { if (url) URL.revokeObjectURL(url); fundo.remove(); };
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
      montar("PDF pronto", arq.name,
        botao("Compartilhar / salvar em Arquivos", true, () => void compartilhar()),
        botao("Baixar", false, baixar),
        botao("Fechar", false, fechar));
    },
    erro: (msg: string) => montar("Não consegui gerar o PDF", msg,
      botao("Abrir versão para impressão", true, () => { fechar(); versaoImpressao(); }),
      botao("Fechar", false, fechar)),
  };
}
