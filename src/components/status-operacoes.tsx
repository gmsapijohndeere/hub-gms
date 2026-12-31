import { BarraFazenda } from "@/components/gms/barra-fazenda";
import { fmtHa } from "@/components/gms/kit";
import { haTexto, nomeOperacao, pctTexto, rotuloAbertos, talhoesTexto, type AndamentoFazenda, type OperacaoGeral } from "@/lib/andamento-dia";
import { COR_OP } from "@/lib/cores-operacao";
import { cn } from "@/lib/utils";

const MAX_ABERTOS = 4;
const feitoRotulo = (atividade: string) => (atividade === "COLHEITA" ? "Colhidos" : "Plantados");

/** Os dois números que importam, grandes e sempre no mesmo lugar: o que já foi feito e o que falta. */
function Numeros({ atividade, feito, falta, grande }: { atividade: string; feito: number; falta: number; grande?: boolean }) {
  const pronto = falta < 0.5;
  const valor = cn("mt-0.5 whitespace-nowrap font-bold tabular-nums tracking-tight leading-none", grande ? "text-[1.75rem] sm:text-3xl" : "text-xl sm:text-2xl");
  const un = <span className={cn("ml-1 font-semibold", grande ? "text-sm" : "text-xs")}>ha</span>;
  return (
    <dl className="grid grid-cols-2 gap-2">
      <div className={cn("rounded-lg bg-[#3E5923] text-[#F1F0E7]", grande ? "px-3 py-2.5" : "px-3 py-2")}>
        <dt className="text-[11px] font-semibold uppercase tracking-wider opacity-80">{feitoRotulo(atividade)}</dt>
        <dd className={valor}>{haTexto(feito)}{un}</dd>
      </div>
      <div className={cn("rounded-lg border-2", grande ? "px-3 py-2" : "px-3 py-1.5", pronto ? "border-[#A0C64B] bg-[#A0C64B]/20 text-[#3E5923]" : "border-[#E1B75A] bg-[#E1B75A]/20 text-[#6D4B16]")}>
        <dt className="text-[11px] font-semibold uppercase tracking-wider opacity-80">{pronto ? "Situação" : "Faltam"}</dt>
        <dd className={valor}>{pronto ? "Concluído" : <>{haTexto(falta)}{un}</>}</dd>
      </div>
    </dl>
  );
}

/** Talhões em andamento, um por linha: nome, quanto já foi e quanto falta. */
function Abertos({ a }: { a: AndamentoFazenda }) {
  if (a.abertos.length === 0) return null;
  return (
    <div className="mt-3">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{rotuloAbertos(a)} agora</div>
      <ul className="mt-1 divide-y rounded-lg border bg-background">
        {a.abertos.slice(0, MAX_ABERTOS).map((t) => (
          <li key={t.talhao} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-4 px-3 py-2">
            <b className="truncate text-sm text-secondary">{t.talhao}</b>
            <b className="text-base tabular-nums">{pctTexto(t.pct)}</b>
            <span className="min-w-[7.5rem] text-right text-sm text-muted-foreground">faltam <b className="text-base tabular-nums text-[#6D4B16]">{haTexto(t.falta)}</b> ha</span>
          </li>
        ))}
      </ul>
      {a.abertos.length > MAX_ABERTOS && <div className="mt-1 text-xs text-muted-foreground">mais {a.abertos.length - MAX_ABERTOS} em andamento</div>}
    </div>
  );
}

/** Plantio e colheita em curso: o total de cada operação e, em cada fazenda, os talhões que estão sendo trabalhados. */
export function StatusOperacoes({ ops, nomeDe, noDia, rotuloDia = "hoje", abrir }: { ops: OperacaoGeral[]; nomeDe: (fazenda: string) => string; /** ha feitos no dia */ noDia: (a: AndamentoFazenda) => number; rotuloDia?: string; abrir?: (fazenda: string) => void }) {
  return (
    <div className={cn("grid items-start gap-3", ops.length > 1 && "lg:grid-cols-2")}>
      {ops.map((o) => { const cor = COR_OP[o.atividade] ?? "#7F7F7F"; return (
        <section key={`${o.atividade}${o.cultura}`} className="overflow-hidden rounded-xl border bg-card shadow-sm">
          <div className="border-t-[6px] p-4" style={{ borderColor: cor }}>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-lg font-bold leading-tight text-secondary">{nomeOperacao(o)}</h3>
                <div className="mt-0.5 text-xs text-muted-foreground">meta {haTexto(o.meta)} ha · {talhoesTexto(o)}</div>
              </div>
              <div className="shrink-0 text-[2.75rem] font-bold leading-none tracking-tight text-secondary tabular-nums">{pctTexto(o.pct)}</div>
            </div>
            <div className="my-3 h-4 overflow-hidden rounded-full bg-[#D9D4C7]"><div className="h-full rounded-full" style={{ width: `${o.pct > 0 ? Math.max(2, Math.min(100, o.pct)) : 0}%`, background: cor }} /></div>
            <Numeros atividade={o.atividade} feito={o.feito} falta={o.falta} grande />
          </div>
          <ul>
            {o.fazendas.map((a) => { const d = noDia(a); return (
              <li key={a.fazenda} className={cn("border-t-4 border-background px-4 py-3", abrir && "cursor-pointer hover:bg-muted/50")} onClick={abrir && (() => abrir(a.fazenda))}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <b className="text-base text-secondary">{nomeDe(a.fazenda)}</b>
                    {d > 0 && <span className="whitespace-nowrap rounded-full bg-[#A0C64B] px-2 py-0.5 text-xs font-bold text-[#222]">+{fmtHa(d)} ha {rotuloDia}</span>}
                  </div>
                  <b className="shrink-0 text-2xl tabular-nums text-secondary">{pctTexto(a.pct)}</b>
                </div>
                <div className="my-2"><BarraFazenda fazenda={a.fazenda} pct={a.pct} alt={20} letra={12} /></div>
                <Numeros atividade={a.atividade} feito={a.feito} falta={a.falta} />
                <Abertos a={a} />
                {a.abertos.length === 0 && <div className="mt-2 text-xs text-muted-foreground">{talhoesTexto(a)}</div>}
              </li>
            ); })}
          </ul>
        </section>
      ); })}
    </div>
  );
}
