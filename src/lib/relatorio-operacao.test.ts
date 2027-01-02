import { describe, expect, it } from "vitest";
import type { Imagem, MapaOperacao } from "./mapa-operacao";
import { resumir } from "./relatorio-html";
import { faixaTexto, fmtTaxa, htmlRelatorioOperacao, motorDaMaquina } from "./relatorio-operacao";
import type { TrabalhoDia } from "./trabalho";
import type { UtilizacaoColheitaDia, UtilizacaoDia } from "./utilizacao";

const linha = (x: Partial<TrabalhoDia>): TrabalhoDia => ({
  dia: "2026-12-29", fazenda: "SM", atividade: "FERTILIZANTE", talhao: "SM 04", cultura: "", maquina: "TR 171 - 400R DN", operador: "Volmir", produto: "KCL -R1",
  ha: 37.523, haAplicada: 37.487, horas: 0.646, haPorHora: 58.09, litros: 20.3, lPorHa: 0.54, velocidade: 21.91, taxaAplicada: 104.48, taxaAlvo: 100, taxaUnid: "kg1ha-1",
  desvioPct: 4.5, alertaTaxa: false, vento: 12, operationId: "7cccfdc8-0c28-46ac-b8dd-3c33011f4523", ultimoPonto: "2026-12-29T12:21:58+00:00", ...x,
});
const img = (rotulos: [number, number][]): Imagem => ({ dataUrl: "data:image/png;base64,AAAA", mini: "data:image/png;base64,AAAA", largura: 100, altura: 80, casas: 0, media: 101, classes: rotulos.map(([de, ate], i) => ({ de, ate, cor: "#FDB813", pct: 100 / rotulos.length, ha: 5 + i })) });
const mapa = (camadas: string[]): MapaOperacao => ({
  nx: 10, ny: 10, cellM: 1, bbox: [0, 0, 1, 1], contorno: [[[0, 0], [1, 0], [1, 1]]], recorte: true, cobertura: "AA==", maquinas: [{ id: "1", nome: "Dry Spreader", serie: "1NW4DN", operador: "Volmir", pontos: 10 }], produto: "KCL -R1", meta: null,
  camadas: camadas.map((chave) => ({ chave, rotulo: chave === "AppliedRate" ? "Taxa aplicada" : chave === "TargetRate" ? "Taxa alvo" : "Velocidade", unidade: chave === "VEHICLSPEED" ? "km/h" : "kg/ha", valores: new Float32Array(0) })),
  stats: { pontos: 10, validos: 10, descartados: 0, areaBrutaHa: 37.5, areaCoberturaHa: 35.4, sobreposicaoPct: 5.6, volumeL: 3904, taxaMediaPond: 104.3, taxaAlvoPond: 100, cvPct: 17, dentro5Pct: 50, dentro10Pct: 80, dentro20Pct: 90,
    velMedia: 21.9, elevMedia: 398, combustivelL: 20, temp: 32, umidade: null, deltaT: null, condPct: null, precisaoPct: 90, inicioIso: "2026-12-29T11:17:07.799Z", fimIso: "2026-12-29T12:21:58.795Z", tempIni: 32, tempFim: 32,
    ventoMedia: 12, ventoDir: "N", ventoIni: null, ventoFim: null, ceu: null },
});

