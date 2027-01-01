import { useSyncExternalStore } from "react";
import { tituloPt, type GrupoAlerta } from "./alertas";
import type { Notificacao } from "./notificacoes";

/** O toque num aviso de alerta (no celular ou no sino) pede para a tela Alertas abrir aquele alerta, já com a imagem para compartilhar. */
let pedido: number[] | null = null;
const ouvintes = new Set<() => void>();
export function pedirAlerta(ids: number[] | null): void {
  pedido = ids?.length ? ids : null;
  ouvintes.forEach((f) => f());
}
export const usePedidoAlerta = (): number[] | null =>
  useSyncExternalStore((f) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; }, () => pedido, () => null);

const frota = (nome: string) => (nome.split(" - ")[0] ?? "").trim();
/** Os problemas da lista de alertas de que o aviso falava, o mais recente primeiro. */
export function gruposDoAviso(avisos: Pick<Notificacao, "id" | "tipo" | "titulo" | "dados">[], ids: number[], grupos: GrupoAlerta[]): GrupoAlerta[] {
  const achados = new Set<GrupoAlerta>();
  for (const n of avisos) {
    if (n.tipo !== "GRAVE" || !ids.includes(n.id)) continue;
    const descricao = String(n.dados["descricao"] ?? "");
    const daMaquina = grupos.filter((g) => frota(g.maquina) === frota(n.titulo));
    const g = daMaquina.find((x) => x.descricao === descricao) ?? daMaquina.find((x) => tituloPt(x.descricao).texto === tituloPt(descricao).texto);
    if (g) achados.add(g);
  }
  return [...achados].sort((a, b) => b.ultimo.localeCompare(a.ultimo));
}
