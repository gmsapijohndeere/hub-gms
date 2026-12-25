import { describe, expect, it } from "vitest";
import type { Andamento } from "./andamento";
import type { MaquinaColheita } from "./colheita-painel";
import { montarQuadro, quadroEmUso, type EntradaQuadro, type InicioColheita } from "./quadro-acao";

const A = (x: Partial<Andamento>): Andamento => ({ id: 1, epoca: "", fazenda: "VS", talhao: "VS 01", tipo: "COLHEITA", cultura: "SOYBEANS", variedade: "", situacao: "NAO_INICIADO", areaReal: 100, meta: 100, realizado: 0, restante: 100, sobreposicao: 0, pct: 0, primeiroDia: "", ultimoDia: "", janelaIni: "", janelaFim: "", encerradoManual: false, manualHa: null, fonte: "MAQUINA", maquinaHa: null, ...x });
const M = (serial: string, x: Partial<MaquinaColheita> = {}): MaquinaColheita => ({ cultura: "SOYBEANS", grupo: "GMS", serial, maquina: serial, modelo: "", parceiro: "", parceiroNome: "", fazenda: "VS", ultimo: "2027-01-12", dias: [0, 1, 1], ha: [0, 20, 20], haH: [0, 20, 20], horas: [0, 4, 4], haL: [0, 0, 0], litros: [0, 0, 0], ...x });
const I = (serial: string, horaIni: number, x: Partial<InicioColheita> = {}): InicioColheita => ({ dia: "2027-01-12", fazenda: "VS", cultura: "SOYBEANS", serial, maquina: serial, parceiro: "", horaIni, horaFim: 18, ha: 20, ...x });
const quadro = (x: Partial<EntradaQuadro>) => montarQuadro({ fazendas: ["VS"], hoje: "2027-01-13", hora: 14, semHoje: false, andamento: [], painel: null, utilizacao: [], trabalho: [], inicios: [], ...x })[0]!;

describe("quadro do que pede ação", () => {
  it("conta como pronto o que já passou da data prevista e o que foi começado", () => {
    const l = quadro({ andamento: [A({ janelaIni: "2027-01-10", restante: 300 }), A({ talhao: "VS 02", janelaIni: "2027-01-20", restante: 200, realizado: 50, situacao: "EM_ANDAMENTO" }), A({ talhao: "VS 03", janelaIni: "2027-01-14", restante: 400 }), A({ talhao: "VS 04", janelaIni: "2027-01-01", restante: 1 }), A({ talhao: "VS 05", janelaIni: "2027-01-01", restante: 90, situacao: "ENCERRADO_MANUAL" })] });
    expect([l.pronto.ha, l.pronto.talhoes, l.pronto.nivel]).toEqual([500, 2, "atencao"]); // 6 colheitadeiras × 22,5 ha = 3,7 dias
    expect(quadro({ andamento: [A({ janelaIni: "2027-01-10", restante: 600 })] }).pronto.nivel).toBe("acao");
    expect(quadro({ andamento: [A({ janelaIni: "2027-01-10", restante: 100 })] }).pronto.nivel).toBe("ok");
  });
  it("sem nada pronto mostra a próxima data", () => {
    const l = quadro({ andamento: [A({ janelaIni: "2027-01-20" }), A({ talhao: "VS 02", janelaIni: "2027-01-18" })] });
    expect([l.pronto.nivel, l.pronto.proxima]).toEqual(["sem", "2027-01-18"]);
    expect(quadroEmUso([l], "2027-01-13")).toBe(true);
    expect(quadroEmUso([l], "2027-01-01")).toBe(false);
  });
  it("depois das 11h cobra quando menos de 90% da frota está colhendo", () => {
    const painel = { maquinas: ["A", "B", "C", "D"].map((s) => M(s, s === "A" ? { dias: [1, 2, 2] } : {})) };
    const util = (serial: string, colhendoS: number) => ({ dia: "2027-01-13", principalId: serial, maquina: serial, serial, modelo: "", fazenda: "VS", colhendoS, manobraS: 0, descargaParadoS: 0, ociosoS: 0, deslocamentoS: 0, ultimoDado: null, provisorio: true, grosso: false });
    const l = quadro({ painel, utilizacao: [util("B", 3600), util("C", 60), util("X", 3600)] });
    expect([l.frota.hoje, l.frota.total, l.frota.nivel]).toEqual([2, 4, "acao"]);
    expect(quadro({ painel, utilizacao: ["B", "C", "D"].map((s) => util(s, 3600)) }).frota.nivel).toBe("ok");
    expect(quadro({ painel: { maquinas: [M("B"), M("C")] } }).frota.nivel).toBe("atencao"); // nenhuma colhendo: pode ser chuva
    expect(quadro({ painel, utilizacao: ["B", "C"].map((s) => util(s, 3600)) }).frota).toMatchObject({ hoje: 3, total: 4, nivel: "atencao" }); // uma só fora: manutenção
    expect(quadro({ painel, semHoje: true }).frota.hoje).toBeNull();
  });
  it("de manhã vale o último dia de colheita, até as 11h", () => {
    const l = quadro({ hora: 7, painel: { maquinas: [M("A"), M("B")] }, inicios: [I("A", 9), I("B", 12), I("A", 8, { dia: "2027-01-11" }), I("C", 9, { fazenda: "SM" })] });
    expect(l.frota.ultimo).toEqual({ dia: "2027-01-12", ate11: 1, total: 2 });
    expect(l.frota.nivel).toBe("atencao");
  });
  it("área colhida esperando plantio conta só talhão com milho ou algodão no plano", () => {
    const andamento = [
      A({ meta: 300, realizado: 300, restante: 0, situacao: "CONCLUIDO" }), A({ tipo: "PLANTIO", cultura: "COTTON", meta: 300, realizado: 40, restante: 260 }),
      A({ talhao: "VS 02", meta: 200, realizado: 200, restante: 0, situacao: "CONCLUIDO" }),
      A({ talhao: "VS 03", tipo: "PLANTIO", cultura: "CORN", meta: 150 }),
    ];
    const semPl = quadro({ andamento }), t = (maquina: string, dia = "2027-01-12") => ({ dia, fazenda: "VS", atividade: "PLANTIO", maquina, ha: 50 });
    expect([semPl.espera.ha, semPl.espera.talhoes, semPl.espera.plantadeiras, semPl.espera.nivel]).toEqual([260, 1, 0, "acao"]);
    const duas = quadro({ andamento, trabalho: [t("TR 1"), t("TR 2"), t("TR 3", "2027-01-02")] });
    expect([duas.espera.plantadeiras, duas.espera.porPlantadeira, duas.espera.nivel]).toEqual([2, 130, "atencao"]);
  });
});
