import type { GeoTalhao } from "@/lib/adubacao";
import { COR_OP_ESCURO } from "@/lib/cores-operacao";
import { META_UTILIZACAO } from "@/lib/frota";
import { svgTalhao } from "@/lib/icones-relatorio";
import type { OperacaoHoje } from "@/lib/operacoes-hoje";
import { nomeMaquina, type Frente } from "@/lib/painel-tv";
import { Barra, FiguraTv, LARANJA, LINHA, VERDE, VERMELHO, Vazio, fmt, fmtHa } from "./pecas-tv";

export const FRENTES_POR_QUADRO = 6;
/** "2 h", "45 min": tempo de trabalho que falta com as máquinas que estão no talhão. */
const tempo = (h: number) => (h < 1 ? `${Math.max(5, Math.round((h * 60) / 5) * 5)} min` : `${fmt(h)} h`);

/** O que está rodando: total de cada operação e, por talhão, as máquinas, o rendimento e quanto falta. */
export function SlideOperacoes({ operacoes, frentes, geo, rotulo, vazio }: { operacoes: OperacaoHoje[]; frentes: Frente[]; geo: GeoTalhao[]; rotulo: string; vazio: string }) {
  return (
    <div className="flex h-full flex-col gap-6">
      {operacoes.length > 0 && (
        <div className="grid gap-5" style={{ gridTemplateColumns: `repeat(${Math.min(5, operacoes.length)}, minmax(0, 1fr))` }}>
          {operacoes.slice(0, 5).map((o) => (
            <div key={o.chave} className="rounded-[20px] px-6 py-4" style={{ background: "rgba(255,255,255,0.065)", borderLeft: `10px solid ${COR_OP_ESCURO[o.atividade] ?? "#9aa"}` }}>
              <div className="truncate text-[25px] font-bold">{o.nome}</div>
              <div className="mt-1 text-[60px] font-extrabold leading-none tabular-nums">{fmtHa(o.ha)}<span className="ml-2 text-[28px] font-bold opacity-65">ha {rotulo}</span></div>
              <div className="mt-2 truncate text-[21px] opacity-75">{o.maquinas} {o.maquinas === 1 ? "máquina" : "máquinas"}{o.haPorHora ? ` · ${fmt(o.haPorHora, 1)} ha/h cada` : ""}{o.media ? ` · média ${fmtHa(o.media)} ha/dia` : ""}</div>
            </div>
          ))}
        </div>
      )}
      <section className="min-h-0 flex-1 rounded-[22px] px-7 py-5" style={{ background: "rgba(255,255,255,0.065)" }}>
        {frentes.length === 0 ? <Vazio>{vazio}</Vazio> : (
          <table className="w-full table-fixed text-[24px]">
            <thead><tr className="text-left text-[19px] uppercase opacity-60"><th className="pb-2 font-semibold" style={{ width: "24%" }}>Talhão e operação</th><th className="pb-2 font-semibold" style={{ width: "39%" }}>Máquinas</th><th className="pb-2 text-right font-semibold" style={{ width: "10%" }}>Área {rotulo}</th><th className="pb-2 pl-8 font-semibold" style={{ width: "27%" }}>Quanto falta</th></tr></thead>
            <tbody>
              {frentes.map((f) => (
                <tr key={f.chave} className="border-t" style={{ ...LINHA, height: frentes.length <= 5 ? 108 : undefined }}>
                  <td className="py-2.5 pr-4">
                    <div className="flex items-center gap-4">
                      <span className="grid h-[56px] w-[72px] shrink-0 place-items-center" dangerouslySetInnerHTML={{ __html: svgTalhao(geo, f.fazenda, f.talhao, f.atividade, 72, 56) || `<i style="width:14px;height:56px;border-radius:6px;background:${COR_OP_ESCURO[f.atividade] ?? "#9aa"}"></i>` }} />
                      <div className="min-w-0"><div className="text-[30px] font-extrabold leading-tight">{f.talhao || "Sem talhão"}</div><div className="truncate text-[20px]" style={{ color: COR_OP_ESCURO[f.atividade] }}>{f.nome}</div></div>
                    </div>
                  </td>
                  <td className="py-2.5 pr-4"><Maquinas f={f} /></td>
                  <td className="py-2.5 text-right text-[30px] font-extrabold tabular-nums">{fmtHa(f.ha)}<span className="ml-1 text-[19px] font-bold opacity-65">ha</span></td>
                  <td className="py-2.5 pl-8">
                    {f.pct == null ? <span className="opacity-50">—</span> : f.pct >= 100 ? <b style={{ color: VERDE }}>Concluído</b> : (
                      <>
                        <div className="mb-1.5 flex items-baseline justify-between"><span><b className="tabular-nums">{fmtHa(f.falta ?? 0)} ha</b>{f.horas ? <span className="opacity-75"> · {tempo(f.horas)}</span> : null}</span><span className="text-[21px] tabular-nums opacity-75">{fmt(f.pct)}% feito</span></div>
                        <Barra pct={f.pct} alt={14} cor={COR_OP_ESCURO[f.atividade] ?? VERDE} />
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

/** Até três máquinas com o rendimento e o uso do motor; com mais que isso, o resto vira um número. */
function Maquinas({ f }: { f: Frente }) {
  const l = f.maquinas.slice(0, 3), resto = f.maquinas.length - l.length;
  const plataforma = f.atividade === "COLHEITA" ? (/milho/.test(f.nome) ? "milho" as const : "soja" as const) : null;
  return (
    <div className={`flex items-center ${f.maquinas.length > 2 ? "gap-3" : "gap-6"}`}>
      {l.map((m) => (
        <div key={m.nome} className={`flex min-w-0 items-center ${f.maquinas.length > 2 ? "gap-2" : "gap-3"}`}>
          <FiguraTv figura={m.figura} plataforma={plataforma} w={f.maquinas.length > 2 ? 64 : 96} h={f.maquinas.length > 2 ? 46 : 56} />
          <div className="min-w-0 whitespace-nowrap leading-tight">
            <div className="flex items-center gap-2 text-[23px] font-bold">{m.risco?.graves ? <i className="size-3.5 shrink-0 rounded-full" style={{ background: VERMELHO }} /> : null}<span className="max-w-[150px] truncate">{f.maquinas.length > 2 ? nomeMaquina(m.nome).replace(/^((?:CL|TC) ?\d+) TC ?\d+$/, "$1") : nomeMaquina(m.nome)}</span></div>
            <div className="text-[19px] tabular-nums opacity-85">{m.haHora ? `${fmt(m.haHora, 1)} ha/h` : `${fmtHa(m.ha)} ha`}{m.usoPct != null && <b style={{ color: m.usoPct >= META_UTILIZACAO ? VERDE : LARANJA }}> · {fmt(m.usoPct)}%</b>}</div>
          </div>
        </div>
      ))}
      {resto > 0 && <span className="whitespace-nowrap text-[22px] font-bold opacity-75">+{resto}</span>}
    </div>
  );
}

/** Legenda curta, no rodapé do painel. */
export const LegendaOperacoes = () => <span>% ao lado da máquina: motor ligado trabalhando (meta {META_UTILIZACAO}%) · <i className="inline-block size-3 rounded-full" style={{ background: VERMELHO }} /> alerta grave</span>;
