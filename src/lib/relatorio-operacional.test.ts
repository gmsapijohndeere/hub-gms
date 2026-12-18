import { describe, expect, it } from "vitest";
import { colheitadeiraPorNome, filtrarLinhas, type LinhaOp } from "./relatorio-operacional";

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

describe("colheitadeiras sem número de série (identificadas pelo nome)", () => {
  const semSerial = (maquina: string, over: Partial<LinhaOp> = {}): LinhaOp => ({ ...base, serial: `NOME:${maquina}`, maquina, tipo: "", ...over });
  it("reconhece nomes de colheitadeira", () => {
    for (const n of ["TC 420 - S670", "TC 417 - S550", "670", "s680", "CL 031 - S790", "9770 STS"]) expect(colheitadeiraPorNome(n), n).toBe(true);
  });
  it("não confunde trator, pulverizador ou frota sem modelo", () => {
    for (const n of ["TC 420", "TR 160 - 8400R", "PV 12 - 4040M", "CP770 - 1", "Combine"]) expect(colheitadeiraPorNome(n), n).toBe(false);
  });
  it("colheita inclui a linha sem serial pelo nome; plantio nunca inclui", () => {
    const l = semSerial("TC 420 - S670");
    expect(filtrarLinhas([l], "COLHEITA")).toHaveLength(1);
    expect(filtrarLinhas([l], "PLANTIO")).toHaveLength(0);
    expect(filtrarLinhas([semSerial("TC 420")], "COLHEITA")).toHaveLength(0);
  });
});
