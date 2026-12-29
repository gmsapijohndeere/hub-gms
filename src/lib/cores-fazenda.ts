/**
 * Cor de cada fazenda em todos os relatórios: as cinco cores oficiais do manual da GMS, sem alteração, e o cobre (Uirapuru) para completar as seis.
 * A sigla dentro da barra reforça quem é quem. Aprovado em 28/12/2026.
 */
export const COR_FAZ: Record<string, string> = { AL: "#251C10", CR: "#3E5923", MJ: "#E1B75A", SM: "#6D4B16", UI: "#B87333", VS: "#A0C64B", GMS: "#6B6B60" };
export const COR_FAZ_TEXTO: Record<string, string> = { AL: "#fff", CR: "#fff", MJ: "#222", SM: "#fff", UI: "#fff", VS: "#222", GMS: "#fff" };
export const corFazenda = (f: string) => COR_FAZ[f] ?? "#6B6B60";
export const corTextoFazenda = (f: string) => COR_FAZ_TEXTO[f] ?? "#fff";

/** Onde vai a sigla: no meio da parte pintada ou, com pouco andamento, logo depois dela. */
export const siglaDentro = (pct: number, minimo: number) => pct >= minimo;
/** Barra de andamento de uma fazenda, para os relatórios em HTML e PDF. `minimo` = % a partir da qual a sigla cabe dentro. */
export function barraFazenda(f: string, pct: number | null, minimo = 22): string {
  const v = Math.max(0, Math.min(100, pct ?? 0)), dentro = siglaDentro(v, minimo);
  return `<div class="bfz"><i style="width:${v.toFixed(1)}%;background:${corFazenda(f)}"></i><b style="${dentro ? `left:0;width:${v.toFixed(1)}%;text-align:center;color:${corTextoFazenda(f)}` : `left:${v.toFixed(1)}%;padding-left:4px;color:#3E5923`}">${f}</b></div>`;
}
export const CSS_BARRA_FAZENDA = `
.bfz { position:relative; height:12px; background:#D9D4C7; border-radius:3px; overflow:hidden; } .bfz i { position:absolute; left:0; top:0; height:100%; display:block; }
.bfz b { position:absolute; top:0; height:12px; line-height:12px; font-size:7.5px; font-weight:700; white-space:nowrap; font-style:normal; }
`;
