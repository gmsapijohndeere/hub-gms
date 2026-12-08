import type { TrabalhoDia } from "./trabalho";
import type { Imagem, MapaOperacao } from "./mapa-operacao";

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

export function htmlRelatorio(r: Resumo, m: MapaOperacao, img: Imagem, camada: number): string {
  const cam = m.camadas[camada];
  const s = m.stats;
  const un = cam.unidade ? ` · ${cam.unidade}` : "";
  const ativ = NOME_ATIV[r.atividade] ?? r.atividade;
  const taxaAplic = r.taxa ?? s.taxaMediaPond, alvo = r.alvo ?? s.taxaAlvoPond;
  const total = r.totalAplicado ?? (s.volumeL || null);
  const ehTaxa = m.camadas[0].chave === "AppliedRate";
  const linhas = (itens: [string, string][]) => itens.map(([a, b]) => `<div class="li"><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join("");
  const maxPct = Math.max(1, ...img.classes.map((c) => c.pct));
  const legenda = img.classes.map((c) => `<div class="lg"><i style="background:${c.cor}"></i><span class="v">${fmt(c.de, c.de >= 100 ? 0 : 1)}</span><div class="bar"><div style="width:${(c.pct / maxPct) * 100}%"></div></div><span class="p">${fmt(c.pct, 0)} %</span></div>`).join("");
  const kpis: [string, string][] = ehTaxa
    ? [["Área aplicada", `${fmt(r.ha)} ha`], ["Total aplicado", `${fmt(total, 0)} ${r.unid.startsWith("kg") ? "kg" : "l"}`], ["Taxa aplicada", `${fmt(taxaAplic, 2)} ${fmtUnid(r.unid)}`.trim()], ["Taxa alvo", `${fmt(alvo, 2)} ${fmtUnid(r.unid)}`.trim()]]
    : [["Área trabalhada", `${fmt(r.ha)} ha`], ["Tempo", `${fmt(r.horas)} h`], ["Rendimento", `${fmt(r.horas > 0 ? r.ha / r.horas : null)} ha/h`], ["Combustível", `${fmt(r.combustivel, 0)} l`]];
  const desemp: [string, string][] = [
    ["Tempo de trabalho", `${fmt(r.horas)} h`], ["Produtividade", `${fmt(r.horas > 0 ? r.ha / r.horas : null)} ha/h`], ["Velocidade média", `${fmt(r.velocidade ?? s.velMedia)} km/h`],
    ["Combustível total", `${fmt(r.combustivel || s.combustivelL, 1)} l`], ["Consumo (área)", `${fmt(r.ha > 0 ? r.combustivel / r.ha : null, 2)} l/ha`], ["Consumo (tempo)", `${fmt(r.horas > 0 ? r.combustivel / r.horas : null, 1)} l/h`],
    ...(ehTaxa ? ([["Área dentro de ±10 % do alvo", `${fmt(s.dentro10Pct)} %`], ["Área dentro de ±20 % do alvo", `${fmt(s.dentro20Pct)} %`], ["Variação da taxa (CV)", `${fmt(s.cvPct)} %`]] as [string, string][]) : []),
    ["Elevação média", `${fmt(s.elevMedia, 1)} m`],
  ];
  const cond: [string, string][] = [["Temperatura média", s.temp != null ? `${fmt(s.temp)} °C` : "—"], ["Umidade média", s.umidade != null ? `${fmt(s.umidade, 0)} %` : "—"], ["Delta T médio", fmt(s.deltaT)]];
  const notaCond = s.condPct == null || s.temp == null ? "Sensor climático sem leitura nesta operação." : s.condPct < 90 ? `Leituras do sensor em ${fmt(s.condPct, 0)} % da operação (o restante não foi registrado).` : "";
  const equip = m.maquinas.length
    ? m.maquinas.map((q) => `<div class="li"><span>${esc(q.nome)}${q.serie ? ` · ${esc(q.serie)}` : ""}</span><b>${esc(q.operador || "—")}</b></div>`).join("")
    : r.maquinas.map((q) => `<div class="li"><span>${esc(q)}</span><b></b></div>`).join("");
  const tabela = r.linhas.length
    ? `<div class="card" style="margin-top:10px"><div class="ct">Passadas por máquina e dia</div><table class="tb"><thead><tr><th>Dia</th><th>Máquina</th><th>Operador</th><th>Área (ha)</th><th>Horas</th><th>ha/h</th><th>km/h</th><th>Combust. (l)</th><th>Taxa aplic./alvo</th></tr></thead><tbody>${r.linhas.map((l) => `<tr><td>${esc(dmy(l.dia).slice(0, 5))}</td><td>${esc(l.maquina)}</td><td>${esc(l.operador || "—")}</td><td>${fmt(l.ha)}</td><td>${fmt(l.horas)}</td><td>${fmt(l.haPorHora)}</td><td>${fmt(l.velocidade)}</td><td>${fmt(l.litros, 1)}</td><td>${l.taxaAplicada != null ? `${fmt(l.taxaAplicada, 1)} / ${fmt(l.taxaAlvo, 1)} ${esc(fmtUnid(l.taxaUnid))}` : "—"}</td></tr>`).join("")}</tbody></table></div>`
    : "";
  const periodo = r.ini === r.fim ? dmy(r.ini) : `${dmy(r.ini)} a ${dmy(r.fim)}`;
  return `<div class="pg">
<div class="head"><img src="/gms-logo.png" alt="GMS Agronegócios"><div class="t"><b>Relatório de operação</b><br>${esc(ativ)} · Fazenda ${esc(NOME_FAZENDA[r.fazenda] ?? r.fazenda)} (${esc(r.fazenda)}) · ${esc(r.talhao)}<br>${esc(periodo)}</div></div>
<div class="kpis">${kpis.map(([k, v]) => `<div class="kpi"><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join("")}</div>
<div class="grid">
  <div class="card mapa"><div class="ct">${esc(cam.rotulo)}${esc(un)}</div><img src="${img.dataUrl}" alt="Mapa"><div class="nota">Resolução do mapa: ${fmt(m.cellM, 0)} m · ${fmt(s.validos, 0)} pontos de máquina${s.descartados ? ` (${fmt(s.descartados, 0)} descartados por leitura inválida)` : ""}</div></div>
  <div class="col">
    <div class="card"><div class="ct">Legenda${esc(un)}</div>${legenda}<div class="nota">Classes por quebras naturais · % da área mapeada</div></div>
    <div class="card"><div class="ct">Desempenho</div>${linhas(desemp)}</div>
    <div class="card"><div class="ct">Condições</div>${linhas(cond)}${notaCond ? `<div class="nota">${esc(notaCond)}</div>` : ""}</div>
    <div class="card"><div class="ct">Equipamentos e operadores</div>${equip}</div>
    ${r.produto || m.produto ? `<div class="card"><div class="ct">Produto</div><div class="li"><span>${esc(r.produto || m.produto)}</span><b></b></div></div>` : ""}
  </div>
</div>
${tabela}
<div class="foot">Fonte: John Deere Operations Center (dados registrados pela máquina) · Gerado pelo Hub GMS em ${new Date().toLocaleString("pt-BR")}</div>
</div>`;
}

const CSS = `
@page { size: A4 portrait; margin: 8mm; }
html, body { font-family: Gilroy, Montserrat, Poppins, 'Helvetica Neue', Arial, sans-serif; background: #F1F0E7 !important; color: #222222; -webkit-print-color-adjust: exact; print-color-adjust: exact; margin: 0; }
.pg { padding: 0; font-size: 10px; }
.head { display:flex; align-items:center; justify-content:space-between; background:#fff; color:#3E5923; padding:8px 12px; border-radius:6px; border-bottom:3px solid #A0C64B; }
.head img { height:38px; width:auto; } .head .t { text-align:right; font-size:10px; line-height:1.45; } .head .t b { font-size:13px; }
.kpis { display:grid; grid-template-columns:repeat(4,1fr); gap:8px; margin:10px 0; }
.kpi { background:#fff; border-radius:6px; padding:8px 10px; } .kpi small { color:#6b6b60; display:block; font-size:8.5px; } .kpi b { font-size:15px; color:#3E5923; }
.grid { display:grid; grid-template-columns: 1.7fr 1fr; gap:10px; align-items:start; }
.col { display:flex; flex-direction:column; gap:8px; }
.card { background:#fff; border-radius:6px; padding:9px 11px; break-inside:avoid; }
.ct { font-weight:700; color:#3E5923; font-size:10.5px; margin-bottom:6px; }
.mapa img { width:100%; height:auto; display:block; border-radius:3px; background:#F1F0E7; }
.nota { color:#6b6b60; font-style:italic; font-size:7.5px; margin-top:5px; }
.li { display:flex; justify-content:space-between; gap:8px; padding:3px 0; border-bottom:0.5px solid #EEEDE3; font-size:9px; } .li span { color:#6b6b60; } .li b { font-weight:600; text-align:right; }
.lg { display:flex; align-items:center; gap:6px; margin:3px 0; font-size:9px; } .lg i { width:14px; height:10px; display:inline-block; flex:none; }
.lg .v { width:38px; flex:none; } .lg .bar { flex:1; height:7px; background:#E3E2D6; } .lg .bar div { height:7px; background:#3E5923; } .lg .p { width:32px; text-align:right; flex:none; }
.tb { width:100%; border-collapse:collapse; font-size:8.5px; } .tb th { text-align:left; color:#6b6b60; font-weight:600; border-bottom:1px solid #D9D8CB; padding:3px 4px; } .tb td { padding:3px 4px; border-bottom:0.5px solid #EEEDE3; }
.foot { margin-top:10px; color:#6b6b60; font-size:8px; text-align:center; }
`;

export function imprimirHtml(corpo: string, titulo: string) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><base href="${location.origin}/"><title>${esc(titulo)}</title><style>${CSS}</style></head><body>${corpo}</body></html>`;
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument, win = iframe.contentWindow;
  if (!doc || !win) { iframe.remove(); return; }
  doc.open(); doc.write(html); doc.close();
  const imgs = [...doc.images];
  const prontas = Promise.all(imgs.map((im) => (im.complete ? Promise.resolve() : new Promise<void>((ok) => { im.onload = im.onerror = () => ok(); }))));
  void Promise.race([prontas, new Promise((ok) => setTimeout(ok, 8000))]).then(() => Promise.all(imgs.map((im) => im.decode().catch(() => undefined)))).then(() => {
    setTimeout(() => { win.focus(); win.print(); setTimeout(() => iframe.remove(), 3000); }, 300);
  });
}

