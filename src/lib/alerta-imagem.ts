import { CAT, JANELA_ALERTAS, dataHora, orientacaoPt, situacaoDe, tipoMaquina, tituloPt, type Cat, type GrupoAlerta } from "./alertas";
import { nomeArquivoPdf } from "./brand";
import { PROPORCAO, figuraDe, type FiguraMaquina } from "./icones-relatorio";
import { NOME_FAZENDA, fmt } from "./relatorio-html";

/**
 * Alerta em imagem (PNG), para mandar no WhatsApp: a figura da máquina, o tipo do alerta, o que ele é e o que fazer.
 * Desenhado direto no canvas, sem passar por HTML: sai igual no iPhone, no Android e no computador, e fica pronto antes do toque.
 * Os textos e os números são os mesmos da gaveta do alerta.
 */

const TZ = "America/Cuiaba";
const D = 86400000;

/** O que cada gravidade pede, nas palavras do "Como ler" da tela Alertas. */
export const GLOSA: Record<Cat, string> = {
  GRAVE: "Exige parada ou atenção imediata",
  MEDIO: "Reduz desempenho ou precisa de revisão",
  INFO: "Aviso ou calibração",
};
const TIPO: Record<Cat, string> = { GRAVE: "Alerta grave", MEDIO: "Alerta médio", INFO: "Informação" };

export interface SeloImagem { tipo: "ativo" | "recorrente" | "persistente"; texto: string }
export interface ModeloAlerta {
  categoria: Cat; tipo: string; glosa: string;
  figura: FiguraMaquina; maquina: string; tipoMaquina: string; fazenda: string; fazendaNome: string;
  titulo: string; selos: SeloImagem[]; orientacao: string[];
  ultimo: string; registros: string; dias: string; janela: string;
  codigo: string; horasMotor: string;
  serie: number[]; serieIni: string; serieFim: string;
  geradoEm: string; arquivo: string;
}

const dm = (t: number) => new Date(t).toLocaleDateString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" });
/** Toda a orientação da John Deere que a gaveta mostra, com a ordem de parar a máquina em primeiro lugar. */
function orientacoes(descricao: string): string[] {
  const fr = orientacaoPt(descricao).frases.slice();
  fr.sort((a, b) => Number(/^Não use a máquina/.test(b)) - Number(/^Não use a máquina/.test(a)));
  return fr.slice(0, 14);
}

