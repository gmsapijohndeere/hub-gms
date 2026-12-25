import { describe, expect, it } from "vitest";
import { fmtUso, haTempo, marcasEixo, orientacaoConexao } from "./pecas";

describe("textos da página Sistema", () => {
  it("quantidades curtas em português", () => {
    expect(fmtUso(102.9, "MB")).toBe("103 MB");
    expect(fmtUso(42.56, "MB")).toBe("42,6 MB");
    expect(fmtUso(1234, "MB")).toBe("1,23 GB");
    expect(fmtUso(5000, "MB")).toBe("5 GB");
    expect(fmtUso(850, "chamadas")).toBe("850 chamadas");
    expect(fmtUso(12430, "chamadas")).toBe("12,4 mil chamadas");
    expect(fmtUso(500000, "chamadas")).toBe("500 mil chamadas");
    expect(fmtUso(1450, "")).toBe("1.450");
  });
  it("eixo do gráfico com números redondos", () => {
    expect(marcasEixo(330)).toEqual([0, 100, 200, 300, 400]);
    expect(marcasEixo(110)).toEqual([0, 50, 100, 150]);
    expect(marcasEixo(1520)).toEqual([0, 500, 1000, 1500, 2000]);
    expect(marcasEixo(0)).toEqual([0, 1]);
  });
  it("há quanto tempo", () => {
    const agora = Date.parse("2026-12-26T12:00:00Z");
    expect(haTempo("", agora)).toBe("nunca");
    expect(haTempo("2026-12-26T11:59:30Z", agora)).toBe("agora");
    expect(haTempo("2026-12-26T11:48:00Z", agora)).toBe("há 12 min");
    expect(haTempo("2026-12-26T07:00:00Z", agora)).toBe("há 5 h");
    expect(haTempo("2026-12-20T12:00:00Z", agora)).toBe("há 6 dias");
  });
  it("só orienta quando falta conexão", () => {
    expect(orientacaoConexao("CONECTADA")).toBeNull();
    expect(orientacaoConexao("PENDENTE")).toContain("connections.deere.com");
    expect(orientacaoConexao("SEM_ACESSO")).toContain("equipamentos");
  });
});
