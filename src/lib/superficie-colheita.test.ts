import { describe, expect, it } from "vitest";
import { fatoresMaquina, interpolar, type Amostra } from "./superficie-colheita";

/** Passadas intercaladas de duas máquinas num talhão uniforme; a máquina 2 lê 20 % a mais. */
const talhao: Amostra[] = Array.from({ length: 16 }, (_, k) => k).flatMap((k) =>
  Array.from({ length: 100 }, (_, i) => ({ x: i * 2, y: k * 10, v: k % 2 ? 4.8 : 4, area: 15, maquina: k % 2 ? 2 : 1 })),
);

describe("superfície de colheita corrigida", () => {
  it("iguala as máquinas sem mudar a média", () => {
    const f = fatoresMaquina(talhao);
    expect(4 * f.get(1)!).toBeCloseTo(4.4, 2);
    expect(4.8 * f.get(2)!).toBeCloseTo(4.4, 2);
  });

  it("não mexe em máquina que trabalhou sozinha", () => {
    expect(fatoresMaquina(talhao.filter((q) => q.maquina === 1)).get(1)).toBeCloseTo(1, 6);
  });

  it("preenche os vãos e recorta no talhão", () => {
    const pts = talhao.map((q) => ({ ...q, v: 4.4 })).filter((q) => q.x < 80 || q.x > 120);
    const s = interpolar(pts, (x) => x < 160);
    const linha = Math.floor(s.ny / 2) * s.nx;
    expect(s.valores[linha + 20]!).toBeCloseTo(4.4, 3);
    expect(s.valores[linha + s.nx - 1]).toBeNaN();
  });
});
