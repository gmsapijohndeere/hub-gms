import { describe, expect, it } from "vitest";
import { filtrarLinhas, type LinhaOp } from "./relatorio-operacional";

const base: LinhaOp = { dia: "2026-01-17", fazenda: "AL", cultura: "SOYBEANS", talhao: "AL 03", maquina: "CL 029 - S670", modelo: "S670", tipo: "COLHEDORA", serial: "1CQS670AEE0090145", implSerial: "", largura: null, ha: 80, horas: 8, litros: 300, vel: 6, operationId: "op" };

describe("filtrarLinhas", () => {
  it("mantém linhas plausíveis de colheitadeira", () => {
    expect(filtrarLinhas([base], "COLHEITA")).toHaveLength(1);
  });
  it("descarta leitura corrompida (velocidade e área absurdas)", () => {
    const ruim = { ...base, ha: 846170.762, horas: 3.198, vel: 874840963.29 };
    expect(filtrarLinhas([base, ruim], "COLHEITA")).toHaveLength(1);
  });
  it("descarta máquina sem serial ou que não é colheitadeira na colheita", () => {
    expect(filtrarLinhas([{ ...base, serial: "" }, { ...base, tipo: "OUTRO" }], "COLHEITA")).toHaveLength(0);
  });
});
