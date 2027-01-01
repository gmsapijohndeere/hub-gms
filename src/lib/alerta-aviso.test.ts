import { describe, expect, it } from "vitest";
import { gruposDoAviso } from "./alerta-aviso";
import type { GrupoAlerta } from "./alertas";

const g = (maquina: string, descricao: string, ultimo: string) => ({ maquina, descricao, ultimo }) as GrupoAlerta;
const n = (id: number, titulo: string, descricao: string, tipo = "GRAVE" as const) => ({ id, tipo, titulo, dados: { descricao } });
const caixa = g("CL 054 - S780", "Main Gearcase Pressure Sensor Problem - Main gearcase pressure low", "2027-01-01T15:45:00Z");
const transm = g("CL 054 - S780", "Transmission - Two Range Automatic Problem - x", "2027-01-01T15:43:00Z");
const outra = g("CL 059 - S780", caixa.descricao, "2027-01-01T16:00:00Z");

describe("alerta aberto pelo aviso", () => {
  const grupos = [transm, outra, caixa];
  it("acha o problema daquela máquina, não o igual de outra", () => {
    expect(gruposDoAviso([n(1, "CL 054", caixa.descricao)], [1], grupos)).toEqual([caixa]);
  });
  it("aviso com vários: o mais recente primeiro, só os pedidos", () => {
    const avisos = [n(1, "CL 054", transm.descricao), n(2, "CL 054", caixa.descricao), n(3, "CL 059", caixa.descricao)];
    expect(gruposDoAviso(avisos, [1, 2], grupos)).toEqual([caixa, transm]);
  });
  it("sem correspondência não abre nada", () => {
    expect(gruposDoAviso([n(1, "CL 099", caixa.descricao)], [1], grupos)).toEqual([]);
  });
});
