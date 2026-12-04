import type { PlanejamentoInput } from "./types";

/** Returns a list of pt-BR error messages; empty when the plan is valid. */
export function validatePlanejamento(p: PlanejamentoInput): string[] {
  const errors: string[] = [];
  if (!p.safraId || !p.fazendaId || !p.culturaId) errors.push("Preencha safra, fazenda e cultura.");
  if (p.talhaoIds.length === 0) errors.push("Selecione ao menos um talhão.");
  if (!p.insumoId) errors.push(p.operacao === "plantio" ? "Selecione a variedade." : "Selecione o produto.");
  if (!(p.quantidade > 0)) errors.push(p.operacao === "plantio" ? "Informe a população." : "Informe a dose.");
  if (!p.dataInicio || !p.dataFim) errors.push("Informe a janela de datas.");
  else if (p.dataFim < p.dataInicio) errors.push("A data final deve ser igual ou posterior à inicial.");
  return errors;
}
