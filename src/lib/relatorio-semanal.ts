import type { MaqRel } from "./relatorio";
import type { UtilizacaoDia } from "./utilizacao";

/** Relatório operacional semanal (Pulverização e Adubação): cálculo + HTML no layout do modelo aprovado. */

export const FAZ: Record<string, string> = { AL: "Faz Aliança", CR: "Faz Cristalina", MJ: "Faz Maria José", SM: "Faz Santa Maria", UI: "Faz Uirapuru", VS: "Faz Vale do Sol" };
export const ORDEM = ["AL", "CR", "MJ", "SM", "UI", "VS", ""];
export const PADRAO = 70;
const LARGURA_M = 30.6;
/** Cores dos estados da John Deere (as mesmas da aba Utilização por estado). */
export const COR_JD = { trabalho: "#4FB233", transporte: "#7A7A7A", ocioso: "#EE8A2E" };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const f = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(v) ? "-" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
export const br = (iso: string) => iso.split("-").reverse().join("/");

export type MaqSem = {
  nome: string; serial: string; grupo: "PV" | "TR"; fazenda: string;
  hTrab: number; hTot: number; vel: number | null; litrosTrab: number; litrosTot: number;
  ha: number; temDados: boolean; ef: number | null; lha: number | null; rs: number | null;
  ut: number | null; pT: number; pTr: number; pO: number;
  /** Distribuidores 400R DN: a John Deere entrega a utilização do motor inconsistente, então ficam fora do gráfico e da média de utilização. */
  foraUtil: boolean;
};

export type Agg = { ha: number; horas: number; ef: number | null; vel: number | null; lha: number | null; rs: number | null; dieselSem: number; ut: number | null; trab: number; sem: number };

export function montarMaquinas(roster: MaqRel[], util: UtilizacaoDia[], diesel: number): MaqSem[] {
  const porSerial = new Map<string, { t: number; tr: number; o: number; vel: number; lt: number; ltot: number }>();
  for (const u of util) {
    if (u.grosso) continue;
    const a = porSerial.get(u.serial) ?? { t: 0, tr: 0, o: 0, vel: 0, lt: 0, ltot: 0 };
    a.t += u.trabalhandoS; a.tr += u.transporteS; a.o += u.ociosoS;
    a.vel += (u.velTrabalhandoKmh ?? 0) * u.trabalhandoS;
    a.lt += u.combTrabalhandoL ?? 0;
    a.ltot += (u.combTrabalhandoL ?? 0) + (u.combTransporteL ?? 0) + (u.combOciosoL ?? 0);
    porSerial.set(u.serial, a);
  }
  return roster.map((m) => {
    const a = porSerial.get(m.serial);
    const hTrab = (a?.t ?? 0) / 3600, hTot = a ? (a.t + a.tr + a.o) / 3600 : 0;
    const vel = a && a.t > 0 ? a.vel / a.t : null;
    const ha = vel != null ? (hTrab * vel * LARGURA_M) / 10 : 0;
    const temDados = hTrab > 0 && vel != null && ha > 0;
    const lha = temDados && a ? a.lt / ha : null;
    const pc = (x: number) => (hTot > 0 ? (100 * x) / 3600 / hTot : 0);
    return {
      nome: m.maquina, serial: m.serial, grupo: m.grupo === "PULVERIZADOR" ? "PV" : "TR", fazenda: m.fazenda,
      hTrab, hTot, vel, litrosTrab: a?.lt ?? 0, litrosTot: a?.ltot ?? 0, ha, temDados,
      ef: temDados ? ha / hTrab : null, lha, rs: lha != null ? lha * diesel : null,
      ut: hTot > 0 && temDados ? (100 * hTrab) / hTot : null, pT: pc(a?.t ?? 0), pTr: pc(a?.tr ?? 0), pO: pc(a?.o ?? 0),
      foraUtil: /400R/.test(m.maquina),
    };
  });
}

