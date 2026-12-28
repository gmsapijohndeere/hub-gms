import { COR_JD } from "@/lib/brand";
import { META_UTILIZACAO, pctOcioso, pctUso, totalEstados, type Estados, type MaquinaAbaixo } from "@/lib/frota";
import type { useFrota } from "@/lib/frota-uso";
import { figuraDoTipo, nomeMaquina } from "@/lib/painel-tv";
import { figuraDe } from "@/lib/icones-relatorio";
import { hhmm } from "@/lib/utilizacao";
import { Cartao, FiguraTv, Grande, LARANJA, LINHA, OURO, VERDE, VERMELHO, Vazio, fmt, nomeFaz } from "./pecas-tv";

/** Como cada tipo de máquina rendeu na semana e quais pedem atenção. */
export function SlideMaquinas({ fr, trabalhando }: { fr: ReturnType<typeof useFrota>; /** máquinas que trabalharam hoje */ trabalhando: number | null }) {
  const uso = fr.geral ? pctUso(fr.geral) : null, oc = fr.geral ? pctOcioso(fr.geral) : null;
  const graves = fr.risco.filter((r) => r.graves > 0);
  const tipos = fr.porTipo.filter((t) => t.trabalhando > 0 && t.nome !== "Outros").slice(0, 5);
  const faixa = (v: number | null) => (v == null ? undefined : v >= META_UTILIZACAO ? VERDE : v >= META_UTILIZACAO - 20 ? LARANJA : VERMELHO);
  return (
    <div className="grid h-full grid-rows-[auto_1fr] gap-6">
      <div className="grid grid-cols-4 gap-6">
        <Grande titulo="Trabalharam hoje" valor={trabalhando ?? "—"} sub={fr.erroStatus ? undefined : `${fr.disp.online + fr.disp.hoje} de ${fr.disp.total} comunicaram em 24 h`} cor={VERDE} />
        <Grande titulo="GMS trabalhando · 7 dias" valor={uso == null ? "—" : `${fmt(uso)}%`} sub={`do tempo ligada · meta ${META_UTILIZACAO}%`} cor={faixa(uso)} />
        <Grande titulo="Ligada e parada · 7 dias" valor={oc == null ? "—" : `${fmt(oc)}%`} sub={fr.geral ? `${hhmm(fr.geral.ocioso)} · ${fmt(fr.geral.ociosoL)} l de diesel` : undefined} cor={OURO} />
        <Grande titulo="Com alerta grave · 7 dias" valor={fr.erroAlertas ? "—" : graves.length} sub={graves.some((g) => g.ativo) ? `${graves.filter((g) => g.ativo).length} nas últimas 24 h` : "nenhum nas últimas 24 h"} cor={graves.length ? VERMELHO : VERDE} />
      </div>
      <div className="grid min-h-0 grid-cols-2 gap-6">
        <Cartao titulo="Frota GMS por tipo · 7 dias" className="flex min-h-0 flex-col">
          {!tipos.length && <Vazio>{fr.carregando ? "Carregando…" : "Sem dados de motor no período."}</Vazio>}
          <div className="flex flex-1 flex-col justify-around gap-3">
            {tipos.map((t) => (
              <div key={t.chave} className="flex items-center gap-5">
                <FiguraTv figura={figuraDoTipo(t.nome)} w={116} h={68} />
                <div className="min-w-0 flex-1"><div className="mb-1.5 flex items-baseline justify-between gap-3 text-[24px]"><b className="truncate">{t.nome}</b><span className="shrink-0 text-[19px] opacity-80">{[estreitas(t), `${t.maquinas} máq.`, `${hhmm(totalEstados(t))} ligada`].filter(Boolean).join(" | ")}</span></div><BarraUso partes={partesDe(t)} /></div>
                <b className="w-24 text-right text-[36px] tabular-nums" style={{ color: faixa(pctUso(t)) }}>{fmt(pctUso(t))}%</b>
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-6 text-[19px] opacity-80">{([["Trabalhando", COR_JD.trabalho], ["Transporte", "#6B6B6B"], ["Ligada e parada", COR_JD.ocioso]] as const).map(([n, c]) => <span key={n}><i className="mr-2 inline-block size-3 rounded-sm" style={{ background: c }} />{n}</span>)}<span>| meta {META_UTILIZACAO}%</span></div>
        </Cartao>
        <Cartao titulo={`Mais longe da meta de ${META_UTILIZACAO}% · 7 dias`} className="min-h-0 overflow-hidden">
          {!fr.meta.lista.length ? <Vazio>{fr.carregando ? "Carregando…" : "Todas as máquinas avaliadas estão na meta."}</Vazio> : <ul>{fr.meta.lista.slice(0, 6).map((m: MaquinaAbaixo) => (
            <li key={m.principalId} className="flex h-[88px] items-center gap-5 border-t first:border-0" style={LINHA}>
              <FiguraTv figura={figuraDe(m.maquina, "")} w={100} h={58} />
              <div className="w-[190px] shrink-0 leading-tight"><b className="block truncate text-[25px]">{nomeMaquina(m.maquina)}</b><div className="text-[19px] opacity-70">{nomeFaz(m.fazenda)}</div></div>
              <div className="min-w-0 flex-1 truncate leading-tight"><div className="text-[23px]">Trabalhou {hhmm(m.trabalhandoS)} de {hhmm(m.totalS)}</div><div className="text-[19px] opacity-70">faltaram {hhmm(m.faltaS)} para a meta</div></div>
              <b className="shrink-0 text-[34px] tabular-nums" style={{ color: faixa(m.usoPct) }}>{fmt(m.usoPct)}%</b>
            </li>
          ))}</ul>}
        </Cartao>
      </div>
    </div>
  );
}
/** Barra com a porcentagem e as horas escritas em cada parte; a parte estreita demais para o texto tem o valor na linha de cima. */
const CABE = 11;
function BarraUso({ partes }: { partes: Parte[] }) {
  const t = partes.reduce((s, p) => s + p.s, 0);
  return (
    <div className="relative"><div className="flex h-[58px] overflow-hidden rounded-md" style={{ background: "rgba(255,255,255,0.1)" }}>
      {partes.map((p) => { const v = (100 * p.s) / t; return (
        <div key={p.nome} className="flex flex-col items-center justify-center overflow-hidden whitespace-nowrap leading-none tabular-nums" style={{ width: `${v}%`, background: p.cor, color: p.texto }}>
          {v >= CABE && <><b className="text-[23px]">{fmt(v)}%</b><span className="mt-1 text-[18px] font-semibold">{hhmm(p.s)}</span></>}
        </div>
      ); })}
      </div>
      <i className="absolute -top-1.5 h-3 w-1 bg-white" style={{ left: `${META_UTILIZACAO}%` }} /><i className="absolute -bottom-1.5 h-3 w-1 bg-white" style={{ left: `${META_UTILIZACAO}%` }} />
    </div>
  );
}
interface Parte { nome: string; s: number; cor: string; texto: string }
const partesDe = (t: Estados): Parte[] => [{ nome: "trabalhando", s: t.trabalhando, cor: COR_JD.trabalho, texto: "#12200A" }, { nome: "transporte", s: t.transporte, cor: "#6B6B6B", texto: "#FFFFFF" }, { nome: "parada", s: t.ocioso, cor: COR_JD.ocioso, texto: "#231200" }];
const estreitas = (t: Estados) => partesDe(t).filter((p) => p.s >= 60 && (100 * p.s) / totalEstados(t) < CABE).map((p) => `${p.nome} ${fmt((100 * p.s) / totalEstados(t))}% · ${hhmm(p.s)}`).join(" | ");
