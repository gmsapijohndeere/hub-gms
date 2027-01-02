import { COR_SEM_DADO, type Camada, type Classe, type Imagem, type MapaOperacao } from "./mapa-operacao";
import { COR_JD, cabecalhoGms } from "./brand";
import { imgMaquina, plataformaDe } from "./icones-relatorio";
import { NOME_ATIV, NOME_FAZENDA, dataHora, dmy, esc, fmt, fmtUnid, hhmm, ptCeu, venVel, type Resumo } from "./relatorio-html";
import { porMaquina } from "./trabalho-talhao";
import type { TrabalhoDia } from "./trabalho";
import { LEGENDA } from "./relatorio-legenda";
import type { UtilizacaoColheitaDia, UtilizacaoDia } from "./utilizacao";

/**
 * PDF do trabalho de um talhão (Analisar › Trabalho › Mapa/PDF): todas as máquinas e dias da mesma operação juntos.
 * Folha 1 com o mapa da camada principal, a legenda e os números do trabalho; folha 2 com as outras camadas
 * (taxa alvo, velocidade, elevação…) e os detalhes. Logo depois do mapa vai a folha das máquinas (uma só, com a
 * figura, o operador, o que cada uma fez e o motor). Folha das máquinas, detalhes e outras camadas são escolhidos na tela. Os números de área, taxa e total são os mesmos da tela Trabalho.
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
/** Legenda discreta do mapa corrigido. */
export const NOTA_CORRIGIDO = "leituras igualadas entre máquinas e passadas, e suavizadas";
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
  /** Outras camadas escolhidas, três por folha. */
  outras: number[];
  /** Camada do mapa corrigido (colheita): sai na segunda folha, igual à primeira, só com o mapa trocado. */
  corrigido?: number | null;
  /** Folha das máquinas (ligada quando não informado). */
  maquinas?: boolean;
  /** Quadros de totais, desempenho e clima (ligados quando não informado). */
  detalhes?: boolean;
  /** Motor por máquina e dia, para a folha das máquinas. */
  utilizacao?: UtilizacaoDia[] | undefined;
  /** Estados da colheitadeira de grãos (manobra e descarga parada), na colheita. */
  colheita?: UtilizacaoColheitaDia[] | undefined;
}

/** Motor da máquina nos dias em que ela trabalhou no talhão (o dia inteiro: a John Deere não separa o motor por talhão). */
export function motorDaMaquina(maquina: string, linhas: Pick<TrabalhoDia, "maquina" | "dia">[], util: UtilizacaoDia[], colheita: UtilizacaoColheitaDia[] = []) {
  const dias = new Set(linhas.filter((l) => l.maquina === maquina).map((l) => l.dia));
  let trabalhando = 0, transporte = 0, ocioso = 0, manobra = 0, descarga = 0;
  for (const u of util) if (u.maquina === maquina && dias.has(u.dia)) { trabalhando += u.trabalhandoS; transporte += u.transporteS; ocioso += u.ociosoS; }
  // colheitadeira de grãos: manobra e descarga parada são parte do tempo trabalhando
  for (const c of colheita) if (c.maquina === maquina && dias.has(c.dia)) { manobra += c.manobraS; descarga += c.descargaParadoS; }
  if (manobra + descarga > trabalhando) { manobra = 0; descarga = 0; }
  return { trabalhando, transporte, ocioso, manobra, descarga, total: trabalhando + transporte + ocioso };
}
type Motor = ReturnType<typeof motorDaMaquina>;
const COR_MANOBRA = "#2E8E9E", COR_DESCARGA = "#B5CC3C";
const barraMotor = (m: Motor, detalhe: boolean) => {
  if (!m.total) return "";
  const seg = (v: number, cor: string) => { const p = (100 * v) / m.total; return p > 0 ? `<i style="width:${p.toFixed(1)}%;background:${cor}">${p >= 9 ? `${fmt(p, 0)}%` : ""}</i>` : ""; };
  if (detalhe) return `<div class="mt">${seg(m.trabalhando - m.manobra - m.descarga, COR_JD.trabalho)}${seg(m.manobra, COR_MANOBRA)}${seg(m.descarga, COR_DESCARGA)}${seg(m.ocioso, COR_JD.ocioso)}${seg(m.transporte, COR_JD.transporte)}</div>`;
  return `<div class="mt">${seg(m.trabalhando, COR_JD.trabalho)}${seg(m.transporte, COR_JD.transporte)}${seg(m.ocioso, COR_JD.ocioso)}</div>`;
};
/** Até aqui as máquinas cabem em uma folha, encolhendo a linha; trabalho com mais máquinas que isso continua na seguinte. */
const MAQ_POR_FOLHA = 30;