export function agregar(g: MaqSem[], diesel: number): Agg {
  const com = g.filter((m) => m.temDados);
  const ha = com.reduce((s, m) => s + m.ha, 0);
  const horas = com.reduce((s, m) => s + m.hTrab, 0);
  const lt = com.reduce((s, m) => s + m.litrosTrab, 0);
  const ltot = com.reduce((s, m) => s + m.litrosTot, 0);
  const vel = horas > 0 ? com.reduce((s, m) => s + (m.vel ?? 0) * m.hTrab, 0) / horas : null;
  const u = com.filter((m) => !m.foraUtil && m.hTot > 0);
  const hT = u.reduce((s, m) => s + m.hTot, 0), hW = u.reduce((s, m) => s + m.hTrab, 0);
  const lha = ha > 0 ? lt / ha : null;
  return { ha, horas, ef: horas > 0 ? ha / horas : null, vel, lha, rs: lha != null ? lha * diesel : null, dieselSem: ltot * diesel, ut: hT > 0 ? (100 * hW) / hT : null, trab: com.length, sem: g.length - com.length };
}

const fazendasDe = (g: MaqSem[]) => ORDEM.filter((z) => g.some((m) => m.fazenda === z));
const nomeFaz = (z: string) => (z ? FAZ[z] : "Sem fazenda");

function pagina(corpo: string, sub: string, ini: string, fim: string, diesel: number, nota: string): string {
  const d = new Date(fim + "T12:00:00");
  const a = d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1;
  return `<section class="sp">
<svg class="deco" viewBox="0 0 400 400" aria-hidden="true"><circle cx="300" cy="100" r="190" fill="none" stroke="#E3E2D2" stroke-width="1.2"/><circle cx="330" cy="70" r="140" fill="none" stroke="#E7E6D8" stroke-width="1"/></svg>
<header class="sh"><img src="/gms-logo.png" alt="GMS Agronegócios"><div class="sv"></div>
<div class="st"><div class="stt">PULVERIZAÇÃO E ADUBAÇÃO ${a}/${a + 1}</div><div class="sss">${esc(sub)}</div></div>
<div class="sm"><span>Início do período</span><b>${br(ini)}</b></div><div class="sm"><span>Fim do período</span><b>${br(fim)}</b></div><div class="sm"><span>Diesel</span><b>R$ ${f(diesel)}</b></div></header>
${corpo}
<footer class="sf"><span>Lembrando: os dados vêm do Operations Center e podem apresentar pequenas divergências em relação aos apontamentos de campo. Área e eficiência estimadas pela velocidade de trabalho e largura de ${f(LARGURA_M, 1)} m.${nota ? `<br>${esc(nota)}` : ""}</span><span>Mecanização Agrícola GMS</span></footer>
</section>`;
}

function cartao(g: MaqSem[], c: Agg, rotulo: string, sub: string): string {
  const com = g.filter((m) => m.temDados);
  const melhorUt = com.filter((m) => m.ut != null && !m.foraUtil).sort((a, b) => (b.ut ?? 0) - (a.ut ?? 0))[0];
  const melhorEf = com.filter((m) => m.ef != null).sort((a, b) => (b.ef ?? 0) - (a.ef ?? 0))[0];
  const melhorRs = com.filter((m) => m.rs != null).sort((a, b) => (a.rs ?? 0) - (b.rs ?? 0))[0];
  const kpis: [string, string][] = [["Horas trabalhadas", `${f(c.horas, 0)}<small> h</small>`], ["Ef. operacional média", `${f(c.ef)}<small> ha/h</small>`], ["Custo por hectare", `R$ ${f(c.rs)}`],
    ["Velocidade média", `${f(c.vel)}<small> km/h</small>`], ["Consumo de diesel", `${f(c.lha)}<small> l/ha</small>`], ["Diesel na semana", `R$ ${f(c.dieselSem, 0)}`]];
  const camp: [string, string | undefined, string][] = [
    ["Melhor utilização do motor", melhorUt?.nome, melhorUt?.ut != null ? `${f(melhorUt.ut, 1)}% trabalhando` : ""],
    ["Maior ef. operacional", melhorEf?.nome, melhorEf?.ef != null ? `${f(melhorEf.ef)} ha/h` : ""],
    ["Menor custo por hectare", melhorRs?.nome, melhorRs?.rs != null ? `R$ ${f(melhorRs.rs)}/ha` : ""]];
  return `<div class="sc">
<div class="scg"><b>${rotulo}</b> <span>${sub}</span></div>
<div class="sbig">${f(c.ha, 0)} <small>ha estimados na semana</small></div>
<div class="skp">${kpis.map(([k, v]) => `<div><div class="sk">${k}</div><div class="sv2">${v}</div></div>`).join("")}</div>
<div class="sut"><span>Utilização das máquinas que trabalharam</span><b>${f(c.ut, 1)}%</b></div>
<div class="sbar"><div style="width:${Math.min(c.ut ?? 0, 100)}%"></div><i style="left:${PADRAO}%"></i></div>
<div class="sk sfl"><span>Padrão GMS: ${PADRAO}%</span><span>${c.trab} trabalhando · ${c.sem} sem dados</span></div>
<div class="sch">CAMPEÕES DE EFICIÊNCIA</div>
<div class="scp">${camp.map(([k, m, v]) => `<div><div class="sk">${k}</div><b>${esc(m ?? "-")}</b><div class="sk">${v}</div></div>`).join("")}</div>
</div>`;
}

