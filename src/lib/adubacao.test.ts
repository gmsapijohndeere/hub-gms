import { expect, it } from "vitest";
import { aplicacoesDaCultura, doseTexto, paginasAdubacao, paginasResumoCultura, type TalhaoAdub } from "./adubacao";

const r = (o: Partial<TalhaoAdub>): TalhaoAdub => ({ fazenda: "VS", talhao: "VS 01", areaReal: 121.87, planejado: true, meta: 121.87, realizado: 0, pct: 0, situacao: "PENDENTE", primeiroDia: "", ultimoDia: "", taxaAplicada: null, taxaAlvo: null, dosePlano: 200, planejamentoId: 1, manualHa: null, fonte: "MAQUINA", maquinaHa: 0, cultura: "COTTON", produtoId: 3, produto: "KCL", aplicacao: 1, aplicacaoNome: "Pré-plantio", ...o });
const plano = [
  r({ aplicacao: 2, aplicacaoNome: "40 DAE", dosePlano: 150 }), r({ produto: "SAM", produtoId: 16, aplicacao: 1, aplicacaoNome: "10 DAE", dosePlano: 210 }),
  r({ realizado: 58.78, pct: 48.2, situacao: "EM_ANDAMENTO", ultimoDia: "2026-12-29" }), r({ cultura: "SOYBEANS", aplicacao: null, aplicacaoNome: "R1", realizado: 100 }),
];
it("separa por cultura e põe as aplicações na ordem do campo", () => {
  expect(aplicacoesDaCultura(plano, "COTTON").map((a) => a.rotulo)).toEqual(["KCL · Pré-plantio", "SAM · 10 DAE", "KCL · 40 DAE"]);
  expect(aplicacoesDaCultura(plano, "SOYBEANS").map((a) => a.rotulo)).toEqual(["KCL · R1"]);
});
it("dose única ou faixa", () => {
  expect(doseTexto([r({})])).toBe("200 kg/ha");
  expect(doseTexto([r({ dosePlano: 180 }), r({ dosePlano: 90 })])).toBe("90 a 180 kg/ha");
});
it("resumo da cultura: visão geral e uma página por fazenda, sem misturar a soja", () => {
  const p = paginasResumoCultura("COTTON", "26/27", plano);
  expect(p.map((x) => x.id)).toEqual(["geral", "faz:VS"]);
  expect(p[0]!.html).toContain("59 / 122 ha"); expect(p[0]!.html).not.toContain("R1");
});
it("fazenda sem plano só aparece quando pedida", () => {
  expect(paginasAdubacao("KCL", "26/27", [r({})], [])[0]!.html).not.toContain("Aliança");
  expect(paginasAdubacao("KCL", "26/27", [r({})], [], ["AL"])[0]!.html).toContain("Aliança");
});
