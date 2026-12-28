import { DIAS_COLHEITA_SEMANA, colheitadeirasDe } from "@/lib/colheita-prevista";
import type { SemanaFazenda } from "@/lib/painel-tv";
import type { AnalisePrazo } from "@/lib/prazos";
import { Barra, Cartao, FiguraTv, LARANJA, LINHA, OURO, VERDE, VERMELHO, Vazio, dm, fmt, fmtHa, nomeFaz } from "./pecas-tv";

export interface FrotaColheita { total: number; comFalha: number }
/** O que está para acontecer contra a frota que existe para fazer. */
export function SlideSemana({ semana, ate, frota, prazos, plantadeiras, esperandoHa }: { semana: SemanaFazenda[]; ate: string; frota: Map<string, FrotaColheita>; prazos: AnalisePrazo[]; plantadeiras: number; esperandoHa: number }) {
  const cor = (d: number | null) => (d == null ? undefined : d > DIAS_COLHEITA_SEMANA ? VERMELHO : d > DIAS_COLHEITA_SEMANA / 2 ? OURO : VERDE);
  return (
    <div className="grid h-full grid-cols-[1.75fr_1fr] gap-6">
      <Cartao titulo={`Para colher até ${dm(ate)}`} className="min-h-0">
        {!semana.length ? <Vazio>Nenhum talhão com colheita prevista nos próximos 7 dias.</Vazio> : (
          <table className="w-full table-fixed text-[25px]">
            <thead><tr className="text-left text-[18px] uppercase opacity-60"><th className="pb-2 font-semibold" style={{ width: "16%" }}>Fazenda</th><th className="pb-2 font-semibold" style={{ width: "35%" }}>Talhões</th><th className="pb-2 text-right font-semibold" style={{ width: "13%" }}>Área</th><th className="pb-2 pl-7 font-semibold" style={{ width: "20%" }}>Colheitadeiras</th><th className="pb-2 text-right font-semibold" style={{ width: "16%" }}>Dias de colheita</th></tr></thead>
            <tbody>
              {semana.slice(0, 6).map((s) => {
                const f = frota.get(s.fazenda), mostra = s.talhoes.slice(0, 4);
                return (
                  <tr key={s.fazenda} className="h-[118px] border-t" style={LINHA}>
                    <td className="font-extrabold">{nomeFaz(s.fazenda)}</td>
                    <td><div className="flex flex-wrap gap-2 pr-2">{mostra.map((t, i) => <span key={i} className="whitespace-nowrap rounded-lg px-3 py-1 text-[21px]" style={{ background: "rgba(255,255,255,0.09)" }}><b>{t.talhao}</b> <span className="opacity-75">{t.data ? dm(t.data) : "em colheita"}</span></span>)}{s.talhoes.length > 4 && <span className="py-1 text-[21px] opacity-70">+{s.talhoes.length - 4}</span>}</div></td>
                    <td className="text-right font-extrabold tabular-nums">{fmtHa(s.ha)} ha</td>
                    <td className="pl-7"><div className="flex items-center gap-4"><FiguraTv figura="colheitadeira" plataforma="soja" w={92} h={52} /><div className="leading-tight"><b className="text-[30px]">{colheitadeirasDe(s.fazenda)}</b>{f && f.comFalha > 0 && <div className="whitespace-nowrap text-[18px] font-semibold" style={{ color: LARANJA }}>{f.comFalha} com falha</div>}</div></div></td>
                    <td className="text-right text-[36px] font-extrabold tabular-nums" style={{ color: cor(s.dias) }}>{fmt(s.dias, 1)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {semana.length > 0 && <p className="mt-3 text-[19px] opacity-65">Dias de colheita = área ÷ capacidade da frota da fazenda. Numa semana dá para colher cerca de {fmt(DIAS_COLHEITA_SEMANA, 1)} dias.</p>}
      </Cartao>
      <Cartao titulo="Plantio a seguir" className="flex min-h-0 flex-col">
        <div className="mb-5 flex items-center gap-5"><FiguraTv figura="plantadeira" w={128} h={92} /><div className="leading-tight"><div className="text-[30px] font-extrabold">{plantadeiras ? `${plantadeiras} ${plantadeiras === 1 ? "plantadeira plantando" : "plantadeiras plantando"}` : "Nenhuma plantadeira plantando"}</div><div className="mt-1 text-[22px] opacity-75">{esperandoHa > 0 ? `${fmtHa(esperandoHa)} ha colhidos esperando plantio` : "nenhuma área colhida esperando plantio"}</div></div></div>
        <div className="flex flex-1 flex-col gap-8">
          {!prazos.length && <Vazio>Sem plantio pela frente nesta safra.</Vazio>}
          {prazos.map((a) => (
            <div key={a.cultura} className="border-t pt-5" style={LINHA}>
              <div className="flex items-baseline justify-between"><b className="text-[34px]">{a.nome}</b><span className="text-[24px]">prazo <b>{dm(a.prazo)}</b> <span className="opacity-70">{a.diasRestantes >= 0 ? `· ${a.diasRestantes} dias` : "· vencido"}</span></span></div>
              <div className="my-3"><Barra pct={a.pct} alt={16} /></div>
              <div className="flex justify-between text-[23px]"><span><b className="tabular-nums">{fmtHa(a.realizado)}</b> <span className="opacity-75">de {fmtHa(a.meta)} ha</span></span>{a.haPorDiaNecessario && <span><span className="opacity-75">precisa de</span> <b className="tabular-nums" style={{ color: a.ritmoAtual != null && a.ritmoAtual < a.haPorDiaNecessario ? VERMELHO : OURO }}>{fmtHa(a.haPorDiaNecessario)} ha/dia</b></span>}</div>
              {a.ritmoAtual != null && <div className="mt-1 text-right text-[20px] opacity-75">ritmo atual {fmtHa(a.ritmoAtual)} ha/dia</div>}
            </div>
          ))}
        </div>
      </Cartao>
    </div>
  );
}
