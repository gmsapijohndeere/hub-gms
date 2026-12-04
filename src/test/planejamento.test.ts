import { describe, expect, it } from "vitest";
import { validatePlanejamento } from "@/lib/planejamento";
import type { PlanejamentoInput } from "@/lib/types";

const base: PlanejamentoInput = {
  safraId: "s", fazendaId: "SM", operacao: "plantio", culturaId: "milho",
  talhaoIds: ["SM-01"], insumoId: "v1", quantidade: 60000,
  dataInicio: "2026-10-01", dataFim: "2026-10-20",
};

describe("validatePlanejamento", () => {
  it("accepts a complete plan", () => expect(validatePlanejamento(base)).toEqual([]));
  it("requires at least one talhão", () =>
    expect(validatePlanejamento({ ...base, talhaoIds: [] })).toContain("Selecione ao menos um talhão."));
  it("rejects end date before start", () =>
    expect(validatePlanejamento({ ...base, dataFim: "2026-09-01" }).length).toBe(1));
});
