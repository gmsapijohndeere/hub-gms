import { describe, expect, it } from "vitest";
import { REGRAS_PADRAO, classificar } from "./maquina-classe";

const c = (nome: string, modelo: string, manual?: string) => classificar({ nome, modelo, manual }, REGRAS_PADRAO);

describe("classificar máquinas", () => {
  it("separa distribuidores (DN) dos pulverizadores e tratores", () => {
    expect(c("TR 170 - 400R DN", "400R DN")).toBe("DISTRIBUIDORES");
    expect(c("TR 044 - 4040DN", "M4040DN")).toBe("DISTRIBUIDORES");
    expect(c("PV 021 - 4040M", "M4040")).toBe("PULVERIZADORES");
    expect(c("PV 039 - 440R", "440R")).toBe("PULVERIZADORES");
    expect(c("TR 051 - 8400R", "8400R")).toBe("TRATORES");
  });
  it("colheitadeiras e outros", () => {
    expect(c("CL 037 - S690", "S690")).toBe("COLH_GRAOS");
    expect(c("CL 054 - S780", "S780")).toBe("COLH_GRAOS");
    expect(c("CL 053 - CP770", "CP770")).toBe("COLH_ALGODAO");
    expect(c("S770 N25", "S770")).toBe("COLH_GRAOS");
    expect(c("S680 N58", "S680")).toBe("COLH_GRAOS");
    expect(c("9770 N06", "9770 STS")).toBe("COLH_GRAOS");
    expect(c("VC 082 - AXOR 3131", "CAMINHÃO")).toBe("OUTROS");
  });
  it("tipo forçado manualmente vale mais que as regras", () => {
    expect(c("TR 051 - 8400R", "8400R", "OUTROS")).toBe("OUTROS");
  });
});
