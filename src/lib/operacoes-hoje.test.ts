import { describe, expect, it } from "vitest";
import { casasHa, daEpoca, operacoesDeHoje } from "./operacoes-hoje";
import type { TrabalhoDia } from "./trabalho";

const l = (dia: string, atividade: string, cultura: string, ha: number, x: Partial<TrabalhoDia> = {}) => ({ dia, atividade, cultura, ha, horas: 1, fazenda: "VS", talhao: "VS 01", maquina: "CL07", ...x }) as TrabalhoDia;
const HOJE = "2026-12-26";

describe("operações de hoje", () => {
  it("mostra as operações da época mesmo sem área", () => {
    expect(operacoesDeHoje([], HOJE).map((o) => [o.nome, o.ha, o.media])).toEqual([["Colheita de soja", 0, null], ["Plantio de milho", 0, null], ["Plantio de algodão", 0, null]]);
    expect(daEpoca("2027-04-10")).toEqual([]);
  });
  it("soma hoje, junta CORN e CORN_WET e separa por fazenda", () => {
    const r = operacoesDeHoje([l(HOJE, "PLANTIO", "CORN_WET", 10), l(HOJE, "PLANTIO", "CORN", 30, { fazenda: "SM", talhao: "SM 04", maquina: "TR 1" }), l(HOJE, "PULVERIZACAO", "", 80)], HOJE);
    expect(r.find((o) => o.nome === "Plantio de milho")).toMatchObject({ ha: 40, talhoes: 2, maquinas: 2, haPorHora: 20, porFazenda: [{ fazenda: "SM", ha: 30 }, { fazenda: "VS", ha: 10 }] });
    expect(r.at(-1)?.nome).toBe("Pulverização");
  });
  it("média só dos dias com operação, sem contar hoje", () => {
    const r = operacoesDeHoje([l(HOJE, "COLHEITA", "SOYBEANS", 6), l("2026-12-24", "COLHEITA", "SOYBEANS", 60), l("2026-12-24", "COLHEITA", "SOYBEANS", 40), l("2026-12-22", "COLHEITA", "SOYBEANS", 50)], HOJE);
    expect(r[0]).toMatchObject({ ha: 6, media: 75, diasMedia: 2 });
  });
  it("operação fora da época e sem área hoje não vira cartão", () => {
    expect(operacoesDeHoje([l("2026-12-24", "PREPARO_SOLO", "", 60)], HOJE)).toHaveLength(3);
  });
  it("soma a área que a John Deere já totalizou, sem mexer no rendimento", () => {
    const r = operacoesDeHoje([l(HOJE, "COLHEITA", "SOYBEANS", 13.64, { horas: 2 })], HOJE, [{ fazenda: "VS", talhao: "VS 01", atividade: "COLHEITA", cultura: "SOYBEANS", ha: 2.26 }]);
    expect(r[0]?.ha).toBeCloseTo(15.9);
    expect(r[0]).toMatchObject({ talhoes: 1, haPorHora: 6.82, porFazenda: [{ fazenda: "VS" }] });
  });
  it("casas da área", () => expect([casasHa(0), casasHa(6.03), casasHa(386)]).toEqual([0, 1, 0]));
});
