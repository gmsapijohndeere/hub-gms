import { describe, expect, it } from "vitest";
import { addDias, capacidadeDiaria, haAte, montarPrevisao, segunda } from "./colheita-prevista";

const a = (fazenda: string, talhao: string, meta: number, ultimoDia: string) => ({ fazenda, talhao, meta, ultimoDia, tipo: "PLANTIO", cultura: "SOYBEANS" });

describe("previsão de colheita", () => {
  it("semana começa na segunda", () => {
    expect(segunda("2027-01-14")).toBe("2027-01-11");
    expect(segunda("2027-01-17")).toBe("2027-01-11");
    expect(addDias("2027-01-11", 7)).toBe("2027-01-18");
  });
  it("junta planilha + estimativa pelo prazo mediano e soma por semana", () => {
    const soja = [a("AL", "AL 01", 100, "2026-09-30"), a("AL", "AL 02", 200, "2026-10-01"), a("CR", "CR 35A", 50, "2026-10-20")];
    const p = montarPrevisao(soja, [{ fazenda: "AL", talhao: "AL01", colheita: "2027-01-20" }, { fazenda: "AL", talhao: "AL02", colheita: "2027-01-21" }]);
    expect(p.diasPlantioColheita).toBe(112);
    const cr = p.talhoes.find((t) => t.talhao === "CR 35A")!;
    expect(cr.estimada).toBe(true);
    expect(cr.data).toBe(addDias("2026-10-20", 112));
    expect(p.totalHa).toBe(350);
    expect(p.haEstimada).toBe(50);
    expect(haAte(p, "2027-01-20")).toBe(100);
    expect(p.semanas[0]!.ini).toBe("2027-01-18");
    expect(p.semanas[0]!.total).toBe(300);
  });
  it("capacidade das colheitadeiras", () => {
    expect(capacidadeDiaria()).toBe(1350);
    expect(capacidadeDiaria("CR")).toBe(337.5);
  });
});
