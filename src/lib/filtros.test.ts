import { describe, expect, it } from "vitest";
import { aplicarAcesso, FAZENDAS } from "./filtros";

describe("acesso por fazenda nos filtros", () => {
  it("quem vê todas mantém a escolha", () => {
    expect(aplicarAcesso(null, "SM")).toEqual({ fazendas: FAZENDAS, fazenda: "SM" });
    expect(aplicarAcesso(undefined, "").fazendas).toHaveLength(6);
  });
  it("quem tem uma fazenda fica sempre nela, mesmo com outra guardada no navegador", () => {
    const a = aplicarAcesso(["VS"], "SM");
    expect([a.fazenda, a.fazendas.map((x) => x.codigo)]).toEqual(["VS", ["VS"]]);
  });
  it("quem tem duas escolhe entre elas", () => {
    expect(aplicarAcesso(["MJ", "UI"], "UI").fazenda).toBe("UI");
    expect(aplicarAcesso(["MJ", "UI"], "SM").fazenda).toBe("");
    expect(aplicarAcesso(["MJ", "UI"], "").fazendas.map((x) => x.codigo)).toEqual(["MJ", "UI"]);
  });
});
