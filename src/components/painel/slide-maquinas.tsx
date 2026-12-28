import { COR_JD } from "@/lib/brand";
import { META_UTILIZACAO, pctOcioso, pctUso, type MaquinaAbaixo, type MaquinaRisco } from "@/lib/frota";
import type { useFrota } from "@/lib/frota-uso";
import { figuraDoTipo, nomeMaquina } from "@/lib/painel-tv";
import { figuraDe } from "@/lib/icones-relatorio";
import { hhmm } from "@/lib/utilizacao";
import { BarraPartes, Cartao, FiguraTv, Grande, LARANJA, LINHA, OURO, VERDE, VERMELHO, Vazio, fmt, nomeFaz } from "./pecas-tv";

/** Como cada tipo de máquina rendeu na semana e quais pedem atenção. */
export function SlideMaquinas({ fr, trabalhando, quando }: { fr: ReturnType<typeof useFrota>; /** máquinas que trabalharam hoje */ trabalhando: number | null; quando: (iso: string) => string }) {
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
                <div className="min-w-0 flex-1"><div className="mb-1.5 flex items-baseline justify-between text-[24px]"><b className="truncate">{t.nome}</b><span className="shrink-0 text-[20px] opacity-70">{t.maquinas} máq.</span></div><BarraPartes alt={24} partes={[[t.trabalhando, COR_JD.trabalho], [t.transporte, COR_JD.transporte], [t.ocioso, COR_JD.ocioso]]} meta={META_UTILIZACAO} /></div>
                <b className="w-24 text-right text-[36px] tabular-nums" style={{ color: faixa(pctUso(t)) }}>{fmt(pctUso(t))}%</b>
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-6 text-[19px] opacity-80">{([["Trabalhando", COR_JD.trabalho], ["Transporte", COR_JD.transporte], ["Ligada e parada", COR_JD.ocioso]] as const).map(([n, c]) => <span key={n}><i className="mr-2 inline-block size-3 rounded-sm" style={{ background: c }} />{n}</span>)}<span>| meta {META_UTILIZACAO}%</span></div>
        </Cartao>
        <div className="grid min-h-0 grid-rows-2 gap-6">
          <Cartao titulo="Alerta grave" className="min-h-0 overflow-hidden">
            {!graves.length ? <Vazio>Nenhuma máquina com alerta grave nos últimos 7 dias.</Vazio> : <Lista>{graves.slice(0, 3).map((r: MaquinaRisco) => (
              <Linha key={r.principalId} nome={r.maquina} tipo={r.tipoJd} fazenda={r.fazenda} meio={r.falha} fim={<span style={{ color: r.ativo ? VERMELHO : undefined }}>{quando(r.ultimo)}</span>} />
            ))}</Lista>}
          </Cartao>
          <Cartao titulo={`Mais longe da meta de ${META_UTILIZACAO}% · 7 dias`} className="min-h-0 overflow-hidden">
            {!fr.meta.lista.length ? <Vazio>{fr.carregando ? "Carregando…" : "Todas as máquinas avaliadas estão na meta."}</Vazio> : <Lista>{fr.meta.lista.slice(0, 3).map((m: MaquinaAbaixo) => (
              <Linha key={m.principalId} nome={m.maquina} fazenda={m.fazenda} meio={`${hhmm(m.faltaS)} abaixo da meta`} fim={<b className="text-[32px]" style={{ color: faixa(m.usoPct) }}>{fmt(m.usoPct)}%</b>} />
            ))}</Lista>}
          </Cartao>
        </div>
      </div>
    </div>
  );
}
const Lista = ({ children }: { children: React.ReactNode }) => <ul>{children}</ul>;
function Linha({ nome, tipo = "", fazenda, meio, fim }: { nome: string; tipo?: string; fazenda: string; meio: string; fim: React.ReactNode }) {
  return (
    <li className="flex h-[70px] items-center gap-5 border-t first:border-0" style={LINHA}>
      <FiguraTv figura={figuraDe(nome, tipo)} w={92} h={54} />
      <div className="w-[190px] shrink-0 leading-tight"><b className="text-[25px]">{nomeMaquina(nome)}</b><div className="text-[19px] opacity-70">{nomeFaz(fazenda)}</div></div>
      <div className="min-w-0 flex-1 truncate text-[23px]">{meio}</div>
      <div className="shrink-0 whitespace-nowrap text-right text-[22px] font-semibold">{fim}</div>
    </li>
  );
}
