import { useQuery } from "@tanstack/react-query";
import type { Andamento } from "./andamento";
import { listDiasPlantio, type DiaPlantio } from "./plantio";

/**
 * Prazos-meta de plantio da GMS: soja até 20/10, algodão até 20/01 e milho até 20/02.
 * Como a safra vai de 01/09 a 31/08, algodão e milho da safra "26/27" são plantados em jan–fev de 2027.
 */
export const PRAZOS_PLANTIO: { cultura: string; nome: string; mes: number; dia: number; anoSeguinte: boolean }[] = [
  { cultura: "SOYBEANS", nome: "Soja", mes: 10, dia: 20, anoSeguinte: false },
  { cultura: "COTTON", nome: "Algodão", mes: 1, dia: 20, anoSeguinte: true },
  { cultura: "CORN", nome: "Milho", mes: 2, dia: 20, anoSeguinte: true },
];

const pad = (v: number) => String(v).padStart(2, "0");
export function prazoDe(safra: string, cultura: string): string | null {
  const p = PRAZOS_PLANTIO.find((x) => x.cultura === cultura);
  if (!p) return null;
  const aa = 2000 + Number(safra.slice(0, 2));
  return `${aa + (p.anoSeguinte ? 1 : 0)}-${pad(p.mes)}-${pad(p.dia)}`;
}

export type StatusPrazo = "concluido" | "concluido-atrasado" | "no-prazo" | "em-risco" | "atrasado" | "aguardando";
export interface AnalisePrazo {
  cultura: string; nome: string; prazo: string; meta: number; realizado: number; restante: number; pct: number;
  diasRestantes: number; haPorDiaNecessario: number | null; ritmoAtual: number | null; diasParaTerminar: number | null;
  haAposPrazo: number; pctAtePrazo: number; status: StatusPrazo;
}

const DIA_MS = 86400000;
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / DIA_MS);

/** Compara o plantio com o prazo-meta: ritmo necessário × ritmo atual (hectares por dia corrido nos últimos 14 dias). */
export function analisarPrazo(o: { cultura: string; nome: string; prazo: string; meta: number; realizado: number; dias: Pick<DiaPlantio, "dia" | "ha">[]; hoje: string }): AnalisePrazo {
  const { prazo, meta, hoje } = o;
  const realizado = Math.min(o.realizado, meta);
  const restante = Math.max(0, meta - realizado);
  const pct = meta > 0 ? (100 * realizado) / meta : 0;
  const diasRestantes = diasEntre(hoje, prazo);
  const porDia = new Map<string, number>();
  o.dias.forEach((d) => porDia.set(d.dia, (porDia.get(d.dia) ?? 0) + d.ha));
  const haAposPrazo = [...porDia.entries()].filter(([d]) => d > prazo).reduce((s, [, v]) => s + v, 0);
  const haAtePrazo = [...porDia.entries()].filter(([d]) => d <= prazo).reduce((s, [, v]) => s + v, 0);
  const pctAtePrazo = o.dias.length === 0 ? pct : meta > 0 ? Math.min(100, (100 * haAtePrazo) / meta) : 0; // sem dias carregados: usa o % atual
  const lim = diasEntre(hoje, "2000-01-01") * -1 - 14; // dias desde 2000 até 14 dias atrás
  // ritmo por dia corrido (conta os dias parados), para comparar com o que falta por dia até o prazo; hoje fica de fora porque ainda não terminou
  const plantados = [...porDia.entries()].filter(([d, v]) => v > 0 && diasEntre("2000-01-01", d) >= lim && d <= hoje);
  const primeiro = [...porDia.entries()].filter(([, v]) => v > 0).map(([d]) => d).sort()[0];
  const inteiros = plantados.filter(([d]) => d < hoje);
  const ritmoAtual = inteiros.length && primeiro ? inteiros.reduce((a, [, v]) => a + v, 0) / Math.max(1, Math.min(14, diasEntre(primeiro, hoje))) : plantados.length ? plantados[0]![1] : null;
  const haPorDiaNecessario = restante > 0 && diasRestantes > 0 ? restante / diasRestantes : null;
  const diasParaTerminar = restante > 0 && ritmoAtual ? restante / ritmoAtual : null;
  let status: StatusPrazo;
  if (meta > 0 && restante <= meta * 0.005) status = haAposPrazo > 0.5 ? "concluido-atrasado" : "concluido";
  else if (diasRestantes < 0) status = "atrasado";
  else if (ritmoAtual == null) status = diasRestantes <= 7 ? "em-risco" : "aguardando";
  else status = (diasParaTerminar ?? 0) <= diasRestantes ? "no-prazo" : "em-risco";
  return { cultura: o.cultura, nome: o.nome, prazo, meta, realizado, restante, pct, diasRestantes, haPorDiaNecessario, ritmoAtual, diasParaTerminar, haAposPrazo, pctAtePrazo, status };
}

export const ROTULO_PRAZO: Record<StatusPrazo, { texto: string; cor: string }> = {
  concluido: { texto: "Concluído no prazo", cor: "#5DB534" },
  "concluido-atrasado": { texto: "Concluído após o prazo", cor: "#E1B75A" },
  "no-prazo": { texto: "No prazo", cor: "#5DB534" },
  "em-risco": { texto: "Em risco", cor: "#F2A65A" },
  atrasado: { texto: "Atrasado", cor: "#FF7A5C" },
  aguardando: { texto: "Aguardando início", cor: "#B9B9AD" },
};

/** Análise dos três prazos da safra, com os dias plantados de cada cultura. */
export function usePrazosPlantio(safra: string, andamento: Andamento[] | undefined, hoje: string): AnalisePrazo[] {
  const dias = useQuery({
    queryKey: ["prazos-plantio-dias", safra],
    queryFn: async () => Object.fromEntries(await Promise.all(PRAZOS_PLANTIO.map(async (p) => [p.cultura, await listDiasPlantio(safra, p.cultura)] as const))),
    retry: false,
  });
  return PRAZOS_PLANTIO.map((p) => {
    const rows = (andamento ?? []).filter((a) => a.tipo === "PLANTIO" && a.cultura === p.cultura);
    const meta = rows.reduce((s, a) => s + a.meta, 0);
    const real = rows.reduce((s, a) => s + Math.min(a.realizado, a.meta), 0);
    return analisarPrazo({ cultura: p.cultura, nome: p.nome, prazo: prazoDe(safra, p.cultura)!, meta, realizado: real, dias: dias.data?.[p.cultura] ?? [], hoje });
  }).filter((a) => a.meta > 0);
}
