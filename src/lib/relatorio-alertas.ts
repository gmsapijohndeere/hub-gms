import { CAT, situacaoDe, tipoMaquina, tituloPt, type Cat, type GrupoAlerta } from "./alertas";
import { CSS_CABECALHO_GMS, cabecalhoGms, escHtml as esc } from "./brand";
import { NOME_FAZENDA } from "./relatorio-html";

/** Relatório de alertas das máquinas (geral ou por fazenda), A4 paisagem no padrão GMS. */

const TZ = "America/Cuiaba";
const dh = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const nomeFaz = (c: string) => (c ? NOME_FAZENDA[c] ?? c : "Sem fazenda");
const POR_PAGINA = 15;
const FAZ_ORDEM = ["AL", "CR", "MJ", "SM", "UI", "VS"];

type Linha = { g: GrupoAlerta; s: ReturnType<typeof situacaoDe> };
type Cont = { GRAVE: number; MEDIO: number; INFO: number; ativos: number; rec: number; pers: number; maq: Set<string> };
const novo = (): Cont => ({ GRAVE: 0, MEDIO: 0, INFO: 0, ativos: 0, rec: 0, pers: 0, maq: new Set() });
function somar(c: Cont, { g, s }: Linha) {
  c[g.categoria]++; if (s.ativo) c.ativos++; if (s.recorrente) c.rec++; if (s.persistente) c.pers++; c.maq.add(g.principalId);
}

const selos = (s: Linha["s"]) =>
  [s.ativo ? `<span class="sl a">Ativo</span>` : "", s.recorrente ? `<span class="sl r">Recorrente</span>` : "", s.persistente ? `<span class="sl p">Persistente</span>` : ""].join("") || "—";
const cat = (c: Cat) => `<span class="cb" style="background:${CAT[c].cor}">${CAT[c].nome}</span>`;

export interface OpcoesRelatorioAlertas { fazenda: string; dias: number }

