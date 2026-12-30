import { describe, expect, it } from "vitest";
import { participacaoPct, porSemana, resumir, talhoesCurto, type LinhaSeletiva } from "./seletiva";

const L = (p: Partial<LinhaSeletiva>): LinhaSeletiva => ({
  dia: "2026-10-05", fazenda: "SM", talhoes: [{ talhao: "SM 01", ha: 100 }], maquina: "PV 039", sistema: "SEA_SPRAY", operacoes: 1, ha: 0, haAplicada: 0, horas: 0,
  litros: 0, litrosPrevistos: 0, litrosEconomizados: 0, haMedida: 0, haSemAlvo: 0, ...p,
});

describe("economia da pulverização seletiva", () => {
  it("SaveFarm: previsto = área × taxa alvo; economia = 1 − usado/previsto", () => {
    // exemplo informado: 80,7 ha, alvo 80 L/ha, 1.822,2 L usados → 71,78%
    const r = resumir([L({ sistema: "SAVEFARM", ha: 80.7, haAplicada: 80.7, litros: 1822.2, litrosPrevistos: 80.7 * 80, litrosEconomizados: 80.7 * 80 - 1822.2, haMedida: 80.7 })]);
    expect(r.litrosPrevistos).toBeCloseTo(6456, 1);
    expect(r.litrosEconomizados).toBeCloseTo(4633.8, 1);
    expect(r.economiaPct).toBeCloseTo(71.78, 2);
    expect(r.coberturaPct).toBe(100);
  });

  it("See & Spray: economia segue a área que não recebeu calda, não os litros", () => {
    // 100 ha, 40 ha aplicados a 110 L/ha (4.400 L), alvo 100 L/ha: economia = 60 ha × 100
    const r = resumir([L({ ha: 100, haAplicada: 40, litros: 4400, litrosPrevistos: 10000, litrosEconomizados: 6000, haMedida: 100 })]);
    expect(r.litrosEconomizados).toBe(6000);
    expect(r.economiaPct).toBeCloseTo(60, 5);
    expect(r.litrosUsados).toBe(4400);
    expect(r.naoAplicadaPct).toBeCloseTo(60, 5);
  });

  it("agrupa hectares por semana (segunda a domingo) e calcula participação", () => {
    const s = porSemana([L({ dia: "2026-10-05", ha: 50 }), L({ dia: "2026-10-11", ha: 30 }), L({ dia: "2026-10-12", sistema: "SAVEFARM", ha: 20 })]);
    expect(s.map((x) => x.ini)).toEqual(["2026-10-05", "2026-10-12"]);
    expect(s[0]!.SEA_SPRAY).toBe(80);
    expect(s[1]!.SAVEFARM).toBe(20);
    expect(participacaoPct(25, 100)).toBe(25);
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
