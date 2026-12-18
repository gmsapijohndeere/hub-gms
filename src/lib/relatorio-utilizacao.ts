import type { UtilizacaoDia } from "./utilizacao";
import { COR_JD, CSS_CABECALHO_GMS, cabecalhoGms, escHtml as esc } from "./brand";

/** Relatório "Utilização por estado" das máquinas (aba Analisar › Máquinas), A4 paisagem no padrão GMS. */

const f = (v: number | null | undefined, d = 1) => (v == null || !Number.isFinite(v) ? "–" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const br = (iso: string) => iso.split("-").reverse().join("/");
const hm = (seg: number) => { const m = Math.round(seg / 60), h = Math.floor(m / 60); return h > 0 ? `${h} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`; };
const POR_PAGINA = 17;
const PADRAO = 70;

type Maq = { nome: string; tipo: string; fazenda: string; dias: number; t: number; tr: number; o: number; lt: number; vt: number };

function porMaquina(rows: UtilizacaoDia[]): Maq[] {
  const m = new Map<string, Maq & { vs: number }>();
  for (const r of rows) {
    const x = m.get(r.principalId) ?? { nome: r.maquina, tipo: r.tipo, fazenda: r.fazenda, dias: 0, t: 0, tr: 0, o: 0, lt: 0, vt: 0, vs: 0 };
    x.dias += 1; x.t += r.trabalhandoS; x.tr += r.transporteS; x.o += r.ociosoS; x.lt += r.combTrabalhandoL ?? 0; x.vs += (r.velTrabalhandoKmh ?? 0) * r.trabalhandoS;
    m.set(r.principalId, x);
  }
  return [...m.values()].map((x) => ({ ...x, vt: x.t > 0 ? x.vs / x.t : 0 })).filter((x) => x.t + x.tr + x.o > 0);
}

const barra = (t: number, tr: number, o: number, alt = 14) => {
  const tot = t + tr + o; if (!tot) return "";
  const seg = (v: number, cor: string) => { const p = (100 * v) / tot; return p > 0 ? `<div style="width:${p}%;background:${cor}">${p >= 7 ? `${f(p, 0)}%` : ""}</div>` : ""; };
  return `<div class="ub" style="height:${alt}px">${seg(t, COR_JD.trabalho)}${seg(tr, COR_JD.transporte)}${seg(o, COR_JD.ocioso)}<i style="left:${PADRAO}%"></i></div>`;
};

export function htmlUtilizacaoMaquinas(rows: UtilizacaoDia[], o: { ini: string; fim: string; escopo: string }): string {
  const maq = porMaquina(rows).sort((a, b) => b.t / (b.t + b.tr + b.o) - a.t / (a.t + a.tr + a.o));
  const T = maq.reduce((s, x) => s + x.t, 0), TR = maq.reduce((s, x) => s + x.tr, 0), O = maq.reduce((s, x) => s + x.o, 0);
  const LT = maq.reduce((s, x) => s + x.lt, 0), TOT = T + TR + O;
  const dias = new Set(rows.map((r) => r.dia)).size;
  const ate = o.ini === o.fim ? br(o.ini) : `${br(o.ini)} a ${br(o.fim)}`;
  const cab = (sub: string) => cabecalhoGms({ titulo: "Utilização das máquinas", sub, meta: [["Início do período", br(o.ini)], ["Fim do período", br(o.fim)]] });
  const kpis: [string, string][] = [["Máquinas", String(maq.length)], ["Dias com dados", String(dias)], ["Horas trabalhando", `${f(T / 3600, 0)} h`], ["Utilização média", TOT ? `${f((100 * T) / TOT, 1)}%` : "–"], ["Diesel trabalhando", `${f(LT, 0)} L`]];
  const estados = [["Trabalhando", COR_JD.trabalho, T], ["Transporte", COR_JD.transporte, TR], ["Ocioso", COR_JD.ocioso, O]] as const;
  const resumo = `<div class="ukp">${kpis.map(([k, v]) => `<div class="ucd"><small>${k}</small><b>${v}</b></div>`).join("")}</div>
<div class="ucd" style="margin-top:12px"><div class="uct">Utilização por estado · ${esc(o.escopo || "todas as máquinas")} · ${ate}</div>
${TOT ? barra(T, TR, O, 30) : "<p>Sem dados de utilização neste período.</p>"}
<table class="utb" style="margin-top:12px"><thead><tr><th class="l">Estado de trabalho</th><th>Horário</th><th>Média por máquina</th><th>Percentual</th></tr></thead><tbody>
${estados.map(([n, c, v]) => `<tr><td class="l"><i class="ud" style="background:${c}"></i>${n}</td><td>${hm(v)}</td><td>${maq.length ? hm(v / maq.length) : "–"}</td><td>${TOT ? f((100 * v) / TOT, 1) + "%" : "–"}</td></tr>`).join("")}
<tr class="utot"><td class="l">Total</td><td>${hm(TOT)}</td><td>${maq.length ? hm(TOT / maq.length) : "–"}</td><td>100%</td></tr></tbody></table></div>`;
  const paginas: string[] = [`<section class="up">${cab(`Resumo · ${o.escopo || "todas as máquinas"}`)}${resumo}</section>`];
  for (let i = 0; i < maq.length; i += POR_PAGINA) {
    const parte = maq.slice(i, i + POR_PAGINA);
    const lin = parte.map((x) => {
      const tot = x.t + x.tr + x.o;
      return `<tr><td class="l"><em>${esc(x.fazenda || "--")}</em><b>${esc(x.nome)}</b></td><td>${x.dias}</td><td style="width:42%;padding:3px 8px">${barra(x.t, x.tr, x.o)}</td><td>${hm(x.t)}</td><td>${hm(x.tr)}</td><td>${hm(x.o)}</td><td>${f((100 * x.t) / tot, 1)}%</td><td>${f(x.lt, 0)}</td><td>${f(x.vt)}</td></tr>`;
    }).join("");
    paginas.push(`<section class="up">${cab(`Utilização por máquina · ${i + 1} a ${i + parte.length} de ${maq.length}`)}
<table class="utb"><thead><tr><th class="l">Máquina</th><th>Dias</th><th class="l">Trabalhando · Transporte · Ocioso</th><th>Trabalhando</th><th>Transporte</th><th>Ocioso</th><th>Utilização</th><th>Diesel trab. (L)</th><th>km/h trab.</th></tr></thead><tbody>${lin}</tbody></table>
<div class="uleg"><span><i style="background:${COR_JD.trabalho}"></i>Trabalhando</span><span><i style="background:${COR_JD.transporte}"></i>Transporte</span><span><i style="background:${COR_JD.ocioso}"></i>Ocioso</span><span><i class="ul"></i>Padrão GMS ${PADRAO}%</span></div></section>`);
  }
  return `<div class="ut">${paginas.join("")}</div>`;
}

export const CSS_UTILIZACAO = `
@page { size: A4 landscape; margin: 0; }
html, body { font-family: Gilroy, Montserrat, Poppins, 'Helvetica Neue', Arial, sans-serif; background:#F1F0E7 !important; color:#222; margin:0; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
${CSS_CABECALHO_GMS}
.ut .up { width:297mm; height:210mm; box-sizing:border-box; padding:9mm 11mm 8mm; background:#F1F0E7; position:relative; overflow:hidden; page-break-after:always; break-after:page; font-size:10px; }
.ut .up:last-child { page-break-after:auto; break-after:auto; }
.ut .gh { margin-bottom:12px; }
.ut .ukp { display:grid; grid-template-columns:repeat(5,1fr); gap:10px; }
.ut .ucd { background:#FAF9F4; border:1px solid #E3E0D3; border-radius:10px; padding:10px 14px; }
.ut .ucd small { display:block; color:#6b6b60; font-size:9px; } .ut .ucd b { font-size:20px; color:#222; }
.ut .uct { font-weight:800; color:#3E5923; font-size:12px; margin-bottom:8px; }
.ut .ub { position:relative; display:flex; border-radius:5px; overflow:hidden; }
.ut .ub>div { display:flex; align-items:center; justify-content:center; color:#fff; font-weight:700; font-size:9px; white-space:nowrap; overflow:hidden; }
.ut .ub>i { position:absolute; top:0; bottom:0; border-left:1.5px dashed #222; }
.ut .utb { width:100%; border-collapse:collapse; font-size:9.5px; }
.ut .utb th { background:#3E5923; color:#fff; font-weight:600; padding:5px 8px; text-align:right; font-size:9px; }
.ut .utb td { padding:3.5px 8px; text-align:right; border-bottom:1px solid #E3E2D4; }
.ut .utb th.l, .ut .utb td.l { text-align:left; }
.ut .utb td.l em { font-style:normal; font-size:8px; font-weight:700; color:#3E5923; background:#DDE5C2; border-radius:3px; padding:1px 5px; margin-right:8px; display:inline-block; min-width:16px; text-align:center; }
.ut .utot td { font-weight:800; border-top:2px solid #3E5923; border-bottom:0; }
.ut .ud { display:inline-block; width:10px; height:10px; border-radius:50%; margin-right:7px; vertical-align:-1px; }
.ut .uleg { display:flex; gap:16px; font-size:9.5px; margin-top:10px; } .ut .uleg i { display:inline-block; width:11px; height:11px; border-radius:3px; margin-right:5px; vertical-align:-2px; } .ut .uleg i.ul { background:transparent; border-left:1.5px dashed #222; border-radius:0; width:0; height:11px; margin-right:8px; }
`;
