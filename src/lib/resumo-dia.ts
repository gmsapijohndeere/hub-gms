import { getSupabase } from "./supabase";

/** Resumo do dia por fazenda (app_resumo_dia_rpc): os mesmos números das telas, já só das fazendas que a pessoa vê. */
export interface AtividadeDia { atividade: string; cultura: string; ha: number; horas: number | null; maquinas: number; media7: number; ini: string | null; fim: string | null }
export interface TalhaoDia { talhao: string; atividade: string; cultura: string; ha: number; falta: number | null; meta: number | null; concluido: boolean }
export interface MaquinaDia { maquina: string; tipo: string; trabS: number; transpS: number; ociosoS: number; motorS: number; litros: number; litrosOcioso: number; ha: number | null }
export interface AlertaDia { maquina: string; descricao: string; codigo: string; inicio: string; vezes: number }
export interface InicioDia { maquina: string; parceiro: string; ini: number | null; fim: number | null; ha: number }
export interface ResumoFazenda { fazenda: string; nome: string; atividades: AtividadeDia[]; talhoes: TalhaoDia[]; maquinas: MaquinaDia[]; alertas: AlertaDia[]; colheita: InicioDia[] }

const s = (v: unknown) => (v == null ? "" : String(v));
const n = (v: unknown): number | null => (v == null ? null : Number(v));
const z = (v: unknown) => Number(v ?? 0);
type R = Record<string, unknown>;
const l = (v: unknown) => (Array.isArray(v) ? (v as R[]) : []);

export async function getResumoDia(dia: string): Promise<ResumoFazenda[]> {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  const { data, error } = await c.rpc("app_resumo_dia_rpc", { p_dia: dia });
  if (error) throw new Error(error.message);
  return l(data).map((f) => ({
    fazenda: s(f["fazenda"]), nome: s(f["nome"]),
    atividades: l(f["atividades"]).map((a) => ({ atividade: s(a["atividade"]), cultura: s(a["cultura"]), ha: z(a["ha"]), horas: n(a["horas"]), maquinas: z(a["maquinas"]), media7: z(a["media7"]), ini: a["ini"] ? s(a["ini"]) : null, fim: a["fim"] ? s(a["fim"]) : null })),
    talhoes: l(f["talhoes"]).map((t) => ({ talhao: s(t["talhao"]), atividade: s(t["atividade"]), cultura: s(t["cultura"]), ha: z(t["ha"]), falta: n(t["falta"]), meta: n(t["meta"]), concluido: Boolean(t["concluido"]) })),
    maquinas: l(f["maquinas"]).map((m) => ({ maquina: s(m["maquina"]), tipo: s(m["tipo"]), trabS: z(m["trab_s"]), transpS: z(m["transp_s"]), ociosoS: z(m["ocioso_s"]), motorS: z(m["motor_s"]), litros: z(m["litros"]), litrosOcioso: z(m["litros_ocioso"]), ha: n(m["ha"]) })),
    alertas: l(f["alertas"]).map((a) => ({ maquina: s(a["maquina"]), descricao: s(a["descricao"]), codigo: s(a["codigo"]), inicio: s(a["inicio"]), vezes: z(a["vezes"]) })),
    colheita: l(f["colheita"]).map((c2) => ({ maquina: s(c2["maquina"]), parceiro: s(c2["parceiro"]), ini: n(c2["ini"]), fim: n(c2["fim"]), ha: z(c2["ha"]) })),
  }));
}

export const META_USO = 70;
export interface Motor { trabS: number; transpS: number; ociosoS: number; motorS: number; uso: number | null; litros: number; litrosOcioso: number; maquinas: number }
export function somarMotor(ms: MaquinaDia[]): Motor {
  const t = ms.reduce((a, m) => ({ trabS: a.trabS + m.trabS, transpS: a.transpS + m.transpS, ociosoS: a.ociosoS + m.ociosoS, motorS: a.motorS + m.motorS, litros: a.litros + m.litros, litrosOcioso: a.litrosOcioso + m.litrosOcioso }),
    { trabS: 0, transpS: 0, ociosoS: 0, motorS: 0, litros: 0, litrosOcioso: 0 });
  return { ...t, uso: t.motorS > 0 ? (100 * t.trabS) / t.motorS : null, maquinas: ms.length };
}
export const temDado = (r: ResumoFazenda) => r.atividades.length > 0 || r.maquinas.length > 0 || r.alertas.length > 0;
/** Área do dia contra a média dos 7 dias anteriores, em %. Sem histórico, não compara. */
export const contraMedia = (a: Pick<AtividadeDia, "ha" | "media7">) => (a.media7 >= 1 ? Math.round((100 * (a.ha - a.media7)) / a.media7) : null);
export const somaHa = (r: ResumoFazenda, atividade: string) => r.atividades.filter((a) => a.atividade === atividade).reduce((t, a) => t + a.ha, 0);
export const somarDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
export const hojeCuiaba = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Cuiaba" });
