import { describe, expect, it } from "vitest";
import { pontosDe, type PontoSolto } from "./filtro-colheita";
import { corrigirPassadas, interpolar, valorEm } from "./superficie-colheita";

/**
 * Talhão de 400 × 300 m com a produtividade subindo de oeste (60) para leste (80), colhido em passadas de 10 m por três
 * máquinas intercaladas: a 2 lê 12 % a mais e a 3, 8 % a menos. Uma passada da máquina 1 saiu 10 % baixa.
 */
function talhao(): PontoSolto[] {
  const p: PontoSolto[] = [];
  const erro = [1, 1.12, 0.92];
  for (let k = 0; k < 30; k++) {
    const maq = k % 3, ida = k % 2 === 0;
    for (let i = 0; i < 200; i++) {
      const x = ida ? i * 2 + 1 : 399 - i * 2;
      p.push({ x, y: k * 10 + 5, v: (60 + (20 * x) / 400) * erro[maq]! * (k === 12 ? 0.9 : 1), vel: 5, t: maq * 100000 + Math.floor(k / 3) * 300 + i, area: 20, largura: 10, rumo: ida ? 90 : 270, maquina: maq + 1 });
    }
  }
  return p;
}

describe("mapa de colheita corrigido", () => {
  const P = pontosDe(talhao()), c = corrigirPassadas(P, new Uint8Array(P.n));
  const sup = interpolar(P, c, 400, 300);

  it("separa as passadas e iguala as máquinas", () => {
    expect(c.passadas).toBe(30);
    expect(c.fatorMin).toBeCloseTo(1 / 1.12 * 1.0074, 1);
    expect(c.fatorMax).toBeCloseTo(1 / 0.92 * 1.0074, 1);
  });

  it("tira as faixas e mantém a variação do talhão", () => {
    // no meio do talhão, andando de norte a sul (cruzando as passadas), o mapa quase não muda…
    const coluna = Array.from({ length: 20 }, (_, k) => valorEm(sup, 200, 52.5 + k * 10));
    expect(Math.max(...coluna) - Math.min(...coluna)).toBeLessThan(1.2);
    // …e de oeste para leste continua subindo os 20 sc/ha do talhão
    expect(valorEm(sup, 360, 150) - valorEm(sup, 40, 150)).toBeGreaterThan(13);
  });

  it("não muda a média e deixa vazio onde não houve colheita", () => {
    let s = 0, a = 0, s0 = 0;
    for (let k = 0; k < c.idx.length; k++) { s += c.v[k]! * 20; a += 20; s0 += P.v[c.idx[k]!]! * 20; }
    expect(s / a).toBeCloseTo(s0 / a, 3);
    const maior = interpolar(P, c, 600, 300);
    expect(valorEm(maior, 560, 150)).toBeNaN();
    expect(corrigirPassadas(P, new Uint8Array(P.n), { celulaM: 5, vizinhoM: 16, regiaoM: 40, suaveM: 15, limitePassada: 0.25, pausaS: 45, viradaGraus: 30, mediaAlvo: 50 }).v.reduce((x, y) => x + y, 0) / P.n).toBeCloseTo(50, 2);
  });
});
