import { COR_SEM_DADO, type Camada, type Classe, type Imagem, type MapaOperacao } from "./mapa-operacao";
import { cabecalhoGms } from "./brand";
import { NOME_ATIV, NOME_FAZENDA, dataHora, dmy, esc, fmt, fmtUnid, hhmm, ptCeu, venVel, type Resumo } from "./relatorio-html";
import { porMaquina } from "./trabalho-talhao";

/**
 * PDF do trabalho de um talhão (Analisar › Trabalho › Mapa/PDF): todas as máquinas e dias da mesma operação juntos.
 * Folha 1 com o mapa da camada principal, a legenda e os números do trabalho; folha 2 com as outras camadas
 * (taxa alvo, velocidade, elevação…) e os detalhes; depois, o que cada máquina fez e, quando o trabalho durou mais
 * de um dia, as passadas por máquina e dia. Os números de área, taxa e total são os mesmos da tela Trabalho.
 */

/** "95 – 101" (só "100" quando a classe é um valor único; "38 ou mais" quando o teto é um pico de sensor). */
export const faixaTexto = (c: Classe, casas: number) => (c.semTeto ? `${fmt(c.de, casas)} ou mais` : c.ate - c.de < Math.pow(10, -casas) / 2 ? fmt(c.de, casas) : `${fmt(c.de, casas)} – ${fmt(c.ate, casas)}`);
export const haTexto = (ha: number) => `${fmt(ha, ha >= 100 ? 0 : 1)} ha`;
/** Taxas pequenas com uma casa (104,5 kg/ha); populações e afins sem casas (86.981 sementes/ha). */
export const fmtTaxa = (v: number | null | undefined) => fmt(v, v != null && Math.abs(v) >= 1000 ? 0 : 1);
export const tituloCamada = (c: Pick<Camada, "rotulo" | "unidade">) => `${c.rotulo}${c.unidade ? ` (${c.unidade})` : ""}`;

const SEM: Record<string, string> = { PULVERIZACAO: "sem aplicação", FERTILIZANTE: "sem aplicação", PLANTIO: "sem plantio", COLHEITA: "sem colheita" };
/** Rótulo da área do talhão que ficou sem cor no mapa. */
export const semRegistro = (atividade: string) => `talhão ${SEM[atividade] ?? "sem trabalho"}`;
/** Legenda da cor de onde a máquina passou e não mediu a camada (colhedora sem monitor de produtividade). */
export const SEM_DADO = "sem dado nesta camada";
/** Legenda do mapa em que duas operações de aplicação passaram no mesmo chão. */
export const DOSE_SOMADA = "onde duas operações passaram, o mapa mostra a soma das doses";

function legenda(img: Imagem, barras: boolean): string {
  const max = Math.max(1, ...img.classes.map((c) => c.pct));
  return img.classes.map((c) => `<div class="lg"><i style="background:${c.cor}"></i><span class="v">${faixaTexto(c, img.casas)}</span>${barras ? `<span class="bar"><b style="width:${((c.pct / max) * 100).toFixed(1)}%"></b></span>` : ""}<span class="h">${haTexto(c.ha)}</span><span class="p">${fmt(c.pct, 0)} %</span></div>`).join("")
    + (img.semDado ? `<div class="lg"><i style="background:${COR_SEM_DADO}"></i><span class="v">${SEM_DADO}</span><span class="h">${haTexto(img.semDado)}</span><span class="p"></span></div>` : "");
}

const lista = (itens: string[], max = 3) => (itens.length > max ? `${itens.slice(0, max - 1).join(", ")} e mais ${itens.length - (max - 1)}` : itens.join(", ")) || "—";

export interface OpcoesOperacao {
  /** Desenho da localização no talhão (quando o mapa enquadra só a parte trabalhada). */
  localizacao?: string | null;
  /** Camada da primeira folha. */
  principal: number;
  /** Outras camadas, na folha seguinte (até três). */
  outras: number[];
}

