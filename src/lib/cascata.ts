import { useEffect } from "react";

/** Valores distintos e ordenados de uma coluna, olhando só as linhas que passam nos demais filtros (filtros em cascata). */
export function opcoesDe<T>(linhas: T[], valor: (r: T) => string | null | undefined, ...demais: ((r: T) => boolean)[]): string[] {
  const s = new Set<string>();
  for (const r of linhas) {
    if (!demais.every((f) => f(r))) continue;
    const v = valor(r);
    if (v) s.add(v);
  }
  return [...s].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
}

/** Zera a seleção quando ela deixa de existir entre as opções (ex.: trocou o tipo e a máquina escolhida não é desse tipo). Só age depois que os dados chegaram. */
export function useLimparSeInvalido(valor: string, opcoes: string[], limpar: () => void, pronto: boolean) {
  useEffect(() => {
    if (pronto && valor && !opcoes.includes(valor)) limpar();
  }, [pronto, valor, opcoes]); // eslint-disable-line react-hooks/exhaustive-deps
}
