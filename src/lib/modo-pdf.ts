import { useSyncExternalStore } from "react";
/** Ligado enquanto a tela é copiada para o PDF: no celular a tabela aparece inteira, em colunas, em vez de cartões. */
let ligado = false;
const ouvintes = new Set<() => void>();
export function definirModoPdf(v: boolean) { ligado = v; ouvintes.forEach((f) => f()); }
export const useModoPdf = () => useSyncExternalStore((f) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; }, () => ligado, () => false);
