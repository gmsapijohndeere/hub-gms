import { ESTADOS_COLHEITA, pctEstado } from "@/components/colheita/estados";
import { COR_GRUPO, linhasMaquina, porGrupo, porParceiro, resumirPainel, type Grupo, type PainelColheita } from "@/lib/colheita-painel";
import { META_UTILIZACAO, motorDe, pctUso, totalColheita } from "@/lib/frota";
import type { useFrota } from "@/lib/frota-uso";
import { BarraPartes, Cartao, LARANJA, VERDE, dm, fmt, nomeFaz } from "./pecas-tv";

/** Frota GMS e terceiros lado a lado: área, eficiência, uso do motor e as máquinas que mais colheram. */
export function SlideTerceiros({ p, cultura, fr }: { p: PainelColheita; cultura: string; fr: ReturnType<typeof useFrota> }) {
  const r = resumirPainel(p, cultura);
  const safra = porGrupo(p, cultura, "safra"), sem = porGrupo(p, cultura, "7d"), hoje = porGrupo(p, cultura, "hoje");
  const total = safra.GMS.ha + safra.TERCEIROS.ha + safra.SEM_MAQUINA.ha;
  const semMaq = safra.SEM_MAQUINA.ha;
  const maquinas = linhasMaquina(p, cultura, "7d");
  const parceiros = porParceiro(p, cultura, "safra");
  const lado = (g: Exclude<Grupo, "SEM_MAQUINA">) => {
    const s7 = sem[g], motor = motorDe(maquinas.filter((m) => m.grupo === g).map((m) => m.serial), [fr.porMaquina, fr.porMaquinaTerceira], fr.colhMaquina), est = motor.colheita, pu = motor.uso ? pctUso(motor.uso) : null;
    const nums: [string, string, string][] = [["Eficiência", fmt(s7.haHora, 1), "ha/h"], ["Consumo", fmt(s7.lHa, 1), "l/ha"], ["Por máquina no dia", fmt(s7.haDiaMaquina), "ha"], ["Colheitadeiras", String(s7.maquinas), ""]];
    return (
      <Cartao key={g} className="flex min-h-0 flex-col" style={{ borderTop: `8px solid ${COR_GRUPO[g]}` }}>
        <div className="flex items-start justify-between">
          <div><div className="text-[34px] font-extrabold">{g === "GMS" ? "Frota GMS" : "Terceiros"}</div><div className="max-w-[420px] truncate text-[20px] opacity-70">{g === "GMS" ? "máquinas próprias" : parceiros.map((x) => x.nome).join(" · ") || "parceiros de colheita"}</div></div>
          <div className="text-right"><div className="text-[66px] font-extrabold leading-none tabular-nums" style={{ color: COR_GRUPO[g] }}>{fmt(safra[g].ha)}<span className="ml-2 text-[30px] opacity-80">ha</span></div><div className="mt-1 text-[20px] opacity-75">{total > 0 ? `${fmt((100 * safra[g].ha) / total)}% do colhido na safra` : "na safra"} · hoje {fmt(hoje[g].ha)} ha</div></div>
        </div>
        <div className="mt-5 text-[18px] font-semibold uppercase tracking-wide opacity-60">Últimos 7 dias</div>
        <div className="mt-2 grid grid-cols-4 gap-3">
          {nums.map(([k, v, u]) => <div key={k} className="rounded-2xl px-4 py-3" style={{ background: "rgba(255,255,255,0.07)" }}><div className="whitespace-nowrap text-[17px] opacity-75">{k}</div><div className="text-[38px] font-extrabold leading-tight tabular-nums">{v}<span className="ml-1 text-[18px] font-bold opacity-65">{v === "—" ? "" : u}</span></div></div>)}
        </div>
        <div className="mt-5 flex items-baseline justify-between text-[21px]"><span className="font-semibold opacity-85">Motor ligado: trabalhando</span><span><b className="text-[30px] tabular-nums" style={{ color: g === "GMS" && pu != null ? (pu >= META_UTILIZACAO ? VERDE : LARANJA) : undefined }}>{pu == null ? "—" : `${fmt(pu)}%`}</b>{g === "GMS" && <span className="opacity-70"> · meta {META_UTILIZACAO}%</span>}</span></div>
        <div className="mt-2"><BarraPartes alt={24} partes={est ? ESTADOS_COLHEITA.map((x) => [est[x.chave], x.cor]) : []} /></div>
        <div className="mt-2 flex flex-wrap gap-x-5 text-[17px] opacity-85">{est && totalColheita(est) > 0 ? ESTADOS_COLHEITA.map((x) => <span key={x.chave}><i className="mr-1.5 inline-block size-3 rounded-sm" style={{ background: x.cor }} />{x.nome} <b>{fmt(pctEstado(est, x.chave))}%</b></span>) : <span className="opacity-70">Sem dados de motor no período.</span>}</div>
        <div className="mt-5 text-[18px] font-semibold uppercase tracking-wide opacity-60">Máquinas que mais colheram</div>
        <table className="mt-1 w-full text-[22px]"><tbody>
          {maquinas.filter((m) => m.grupo === g && m.serial).slice(0, semMaq >= 1 ? 6 : 7).map((m) => (
            <tr key={m.serial} className="border-t first:border-0" style={{ borderColor: "rgba(255,255,255,0.1)" }}><td className="py-2 font-bold">{m.maquina}</td><td className="text-[18px] opacity-70">{m.fazendas.map(nomeFaz).join(", ")}</td><td className="text-right font-extrabold tabular-nums">{fmt(m.ha)} ha</td><td className="w-32 text-right text-[19px] tabular-nums opacity-80">{m.haHora == null ? "—" : `${fmt(m.haHora, 1)} ha/h`}</td></tr>
          ))}
          {!maquinas.some((m) => m.grupo === g && m.serial) && <tr><td className="py-2 text-[20px] opacity-60">{r.inicio ? "Sem colheita nos últimos 7 dias." : `A colheita começa${r.previsto ? ` em ${dm(r.previsto)}` : " em breve"}.`}</td></tr>}
        </tbody></table>
      </Cartao>
    );
  };
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-6">{lado("GMS")}{lado("TERCEIROS")}</div>
      {semMaq >= 1 && <p className="text-[19px] opacity-75"><i className="mr-2 inline-block size-3 rounded-sm" style={{ background: COR_GRUPO.SEM_MAQUINA }} />Mais {fmt(semMaq)} ha colhidos sem máquina identificada ({fmt((100 * semMaq) / total)}% da área)</p>}
    </div>
  );
}
