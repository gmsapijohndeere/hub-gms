import { describe, expect, it } from "vitest";
import { filtrarColheita, pontosDe, resumir, type PontoSolto } from "./filtro-colheita";

const passada = (n: number, y: number, maquina: number): PontoSolto[] =>
  Array.from({ length: n }, (_, i) => ({ x: i * 1.4, y, v: 4, vel: 5, maquina, t: i, area: 15, largura: 12 }));

describe("limpeza do mapa de colheita", () => {
  it("dá o motivo de cada ponto ruim e mantém os bons", () => {
    const p = [...passada(60, 0, 1), ...passada(60, 12, 2)];
    p[5]!.dentro = false;
    p[10]!.v = 0;
    p[15]!.vel = 12;
    p[20]!.vel = 7;
    p[30]!.v = 11;
    p[40]!.v = 5.5;
    p[45]!.largura = 4;
    const m = filtrarColheita(pontosDe(p));
    expect([m[5], m[10], m[15], m[20], m[30], m[40], m[45]]).toEqual([2, 3, 4, 5, 6, 7, 9]);
    expect(m[50]).toBe(0);
  });

  it("tira a passada inteira que destoa das vizinhas", () => {
    const p = [0, 1, 2, 3].flatMap((k) => passada(60, k * 10, k));
    for (let i = 60; i < 120; i++) p[i]!.v = 2.4;
    const m = filtrarColheita(pontosDe(p));
    expect(m[90]).toBe(8);
    expect(m[30]).toBe(0);
  });

  it("calcula média e CV ponderados pela área", () => {
    const r = resumir(pontosDe(passada(10, 0, 1)), () => true);
    expect(r).toMatchObject({ pontos: 10, media: 4, min: 4, max: 4, cv: 0 });
  });
});