function tabelaResumo(g: MaqSem[], diesel: number): string {
  const lin = fazendasDe(g).map((z) => {
    const l = g.filter((m) => m.fazenda === z);
    const t = agregar(l, diesel);
    return [
      `<tr class="sfz"><td>${nomeFaz(z)}</td><td>${f(t.ha)}</td><td>${f(t.vel)}</td><td>${f(t.ef)}</td><td>${f(t.lha)}</td><td>${f(t.rs)}</td></tr>`,
      ...l.map((m) => (m.temDados
        ? `<tr><td class="ind">${esc(m.nome)}</td><td>${f(m.ha)}</td><td>${f(m.vel)}</td><td>${f(m.ef)}</td><td>${f(m.lha)}</td><td>${f(m.rs)}</td></tr>`
        : `<tr><td class="ind">${esc(m.nome)}</td><td colspan="5" class="sem"><i>Sem dados no período</i></td></tr>`)),
    ].join("");
  }).join("");
  const t = agregar(g, diesel);
  return `<div class="ssec"><b>Resumo operacional</b> <span>médias só das máquinas que trabalharam, ponderadas pelas horas</span></div>
<table class="stab"><thead><tr><th class="l">Fazenda / máquina</th><th>Área estimada (ha)</th><th>Vel. (km/h)</th><th>Ef. (ha/h)</th><th>Consumo (l/ha)</th><th>R$/ha</th></tr></thead>
<tbody>${lin}<tr class="stot"><td>Total</td><td>${f(t.ha)}</td><td>${f(t.vel)}</td><td>${f(t.ef)}</td><td>${f(t.lha)}</td><td>${f(t.rs)}</td></tr></tbody></table>`;
}

function graficoUtil(g: MaqSem[]): string {
  const l = g.filter((m) => m.temDados && m.ut != null && !m.foraUtil && m.hTot > 0).sort((a, b) => (b.ut ?? 0) - (a.ut ?? 0));
  const seg = (v: number, cor: string, txt: string) => (v > 0 ? `<div style="width:${v}%;background:${cor};color:${txt}">${v >= 6 ? `${f(v, 1)}%` : ""}</div>` : "");
  const barras = l.map((m) => {
    const abaixo = (m.ut ?? 0) < PADRAO;
    const nome = m.nome;
    return `<div class="sub"><span class="sul"><em class="${abaixo ? "ab" : ""}">${m.fazenda || "--"}</em><span class="${abaixo ? "ab" : ""}">${esc(nome)}</span></span><div class="subar">${seg(m.pT, COR_JD.trabalho, "#fff")}${seg(m.pTr, COR_JD.transporte, "#fff")}${seg(m.pO, COR_JD.ocioso, "#fff")}</div></div>`;
  }).join("");
  const vazio = l.length === 0 ? `<p class="sem">Sem dados de utilização do motor no período.</p>` : "";
  return `<div class="ssec"><b>Utilização da máquina</b> <span>linha tracejada no padrão GMS de ${PADRAO}% trabalhando</span></div>
<div class="sgraf">${barras}${vazio}<i class="slin" style="left:${PADRAO}%"></i></div>
<div class="sleg"><span><i style="background:${COR_JD.trabalho}"></i>Trabalhando</span><span><i style="background:${COR_JD.transporte}"></i>Transporte</span><span><i style="background:${COR_JD.ocioso}"></i>Ocioso</span><span><i class="ab2"></i>Abaixo do padrão</span></div>`;
}

