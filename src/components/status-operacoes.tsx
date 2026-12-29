import { BarraFazenda } from "@/components/gms/barra-fazenda";
import { fmtHa } from "@/components/gms/kit";
import { abertosTexto, faltaTexto, feitoTexto, nomeOperacao, pctTexto, rotuloAbertos, talhoesTexto, type AndamentoFazenda, type OperacaoGeral } from "@/lib/andamento-dia";
import { COR_OP } from "@/lib/cores-operacao";
import { cn } from "@/lib/utils";

const Barra = ({ pct, cor, alt }: { pct: number; cor: string; alt: string }) => <div className={cn("overflow-hidden rounded-full bg-muted", alt)}><div className="h-full rounded-full" style={{ width: `${Math.max(1, Math.min(100, pct))}%`, background: cor }} /></div>;

/** Plantio e colheita em curso: a porcentagem geral da operação e, em cada fazenda, o talhão que está sendo trabalhado. */
export function StatusOperacoes({ ops, nomeDe, noDia, rotuloDia = "hoje", abrir }: { ops: OperacaoGeral[]; nomeDe: (fazenda: string) => string; /** ha feitos no dia */ noDia: (a: AndamentoFazenda) => number; rotuloDia?: string; abrir?: (fazenda: string) => void }) {
  return (
    <div className={cn("grid gap-3", ops.length > 1 && "lg:grid-cols-2")}>
      {ops.map((o) => { const cor = COR_OP[o.atividade] ?? "#7F7F7F"; return (
        <section key={`${o.atividade}${o.cultura}`} className="relative overflow-hidden rounded-xl border bg-card pl-1.5 shadow-sm">
          <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: cor }} />
          <div className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><h3 className="text-base font-semibold text-secondary">{nomeOperacao(o)}</h3><div className="mt-0.5 text-xs text-muted-foreground">{feitoTexto(o)} · {talhoesTexto(o)}</div></div>
              <div className="shrink-0 text-right"><div className="text-3xl font-bold leading-none tracking-tight text-secondary">{pctTexto(o.pct)}</div><b className="mt-1 block text-sm" style={{ color: o.falta < 0.5 ? "#3E5923" : "#8A5A00" }}>{faltaTexto(o)}</b></div>
            </div>
            <div className="mt-3"><Barra pct={o.pct} cor={cor} alt="h-3" /></div>
          </div>
          <ul className="border-t">
            {o.fazendas.map((a) => { const d = noDia(a); return (
              <li key={a.fazenda} className={cn("border-t px-4 py-3 first:border-0", abrir && "cursor-pointer hover:bg-muted/50")} onClick={abrir && (() => abrir(a.fazenda))}>
                <div className="flex items-baseline justify-between gap-3"><b className="text-secondary">{nomeDe(a.fazenda)}</b><span className="shrink-0 text-sm"><b className="tabular-nums">{pctTexto(a.pct)}</b><span className="text-muted-foreground"> · {faltaTexto(a).toLowerCase()}</span></span></div>
                <div className="mt-1.5"><BarraFazenda fazenda={a.fazenda} pct={a.pct} /></div>
                <div className="mt-1.5 text-sm">{a.abertos.length > 0 ? <><span className="text-muted-foreground">{rotuloAbertos(a)}: </span><b>{abertosTexto(a)}</b></> : <span className="text-muted-foreground">{talhoesTexto(a)}</span>}{d > 0 && <span className="text-muted-foreground"> · {rotuloDia} {fmtHa(d)} ha</span>}</div>
              </li>
            ); })}
          </ul>
        </section>
      ); })}
    </div>
  );
}
