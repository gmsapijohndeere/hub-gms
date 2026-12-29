import { useMemo, useSyncExternalStore } from "react";
import { VERSAO_ATUAL } from "./versoes";

/** O que a pessoa já viu (guias das telas e versão), guardado neste aparelho e separado por e-mail. */
interface Lido { guias: string[]; semGuias: boolean; versao: string }
const VAZIO: Lido = { guias: [], semGuias: false, versao: "" };
const chaveDe = (email: string) => `var-gms:lido:${email.toLowerCase()}`;
const ouvintes = new Set<() => void>();
/** Vale também quando o navegador não deixa guardar: some só ao fechar a página. */
const memoria = new Map<string, string>();
const ler = (chave: string) => { const m = memoria.get(chave); if (m != null) return m; try { return localStorage.getItem(chave) ?? ""; } catch { return ""; } };
export function interpretar(bruto: string): Lido {
  try {
    const v = JSON.parse(bruto || "null") as Partial<Lido> | null;
    return v && typeof v === "object" ? { guias: Array.isArray(v.guias) ? v.guias.filter((x) => typeof x === "string") : [], semGuias: v.semGuias === true, versao: typeof v.versao === "string" ? v.versao : "" } : VAZIO;
  } catch { return VAZIO; }
}
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };

export function useLido(email: string) {
  const chave = chaveDe(email);
  const bruto = useSyncExternalStore(assinar, () => ler(chave), () => "");
  return useMemo(() => {
    const l = interpretar(bruto);
    const gravar = (n: Partial<Lido>) => {
      const v = JSON.stringify({ ...interpretar(ler(chave)), ...n });
      if (v === ler(chave)) return;
      memoria.set(chave, v);
      try { localStorage.setItem(chave, v); } catch { /* sem espaço ou bloqueado: vale até fechar */ }
      ouvintes.forEach((f) => f());
    };
    return {
      viuGuia: (tela: string) => l.semGuias || l.guias.includes(tela), semGuias: l.semGuias, versaoNova: l.versao !== VERSAO_ATUAL,
      marcarGuia: (tela: string) => gravar({ guias: [...new Set([...interpretar(ler(chave)).guias, tela])] }),
      desligarGuias: () => gravar({ semGuias: true }), reverGuias: () => gravar({ guias: [], semGuias: false }), marcarVersao: () => gravar({ versao: VERSAO_ATUAL }),
    };
  }, [bruto, chave]);
}
