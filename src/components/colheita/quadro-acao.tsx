import { DIAS_COLHEITA_SEMANA } from "@/lib/colheita-prevista";
import { Painel, dm, fmt, fmtHa } from "@/components/gms/kit";
import { nomeFazenda, useFiltros } from "@/lib/filtros";
import { HA_POR_PLANTADEIRA, HORA_LIMITE, acaoDe, quadroEmUso, useQuadroAcao, type LinhaQuadro, type Nivel } from "@/lib/quadro-acao";

export interface TextoCelula { nivel: Nivel; valor: string; sub: string; acao: string }
const PESO: Record<Nivel, number> = { acao: 3, atencao: 2, ok: 1, sem: 0 };
const ontem = (hoje: string) => new Date(Date.parse(`${hoje}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);

/** Texto de cada indicador, igual na tela e no painel da TV. */
export function textosDoQuadro(l: LinhaQuadro, hoje: string, hora: number): [TextoCelula, TextoCelula, TextoCelula] {
  const { pronto: p, frota: q, espera: e } = l;
  const un = (n: number, s: string, pl: string) => `${n} ${n === 1 ? s : pl}`;
  const dia = (d: string) => (d === ontem(hoje) ? "ontem" : dm(d));
  const deHoje = q.hoje != null && (hora >= HORA_LIMITE || !q.ultimo);
  return [
    { nivel: p.nivel, valor: p.talhoes ? `${fmtHa(p.ha)} ha` : "—", acao: p.nivel === "acao" ? acaoDe.pronto : "",
      sub: p.talhoes ? `${p.dias == null ? "" : `${fmt(p.dias)} dias de colheita · `}${un(p.talhoes, "talhão", "talhões")}` : p.proxima ? `primeiro previsto em ${dm(p.proxima)}` : "nada pronto no campo" },
    { nivel: q.nivel, acao: q.nivel === "acao" ? acaoDe.frota : "",
      valor: !q.total ? "—" : deHoje ? `${q.hoje} de ${q.total}` : q.ultimo ? `${q.ultimo.ate11} de ${q.ultimo.total}` : `${q.total}`,
      sub: !q.total ? "sem colheita nos últimos 3 dias"
        : deHoje ? `já colheram hoje${q.ultimo ? ` · ${dia(q.ultimo.dia)}, ${q.ultimo.ate11} de ${q.ultimo.total} até as ${HORA_LIMITE}h` : ""}`
        : q.ultimo ? `colhendo até as ${HORA_LIMITE}h de ${dia(q.ultimo.dia)}${q.hoje ? ` · ${q.hoje} já hoje` : ""}` : "na frota da fazenda" },
    { nivel: e.nivel, valor: e.talhoes ? `${fmtHa(e.ha)} ha` : "—", acao: e.nivel === "acao" ? acaoDe.espera(e) : "",
      sub: !e.talhoes ? "nada esperando" : e.porPlantadeira == null ? "nenhuma plantadeira plantando" : `${fmtHa(e.porPlantadeira)} ha por plantadeira · ${un(e.plantadeiras, "plantadeira", "plantadeiras")}` },
  ];
}
export const COLUNAS_QUADRO = ["Pronto e não colhido", "Colheitadeiras colhendo", "Colhido esperando plantio"] as const;
/** Quem pede ação vem primeiro. */
export const ordenarQuadro = (ls: LinhaQuadro[]) => {
  const pior = (l: LinhaQuadro) => Math.max(PESO[l.pronto.nivel], PESO[l.frota.nivel], PESO[l.espera.nivel]) * 10 + [l.pronto, l.frota, l.espera].filter((x) => x.nivel === "acao").length;
  return [...ls].sort((a, b) => pior(b) - pior(a) || a.fazenda.localeCompare(b.fazenda));
};
const COR: Record<Nivel, string | undefined> = { acao: "#C23B22", atencao: "#9A6412", ok: undefined, sem: "#8A8678" };

function Celula({ c }: { c: TextoCelula }) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <b className="text-base tabular-nums text-secondary" style={{ color: COR[c.nivel] }}>{c.valor}</b>
        {c.acao && <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-white" style={{ background: "#C23B22" }}>{c.acao}</span>}
      </div>
      <div className="text-xs text-muted-foreground">{c.sub}</div>
    </div>
  );
}

/** Três perguntas do dia por fazenda, com o que fazer quando passa do limite. */
export function QuadroAcao({ agora }: { agora: number }) {
  const f = useFiltros();
  const codigos = f.fazenda ? [f.fazenda] : f.fazendas.map((x) => x.codigo);
  const { linhas, hoje, hora } = useQuadroAcao({ safra: f.safra, fazendas: codigos, agora });
  if (!linhas.length || !quadroEmUso(linhas, hoje)) return null;
  const tem = (l: LinhaQuadro, n?: Nivel) => [l.pronto, l.frota, l.espera].some((x) => (n ? x.nivel === n : x.nivel !== "sem"));
  const pedem = linhas.filter((l) => tem(l, "acao")).length;
  // fazenda sem nada em campo não ocupa uma linha inteira: vai para o resumo, com a primeira data prevista
  const ls = codigos.length === 1 ? linhas : ordenarQuadro(linhas.filter((l) => tem(l))), quietas = codigos.length === 1 ? [] : linhas.filter((l) => !tem(l)).sort((a, b) => (a.pronto.proxima || "9").localeCompare(b.pronto.proxima || "9"));
  return (
    <Painel titulo="Colheita e plantio: o que pede ação" acoes={codigos.length > 1 ? <span className="text-xs text-muted-foreground">{pedem ? `${pedem} ${pedem === 1 ? "fazenda pede" : "fazendas pedem"} ação` : "nenhuma fazenda fora do limite"}</span> : undefined}>
      {ls.length > 0 && <><table className="hidden w-full text-sm md:table">
        <thead><tr className="text-left text-xs text-muted-foreground"><th className="pb-2 pr-4 font-medium">Fazenda</th>{COLUNAS_QUADRO.map((c) => <th key={c} className="w-[28%] pb-2 pr-4 font-medium">{c}</th>)}</tr></thead>
        <tbody>
          {ls.map((l) => (
            <tr key={l.fazenda} className="border-t align-top"><td className="py-2.5 pr-4 font-semibold text-secondary">{nomeFazenda(l.fazenda)}</td>{textosDoQuadro(l, hoje, hora).map((c, i) => <td key={i} className="py-2.5 pr-4"><Celula c={c} /></td>)}</tr>
          ))}
        </tbody>
      </table>
      <div className="divide-y md:hidden">
        {ls.map((l) => (
          <div key={l.fazenda} className="py-3 first:pt-0 last:pb-0">
            {codigos.length > 1 && <div className="mb-2 font-semibold text-secondary">{nomeFazenda(l.fazenda)}</div>}
            <div className="space-y-2.5">{textosDoQuadro(l, hoje, hora).map((c, i) => <div key={i}><div className="text-xs text-muted-foreground">{COLUNAS_QUADRO[i]}</div><Celula c={c} /></div>)}</div>
          </div>
        ))}
      </div></>}
      {quietas.length > 0 && <p className={ls.length ? "mt-3 border-t pt-3 text-xs text-muted-foreground" : "text-sm"}>{ls.length ? "Sem nada em campo: " : "Nada pronto ainda. Primeiros talhões previstos: "}{quietas.map((l) => `${nomeFazenda(l.fazenda)}${l.pronto.proxima ? ` (${dm(l.pronto.proxima)})` : ""}`).join(", ")}.</p>}
      <p className="mt-3 text-[11px] text-muted-foreground">Vermelho: mais de {fmt(DIAS_COLHEITA_SEMANA)} dias de colheita prontos no campo, menos de 90% da frota colhendo depois das {HORA_LIMITE}h, ou mais de {HA_POR_PLANTADEIRA} ha por plantadeira.</p>
    </Painel>
  );
}
