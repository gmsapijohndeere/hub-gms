import { describe, expect, it } from "vitest";
import { criarProcessador, guardadoVale, limitesDasClasses, type MapaGuardado } from "./mapa-operacao";

/** Shapefile de pontos (só o que o leitor usa: tipo, moldura e um ponto por registro). */
function shp(pts: [number, number][]): Uint8Array {
  const b = new Uint8Array(100 + pts.length * 28), dv = new DataView(b.buffer);
  dv.setInt32(32, 1, true);
  dv.setFloat64(36, Math.min(...pts.map((p) => p[0])), true); dv.setFloat64(44, Math.min(...pts.map((p) => p[1])), true);
  dv.setFloat64(52, Math.max(...pts.map((p) => p[0])), true); dv.setFloat64(60, Math.max(...pts.map((p) => p[1])), true);
  pts.forEach((p, i) => { const o = 100 + i * 28; dv.setInt32(o + 8, 1, true); dv.setFloat64(o + 12, p[0], true); dv.setFloat64(o + 20, p[1], true); });
  return b;
}
/** DBF com os campos numéricos dados (largura fixa de 12) e um IsoTime de 24 caracteres. */
function dbf(campos: string[], linhas: (number | string)[][]): Uint8Array {
  const defs = campos.map((nome) => ({ nome, tipo: nome === "IsoTime" ? "C" : "N", len: nome === "IsoTime" ? 24 : 12 }));
  const hdr = 32 + defs.length * 32 + 1, tam = 1 + defs.reduce((s, d) => s + d.len, 0);
  const b = new Uint8Array(hdr + linhas.length * tam).fill(32), dv = new DataView(b.buffer);
  b.fill(0, 0, hdr);
  dv.setUint32(4, linhas.length, true); dv.setUint16(8, hdr, true); dv.setUint16(10, tam, true);
  defs.forEach((d, i) => { const o = 32 + i * 32; for (let k = 0; k < d.nome.length; k++) b[o + k] = d.nome.charCodeAt(k); b[o + 11] = d.tipo.charCodeAt(0); b[o + 16] = d.len; });
  b[hdr - 1] = 0x0d;
  linhas.forEach((l, i) => { let o = hdr + i * tam + 1; l.forEach((v, j) => { const t = String(typeof v === "number" ? v.toFixed(3) : v).padStart(defs[j]!.len, " "); for (let k = 0; k < t.length; k++) b[o + k] = t.charCodeAt(k); o += defs[j]!.len; }); });
  return b;
}
const LAT = -12.93, LON = -55.87, KY = 110574, KX = Math.cos((LAT * Math.PI) / 180) * 111320;
const CAMPOS = ["Heading", "DISTANCE", "SWATHWIDTH", "SECTIONID", "AppliedRate", "TargetRate", "Machine", "VEHICLSPEED", "IsoTime"];