export function htmlRelatorioAlertas(todos: GrupoAlerta[], o: OpcoesRelatorioAlertas, agora = Date.now()): string {
  const lim = agora - o.dias * 86400000;
  const linhas: Linha[] = todos
    .filter((g) => (!o.fazenda || g.fazenda === o.fazenda) && new Date(g.ultimo).getTime() >= lim)
    .map((g) => ({ g, s: situacaoDe(g, agora) }));
  const tot = novo();
  linhas.forEach((l) => somar(tot, l));
  const escopo = o.fazenda ? `Fazenda ${nomeFaz(o.fazenda)}` : "Todas as fazendas";
  const periodo = o.dias === 1 ? "últimas 24 horas" : `últimos ${o.dias} dias`;
  const emitido = new Date(agora).toLocaleString("pt-BR", { timeZone: TZ });
  const cab = (sub: string) => cabecalhoGms({ titulo: "Alertas das máquinas", sub: `${escopo} · ${periodo}${sub ? ` · ${sub}` : ""}`, meta: [["Gerado em", emitido]] });
  const rodape = `<div class="foot">Mecanização Agrícola GMS</div>`;
  const paginas: string[] = [];

  // 1. resumo
  const kpis: [string, number, string][] = [
    ["Graves", tot.GRAVE, CAT.GRAVE.cor], ["Médios", tot.MEDIO, CAT.MEDIO.cor], ["Informações", tot.INFO, CAT.INFO.cor],
    ["Ativos nas últimas 24 h", tot.ativos, "#C23B22"], ["Recorrentes", tot.rec, "#D9822B"], ["Persistentes", tot.pers, "#6D4B16"], ["Máquinas com alerta", tot.maq.size, "#3E5923"],
  ];
  const barra = (c: Cont) => {
    const t = c.GRAVE + c.MEDIO + c.INFO;
    return t ? `<div class="br">${(["GRAVE", "MEDIO", "INFO"] as Cat[]).map((k) => `<i style="width:${(100 * c[k]) / t}%;background:${CAT[k].cor}"></i>`).join("")}</div>` : "";
  };
  let quadro: string;
  if (!o.fazenda) {
    const por = new Map<string, Cont>();
    linhas.forEach((l) => { const k = l.g.fazenda || ""; const c = por.get(k) ?? novo(); somar(c, l); por.set(k, c); });
    const ordem = [...por.keys()].sort((a, b) => (FAZ_ORDEM.indexOf(a) + 99) % 99 - (FAZ_ORDEM.indexOf(b) + 99) % 99 || a.localeCompare(b));
    quadro = `<div class="card"><div class="ct">Por fazenda</div><table class="tb"><thead><tr><th class="l">Fazenda</th><th>Graves</th><th>Médios</th><th>Informações</th><th>Ativos 24 h</th><th>Recorrentes</th><th>Persistentes</th><th>Máquinas</th><th class="l" style="width:22%">Distribuição</th></tr></thead><tbody>
${ordem.map((k) => { const c = por.get(k)!; return `<tr><td class="l"><b>${esc(nomeFaz(k))}</b></td><td class="n" style="color:${CAT.GRAVE.cor}">${c.GRAVE}</td><td class="n">${c.MEDIO}</td><td class="n">${c.INFO}</td><td class="n">${c.ativos}</td><td class="n">${c.rec}</td><td class="n">${c.pers}</td><td class="n">${c.maq.size}</td><td>${barra(c)}</td></tr>`; }).join("")}
</tbody></table></div>`;
  } else {
    const por = new Map<string, Cont>();
    linhas.forEach((l) => { const k = tipoMaquina(l.g.tipoJd); const c = por.get(k) ?? novo(); somar(c, l); por.set(k, c); });
    quadro = `<div class="card"><div class="ct">Por tipo de máquina</div><table class="tb"><thead><tr><th class="l">Tipo</th><th>Graves</th><th>Médios</th><th>Informações</th><th>Ativos 24 h</th><th>Recorrentes</th><th>Persistentes</th><th>Máquinas</th><th class="l" style="width:22%">Distribuição</th></tr></thead><tbody>
${[...por.entries()].sort((a, b) => b[1].GRAVE - a[1].GRAVE || b[1].MEDIO - a[1].MEDIO).map(([k, c]) => `<tr><td class="l"><b>${esc(k)}</b></td><td class="n" style="color:${CAT.GRAVE.cor}">${c.GRAVE}</td><td class="n">${c.MEDIO}</td><td class="n">${c.INFO}</td><td class="n">${c.ativos}</td><td class="n">${c.rec}</td><td class="n">${c.pers}</td><td class="n">${c.maq.size}</td><td>${barra(c)}</td></tr>`).join("")}
</tbody></table></div>`;
  }
  // falhas mais frequentes (agrupadas pelo título em português)
  const falhas = new Map<string, { n: number; maq: Set<string>; cat: Cat }>();
  linhas.filter((l) => l.g.categoria !== "INFO").forEach(({ g }) => {
    const t = tituloPt(g.descricao).texto;
    const x = falhas.get(t) ?? { n: 0, maq: new Set(), cat: g.categoria };
    x.n += g.eventos; x.maq.add(g.principalId); if (CAT[g.categoria].ordem < CAT[x.cat].ordem) x.cat = g.categoria; falhas.set(t, x);
  });
  const topFalhas = [...falhas.entries()].sort((a, b) => b[1].maq.size - a[1].maq.size || b[1].n - a[1].n).slice(0, 8);
  const quadroFalhas = topFalhas.length
    ? `<div class="card"><div class="ct">Falhas que mais aparecem (graves e médias)</div><table class="tb"><thead><tr><th class="l">Falha</th><th>Gravidade</th><th>Máquinas</th><th>Registros</th></tr></thead><tbody>
${topFalhas.map(([t, x]) => `<tr><td class="l">${esc(t)}</td><td>${cat(x.cat)}</td><td class="n">${x.maq.size}</td><td class="n">${x.n}</td></tr>`).join("")}</tbody></table></div>`
    : "";
  const recentes = linhas.filter((l) => l.g.categoria === "GRAVE").sort((a, b) => b.g.ultimo.localeCompare(a.g.ultimo)).slice(0, 6);
  const quadroRecentes = recentes.length
    ? `<div class="card"><div class="ct">Últimos alertas graves</div><table class="tb"><thead><tr><th class="l">Quando</th><th class="l">Máquina</th>${o.fazenda ? "" : `<th class="l">Fazenda</th>`}<th class="l">Falha</th><th>Registros</th></tr></thead><tbody>
${recentes.map(({ g }) => `<tr><td class="l">${dh(g.ultimo)}</td><td class="l"><b>${esc(g.maquina)}</b></td>${o.fazenda ? "" : `<td class="l">${esc(nomeFaz(g.fazenda))}</td>`}<td class="l">${esc(tituloPt(g.descricao).texto)}</td><td class="n">${g.eventos}</td></tr>`).join("")}</tbody></table></div>`
    : "";
  paginas.push(`<section class="pgA">${cab("resumo")}
<div class="kp">${kpis.map(([k, v, c]) => `<div class="k"><small>${k}</small><b style="color:${c}">${v}</b></div>`).join("")}</div>
<div class="g2">${quadro}${quadroFalhas}</div>
${quadroRecentes}
${rodape}</section>`);

  // 2. problemas que pedem atenção: graves + médios ativos/recorrentes/persistentes
  const atencao = linhas
    .filter(({ g, s }) => g.categoria === "GRAVE" || (g.categoria === "MEDIO" && (s.ativo || s.recorrente || s.persistente)))
    .sort((a, b) => CAT[a.g.categoria].ordem - CAT[b.g.categoria].ordem || Number(b.s.ativo) - Number(a.s.ativo) || Number(b.s.persistente) - Number(a.s.persistente) || Number(b.s.recorrente) - Number(a.s.recorrente) || b.g.ultimo.localeCompare(a.g.ultimo));
  const cabTab = (fz: boolean) => `<thead><tr><th class="l">Gravidade</th><th class="l">Máquina</th>${fz ? `<th class="l">Fazenda</th>` : ""}<th class="l">Falha</th><th>Código</th><th>Registros</th><th>Dias com alerta</th><th>Último</th><th class="l">Situação</th></tr></thead>`;
  const lin = ({ g, s }: Linha, fz: boolean) => `<tr><td class="l">${cat(g.categoria)}</td><td class="l"><b>${esc(g.maquina)}</b><br><em>${esc(tipoMaquina(g.tipoJd))}</em></td>${fz ? `<td class="l">${esc(nomeFaz(g.fazenda))}</td>` : ""}<td class="l">${esc(tituloPt(g.descricao).texto)}</td><td class="n mono">${esc(g.codigo || "—")}</td><td class="n">${g.eventos}</td><td class="n">${g.diasTotal}</td><td class="n">${dh(g.ultimo)}</td><td class="l">${selos(s)}</td></tr>`;
  for (let i = 0; i < atencao.length; i += POR_PAGINA) {
    const parte = atencao.slice(i, i + POR_PAGINA);
    paginas.push(`<section class="pgA">${cab(`atenção ${i + 1} a ${i + parte.length} de ${atencao.length}`)}
<div class="card"><div class="ct">Alertas que pedem atenção · graves e médios ativos, recorrentes ou persistentes</div><table class="tb">${cabTab(!o.fazenda)}<tbody>${parte.map((l) => lin(l, !o.fazenda)).join("")}</tbody></table></div>
${rodape}</section>`);
  }
  if (!atencao.length) {
    paginas.push(`<section class="pgA">${cab("atenção")}<div class="card"><div class="ct">Alertas que pedem atenção</div><p class="vz">Nenhum alerta grave, nem médio ativo, recorrente ou persistente neste período.</p></div>${rodape}</section>`);
  }

  // 3. por máquina
  const maq = new Map<string, { nome: string; faz: string; tipo: string; c: Cont; ultimo: string }>();
  linhas.forEach((l) => {
    const x = maq.get(l.g.principalId) ?? { nome: l.g.maquina, faz: l.g.fazenda, tipo: l.g.tipoJd, c: novo(), ultimo: "" };
    somar(x.c, l); if (l.g.ultimo > x.ultimo) x.ultimo = l.g.ultimo; maq.set(l.g.principalId, x);
  });
  const rank = [...maq.values()].sort((a, b) => b.c.GRAVE - a.c.GRAVE || b.c.ativos - a.c.ativos || b.c.MEDIO - a.c.MEDIO || b.c.pers + b.c.rec - (a.c.pers + a.c.rec) || b.c.INFO - a.c.INFO).slice(0, 45);
  const PM = 15;
  for (let i = 0; i < rank.length; i += PM) {
    const parte = rank.slice(i, i + PM);
    paginas.push(`<section class="pgA">${cab(`por máquina ${i + 1} a ${i + parte.length} de ${maq.size}`)}
<div class="card"><div class="ct">Máquinas com mais alertas</div><table class="tb"><thead><tr><th class="l">Máquina</th>${o.fazenda ? "" : `<th class="l">Fazenda</th>`}<th class="l">Tipo</th><th>Graves</th><th>Médios</th><th>Informações</th><th>Ativos 24 h</th><th>Recorrentes</th><th>Persistentes</th><th>Último</th></tr></thead><tbody>
${parte.map((x) => `<tr><td class="l"><b>${esc(x.nome)}</b></td>${o.fazenda ? "" : `<td class="l">${esc(nomeFaz(x.faz))}</td>`}<td class="l">${esc(tipoMaquina(x.tipo))}</td><td class="n" style="color:${CAT.GRAVE.cor}">${x.c.GRAVE}</td><td class="n">${x.c.MEDIO}</td><td class="n">${x.c.INFO}</td><td class="n">${x.c.ativos}</td><td class="n">${x.c.rec}</td><td class="n">${x.c.pers}</td><td class="n">${dh(x.ultimo)}</td></tr>`).join("")}
</tbody></table></div>${rodape}</section>`);
  }
  return `<div class="al">${paginas.join("")}</div>`;
}