describe("PDF da operação", () => {
  it("usa os mesmos números da tela Trabalho e mostra a legenda com faixa, hectares e percentual", () => {
    const r = resumir([linha({})])!;
    const h = htmlRelatorioOperacao(r, mapa(["AppliedRate", "TargetRate", "VEHICLSPEED"]), [img([[105, 463], [94, 105], [23, 94]]), img([[100, 100]]), img([[20, 24], [15, 20]])], { principal: 0, outras: [1, 2], localizacao: "data:image/png;base64,BBBB" });
    expect(h.match(/class="pg"/g)).toHaveLength(3); // mapa, máquinas, outras camadas
    expect(h).toContain("37,5 ha");
    expect(h).toContain("104,5 kg/ha");
    expect(h).toContain("alvo 100,0 kg/ha");
    expect(h).toContain("3.917 kg"); // 104,48 × 37,487
    expect(h).toContain("0,54 l/ha"); // combustível ÷ área da tela, não a do desenho
    expect(h).toContain("94 – 105");
    expect(h).toContain("Onde fica no talhão SM 04");
    expect(h).toContain("Máquinas e utilização do motor");
    expect(h).toContain("talhão sem aplicação");
    expect(h).toContain("pág. 3/3");
    expect(h).not.toContain("Umidade relativa"); // sensor sem leitura não vira linha vazia
  });

  it("separa área trabalhada e aplicada quando diferem, e abre a tabela quando há mais de uma linha", () => {
    const r = resumir([linha({ maquina: "Caminhão Coletor", ha: 70.785, haAplicada: 64.446, taxaAplicada: 199.04, taxaAlvo: 200 }), linha({ dia: "2026-12-30", maquina: "Caminhão Coletor", ha: 10, haAplicada: 10, taxaAplicada: 200, taxaAlvo: 200 })])!;
    const h = htmlRelatorioOperacao(r, mapa(["AppliedRate"]), [img([[190, 210]])], { principal: 0, outras: [] });
    expect(h).toContain("Área trabalhada");
    expect(h).toContain("80,8 ha");
    expect(h).toContain("74,4 ha");
    expect(h).not.toContain("Passadas por máquina e dia");
    expect(h.match(/class="pg"/g)).toHaveLength(2);
  });

  it("folha das máquinas: figura, operador e motor só dos dias no talhão; dá para tirar do PDF", () => {
    const r = resumir([linha({ maquina: "CL 054 - S780", atividade: "COLHEITA", cultura: "SOYBEANS" })])!;
    const u = (dia: string, maquina: string, t: number, o: number) => ({ dia, maquina, trabalhandoS: t, transporteS: 0, ociosoS: o }) as UtilizacaoDia;
    const util = [u("2026-12-29", "CL 054 - S780", 7200, 1800), u("2026-12-28", "CL 054 - S780", 9999, 0), u("2026-12-29", "CL 055 - S780", 9999, 0)];
    const h = htmlRelatorioOperacao(r, mapa(["VEHICLSPEED"]), [img([[1, 2]])], { principal: 0, outras: [], detalhes: false, utilizacao: util });
    expect(h.match(/class="pg"/g)).toHaveLength(2);
    expect(h).toContain("colheitadeira-soja.png");
    expect(h).toContain("80 %");
    expect(h).toContain("2 h 30 min");
    expect(h).not.toContain("card dx");
    const so = htmlRelatorioOperacao(r, mapa(["VEHICLSPEED"]), [img([[1, 2]])], { principal: 0, outras: [], detalhes: false, maquinas: false });
    expect(so.match(/class="pg"/g)).toHaveLength(1);
  });

  it("colheita: manobra e descarga parada saem de dentro do trabalhando, com as legendas", () => {
    const linhas = [linha({ atividade: "COLHEITA", maquina: "CL 054 - S780", taxaAplicada: null, taxaAlvo: null })];
    const util = [{ dia: "2026-12-29", maquina: "CL 054 - S780", trabalhandoS: 7000, transporteS: 2000, ociosoS: 1000 }] as UtilizacaoDia[];
    const colheita = [{ dia: "2026-12-29", maquina: "CL 054 - S780", colhendoS: 5500, manobraS: 1000, descargaParadoS: 500, ociosoS: 1000, deslocamentoS: 2000 }] as UtilizacaoColheitaDia[];
    expect(motorDaMaquina("CL 054 - S780", linhas, util, colheita)).toMatchObject({ trabalhando: 7000, manobra: 1000, descarga: 500, total: 10000 });
    const html = htmlRelatorioOperacao(resumir(linhas)!, mapa(["WetMass"]), [img([[0, 50]])], { principal: 0, outras: [], utilizacao: util, colheita });
    expect(html).toContain("Colhendo · manobra · descarga · ocioso · deslocamento");
    expect(html).toContain("width:55.0%");
    expect(html).toContain("Descarregando parado</b>");
    expect(html).toContain("70 %");
    // sem o detalhe, a barra continua com os três estados
    expect(htmlRelatorioOperacao(resumir(linhas)!, mapa(["WetMass"]), [img([[0, 50]])], { principal: 0, outras: [], utilizacao: util })).toContain("Trabalhando · transporte · ocioso");
  });

  it("colheita: a segunda folha repete a primeira com o mapa corrigido, e ele não entra de novo nos demais mapas", () => {
    const r = resumir([linha({ atividade: "COLHEITA", maquina: "CL 054 - S780", taxaAplicada: null, taxaAlvo: null })])!;
    const m = mapa(["WetMass", "Moisture", "ProdCorrigida"]), ims = [img([[0, 50], [50, 90]]), img([[10, 14]]), img([[60, 70], [70, 80]])];
    const h = htmlRelatorioOperacao(r, m, ims, { principal: 0, outras: [1, 2], corrigido: 2, maquinas: false });
    expect(h.match(/class="pg"/g)).toHaveLength(3); // máquinas, corrigido, umidade
    expect(h.match(/class="hero"/g)).toHaveLength(2);
    expect(h.match(/class="card mini"/g)).toHaveLength(1);
    expect(h).toContain("leituras igualadas entre máquinas e passadas");
    expect(htmlRelatorioOperacao(r, m, ims, { principal: 0, outras: [1], corrigido: null, maquinas: false }).match(/class="hero"/g)).toHaveLength(1);
    // o corrigido escolhido como mapa principal não se repete na segunda folha
    expect(htmlRelatorioOperacao(r, m, ims, { principal: 2, outras: [], corrigido: 2, maquinas: false }).match(/class="hero"/g)).toHaveLength(1);
  });

  it("textos da legenda", () => {
    expect(faixaTexto({ de: 100, ate: 100, cor: "", pct: 100, ha: 1 }, 0)).toBe("100");
    expect(faixaTexto({ de: 19.7, ate: 21.4, cor: "", pct: 1, ha: 1 }, 1)).toBe("19,7 – 21,4");
    expect(fmtTaxa(104.48)).toBe("104,5");
    expect(fmtTaxa(86981.09)).toBe("86.981");
  });
});
