import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { listAndamento, type Andamento } from "./andamento";
import { usePainelColheita, type PainelColheita } from "./colheita-painel";
import { DIAS_COLHEITA_SEMANA, capacidadeDiaria } from "./colheita-prevista";
import { useEstadoDado } from "./pulso";
import { getSupabase } from "./supabase";
import { listTrabalhoDia, type TrabalhoDia } from "./trabalho";
import { listUtilizacaoColheita, type UtilizacaoColheitaDia } from "./utilizacao";

/**
 * Quadro "O que pede ação": por fazenda, o que está pronto e não foi colhido, quantas colheitadeiras já colhem e a área colhida esperando a plantadeira.
 * "acao" = passou do limite e alguém precisa agir hoje.
 */
export type Nivel = "sem" | "ok" | "atencao" | "acao";
export interface InicioColheita { dia: string; fazenda: string; cultura: string; serial: string; maquina: string; parceiro: string; horaIni: number | null; horaFim: number | null; ha: number }
export interface LinhaQuadro {
  fazenda: string;
  pronto: { ha: number; talhoes: number; /** dias de colheita da frota da fazenda */ dias: number | null; /** próxima data prevista, quando nada está pronto */ proxima: string; nivel: Nivel };
  frota: { /** colheitadeiras que colheram na fazenda nos últimos 3 dias */ total: number; /** já colhendo hoje; nulo sem dado de hoje */ hoje: number | null; ultimo: { dia: string; ate11: number; total: number } | null; nivel: Nivel };
  espera: { ha: number; talhoes: number; plantadeiras: number; porPlantadeira: number | null; nivel: Nivel };
}

export const HORA_LIMITE = 11;
export const FROTA_MINIMA = 0.9;
export const HA_POR_PLANTADEIRA = 130;
/** Menos que isto é sobra de bordadura ou de medida. */
const SOBRA_HA = 2;
const DIA = 86400000;
const menos = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) - n * DIA).toISOString().slice(0, 10);

export interface EntradaQuadro {
  fazendas: string[]; hoje: string; hora: number; /** a coleta parou: hoje não tem dado */ semHoje: boolean;
  andamento: Andamento[]; painel: Pick<PainelColheita, "maquinas"> | null; utilizacao: UtilizacaoColheitaDia[]; trabalho: Pick<TrabalhoDia, "dia" | "fazenda" | "atividade" | "maquina" | "ha">[]; inicios: InicioColheita[];
}
export function montarQuadro(e: EntradaQuadro): LinhaQuadro[] {
  const desde = menos(e.hoje, 3);
  return e.fazendas.map((fz) => {
    const and = e.andamento.filter((a) => a.fazenda === fz);

    // 1. pronto e não colhido: a data prevista já chegou, ou o talhão foi começado e não terminou
    const abertas = and.filter((a) => a.tipo === "COLHEITA" && a.situacao !== "CONCLUIDO" && a.situacao !== "ENCERRADO_MANUAL" && a.restante >= SOBRA_HA);
    const prontas = abertas.filter((a) => a.realizado > 0 || (a.janelaIni !== "" && a.janelaIni <= e.hoje));
    const haPronto = prontas.reduce((s, a) => s + a.restante, 0), cap = capacidadeDiaria(fz), dias = cap > 0 ? haPronto / cap : null;
    const proxima = prontas.length ? "" : abertas.map((a) => a.janelaIni).filter(Boolean).sort()[0] ?? "";
    const nPronto: Nivel = !prontas.length ? "sem" : dias == null ? "atencao" : dias > DIAS_COLHEITA_SEMANA ? "acao" : dias > DIAS_COLHEITA_SEMANA / 2 ? "atencao" : "ok";

    // 2. frota colhendo: quem colheu aqui nos últimos 3 dias é a frota da fazenda (própria e de terceiros)
    const ativas = (e.painel?.maquinas ?? []).filter((m) => m.fazenda === fz && m.serial !== "" && m.ultimo >= desde);
    const seriais = new Set(ativas.map((m) => m.serial));
    const hojeColh = new Set(ativas.filter((m) => m.dias[0] > 0).map((m) => m.serial));
    for (const u of e.utilizacao) if (u.dia === e.hoje && seriais.has(u.serial) && u.colhendoS >= 600) hojeColh.add(u.serial);
    const anteriores = e.inicios.filter((i) => i.fazenda === fz && i.dia < e.hoje && i.dia >= desde && i.ha >= 3), ultDia = anteriores.map((i) => i.dia).sort().pop();
    const doUltimo = anteriores.filter((i) => i.dia === ultDia);
    const ultimo = ultDia ? { dia: ultDia, ate11: doUltimo.filter((i) => i.horaIni != null && i.horaIni < HORA_LIMITE).length, total: doUltimo.length } : null;
    const hoje = e.semHoje || !seriais.size ? null : hojeColh.size;
    const nFrota: Nivel = !seriais.size ? "sem"
      : e.hora >= HORA_LIMITE && hoje != null ? (hoje >= FROTA_MINIMA * seriais.size ? "ok" : hoje === 0 || seriais.size - hoje === 1 ? "atencao" : "acao") // nenhuma colhendo costuma ser chuva; uma só fora, manutenção
      : ultimo ? (ultimo.ate11 >= FROTA_MINIMA * ultimo.total ? "ok" : "atencao") : "ok";

    // 3. colhido esperando plantio: soja já colhida em talhão com milho ou algodão no plano, menos o que já foi plantado
    const colhido = new Map<string, number>(), meta2 = new Map<string, number>(), feito2 = new Map<string, number>();
    const soma = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
    for (const a of and) {
      if (a.tipo === "COLHEITA" && a.cultura === "SOYBEANS") soma(colhido, a.talhao, Math.min(a.realizado, a.meta));
      if (a.tipo === "PLANTIO" && (a.cultura === "CORN" || a.cultura === "COTTON")) { soma(meta2, a.talhao, a.meta); soma(feito2, a.talhao, a.situacao === "ENCERRADO_MANUAL" ? a.meta : a.realizado); }
    }
    const esperando = [...meta2].map(([t, m]) => Math.min(colhido.get(t) ?? 0, m) - (feito2.get(t) ?? 0)).filter((ha) => ha >= SOBRA_HA);
    const haEspera = esperando.reduce((s, v) => s + v, 0);
    const plantadeiras = new Set(e.trabalho.filter((t) => t.fazenda === fz && t.atividade === "PLANTIO" && t.dia >= desde && t.ha >= 1).map((t) => t.maquina)).size;
    const porPlantadeira = plantadeiras ? haEspera / plantadeiras : null;
    const nEspera: Nivel = !esperando.length ? "sem" : (porPlantadeira ?? haEspera) > HA_POR_PLANTADEIRA ? "acao" : (porPlantadeira ?? haEspera) > HA_POR_PLANTADEIRA / 2 || !plantadeiras ? "atencao" : "ok";

    return {
      fazenda: fz, pronto: { ha: haPronto, talhoes: prontas.length, dias, proxima, nivel: nPronto },
      frota: { total: seriais.size, hoje, ultimo, nivel: nFrota }, espera: { ha: haEspera, talhoes: esperando.length, plantadeiras, porPlantadeira, nivel: nEspera },
    };
  });
}
/** O que fazer quando o limite passou. */
export const acaoDe = {
  pronto: "Trazer colheitadeira",
  frota: "Cobrar o início",
  espera: (l: LinhaQuadro["espera"]) => (l.plantadeiras ? "Abrir turno da noite" : "Mandar plantadeira"),
};
/** O quadro aparece quando já há algo pronto, colhendo ou esperando, ou quando a colheita começa em até 7 dias. */
export const quadroEmUso = (ls: LinhaQuadro[], hoje: string) => ls.some((l) => l.pronto.nivel !== "sem" || l.frota.nivel !== "sem" || l.espera.nivel !== "sem" || (l.pronto.proxima !== "" && l.pronto.proxima <= menos(hoje, -7)));

