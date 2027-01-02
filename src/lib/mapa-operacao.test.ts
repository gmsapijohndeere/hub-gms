import { describe, expect, it } from "vitest";
import { caixaDoShp, classesDoCorrigido, criarGrade, criarProcessador, guardadoVale, limitesDasClasses, type MapaGuardado } from "./mapa-operacao";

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

  it("mapa corrigido: a cor segue a distância da média, em degraus de pelo menos 5 %", () => {
    // talhão uniforme (64 a 73, média 68): degrau de 4 sacas, poucas cores, amarelo na classe da média
    const uniforme = Float32Array.from({ length: 901 }, (_, i) => 64 + i / 100);
    expect(classesDoCorrigido(uniforme, 68)).toEqual({ cortes: [68, 72], cores: ["#FDB813", "#FFF200", "#C5E03C"] });
    // talhão desigual (45 a 105, média 78): as sete cores, em degraus maiores
    const desigual = Float32Array.from({ length: 601 }, (_, i) => 45 + i / 10);
    const d = classesDoCorrigido(desigual, 78);
    expect(d.cortes).toEqual([54, 63, 72, 81, 90, 99]);
    expect(d.cores).toHaveLength(7);
  });

  it("mapa guardado vale até uma das operações dele mandar ponto mais novo", () => {
    const g = (fimIso: string | null, fimPorOp?: Record<string, string>) => ({ mapa: { stats: { fimIso }, fimPorOp } }) as unknown as MapaGuardado;
    expect(guardadoVale(g("2026-12-29T12:21:58.795Z"), { a: "2026-12-29T12:21:58+00:00" })).toBe(true);
    expect(guardadoVale(g("2026-12-29T12:21:58.795Z"), { a: "2026-12-29T15:40:00+00:00" })).toBe(false);
    expect(guardadoVale(g("2026-12-29T12:21:58.795Z"), { a: null })).toBe(true);
    expect(guardadoVale(g(null), {})).toBe(false);
    // colheita guardada antes do mapa corrigido: é refeita uma vez
    const colheita = (correcao?: number) => ({ mapa: { stats: { fimIso: "2026-12-29T12:21:58.795Z" }, camadas: [{ chave: "WetMass" }], correcao } }) as unknown as MapaGuardado;
    expect(guardadoVale(colheita(), { a: null })).toBe(false);
    expect(guardadoVale(colheita(1), { a: null })).toBe(false);
    expect(guardadoVale(colheita(2), { a: null })).toBe(true);
    // mapa do talhão: a operação mais antiga continuou depois de o mapa ser guardado
    const talhao = g("2026-12-29T22:11:05.000Z", { a: "2026-12-29T12:21:58.000Z", b: "2026-12-29T22:11:05.000Z" });
    expect(guardadoVale(talhao, { a: "2026-12-29T12:21:58+00:00", b: "2026-12-29T22:11:05+00:00" })).toBe(true);
    expect(guardadoVale(talhao, { a: "2026-12-29T14:00:00+00:00", b: "2026-12-29T22:11:05+00:00" })).toBe(false);
  });

  it("mapa do talhão: duas operações somadas na mesma grade, cada máquina uma vez", () => {
    // duas faixas de 100 m × 30 m lado a lado (uma por arquivo), a segunda com o dobro da taxa
    const a = Array.from({ length: 20 }, (_, i): [number, number] => [LON, LAT + ((i + 1) * 5) / KY]);
    const b = a.map(([x, y]): [number, number] => [x + 30 / KX, y]);
    const g = criarGrade([caixaDoShp(shp(a))!, caixaDoShp(shp(b))!], null);
    const lin = (taxa: number, alvo: number, h: number) => (_: unknown, i: number) => [0, 5, 30, 1, taxa, alvo, 1, 18, `2026-12-29T${h}:00:${String(i).padStart(2, "0")}.000Z`];
    const fa = g.arquivo(shp(a));
    fa.processar(dbf(CAMPOS, a.map(lin(100, 100, 11))));
    expect(fa.terminar({ MachineUsage: { 1: { MachineName: "TR 171" } }, Products: [{ ProductName: "KCL -R1" }] })).toBe("2026-12-29T11:00:19.000Z");
    const fb = g.arquivo(shp(b));
    fb.processar(dbf(CAMPOS, b.map(lin(200, 200, 15))));
    expect(fb.terminar({ MachineUsage: { 1: { MachineName: "Caminhão Coletor" } }, Products: [{ ProductName: "KCL" }] })).toBe("2026-12-29T15:00:19.000Z");
    const m = g.finalizar();
    expect(m.stats.pontos).toBe(40);
    expect(m.stats.areaBrutaHa).toBeCloseTo(0.6, 3);
    expect(m.stats.areaCoberturaHa).toBeGreaterThan(0.58);
    expect(m.stats.sobreposicaoPct ?? 0).toBeLessThan(3);
    expect(m.stats.taxaMediaPond).toBeCloseTo(150, 6);
    expect(m.stats.inicioIso).toBe("2026-12-29T11:00:00.000Z");
    expect(m.stats.fimIso).toBe("2026-12-29T15:00:19.000Z");
    expect(m.maquinas.map((q) => q.nome).sort()).toEqual(["Caminhão Coletor", "TR 171"]);
    expect(m.produto).toBe("KCL -R1, KCL");
    // as duas faixas estão no mapa: metade das células pintadas com ~100 e metade com ~200
    const v = Array.from(m.camadas[0]!.valores).filter((x) => x > 0);
    expect(v.filter((x) => x < 150).length / v.length).toBeGreaterThan(0.45);
    expect(v.filter((x) => x > 150).length / v.length).toBeGreaterThan(0.45);
  });

  it("mapa do talhão: onde duas operações de aplicação passaram, a dose é a soma (e a área coberta conta uma vez)", () => {
    const pts = Array.from({ length: 20 }, (_, i): [number, number] => [LON, LAT + ((i + 1) * 5) / KY]);
    const ida = shp([...pts, ...pts]); // cada operação passa duas vezes na mesma faixa: dentro dela vale a média
    const g = criarGrade([caixaDoShp(ida)!, caixaDoShp(ida)!], null);
    for (const [taxa, alvo, h] of [[100, 100, 11], [200, 200, 15]] as const) {
      const f = g.arquivo(ida);
      f.processar(dbf(CAMPOS, [...pts, ...pts].map((_, i) => [0, 5, 30, i < 20 ? 1 : 2, taxa, alvo, 1, 18, `2026-12-29T${h}:0${i < 20 ? 0 : 1}:${String(i % 20).padStart(2, "0")}.000Z`])));
      f.terminar(null);
    }
    const m = g.finalizar();
    expect(m.stats.areaBrutaHa).toBeCloseTo(1.2, 3); // 2 operações × 2 passadas × 0,3 ha
    expect(m.stats.areaCoberturaHa).toBeGreaterThan(0.29);
    expect(m.stats.areaCoberturaHa).toBeLessThan(0.31);
    const dose = Array.from(m.camadas[0]!.valores).filter((x) => x > 0), alvo = Array.from(m.camadas[1]!.valores).filter((x) => x > 0);
    expect(Math.min(...dose)).toBeCloseTo(300, 3);
    expect(Math.max(...dose)).toBeCloseTo(300, 3);
    expect(Math.max(...alvo)).toBeCloseTo(300, 3);
    // a velocidade não soma
    expect(Math.max(...m.camadas[2]!.valores)).toBeCloseTo(18, 3);
  });

  it("colheita: máquina sem monitor de produtividade conta na área coberta e não some do mapa", () => {
    const a = Array.from({ length: 20 }, (_, i): [number, number] => [LON, LAT + ((i + 1) * 5) / KY]);
    const b = a.map(([x, y]): [number, number] => [x + 10 / KX, y]);
    const COM = ["Heading", "DISTANCE", "SWATHWIDTH", "SECTIONID", "WetMass", "Machine", "VEHICLSPEED", "IsoTime"], SEM = COM.filter((c) => c !== "WetMass");
    // o arquivo sem produtividade vem primeiro: mesmo assim a produtividade é a camada principal
    const g = criarGrade([caixaDoShp(shp(b))!, caixaDoShp(shp(a))!], null, [...SEM, ...COM].filter((c) => c === "WetMass" || c === "VEHICLSPEED"));
    const fb = g.arquivo(shp(b));
    fb.processar(dbf(SEM, b.map((_, i) => [0, 5, 10, 1, 1, 6, `2026-12-27T15:00:${String(i).padStart(2, "0")}.000Z`])));
    fb.terminar(null);
    const fa = g.arquivo(shp(a));
    // metade dos registros com o sensor zerado
    fa.processar(dbf(COM, a.map((_, i) => [0, 5, 10, 1, i < 10 ? 0 : 3.6, 1, 5, `2026-12-27T11:00:${String(i).padStart(2, "0")}.000Z`])));
    fa.terminar(null);
    const m = g.finalizar();
    expect(m.camadas.map((c) => c.chave)).toEqual(["WetMass", "VEHICLSPEED"]);
    expect(m.stats.validos).toBe(40);
    expect(m.stats.areaBrutaHa).toBeCloseTo(0.2, 3);
    expect(m.stats.areaCoberturaHa).toBeGreaterThan(0.19);
    const com = Array.from(m.camadas[0]!.valores).filter((x) => x > 0).length, vel = Array.from(m.camadas[1]!.valores).filter((x) => x > 0).length;
    expect(com / vel).toBeGreaterThan(0.22); // produtividade só onde o sensor mediu (1/4 da área)
    expect(com / vel).toBeLessThan(0.28);
  });

  it("aplicação: registro com dose zero continua fora, mesmo no mapa de várias operações", () => {
    const pts = Array.from({ length: 10 }, (_, i): [number, number] => [LON, LAT + ((i + 1) * 5) / KY]);
    const g = criarGrade([caixaDoShp(shp(pts))!, caixaDoShp(shp(pts))!], null, ["AppliedRate", "TargetRate", "VEHICLSPEED"]);
    const f = g.arquivo(shp(pts));
    f.processar(dbf(CAMPOS, pts.map((_, i) => [0, 5, 30, 1, i < 5 ? 0 : 100, 100, 1, 18, `2026-12-29T11:00:0${i}.000Z`])));
    f.terminar(null);
    const m = g.finalizar();
    expect(m.stats.validos).toBe(5);
    expect(m.stats.areaBrutaHa).toBeCloseTo(0.075, 4);
  });

  it("o talhão aparece inteiro mesmo quando o trabalho pegou só uma parte dele", () => {
    const pts = Array.from({ length: 40 }, (_, i): [number, number] => [LON, LAT + ((i + 1) * 5) / KY]);
    const talhao = [[[LON - 300 / KX, LAT - 50 / KY], [LON + 100 / KX, LAT - 50 / KY], [LON + 100 / KX, LAT + 600 / KY], [LON - 300 / KX, LAT + 600 / KY]]];
    const p = criarProcessador(shp(pts), talhao);
    p.processar(dbf(CAMPOS, pts.map((_, i) => [0, 5, 30, 1, 100, 100, 1, 18, `2026-12-29T11:00:${String(i).padStart(2, "0")}.000Z`])));
    const m = p.finalizar(null);
    expect(m.recorte).toBe(false);
    expect(m.nx * m.cellM).toBeGreaterThan(400);
    expect(m.ny * m.cellM).toBeGreaterThan(650);
  });
});
