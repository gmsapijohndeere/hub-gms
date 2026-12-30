import { getSupabase } from "./supabase";

/**
 * Pedido de mapa com aviso: quando a John Deere demora para preparar os dados, a pessoa pede o aviso, fecha a tela e
 * recebe a notificação "Mapa pronto" (o banco confere a cada 2 minutos, só enquanto há pedido). O toque abre o mapa.
 */

/** O trabalho de um talhão que o mapa abre: talhão, operação, produto (como a máquina gravou) e o dia. */
export interface MapaAberto { dia: string; fazenda: string; talhao: string; atividade: string; produto: string }

/** Endereço que abre o mapa do talhão; é o que a notificação carrega. */
export const enderecoDoMapa = (m: MapaAberto) => `/analisar-trabalho?mapa=${encodeURIComponent([m.fazenda, m.talhao, m.atividade, m.produto, m.dia].join("|"))}`;

/** Lê o `mapa=` do endereço (null quando não descreve um trabalho). O produto pode ter "|": fica com o meio. */
export function lerMapaDoEndereco(v: string | undefined | null): MapaAberto | null {
  const p = (v ?? "").split("|");
  const [fazenda, talhao, atividade] = p, dia = p[p.length - 1];
  if (p.length < 5 || !fazenda || !talhao || !atividade || !dia || !/^\d{4}-\d{2}-\d{2}$/.test(dia)) return null;
  return { fazenda, talhao, atividade, produto: p.slice(3, -1).join("|"), dia };
}

export interface PedidoDeMapa { id: number; /** tem aparelho com as notificações ligadas: o aviso chega no celular */ celular: boolean }

export async function pedirAvisoMapa(ops: string[], m: MapaAberto, titulo: string): Promise<PedidoDeMapa> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { data, error } = await sb.rpc("app_mapa_pedir", { p_ops: ops, p_fazenda: m.fazenda, p_talhao: m.talhao, p_titulo: titulo, p_url: enderecoDoMapa(m) });
  if (error) throw new Error(error.message);
  const r = (data ?? {}) as { id?: number; celular?: boolean };
  if (!r.id) throw new Error("pedido não anotado");
  return { id: Number(r.id), celular: Boolean(r.celular) };
}

/** O mapa abriu na tela antes do aviso: o pedido deixa de valer (não chega notificação repetida). */
export async function cancelarAvisoMapa(id: number): Promise<void> {
  try { await getSupabase()?.rpc("app_mapa_pedido_cancelar", { p_id: id }); } catch { /* o pedido vence sozinho */ }
}