describe("mapa da operação", () => {
  it("pinta a faixa inteira de cada registro (largura × distância), não só o ponto", () => {
    // 20 registros de 1 s rumo ao norte: 30 m de largura, 5 m por registro = 100 m × 30 m
    const pts = Array.from({ length: 20 }, (_, i): [number, number] => [LON, LAT + ((i + 1) * 5) / KY]);
    const p = criarProcessador(shp(pts), null);
    p.processar(dbf(CAMPOS, pts.map((_, i) => [0, 5, 30, 1, 100 + i, 100, 1, 18, `2026-12-29T11:00:${String(i).padStart(2, "0")}.000Z`])));
    const m = p.finalizar(null);
    expect(m.stats.validos).toBe(20);
    expect(m.stats.areaBrutaHa).toBeCloseTo(0.3, 3);
    expect(m.stats.areaCoberturaHa).toBeGreaterThan(0.29);
    expect(m.stats.areaCoberturaHa).toBeLessThan(0.31);
    expect(m.stats.sobreposicaoPct ?? 0).toBeLessThan(3);
    expect(m.camadas.map((c) => c.rotulo)).toEqual(["Taxa aplicada", "Taxa alvo", "Velocidade"]);
    expect(m.stats.taxaAlvoPond).toBeCloseTo(100, 6);
    expect(m.stats.fimIso).toBe("2026-12-29T11:00:19.000Z");
  });

  it("passada repetida não conta duas vezes na área coberta e aparece como sobreposição", () => {
    const ida = Array.from({ length: 20 }, (_, i): [number, number] => [LON, LAT + ((i + 1) * 5) / KY]);
    const volta = ida.map(([x, y]): [number, number] => [x + 15 / KX, y]); // meia largura ao lado
    const p = criarProcessador(shp([...ida, ...volta]), null);
    const lin = (i: number, s: number) => [0, 5, 30, s, 100, 100, 1, 18, `2026-12-29T11:0${s}:${String(i).padStart(2, "0")}.000Z`];
    p.processar(dbf(CAMPOS, [...ida.map((_, i) => lin(i, 1)), ...volta.map((_, i) => lin(i, 2))]));
    const m = p.finalizar(null);
    expect(m.stats.areaBrutaHa).toBeCloseTo(0.6, 3);
    expect(m.stats.areaCoberturaHa).toBeGreaterThan(0.44);
    expect(m.stats.areaCoberturaHa).toBeLessThan(0.46);
    expect(m.stats.sobreposicaoPct).toBeGreaterThan(22);
    expect(m.stats.sobreposicaoPct).toBeLessThan(28);
  });

  it("registro sem produto (taxa zero) fica fora do mapa e da área", () => {
    const pts = Array.from({ length: 10 }, (_, i): [number, number] => [LON, LAT + ((i + 1) * 5) / KY]);
    const p = criarProcessador(shp(pts), null);
    p.processar(dbf(CAMPOS, pts.map((_, i) => [0, 5, 30, 1, i < 5 ? 0 : 100, 100, 1, 18, `2026-12-29T11:00:0${i}.000Z`])));
    const m = p.finalizar(null);
    expect(m.stats.validos).toBe(5);
    expect(m.stats.descartados).toBe(5);
    expect(m.stats.areaBrutaHa).toBeCloseTo(0.075, 4);
  });

  it("operação num canto do talhão: o mapa enquadra o canto e guarda onde ele fica", () => {
    const pts = Array.from({ length: 20 }, (_, i): [number, number] => [LON, LAT + ((i + 1) * 5) / KY]);
    const talhao = [[[LON - 1000 / KX, LAT - 100 / KY], [LON + 100 / KX, LAT - 100 / KY], [LON + 100 / KX, LAT + 1500 / KY], [LON - 1000 / KX, LAT + 1500 / KY]]];
    const canto = criarProcessador(shp(pts), talhao);
    canto.processar(dbf(CAMPOS, pts.map((_, i) => [0, 5, 30, 1, 100, 100, 1, 18, `2026-12-29T11:00:${String(i).padStart(2, "0")}.000Z`])));
    const m = canto.finalizar(null);
    expect(m.recorte).toBe(true);
    expect(m.contorno).toBe(talhao);
    expect(m.cobertura).toBeTruthy();
    expect(m.nx * m.cellM).toBeLessThan(200);
    // o talhão de outro lugar não entra na moldura
    const longe = criarProcessador(shp(pts), [[[LON + 1, LAT], [LON + 1.01, LAT], [LON + 1.01, LAT + 0.01]]]);
    longe.processar(dbf(CAMPOS, pts.map((_, i) => [0, 5, 30, 1, 100, 100, 1, 18, `2026-12-29T11:00:${String(i).padStart(2, "0")}.000Z`])));
    expect(longe.finalizar(null).contorno).toBeNull();
  });

  it("limites das classes em números redondos, sem gastar classe com os extremos raros", () => {
    const v = Float32Array.from([...Array.from({ length: 980 }, (_, i) => 88 + (i % 30)), ...Array.from({ length: 10 }, () => 3), ...Array.from({ length: 10 }, () => 460)]).sort();
    const { cortes, casas } = limitesDasClasses(v, 7);
    expect(casas).toBe(0);
    expect(cortes.length).toBeGreaterThanOrEqual(3);
    expect(cortes.every((c) => Number.isInteger(c) && c > 80 && c < 125)).toBe(true);
    expect([...cortes].sort((a, b) => a - b)).toEqual(cortes);
    expect(limitesDasClasses(Float32Array.from([100, 100, 100]), 7)).toEqual({ cortes: [], casas: 0 });
    expect(limitesDasClasses(Float32Array.from(Array.from({ length: 500 }, (_, i) => 18 + (i % 50) / 10)).sort(), 7).casas).toBe(1);
  });

  it("mapa guardado vale até a máquina mandar ponto mais novo", () => {
    const g = (fimIso: string | null) => ({ mapa: { stats: { fimIso } } }) as unknown as MapaGuardado;
    expect(guardadoVale(g("2026-12-29T12:21:58.795Z"), "2026-12-29T12:21:58+00:00")).toBe(true);
    expect(guardadoVale(g("2026-12-29T12:21:58.795Z"), "2026-12-29T15:40:00+00:00")).toBe(false);
    expect(guardadoVale(g("2026-12-29T12:21:58.795Z"), null)).toBe(true);
    expect(guardadoVale(g(null), null)).toBe(false);
  });
});