export function htmlSemanal(maq: MaqSem[], ini: string, fim: string, diesel: number): string {
  const pv = maq.filter((m) => m.grupo === "PV"), tr = maq.filter((m) => m.grupo === "TR");
  const cPv = agregar(pv, diesel), cTr = agregar(tr, diesel);
  const faz = ORDEM.filter((z) => maq.some((m) => m.fazenda === z));
  const linhas = faz.map((z) => {
    const a = pv.filter((m) => m.fazenda === z), b = tr.filter((m) => m.fazenda === z);
    const ta = agregar(a, diesel), tb = agregar(b, diesel);
    return `<tr><td class="l">${nomeFaz(z)}</td><td>${f(ta.ha, 0)}</td><td>${f(ta.rs)}</td><td>${ta.trab}/${a.length}</td><td>${f(tb.ha, 0)}</td><td>${f(tb.rs)}</td><td>${tb.trab}/${b.length}</td></tr>`;
  }).join("");
  const p1 = `<div class="s2">${cartao(pv, cPv, "PULVERIZADORES", "Pulverização")}${cartao(tr, cTr, "DISTRIBUIDORES", "Adubação")}</div>
<table class="stab s1"><thead><tr><th rowspan="2" class="l">Fazenda</th><th colspan="3" class="gr">Pulverizadores</th><th colspan="3" class="gr">Distribuidores</th></tr>
<tr><th>Área (ha)</th><th>R$/ha</th><th>Máq. trab.</th><th>Área (ha)</th><th>R$/ha</th><th>Máq. trab.</th></tr></thead>
<tbody>${linhas}<tr class="stot"><td class="l">Total</td><td>${f(cPv.ha, 0)}</td><td>${f(cPv.rs)}</td><td>${cPv.trab}/${pv.length}</td><td>${f(cTr.ha, 0)}</td><td>${f(cTr.rs)}</td><td>${cTr.trab}/${tr.length}</td></tr></tbody></table>`;
  const p2 = `<div class="s2 s2b"><div>${tabelaResumo(pv, diesel)}</div><div>${graficoUtil(pv)}</div></div>`;
  const temFora = tr.some((m) => m.foraUtil);
  const p3 = `<div class="s2 s2b"><div>${tabelaResumo(tr, diesel)}</div><div>${graficoUtil(tr)}</div></div>`;
  return `<div class="sem">${pagina(p1, "Resumo operacional da semana", ini, fim, diesel, "")}${pagina(p2, "Pulverizadores — Pulverização", ini, fim, diesel, "")}${pagina(p3, "Distribuidores — Adubação", ini, fim, diesel, temFora ? "Distribuidores 400R DN fora do gráfico e da média de utilização: dados de utilização do motor inconsistentes no Operations Center." : "")}</div>`;
}

/** Nome sugerido ao salvar: "Relatorio Operacional GMS - Pulverizacao e Adubacao - 07-12-2026 a 13-12-2026". */
export const nomeArquivoSemanal = (ini: string, fim: string) =>
  `Relatorio Operacional GMS - Pulverizacao e Adubacao - ${br(ini).replace(/\//g, "-")} a ${br(fim).replace(/\//g, "-")}`;