export function htmlRelatorioOperacao(r: Resumo, m: MapaOperacao, imgs: (Imagem | null)[], o: OpcoesOperacao): string {
  const cam = m.camadas[o.principal]!, img = imgs[o.principal]!;
  const s = m.stats;
  const meta = (m.meta ?? {}) as Record<string, unknown>;
  const mt = (k: string) => (typeof meta[k] === "string" ? (meta[k] as string) : "");
  const ativ = NOME_ATIV[r.atividade] ?? r.atividade;
  const ehTaxa = m.camadas.some((c) => c.chave === "AppliedRate") && (r.taxa != null || s.taxaMediaPond != null);
  const unid = fmtUnid(r.unid) || m.camadas.find((c) => c.chave === "AppliedRate")?.unidade || "";
  const unTotal = /^kg/.test(unid) ? "kg" : /^l/i.test(unid) ? "l" : unid.split("/")[0] ?? "";
  // os mesmos números da tela Trabalho; o arquivo da máquina completa o que a tela não tem
  const area = r.ha > 0 ? r.ha : s.areaBrutaHa;
  const haAplic = r.linhas.reduce((a, l) => a + (l.haAplicada ?? l.ha), 0) || area;
  const taxa = r.taxa ?? s.taxaMediaPond, alvo = r.alvo ?? s.taxaAlvoPond;
  const totalAplic = r.totalAplicado ?? (s.volumeL > 0 ? s.volumeL : null);
  const totalAlvo = alvo != null ? alvo * haAplic : null;
  const horas = r.horas, comb = r.combustivel || s.combustivelL || 0;
  const fazenda = `Fazenda ${NOME_FAZENDA[r.fazenda] ?? r.fazenda}`;
  const inicio = dataHora(s.inicioIso ?? mt("FieldOperationStartDate")), fim = dataHora(s.fimIso);
  const periodo = r.ini === r.fim ? dmy(r.ini) : `${dmy(r.ini)} a ${dmy(r.fim)}`;
  const prod = r.produto || m.produto;
  const operadores = r.operadores.length ? r.operadores : [...new Set(m.maquinas.map((q) => q.operador).filter(Boolean))];
  const maquinas = r.maquinas.length ? r.maquinas : m.maquinas.map((q) => q.nome);
  const li = (itens: ([string, string] | null)[]) => itens.filter((x): x is [string, string] => !!x).map(([a, b]) => `<div class="li"><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join("");
  const comUn = (v: string, un: string) => (v === "—" ? v : `${v} ${un}`.trim());

  const info: [string, string][] = [
    ["Fazenda", NOME_FAZENDA[r.fazenda] ?? r.fazenda], ["Talhão", r.talhao], ["Operação", ativ], [r.atividade === "PLANTIO" || r.atividade === "COLHEITA" ? "Variedade" : "Produto", prod || "—"],
    [maquinas.length > 1 ? "Máquinas" : "Máquina", lista(maquinas)], [operadores.length > 1 ? "Operadores" : "Operador", lista(operadores)], ["Início", inicio], ["Fim", fim],
  ];
  const kpis: [string, string, string][] = ehTaxa
    ? [["Área aplicada", `${fmt(haAplic)} ha`, ""], ["Total aplicado", comUn(fmt(totalAplic, 0), unTotal), ""], ["Taxa aplicada média", comUn(fmtTaxa(taxa), unid), alvo != null ? `alvo ${comUn(fmtTaxa(alvo), unid)}` : ""], ["Precisão da taxa", s.precisaoPct != null ? `${fmt(s.precisaoPct, 0)} %` : "—", "área dentro de ±20 % do alvo"]]
    : [["Área trabalhada", `${fmt(area)} ha`, ""], ["Tempo de trabalho", hhmm(horas), ""], ["Rendimento", `${fmt(horas > 0 ? area / horas : null)} ha/h`, ""], ["Combustível", comb > 0 ? `${fmt(comb, 0)} l` : "—", comb > 0 && area > 0 ? `${fmt(comb / area, 2)} l/ha` : ""]];
  // com dose somada a média da legenda é a do mapa (por hectare de chão); a taxa média por passada fica nos números do trabalho
  const resumoCamada = (c: Camada, im: Imagem) => (c.chave === "AppliedRate" && taxa != null && !m.doseSomada
    ? `Média ${fmtTaxa(taxa)}${alvo != null ? ` · alvo ${fmtTaxa(alvo)}` : ""} ${c.unidade}`
    : im.media != null && im.classes.length > 1 ? `Média ${m.doseSomada && (c.chave === "AppliedRate" || c.chave === "TargetRate") ? "na área coberta " : ""}${fmt(im.media, im.casas)} ${c.unidade}` : "").trim();

  const totais: ([string, string] | null)[] = ehTaxa
    ? [Math.abs(area - haAplic) > 0.005 * area ? ["Área trabalhada", `${fmt(area)} ha`] : null, ["Área aplicada", `${fmt(haAplic)} ha`], m.doseSomada ? ["Área coberta no mapa", `${fmt(s.areaCoberturaHa)} ha`] : null, ["Total aplicado", comUn(fmt(totalAplic, 0), unTotal)], ["Total alvo", comUn(fmt(totalAlvo, 0), unTotal)], ["Taxa aplicada média", comUn(fmtTaxa(taxa), unid)], ["Taxa alvo", comUn(fmtTaxa(alvo), unid)],
      s.elevMedia != null ? ["Elevação média", `${fmt(s.elevMedia, 0)} m`] : null]
    : [["Área trabalhada", `${fmt(area)} ha`], s.elevMedia != null ? ["Elevação média", `${fmt(s.elevMedia, 0)} m`] : null];
  const desemp: ([string, string] | null)[] = [
    ["Tempo de trabalho", hhmm(horas)], ["Rendimento", `${fmt(horas > 0 ? area / horas : null)} ha/h`], ["Velocidade média", `${fmt(r.velocidade ?? s.velMedia)} km/h`],
    comb > 0 ? ["Combustível total", `${fmt(comb, 1)} l`] : null, comb > 0 ? ["Consumo por área", `${fmt(area > 0 ? comb / area : null, 2)} l/ha`] : null, comb > 0 ? ["Consumo por hora", `${fmt(horas > 0 ? comb / horas : null, 1)} l/h`] : null,
    ...(ehTaxa && s.precisaoPct != null ? ([["Precisão da taxa (±20 % do alvo)", `${fmt(s.precisaoPct, 0)} %`], ["Área dentro de ±10 % do alvo", `${fmt(s.dentro10Pct, 0)} %`], ["Variação da taxa (CV)", `${fmt(s.cvPct, 0)} %`]] as [string, string][]) : []),
  ];
  const cond: ([string, string] | null)[] = [
    s.temp != null ? ["Temperatura do ar (média)", `${fmt(s.temp)} °C`] : null, s.tempIni != null ? ["Temperatura no início / fim", `${fmt(s.tempIni)} / ${fmt(s.tempFim)} °C`] : null,
    s.umidade != null ? ["Umidade relativa (média)", `${fmt(s.umidade, 0)} %`] : null, s.deltaT != null ? ["Delta T (médio)", `${fmt(s.deltaT)} °C`] : null,
    s.ventoMedia != null ? ["Vento (média)", `${fmt(s.ventoMedia)} km/h${s.ventoDir ? ` ${s.ventoDir}` : ""}`] : null, s.ventoIni ? ["Vento no início / fim", `${venVel(s.ventoIni)} / ${venVel(s.ventoFim)}`] : null,
    s.ceu ? ["Céu predominante", ptCeu(s.ceu)] : null,
  ];
  const temClima = cond.some(Boolean);
  // máquinas com o nome do VAR. Uma só: quem operou (a série vem do arquivo). Várias: o que cada uma fez.
  const maqs = porMaquina(r.linhas.filter((l) => l.maquina));
  const serie = m.maquinas.length === 1 && maqs.length === 1 ? m.maquinas[0]!.serie : "";
  const equip = (maqs.length > 1 ? maqs.map((q) => `<div class="li"><span>${esc(q.maquina)}${q.operadores.length ? ` · ${esc(lista(q.operadores, 2))}` : ""}</span><b>${fmt(q.ha)} ha · ${fmt(q.horas)} h</b></div>`)
    : maqs.length ? maqs.map((q) => `<div class="li"><span>${esc(q.maquina)}${serie ? ` · série ${esc(serie)}` : ""}</span><b>${esc(lista(q.operadores, 2))}</b></div>`)
    : m.maquinas.map((q) => `<div class="li"><span>${esc(q.nome)}${q.serie ? ` · série ${esc(q.serie)}` : ""}</span><b>${esc(q.operador || "—")}</b></div>`)).slice(0, 10).join("");
  const cartoes = [
    `<div class="card"><div class="ct">Totais do trabalho</div>${li(totais)}</div>`,
    `<div class="card"><div class="ct">Desempenho</div>${li(desemp)}</div>`,
    temClima ? `<div class="card"><div class="ct">Condições climáticas</div>${li(cond)}</div>` : "",
    `<div class="card"><div class="ct">${maqs.length > 1 ? "O que cada máquina fez" : "Equipamentos e operadores"}</div>${equip}${prod ? `<div class="ct" style="margin-top:8px">${r.atividade === "PLANTIO" || r.atividade === "COLHEITA" ? "Variedade" : "Produto"}</div><div class="li"><span>${esc(prod)}</span><b></b></div>` : ""}</div>`,
  ].filter(Boolean);
  const comTaxa = r.linhas.some((l) => l.taxaAplicada != null);
  const taxaTd = (aplic: number | null, alvoL: number | null, un: string) => (comTaxa ? `<td>${aplic != null ? `${fmtTaxa(aplic)} / ${fmtTaxa(alvoL)} ${esc(fmtUnid(un))}` : "—"}</td>` : "");
  const outras = o.outras.filter((i) => i !== o.principal && m.camadas[i] && imgs[i]).slice(0, 3);
  const linhas = r.linhas.filter((l) => l.ha >= 0.05 || l.horas >= 0.05);
  // tabelas: o que cada máquina fez (duas ou mais máquinas) e as passadas por dia (quando há mais dias que máquinas)
  const porMaq = porMaquina(linhas);
  const tabs: { titulo: string; cab: string; trs: string[] }[] = [];
  if (porMaq.length > 1) tabs.push({ titulo: "O que cada máquina fez", cab: `<th>Máquina</th><th>Operador</th><th>Dias</th><th>Área (ha)</th><th>Horas</th><th>ha/h</th><th>km/h</th><th>Combust. (l)</th>${comTaxa ? "<th>Taxa aplic./alvo</th>" : ""}`,
    trs: porMaq.map((q) => `<tr><td>${esc(q.maquina)}</td><td>${esc(lista(q.operadores, 2))}</td><td>${q.dias}</td><td>${fmt(q.ha)}</td><td>${fmt(q.horas)}</td><td>${fmt(q.horas > 0 ? q.ha / q.horas : null)}</td><td>${fmt(q.velocidade)}</td><td>${fmt(q.litros, 1)}</td>${taxaTd(q.taxa, q.alvo, q.unid)}</tr>`) });
  if (linhas.length > 1 && linhas.length > porMaq.length) tabs.push({ titulo: "Passadas por máquina e dia", cab: `<th>Dia</th><th>Máquina</th><th>Operador</th><th>Área (ha)</th><th>Horas</th><th>ha/h</th><th>km/h</th><th>Combust. (l)</th>${comTaxa ? "<th>Taxa aplic./alvo</th>" : ""}`,
    trs: linhas.map((l) => `<tr><td>${esc(dmy(l.dia).slice(0, 5))}</td><td>${esc(l.maquina)}</td><td>${esc(l.operador || "—")}</td><td>${fmt(l.ha)}</td><td>${fmt(l.horas)}</td><td>${fmt(l.haPorHora)}</td><td>${fmt(l.velocidade)}</td><td>${fmt(l.litros, 1)}</td>${taxaTd(l.taxaAplicada, l.taxaAlvo, l.taxaUnid)}</tr>`) });
  /** Corta as tabelas em pedaços que cabem: `cabe` linhas na primeira folha e 27 nas seguintes (título e cabeçalho ocupam o lugar de 3). */
  const paginar = (cabe: number): string[][] => {
    const paginas: string[][] = [[]];
    let livre = cabe;
    const nova = () => { paginas.push([]); livre = 27; };
    for (const t of tabs) {
      for (let k = 0; k < t.trs.length;) {
        if (livre < 5) nova();
        const q = Math.min(t.trs.length - k, livre - 3);
        paginas[paginas.length - 1]!.push(`<div class="card"><div class="ct">${t.titulo}</div><table class="tb"><thead><tr>${t.cab}</tr></thead><tbody>${t.trs.slice(k, k + q).join("")}</tbody></table></div>`);
        livre -= q + 3; k += q;
      }
    }
    return paginas.filter((p) => p.length);
  };
  const empilhar = (cards: string[]) => cards.map((c, i) => (i ? `<div style="margin-top:8px">${c}</div>` : c)).join("");
  const folhas: string[] = [];
  folhas.push(`<div class="hero">
  <div class="lado">
    <div class="info">${info.map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join("")}</div>
    <div class="kpis">${kpis.map(([k, v, sub]) => `<div class="kpi"><small>${esc(k)}</small><b>${esc(v)}</b>${sub ? `<em>${esc(sub)}</em>` : ""}</div>`).join("")}</div>
    <div class="card leg"><div class="ct">${esc(tituloCamada(cam))}</div>${legenda(img, true)}<div class="rs">${esc(resumoCamada(cam, img))}</div></div>
    ${o.localizacao ? `<div class="card loc"><div class="ct">Onde fica no talhão ${esc(r.talhao)}</div><div class="limg"><img src="${o.localizacao}" alt="Localização no talhão"></div></div>` : ""}
  </div>
  <div class="card mapa"><div class="ct">${esc(tituloCamada(cam))}</div><div class="mimg"><img src="${img.dataUrl}" alt="Mapa da operação"></div>${m.contorno || m.doseSomada ? `<div class="chv">${m.contorno ? `<i></i>${esc(semRegistro(r.atividade))}` : ""}${m.contorno && m.doseSomada ? " · " : ""}${m.doseSomada ? esc(DOSE_SOMADA) : ""}</div>` : ""}</div>
</div>`);
  const mini = outras.map((i) => { const c = m.camadas[i]!, im = imgs[i]!; const rs = resumoCamada(c, im); return `<div class="card mini"><div class="ct">${esc(tituloCamada(c))}</div><div class="mimg"><img src="${im.dataUrl}" alt="${esc(c.rotulo)}"></div><div class="lgs">${legenda(im, false)}</div>${rs ? `<div class="rs">${esc(rs)}</div>` : ""}</div>`; }).join("");
  if (outras.length) {
    folhas.push(`<div class="outras n${outras.length}">${mini}</div><div class="det c${cartoes.length}">${cartoes.join("")}</div>`);
    for (const pg of paginar(27)) folhas.push(empilhar(pg));
  } else {
    const [primeira, ...resto] = paginar(12);
    folhas.push(`<div class="grid2">${cartoes.join("")}</div>${primeira ? `<div style="margin-top:10px">${empilhar(primeira)}</div>` : ""}`);
    for (const pg of resto) folhas.push(empilhar(pg));
  }
  const n = folhas.length;
  const cab = (i: number) => cabecalhoGms({ titulo: "Relatório de operação", sub: `${ativ}${prod ? ` · ${prod}` : ""} · ${fazenda} · ${r.talhao} · ${periodo}${n > 1 ? ` · pág. ${i}/${n}` : ""}`, meta: [["Início", inicio], ["Fim", fim]] });
  return `<div class="op rop">${folhas.map((f, i) => `<div class="pg">${cab(i + 1)}${f}<div class="foot">Mecanização Agrícola GMS</div></div>`).join("")}</div>`;
}

export const CSS_OPERACAO = `
.rop .pg { page-break-after:always; break-after:page; } .rop .pg:last-child { page-break-after:auto; break-after:auto; }
.rop .hero { grid-template-columns: 84mm 1fr; }
.rop .info { grid-template-columns: 1fr 1fr; gap:4px 10px; } .rop .info b { display:block; font-size:10px; line-height:1.25; overflow-wrap:anywhere; }
.rop .kpi b { display:block; font-size:16px; line-height:1.2; } .rop .kpi em { display:block; font-style:normal; font-size:7.5px; color:#6b6b60; margin-top:1px; }
.rop .leg { flex:none; }
.rop .loc { flex:1 1 0; min-height:0; margin-top:8px; display:flex; flex-direction:column; } .rop .loc .ct { margin-bottom:4px; }
.rop .limg { flex:1 1 0; min-height:0; display:flex; align-items:center; justify-content:center; } .rop .limg img { max-width:100%; max-height:100%; width:auto; height:auto; display:block; }
.rop .lg { display:flex; align-items:center; gap:6px; margin:0; padding:3.2px 0; font-size:9.5px; border-bottom:0.5px solid #E3E0D3; }
.rop .lg i { width:14px; height:11px; border-radius:2px; flex:none; border:0.5px solid rgba(0,0,0,.18); }
.rop .lg .v { width:auto; flex:1 1 0; font-weight:600; white-space:nowrap; }
.rop .lg .bar { flex:0 0 22mm; height:6px; background:#E3E2D6; border-radius:3px; position:relative; overflow:hidden; } .rop .lg .bar b { position:absolute; left:0; top:0; height:6px; background:#3E5923; border-radius:3px; }
.rop .lg .h { flex:0 0 15mm; text-align:right; color:#55554b; white-space:nowrap; } .rop .lg .p { width:auto; flex:0 0 9mm; text-align:right; font-weight:600; white-space:nowrap; }
.rop .rs { margin-top:6px; font-size:9px; font-weight:600; color:#3E5923; }
.rop .mapa .mimg { background:transparent; } .rop .mapa img { max-height:152mm; }
.rop .chv { display:flex; align-items:center; gap:5px; margin-top:5px; font-size:8px; color:#6b6b60; } .rop .chv i { width:12px; height:9px; background:#DDDACA; border:1px solid #3A3A32; border-radius:2px; flex:none; }
.rop .outras { display:grid; gap:8px; margin-bottom:8px; flex:none; } .rop .outras.n1 { grid-template-columns:1fr; } .rop .outras.n2 { grid-template-columns:1fr 1fr; } .rop .outras.n3 { grid-template-columns:1fr 1fr 1fr; }
.rop .mini { display:flex; flex-direction:column; min-width:0; padding:8px 10px; }
.rop .mini .mimg { height:74mm; display:flex; align-items:center; justify-content:center; overflow:hidden; } .rop .mini img { max-width:100%; max-height:74mm; width:auto; height:auto; display:block; }
.rop .n1 .mini { flex-direction:row; flex-wrap:wrap; gap:0 12px; } .rop .n1 .mini .ct { flex:0 0 100%; } .rop .n1 .mini .mimg { flex:1 1 0; height:88mm; } .rop .n1 .mini img { max-height:88mm; } .rop .n1 .lgs { flex:0 0 78mm; align-self:center; }
.rop .lgs { margin-top:5px; } .rop .lgs .lg { font-size:8px; padding:1.8px 0; gap:5px; } .rop .lgs .lg i { width:11px; height:8px; } .rop .lgs .lg .h { flex-basis:13mm; } .rop .lgs .lg .p { flex-basis:8mm; }
.rop .mini .rs { margin-top:3px; font-size:8px; }
.rop .det { display:grid; gap:8px; align-items:start; } .rop .det.c4 { grid-template-columns:repeat(4,1fr); } .rop .det.c3 { grid-template-columns:repeat(3,1fr); } .rop .det.c2 { grid-template-columns:1fr 1fr; }
.rop .det .li { font-size:8.5px; padding:2.4px 0; } .rop .li b { white-space:nowrap; }
`;
