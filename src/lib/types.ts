export type Role = "admin" | "editor" | "leitor";

export interface AppUser {
  id: string;
  email: string;
  role: Role;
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

export type Operacao = "plantio" | "aplicacao";
export type FormaAplicacao = "SOLIDO" | "LIQUIDO";

export interface PlanejamentoInput {
  safraId: string;
  fazendaId: string;
  operacao: Operacao;
  culturaId: string;
  talhaoIds: string[];
  /** Variedade (plantio) or produto (aplicação). */
  insumoId: string;
  /** População (plantas/ha) or dose (por ha). */
  quantidade: number;
  /** Aplicação: sólido (kg/ha) ou líquido (L/ha). */
  forma?: FormaAplicacao;
}
