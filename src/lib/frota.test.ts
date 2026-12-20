import { describe, expect, test } from "vitest";
import { abaixoDaMeta, agruparColheita, agruparUso, maisOciosas, pctOcioso, pctUso } from "./frota";
import type { UtilizacaoColheitaDia, UtilizacaoDia } from "./utilizacao";

const u = (o: Partial<UtilizacaoDia>): UtilizacaoDia => ({ dia: "2026-12-18", principalId: "1", maquina: "PV 01", serial: "S1", modelo: "M4040", tipo: "Sprayer", fazenda: "SM", trabalhandoS: 0, transporteS: 0, ociosoS: 0, motorS: 0, combTrabalhandoL: null, combTransporteL: null, combOciosoL: null, velTrabalhandoKmh: null, velTransporteKmh: null, ultimoDado: null, provisorio: false, grosso: false, ...o });

describe("frota", () => {
  it("utilização e ociosidade por fazenda", () => {
    const l = agruparUso([u({ trabalhandoS: 7000, transporteS: 1000, ociosoS: 2000 }), u({ principalId: "2", fazenda: "CR", trabalhandoS: 3000, ociosoS: 1000 }), u({ principalId: "3" })], (x) => x.fazenda);
    expect(l.length).toBe(2);
    const sm = l.find((x) => x.chave === "SM")!;
    expect(pctUso(sm)).toBe(70);
    expect(pctOcioso(sm)).toBe(20);
    expect(l.find((x) => x.chave === "CR")!.maquinas).toBe(1);
  });
  it("mais ociosas ignora quem ficou ligada pouco tempo", () => {
    const r = maisOciosas([u({ trabalhandoS: 1000, ociosoS: 1000 }), u({ principalId: "2", maquina: "PV 02", trabalhandoS: 5000, ociosoS: 15000, combOciosoL: 40 })], () => "Pulverizador");
    expect(r.map((x) => x.maquina)).toEqual(["PV 02"]);
    expect(Math.round(r[0]!.ociosoPct)).toBe(75);
    expect(r[0]!.ociosoL).toBe(40);
  });
  it("colheitadeira por estado", () => {
    const c: UtilizacaoColheitaDia = { dia: "2026-12-18", principalId: "9", maquina: "CL 01", serial: "C1", modelo: "S780", fazenda: "SM", colhendoS: 600, manobraS: 100, descargaParadoS: 200, ociosoS: 50, deslocamentoS: 50, ultimoDado: null, provisorio: false, grosso: false };
    const m = agruparColheita([c, { ...c, principalId: "10" }]).get("")!;
    expect(m.colhendo).toBe(1200);
    expect(m.descarga).toBe(400);
    expect(m.maquinas).toBe(2);
  });
});

describe("meta de utilização", () => {
  it("lista só quem ficou ligado 4 h+ e está abaixo de 70%", () => {
    const r = abaixoDaMeta([
      u({ principalId: "a", maquina: "A", trabalhandoS: 3600 * 8, ociosoS: 3600 * 2 }), // 80% ok
      u({ principalId: "b", maquina: "B", trabalhandoS: 3600 * 5, ociosoS: 3600 * 5 }), // 50% abaixo
      u({ principalId: "c", maquina: "C", trabalhandoS: 3600, ociosoS: 3600 }), // 2 h ligadas: fora
    ], () => "x");
    expect(r.avaliadas).toBe(2);
    expect(r.lista.map((x) => x.maquina)).toEqual(["B"]);
    expect(Math.round(r.lista[0]!.faltaS / 3600)).toBe(2); // 70% de 10 h = 7 h; trabalhou 5 h
  });
});
