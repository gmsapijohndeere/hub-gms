import { describe, expect, it } from "vitest";
import { culturasDe, emEvidencia, lerPainelColheita, linhasMaquina, porGrupo, porParceiro, resumirPainel, terminoDe } from "./colheita-painel";

const p = lerPainelColheita({
  hoje: "2026-12-29", ultimo_ponto: "2026-12-29T18:00:00+00:00",
  fazendas: [
    { c: "SOYBEANS", f: "VS", meta: 1000, feito: 400, tal: 5, conc: 1, and: 1, ini: "2026-12-26", ult: "2026-12-29", prev: "2027-01-04", hoje: 60, ontem: 110, ritmo: 100, dias: 4 },
    { c: "SOYBEANS", f: "CR", meta: 500, feito: 0, tal: 3, conc: 0, and: 0, ini: null, ult: null, prev: "2027-01-14", hoje: 0, ontem: 0, ritmo: null, dias: 0 },
    { c: "CORN", f: "CR", meta: 145, feito: 0, tal: 1, conc: 0, and: 0, ini: null, ult: null, prev: null, hoje: 0, ontem: 0, ritmo: null, dias: 0 },
  ],
  dias: ["26", "27", "28", "29"].map((d) => ({ c: "SOYBEANS", d: `2026-12-${d}`, gms: 40, ter: 60, faz: { VS: [100, 60] } })),
  maquinas: [
    { c: "SOYBEANS", s: "A", n: "TC 410", mod: "S780", p: null, pn: null, f: "VS", ult: "2026-12-29", dias: [1, 4, 4], ha: [20, 160, 160], hah: [20, 160, 160], h: [4, 40, 40], hal: [20, 160, 160], l: [200, 1600, 1600] },
    { c: "SOYBEANS", s: "B", n: "TC EA 01", mod: "S770", p: "edenir", pn: "Edenir Alencar", f: "VS", ult: "2026-12-29", dias: [1, 4, 4], ha: [40, 200, 200], hah: [40, 200, 200], h: [8, 40, 40], hal: [0, 0, 0], l: [0, 0, 0] },
    { c: "SOYBEANS", s: null, n: "Lançamento manual", mod: null, p: null, pn: null, f: "VS", ult: "2026-12-28", dias: [0, 1, 1], ha: [0, 40, 40], hah: [0, 0, 0], h: [0, 0, 0], hal: [0, 0, 0], l: [0, 0, 0] },
  ],
  talhoes: [],
});

describe("painel de colheita", () => {
  it("a cultura que está sendo colhida vem primeiro", () => expect(culturasDe(p)).toEqual(["SOYBEANS", "CORN"]));
  it("resume a safra: colhido, falta, hoje e terceiros", () => {
    const r = resumirPainel(p, "SOYBEANS");
    expect([r.meta, r.feito, r.falta, r.hoje, r.hojeTerceiros, r.inicio, r.previsto]).toEqual([1500, 400, 1100, 60, 60, "2026-12-26", "2027-01-04"]);
    expect(r.termino).toBe("2027-01-04"); // 600 ha ÷ 100 ha/dia, colhendo todos os dias
    expect(resumirPainel(p, "SOYBEANS", "CR").termino).toBeNull();
  });
  it("dias parados empurram o término", () => {
    const q = { ...p, dias: p.dias.slice(0, 2) }; // só 2 de 4 dias colhidos
    expect(terminoDe(q, q.fazendas[0]!)).toBe("2027-01-07"); // 660 ha no fim do dia 28, a 100 ha/dia em 2 de cada 3 dias = 10 dias
  });
  it("o término não muda na manhã seguinte nem quando a coleta para", () => {
    const noite = { ...p, dadosAte: "2026-12-29", fazendas: [{ ...p.fazendas[0]!, feito: 440, hoje: 100 }] };
    const fim = terminoDe(noite, noite.fazendas[0]!);
    const manha = { ...noite, hoje: "2026-12-30", dadosAte: "2026-12-30" }, f = { ...noite.fazendas[0]!, hoje: 0 };
    expect(fim).toBe("2027-01-04");
    expect(terminoDe(manha, f)).toBe(fim);
    expect(terminoDe({ ...manha, hoje: "2027-01-03", dadosAte: "2026-12-29" }, f)).toBe(fim); // cinco dias sem dado
  });
  it("não estima o término com menos de três dias inteiros de colheita", () => {
    expect(terminoDe(p, { ...p.fazendas[0]!, dias: 1 })).toBeNull();
    expect(terminoDe(p, { ...p.fazendas[0]!, dias: 3, hoje: 60 })).toBeNull(); // o dia de hoje ainda não terminou
    expect(terminoDe(p, { ...p.fazendas[0]!, dias: 3, hoje: 0 })).not.toBeNull();
  });
  it("área sem máquina identificada não vira GMS nem entra na eficiência", () => {
    const q = lerPainelColheita({ hoje: "2026-12-29", maquinas: [{ c: "SOYBEANS", g: "S", s: null, n: "Sem identificação", p: null, f: "CR", ult: "2026-12-29", dias: [1, 1, 1], ha: [30, 30, 30], hah: [30, 30, 30], h: [3, 3, 3], hal: [0, 0, 0], l: [0, 0, 0] }], dias: [{ c: "SOYBEANS", d: "2026-12-29", gms: 0, ter: 0, sem: 30, faz: { CR: [30, 0, 30] } }] });
    const g = porGrupo(q, "SOYBEANS", "safra");
    expect([g.GMS.ha, g.GMS.haHora, g.TERCEIROS.ha, g.SEM_MAQUINA.ha, g.SEM_MAQUINA.maquinas]).toEqual([0, null, 0, 30, 0]);
    expect(q.dias[0]!.porFazenda["CR"]).toEqual({ ha: 30, terceiros: 0, sem: 30 });
  });
  it("separa GMS e terceiros, e a área à mão não muda o ha/h", () => {
    const g = porGrupo(p, "SOYBEANS", "safra");
    expect([g.GMS.ha, g.GMS.haHora, g.GMS.maquinas, g.GMS.lHa, g.GMS.haDiaMaquina]).toEqual([200, 4, 1, 10, 40]);
    expect([g.TERCEIROS.ha, g.TERCEIROS.haHora, g.TERCEIROS.maquinas, g.TERCEIROS.lHa, g.TERCEIROS.haDiaMaquina]).toEqual([200, 5, 1, null, 50]);
    expect(porParceiro(p, "SOYBEANS", "hoje").map((x) => [x.nome, x.ha])).toEqual([["Edenir Alencar", 40]]);
    expect(linhasMaquina(p, "SOYBEANS", "hoje").map((m) => m.maquina)).toEqual(["TC EA 01", "TC 410"]);
  });
  it("destaca a colheita que começou ou está para começar", () => {
    expect(emEvidencia(p, "SOYBEANS")).toBe(true);
    expect(emEvidencia(p, "CORN")).toBe(false);
  });
});
