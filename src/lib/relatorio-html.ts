import type { TrabalhoDia } from "./trabalho";
import type { Imagem, MapaOperacao } from "./mapa-operacao";
import { CSS_CABECALHO_GMS, cabecalhoGms, imprimirComNome } from "./brand";
import { gerarPdfArquivo, painelPdf, type OpcoesPdf } from "./pdf-arquivo";

export const NOME_ATIV: Record<string, string> = {
  PULVERIZACAO: "Pulverização", FERTILIZANTE: "Fertilizante", PREPARO_SOLO: "Preparo de solo", PLANTIO: "Plantio", COLHEITA: "Colheita",
};
export const fmt = (v: number | null | undefined, d = 1) =>
  v == null || !Number.isFinite(v) ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const dmy = (d: string) => d.split("-").reverse().join("/");
/** "l1ha-1" → "l/ha", "kg1ha-1" → "kg/ha" (formato bruto da John Deere). */
export function fmtUnid(u: string | null | undefined): string {
  if (!u) return "";
  const m = /^([a-zA-Z]+)1([a-zA-Z]+)-1$/.exec(u);
  return m ? `${m[1]}/${m[2]}` : u;
}
export const NOME_FAZENDA: Record<string, string> = { AL: "Aliança", CR: "Cristalina", MJ: "Maria José", SM: "Santa Maria", UI: "Uirapuru", VS: "Vale do Sol" };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export interface Resumo {
  fazenda: string; talhao: string; atividade: string; produto: string; ini: string; fim: string;
  ha: number; horas: number; combustivel: number; velocidade: number | null; taxa: number | null; alvo: number | null; unid: string;
  totalAplicado: number | null; maquinas: string[]; operadores: string[]; linhas: TrabalhoDia[];
}

export function resumir(rows: TrabalhoDia[]): Resumo | null {
  if (!rows.length) return null;
  const dias = rows.map((r) => r.dia).sort();
  const ha = rows.reduce((s, r) => s + r.ha, 0);
  const horas = rows.reduce((s, r) => s + r.horas, 0);
  const pond = (f: (r: TrabalhoDia) => number | null, peso: (r: TrabalhoDia) => number) => {
    let s = 0, w = 0;
    for (const r of rows) { const v = f(r); if (v != null && peso(r) > 0) { s += v * peso(r); w += peso(r); } }
    return w > 0 ? s / w : null;
  };
  const taxa = pond((r) => r.taxaAplicada, (r) => r.haAplicada ?? r.ha);
  const haAplic = rows.reduce((s, r) => s + (r.haAplicada ?? r.ha), 0);
  return {
    fazenda: rows[0].fazenda, talhao: rows[0].talhao, atividade: rows[0].atividade, produto: [...new Set(rows.map((r) => r.produto).filter(Boolean))].join(", "),
    ini: dias[0], fim: dias[dias.length - 1], ha, horas, combustivel: rows.reduce((s, r) => s + (r.litros ?? 0), 0),
    velocidade: pond((r) => r.velocidade, (r) => r.horas), taxa, alvo: pond((r) => r.taxaAlvo, (r) => r.haAplicada ?? r.ha), unid: rows.find((r) => r.taxaUnid)?.taxaUnid ?? "",
    totalAplicado: taxa != null ? taxa * haAplic : null,
    maquinas: [...new Set(rows.map((r) => r.maquina).filter(Boolean))], operadores: [...new Set(rows.map((r) => r.operador).filter(Boolean))],
    linhas: [...rows].sort((a, b) => a.dia.localeCompare(b.dia) || a.maquina.localeCompare(b.maquina)),
  };
}

const TZ = "America/Cuiaba";
const dataHora = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};
const hhmm = (h: number | null | undefined) => {
  if (h == null || !Number.isFinite(h)) return "—";
  const t = Math.round(h * 60);
  return `${Math.floor(t / 60)} h ${String(t % 60).padStart(2, "0")} min`;
};
const ptCeu = (c: string | null) => {
  if (!c) return "—";
  const k = c.toLowerCase();
  const mapa: Record<string, string> = { clear: "Claro", clean: "Claro", cloudy: "Nublado", overcast: "Encoberto", partlycloudy: "Parcialmente nublado", "partly cloudy": "Parcialmente nublado", rain: "Chuva" };
  return mapa[k] ?? c;
};
const venVel = (v: { vel: number; dir: string } | null) => (v ? `${fmt(v.vel)} km/h${v.dir ? ` ${v.dir}` : ""}` : "—");

