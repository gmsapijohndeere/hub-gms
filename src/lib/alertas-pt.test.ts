import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { orientacaoPt, resumoAlertaPt, tituloPt } from "./alertas-pt";

describe("alertas em português", () => {
  it("o arquivo lido pela função das notificações é igual ao das telas", () => {
    expect(readFileSync("public/alertas-pt.json", "utf8")).toBe(readFileSync("src/lib/alertas-pt.json", "utf8"));
  });
  it("traduz título e orientação", () => {
    const d = "Fuel rail pressure extremely low. - Engine power limited. Check fuel supply.";
    expect(tituloPt(d)).toEqual({ texto: "Pressão do rail de combustível extremamente baixa", traduzido: true });
    expect(orientacaoPt(d)).toEqual({ frases: ["Potência do motor limitada", "Confira a alimentação de combustível"], falta: 0 });
    expect(resumoAlertaPt(d, 1)).toBe("Pressão do rail de combustível extremamente baixa. Potência do motor limitada.");
  });
  it("a ordem de não usar a máquina vem antes das outras", () => {
    expect(resumoAlertaPt("Front axle driveshaft damage detected. - Have your John Deere Dealer repair. Damage may not be visible. Repair immediately. Do not drive machine until repairs are completed.", 1)).toContain("Não use a máquina");
  });
  it("alerta desconhecido: monta pela regra quando dá, senão avisa que falta traduzir", () => {
    expect(tituloPt("Engine oil temperature very high. - X").texto).toBe("Temperatura do óleo do motor muito alta");
    expect(tituloPt("Flux capacitor offline - X")).toEqual({ texto: "Alerta novo, ainda sem tradução: Flux capacitor offline", traduzido: false });
  });
});
