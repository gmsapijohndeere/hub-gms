import { describe, expect, it } from "vitest";
import { analisarPrazo, prazoDe } from "./prazos";

describe("prazos de plantio", () => {
  it("prazo cai no ano certo da safra", () => {
    expect(prazoDe("26/27", "SOYBEANS")).toBe("2026-10-20");
    expect(prazoDe("26/27", "COTTON")).toBe("2027-01-20");
    expect(prazoDe("26/27", "CORN")).toBe("2027-02-20");
  });
  it("soja concluída com área depois do prazo", () => {
    const a = analisarPrazo({ cultura: "SOYBEANS", nome: "Soja", prazo: "2026-10-20", meta: 1000, realizado: 1000, dias: [{ dia: "2026-10-10", ha: 900 }, { dia: "2026-11-02", ha: 100 }], hoje: "2026-12-20" });
    expect(a.status).toBe("concluido-atrasado");
    expect(a.haAposPrazo).toBe(100);
    expect(Math.round(a.pctAtePrazo)).toBe(90);
  });
  it("algodão no prazo quando o ritmo cobre o que falta", () => {
    const dias = ["2026-12-17", "2026-12-18", "2026-12-19"].map((dia) => ({ dia, ha: 100 }));
    const a = analisarPrazo({ cultura: "COTTON", nome: "Algodão", prazo: "2027-01-20", meta: 2000, realizado: 300, dias, hoje: "2026-12-20" });
    expect(a.diasRestantes).toBe(31);
    expect(a.status).toBe("no-prazo"); // 1700 ha / 100 ha/dia = 17 dias < 31
    const b = analisarPrazo({ cultura: "COTTON", nome: "Algodão", prazo: "2027-01-20", meta: 8000, realizado: 300, dias, hoje: "2026-12-20" });
    expect(b.status).toBe("em-risco"); // 7700 ha / 100 = 77 dias > 31
  });
  it("dia parado conta no ritmo, e o dia de hoje pela metade não conta", () => {
    const base = { cultura: "COTTON", nome: "Algodão", prazo: "2027-01-20", meta: 2000, realizado: 300, hoje: "2026-12-20" };
    const parado = analisarPrazo({ ...base, dias: ["2026-12-10", "2026-12-11", "2026-12-12"].map((dia) => ({ dia, ha: 100 })) });
    expect([parado.ritmoAtual, parado.status]).toEqual([30, "em-risco"]); // 300 ha em 10 dias corridos; faltam 1700 ha em 31 dias
    const cedo = analisarPrazo({ ...base, dias: [{ dia: "2026-12-18", ha: 100 }, { dia: "2026-12-19", ha: 100 }, { dia: "2026-12-20", ha: 5 }] });
    expect([cedo.ritmoAtual, cedo.status]).toEqual([100, "no-prazo"]);
  });
  it("aguardando início quando não há ritmo e o prazo está longe", () => {
    const a = analisarPrazo({ cultura: "CORN", nome: "Milho", prazo: "2027-02-20", meta: 5000, realizado: 0, dias: [], hoje: "2026-12-20" });
    expect(a.status).toBe("aguardando");
  });
});
