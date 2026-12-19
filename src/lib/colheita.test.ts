import { describe, expect, it } from "vitest";
import { montarTalhoesColheita, resumirColheita } from "./colheita";
import type { LinhaOp } from "./relatorio-operacional";

const L = (o: Partial<LinhaOp>): LinhaOp => ({ dia: "2026-01-10", fazenda: "UI", cultura: "SOYBEANS", talhao: "UI 01", maquina: "S680", modelo: "S680", tipo: "COLHEDORA", serial: "A1", implSerial: "", largura: null, ha: 100, horas: 4, litros: null, vel: 5, operationId: "o1", ...o });
const geo = [{ fazenda: "UI", talhao: "UI 01", areaHa: 200, aneis: [] }, { fazenda: "UI", talhao: "UI 02", areaHa: 100, aneis: [] }];

describe("colheita", () => {
  it("tratores não contam e a área colhida não passa da área do talhão", () => {
    const rows = [L({}), L({ dia: "2026-01-11", ha: 150 }), L({ tipo: "TRATOR", maquina: "TR 032", serial: "T1", ha: 90, talhao: "UI 02" })];
    const t = montarTalhoesColheita(rows, geo, null);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ talhao: "UI 01", area: 200, colhido: 200, situacao: "CONCLUIDO" });
  });
  it("linha sem máquina identificada conta; leitura absurda não", () => {
    const rows = [L({ serial: "", maquina: "", ha: 50 }), L({ ha: 5000, horas: 1 })];
    expect(montarTalhoesColheita(rows, geo, null)[0]).toMatchObject({ colhido: 50, situacao: "EM_COLHEITA" });
  });
  it("resumo por fazenda soma talhões e projeta o término", () => {
    const rows = [L({ ha: 100, dia: "2026-01-09" }), L({ ha: 100, dia: "2026-01-10" })];
    const t = montarTalhoesColheita(rows, geo, null);
    const r = resumirColheita(t, rows, "2026-01-10").get("UI")!;
    expect(r).toMatchObject({ area: 200, colhido: 200, status: "CONCLUIDO", diasEfetivos: 2 });
  });
});
