import { Link } from "@tanstack/react-router";
import { Tractor } from "lucide-react";
import { BarraFazenda } from "@/components/gms/barra-fazenda";
import { KpiCard, Painel, Progresso, dm, fmt, fmtHa } from "@/components/gms/kit";
import { CULTURA, DIAS_PARA_TERMINO, culturasDe, dataPrevista, emEvidencia, resumirPainel, semDadoDeHoje, terminoDe, usePainelColheita, type PainelColheita } from "@/lib/colheita-painel";
import { nomeFazenda, useFiltros } from "@/lib/filtros";
import { useEstadoDado } from "@/lib/pulso";

function Cultura({ p, cultura, fazenda }: { p: PainelColheita; cultura: string; fazenda: string }) {
  const r = resumirPainel(p, cultura, fazenda);
  const semHoje = semDadoDeHoje(p, useEstadoDado().parado);
  if (!r.fazendas.length) return null;
  const nome = (CULTURA[cultura] ?? cultura).toLowerCase();
  const tal = p.talhoes.filter((t) => t.cultura === cultura && (!fazenda || t.fazenda === fazenda));
  const emColheita = tal.filter((t) => t.situacao === "EM_ANDAMENTO").sort((a, b) => b.hoje - a.hoje || b.ultimo.localeCompare(a.ultimo)).slice(0, 6);
  const proximos = tal.filter((t) => t.situacao === "NAO_INICIADO" && t.previsto).sort((a, b) => a.previsto.localeCompare(b.previsto)).slice(0, r.inicio ? 3 : 6);
  const colhendo = r.fazendas.filter((f) => f.inicio);
  return (
    <Painel titulo={<span className="inline-flex items-center gap-2"><Tractor className="size-4" />Colheita de {nome}</span>}
      acoes={<span className="flex gap-3 text-xs"><Link to="/terceiros" className="text-secondary underline">GMS × Terceiros</Link><Link to="/andamento" search={{ aba: "colheita" } as never} className="text-secondary underline">Relatório</Link></span>}>
      {!r.inicio ? (
        <p className="text-sm">Ainda não começou{fazenda ? ` em ${nomeFazenda(fazenda)}` : ""}. {proximos[0] ? <>Primeiro talhão previsto: <b>{proximos[0].talhao}</b>, em {dm(proximos[0].previsto)}.</> : null} São {fmtHa(r.meta)} ha em {r.talhoes} talhões.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard titulo="Colhido hoje" valor={semHoje ? "—" : `${fmtHa(r.hoje)} ha`} sub={semHoje ? `sem dado novo desde ${dm(p.dadosAte)}` : `GMS ${fmtHa(r.hojeGms)} · terceiros ${fmtHa(r.hojeTerceiros)} · ontem ${fmtHa(r.ontem)}`} tom={r.hoje > 0 ? "ok" : "neutro"} />
            <KpiCard titulo="Colhido na safra" valor={`${fmt(r.pct, 1)}%`} sub={`${fmtHa(r.feito)} de ${fmtHa(r.meta)} ha`} />
            <KpiCard titulo="Falta colher" valor={`${fmtHa(r.falta)} ha`} sub={r.ritmo > 0 ? `ritmo de ${fmtHa(r.ritmo)} ha por dia` : `${r.talhoes - r.concluidos} talhões`} />
            <KpiCard titulo="Término previsto" valor={dataPrevista(r.termino, p.hoje)} sub={!r.termino && r.falta > 0.5 ? `a partir do ${DIAS_PARA_TERMINO}º dia inteiro de colheita` : r.colhendo.length < r.fazendas.length && !fazenda ? "das fazendas que já começaram" : `${r.concluidos} de ${r.talhoes} talhões concluídos`} />
          </div>
          {!fazenda && colhendo.length > 0 && (
            <div className="mt-4 grid gap-x-6 gap-y-2 md:grid-cols-2">
              {colhendo.map((f) => (
                <div key={f.fazenda}>
                  <div className="mb-1 flex items-baseline justify-between text-sm"><b className="text-secondary">{nomeFazenda(f.fazenda)}</b><span className="text-xs text-muted-foreground">{fmtHa(f.feito)} de {fmtHa(f.meta)} ha{terminoDe(p, f) ? ` · até ${dataPrevista(terminoDe(p, f), p.hoje)}` : ""}</span></div>
                  <BarraFazenda fazenda={f.fazenda} pct={f.meta > 0 ? (100 * f.feito) / f.meta : null} />
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {(emColheita.length > 0 || proximos.length > 0) && (
        <div className="mt-4 grid gap-4 border-t pt-3 md:grid-cols-2">
          {emColheita.length > 0 && (
            <div>
              <div className="mb-1.5 text-xs font-semibold text-muted-foreground">Talhões em colheita</div>
              <ul className="space-y-1.5 text-sm">{emColheita.map((t) => (
                <li key={`${t.fazenda}|${t.talhao}`} className="flex items-center gap-3"><b className="w-16 shrink-0 text-secondary">{t.talhao}</b><div className="min-w-0 flex-1"><Progresso pct={t.pct} /></div><span className="w-24 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{t.hoje > 0 ? <b className="text-foreground">{fmtHa(t.hoje)} ha hoje</b> : `último ${dm(t.ultimo)}`}</span></li>
              ))}</ul>
            </div>
          )}
          {proximos.length > 0 && (
            <div>
              <div className="mb-1.5 text-xs font-semibold text-muted-foreground">Próximos talhões previstos</div>
              <ul className="space-y-1 text-sm">{proximos.map((t) => <li key={`${t.fazenda}|${t.talhao}`} className="flex justify-between"><span><b className="text-secondary">{t.talhao}</b> <span className="text-xs text-muted-foreground">{nomeFazenda(t.fazenda)}</span></span><span className="text-xs tabular-nums text-muted-foreground">{fmtHa(t.meta)} ha · {dm(t.previsto)}</span></li>)}</ul>
            </div>
          )}
        </div>
      )}
    </Painel>
  );
}

/** Visão geral: quanto colheu hoje, quanto falta e quando termina. Aparece uma semana antes de a colheita começar e some quando ela acaba. */
export function CartaoColheita() {
  const f = useFiltros();
  const q = usePainelColheita(f.safra);
  if (q.error && !q.data) return <Painel titulo="Colheita"><p className="text-sm text-muted-foreground">Não foi possível carregar a colheita agora. O VAR tenta de novo sozinho.</p></Painel>;
  if (!q.data) return null;
  const p = q.data;
  return <>{culturasDe(p).filter((c) => emEvidencia(p, c)).map((c) => <Cultura key={c} p={p} cultura={c} fazenda={f.fazenda} />)}</>;
}