/** Tudo o que a imagem escreve, já em texto. Sem navegador: dá para conferir em teste. */
export function modeloAlerta(g: GrupoAlerta, agora = Date.now()): ModeloAlerta {
  const s = situacaoDe(g, agora), figura = figuraDe(g.maquina, g.tipoJd), maquina = g.maquina.replace(/\s+/g, " ").trim() || "Sem identificação";
  const ha = Math.max(1, Math.round((new Date(g.ultimo).getTime() - new Date(g.primeiro).getTime()) / D));
  const selos: SeloImagem[] = [];
  if (s.ativo) selos.push({ tipo: "ativo", texto: "Ativo agora" });
  if (s.recorrente) selos.push({ tipo: "recorrente", texto: `Recorrente · ${g.dias7d} dos últimos 7 dias` });
  if (s.persistente) selos.push({ tipo: "persistente", texto: `Persistente · há ${ha} dias` });
  // o distribuidor de sólidos e o caminhão chegam da John Deere com outro tipo: o nome acompanha a figura
  const tipoM = figura === "distribuidor" ? "Distribuidor" : figura === "caminhao" ? "Caminhão" : tipoMaquina(g.tipoJd);
  const gerado = new Date(agora).toLocaleString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "");
  return {
    categoria: g.categoria, tipo: TIPO[g.categoria], glosa: GLOSA[g.categoria],
    figura, maquina, tipoMaquina: [tipoM, g.modelo.trim()].filter(Boolean).join(" · "), fazenda: g.fazenda, fazendaNome: g.fazenda ? NOME_FAZENDA[g.fazenda] ?? g.fazenda : "Sem fazenda",
    titulo: tituloPt(g.descricao).texto, selos, orientacao: orientacoes(g.descricao),
    ultimo: dataHora(g.ultimo).replace(",", ""), registros: String(g.eventos), dias: String(g.diasTotal), janela: `em ${JANELA_ALERTAS} dias`,
    codigo: g.codigo.trim(), horasMotor: g.horasMotor == null ? "" : `${fmt(g.horasMotor, 0)} h`,
    serie: g.serie.slice(-14), serieIni: dm(agora - (Math.min(g.serie.length, 14) - 1) * D), serieFim: dm(agora),
    geradoEm: gerado,
    arquivo: nomeArquivoPdf("Alerta", maquina, CAT[g.categoria].nome, gerado.slice(0, 10).replace(/\//g, "-")),
  };
}

/* ---------- desenho ---------- */
/**
 * Medidas em pontos. A imagem sai com 1080 px de largura para 450 pontos: aberta no WhatsApp do celular, a letra fica
 * do tamanho da letra de uma conversa, sem precisar dar zoom.
 */
export const LARGURA = 450, MARGEM = 20;
const ESCALA = 2.4, UTIL = LARGURA - 2 * MARGEM;
const COR = { fundo: "#F1F0E7", texto: "#222222", verde: "#3E5923", cartao: "#FAF9F4", borda: "#E3E0D3", cinza: "#6B6B60", linha: "#D3D2C3", vazio: "#D9D6C8", apoio: "#444444" };
const FAMILIA = 'Gilroy, Montserrat, "Helvetica Neue", Arial, sans-serif';
type Peso = 400 | 500 | 600 | 700;
const fonte = (peso: Peso, px: number) => `${peso} ${px}px ${FAMILIA}`;
const SELO: Record<SeloImagem["tipo"], { fundo: string; borda: string; texto: string }> = {
  ativo: { fundo: "#C23B22", borda: "#C23B22", texto: "#FFFFFF" },
  recorrente: { fundo: "#FCEFDD", borda: "#D9822B", texto: "#8A4F0F" },
  persistente: { fundo: "#F1E7D3", borda: "#6D4B16", texto: "#6D4B16" },
};

type Ctx = CanvasRenderingContext2D;
export interface FigurasAlerta { logo: HTMLImageElement | null; maquina: HTMLImageElement | null }

/** Quebra o texto na largura; passando de `max` linhas, a última termina em reticências. */
export function quebrar(ctx: Pick<Ctx, "measureText">, texto: string, largura: number, max: number): string[] {
  const cabe = (t: string) => ctx.measureText(t).width <= largura, linhas: string[] = [];
  let atual = "";
  for (let p of texto.split(/\s+/).filter(Boolean)) {
    while (!cabe(p) && p.length > 1) { // palavra maior que a linha (um código comprido): corta onde couber
      if (atual) { linhas.push(atual); atual = ""; }
      let n = p.length - 1;
      while (n > 1 && !cabe(p.slice(0, n))) n--;
      linhas.push(p.slice(0, n)); p = p.slice(n);
    }
    const junto = atual ? `${atual} ${p}` : p;
    if (cabe(junto)) atual = junto; else { linhas.push(atual); atual = p; }
  }
  if (atual) linhas.push(atual);
  if (linhas.length <= max) return linhas;
  const corte = linhas.slice(0, max);
  let u = corte[max - 1]!;
  while (u.length > 1 && !cabe(`${u}…`)) u = u.slice(0, -1).trimEnd();
  corte[max - 1] = `${u}…`;
  return corte;
}

function caixa(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k); ctx.arcTo(x + w, y + h, x, y + h, k); ctx.arcTo(x, y + h, x, y, k); ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}
function cartao(ctx: Ctx, x: number, y: number, w: number, h: number) {
  caixa(ctx, x, y, w, h, 12); ctx.fillStyle = COR.cartao; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = COR.borda; ctx.stroke();
}
function texto(ctx: Ctx, t: string, x: number, y: number, f: string, cor: string, alinhar: CanvasTextAlign = "left") {
  ctx.font = f; ctx.fillStyle = cor; ctx.textAlign = alinhar; ctx.textBaseline = "alphabetic"; ctx.fillText(t, x, y);
}
/** Texto numa linha só: diminui a letra até caber (até `min`) e, se ainda passar, corta com reticências. */
function ajustado(ctx: Ctx, t: string, x: number, y: number, largura: number, peso: Peso, px: number, min: number, cor: string, alinhar: CanvasTextAlign = "left") {
  let p = px;
  ctx.font = fonte(peso, p);
  while (p > min && ctx.measureText(t).width > largura) { p -= 0.5; ctx.font = fonte(peso, p); }
  texto(ctx, quebrar(ctx, t, largura, 1)[0] ?? "", x, y, fonte(peso, p), cor, alinhar);
}

