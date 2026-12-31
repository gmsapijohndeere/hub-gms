import { describe, expect, it } from "vitest";
import { GMS, OUTRO, jaConta, juntarObservacao, passaDoTalhao, podeLancar, quemDoLancamento, separarObservacao } from "./lancar";

describe("lançamento pela fazenda", () => {
  it("quem pode lançar", () => {
    expect(podeLancar({ role: "admin" })).toBe(true);
    expect(podeLancar({ role: "editor", fazendas: null })).toBe(true);
    expect(podeLancar({ role: "leitor", fazendas: ["CR"] })).toBe(true);
    expect(podeLancar({ role: "leitor", fazendas: null })).toBe(false);
    expect(podeLancar(null)).toBe(false);
  });
  it("motivo e observação vão e voltam", () => {
    const t = juntarObservacao("Terceiro sem sinal", " JK sem internet ");
    expect(t).toBe("Terceiro sem sinal · JK sem internet");
    expect(separarObservacao(t)).toEqual({ motivo: "Terceiro sem sinal", obs: "JK sem internet" });
    expect(separarObservacao("Máquina não enviou")).toEqual({ motivo: "Máquina não enviou", obs: "" });
    expect(separarObservacao("qualquer")).toEqual({ motivo: "", obs: "qualquer" });
  });
  it("soma só o que já conta na mesma operação, sem o próprio lançamento", () => {
    const l = [
      { atividade: "COLHEITA", situacao: "OK" as const, haConta: 10, lancamentoId: null },
      { atividade: "COLHEITA", situacao: "MANUAL" as const, haConta: 5, lancamentoId: 7 },
      { atividade: "COLHEITA", situacao: "DESCARTADO" as const, haConta: 0, lancamentoId: null },
      { atividade: "PLANTIO", situacao: "OK" as const, haConta: 30, lancamentoId: null },
    ];
    expect(jaConta(l, "COLHEITA", null)).toBe(15);
    expect(jaConta(l, "COLHEITA", 7)).toBe(10);
  });
  it("quem fez e limite do talhão", () => {
    expect(quemDoLancamento({ parceiro: "JK", serial: "", maquinaNome: "" })).toBe("JK");
    expect(quemDoLancamento({ parceiro: "", serial: "", maquinaNome: "Zé" })).toBe(OUTRO);
    expect(quemDoLancamento({ parceiro: "", serial: "1XY", maquinaNome: "" })).toBe(GMS);
    expect(passaDoTalhao("111", 100)).toBe(true);
    expect(passaDoTalhao("109,5", 100)).toBe(false);
  });
});
