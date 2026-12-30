import { describe, expect, it } from "vitest";
import type { TrabalhoDia } from "./trabalho";
import { acharTrabalho, agruparTrabalhos, chaveProduto, deparaDe, normalizarProduto, porMaquina } from "./trabalho-talhao";

const OP = (n: number) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
const linha = (x: Partial<TrabalhoDia>): TrabalhoDia => ({
  dia: "2026-12-29", fazenda: "SM", atividade: "FERTILIZANTE", talhao: "SM 04", cultura: "", maquina: "TR 171", operador: "", produto: "KCL", ha: 10, haAplicada: 10, horas: 1, haPorHora: 10,
  litros: 5, lPorHa: 0.5, velocidade: 18, taxaAplicada: 100, taxaAlvo: 100, taxaUnid: "kg1ha-1", desvioPct: 0, alertaTaxa: false, vento: null, operationId: OP(1), ultimoPonto: null, ...x,
});
const DEPARA = deparaDe([{ nomeJd: "KCL", produto: "KCL" }, { nomeJd: "KCL -R1", produto: "KCL" }, { nomeJd: "KCL RASPA DE PATIO", produto: "KCL" }, { nomeJd: "MICRON", produto: "MICRON" }, { nomeJd: "SEM LIGACAO", produto: "" }]);

describe("trabalho por talhão", () => {
  it("nomes do mesmo produto viram um só, com ou sem o de-para do cadastro", () => {
    expect(normalizarProduto("KCL -R1")).toBe("KCL");
    expect(normalizarProduto("KCL~45 DAE")).toBe("KCL");
    expect(normalizarProduto("Micron~16")).toBe("MICRON");
    expect(normalizarProduto("SS-2593")).toBe("SS-2593");
    expect(chaveProduto("FERTILIZANTE", "KCL RASPA DE PATIO", DEPARA)).toBe("KCL");
    expect(chaveProduto("FERTILIZANTE", "KCL RASPA DE PATIO", null)).toBe("KCL RASPA DE PATIO");
    expect(chaveProduto("FERTILIZANTE", "---", DEPARA)).toBe("—");
    expect(chaveProduto("COLHEITA", "GUAPO", DEPARA)).toBe("");
    expect(DEPARA.has("SEM LIGACAO")).toBe(false);
  });

  it("duas máquinas com nomes diferentes do mesmo adubo: um trabalho só, com as duas operações", () => {
    const t = agruparTrabalhos([
      linha({ maquina: "TR 171 - 400R DN", produto: "KCL -R1", ha: 37.5, haAplicada: 37.5, taxaAplicada: 104, taxaAlvo: 100, operationId: OP(1) }),
      linha({ maquina: "Caminhão Coletor", produto: "KCL", ha: 70.8, haAplicada: 64.4, taxaAplicada: 199, taxaAlvo: 200, operationId: OP(2) }),
      linha({ maquina: "TR 163 - 8400R", produto: "---", ha: 0.9, haAplicada: 0.6, taxaUnid: "l1ha-1", taxaAlvo: 40, operationId: OP(3) }),
      linha({ maquina: "TR 151", produto: "MICRON", ha: 50, taxaUnid: "l1ha-1", operationId: OP(4) }),
    ], DEPARA);
    expect(t.map((x) => x.produto).sort()).toEqual(["", "KCL", "MICRON"]);
    const kcl = t.find((x) => x.produto === "KCL")!;
    expect(kcl.ops).toEqual([OP(2), OP(1)]); // a de maior área primeiro
    expect(kcl.ha).toBeCloseTo(108.3, 6);
    expect(kcl.maquinas).toEqual(["Caminhão Coletor", "TR 171 - 400R DN"]);
    expect(kcl.taxa).toBeCloseTo((104 * 37.5 + 199 * 64.4) / (37.5 + 64.4), 6);
  });

  it("plantio e colheita: um trabalho por talhão, com todas as variedades; lançamento à mão soma na área e não entra no mapa", () => {
    const t = agruparTrabalhos([
      linha({ atividade: "COLHEITA", talhao: "VS 01", fazenda: "VS", dia: "2026-12-26", maquina: "CL07", produto: "GUAPO", ha: 7.5, operationId: OP(1) }),
      linha({ atividade: "COLHEITA", talhao: "VS 01", fazenda: "VS", dia: "2026-12-27", maquina: "CL10", produto: "GUAPO", ha: 10.1, operationId: OP(2) }),
      linha({ atividade: "COLHEITA", talhao: "VS 01", fazenda: "VS", dia: "2026-12-27", maquina: "CL08", produto: "---", ha: 0, operationId: OP(1) }),
      linha({ atividade: "COLHEITA", talhao: "VS 01", fazenda: "VS", dia: "2026-12-29", maquina: "Lançamento manual", produto: "GUAPO", ha: 12.1, operationId: "MANUAL:5" }),
    ]);
    expect(t).toHaveLength(1);
    expect(t[0]!.produto).toBe("GUAPO");
    expect(t[0]!.ops).toEqual([OP(2), OP(1)]);
    expect(t[0]!.ha).toBeCloseTo(29.7, 6);
    expect([t[0]!.ini, t[0]!.fim, t[0]!.dias]).toEqual(["2026-12-26", "2026-12-29", 3]);
  });

  it("parada longa separa os trabalhos: o KCL da soja não se mistura com o do algodão", () => {
    const linhas = [
      linha({ dia: "2026-11-02", operationId: OP(1) }), linha({ dia: "2026-11-05", operationId: OP(1) }),
      linha({ dia: "2026-12-28", operationId: OP(2) }), linha({ dia: "2026-12-29", operationId: OP(3) }),
    ];
    const t = agruparTrabalhos(linhas, DEPARA);
    expect(t.map((x) => [x.ini, x.fim, x.ops.length])).toEqual([["2026-12-28", "2026-12-29", 2], ["2026-11-02", "2026-11-05", 1]]);
    const alvo = { fazenda: "SM", talhao: "SM 04", atividade: "FERTILIZANTE", produto: "KCL -R1" };
    expect(acharTrabalho(t, { ...alvo, dia: "2026-12-29" }, DEPARA)?.ini).toBe("2026-12-28");
    expect(acharTrabalho(t, { ...alvo, dia: "2026-11-03" }, DEPARA)?.ini).toBe("2026-11-02");
    expect(acharTrabalho(t, { ...alvo, talhao: "SM 05", dia: "2026-11-03" }, DEPARA)).toBeNull();
  });

  it("o que cada máquina fez: soma dos dias, da que fez mais área para a que fez menos", () => {
    const m = porMaquina([
      linha({ maquina: "TR 151", operador: "Ana", dia: "2026-12-28", ha: 40, haAplicada: 40, horas: 4, litros: 60, taxaAplicada: 90 }),
      linha({ maquina: "TR 151", operador: "Ana", dia: "2026-12-29", ha: 38.3, haAplicada: 30.3, horas: 4, litros: 50, taxaAplicada: 110 }),
      linha({ maquina: "TR 169", operador: "Beto", ha: 61.5, haAplicada: 52.2, horas: 5, litros: 70 }),
    ]);
    expect(m.map((x) => x.maquina)).toEqual(["TR 151", "TR 169"]);
    expect(m[0]).toMatchObject({ dias: 2, operadores: ["Ana"], horas: 8, litros: 110 });
    expect(m[0]!.ha).toBeCloseTo(78.3, 6);
    expect(m[0]!.taxa).toBeCloseTo((90 * 40 + 110 * 30.3) / 70.3, 6);
  });
});
