import { describe, expect, it } from "vitest";
import { enderecoDoMapa, lerMapaDoEndereco } from "./mapa-pedido";

describe("endereço do mapa do talhão (o que a notificação abre)", () => {
  const leDoEndereco = (url: string) => lerMapaDoEndereco(new URL(url, "https://var.exemplo").searchParams.get("mapa"));

  it("vai e volta: talhão, operação, produto e dia", () => {
    const m = { fazenda: "VS", talhao: "VS 01", atividade: "COLHEITA", produto: "GUAPO", dia: "2026-12-29" };
    const url = enderecoDoMapa(m);
    expect(url).toBe("/analisar-trabalho?mapa=VS%7CVS%2001%7CCOLHEITA%7CGUAPO%7C2026-12-29");
    expect(leDoEndereco(url)).toEqual(m);
  });

  it("produto vazio, com acento ou com barra continua legível", () => {
    for (const produto of ["", "KCL -R1", "Cama aviária", "A|B", "SS-2593 & cia"]) {
      const m = { fazenda: "SM", talhao: "SM 04", atividade: "FERTILIZANTE", produto, dia: "2026-12-29" };
      expect(leDoEndereco(enderecoDoMapa(m))).toEqual(m);
    }
  });

  it("endereço que não descreve um trabalho não abre mapa", () => {
    for (const v of [undefined, null, "", "teste", "VS|VS 01|COLHEITA|GUAPO", "VS|VS 01|COLHEITA|GUAPO|ontem", "|VS 01|COLHEITA|GUAPO|2026-12-29"]) expect(lerMapaDoEndereco(v)).toBeNull();
  });
});
