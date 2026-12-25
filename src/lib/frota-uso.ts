import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { listUtilizacao, listUtilizacaoColheita } from "./utilizacao";
import { useMaquinasStatus } from "./status-maquinas";
import { useAlertasPainel } from "./alertas";
import { useClassesMaquina } from "./maquina-classe";
import { useTerceiras } from "./terceiras";
import { abaixoDaMeta, agruparColheita, agruparUso, disponibilidade, frotaEmRisco, maisOciosas, semSinal, totalEstados } from "./frota";

/**
 * Indicadores de eficiência e disponibilidade (últimos 7 dias). Utilização, ociosidade e a meta de 70% são só da frota GMS;
 * as máquinas de terceiros ficam à parte (`porMaquinaTerceira`) e entram em risco, status e alertas, que valem para todas.
 */
export function useFrota(agora: number) {
  const hoje = format(new Date(agora), "yyyy-MM-dd");
  const ini = format(subDays(new Date(agora), 6), "yyyy-MM-dd");
  const util = useQuery({ queryKey: ["utilizacao", ini, hoje], queryFn: () => listUtilizacao(ini, hoje), retry: false });
  const colh = useQuery({ queryKey: ["utilizacao-colheita", ini, hoje], queryFn: () => listUtilizacaoColheita(ini, hoje), retry: false });
  const st = useMaquinasStatus();
  const alertas = useAlertasPainel();
  const { tipoDe } = useClassesMaquina();
  const { ehTerceira } = useTerceiras();

  const uso = useMemo(() => {
    const rows = (util.data ?? []).filter((u) => !ehTerceira(u)), ter = (util.data ?? []).filter(ehTerceira);
    const cRows = (colh.data ?? []).filter((u) => !ehTerceira(u));
    const tipo = (u: { serial: string; maquina: string; modelo: string }) => tipoDe({ serial: u.serial, nome: u.maquina, modelo: u.modelo });
    return {
      geral: agruparUso(rows, () => "")[0] ?? null,
      porFazenda: new Map(agruparUso(rows, (u) => u.fazenda).map((x) => [x.chave, x])),
      porTipo: agruparUso(rows, tipo).sort((a, b) => totalEstados(b) - totalEstados(a)),
      ociosas: maisOciosas(rows, tipo), meta: abaixoDaMeta(rows, tipo),
      colhGeral: agruparColheita(cRows).get("") ?? null, colhFaz: agruparColheita(cRows, (u) => u.fazenda),
      /** por série, para comparar o motor das colheitadeiras GMS com o das de terceiros */
      porMaquina: new Map(agruparUso(rows, (u) => u.serial).map((x) => [x.chave, x])),
      porMaquinaTerceira: new Map(agruparUso(ter, (u) => u.serial).map((x) => [x.chave, x])),
      colhMaquina: agruparColheita(colh.data ?? [], (u) => u.serial),
    };
  }, [util.data, colh.data, tipoDe, ehTerceira]);

  const minuto = Math.floor(agora / 60_000);
  const status = useMemo(() => {
    const t = minuto * 60_000;
    return { risco: frotaEmRisco(alertas.data ?? [], t), sem7: semSinal(st.data ?? [], t), disp: disponibilidade(st.data ?? [], t) };
  }, [alertas.data, st.data, minuto]);

  return {
    ...uso, ...status,
    carregando: util.isLoading || st.isLoading, erroUso: Boolean(util.error), erroStatus: Boolean(st.error), erroAlertas: Boolean(alertas.error), carregandoAlertas: alertas.isLoading,
    atualizado: Math.max(util.dataUpdatedAt, colh.dataUpdatedAt, st.dataUpdatedAt, alertas.dataUpdatedAt),
  };
}
