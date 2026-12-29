/** Escolha das páginas de um relatório: guarda as desmarcadas, para que página nova entre marcada. */
export interface PaginaRel { id: string; titulo: string; html: string }
export const fazendaDaPagina = (id: string) => (id.startsWith("faz:") ? id.split(":")[1] ?? "" : "");

/** Páginas que saem no relatório. Sem escolha feita, saem todas ou, com uma fazenda no filtro do topo, só as dela. */
export function foraPadrao(paginas: { id: string }[], fazenda: string): string[] {
  if (!fazenda || !paginas.some((p) => fazendaDaPagina(p.id) === fazenda)) return [];
  return paginas.filter((p) => fazendaDaPagina(p.id) !== fazenda).map((p) => p.id);
}
/** Nova lista de desmarcadas ao ligar ou desligar algumas; o que não existe nesta cultura ou safra continua como estava. */
export function marcar(fora: readonly string[], ids: readonly string[], ligar: boolean): string[] {
  const s = new Set(fora);
  for (const id of ids) if (ligar) s.delete(id); else s.add(id);
  return [...s];
}
export interface GrupoPaginas { fazenda: string; paginas: PaginaRel[] }
/** Páginas gerais soltas e, por fazenda, as páginas dela juntas, na ordem do relatório. */
export function agruparPaginas(paginas: PaginaRel[]): { gerais: PaginaRel[]; fazendas: GrupoPaginas[] } {
  const fz = new Map<string, PaginaRel[]>();
  for (const p of paginas) { const f = fazendaDaPagina(p.id); if (f) fz.set(f, [...(fz.get(f) ?? []), p]); }
  return { gerais: paginas.filter((p) => !fazendaDaPagina(p.id)), fazendas: [...fz].map(([fazenda, l]) => ({ fazenda, paginas: l })) };
}
