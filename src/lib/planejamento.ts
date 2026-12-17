import type { PlanejamentoInput } from "./types";

/** Returns a list of pt-BR error messages; empty when the plan is valid. */
export function validatePlanejamento(p: PlanejamentoInput): string[] {
  const errors: string[] = [];
  if (!p.safraId || !p.culturaId) errors.push("Preencha safra e cultura.");
  if (p.talhaoIds.length === 0) errors.push("Selecione ao menos um talhão.");
  if (p.dataInicio && p.dataFim && p.dataFim < p.dataInicio) errors.push("A data final é anterior à data inicial.");
  if (p.operacao === "aplicacao" && !p.forma) errors.push("Informe se a aplicação é líquida ou sólida.");
  if (p.operacao !== "colheita" && !p.mantemExistente) {
    if (!p.insumoId) errors.push(p.operacao === "plantio" ? "Selecione a variedade." : "Selecione o produto.");
    if (!(p.quantidade > 0)) errors.push(p.operacao === "plantio" ? "Informe a população." : "Informe a dose.");
  }
  return errors;
}

/** Época da safra de cada cultura na GMS: soja e arroz na 1ª safra; milho e algodão na 2ª. */
export function epocaDaCultura(cultura: string): string {
  return cultura === "CORN" || cultura === "COTTON" ? "2ª safra" : "1ª safra";
}

export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const somaDias = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return ymd(d); };
export const fimDoMes = (iso: string) => { const d = new Date(`${iso}T12:00:00`); return ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12)); };
