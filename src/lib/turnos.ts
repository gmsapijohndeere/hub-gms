import { getSupabase } from "./supabase";

/** Turnos de trabalho (opcional por cultura): padrão é turno único; com 2 turnos o plantio é dividido pela hora em que a máquina trabalhou. */
export interface TurnoCfg { cultura: string; atividade: string; doisTurnos: boolean; t1Nome: string; t1Inicio: number; t2Nome: string; t2Inicio: number }
export interface TurnoDia { fazenda: string; dia: string; turno: number; turnoNome: string; ha: number; horas: number }

function sb() {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  return c;
}
const s = (v: unknown) => (v == null ? "" : String(v));

export async function listTurnoCfg(): Promise<TurnoCfg[]> {
  const { data, error } = await sb().rpc("app_turnos_cfg_rpc");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    cultura: s(r["cultura"]), atividade: s(r["atividade"]), doisTurnos: Boolean(r["dois_turnos"]),
    t1Nome: s(r["t1_nome"]), t1Inicio: Number(r["t1_inicio"]), t2Nome: s(r["t2_nome"]), t2Inicio: Number(r["t2_inicio"]),
  }));
}

export async function salvarTurnoCfg(c: TurnoCfg): Promise<void> {
  const { error } = await sb().rpc("app_salvar_turno_cfg", {
    p_cultura: c.cultura, p_atividade: c.atividade, p_dois: c.doisTurnos, p_t1_nome: c.t1Nome, p_t1_inicio: c.t1Inicio, p_t2_nome: c.t2Nome, p_t2_inicio: c.t2Inicio,
  });
  if (error) throw new Error(error.message);
}

export async function listTurnosPlantio(cultura: string): Promise<TurnoDia[]> {
  const out: TurnoDia[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await sb().rpc("app_plantio_turno_rpc", { p_cultura: cultura }).range(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Record<string, unknown>[];
    for (const r of rows) out.push({ fazenda: s(r["fazenda"]), dia: s(r["dia"]).slice(0, 10), turno: Number(r["turno"]), turnoNome: s(r["turno_nome"]), ha: Number(r["ha"] ?? 0), horas: Number(r["horas"] ?? 0) });
    if (rows.length < 1000) break;
  }
  return out;
}

export const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;
