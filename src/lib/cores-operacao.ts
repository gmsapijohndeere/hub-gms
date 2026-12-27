/** Cor de cada operação, igual à do Operations Center: aplicação azul (líquida clara, sólida escura), plantio verde, colheita laranja e preparo de solo marrom. */
export const COR_OP: Record<string, string> = { COLHEITA: "#E38966", PLANTIO: "#A3BC5C", PULVERIZACAO: "#5ABCE8", FERTILIZANTE: "#1F78B4", PREPARO_SOLO: "#6B4423" };
/** No painel da TV o fundo é escuro: o marrom e o azul-escuro sobem de tom para aparecer. */
export const COR_OP_ESCURO: Record<string, string> = { ...COR_OP, FERTILIZANTE: "#2F8FD0", PREPARO_SOLO: "#A9794F" };
export const corOp = (atividade: string) => COR_OP[atividade] ?? "#7F7F7F";
