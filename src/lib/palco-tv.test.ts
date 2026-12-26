import { describe, expect, it } from "vitest";
import { medirPalco } from "./palco-tv";

describe("medirPalco", () => {
  it("TV e computador: sem girar e sem coluna de botões", () => {
    expect(medirPalco(1920, 1080)).toMatchObject({ girar: false, celular: false, coluna: 0, escala: 1 });
    expect(medirPalco(1080, 1920).girar).toBe(false);
  });
  it("celular em pé gira; deitado não; os dois ficam do mesmo tamanho", () => {
    const pe = medirPalco(390, 844), deitado = medirPalco(844, 390);
    expect(pe.girar).toBe(true); expect(deitado.girar).toBe(false);
    expect(pe.escala).toBe(deitado.escala);
  });
  it("o painel nunca passa por baixo dos botões", () => {
    for (const [w, h] of [[844, 390], [667, 375], [915, 412], [568, 320]] as const) {
      const p = medirPalco(w, h);
      expect(1920 * p.escala).toBeLessThanOrEqual(p.larg - p.coluna + 0.01);
      expect(1080 * p.escala).toBeLessThanOrEqual(p.alt + 0.01);
    }
  });
});
