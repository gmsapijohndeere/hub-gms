import { expect, it } from "vitest";
import { resumirGraves } from "./alertas-tv";
import type { AlertaGrave, AlertaPainel } from "./alertas";
import { frotaEmRisco } from "./frota";

const agora = new Date("2026-12-27T21:00:00-04:00").getTime();
let id = 0;
const g = (pid: string, inicio: string, descricao = "Water in fuel detected. - Drain water separator."): AlertaGrave => ({ alertaId: ++id, inicio, principalId: pid, maquina: `TR ${pid}`, serial: pid, modelo: "", tipoJd: "Tractor", fazenda: "CR", codigo: "", descricao, horasMotor: null, lat: null, lon: null });

it("resume 24 h, 7 e 30 dias, junta a mesma falha e ordena por dias diferentes", () => {
  const r = resumirGraves([g("1", "2026-12-27T20:00:00Z"), g("1", "2026-12-27T19:00:00Z"), g("1", "2026-12-27T18:00:00Z"), g("2", "2026-12-22T12:00:00Z"), g("2", "2026-12-10T12:00:00Z"), g("3", "2026-11-20T12:00:00Z")], agora);
  expect([r.h24, r.h24Maquinas, r.d7, r.d7Maquinas, r.d30, r.d30Maquinas]).toEqual([3, 1, 4, 2, 5, 2]);
  expect(r.falhas.map((f) => [f.maquina, f.vezes])).toEqual([["TR 1", 3], ["TR 2", 2]]);
  expect(r.maquinas.map((m) => [m.maquina, m.dias, m.registros])).toEqual([["TR 2", 2, 2], ["TR 1", 1, 3]]);
  expect(r.dias).toHaveLength(30);
  expect(r.dias.at(-1)).toEqual({ dia: "2026-12-27", registros: 3 });
  expect(r.dias.reduce((s, d) => s + d.registros, 0)).toBe(r.d30);
});
it("um alerta médio de hoje não faz o grave de dias atrás parecer recente", () => {
  const p = (o: Partial<AlertaPainel>): AlertaPainel => ({ principalId: "9", maquina: "CL 059", serial: "9", tipoJd: "Combine", fazenda: "SM", chave: "a", descricao: "Park brake pressure extremely low.", categoria: "GRAVE", eventos7d: 7, dias7d: 1, diasTotal: 1, primeiro: "2026-12-22T17:00:00Z", ultimo: "2026-12-22T20:17:00Z", terceiro: false, ...o });
  const medio = p({ chave: "b", categoria: "MEDIO", descricao: "Header height sensor fault.", dias7d: 4, ultimo: "2026-12-27T20:00:00Z" });
  for (const l of [[p({}), medio], [medio, p({})]]) expect(frotaEmRisco(l, agora)[0]).toMatchObject({ graves: 1, ativo: false, ultimo: "2026-12-22T20:17:00Z" });
});
