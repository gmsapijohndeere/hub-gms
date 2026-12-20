import { useQuery } from "@tanstack/react-query";
import { getSupabase } from "./supabase";

/** Última leitura de cada máquina enviada à John Deere (telemetria), com a fazenda em que a máquina está cadastrada. */
export interface MaquinaStatus {
  serial: string; maquina: string; modelo: string; tipoJd: string; fazenda: string;
  lidoEm: string; lat: number | null; lon: number | null; tanquePct: number | null; horasMotor: number | null;
}

const num = (v: unknown): number | null => (v == null ? null : Number(v));

export async function listMaquinasStatus(): Promise<MaquinaStatus[]> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { data, error } = await sb.rpc("app_maquinas_status_rpc");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    serial: String(r["serial"]), maquina: String(r["maquina"] ?? r["serial"]), modelo: String(r["modelo"] ?? ""), tipoJd: String(r["tipo_jd"] ?? ""), fazenda: String(r["fazenda"] ?? ""),
    lidoEm: String(r["lido_em"]), lat: num(r["lat"]), lon: num(r["lon"]), tanquePct: num(r["tanque_pct"]), horasMotor: num(r["horas_motor"]),
  }));
}

export function useMaquinasStatus() {
  return useQuery({ queryKey: ["maquinas-status"], queryFn: listMaquinasStatus, refetchInterval: 60_000, staleTime: 30_000, retry: false });
}

const H = 3600_000;
/** online: leitura nas últimas 3 h · hoje: nas últimas 24 h · offline: sem leitura há mais de 24 h */
export type EstadoMaquina = "online" | "hoje" | "offline";
export const estadoMaquina = (lidoEm: string, agora = Date.now()): EstadoMaquina => {
  const d = agora - new Date(lidoEm).getTime();
  return d <= 3 * H ? "online" : d <= 24 * H ? "hoje" : "offline";
};
export const COR_ESTADO: Record<EstadoMaquina, string> = { online: "#5DB534", hoje: "#E1B75A", offline: "#8A8A7D" };
export const NOME_ESTADO: Record<EstadoMaquina, string> = { online: "Online", hoje: "Visto hoje", offline: "Offline" };

/** Máquinas que o Hub acompanha: com alguma leitura nos últimos 30 dias. */
export const monitoradas = (l: MaquinaStatus[], agora = Date.now()) => l.filter((m) => agora - new Date(m.lidoEm).getTime() <= 30 * 24 * H);

export interface ResumoFazenda { online: number; hoje: number; offline: number; total: number }
export function resumoPorFazenda(l: MaquinaStatus[], agora = Date.now()): Map<string, ResumoFazenda> {
  const m = new Map<string, ResumoFazenda>();
  for (const x of monitoradas(l, agora)) {
    const r = m.get(x.fazenda) ?? { online: 0, hoje: 0, offline: 0, total: 0 };
    r[estadoMaquina(x.lidoEm, agora)]++; r.total++; m.set(x.fazenda, r);
  }
  return m;
}
