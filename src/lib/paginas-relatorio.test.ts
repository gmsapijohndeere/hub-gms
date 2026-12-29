import { describe, expect, it } from "vitest";
import { agruparPaginas, foraPadrao, marcar } from "./paginas-relatorio";
const p = ["geral", "timeline", "faz:SM", "faz:SM:talhoes", "faz:VS", "faz:VS:talhoes", "maquinas"].map((id) => ({ id, titulo: id, html: "" }));
describe("escolha de páginas", () => {
  it("sem escolha saem todas; com fazenda no filtro, só as dela", () => {
    expect(foraPadrao(p, "")).toEqual([]);
    expect(foraPadrao(p, "VS")).toEqual(["geral", "timeline", "faz:SM", "faz:SM:talhoes", "maquinas"]);
    expect(foraPadrao(p, "AL")).toEqual([]); // fazenda sem página: não esvazia o relatório
  });
  it("marca e desmarca sem perder o que não aparece nesta cultura", () => {
    expect(marcar(["faz:AL", "geral"], ["geral"], true)).toEqual(["faz:AL"]);
    expect(marcar(["faz:AL"], ["faz:SM", "faz:SM"], false)).toEqual(["faz:AL", "faz:SM"]);
  });
  it("junta as páginas da mesma fazenda", () => {
    const g = agruparPaginas(p);
    expect(g.gerais.map((x) => x.id)).toEqual(["geral", "timeline", "maquinas"]);
    expect(g.fazendas.map((x) => [x.fazenda, x.paginas.length])).toEqual([["SM", 2], ["VS", 2]]);
  });
});