/** A folha das máquinas: uma linha por máquina, sem repetir por dia. */
function folhasMaquinas(r: Resumo, utilizacao: UtilizacaoDia[], colheita: UtilizacaoColheitaDia[]): string[] {
  const maqs = porMaquina(r.linhas);
  if (!maqs.length) return [];
  const comTaxa = r.linhas.some((l) => l.taxaAplicada != null);
  const plataforma = r.atividade === "COLHEITA" ? plataformaDe(r.linhas.map((l) => ({ atividade: l.atividade, cultura: l.cultura }))) : null;
  const motores = maqs.map((q) => motorDaMaquina(q.maquina, r.linhas, utilizacao, colheita));
  const detalhe = r.atividade === "COLHEITA" && motores.some((m) => m.manobra + m.descarga > 0);
  const soma = (f: (i: number) => number) => maqs.reduce((a, _, i) => a + f(i), 0);
  const total: Motor = { trabalhando: soma((i) => motores[i]!.trabalhando), transporte: soma((i) => motores[i]!.transporte), ocioso: soma((i) => motores[i]!.ocioso), manobra: soma((i) => motores[i]!.manobra), descarga: soma((i) => motores[i]!.descarga), total: soma((i) => motores[i]!.total) };
  const ha = soma((i) => maqs[i]!.ha), horas = soma((i) => maqs[i]!.horas), litros = soma((i) => maqs[i]!.litros);
  const uso = (m: { trabalhando: number; total: number }) => (m.total ? `${fmt((100 * m.trabalhando) / m.total, 0)} %` : "—");
  const motorTd = (m: Motor) => `<td class="n">${m.total ? hhmm(m.total / 3600) : "—"}</td><td class="bm">${barraMotor(m, detalhe)}</td><td class="n u">${uso(m)}</td>`;
  const n = Math.min(maqs.length, MAQ_POR_FOLHA);
  const tam = n <= 11 ? "g" : n <= 18 ? "m" : "p";
  const [iw, ih] = tam === "g" ? [56, 26] : tam === "m" ? [40, 17] : [28, 11];
  const linha = (q: (typeof maqs)[number], i: number) => `<tr><td class="ic">${imgMaquina(q.maquina, "", iw, ih, plataforma)}</td><td class="f">${esc(q.maquina)}</td><td class="o">${esc(lista(q.operadores, 2))}</td><td class="n">${q.dias}</td><td class="n">${fmt(q.ha)}</td><td class="n">${fmt(q.horas)}</td><td class="n">${fmt(q.horas > 0 ? q.ha / q.horas : null)}</td><td class="n">${fmt(q.velocidade)}</td><td class="n">${fmt(q.litros, 0)}</td>${comTaxa ? `<td class="n">${q.taxa != null ? `${fmtTaxa(q.taxa)} / ${fmtTaxa(q.alvo)}` : "—"}</td>` : ""}${motorTd(motores[i]!)}</tr>`;
  const pe = `<tr class="tot"><td></td><td>Total</td><td>${maqs.length} ${maqs.length > 1 ? "máquinas" : "máquina"}</td><td class="n">${new Set(r.linhas.map((l) => l.dia)).size}</td><td class="n">${fmt(ha)}</td><td class="n">${fmt(horas)}</td><td class="n">${fmt(horas > 0 ? ha / horas : null)}</td><td></td><td class="n">${fmt(litros, 0)}</td>${comTaxa ? "<td></td>" : ""}${motorTd(total)}</tr>`;
  const cab = `<tr><th></th><th>Frota</th><th>Operador</th><th class="n">Dias</th><th class="n">Área (ha)</th><th class="n">Horas</th><th class="n">ha/h</th><th class="n">km/h</th><th class="n">Comb. (l)</th>${comTaxa ? '<th class="n">Taxa aplic./alvo</th>' : ""}<th class="n">Motor</th><th>${detalhe ? "Colhendo · manobra · descarga · ocioso · deslocamento" : "Trabalhando · transporte · ocioso"}</th><th class="n">Utiliz.</th></tr>`;
  const chips: (readonly [string, string])[] = detalhe
    ? [["Colhendo", COR_JD.trabalho], ["Manobra", COR_MANOBRA], ["Descarregando parado", COR_DESCARGA], ["Ocioso", COR_JD.ocioso], ["Deslocamento", COR_JD.transporte]]
    : [["Trabalhando", COR_JD.trabalho], ["Transporte", COR_JD.transporte], ["Ocioso", COR_JD.ocioso]];
  const termos = detalhe ? `<div class="md">${[...LEGENDA.estadosColheita, ["Utiliz.", "colhendo, manobra e descarga parada sobre o tempo de motor."] as const].map(([t, x]) => `<span><b>${esc(t)}</b> ${esc(x)}</span>`).join("")}</div>` : "";
  const leg = `<div class="ml">${chips.map(([k, c]) => `<span><i style="background:${c}"></i>${k}</span>`).join("")}<span>Motor: dia inteiro nos dias trabalhados no talhão</span></div>${termos}`;
  const paginas: string[] = [];
  for (let i = 0; i < maqs.length; i += MAQ_POR_FOLHA) {
    const parte = maqs.slice(i, i + MAQ_POR_FOLHA), fim = i + MAQ_POR_FOLHA >= maqs.length;
    paginas.push(`<div class="card"><div class="ct">Máquinas e utilização do motor</div><table class="mq ${tam}"><thead>${cab}</thead><tbody>${parte.map((q, k) => linha(q, i + k)).join("")}${fim ? pe : ""}</tbody></table>${leg}</div>`);
  }
  return paginas;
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
    s.temp != null ? ["Temperatura do ar (média)", `${fmt(s.temp)} °C`] : null, s.tempIni != null ? ["Temp. início / fim", `${fmt(s.tempIni)} / ${fmt(s.tempFim)} °C`] : null,
    s.umidade != null ? ["Umidade relativa (média)", `${fmt(s.umidade, 0)} %`] : null, s.deltaT != null ? ["Delta T (médio)", `${fmt(s.deltaT)} °C`] : null,
    s.ventoMedia != null ? ["Vento (média)", `${fmt(s.ventoMedia)} km/h${s.ventoDir ? ` ${s.ventoDir}` : ""}`] : null, s.ventoIni ? ["Vento início / fim", `${venVel(s.ventoIni)} / ${venVel(s.ventoFim)}`] : null,
    s.ceu ? ["Céu predominante", ptCeu(s.ceu)] : null,
  ];
  const temClima = cond.some(Boolean);
  const comDetalhes = o.detalhes !== false;
  // o que já está nos cartões de cima não se repete aqui
  const jaMostrado = new Set(ehTaxa
    ? ["Área aplicada", "Total aplicado", "Taxa aplicada média", "Precisão da taxa (±20 % do alvo)", ...(alvo != null ? ["Taxa alvo"] : [])]
    : ["Área trabalhada", "Tempo de trabalho", "Rendimento", "Combustível total", "Consumo por área"]);
  const extras = [...totais, ...desemp, ...cond].filter((x): x is [string, string] => !!x && !jaMostrado.has(x[0]));
  // cabe na primeira folha, abaixo da legenda; só vai para a folha seguinte quando o desenho de localização já ocupa esse espaço
  const detNaCapa = !(o.localizacao && extras.length > 8);
  const det = comDetalhes && extras.length ? `<div class="card dx"><div class="ct">Desempenho${temClima ? " e clima" : ""}</div><div class="dg">${li(extras)}</div></div>` : "";
  const outras = o.outras.filter((i) => i !== o.principal && i !== o.corrigido && m.camadas[i] && imgs[i]);
  const folhas: string[] = [];
  /** Folha do mapa: os dados do trabalho de um lado e o mapa da camada do outro. `nota`: legenda discreta embaixo do mapa. */
  const folhaMapa = (c: Camada, im: Imagem, resumoLeg: string, nota: string) => `<div class="hero">
  <div class="lado">
    <div class="info">${info.map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join("")}</div>
    <div class="kpis">${kpis.map(([k, v, sub]) => `<div class="kpi"><small>${esc(k)}</small><b>${esc(v)}</b>${sub ? `<em>${esc(sub)}</em>` : ""}</div>`).join("")}</div>
    <div class="card leg"><div class="ct">${esc(tituloCamada(c))}</div>${legenda(im, true)}<div class="rs">${esc(resumoLeg)}</div></div>
    ${detNaCapa ? det : ""}
    ${o.localizacao ? `<div class="card loc"><div class="ct">Onde fica no talhão ${esc(r.talhao)}</div><div class="limg"><img src="${o.localizacao}" alt="Localização no talhão"></div></div>` : ""}
  </div>
  <div class="card mapa"><div class="ct">${esc(tituloCamada(c))}</div><div class="mimg"><img src="${im.dataUrl}" alt="Mapa da operação"></div>${nota ? `<div class="chv">${nota}</div>` : ""}</div>
</div>`;
  const semTrabalho = m.contorno ? `<i></i>${esc(semRegistro(r.atividade))}` : "";
  folhas.push(folhaMapa(cam, img, resumoCamada(cam, img), `${semTrabalho}${m.contorno && m.doseSomada ? " · " : ""}${m.doseSomada ? esc(DOSE_SOMADA) : ""}`));
  // colheita: a segunda folha repete a primeira com o mapa corrigido (a média do talhão é a mesma da primeira)
  const iCorr = o.corrigido != null && o.corrigido !== o.principal && m.camadas[o.corrigido] && imgs[o.corrigido] ? o.corrigido : null;
  if (iCorr != null) folhas.push(folhaMapa(m.camadas[iCorr]!, imgs[iCorr]!, resumoCamada(cam, img), `${semTrabalho}${semTrabalho ? " · " : ""}${esc(NOTA_CORRIGIDO)}`));
  // as máquinas vêm logo depois do mapa
  if (o.maquinas !== false) folhas.push(...folhasMaquinas(r, o.utilizacao ?? [], o.colheita ?? []));
  const mini = (i: number) => { const c = m.camadas[i]!, im = imgs[i]!; const rs = resumoCamada(c, im); return `<div class="card mini"><div class="ct">${esc(tituloCamada(c))}</div><div class="mimg"><img src="${im.dataUrl}" alt="${esc(c.rotulo)}"></div><div class="lgs">${legenda(im, false)}</div>${rs ? `<div class="rs">${esc(rs)}</div>` : ""}</div>`; };
  for (let k = 0; k < outras.length; k += 3) {
    const grupo = outras.slice(k, k + 3);
    folhas.push(`<div class="outras n${grupo.length}">${grupo.map(mini).join("")}</div>${k || detNaCapa ? "" : det}`);
  }
  if (!outras.length && det && !detNaCapa) folhas.push(det);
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
.rop .dx { flex:none; margin-top:8px; } .rop .dx .dg { display:grid; grid-template-columns:1fr 1fr; gap:0 12px; } .rop .dx { padding-top:7px; padding-bottom:6px; } .rop .dx .ct { margin-bottom:3px; } .rop .dx .li { font-size:7.8px; padding:1.3px 0; } .rop .pg > .dx { margin-top:0; } .rop .pg > .dx .dg { grid-template-columns:repeat(4,1fr); }
.rop .det { display:grid; gap:8px; align-items:start; } .rop .det.c4 { grid-template-columns:repeat(4,1fr); } .rop .det.c3 { grid-template-columns:repeat(3,1fr); } .rop .det.c2 { grid-template-columns:1fr 1fr; }
.rop .mq { width:100%; border-collapse:collapse; font-size:9px; }
.rop .mq th { background:#3E5923; color:#fff; font-weight:600; padding:5px 5px; text-align:left; font-size:8.5px; white-space:nowrap; }
.rop .mq td { padding:0 5px; height:11.4mm; border-bottom:0.5px solid #E3E0D3; vertical-align:middle; white-space:nowrap; }
.rop .mq.m { font-size:8.5px; } .rop .mq.m td { height:7.6mm; } .rop .mq.p { font-size:7.5px; } .rop .mq.p td { height:4.9mm; }
.rop .mq .n { text-align:right; } .rop .mq .f { font-weight:700; } .rop .mq .o { white-space:normal; } .rop .mq .u { font-weight:800; color:#3E5923; }
.rop .mq td.ic { width:16mm; text-align:center; } .rop .mq td.bm { width:52mm; }
.rop .mt { display:flex; height:11px; border-radius:3px; overflow:hidden; background:#E3E2D6; }
.rop .mt i { display:block; height:11px; line-height:11px; color:#fff; font-style:normal; font-weight:700; font-size:7.5px; text-align:center; overflow:hidden; white-space:nowrap; }
.rop .mq.p .mt, .rop .mq.p .mt i { height:9px; line-height:9px; }
.rop .mq tr.tot td { font-weight:800; border-top:1.5px solid #3E5923; border-bottom:0; }
.rop .md { display:flex; flex-wrap:wrap; gap:1px 14px; margin-top:5px; padding-top:4px; border-top:.5px solid #D9D8C9; font-size:7.2px; line-height:1.4; color:#8C8B7C; } .rop .md b { font-weight:700; color:#7A796A; }
.rop .ml { display:flex; gap:14px; margin-top:6px; font-size:8px; color:#6b6b60; } .rop .ml i { display:inline-block; width:10px; height:8px; border-radius:2px; margin-right:4px; }
.rop .det .li { font-size:8.5px; padding:2.4px 0; } .rop .li b { white-space:nowrap; }
`;
