import { describe, expect, it } from "vitest";
import { participacaoPct, porSemana, resumir, talhoesCurto, type LinhaSeletiva } from "./seletiva";

const L = (p: Partial<LinhaSeletiva>): LinhaSeletiva => ({
  dia: "2026-10-05", fazenda: "SM", talhoes: [{ talhao: "SM 01", ha: 100 }], maquina: "PV 039", sistema: "SEA_SPRAY", operacoes: 1, ha: 0, haAplicada: 0, horas: 0,
  litros: 0, litrosPrevMedidos: 0, litrosUsadosMedidos: 0, haMedida: 0, haSemAlvo: 0, litrosSemAlvo: 0, ...p,
});

describe("economia da pulverização seletiva", () => {
  it("segue a fórmula da calculadora: previsto = área × taxa alvo; economia = 1 − usado/previsto", () => {
    // exemplo informado: 80,7 ha, alvo 80 L/ha, 1.822,2 L usados → 71,78%
    const r = resumir([L({ sistema: "SAVEFARM", ha: 80.7, haAplicada: 80.7, litros: 1822.2, litrosPrevMedidos: 80.7 * 80, litrosUsadosMedidos: 1822.2, haMedida: 80.7 })]);
    expect(r.litrosPrevistos).toBeCloseTo(6456, 1);
    expect(r.litrosEconomizados).toBeCloseTo(4633.8, 1);
    expect(r.economiaPct).toBeCloseTo(71.78, 2);
    expect(r.coberturaPct).toBe(100);
  });

  it("onde falta a taxa alvo usa 80 (SaveFarm) ou 100 L/ha (See & Spray) e marca a área como estimada", () => {
    const sf = resumir([L({ sistema: "SAVEFARM", ha: 100, haAplicada: 100, litros: 3000, haSemAlvo: 100, litrosSemAlvo: 3000 })]);
    expect(sf.litrosPrevistos).toBe(8000);
    expect(sf.economiaPct).toBeCloseTo(62.5, 1);
    expect(sf.haEstimada).toBe(100);
    expect(sf.economiaMedidaPct).toBeNull();
    const ss = resumir([L({ ha: 100, haAplicada: 40, litros: 4000, haSemAlvo: 100, litrosSemAlvo: 4000 })]);
    expect(ss.litrosPrevistos).toBe(10000);
    expect(ss.naoAplicadaPct).toBeCloseTo(60, 5);
  });

  it("agrupa hectares por semana (segunda a domingo) e calcula participação", () => {
    const s = porSemana([L({ dia: "2026-10-05", ha: 50 }), L({ dia: "2026-10-11", ha: 30 }), L({ dia: "2026-10-12", sistema: "SAVEFARM", ha: 20 })]);
    expect(s.map((x) => x.ini)).toEqual(["2026-10-05", "2026-10-12"]);
    expect(s[0]!.SEA_SPRAY).toBe(80);
    expect(s[1]!.SAVEFARM).toBe(20);
    expect(participacaoPct(25, 75)).toBe(25);
    expect(participacaoPct(0, 0)).toBeNull();
  });
});

describe("talhões da aplicação", () => {
  const t = (...x: [string, number][]) => talhoesCurto({ talhoes: x.map(([talhao, ha]) => ({ talhao, ha })) });
  it("mostra os principais e conta o resto", () => {
    expect(t(["SM 18", 204], ["SM 19", 196])).toBe("SM 18, SM 19");
    expect(t(["VS 08", 159], ["VS 07", 110], ["VS 04", 16], ["VS 03", 4])).toBe("VS 08, VS 07 +1");
  });
  it("deixa de fora passagem e estrada", () => {
    expect(t(["UI 07", 403], ["UI 06", 0.1])).toBe("UI 07");
    expect(t(["CR ESTRADAS", 9], ["CR 11", 3])).toBe("CR 11");
    expect(t()).toBe("");
  });
});
