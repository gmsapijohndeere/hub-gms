import { describe, expect, it } from "vitest";
import { montarCentral, textoDe, type Notificacao } from "./notificacoes";
import { contraMedia, somarDias, somarMotor } from "./resumo-dia";

const n = (id: number, x: Partial<Notificacao>): Notificacao => ({ id, criadoEm: "2026-12-26T10:00:00Z", tipo: "ANDAMENTO", fazenda: "SM", titulo: "t", corpo: "c", url: "/andamento", dados: {}, lida: false, ...x });
const resumo = (id: number, fazenda: string, ha: number, x: Partial<Notificacao> = {}) => n(id, { tipo: "RESUMO", fazenda, titulo: `Resumo de 25/12 · ${fazenda}`, url: `/resumo-diario?dia=2026-12-25&fazenda=${fazenda}`, dados: { dia: "2026-12-25", ha: { Colheita: ha }, trab_s: 6000, motor_s: 10000, graves: 1 }, ...x });

describe("central de notificações", () => {
  it("junta os resumos do mesmo dia de várias fazendas numa linha só", () => {
    const [d] = montarCentral([resumo(1, "SM", 800.4), resumo(2, "CR", 700, { lida: true }), n(3, { criadoEm: "2026-12-26T15:10:00Z" })]);
    expect(d!.dia).toBe("2026-12-26");
    expect(d!.linhas.map((l) => l.ids)).toEqual([[3], [1, 2]]);
    expect(d!.linhas[1]).toMatchObject({ titulo: "Resumo de 25/12 · 2 fazendas", corpo: "Colheita 1.500 ha · utilização 60% · 2 alertas graves", url: "/resumo-diario?dia=2026-12-25", lida: false, fazendas: ["CR", "SM"] });
  });
  it("com uma fazenda só, o resumo leva direto a ela", () => {
    expect(montarCentral([resumo(1, "SM", 800)])[0]!.linhas[0]!.url).toBe("/resumo-diario?dia=2026-12-25&fazenda=SM");
  });
  it("separa pelo dia de Cuiabá e põe o mais novo primeiro", () => {
    expect(montarCentral([n(1, { criadoEm: "2026-12-26T03:30:00Z" }), n(2, { criadoEm: "2026-12-26T04:30:00Z" })]).map((d) => d.dia)).toEqual(["2026-12-26", "2026-12-25"]);
  });
  it("alerta vermelho aparece em português", () => {
    expect(textoDe({ tipo: "GRAVE", corpo: "x", dados: { descricao: "Water in fuel detected. - Drain." } })).toBe("Água no combustível detectada");
  });
});
describe("resumo do dia", () => {
  it("utilização é o tempo trabalhando sobre o motor ligado", () => {
    const m = { maquina: "a", tipo: "", trabS: 60, transpS: 20, ociosoS: 20, motorS: 100, litros: 5, litrosOcioso: 1, ha: null };
    expect(somarMotor([m, { ...m, trabS: 80, ociosoS: 0 }])).toMatchObject({ uso: 70, maquinas: 2, litros: 10 });
    expect(somarMotor([]).uso).toBeNull();
  });
  it("compara com a média só quando há histórico", () => { expect([contraMedia({ ha: 120, media7: 100 }), contraMedia({ ha: 120, media7: 0 })]).toEqual([20, null]); });
  it("soma dias atravessando o mês", () => { expect(somarDias("2027-01-01", -1)).toBe("2026-12-31"); });
});
