import { describe, expect, it } from "vitest";
import { COR_OP } from "./cores-operacao";
import { figuraDe, svgTalhao } from "./icones-relatorio";

const quadrado = (x: number) => [[[x, -13], [x + 0.01, -13], [x + 0.01, -13.01], [x, -13.01], [x, -13]]];
const geo = [{ fazenda: "VS", talhao: "VS 01", areaHa: 100, aneis: quadrado(-55) }, { fazenda: "VS", talhao: "VS 02", areaHa: 100, aneis: quadrado(-55.02) }];

describe("figuras do relatório", () => {
  it("reconhece a máquina pelo nome", () => {
    expect(["CL 040 - S690", "CL 043 - CP690", "CL08 TC184 - STS9770", "TC 01 - S680", "TR 128 - 8400R", "TR 010 - 9540RX", "PV 028 - 4040M", "VC 117"].map((n) => figuraDe(n)))
      .toEqual(["colheitadeira", "algodao", "colheitadeira", "colheitadeira", "trator", "trator", "pulverizador", "caminhao"]);
    expect(["TR 053 - 4040DN", "TR 171 - 400R DN"].map((n) => figuraDe(n, "Sprayer"))).toEqual(["distribuidor", "distribuidor"]);
    expect(figuraDe("X", "Sprayer")).toBe("pulverizador");
  });
  it("talhão sai na cor da operação e sem desenho não quebra", () => {
    expect(svgTalhao(geo, "VS", "VS 01", "COLHEITA")).toContain(COR_OP["COLHEITA"]);
    expect(svgTalhao(geo, "VS", "VS 99", "COLHEITA")).toBe("");
  });
});
