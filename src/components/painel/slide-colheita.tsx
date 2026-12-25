import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { COR_GRUPO, dataPrevista, resumirPainel, semDadoDeHoje, terminoDe, type PainelColheita } from "@/lib/colheita-painel";
import { useEstadoDado } from "@/lib/pulso";
import { FAZENDAS } from "@/lib/filtros";
import { Barra, Cartao, Grande, OURO, VERDE, dm, fmt, nomeFaz } from "./pecas-tv";

const linha = { borderColor: "rgba(255,255,255,0.1)" };

/** Colheita realizada: hoje, na safra, por fazenda, por talhão e por dia. */
export function SlideColheita({ p, cultura }: { p: PainelColheita; cultura: string }) {
  const r = resumirPainel(p, cultura);
  const tal = p.talhoes.filter((t) => t.cultura === cultura);
  const emColheita = tal.filter((t) => t.situacao === "EM_ANDAMENTO").sort((a, b) => b.hoje - a.hoje || b.ultimo.localeCompare(a.ultimo));
  const proximos = tal.filter((t) => t.situacao === "NAO_INICIADO" && t.previsto).sort((a, b) => a.previsto.localeCompare(b.previsto));
  const semHoje = semDadoDeHoje(p, useEstadoDado().parado);
  const linhas = (n: number) => { const a = emColheita.slice(0, n); return { a, b: proximos.slice(0, n - a.length) }; };
  const dias = p.dias.filter((d) => d.cultura === cultura).slice(-14).map((d) => ({ dia: dm(d.dia), GMS: Math.round(d.gms), Terceiros: Math.round(d.terceiros), Sem: Math.round(d.sem) }));
  const temSem = dias.some((d) => d.Sem > 0);
  const fazendas = [...FAZENDAS].map((fz) => r.fazendas.find((f) => f.fazenda === fz.codigo)).filter((f) => f != null).sort((a, b) => Number(!!b.inicio) - Number(!!a.inicio) || (a.inicio || a.previsto || "9").localeCompare(b.inicio || b.previsto || "9"));
  const { a: colhendo, b: aSeguir } = linhas(dias.length ? 4 : 9);
  const ha = <span className="ml-2 text-[34px] font-bold opacity-70">ha</span>;
  return (
    <div className="grid h-full grid-rows-[auto_1fr] gap-6">
      <div className="grid grid-cols-4 gap-6">
        <Grande titulo="Colhido hoje" valor={semHoje ? "—" : <>{fmt(r.hoje)}{ha}</>} sub={semHoje ? `sem dado novo desde ${dm(p.dadosAte)}` : r.inicio ? `GMS ${fmt(r.hojeGms)} · terceiros ${fmt(r.hojeTerceiros)} · ontem ${fmt(r.ontem)}` : r.previsto ? `começa em ${dm(r.previsto)}` : undefined} cor={VERDE} />
        <Grande titulo="Colhido na safra" valor={`${fmt(r.pct, 1)}%`} sub={`${fmt(r.feito)} de ${fmt(r.meta)} ha`} />
        <Grande titulo="Falta colher" valor={<>{fmt(r.falta)}{ha}</>} sub={r.ritmo > 0 ? `ritmo de ${fmt(r.ritmo)} ha por dia` : `${r.talhoes} talhões`} cor={OURO} />
        <Grande titulo="Talhões" valor={<>{r.concluidos}<span className="ml-2 text-[34px] font-bold opacity-70">/ {r.talhoes}</span></>} sub={`concluídos · ${r.andamento} em colheita`} />
      </div>
      <div className="grid min-h-0 grid-cols-[1.3fr_1fr] gap-6">
        <Cartao titulo="Por fazenda" className="min-h-0">
          <table className="w-full text-[24px]">
            <thead><tr className="text-[18px] uppercase opacity-60"><th className="pb-2 text-left font-semibold">Fazenda</th><th className="pb-2 text-left font-semibold" style={{ width: "26%" }}>Colhido</th><th className="pb-2 text-right font-semibold">Área</th><th className="pb-2 text-right font-semibold">Hoje</th><th className="pb-2 text-right font-semibold">Ritmo</th><th className="pb-2 text-right font-semibold">Término</th></tr></thead>
            <tbody>
              {fazendas.map((f) => {
                const pct = f.meta > 0 ? (100 * f.feito) / f.meta : 0, fim = terminoDe(p, f);
                return (
                  <tr key={f.fazenda} className="border-t" style={{ ...linha, opacity: f.inicio ? 1 : 0.7 }}>
                    <td className="py-4 font-bold">{nomeFaz(f.fazenda)}</td>
                    {f.inicio ? <td><div className="flex items-center gap-3"><div className="flex-1"><Barra pct={pct} alt={16} /></div><b className="w-16 text-right tabular-nums">{fmt(pct)}%</b></div></td> : <td className="text-[20px] opacity-80">{f.previsto ? `começa em ${dm(f.previsto)}` : "não iniciada"}</td>}
                    <td className="text-right text-[20px] tabular-nums opacity-85">{f.inicio ? `${fmt(f.feito)} de ` : ""}{fmt(f.meta)} ha</td>
                    <td className="text-right font-extrabold tabular-nums" style={{ color: f.hoje > 0 ? VERDE : undefined }}>{f.inicio ? `${fmt(f.hoje)} ha` : "—"}</td>
                    <td className="text-right text-[20px] tabular-nums opacity-85">{f.ritmo ? `${fmt(f.ritmo)} ha/dia` : "—"}</td>
                    <td className="text-right font-bold tabular-nums">{fim ? dataPrevista(fim, p.hoje) : f.inicio && f.meta - f.feito <= 0.5 ? "concluída" : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Cartao>
        <div className="grid min-h-0 grid-rows-[1fr_auto] gap-6">
          <Cartao titulo={emColheita.length ? (aSeguir.length ? "Em colheita e próximos" : "Talhões em colheita") : "Próximos talhões previstos"} className="min-h-0 overflow-hidden">
            <table className="w-full text-[23px]"><tbody>
              {colhendo.map((t) => (
                <tr key={`${t.fazenda}|${t.talhao}`} className="border-t first:border-0" style={linha}>
                  <td className="w-24 py-2 font-bold">{t.talhao}</td><td><Barra pct={t.pct} alt={14} cor={OURO} /></td><td className="w-20 text-right font-bold tabular-nums">{fmt(t.pct)}%</td>
                  <td className="w-48 text-right text-[20px] tabular-nums opacity-85">{t.hoje > 0 ? `${fmt(t.hoje)} ha hoje` : `último ${dm(t.ultimo)}`}</td><td className="w-20 text-right text-[18px] opacity-70">{t.maquinas} máq.</td>
                </tr>
              ))}
              {aSeguir.map((t) => (
                <tr key={`${t.fazenda}|${t.talhao}`} className="border-t first:border-0" style={linha}><td className="w-24 py-2 font-bold">{t.talhao}</td><td className="text-[20px] opacity-75">{nomeFaz(t.fazenda)}</td><td /><td className="text-right text-[20px] tabular-nums opacity-85">{fmt(t.meta)} ha</td><td className="w-20 text-right font-bold tabular-nums">{dm(t.previsto)}</td></tr>
              ))}
              {!emColheita.length && !proximos.length && <tr><td className="opacity-60">Nenhum talhão em colheita no momento.</td></tr>}
            </tbody></table>
          </Cartao>
          {dias.length > 0 && (
            <Cartao titulo={<span className="flex items-baseline justify-between">Hectares por dia<span className="flex gap-5 text-[18px] font-semibold normal-case tracking-normal text-[#F1F0E7] opacity-85"><span><i className="mr-2 inline-block size-3 rounded-sm" style={{ background: COR_GRUPO.GMS }} />GMS</span><span><i className="mr-2 inline-block size-3 rounded-sm" style={{ background: COR_GRUPO.TERCEIROS }} />Terceiros</span>{temSem && <span><i className="mr-2 inline-block size-3 rounded-sm" style={{ background: COR_GRUPO.SEM_MAQUINA }} />Sem identificação</span>}</span></span>}>
              <BarChart width={730} height={190} data={dias} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.12)" vertical={false} />
                <XAxis dataKey="dia" tick={{ fill: "#F1F0E7", fontSize: 17 }} stroke="rgba(255,255,255,0.3)" />
                <YAxis tick={{ fill: "#F1F0E7", fontSize: 17 }} stroke="rgba(255,255,255,0.3)" width={58} />
                <Bar dataKey="GMS" stackId="a" fill={COR_GRUPO.GMS} isAnimationActive={false} maxBarSize={70} /><Bar dataKey="Terceiros" stackId="a" fill={COR_GRUPO.TERCEIROS} isAnimationActive={false} maxBarSize={70} />{temSem && <Bar dataKey="Sem" stackId="a" fill={COR_GRUPO.SEM_MAQUINA} isAnimationActive={false} maxBarSize={70} />}
              </BarChart>
            </Cartao>
          )}
        </div>
      </div>
    </div>
  );
}