export const CSS_ALERTAS = `
@page { size: A4 landscape; margin: 0; }
${CSS_CABECALHO_GMS}
.al .pgA { width:297mm; height:210mm; box-sizing:border-box; padding:9mm 11mm 10mm; background:#F1F0E7; position:relative; overflow:hidden; font-size:10px; display:flex; flex-direction:column; gap:9px; page-break-after:always; break-after:page; }
.al .pgA:last-child { page-break-after:auto; break-after:auto; }
.al .kp { display:grid; grid-template-columns:repeat(7,1fr); gap:8px; }
.al .k { background:#FAF9F4; border:1px solid #E3E0D3; border-radius:10px; padding:8px 11px; } .al .k small { display:block; color:#6b6b60; font-size:8.5px; } .al .k b { font-size:22px; }
.al .g2 { display:grid; grid-template-columns:1.25fr 1fr; gap:10px; align-items:start; }
.al .card { background:#FAF9F4; border:1px solid #E3E0D3; border-radius:10px; padding:9px 12px; }
.al .ct { font-weight:800; color:#3E5923; font-size:10.5px; margin-bottom:6px; }
.al .tb { width:100%; border-collapse:collapse; font-size:9px; }
.al .tb th { text-align:center; color:#fff; background:#3E5923; font-weight:600; padding:4px 6px; } .al .tb th.l, .al .tb td.l { text-align:left; }
.al .tb td { padding:4px 6px; border-bottom:0.5px solid #E3E0D3; text-align:center; vertical-align:middle; } .al .tb td.n { text-align:center; font-variant-numeric:tabular-nums; }
.al .tb em { color:#6b6b60; font-style:normal; font-size:8px; } .al .mono { font-family:ui-monospace,Menlo,monospace; font-size:8px; }
.al .cb { color:#fff; border-radius:9px; padding:1px 8px; font-size:8.5px; font-weight:700; white-space:nowrap; }
.al .sl { display:inline-block; border-radius:8px; padding:1px 7px; margin-right:3px; font-size:8px; font-weight:700; }
.al .sl.a { background:#FBE9E5; color:#C23B22; } .al .sl.r { background:#FCEFDD; color:#A8601A; } .al .sl.p { background:#ECE3D2; color:#6D4B16; }
.al .br { display:flex; height:7px; border-radius:4px; overflow:hidden; background:#E3E2D6; } .al .br i { display:block; height:7px; }
.al .vz { color:#6b6b60; margin:6px 0; }
.al .foot { position:absolute; left:11mm; right:11mm; bottom:5mm; color:#777; font-size:7.5px; text-align:left; }
`;

export function nomeRelatorioAlertas(o: OpcoesRelatorioAlertas, quando = new Date()) {
  const d = quando.toLocaleDateString("pt-BR", { timeZone: TZ }).replace(/\//g, "-");
  return `Relatório de Alertas ${o.fazenda ? nomeFaz(o.fazenda) : "Geral"} ${d}`;
}