export const CSS_SEMANAL = `
@page { size: A4 landscape; margin: 0; }
html, body { background:#F1F0E7 !important; margin:0; }
.sem { font-family: Outfit, Gilroy, Montserrat, 'Helvetica Neue', Arial, sans-serif; color:#222; }
.sem .sp { width:297mm; height:210mm; box-sizing:border-box; padding:9mm 11mm 8mm; background:#F1F0E7; position:relative; overflow:hidden; page-break-after:always; break-after:page; }
.sem .sp:last-child { page-break-after:auto; break-after:auto; }
.sem .deco { position:absolute; right:-10mm; top:-20mm; width:150mm; height:150mm; pointer-events:none; }
.sem .sh { position:relative; display:flex; align-items:center; gap:12px; margin-bottom:10px; }
.sem .sh img { height:42px; width:auto; }
.sem .sv { width:1px; align-self:stretch; background:#D3D2C3; margin:0 6px; }
.sem .st { flex:1; }
.sem .stt { font-size:23px; font-weight:800; color:#3E5923; line-height:1.05; }
.sem .sss { font-size:13px; color:#444; margin-top:3px; }
.sem .sm { text-align:right; display:flex; flex-direction:column; font-size:9px; color:#777; margin-left:8px; }
.sem .sm b { font-size:13px; color:#222; }
.sem .s2 { position:relative; display:grid; grid-template-columns:1fr 1fr; gap:14px; }
.sem .s2b { grid-template-columns:1.02fr .98fr; gap:18px; margin-top:6px; }
.sem .sc { background:#FAF9F4; border:1px solid #E3E0D3; border-radius:10px; padding:11px 14px; }
.sem .scg b { color:#3E5923; font-weight:800; font-size:12px; } .sem .scg span { color:#777; font-size:10px; }
.sem .sbig { font-size:36px; font-weight:800; margin:6px 0 8px; line-height:1; } .sem .sbig small { font-size:12px; font-weight:400; color:#555; }
.sem .skp { display:grid; grid-template-columns:repeat(3,1fr); gap:6px 12px; }
.sem .skp>div { border-top:1px solid #E3E0D3; padding-top:5px; }
.sem .sk { font-size:8.5px; color:#777; } .sem .sv2 { font-size:15px; font-weight:700; } .sem .sv2 small { font-size:9px; font-weight:400; color:#555; }
.sem .sut { display:flex; justify-content:space-between; align-items:baseline; margin-top:10px; font-size:10px; } .sem .sut b { color:#7A5A1A; font-size:15px; }
.sem .sbar { position:relative; height:10px; background:#E1DFD2; border-radius:5px; margin:4px 0; } .sem .sbar>div { height:10px; border-radius:5px; background:${COR_JD.trabalho}; }
.sem .sbar>i, .sem .slin { position:absolute; border-left:1.5px dashed #222; top:-4px; bottom:-4px; }
.sem .sfl { display:flex; justify-content:space-between; }
.sem .sch { margin:11px 0 4px; font-size:10px; font-weight:800; color:#3E5923; }
.sem .scp { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; }
.sem .scp>div { border-left:2px solid #E1B75A; padding:2px 0 2px 8px; font-size:11px; } .sem .scp b { display:block; margin:1px 0; font-size:12px; }
.sem .stab { width:100%; border-collapse:collapse; font-size:9.5px; }
.sem .s1 { margin-top:14px; }
.sem .stab th { background:#3E5923; color:#fff; font-weight:600; padding:4px 7px; text-align:right; font-size:9px; }
.sem .stab th.l, .sem .stab td.l { text-align:left; } .sem .stab th.gr { text-align:center; border-left:1px solid #F1F0E7; }
.sem .stab td { padding:3px 7px; text-align:right; border-bottom:1px solid #E3E2D4; } .sem .stab td:first-child { text-align:left; }
.sem .stab td.ind { padding-left:16px; }
.sem .sfz td { font-weight:700; background:#E7EBD3; }
.sem .stot td { font-weight:800; border-top:2px solid #3E5923; border-bottom:0; }
.sem .sem i { color:#888; font-size:9px; } .sem p.sem { font-size:10px; color:#777; }
.sem .ssec { font-size:13px; margin:2px 0 8px; } .sem .ssec b { font-weight:800; } .sem .ssec span { font-size:9.5px; color:#777; margin-left:6px; }
.sem .sgraf { position:relative; margin-left:132px; }
.sem .sub { position:relative; display:flex; align-items:center; margin:0 0 3.4px; height:14px; font-size:9.5px; }
.sem .sul { position:absolute; left:-132px; width:128px; display:flex; align-items:center; gap:7px; }
.sem .sul em { font-style:normal; font-size:8px; font-weight:700; color:#3E5923; background:#DDE5C2; border-radius:3px; padding:1px 4px; min-width:14px; text-align:center; }
.sem .ab { font-weight:800; } .sem .sul em.ab { outline:1px solid #222; }
.sem .subar { display:flex; flex:1; height:14px; border-radius:4px; overflow:hidden; }
.sem .subar>div { font-size:8px; font-weight:700; display:flex; align-items:center; justify-content:center; overflow:hidden; white-space:nowrap; }
.sem .slin { top:-3px; bottom:0; }
.sem .sleg { display:flex; gap:16px; font-size:9.5px; margin-top:12px; } .sem .sleg i { display:inline-block; width:11px; height:11px; border-radius:3px; margin-right:5px; vertical-align:-2px; }
.sem .sleg i.ab2 { background:transparent; border:1px solid #222; }
.sem .sf { position:absolute; left:11mm; right:11mm; bottom:7mm; display:flex; justify-content:space-between; gap:20px; font-size:8px; color:#777; }
.sem .sf span:first-child { max-width:210mm; }
@media print { .sem .sp { margin:0; } * { -webkit-print-color-adjust:exact; print-color-adjust:exact; } }
`;
