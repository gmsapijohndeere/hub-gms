export type Role = "admin" | "editor" | "leitor";

export interface AppUser {
  id: string;
  email: string;
  role: Role;
  /** Fazendas que a pessoa pode ver; nulo = todas. Quem manda é o banco: ele só devolve os dados delas. */
  fazendas: string[] | null;
  demo: boolean;
}

export interface Fazenda {
  id: string;
  sigla: string;
  nome: string;
}

export interface Talhao {
  id: string;
  codigo: string;
  fazendaId: string;
  areaRealHa: number;
  fonteArea: string;
  ativo: boolean;
}

export interface Cultura {
  id: string;
  nome: string;
}

export interface Variedade {
  id: string;
  nome: string;
  culturaId: string;
}

export interface Produto {
  id: string;
  nome: string;
  unidade: string;
}

export interface Safra {
  id: string;
  nome: string;
}

export type Operacao = "plantio" | "colheita" | "aplicacao";
export type FormaAplicacao = "SOLIDO" | "LIQUIDO";

export interface PlanejamentoInput {
  safraId: string;
  /** Legado (uma fazenda); o planejamento novo pode misturar fazendas — o que vale são os talhões. */
  fazendaId?: string;
  operacao: Operacao;
  culturaId: string;
  talhaoIds: string[];
  /** Variedade (plantio) or produto (aplicação). Colheita não usa. */
  insumoId: string;
  /** População (plantas/ha) or dose (por ha). */
  quantidade: number;
  /** Aplicação: sólido (kg/ha) ou líquido (L/ha). */
  forma?: FormaAplicacao;
  /** Janela prevista (AAAA-MM-DD). */
  dataInicio?: string;
  dataFim?: string;
  observacao?: string;
  /** Plantio: todos os talhões escolhidos já têm planejamento — variedade/população podem ficar como estão. */
  mantemExistente?: boolean;
}
