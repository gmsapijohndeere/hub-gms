import { useQuery } from "@tanstack/react-query";
import { getSupabase } from "./supabase";

/** Última vez que cada máquina mandou qualquer dado à John Deere: telemetria (posição, horas, alerta) ou trabalho no talhão. */
export interface Conexao {
  serial: string; maquina: string; modelo: string; tipoJd: string; fazenda: string; terceiro: boolean;
  /** a mais recente entre telemetria e trabalho; vazio = nunca mandou nada */ ultimo: string;
  telemetria: string; trabalho: string; talhao: string;
  /** último dado com o motor ligado */ motor: string;
  /** último sinal automático do modem, que continua com o motor desligado */ horimetro: string;
  lat: number | null; lon: number | null; posicaoEm: string;
}
const s = (v: unknown) => (v == null ? "" : String(v));
const n = (v: unknown) => (v == null ? null : Number(v));

export async function listConectividade(): Promise<Conexao[]> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { data, error } = await sb.rpc("app_conectividade_rpc");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    serial: s(r["serial"]), maquina: s(r["maquina"]) || s(r["serial"]), modelo: s(r["modelo"]), tipoJd: s(r["tipo_jd"]), fazenda: s(r["fazenda"]), terceiro: Boolean(r["terceiro"]),
    ultimo: s(r["ultimo_em"]), telemetria: s(r["telemetria_em"]), trabalho: s(r["trabalho_em"]), talhao: s(r["trabalho_talhao"]), motor: s(r["motor_em"]), horimetro: s(r["horimetro_em"]),
    lat: n(r["lat"]), lon: n(r["lon"]), posicaoEm: s(r["posicao_em"]),
  }));
}
export const useConectividade = () => useQuery({ queryKey: ["conectividade"], queryFn: listConectividade, retry: false });

const H = 3600_000, D = 24 * H;
export type Faixa = "dia" | "tres" | "semana" | "mais" | "nunca";
export const FAIXAS: { id: Faixa; nome: string; cor: string }[] = [
  { id: "dia", nome: "Últimas 24 h", cor: "#5DB534" }, { id: "tres", nome: "1 a 3 dias", cor: "#E1B75A" },
  { id: "semana", nome: "3 a 7 dias", cor: "#EA7F31" }, { id: "mais", nome: "Mais de 7 dias", cor: "#C23B22" },
];
export function faixaDe(ultimo: string, agora = Date.now()): Faixa {
  if (!ultimo) return "nunca";
  const d = agora - new Date(ultimo).getTime();
  return d <= D ? "dia" : d <= 3 * D ? "tres" : d <= 7 * D ? "semana" : "mais";
}

/**
 * Com a máquina desligada, o modem ainda manda um sinal a cada 6 h e costuma parar depois de uns 7 dias.
 * Se o sinal seguiu por esse tempo depois do último uso, a máquina está só parada; não é indício de falta de internet.
 */
export const paradaLonga = (c: Pick<Conexao, "motor" | "horimetro" | "ultimo">, agora = Date.now()) =>
  faixaDe(c.ultimo, agora) !== "dia" && !!c.motor && !!c.horimetro && new Date(c.horimetro).getTime() - new Date(c.motor).getTime() >= 6.5 * D;

export function contarFaixas(l: Conexao[], agora = Date.now()): Record<Faixa, number> {
  const r: Record<Faixa, number> = { dia: 0, tres: 0, semana: 0, mais: 0, nunca: 0 };
  for (const c of l) r[faixaDe(c.ultimo, agora)]++;
  return r;
}