export function htmlRelatorio(r: Resumo, m: MapaOperacao, img: Imagem, camada: number): string {
  const cam = m.camadas[camada];
  const s = m.stats;
  const meta = (m.meta ?? {}) as Record<string, unknown>;
  const mt = (k: string) => (typeof meta[k] === "string" ? (meta[k] as string) : "");
  const un = cam.unidade ? ` · ${cam.unidade}` : "";
  const ativ = NOME_ATIV[r.atividade] ?? r.atividade;
  const ehTaxa = m.camadas[0].chave === "AppliedRate";
  const unid = fmtUnid(r.unid) || fmtUnid(cam.unidade);
  const unTotal = r.unid.startsWith("kg") || /^kg/.test(cam.unidade ?? "") ? "kg" : "l";
  // dados do shapefile (registro da própria máquina) têm prioridade; as linhas da API servem de reserva
  const area = s.areaCoberturaHa > 0 ? s.areaCoberturaHa : r.ha;
  const taxaAplic = s.taxaMediaPond ?? r.taxa, alvo = s.taxaAlvoPond ?? r.alvo;
  const totalAplic = s.volumeL > 0 ? s.volumeL : r.totalAplicado;
  const totalAlvo = alvo != null ? alvo * area : null;
  const horas = r.horas;
  const li = (itens: [string, string][]) => itens.map(([a, b]) => `<div class="li"><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join("");
  const maxPct = Math.max(1, ...img.classes.map((c) => c.pct));
  const legenda = img.classes.slice().reverse().map((c) => `<div class="lg"><i style="background:${c.cor}"></i><span class="v">${fmt(c.de, c.de >= 100 ? 0 : 1)}</span><div class="bar"><div style="width:${(c.pct / maxPct) * 100}%"></div></div><span class="p">${fmt(c.pct, 0)} %</span></div>`).join("");
  const cliente = mt("ClientName") || "GMS Agro";
  const fazenda = mt("FarmName") || `Fazenda ${NOME_FAZENDA[r.fazenda] ?? r.fazenda}`;
  const operadores = [...new Set(m.maquinas.map((q) => q.operador).filter(Boolean))].join(", ") || r.operadores.join(", ") || "—";
  const inicio = dataHora(s.inicioIso ?? mt("FieldOperationStartDate"));
  const fim = dataHora(s.fimIso);
  const periodo = r.ini === r.fim ? dmy(r.ini) : `${dmy(r.ini)} a ${dmy(r.fim)}`;
  const info: [string, string][] = [["Cliente", cliente], ["Fazenda", fazenda], ["Talhão", r.talhao], ["Operação", ativ], ["Início", inicio], ["Fim", fim], ["Operador", operadores], ["Período", periodo]];
  const kpis: [string, string][] = ehTaxa
    ? [["Área aplicada", `${fmt(area)} ha`], ["Total aplicado", `${fmt(totalAplic, 1)} ${unTotal}`], ["Taxa aplicada média", `${fmt(taxaAplic, 2)} ${unid}`.trim()], ["Precisão da taxa", s.precisaoPct != null ? `${fmt(s.precisaoPct, 2)} %` : "—"]]
    : [["Área trabalhada", `${fmt(area)} ha`], ["Tempo", hhmm(horas)], ["Rendimento", `${fmt(horas > 0 ? r.ha / horas : null)} ha/h`], ["Combustível", `${fmt(r.combustivel || s.combustivelL, 0)} l`]];
  const comb = r.combustivel || s.combustivelL || 0;
  const totais: [string, string][] = ehTaxa
    ? [["Área aplicada", `${fmt(area)} ha`], ["Total aplicado", `${fmt(totalAplic, 1)} ${unTotal}`], ["Total alvo", `${fmt(totalAlvo, 0)} ${unTotal}`], ["Taxa aplicada média", `${fmt(taxaAplic, 2)} ${unid}`.trim()], ["Taxa alvo", `${fmt(alvo, 2)} ${unid}`.trim()], ["Elevação média", `${fmt(s.elevMedia, 1)} m`]]
    : [["Área trabalhada", `${fmt(area)} ha`], ["Elevação média", `${fmt(s.elevMedia, 1)} m`]];
  const desemp: [string, string][] = [
    ["Tempo de trabalho", hhmm(horas)], ["Produtividade", `${fmt(horas > 0 ? r.ha / horas : null)} ha/h`], ["Velocidade média", `${fmt(r.velocidade ?? s.velMedia)} km/h`],
    ["Combustível total", `${fmt(comb, 1)} l`], ["Consumo por área", `${fmt(area > 0 ? comb / area : null, 2)} l/ha`], ["Consumo por hora", `${fmt(horas > 0 ? comb / horas : null, 1)} l/h`],
    ...(ehTaxa ? ([["Precisão da taxa (±20 % do alvo)", s.precisaoPct != null ? `${fmt(s.precisaoPct, 2)} %` : "—"], ["Área dentro de ±10 % do alvo", `${fmt(s.dentro10Pct)} %`], ["Variação da taxa (CV)", `${fmt(s.cvPct)} %`]] as [string, string][]) : []),
  ];
  const cond: [string, string][] = [
    ["Temperatura do ar (média)", s.temp != null ? `${fmt(s.temp)} °C` : "—"], ["Temperatura no início / fim", s.tempIni != null ? `${fmt(s.tempIni)} / ${fmt(s.tempFim)} °C` : "—"],
    ["Umidade relativa (média)", s.umidade != null ? `${fmt(s.umidade, 0)} %` : "—"], ["Delta T (médio)", s.deltaT != null ? `${fmt(s.deltaT)} °C` : "—"],
    ["Vento (média)", s.ventoMedia != null ? `${fmt(s.ventoMedia)} km/h${s.ventoDir ? ` ${s.ventoDir}` : ""}` : "—"], ["Vento no início / fim", `${venVel(s.ventoIni)} / ${venVel(s.ventoFim)}`],
    ["Céu predominante", ptCeu(s.ceu)],
  ];
  const equip = m.maquinas.length
    ? m.maquinas.map((q) => `<div class="li"><span>${esc(q.nome)}${q.serie ? ` · série ${esc(q.serie)}` : ""}</span><b>${esc(q.operador || "—")}</b></div>`).join("")
    : r.maquinas.map((q) => `<div class="li"><span>${esc(q)}</span><b></b></div>`).join("");
  const prod = r.produto || m.produto;
  const tabela = r.linhas.length
    ? `<div class="card" style="margin-top:10px"><div class="ct">Passadas por máquina e dia</div><table class="tb"><thead><tr><th>Dia</th><th>Máquina</th><th>Operador</th><th>Área (ha)</th><th>Horas</th><th>ha/h</th><th>km/h</th><th>Combust. (l)</th><th>Taxa aplic./alvo</th></tr></thead><tbody>${r.linhas.map((l) => `<tr><td>${esc(dmy(l.dia).slice(0, 5))}</td><td>${esc(l.maquina)}</td><td>${esc(l.operador || "—")}</td><td>${fmt(l.ha)}</td><td>${fmt(l.horas)}</td><td>${fmt(l.haPorHora)}</td><td>${fmt(l.velocidade)}</td><td>${fmt(l.litros, 1)}</td><td>${l.taxaAplicada != null ? `${fmt(l.taxaAplicada, 1)} / ${fmt(l.taxaAlvo, 1)} ${esc(fmtUnid(l.taxaUnid))}` : "—"}</td></tr>`).join("")}</tbody></table></div>`
    : "";
  const cab = (n: number) => cabecalhoGms({ titulo: "Relatório de operação", sub: `${ativ} · ${fazenda} · ${r.talhao} · ${periodo} · pág. ${n}/2`, meta: [["Início", inicio], ["Fim", fim]] });
  const rodape = `<div class="foot">Mecanização Agrícola GMS</div>`;
  return `<div class="op"><div class="pg p1">
${cab(1)}
<div class="hero">
  <div class="lado">
    <div class="info">${info.map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join("")}</div>
    <div class="kpis">${kpis.map(([k, v]) => `<div class="kpi"><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join("")}</div>
    <div class="card leg"><div class="ct">Legenda${esc(un)}</div>${legenda}<div class="nota">Quebras naturais · % da área mapeada</div></div>
  </div>
  <div class="card mapa"><div class="ct">${esc(cam.rotulo)}${esc(un)}</div><div class="mimg"><img src="${img.dataUrl}" alt="Mapa de aplicação"></div><div class="nota">Resolução do mapa: ${fmt(m.cellM, m.cellM < 10 ? 1 : 0)} m · ${fmt(s.validos, 0)} pontos de máquina</div></div>
</div>
${rodape}
</div>
<div class="pg p2">
${cab(2)}
<div class="grid2">
  <div class="card"><div class="ct">Totais do trabalho</div>${li(totais)}</div>
  <div class="card"><div class="ct">Desempenho</div>${li(desemp)}</div>
  <div class="card"><div class="ct">Condições climáticas</div>${li(cond)}</div>
  <div class="card"><div class="ct">Equipamentos e operadores</div>${equip}${prod ? `<div class="ct" style="margin-top:8px">Produto</div><div class="li"><span>${esc(prod)}</span><b></b></div>` : ""}</div>
</div>
${tabela}
${rodape}
</div></div>`;
}

export const CSS = `
@page { size: A4 landscape; margin: 0; }
html, body { font-family: Gilroy, Montserrat, Poppins, 'Helvetica Neue', Arial, sans-serif; background: #F1F0E7 !important; color: #222222; -webkit-print-color-adjust: exact; print-color-adjust: exact; margin: 0; }
${CSS_CABECALHO_GMS}
.op .pg { width:297mm; height:210mm; box-sizing:border-box; padding:9mm 11mm 8mm; background:#F1F0E7; position:relative; overflow:hidden; font-size:10px; display:flex; flex-direction:column; }
.op .p1 { page-break-after: always; break-after: page; }
.op .gh { margin-bottom:9px; }
.op .info { display:grid; grid-template-columns:repeat(2,1fr); gap:5px 10px; background:#FAF9F4; border:1px solid #E3E0D3; border-radius:10px; padding:9px 12px; }
.op .info small { display:block; color:#6b6b60; font-size:8px; } .op .info b { font-size:10px; font-weight:600; }
.op .kpis { display:grid; grid-template-columns:repeat(2,1fr); gap:8px; margin:8px 0; }
.op .kpi { background:#FAF9F4; border:1px solid #E3E0D3; border-radius:10px; padding:8px 11px; } .op .kpi small { color:#6b6b60; display:block; font-size:8.5px; } .op .kpi b { font-size:16px; color:#3E5923; }
.op .hero { flex:1; min-height:0; display:grid; grid-template-columns: 88mm 1fr; gap:10px; align-items:stretch; }
.op .lado { display:flex; flex-direction:column; min-height:0; }
.op .card { background:#FAF9F4; border:1px solid #E3E0D3; border-radius:10px; padding:9px 12px; break-inside:avoid; }
.op .ct { font-weight:800; color:#3E5923; font-size:10.5px; margin-bottom:6px; }
.op .mapa { display:flex; flex-direction:column; min-height:0; }
.op .mapa .mimg { flex:1; min-height:0; display:flex; align-items:center; justify-content:center; background:#F1F0E7; border-radius:6px; overflow:hidden; }
.op .mapa img { max-width:100%; max-height:150mm; width:auto; height:auto; display:block; image-rendering:auto; }
.op .nota { color:#6b6b60; font-style:italic; font-size:7.5px; margin-top:5px; }
.op .grid2 { display:grid; grid-template-columns:1fr 1fr; gap:10px; align-items:start; }
.op .li { display:flex; justify-content:space-between; gap:8px; padding:3px 0; border-bottom:0.5px solid #E3E0D3; font-size:9px; } .op .li span { color:#6b6b60; } .op .li b { font-weight:600; text-align:right; }
.op .lg { display:flex; align-items:center; gap:4px; margin:3px 0; font-size:8.5px; } .op .lg i { width:12px; height:10px; display:inline-block; flex:none; }
.op .lg .v { width:30px; flex:none; } .op .lg .bar { flex:1; height:6px; background:#E3E2D6; } .op .lg .bar div { height:6px; background:#3E5923; } .op .lg .p { width:28px; text-align:right; flex:none; }
.op .tb { width:100%; border-collapse:collapse; font-size:8.5px; } .op .tb th { text-align:left; color:#fff; background:#3E5923; font-weight:600; padding:4px 6px; } .op .tb td { padding:3px 6px; border-bottom:0.5px solid #E3E0D3; }
.op .foot { position:absolute; left:11mm; right:11mm; bottom:5mm; color:#777; font-size:7.5px; text-align:left; }
`;

/** Celular/tablet: o iframe oculto não imprime no iOS/Android; abre o relatório numa aba própria com botão "Imprimir / salvar PDF". */
export const ehMovel = () =>
  typeof navigator !== "undefined" && (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/i.test(navigator.platform)));

/** Deve ser chamada direto no clique (antes de qualquer espera), senão o navegador bloqueia a nova aba. */
export function abrirJanelaImpressao(): Window | null {
  if (!ehMovel()) return null;
  try { return window.open("about:blank", "_blank"); } catch { return null; }
}

export function escreverJanelaImpressao(w: Window, html: string) {
  const barra = `<style>.nb{position:sticky;top:0;left:0;z-index:99;display:flex;gap:24px;padding:22px;background:#3E5923}.nb button{font:600 44px system-ui,sans-serif;padding:22px 40px;border-radius:16px;border:0;background:#A0C64B;color:#222}.nb button.s{background:#F1F0E7}@media print{.nb{display:none!important}}</style>`;
  const doc = html
    .replace("<head>", `<head><meta name="viewport" content="width=1123">${barra}`)
    .replace("<body>", `<body><div class="nb"><button onclick="window.print()">Imprimir / salvar PDF</button><button class="s" onclick="window.close()">Fechar</button></div>`);
  w.document.open(); w.document.write(doc); w.document.close();
}

/** Reserva, quando o PDF não pôde ser gerado: a janela de impressão do navegador. */
function abrirImpressao(html: string, titulo: string) {
  const janela = abrirJanelaImpressao();
  if (janela) { escreverJanelaImpressao(janela, html); return; }
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;left:-10000px;top:0;width:1123px;height:794px;border:0;visibility:hidden";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument, win = iframe.contentWindow;
  if (!doc || !win) { iframe.remove(); return; }
  doc.open(); doc.write(html); doc.close();
  const imgs = [...doc.images];
  const prontas = Promise.all(imgs.map((im) => (im.complete ? Promise.resolve() : new Promise<void>((ok) => { im.onload = im.onerror = () => ok(); }))));
  void Promise.race([prontas, new Promise((ok) => setTimeout(ok, 8000))]).then(() => { setTimeout(() => imprimirComNome(win, titulo, () => iframe.remove()), 500); });
}

/** Gera o arquivo PDF no próprio aparelho, no celular e no computador: folha deitada na posição certa e já com o nome. */
export function entregarPdf(corpo: string, css: string, titulo: string, op: OpcoesPdf = {}) {
  const movel = ehMovel();
  const html = `<!doctype html><html><head><meta charset="utf-8"><base href="${location.origin}/"><title>${esc(titulo)}</title>${op.cabeca ?? ""}<style>${css}</style></head><body>${corpo}</body></html>`;
  const painel = painelPdf(titulo, () => abrirImpressao(html, titulo), () => entregarPdf(corpo, css, titulo, op), movel);
  // o computador tem memória de sobra: desenha mais nítido
  void gerarPdfArquivo(corpo, css, titulo, painel.progresso, { escalas: movel ? [1.6, 1.2, 1] : [2.2, 1.6, 1.2, 1], ...op }).then(painel.pronto).catch((e: unknown) => painel.erro(e instanceof Error ? e.message : "Erro desconhecido"));
}

export function imprimirHtml(corpo: string, titulo: string, cssExtra = "", janelaAberta: Window | null = null) {
  janelaAberta?.close();
  entregarPdf(corpo, CSS + cssExtra, titulo);
}
