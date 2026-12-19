import { describe, expect, it } from "vitest";
import { opcoesDe } from "./cascata";

const maq = [
  { fazenda: "MJ", tipo: "Distribuidores", maquina: "TR 060" },
  { fazenda: "MJ", tipo: "Distribuidores", maquina: "TR 122" },
  { fazenda: "MJ", tipo: "Pulverizadores", maquina: "PV 021" },
  { fazenda: "CR", tipo: "Pulverizadores", maquina: "PV 005" },
];

describe("opcoesDe (filtros em cascata)", () => {
  it("o tipo restringe as máquinas oferecidas", () => {
    expect(opcoesDe(maq, (d) => d.maquina, (d) => d.fazenda === "MJ", (d) => d.tipo === "Distribuidores")).toEqual(["TR 060", "TR 122"]);
  });
  it("a fazenda restringe as máquinas e sem tipo mostra todas da fazenda", () => {
    expect(opcoesDe(maq, (d) => d.maquina, (d) => d.fazenda === "MJ")).toEqual(["PV 021", "TR 060", "TR 122"]);
    expect(opcoesDe(maq, (d) => d.tipo, (d) => d.fazenda === "CR")).toEqual(["Pulverizadores"]);
  });
  it("ordena com número natural e ignora vazios", () => {
    expect(opcoesDe([{ m: "TR 10" }, { m: "TR 9" }, { m: "" }], (d) => d.m)).toEqual(["TR 9", "TR 10"]);
  });
});
