import { describe, expect, it } from "vitest";
import { contarFaixas, faixaDe, paradaLonga, type Conexao } from "./conectividade";

const agora = new Date("2026-12-27T18:00:00Z").getTime();
const ha = (dias: number) => new Date(agora - dias * 86400000).toISOString();

describe("conectividade", () => {
  it("separa por tempo sem comunicar", () => {
    expect([0.1, 1, 1.1, 3, 3.1, 7, 7.1].map((d) => faixaDe(ha(d), agora))).toEqual(["dia", "dia", "tres", "tres", "semana", "semana", "mais"]);
    expect(faixaDe("", agora)).toBe("nunca");
  });
  it("máquina parada que seguiu mandando sinal por uma semana não é falta de internet", () => {
    expect(paradaLonga({ motor: ha(15), horimetro: ha(8), ultimo: ha(8) }, agora)).toBe(true);
    expect(paradaLonga({ motor: ha(8), horimetro: ha(8), ultimo: ha(8) }, agora)).toBe(false);
    expect(paradaLonga({ motor: ha(9), horimetro: ha(0.2), ultimo: ha(0.2) }, agora)).toBe(false); // ainda conectada
    expect(paradaLonga({ motor: "", horimetro: ha(8), ultimo: ha(8) }, agora)).toBe(false);
  });
  it("conta cada máquina uma vez", () => {
    const c = contarFaixas([ha(0.1), ha(2), ha(5), ha(30), ""].map((ultimo) => ({ ultimo }) as Conexao), agora);
    expect(c).toEqual({ dia: 1, tres: 1, semana: 1, mais: 1, nunca: 1 });
  });
});