/** Símbolo do tipo de alerta, branco sobre a cor da gravidade: octógono (grave), triângulo (médio), círculo (informação). */
function simbolo(ctx: Ctx, cat: Cat, cx: number, cy: number, r: number, cor: string) {
  ctx.save();
  ctx.fillStyle = "#FFFFFF"; ctx.strokeStyle = "#FFFFFF"; ctx.lineJoin = "round";
  ctx.beginPath();
  if (cat === "GRAVE") {
    for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + (i * Math.PI) / 4, x = cx + r * Math.cos(a), y = cy + r * Math.sin(a); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.closePath(); ctx.fill();
  } else if (cat === "MEDIO") {
    const b = r * 0.2; // a ponta arredondada vem do traço
    ctx.moveTo(cx, cy - r + b); ctx.lineTo(cx + r - b, cy + r * 0.78 - b); ctx.lineTo(cx - r + b, cy + r * 0.78 - b); ctx.closePath();
    ctx.lineWidth = 2 * b; ctx.stroke(); ctx.fill();
  } else { ctx.arc(cx, cy, r, 0, 2 * Math.PI); ctx.fill(); }
  ctx.fillStyle = cor;
  const l = r * 0.24, ponto = (y: number) => { ctx.beginPath(); ctx.arc(cx, y, r * 0.15, 0, 2 * Math.PI); ctx.fill(); };
  if (cat === "INFO") { ponto(cy - r * 0.46); caixa(ctx, cx - l / 2, cy - r * 0.2, l, r * 0.74, l / 2); ctx.fill(); }
  else { const d = cat === "MEDIO" ? r * 0.14 : 0; caixa(ctx, cx - l / 2, cy - r * 0.58 + d, l, r * 0.68, l / 2); ctx.fill(); ponto(cy + r * 0.42 + d); }
  ctx.restore();
}

/** Selo de situação, com as cores da tela. Devolve a largura; com `desenhar` falso, só mede. */
function selo(ctx: Ctx, s: SeloImagem, x: number, y: number, desenhar: boolean): number {
  const c = SELO[s.tipo], h = 26, bola = s.tipo === "ativo" ? 11 : 0;
  ctx.font = fonte(600, 12);
  const w = Math.ceil(ctx.measureText(s.texto).width) + 24 + bola;
  if (desenhar) {
    caixa(ctx, x, y, w, h, h / 2); ctx.fillStyle = c.fundo; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = c.borda; ctx.stroke();
    if (bola) { ctx.beginPath(); ctx.arc(x + 14, y + h / 2, 3.5, 0, 2 * Math.PI); ctx.fillStyle = "#FFFFFF"; ctx.fill(); }
    texto(ctx, s.texto, x + 12 + bola, y + 17.5, fonte(600, 12), c.texto);
  }
  return w;
}

