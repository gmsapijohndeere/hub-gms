import { useQuery } from "@tanstack/react-query";
import type { Andamento } from "./andamento";
import { getSupabase } from "./supabase";

/**
 * Previsão de colheita da soja: data por talhão vem das planilhas de semente (hub.plano_variedade_2627, via app_colheita_prevista_rpc);
 * talhões fora das planilhas usam o prazo mediano plantio→colheita dos demais (marcados como estimados).
 */
export interface Prevista { fazenda: string; talhao: string; colheita: string }
export interface TalhaoColheita { fazenda: string; talhao: string; ha: number; data: string; estimada: boolean }
export interface SemanaColheita { ini: string; fim: string; rotulo: string; total: number; acum: number; porFazenda: Record<string, number> }
export interface PrevisaoColheita {
  talhoes: TalhaoColheita[]; semanas: SemanaColheita[]; totalHa: number; haEstimada: number;
  inicio: string | null; fim: string | null; picoSemana: SemanaColheita | null; porMes: { mes: string; ha: number }[];
  diasPlantioColheita: number | null;
}

/** Colheitadeiras próprias por fazenda e rendimento por máquina (4,5 ha/h × 5 h/dia) — premissas informadas pela GMS. */
export const COLHEITADEIRAS: Record<string, number> = { SM: 10, VS: 6, AL: 5, UI: 11, MJ: 13, CR: 15 };
export const HA_DIA_MAQUINA = 22.5;
/** Parte dos dias em que deu para colher, do primeiro ao último dia da colheita de 2026: de 53% a 64%, conforme a fazenda. */
export const PARTE_DIAS_COLHEITA = 0.6;
export const DIAS_COLHEITA_SEMANA = 7 * PARTE_DIAS_COLHEITA;
/** Uma fazenda, uma lista (acesso limitado) ou, sem nada, todas. */
type Quais = string | readonly string[] | undefined;
export const colheitadeirasDe = (f?: Quais) => (f == null ? Object.keys(COLHEITADEIRAS) : typeof f === "string" ? [f] : f).reduce((s, x) => s + (COLHEITADEIRAS[x] ?? 0), 0);
export const capacidadeDiaria = (f?: Quais) => colheitadeirasDe(f) * HA_DIA_MAQUINA;

/** Hectares que a frota colhe numa semana normal de janeiro ou fevereiro. */
export const capacidadeSemanal = (f?: Quais) => capacidadeDiaria(f) * DIAS_COLHEITA_SEMANA;

export async function listColheitaPrevista(): Promise<Prevista[]> {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  const { data, error } = await c.rpc("app_colheita_prevista_rpc");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({ fazenda: String(r["fazenda"] ?? ""), talhao: String(r["talhao"] ?? ""), colheita: String(r["colheita_prevista"] ?? "") }));
}

