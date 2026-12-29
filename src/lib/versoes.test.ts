import { expect, it } from "vitest";
import { GUIAS, guiaDaTela, guiasPara } from "./guias";
import { interpretar } from "./lido";
import { VERSAO_ATUAL, VERSOES, versoesPara } from "./versoes";

const SO_EQUIPE = ["/terceiros", "/seletiva", "/planejamento", "/cadastros", "/usuarios", "/sistema", "/analisar-trabalho"];
const n = (v: string) => v.split(".").reduce((t, x) => t * 1000 + Number(x), 0);
it("versões da mais nova para a mais antiga, sem número repetido", () => {
  for (let i = 1; i < VERSOES.length; i++) { expect(n(VERSOES[i - 1]!.numero)).toBeGreaterThan(n(VERSOES[i]!.numero)); expect(VERSOES[i - 1]!.data >= VERSOES[i]!.data).toBe(true); }
  expect(VERSAO_ATUAL).toBe(VERSOES[0]!.numero);
});
it("a fazenda não recebe novidade nem guia de tela que ela não tem", () => {
  for (const v of versoesPara(true)) for (const i of v.itens) { expect(i.equipe).toBeFalsy(); expect(SO_EQUIPE).not.toContain(i.tela); }
  for (const g of guiasPara({ daFazenda: true, edita: false })) { expect(SO_EQUIPE).not.toContain(g.tela); expect(g.itens.length).toBeGreaterThan(2); }
  expect(guiaDaTela("/andamento", { daFazenda: true, edita: false })!.itens.map((i) => i.nome)).not.toContain("Ajustes");
  expect(guiaDaTela("/andamento", { daFazenda: false, edita: true })!.itens.map((i) => i.nome)).toContain("Ajustes");
});
it("um guia por tela", () => expect(new Set(GUIAS.map((g) => g.tela)).size).toBe(GUIAS.length));
it("dado guardado estragado não derruba a tela", () => {
  expect(interpretar("{{")).toEqual({ guias: [], semGuias: false, versao: "" });
  expect(interpretar('{"guias":["/mapa",3],"versao":"1.4"}')).toEqual({ guias: ["/mapa"], semGuias: false, versao: "1.4" });
});
