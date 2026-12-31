import { CSS_BARRA_FAZENDA, barraFazenda } from "./cores-fazenda";
import { NOME_FAZENDA } from "./relatorio-html";
import type { GeoTalhao } from "./adubacao";
import { casasHa } from "./area";
import { nomeCultura } from "./ajustes";
import { tituloPt } from "./alertas";
import { COR_JD, cabecalhoGms, escHtml as esc, nomeArquivoPdf } from "./brand";
import { abertosTexto, faltaTexto, feitoTexto, pctTexto, rotuloAbertos, talhoesTexto, tituloAndamento, nomeOperacao, type AndamentoFazenda, type OperacaoGeral } from "./andamento-dia";
import { COR_OP } from "./cores-operacao";
import { imgMaquina, plataformaDe, svgTalhao } from "./icones-relatorio";
import { META_USO, contraMedia, somaHa, somarMotor, type ResumoFazenda } from "./resumo-dia";
import { SISTEMAS, detalheDia, resumir, type LinhaSeletiva } from "./seletiva";

/** Relatório diário da fazenda em PDF: o que foi feito no dia, talhão por talhão e máquina por máquina. A4 paisagem, uma folha por fazenda quando cabe. */
export const NOME_OP: Record<string, string> = { COLHEITA: "Colheita", PLANTIO: "Plantio", PULVERIZACAO: "Pulverização", FERTILIZANTE: "Adubação", PREPARO_SOLO: "Preparo de solo" };
export { COR_OP };
export const ORDEM_OP = Object.keys(NOME_OP);
export const nomeOp = (atividade: string, cultura = "") => `${NOME_OP[atividade] ?? atividade}${cultura ? ` de ${nomeCultura(cultura).toLowerCase()}` : ""}`;
export const diaPorExtenso = (d: string) => { const t = new Date(`${d}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", timeZone: "UTC" }); return t[0]!.toUpperCase() + t.slice(1); };
export const horaCuiaba = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Cuiaba" }) : "—");

const n = (v: number, d = 0) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const nHa = (v: number) => n(v, casasHa(v));
const hm = (s: number) => { const m = Math.round(s / 60); return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`; };
const corUso = (v: number) => (Math.round(v) >= META_USO ? "#3E5923" : v >= 50 ? "#8A5A00" : "#C23B22");

export interface LinhaMaquina { nome: string; tipo: string; terceiro: boolean; ini: number | null; trabS: number | null; ociosoS: number | null; motorS: number | null; ha: number | null; litros: number | null }
/** Máquinas do dia numa lista só. A colheitadeira de terceiro que não manda o motor entra com a hora de início e a área. */
export function maquinasDoDia(r: ResumoFazenda): LinhaMaquina[] {
  const ini = new Map(r.colheita.map((c) => [c.maquina, c]));
  const l: LinhaMaquina[] = r.maquinas.map((m) => ({ nome: m.maquina, tipo: m.tipo, terceiro: Boolean(ini.get(m.maquina)?.parceiro), ini: ini.get(m.maquina)?.ini ?? null, trabS: m.trabS, ociosoS: m.ociosoS, motorS: m.motorS, ha: m.ha ?? ini.get(m.maquina)?.ha ?? null, litros: m.litros }));
  const ja = new Set(l.map((x) => x.nome));
  for (const c of r.colheita) if (!ja.has(c.maquina)) l.push({ nome: c.maquina, tipo: "Combine", terceiro: Boolean(c.parceiro), ini: c.ini, trabS: null, ociosoS: null, motorS: null, ha: c.ha, litros: null });
  const tipo = (x: LinhaMaquina) => `${x.ini == null ? 1 : 0}${x.nome.split(" ")[0]}`; // colheitadeiras primeiro, depois por tipo (PV, TR…)
  return l.sort((a, b) => tipo(a).localeCompare(tipo(b)) || (b.ha ?? 0) - (a.ha ?? 0) || (b.motorS ?? 0) - (a.motorS ?? 0));
}

const LINHA = 6.6, UTIL = 210 - 9 - 13 - 19; // mm: altura da linha e o que sobra da folha sem margens, cabeçalho e rodapé
const CARTOES = 25, ANDAMENTO = 24, TITULOS = 16, ALERTA = 5.2;

export interface OpcoesDiario { dia: string; /** hora do último dado, quando o relatório é do próprio dia */ ate: string | null; comparar: boolean; geradoEm: string; /** "Todas as fazendas" ou "Suas fazendas", na folha que compara */ escopo: string; /** plantio e colheita em curso, com o total de cada fazenda */ andamento?: AndamentoFazenda[]; /** as mesmas operações somando todas as fazendas, para a primeira folha */ geral?: OperacaoGeral[]; /** contornos dos talhões; sem eles o relatório sai com a bolinha da cor */ geo?: GeoTalhao[]; /** pulverização seletiva do dia; sem aplicação, o quadro não sai */ seletiva?: LinhaSeletiva[] }

function quadroSeletiva(rows: LinhaSeletiva[]): string {
  const t = resumir(rows), pct = (v: number | null) => (v == null ? "—" : `${n(v, 1)}%`);
  const linhas = rows.map((x) => { const d = detalheDia(x), s = SISTEMAS[d.sistema]; return `<tr><td class="l"><b>${esc(d.maquina)}</b></td><td class="l" style="color:${s.cor}"><b>${esc(s.nome)}</b></td><td class="l">${esc(d.talhoes)}</td><td>${nHa(d.ha)}</td><td>${nHa(d.haAplicada)}</td><td>${n(d.horas, 1)}</td><td>${d.taxaAlvo == null ? "—" : n(d.taxaAlvo)}</td><td>${d.taxaMedia == null ? "—" : n(d.taxaMedia, 1)}</td><td>${n(d.litros)}</td><td>${n(d.litrosPrevistos)}</td><td><b>${n(d.litrosEconomizados)}</b></td><td><b>${pct(d.economiaPct)}</b></td></tr>`; }).join("");
  return `<div class="card sel"><div class="ct">Pulverização seletiva · ${n(t.litrosEconomizados)} L de calda economizados (${pct(t.economiaPct)})</div><table class="tb"><thead><tr><th class="l">Máquina</th><th class="l">Sistema</th><th class="l">Talhões</th><th>Área (ha)</th><th>Aplicada (ha)</th><th>Horas</th><th>Taxa alvo (L/ha)</th><th>Taxa média (L/ha)</th><th>Calda usada (L)</th><th>Sem seletiva (L)</th><th>Economia (L)</th><th>Economia</th></tr></thead><tbody>${linhas}</tbody></table></div>`;
}

export function htmlRelatorioDiario(rs: ResumoFazenda[], o: OpcoesDiario): string {
  const folhas: string[] = [];
  const geo = o.geo ?? [];
  const cab = (escopo: string, extra = "") => cabecalhoGms({ titulo: escopo, sub: `Relatório diário · ${diaPorExtenso(o.dia)} de ${o.dia.slice(0, 4)}${o.ate ? ` · até ${o.ate}` : ""}${extra}`, meta: [["Gerado em", o.geradoEm]] });
  const folha = (c: string, corpo: string) => folhas.push(`<div class="pg">${c}${corpo}<div class="foot">Mecanização Agrícola GMS</div></div>`);

  if (rs.length > 1) {
    const ops = ORDEM_OP.filter((x) => rs.some((r) => somaHa(r, x) > 0)), tot = somarMotor(rs.flatMap((r) => r.maquinas));
    const lin = (nome: string, ha: (x: string) => number, uso: number | null, al: number, cls = "") => `<tr class="${cls}"><td class="l">${esc(nome)}</td>${ops.map((x) => `<td>${ha(x) > 0 ? nHa(ha(x)) : "—"}</td>`).join("")}<td style="color:${uso == null ? "#777" : corUso(uso)}"><b>${uso == null ? "—" : `${n(uso)}%`}</b></td><td${al ? ` style="color:#C23B22"` : ""}>${al ? `<b>${al}</b>` : "0"}</td></tr>`;
    const geral = (o.geral ?? []).map((g) => { const cor = COR_OP[g.atividade] ?? "#777"; return `<div class="an ge" style="border-left-color:${cor}"><div class="anp"><small>${esc(nomeOperacao(g))} · geral</small><b>${pctTexto(g.pct)}</b></div><div class="ani"><div class="anl"><b>${feitoTexto(g)}</b><b style="color:${g.falta < 0.5 ? "#3E5923" : "#8A5A00"}">${faltaTexto(g)}</b></div><div class="anb"><i style="width:${Math.max(1, Math.min(100, g.pct))}%;background:${cor}"></i></div>${g.fazendas.map((a) => `<div class="anl gef"><b>${esc(rs.find((r) => r.fazenda === a.fazenda)?.nome ?? NOME_FAZENDA[a.fazenda] ?? a.fazenda)}</b>${barraFazenda(a.fazenda, a.pct, 14)}<span><b>${pctTexto(a.pct)}</b>${a.abertos.length ? ` · ${rotuloAbertos(a)}: ${esc(abertosTexto(a, 3))}` : ""}</span><span>${faltaTexto(a)}</span></div>`).join("")}</div></div>`; }).join("");
    folha(cab(o.escopo),
      `${geral ? `<div class="ans">${geral}</div>` : ""}<div class="card"><table class="tb gr"><thead><tr><th class="l">Fazenda</th>${ops.map((x) => `<th style="box-shadow:inset 0 -3px 0 ${COR_OP[x]}">${NOME_OP[x]} (ha)</th>`).join("")}<th>Utilização</th><th>Alertas graves</th></tr></thead><tbody>${rs.map((r) => lin(r.nome, (x) => somaHa(r, x), somarMotor(r.maquinas).uso, r.alertas.length)).join("")}${lin("Total", (x) => rs.reduce((t, r) => t + somaHa(r, x), 0), tot.uso, rs.reduce((t, r) => t + r.alertas.length, 0), "tt")}</tbody></table></div>`);
  }

  for (const r of rs) {
    const m = somarMotor(r.maquinas), maq = maquinasDoDia(r), comInicio = r.colheita.length > 0;
    const colheu = new Set(r.colheita.map((c) => c.maquina)), plataforma = plataformaDe(r.atividades);
    const cartoes = r.atividades.map((a) => {
      const d = o.comparar ? contraMedia(a) : null;
      return `<div class="kc" style="border-left-color:${COR_OP[a.atividade] ?? "#777"}"><small>${esc(nomeOp(a.atividade, a.cultura))}</small><b>${nHa(a.ha)} ha</b><span>${d == null ? "" : `<i style="color:${d >= 0 ? "#3E5923" : "#C23B22"}">${d === 0 ? "igual à" : `${Math.abs(d)}% ${d > 0 ? "acima" : "abaixo"} da`} média de 7 dias</i>`}${a.maquinas} ${a.maquinas === 1 ? "máquina" : "máquinas"} · ${horaCuiaba(a.ini)} às ${horaCuiaba(a.fim)}</span></div>`;
    });
    if (m.uso != null) cartoes.push(`<div class="kc" style="border-left-color:${corUso(m.uso)}"><small>Utilização das máquinas</small><b style="color:${corUso(m.uso)}">${n(m.uso)}%</b><span>meta ${META_USO}% · ${hm(m.ociosoS)} paradas ligadas${m.litrosOcioso >= 1 ? ` · ${n(m.litrosOcioso)} L` : ""}</span></div>`);
    const fileiras = Math.max(1, Math.ceil(cartoes.length / 4));
    const al = r.alertas.slice(0, 5), hAlertas = al.length ? 11 + al.length * ALERTA + 3 : 0;
    const alertas = al.length ? `<div class="al"><div class="ct">${r.alertas.length === 1 ? "1 alerta grave" : `${r.alertas.length} alertas graves`}</div>${al.map((a) => `<div class="ali"><b>${esc(a.maquina.split(" - ")[0]!)}</b><span>${esc(tituloPt(a.descricao).texto)}</span><em>${horaCuiaba(a.inicio)}${a.vezes > 1 ? ` · ${a.vezes} vezes` : ""}</em></div>`).join("")}</div>` : "";

    const curso = (o.andamento ?? []).filter((a) => a.fazenda === r.fazenda), hCurso = Math.ceil(curso.length / 2) * ANDAMENTO;
    const andamento = curso.length ? `<div class="ans${curso.length > 1 ? " dois" : ""}">${curso.map((a) => { const cor = COR_OP[a.atividade] ?? "#777"; return `<div class="an" style="border-left-color:${cor}"><div class="anp"><small>${esc(tituloAndamento(a))}</small><b>${pctTexto(a.pct)}</b></div><div class="ani"><div class="anl"><b>${feitoTexto(a)}</b><b style="color:${a.falta < 0.5 ? "#3E5923" : "#8A5A00"}">${faltaTexto(a)}</b></div>${barraFazenda(a.fazenda, a.pct, 8)}<div class="anl anq"><span>${a.abertos.length ? `${rotuloAbertos(a)}: <b>${esc(abertosTexto(a, 3))}</b>` : ""}</span><span>${talhoesTexto(a)}</span></div></div></div>`; }).join("")}</div>` : "";

    const talhoes = r.talhoes.map((t) => `<tr><td class="l"><span class="ft">${svgTalhao(geo, r.fazenda, t.talhao, t.atividade, 26, 20) || `<i class="pt" style="background:${COR_OP[t.atividade] ?? "#777"}"></i>`}</span><b>${esc(t.talhao)}</b></td><td class="l">${esc(nomeOp(t.atividade, t.cultura))}</td><td>${nHa(t.ha)}</td><td>${t.concluido ? `<b style="color:#3E5923">concluído</b>` : t.falta != null && t.falta >= 2 ? `faltam ${nHa(t.falta)} ha` : ""}</td></tr>`);
    const maquinas = maq.map((x) => {
      const uso = x.motorS ? (100 * (x.trabS ?? 0)) / x.motorS : null;
      return `<tr><td class="l"><span class="fm">${imgMaquina(x.nome, x.tipo, 46, 20, colheu.has(x.nome) ? plataforma : null)}</span>${esc(x.nome)}${x.terceiro ? ` <span class="sub">terceiro</span>` : ""}</td>${comInicio ? `<td>${x.ini == null ? "" : `<b style="color:${x.ini >= 11 ? "#C23B22" : "#3E5923"}">${x.ini}h</b>`}</td>` : ""}<td>${x.ha == null ? "" : nHa(x.ha)}</td><td>${x.motorS == null ? "" : hm(x.motorS)}</td><td>${x.ociosoS == null ? "" : hm(x.ociosoS)}</td><td class="us">${uso == null ? "" : `<div class="br"><i style="width:${uso}%;background:${COR_JD.trabalho}"></i></div><b style="color:${corUso(uso)}">${n(uso)}%</b>`}</td><td>${x.litros == null ? "" : n(x.litros)}</td></tr>`;
    });
    const quadro = (t: string[], q: string[]) => `<div class="cols">${t.length ? `<div class="card"><div class="ct">Talhões trabalhados</div><table class="tb"><thead><tr><th class="l">Talhão</th><th class="l">Operação</th><th>Área (ha)</th><th>Situação</th></tr></thead><tbody>${t.join("")}</tbody></table></div>` : ""}${q.length ? `<div class="card mq"><div class="ct">Máquinas</div><table class="tb"><thead><tr><th class="l">Máquina</th>${comInicio ? "<th>Começou</th>" : ""}<th>ha</th><th>Motor ligado</th><th>Parada ligada</th><th>Utilização</th><th>Diesel (L)</th></tr></thead><tbody>${q.join("")}</tbody></table></div>` : ""}</div>`;

    const sel = (o.seletiva ?? []).filter((x) => x.fazenda === r.fazenda), hSel = sel.length ? 14 + sel.length * LINHA + 3 : 0;

    // primeira folha com os cartões; o que não couber continua nas seguintes, com o mesmo cabeçalho
    const livre = Math.floor((UTIL - hCurso - fileiras * CARTOES - hAlertas - hSel - TITULOS) / LINHA);
    // com o quadro da seletiva pode não sobrar espaço na primeira folha: aí talhões e máquinas começam na seguinte
    const cabem1 = sel.length ? (livre >= 4 ? livre : 0) : Math.max(4, livre), cabem = Math.floor((UTIL - TITULOS) / LINHA);
    const escopo = `Fazenda ${r.nome}`, pags = [0]; let de = cabem1; const maior = Math.max(talhoes.length, maquinas.length);
    while (de < maior) { pags.push(de); de += cabem; }
    pags.forEach((ini, i) => {
      const fim = i === 0 ? cabem1 : ini + cabem;
      folha(cab(escopo, pags.length > 1 ? ` · pág. ${i + 1}/${pags.length}` : ""), `${i === 0 ? `${andamento}<div class="ks">${cartoes.join("")}</div>${alertas}${sel.length ? quadroSeletiva(sel) : ""}` : ""}${quadro(talhoes.slice(ini, fim), maquinas.slice(ini, fim))}`);
    });
  }
  return `<div class="op rd">${folhas.join("")}</div>`;
}

export const nomeRelatorioDiario = (escopo: string, dia: string) => nomeArquivoPdf("Relatório diário", escopo, dia.split("-").reverse().join("-"));

export const CSS_DIARIO = `
${CSS_BARRA_FAZENDA}
.rd .pg { page-break-after:always; break-after:page; } .rd .pg:last-child { page-break-after:auto; break-after:auto; }
.rd .ans { margin-bottom:3mm; display:grid; grid-template-columns:1fr; gap:3mm; } .rd .ans.dois { grid-template-columns:1fr 1fr; }
.rd .an { height:21mm; box-sizing:border-box; display:flex; align-items:center; gap:6mm; background:#F4F6EA; border:1px solid #D9DEC4; border-left:2mm solid; border-radius:10px; padding:2mm 4mm; overflow:hidden; }
.rd .an.ge { height:auto; padding:2.5mm 4mm; } .rd .gef { font-size:10.5px; line-height:1.55; align-items:center; } .rd .gef > b { flex:0 0 24mm; } .rd .gef .bfz { flex:0 0 44mm; } .rd .gef > span:nth-of-type(1) { flex:1 1 0; overflow:hidden; text-overflow:ellipsis; }
.rd .bfz { height:14px; } .rd .ani > .bfz { margin:1.4mm 0; } .rd .bfz b { height:14px; line-height:14px; font-size:9px; }
.rd .anp { flex:none; } .rd .anp small { display:block; font-size:9.5px; color:#6b6b60; } .rd .anp > b { display:block; font-size:25px; line-height:1.15; color:#3E5923; } .rd .ani { flex:1 1 0; min-width:0; }
.rd .anl { display:flex; justify-content:space-between; gap:4mm; font-size:12px; white-space:nowrap; } .rd .anq { font-size:9.5px; color:#55554b; } .rd .dois .anl { font-size:10.5px; } .rd .dois .anq { font-size:8.5px; white-space:normal; }
.rd .anb { position:relative; height:9px; border-radius:5px; background:#DEDFCF; margin:1.6mm 0; } .rd .anb i { position:absolute; left:0; top:0; height:9px; border-radius:5px; }
.rd .ks { display:grid; grid-template-columns:repeat(4,1fr); gap:3mm; margin-bottom:3mm; }
.rd .kc { height:22mm; box-sizing:border-box; background:#FAF9F4; border:1px solid #E3E0D3; border-left:2mm solid; border-radius:10px; padding:2.6mm 3.5mm; overflow:hidden; }
.rd .kc small { display:block; font-size:9.5px; color:#6b6b60; } .rd .kc b { display:block; font-size:21px; line-height:1.15; color:#3E5923; margin:1px 0 2px; } .rd .kc span { display:block; font-size:8.5px; color:#6b6b60; } .rd .kc i { display:block; font-style:normal; font-weight:700; }
.rd .al { background:#FBE9E5; border:1px solid #E5B3A8; border-radius:10px; padding:2.6mm 3.5mm; margin-bottom:3mm; } .rd .al .ct { color:#8F2A16; margin-bottom:1mm; }
.rd .ali { display:flex; gap:3mm; font-size:9.5px; height:5.2mm; align-items:center; } .rd .ali em { font-style:normal; color:#6b6b60; }
.rd .sel { margin-bottom:3mm; }
.rd .cols { display:flex; gap:3mm; align-items:flex-start; } .rd .cols .card { flex:1 1 0; min-width:0; } .rd .cols .mq { flex:1.5 1 0; }
.rd .tb { font-size:9.5px; } .rd .tb th { height:6mm; padding:0 6px; text-align:right; box-sizing:border-box; } .rd .tb td { height:6.6mm; padding:0 6px; text-align:right; box-sizing:border-box; white-space:nowrap; } .rd .tb .l { text-align:left; }
.rd .gr { font-size:12px; } .rd .gr th { height:9mm; padding:0 10px; } .rd .gr td { height:9mm; padding:0 10px; } .rd .tt td { font-weight:700; background:#EDEBDD; }
.rd .ft, .rd .fm { display:inline-block; vertical-align:middle; line-height:0; margin-right:6px; text-align:center; } .rd .ft { width:26px; } .rd .fm { width:46px; } .rd .ft .pt { margin:0; }
.rd .pt { display:inline-block; width:7px; height:7px; border-radius:50%; margin-right:5px; } .rd .sub { color:#6b6b60; font-size:8px; }
.rd .us { min-width:30mm; } .rd .us b { display:inline-block; width:9mm; text-align:right; } .rd .br { position:relative; display:inline-block; width:17mm; height:5px; border-radius:3px; background:#E3E2D6; vertical-align:middle; margin-right:1mm; text-align:left; } .rd .br i { position:absolute; left:0; top:0; height:5px; border-radius:3px; }
`;
