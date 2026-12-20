import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { listUtilizacao, listUtilizacaoColheita } from "./utilizacao";
import { useMaquinasStatus } from "./status-maquinas";
import { useAlertasGrupos } from "./alertas";
import { useClassesMaquina } from "./maquina-classe";
import { abaixoDaMeta, agruparColheita, agruparUso, disponibilidade, frotaEmRisco, maisOciosas, semSinal, totalEstados } from "./frota";

/** Todos os indicadores de eficiência e disponibilidade da frota (últimos 7 dias), atualizados sozinhos a cada minuto. */
export function useFrota(agora: number) {
  const hoje = format(new Date(agora), "yyyy-MM-dd");
  const ini = format(subDays(new Date(agora), 6), "yyyy-MM-dd");
  const util = useQuery({ queryKey: ["utilizacao", ini, hoje], queryFn: () => listUtilizacao(ini, hoje), refetchInterval: 60_000, staleTime: 30_000, retry: false });
  const colh = useQuery({ queryKey: ["utilizacao-colheita", ini, hoje], queryFn: () => listUtilizacaoColheita(ini, hoje), refetchInterval: 60_000, staleTime: 30_000, retry: false });
  const st = useMaquinasStatus();
  const grupos = useAlertasGrupos(60);
  const { tipoDe } = useClassesMaquina();

  return useMemo(() => {
    const rows = util.data ?? [];
    const tipo = (u: { serial: string; maquina: string; modelo: string }) => tipoDe({ serial: u.serial, nome: u.maquina, modelo: u.modelo });
    const geral = agruparUso(rows, () => "")[0] ?? null;
    const porFazenda = new Map(agruparUso(rows, (u) => u.fazenda).map((x) => [x.chave, x]));
    const porTipo = agruparUso(rows, tipo).sort((a, b) => totalEstados(b) - totalEstados(a));
    const ociosas = maisOciosas(rows, tipo);
    const meta = abaixoDaMeta(rows, tipo);
    const colhGeral = agruparColheita(colh.data ?? []).get("") ?? null;
    const colhFaz = agruparColheita(colh.data ?? [], (u) => u.fazenda);
    const risco = frotaEmRisco(grupos.data ?? [], agora);
    return {
      geral, porFazenda, porTipo, ociosas, meta, colhGeral, colhFaz, risco,
      sem7: semSinal(st.data ?? [], agora), disp: disponibilidade(st.data ?? [], agora),
      carregando: util.isLoading || st.isLoading, erroUso: Boolean(util.error), erroStatus: Boolean(st.error),
      atualizado: Math.max(util.dataUpdatedAt, colh.dataUpdatedAt, st.dataUpdatedAt, grupos.dataUpdatedAt),
    };
  }, [util.data, util.error, util.isLoading, util.dataUpdatedAt, colh.data, colh.dataUpdatedAt, st.data, st.error, st.isLoading, st.dataUpdatedAt, grupos.data, grupos.dataUpdatedAt, tipoDe, agora]);
}
