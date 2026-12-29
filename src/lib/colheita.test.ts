import { describe, expect, it } from "vitest";
import { andamentoColheita, baseDeColheita, montarRelatorioColheita, montarTalhoesColheita, periodosPrevistos, posicaoDaColheita, resumirColheita } from "./colheita";
import type { TalhaoPlantio } from "./plantio";
import type { LinhaOp } from "./relatorio-operacional";

const L = (o: Partial<LinhaOp>): LinhaOp => ({ dia: "2026-01-10", fazenda: "UI", cultura: "SOYBEANS", talhao: "UI 01", maquina: "S680", modelo: "S680", tipo: "COLHEDORA", serial: "A1", implSerial: "", largura: null, ha: 100, horas: 4, litros: null, vel: 5, operationId: "o1", ...o });
const geo = [{ fazenda: "UI", talhao: "UI 01", areaHa: 200, aneis: [] }, { fazenda: "UI", talhao: "UI 02", areaHa: 100, aneis: [] }];

describe("colheita", () => {
  it("tratores não contam e a área colhida não passa da área do talhão", () => {
    const rows = [L({}), L({ dia: "2026-01-11", ha: 150 }), L({ tipo: "TRATOR", maquina: "TR 032", serial: "T1", ha: 90, talhao: "UI 02" })];
    const t = montarTalhoesColheita(rows, geo, null);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ talhao: "UI 01", area: 200, colhido: 200, situacao: "CONCLUIDO" });
  });
  it("linha sem máquina identificada conta; leitura absurda não", () => {
    const rows = [L({ serial: "", maquina: "", ha: 50 }), L({ ha: 5000, horas: 1 })];
    expect(montarTalhoesColheita(rows, geo, null)[0]).toMatchObject({ colhido: 50, situacao: "EM_COLHEITA" });
  });
  it("resumo por fazenda soma talhões e projeta o término", () => {
    const rows = [L({ ha: 100, dia: "2026-01-09" }), L({ ha: 100, dia: "2026-01-10" })];
    const t = montarTalhoesColheita(rows, geo, null);
    const r = resumirColheita(t, rows, "2026-01-10").get("UI")!;
    expect(r).toMatchObject({ area: 200, colhido: 200, status: "CONCLUIDO", diasEfetivos: 2 });
  });
  it("talhão com duas variedades entra uma vez só, e o plano de colheita manda na área", () => {
    const P = (talhao: string, realizado: number): TalhaoPlantio => ({ fazenda: "UI", talhao, areaHa: null, meta: realizado, realizado, pct: 100, situacao: "CONCLUIDO", primeiroDia: "", ultimoDia: "", janelaIni: "", janelaFim: "", variedades: [] }) as unknown as TalhaoPlantio;
    const plantados = [P("UI 01", 120), P("UI 01", 80), P("UI 02", 100)];
    const semPlano = baseDeColheita("SOYBEANS", [], plantados, geo)!;
    expect(semPlano.map((b) => [b.talhao, b.area])).toEqual([["UI 01", 200], ["UI 02", 100]]);
    const comPlano = baseDeColheita("SOYBEANS", [{ tipo: "COLHEITA", cultura: "SOYBEANS", fazenda: "UI", talhao: "UI 02", meta: 90 }, { tipo: "PLANTIO", cultura: "SOYBEANS", fazenda: "UI", talhao: "UI 01", meta: 200 }], plantados, geo)!;
    expect(comPlano).toEqual([{ fazenda: "UI", talhao: "UI 02", area: 90 }]);
    const ts = montarTalhoesColheita([L({ ha: 50 })], geo, semPlano);
    expect(ts).toHaveLength(2);
    expect(andamentoColheita(ts).total).toMatchObject({ plan: 300, feito: 50, rest: 250 });
  });
  it("o término aparece do 3º dia inteiro em diante, com os dias desde o começo, e hoje pela metade não derruba o ritmo", () => {
    const base = [{ fazenda: "UI", talhao: "UI 01", area: 1000 }];
    const dias = (...xs: [string, number][]) => xs.map(([dia, ha]) => L({ dia, ha }));
    const r = (rows: LinhaOp[], b: string, hoje: string) => resumirColheita(montarTalhoesColheita(rows, geo, base), rows, b, hoje).get("UI")!;
    expect(r(dias(["2026-01-10", 100]), "2026-01-10", "2026-01-10")).toMatchObject({ ritmo: 100, projecao: "" });
    expect(r(dias(["2026-01-10", 100], ["2026-01-11", 100], ["2026-01-12", 100], ["2026-01-13", 20]), "2026-01-13", "2026-01-13")).toMatchObject({ ritmo: 100, diasRest: 6, projecao: "2026-01-19" }); // 700 ha no fim do dia 12 = 7 dias
    const tres = dias(["2026-01-10", 100], ["2026-01-11", 100], ["2026-01-12", 100]);
    expect(posicaoDaColheita(tres, "2026-01-20")).toBe("2026-01-12"); // sem dado novo, a posição e a previsão ficam no último dia colhido
    expect(r(tres, "2026-01-12", "2026-01-20").projecao).toBe("2026-01-19");
    expect(posicaoDaColheita([], "2026-01-20")).toBe("2026-01-20");
  });
  it("sai nas mesmas folhas do plantio, com talhões, cultivar e os textos de colheita", () => {
    const quad = [[[-55, -13], [-54.9, -13], [-54.9, -13.1], [-55, -13.1]]], g = [...geo.map((x) => ({ ...x, aneis: quad })), { fazenda: "UI", talhao: "UI 09", areaHa: 50, aneis: quad }];
    const plantados = [{ fazenda: "UI", talhao: "UI 01", variedades: [{ id: 1, nome: "GUAPO", cor: "#112233", ha: 200 }] }] as unknown as TalhaoPlantio[];
    const rows = [L({ ha: 100, litros: 1200, horas: 20 }), L({ dia: "2026-01-11", ha: 40, horas: 0, litros: null })], ts = montarTalhoesColheita(rows, g, [{ fazenda: "UI", talhao: "UI 01", area: 200 }, { fazenda: "UI", talhao: "UI 02", area: 100 }]);
    const p = montarRelatorioColheita({ cultura: "SOYBEANS", nomeCultura: "Soja", safra: "25/26", ini: "2025-09-01", fim: "2026-08-31", talhoes: ts, rows, geo: g, plantados });
    expect(p.map((x) => x.id)).toEqual(["geral", "timeline", "faz:UI", "faz:UI:talhoes", "eficiencia", "maquinas"]);
    const txt = p.map((x) => x.html.replace(/<style[^]*?<\/style>/g, "").replace(/<[^>]+>/g, " ")).join(" ");
    expect(txt).not.toMatch(/plant(io|ad|and|ar)|NaN|undefined|Infinity/i);
    expect(p[2]!.html).toContain("140 de 200 ha · 70,0%");
    expect(p[2]!.html).toContain("5,0 ha/h"); // a área lançada à mão, sem horas, não infla o rendimento
  });
  it("linha do tempo: soqueira atrás, soja em pé à frente até o fim planejado", () => {
    const quad = [[[-55, -13], [-54.9, -13], [-54.9, -13.1], [-55, -13.1]]], g = geo.map((x) => ({ ...x, aneis: quad }));
    const rows = [L({ ha: 100 })], ts = montarTalhoesColheita(rows, g, [{ fazenda: "UI", talhao: "UI 01", area: 200 }]);
    const pl = ["2026-01-05", "2026-01-30"].map((janelaIni) => ({ tipo: "COLHEITA", cultura: "SOYBEANS", fazenda: "UI", janelaIni }));
    expect(periodosPrevistos(pl, "SOYBEANS").get("UI")).toEqual({ ini: "2026-01-05", fim: "2026-01-30" });
    const f = (previstos?: ReturnType<typeof periodosPrevistos>) => montarRelatorioColheita({ cultura: "SOYBEANS", nomeCultura: "Soja", safra: "25/26", ini: "2025-09-01", fim: "2026-08-31", talhoes: ts, rows, geo: g, previstos })[1]!.html;
    expect(f(periodosPrevistos(pl, "SOYBEANS"))).toContain("fim 30/01");
    expect(f(periodosPrevistos(pl, "SOYBEANS"))).toContain("Soja a colher (período planejado)");
    expect(f()).not.toContain("Soja a colher (período planejado)");
  });
  it("Vale do Sol: VS 20 a VS 30 ficam fora da folha, a não ser que tenham colheita", () => {
    const quad = [[[-55, -13], [-54.9, -13], [-54.9, -13.1], [-55, -13.1]]], g = ["VS 01", "VS 15", "VS 20", "VS 30"].map((talhao) => ({ fazenda: "VS", talhao, areaHa: 100, aneis: quad }));
    const rows = [L({ fazenda: "VS", talhao: "VS 01", ha: 50 })];
    const mapa = (b: string[]) => montarRelatorioColheita({ cultura: "SOYBEANS", nomeCultura: "Soja", safra: "25/26", ini: "2025-09-01", fim: "2026-08-31", rows, geo: g, talhoes: montarTalhoesColheita(rows, g, b.map((talhao) => ({ fazenda: "VS", talhao, area: 100 }))) }).find((p) => p.id === "faz:VS")!.html;
    const a = mapa(["VS 01"]);
    expect(a).toContain(">VS 15<"); expect(a).not.toContain(">VS 20<"); expect(a).not.toContain(">VS 30<");
    expect(mapa(["VS 01", "VS 20"])).toContain(">VS 20<");
  });
});
it("talhão finalizado à mão sai concluído no relatório, com a área que a máquina mandou", () => {
  const g = [{ fazenda: "UI", talhao: "UI 01", areaHa: 100, aneis: [] }], rows = [L({ talhao: "UI 01", ha: 90 })];
  const plano = (encerradoManual: boolean) => baseDeColheita("SOYBEANS", [{ tipo: "COLHEITA", cultura: "SOYBEANS", fazenda: "UI", talhao: "UI 01", meta: 100, encerradoManual }], null, g);
  expect(montarTalhoesColheita(rows, g, plano(false))[0]).toMatchObject({ colhido: 90, situacao: "EM_COLHEITA" });
  expect(montarTalhoesColheita(rows, g, plano(true))[0]).toMatchObject({ colhido: 90, situacao: "CONCLUIDO" });
});