/** Desenha o alerta e devolve a altura usada (em pontos). Chamado duas vezes: uma para medir, outra para valer. */
export function desenharAlerta(ctx: Ctx, m: ModeloAlerta, figs: FigurasAlerta): number {
  const cor = CAT[m.categoria].cor, x0 = MARGEM, x1 = MARGEM + UTIL;
  ctx.fillStyle = COR.fundo; ctx.fillRect(0, 0, LARGURA, 4000);

  // cabeçalho: logo, divisor, título e a hora em que a imagem foi tirada
  let xt = x0;
  if (figs.logo && figs.logo.height > 0) { const w = (40 * figs.logo.width) / figs.logo.height; ctx.drawImage(figs.logo, x0, 16, w, 40); xt = x0 + w + 12; ctx.fillStyle = COR.linha; ctx.fillRect(xt, 16, 1, 40); xt += 13; }
  ajustado(ctx, "ALERTA DE MÁQUINA", xt, 35, x1 - xt, 700, 19, 15, COR.verde);
  ajustado(ctx, [m.fazenda ? m.fazendaNome : "", m.geradoEm].filter(Boolean).join(" · "), xt, 52, x1 - xt, 400, 12, 10, COR.apoio);
  let y = 70;

  // tipo do alerta
  caixa(ctx, x0, y, UTIL, 60, 12); ctx.fillStyle = cor; ctx.fill();
  simbolo(ctx, m.categoria, x0 + 33, y + 30, 18, cor);
  ajustado(ctx, m.tipo.toUpperCase(), x0 + 64, y + 27, UTIL - 78, 700, 20, 15, "#FFFFFF");
  ajustado(ctx, m.glosa, x0 + 64, y + 45, UTIL - 78, 500, 12.5, 10, "rgba(255,255,255,0.95)");
  y += 60 + 10;

  // a máquina
  cartao(ctx, x0, y, UTIL, 104);
  const bx = x0 + 12, by = y + 12, bw = 132, bh = 80;
  caixa(ctx, bx, by, bw, bh, 10); ctx.fillStyle = COR.fundo; ctx.fill();
  if (figs.maquina) { const p = PROPORCAO[m.figura], alt = Math.min(bh - 16, (bw - 16) / p), larg = alt * p; ctx.drawImage(figs.maquina, bx + (bw - larg) / 2, by + (bh - alt) / 2, larg, alt); }
  const xm = bx + bw + 14, lm = x1 - 12 - xm;
  // nome comprido (máquina de parceiro, implemento): em vez de cortar, ocupa duas linhas
  ctx.font = fonte(700, 16);
  const nome = quebrar(ctx, m.maquina, lm, 2), longo = nome.length > 1, d = longo ? 7 : 0;
  if (longo) nome.forEach((l, i) => texto(ctx, l, xm, y + 30 + i * 19, fonte(700, 16), COR.verde));
  else ajustado(ctx, m.maquina, xm, y + 39, lm, 700, 21, 16, COR.verde);
  ajustado(ctx, m.tipoMaquina, xm, y + 59 + d, lm, 400, longo ? 12 : 13, 10.5, COR.apoio);
  let xf = xm;
  if (m.fazenda) {
    ctx.font = fonte(700, 11);
    const w = Math.ceil(ctx.measureText(m.fazenda).width) + 14;
    caixa(ctx, xm, y + 70 + d - (longo ? 2 : 0), w, 20, 6); ctx.fillStyle = "rgba(62,89,35,0.12)"; ctx.fill();
    texto(ctx, m.fazenda, xm + 7, y + 84 + d - (longo ? 2 : 0), fonte(700, 11), COR.verde);
    xf = xm + w + 7;
  }
  ajustado(ctx, m.fazendaNome, xf, y + 85 + d - (longo ? 2 : 0), x1 - 12 - xf, m.fazenda ? 600 : 400, 13, 11, m.fazenda ? COR.texto : COR.cinza);
  y += 104 + 18;

  // o que é
  ctx.font = fonte(700, 21);
  for (const l of quebrar(ctx, m.titulo, UTIL, 4)) { texto(ctx, l, x0, y + 17, fonte(700, 21), COR.texto); y += 27; }
  y += 4;
  if (m.selos.length) {
    let xs = x0; y += 4;
    for (const s of m.selos) { const w = selo(ctx, s, 0, 0, false); if (xs > x0 && xs + w > x1) { xs = x0; y += 32; } selo(ctx, s, xs, y, true); xs += w + 6; }
    y += 26 + 4;
  }
  y += 10;

  // o que fazer
  if (m.orientacao.length) {
    ctx.font = fonte(400, 13.5);
    const linhas = m.orientacao.map((f) => quebrar(ctx, f, UTIL - 42, 3)), h = 38 + linhas.reduce((s, l) => s + l.length * 19 + 5, 0) + 7;
    cartao(ctx, x0, y, UTIL, h);
    texto(ctx, "O que a John Deere orienta", x0 + 14, y + 24, fonte(700, 12.5), COR.verde);
    let yl = y + 38;
    for (const l of linhas) {
      ctx.beginPath(); ctx.arc(x0 + 19, yl + 9, 2.5, 0, 2 * Math.PI); ctx.fillStyle = cor; ctx.fill();
      for (const t of l) { texto(ctx, t, x0 + 29, yl + 14, fonte(400, 13.5), COR.texto); yl += 19; }
      yl += 5;
    }
    y += h + 10;
  }

  // os números da gaveta: último registro, registros e dias com alerta
  const fatos: [string, string, string][] = [["Último registro", m.ultimo, ""], ["Registros", m.registros, m.janela], ["Dias com alerta", m.dias, m.janela]];
  const wf = (UTIL - 12) / 3;
  fatos.forEach(([rot, val, sub], i) => {
    const x = x0 + i * (wf + 6), dentro = wf - 20;
    cartao(ctx, x, y, wf, 60);
    ajustado(ctx, rot, x + 10, y + 21, dentro, 500, 11, 9, COR.cinza);
    if (!sub) { ajustado(ctx, val, x + 10, y + 46, dentro, 700, 17, 12, COR.verde); return; }
    ctx.font = fonte(700, 20);
    const wv = Math.min(ctx.measureText(val).width, dentro);
    ajustado(ctx, val, x + 10, y + 46, dentro, 700, 20, 12, COR.verde);
    if (dentro - wv - 5 >= 34) ajustado(ctx, sub, x + 10 + wv + 5, y + 46, dentro - wv - 5, 400, 10.5, 8, COR.cinza);
  });
  y += 60 + 10;

  // 14 dias (sem registro no período, o quadro não diz nada e fica de fora)
  if (m.serie.some((v) => v > 0)) {
    const h = 102, n = m.serie.length, max = Math.max(1, ...m.serie), vao = 4, wb = (UTIL - 28 - (n - 1) * vao) / n, base = y + 78, topo = 36;
    cartao(ctx, x0, y, UTIL, h);
    texto(ctx, `Ocorrências por dia nos últimos ${n} dias`, x0 + 14, y + 22, fonte(500, 11), COR.cinza);
    m.serie.forEach((v, i) => {
      const x = x0 + 14 + i * (wb + vao), alt = v ? Math.max(5, (topo * v) / max) : 2.5;
      caixa(ctx, x, base - alt, wb, alt, 2.5); ctx.fillStyle = v ? cor : COR.vazio; ctx.fill();
      if (v) ajustado(ctx, String(v), x + wb / 2, base - alt - 4, wb + vao - 1, 600, 9.5, 6.5, COR.texto, "center");
    });
    texto(ctx, m.serieIni, x0 + 14, y + 93, fonte(400, 10), COR.cinza);
    texto(ctx, m.serieFim, x1 - 14, y + 93, fonte(400, 10), COR.cinza, "right");
    y += h + 10;
  }

  // código e horas de motor
  const pares = ([["Código de falha", m.codigo], ["Horas de motor no último registro", m.horasMotor]] as [string, string][]).filter(([, v]) => v);
  if (pares.length) {
    y -= 2;
    pares.forEach(([k, v], i) => {
      if (i) { ctx.fillStyle = COR.borda; ctx.fillRect(x0, y, UTIL, 1); }
      ctx.font = fonte(400, 12);
      const wk = ctx.measureText(k).width;
      texto(ctx, k, x0 + 2, y + 19, fonte(400, 12), COR.cinza);
      ajustado(ctx, v, x1 - 2, y + 19, UTIL - 4 - wk - 14, 700, 12.5, 10, COR.texto, "right");
      y += 28;
    });
    y += 4;
  }

  texto(ctx, "Mecanização Agrícola GMS", x0, y + 16, fonte(400, 10.5), "#777777");
  return y + 34;
}

