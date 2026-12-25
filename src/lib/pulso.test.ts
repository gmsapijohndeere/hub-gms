import { describe, expect, it } from "vitest";
import { decidir, estadoDoDado, mudancas, type Pulso } from "./pulso";

const p = (x: Partial<Pulso> = {}): Pulso => ({ operacoes: "1", utilizacao: "1", alertas: "1", status: "1", plano: "1", ajustes: "1", cadastro: "1", mapa: "1", ultimoDado: "", avisos: 0, economia: false, notificacoes: "0-0", ...x });

describe("pulso", () => {
  it("só aponta as fontes que mudaram", () => {
    expect(mudancas(p(), p())).toEqual([]);
    expect(mudancas(p(), p({ alertas: "2", avisos: 1, ultimoDado: "x" })).sort()).toEqual(["alertas", "avisos"]);
  });
  it("consulta pesada espera o intervalo mínimo e continua pendente", () => {
    const agora = 100 * 60_000;
    const ultima = new Map([["andamento", agora - 7 * 60_000], ["colheita-op", agora - 7 * 60_000]]);
    expect(decidir(new Set(["andamento", "colheita-op", "maquinas-status"]), ultima, agora, false)).toEqual(["colheita-op", "maquinas-status"]);
    expect(decidir(new Set(["andamento"]), ultima, agora + 4 * 60_000, false)).toEqual(["andamento"]);
  });
  it("sabe quando a coleta parou, sem confundir com dia sem trabalho", () => {
    const agora = Date.parse("2026-12-25T12:00:00-04:00"), s = (d: string) => String(Date.parse(d) / 1000);
    const ultimoDado = "2026-12-20T15:19:31+00:00";
    expect(estadoDoDado({ utilizacao: s("2026-12-20T18:07:00-04:00"), ultimoDado }, agora)).toMatchObject({ parado: true, ate: new Date(ultimoDado) });
    expect(estadoDoDado({ utilizacao: s("2026-12-25T11:50:00-04:00"), ultimoDado }, agora).parado).toBe(false); // coleta em dia, máquinas paradas no feriado
    expect(estadoDoDado(undefined, agora)).toEqual({ ate: null, parado: false });
  });
  it("em modo econômico espera quatro vezes mais", () => {
    const agora = 100 * 60_000;
    expect(decidir(new Set(["colheita-op"]), new Map([["colheita-op", agora - 10 * 60_000]]), agora, true)).toEqual([]);
  });
});