const DIA_MS = 86400000;
const t12 = (d: string) => Date.parse(`${d}T12:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDias = (d: string, n: number) => iso(t12(d) + n * DIA_MS);
/** segunda-feira da semana de `d` */
export function segunda(d: string): string { const w = new Date(t12(d)).getUTCDay(); return addDias(d, -((w + 6) % 7)); }
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export function montarPrevisao(soja: (Pick<Andamento, "fazenda" | "talhao" | "meta" | "ultimoDia" | "tipo" | "cultura"> & { janelaIni?: string })[], previstas: Prevista[]): PrevisaoColheita {
  const norm = (t: string) => t.replace(/\s+/g, "");
  const prev = new Map(previstas.map((p) => [`${p.fazenda}|${p.talhao}`, p.colheita]));
  const por = new Map<string, { fazenda: string; talhao: string; ha: number; plantio: string }>();
  for (const a of soja) {
    if (a.tipo !== "PLANTIO" || a.cultura !== "SOYBEANS" || a.meta <= 0) continue;
    const k = `${a.fazenda}|${norm(a.talhao)}`;
    const x = por.get(k) ?? { fazenda: a.fazenda, talhao: a.talhao, ha: 0, plantio: "" };
    x.ha += a.meta; if (a.ultimoDia && a.ultimoDia > x.plantio) x.plantio = a.ultimoDia; por.set(k, x);
  }
  const difs = [...por.entries()].filter(([k, x]) => prev.has(k) && x.plantio).map(([k, x]) => Math.round((t12(prev.get(k)!) - t12(x.plantio)) / DIA_MS)).sort((a, b) => a - b);
  const mediana = difs.length ? difs[Math.floor(difs.length / 2)]! : null;
  // com plano de colheita, os talhões e as áreas são os dele (os mesmos do Andamento e do painel de colheita)
  const plano = soja.filter((a) => a.tipo === "COLHEITA" && a.cultura === "SOYBEANS" && a.meta > 0);
  if (plano.length) {
    const plantio = new Map([...por].map(([k, x]) => [k, x.plantio]));
    por.clear();
    for (const a of plano) {
      const k = `${a.fazenda}|${norm(a.talhao)}`;
      if (a.janelaIni && !prev.has(k)) prev.set(k, a.janelaIni);
      por.set(k, { fazenda: a.fazenda, talhao: a.talhao, ha: a.meta, plantio: plantio.get(k) ?? "" });
    }
  }
  const talhoes: TalhaoColheita[] = [];
  for (const [k, x] of por) {
    const d = prev.get(k);
    if (d) talhoes.push({ fazenda: x.fazenda, talhao: x.talhao, ha: x.ha, data: d, estimada: false });
    else if (mediana != null && x.plantio) talhoes.push({ fazenda: x.fazenda, talhao: x.talhao, ha: x.ha, data: addDias(x.plantio, mediana), estimada: true });
  }
  const datas = talhoes.map((t) => t.data).sort();
  const inicio = datas[0] ?? null, fim = datas[datas.length - 1] ?? null;
  const semanas: SemanaColheita[] = [];
  if (inicio && fim) {
    let ini = segunda(inicio); let acum = 0; let n = 1;
    while (ini <= fim) {
      const f = addDias(ini, 6);
      const doPeriodo = talhoes.filter((t) => t.data >= ini && t.data <= f);
      const porFazenda: Record<string, number> = {};
      doPeriodo.forEach((t) => { porFazenda[t.fazenda] = (porFazenda[t.fazenda] ?? 0) + t.ha; });
      const total = doPeriodo.reduce((s, t) => s + t.ha, 0); acum += total;
      semanas.push({ ini, fim: f, rotulo: `S${n} ${dm(ini)}`, total, acum, porFazenda }); ini = addDias(ini, 7); n++;
    }
  }
  const mes = new Map<string, number>();
  talhoes.forEach((t) => mes.set(t.data.slice(0, 7), (mes.get(t.data.slice(0, 7)) ?? 0) + t.ha));
  const totalHa = talhoes.reduce((s, t) => s + t.ha, 0);
  return {
    talhoes, semanas, totalHa, haEstimada: talhoes.filter((t) => t.estimada).reduce((s, t) => s + t.ha, 0), inicio, fim,
    picoSemana: semanas.reduce<SemanaColheita | null>((m, s) => (!m || s.total > m.total ? s : m), null),
    porMes: [...mes.entries()].sort().map(([m, ha]) => ({ mes: m, ha })), diasPlantioColheita: mediana,
  };
}

/** Hectares previstos até uma data (inclusive). */
export const haAte = (p: PrevisaoColheita, data: string, fazenda?: string) => p.talhoes.filter((t) => t.data <= data && (!fazenda || t.fazenda === fazenda)).reduce((s, t) => s + t.ha, 0);

export function usePrevisaoColheita(andamento: Andamento[] | undefined): { previsao: PrevisaoColheita | null; carregando: boolean; erro: boolean } {
  const q = useQuery({ queryKey: ["colheita-prevista"], queryFn: listColheitaPrevista, retry: false });
  const previsao = q.data && andamento ? montarPrevisao(andamento, q.data) : null;
  return { previsao, carregando: q.isLoading, erro: q.isError };
}