/* ---------- arquivo ---------- */
const figuras = new Map<string, Promise<HTMLImageElement | null>>();
const buscar = (src: string) => new Promise<HTMLImageElement | null>((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; });
/** Tenta duas vezes. Sem a figura (aparelho sem sinal na hora), a imagem sai do mesmo jeito, só sem ela, e a próxima tenta de novo. */
function carregar(src: string): Promise<HTMLImageElement | null> {
  let p = figuras.get(src);
  if (!p) {
    p = buscar(src).then((im) => im ?? new Promise<void>((ok) => setTimeout(ok, 500)).then(() => buscar(src))).then((im) => { if (!im) figuras.delete(src); return im; });
    figuras.set(src, p);
  }
  return p;
}
/** Espera a letra do VAR ficar pronta para o desenho (no máximo 1,5 s; sem ela, usa a do aparelho). */
async function letras(): Promise<void> {
  try {
    const f = document.fonts;
    if (!f?.load) return;
    await Promise.race([Promise.all([400, 500, 600, 700].map((p) => f.load(`${p} 16px Montserrat`, "Ação 0"))), new Promise((ok) => setTimeout(ok, 1500))]);
  } catch { /* segue com a letra do aparelho */ }
}

/** O arquivo PNG do alerta, pronto para compartilhar, baixar ou copiar. */
export async function gerarImagemAlerta(g: GrupoAlerta, agora = Date.now()): Promise<File> {
  const m = modeloAlerta(g, agora);
  const [logo, maquina] = await Promise.all([carregar("/gms-logo-420.png"), carregar(`/icones/maquinas/${m.figura}.png?v=3`), letras()]);
  const figs: FigurasAlerta = { logo, maquina };
  const medida = document.createElement("canvas");
  medida.width = medida.height = 4;
  const cm = medida.getContext("2d");
  if (!cm) throw new Error("sem suporte a canvas");
  const altura = desenharAlerta(cm, m, figs);
  const tela = document.createElement("canvas");
  tela.width = LARGURA * ESCALA; tela.height = Math.ceil(altura * ESCALA);
  const ctx = tela.getContext("2d");
  if (!ctx) throw new Error("sem suporte a canvas");
  try {
    ctx.scale(ESCALA, ESCALA);
    desenharAlerta(ctx, m, figs);
    const blob = await new Promise<Blob>((ok, no) => tela.toBlob((b) => (b ? ok(b) : no(new Error("não foi possível montar a imagem"))), "image/png"));
    return new File([blob], `${m.arquivo}.png`, { type: "image/png" });
  } finally { tela.width = tela.height = 0; }
}
