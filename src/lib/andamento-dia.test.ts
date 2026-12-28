import { expect, it } from "vitest";
import type { Andamento } from "./andamento";
import { abertosTexto, andamentoDoDia, descontarAte, faltaNoDia, geralDoDia, faltaTexto, feitoTexto, pctTexto, safraDoDia, talhoesTexto } from "./andamento-dia";

const a = (o: Partial<Andamento>): Andamento => ({ id: 1, epoca: "", fazenda: "VS", talhao: "VS 01", tipo: "COLHEITA", cultura: "SOYBEANS", variedade: "", situacao: "NAO_INICIADO", areaReal: null, meta: 100, realizado: 0, restante: 100, sobreposicao: 0, pct: 0, primeiroDia: "", ultimoDia: "", janelaIni: "", janelaFim: "", encerradoManual: false, manualHa: null, fonte: "MAQUINA", maquinaHa: null, ...o });
const plano = [a({ meta: 121.87, realizado: 90.8, primeiroDia: "2026-12-26", ultimoDia: "2026-12-27" }), a({ talhao: "VS 02", meta: 2854.13 }), a({ tipo: "PLANTIO", meta: 3000, realizado: 3003, primeiroDia: "2026-09-25", ultimoDia: "2026-10-23" }), a({ tipo: "PLANTIO", cultura: "COTTON", meta: 3783 })];

it("total da fazenda até o dia, só do que está acontecendo", () => {
  const r = andamentoDoDia(plano, [], "2026-12-27");
  expect(r).toHaveLength(1);
  expect([pctTexto(r[0]!.pct), feitoTexto(r[0]!), faltaTexto(r[0]!), talhoesTexto(r[0]!), abertosTexto(r[0]!)]).toEqual(["3,1%", "90,8 de 2.976 ha colhidos", "Faltam 2.885 ha", "0 de 2 talhões concluídos", "VS 01 (75%, faltam 31,1 ha)"]);
});
it("o relatório de um dia passado não conta o que foi feito depois", () => {
  expect([descontarAte(plano, "2026-12-26"), descontarAte(plano, "2026-12-27")]).toEqual(["2026-12-27", ""]);
  const [r] = andamentoDoDia(plano, [{ dia: "2026-12-27", fazenda: "VS", talhao: "VS 01", atividade: "COLHEITA", cultura: "SOYBEANS_X", ha: 73.4 }], "2026-12-26");
  expect(r!.feito).toBeCloseTo(17.4);
  const t = (x: object) => ({ talhao: "VS 01", atividade: "COLHEITA", cultura: "SOYBEANS", falta: 31.07 as number | null, ...x });
  const [d] = faltaNoDia([{ fazenda: "VS", talhoes: [t({}), t({ atividade: "PULVERIZACAO", cultura: "", falta: null })] }], [r!]);
  expect(d!.talhoes.map((x) => x.falta == null ? null : Math.round(x.falta))).toEqual([104, null]);
  expect(andamentoDoDia(plano, [], "2026-12-25")).toEqual([]);
});
it("área a mais num talhão não cobre a falta de outro; talhão pronto sai da lista de abertos", () => {
  const [r] = andamentoDoDia([a({ realizado: 120, primeiroDia: "2026-12-26", ultimoDia: "2026-12-27" }), a({ talhao: "VS 02", realizado: 50, primeiroDia: "2026-12-27", ultimoDia: "2026-12-27" })], [], "2026-12-27");
  expect(r).toMatchObject({ meta: 200, feito: 150, falta: 50, concluidos: 1 });
  expect(r!.abertos.map((x) => x.talhao)).toEqual(["VS 02"]);
  expect([safraDoDia("2026-12-27"), safraDoDia("2027-03-01"), safraDoDia("2026-09-01")]).toEqual(["26/27", "26/27", "26/27"]);
});
it("porcentagem geral soma todas as fazendas, inclusive a que não começou", () => {
  const l = [...plano, a({ fazenda: "SM", talhao: "SM 04", meta: 336.15, realizado: 55.25, primeiroDia: "2026-12-27", ultimoDia: "2026-12-27" }), a({ fazenda: "MJ", talhao: "MJ 01", meta: 6495 }), a({ fazenda: "UI", talhao: "UI 01", meta: 100, realizado: 100, primeiroDia: "2026-12-01", ultimoDia: "2026-12-02" })];
  const [g] = geralDoDia(l, andamentoDoDia(l, [], "2026-12-27"), "2026-12-27");
  expect(g).toMatchObject({ atividade: "COLHEITA", cultura: "SOYBEANS", talhoes: 5, concluidos: 1 });
  expect([g!.meta, g!.feito].map(Math.round)).toEqual([9907, 246]);
  expect(g!.fazendas.map((f) => f.fazenda)).toEqual(["VS", "SM"]);
  expect(geralDoDia(l, andamentoDoDia(l, [], "2026-12-20"), "2026-12-20")).toEqual([]);
});