export async function listInicioColheita(ini: string, fim: string): Promise<InicioColheita[]> {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  const { data, error } = await c.rpc("app_inicio_colheita_rpc", { p_ini: ini, p_fim: fim });
  if (error) throw new Error(error.message);
  const s = (v: unknown) => (v == null ? "" : String(v)), n = (v: unknown) => (v == null ? null : Number(v));
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({ dia: s(r["dia"]), fazenda: s(r["fazenda"]), cultura: s(r["cultura"]), serial: s(r["serial"]), maquina: s(r["maquina"]), parceiro: s(r["parceiro"]), horaIni: n(r["hora_ini"]), horaFim: n(r["hora_fim"]), ha: n(r["ha"]) ?? 0 }));
}

const partes = (ms: number) => { const d = new Date(ms).toLocaleString("sv-SE", { timeZone: "America/Cuiaba" }); return { hoje: d.slice(0, 10), hora: Number(d.slice(11, 13)) }; };
/** Junta as consultas que as telas já fazem e monta o quadro das fazendas pedidas. */
export function useQuadroAcao(o: { safra: string; fazendas: string[]; agora: number }): { linhas: LinhaQuadro[]; hoje: string; hora: number; carregando: boolean; erro: boolean } {
  const { hoje, hora } = partes(o.agora), ini7 = menos(hoje, 6);
  const dado = useEstadoDado();
  const and = useQuery({ queryKey: ["andamento", o.safra], queryFn: () => listAndamento(o.safra) });
  const trab = useQuery({ queryKey: ["trabalho-dia", ini7, hoje], queryFn: () => listTrabalhoDia(ini7, hoje) });
  const colh = useQuery({ queryKey: ["utilizacao-colheita", ini7, hoje], queryFn: () => listUtilizacaoColheita(ini7, hoje), retry: false });
  const ini = useQuery({ queryKey: ["inicio-colheita", menos(hoje, 3), hoje], queryFn: () => listInicioColheita(menos(hoje, 3), hoje), retry: false });
  const pc = usePainelColheita(o.safra);
  const semHoje = dado.parado && (dado.ate ? partes(dado.ate.getTime()).hoje < hoje : true);
  const chave = o.fazendas.join(",");
  const linhas = useMemo(() => (and.data ? montarQuadro({ fazendas: chave ? chave.split(",") : [], hoje, hora, semHoje, andamento: and.data, painel: pc.data ?? null, utilizacao: colh.data ?? [], trabalho: trab.data ?? [], inicios: ini.data ?? [] }) : []),
    [chave, hoje, hora, semHoje, and.data, pc.data, colh.data, trab.data, ini.data]);
  return { linhas, hoje, hora, carregando: and.isLoading, erro: Boolean(and.error) };
}
