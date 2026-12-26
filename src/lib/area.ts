/** Casas decimais da área em hectares, iguais em todas as telas e relatórios: uma até 100 ha, nenhuma acima disso. */
export const casasHa = (ha: number | null | undefined) => (ha != null && Math.abs(ha) >= 0.05 && Math.abs(ha) < 99.95 ? 1 : 0);
