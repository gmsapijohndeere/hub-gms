import { COR_GRUPO, dataPrevista, linhasMaquina, porGrupo, resumirPainel, semDadoDeHoje, terminoDe, type PainelColheita } from "@/lib/colheita-painel";
import { META_UTILIZACAO } from "@/lib/frota";
import { nomeMaquina, type UsoMaquina } from "@/lib/painel-tv";
import { useEstadoDado } from "@/lib/pulso";
import { BarraFazenda } from "@/components/gms/barra-fazenda";
import { Cartao, FiguraTv, Grande, LARANJA, LINHA, OURO, VERDE, Vazio, dm, fmt, fmtHa, nomeFaz } from "./pecas-tv";

/** Colheita e colheitadeiras no mesmo quadro: quanto falta em cada fazenda e quem está rendendo. */
export function SlideColheita({ p, cultura, uso }: { p: PainelColheita; cultura: string; /** uso do motor por máquina, 7 dias */ uso: UsoMaquina[] }) {
  const r = resumirPainel(p, cultura), semHoje = semDadoDeHoje(p, useEstadoDado().parado), plat = cultura === "CORN" ? "milho" as const : "soja" as const;
  const fazendas = r.fazendas.filter((f) => f.inicio || f.previsto).sort((a, b) => Number(!!b.inicio) - Number(!!a.inicio) || (a.inicio || a.previsto).localeCompare(b.inicio || b.previsto)).slice(0, 6);
  const maqHoje = linhasMaquina(p, cultura, "hoje"), periodo = maqHoje.length ? "hoje" as const : "7d" as const, maquinas = maqHoje.length ? maqHoje : linhasMaquina(p, cultura, "7d");
  const g = porGrupo(p, cultura, "7d"), usoDe = new Map(uso.map((u) => [u.maquina, u.pct]));
  const ha = <span className="ml-2 text-[34px] font-bold opacity-70">ha</span>;
  const nMaq = (f: string) => new Set(p.maquinas.filter((m) => m.cultura === cultura && m.fazenda === f && m.serial && m.ha[0] > 0).map((m) => m.serial)).size;
  return (
    <div className="grid h-full grid-rows-[auto_1fr] gap-6">
      <div className="grid grid-cols-4 gap-6">
        <Grande titulo="Colhido hoje" valor={semHoje ? "—" : <>{fmtHa(r.hoje)}{ha}</>} sub={semHoje ? `sem dado novo desde ${dm(p.dadosAte)}` : r.inicio ? `ontem ${fmtHa(r.ontem)} ha` : r.previsto ? `começa em ${dm(r.previsto)}` : undefined} cor={VERDE} />
        <Grande titulo="Colhido na safra" valor={`${fmt(r.pct, 1)}%`} sub={`${fmtHa(r.feito)} de ${fmtHa(r.meta)} ha`} />
        <Grande titulo="Falta colher" valor={<>{fmtHa(r.falta)}{ha}</>} sub={`${r.talhoes - r.concluidos} de ${r.talhoes} talhões`} cor={OURO} />
        <Grande titulo="Rendimento · 7 dias" valor={<>{fmt(totalHaHora(g), 1)}<span className="ml-2 text-[34px] font-bold opacity-70">ha/h</span></>} sub={g.GMS.ha > 0 && g.TERCEIROS.ha > 0 ? `GMS ${fmt(g.GMS.haHora, 1)} · terceiros ${fmt(g.TERCEIROS.haHora, 1)}` : "por colheitadeira"} />
      </div>
      <div className="grid min-h-0 grid-cols-[1.15fr_1fr] gap-6">
        <Cartao titulo="Por fazenda" className="min-h-0">
          <table className="w-full table-fixed text-[25px]">
            <thead><tr className="text-[18px] uppercase opacity-60"><th className="pb-2 text-left font-semibold" style={{ width: "21%" }}>Fazenda</th><th className="pb-2 text-left font-semibold" style={{ width: "29%" }}>Colhido</th><th className="pb-2 text-right font-semibold" style={{ width: "17%" }}>Hoje</th><th className="pb-2 pl-6 text-left font-semibold" style={{ width: "19%" }}>Colhendo</th><th className="pb-2 text-right font-semibold" style={{ width: "14%" }}>Término</th></tr></thead>
            <tbody>
              {fazendas.map((f) => {
                const pct = f.meta > 0 ? (100 * f.feito) / f.meta : 0, fim = terminoDe(p, f), nm = nMaq(f.fazenda);
                return (
                  <tr key={f.fazenda} className="h-[84px] border-t" style={{ ...LINHA, opacity: f.inicio ? 1 : 0.75 }}>
                    <td className="font-bold">{nomeFaz(f.fazenda)}</td>
                    {f.inicio ? <td><div className="flex items-center gap-3"><div className="flex-1"><BarraFazenda fazenda={f.fazenda} pct={pct} alt={28} letra={19} minimo={18} /></div><b className="tabular-nums">{fmt(pct)}%</b></div><div className="mt-1 text-[18px] tabular-nums opacity-70">{fmtHa(f.feito)} de {fmtHa(f.meta)} ha</div></td>
                      : <td><b>começa em {dm(f.previsto)}</b><div className="mt-1 text-[18px] tabular-nums opacity-70">{fmtHa(f.meta)} ha · {f.talhoes} talhões</div></td>}
                    <td className="text-right font-extrabold tabular-nums" style={{ color: f.hoje > 0 ? VERDE : undefined }}>{f.inicio ? `${fmtHa(f.hoje)} ha` : "—"}</td>
                    <td className="pl-6">{nm ? <span className="flex items-center gap-3"><FiguraTv figura="colheitadeira" plataforma={plat} w={84} h={48} /><b className="text-[28px]">{nm}</b></span> : <span className="opacity-50">—</span>}</td>
                    <td className="text-right font-bold tabular-nums">{fim ? dataPrevista(fim, p.hoje) : f.inicio && f.meta - f.feito <= 0.5 ? "concluída" : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Cartao>
        <Cartao titulo={`Colheitadeiras · ${periodo === "hoje" ? "hoje" : "7 dias"}`} className="min-h-0">
          {!maquinas.length ? <Vazio>Nenhuma colheitadeira colheu nos últimos 7 dias.</Vazio> : (
            <table className="w-full text-[25px]">
              <thead><tr className="text-[18px] uppercase opacity-60"><th className="pb-2 text-left font-semibold">Máquina</th><th className="pb-2 text-right font-semibold">Área</th><th className="pb-2 text-right font-semibold">Rendimento</th><th className="pb-2 text-right font-semibold">Uso 7 dias</th></tr></thead>
              <tbody>
                {maquinas.slice(0, 7).map((m) => {
                  const u = usoDe.get(m.maquina);
                  return (
                    <tr key={m.serial || m.maquina} className="h-[72px] border-t" style={LINHA}>
                      <td><div className="flex items-center gap-4"><FiguraTv figura={cultura === "COTTON" ? "algodao" : "colheitadeira"} plataforma={plat} w={88} h={50} /><div className="leading-tight"><b>{nomeMaquina(m.maquina)}</b><div className="flex items-center gap-2 text-[18px] opacity-75"><i className="size-2.5 rounded-full" style={{ background: COR_GRUPO[m.grupo] }} />{m.fazendas.map(nomeFaz).join(", ")}{m.grupo === "TERCEIROS" ? " · terceiro" : ""}</div></div></div></td>
                      <td className="text-right font-extrabold tabular-nums">{fmtHa(m.ha)} ha</td>
                      <td className="text-right tabular-nums">{m.haHora == null ? "—" : `${fmt(m.haHora, 1)} ha/h`}</td>
                      <td className="text-right font-bold tabular-nums" style={{ color: u == null ? undefined : u >= META_UTILIZACAO ? VERDE : LARANJA }}>{u == null ? "—" : `${fmt(u)}%`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {maquinas.length > 7 && <p className="mt-2 text-[20px] opacity-70">+ {maquinas.length - 7} colheitadeiras</p>}
        </Cartao>
      </div>
    </div>
  );
}
/** ha por hora de todas as colheitadeiras juntas, ponderado pelas horas */
function totalHaHora(g: ReturnType<typeof porGrupo>): number | null {
  const l = [g.GMS, g.TERCEIROS, g.SEM_MAQUINA].filter((x) => x.horas > 0 && x.haHora != null), h = l.reduce((s, x) => s + x.horas, 0);
  return h > 0 ? l.reduce((s, x) => s + x.haHora! * x.horas, 0) / h : null;
}
