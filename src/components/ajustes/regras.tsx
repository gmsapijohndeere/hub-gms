import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { alcanceRegra, desfazerRegra, haPt, invalidarAjustes, listRegras, type RegraPeriodo } from "@/lib/ajustes";
import { useIsMobile } from "@/hooks/use-mobile";
import { FAZENDAS } from "@/lib/filtros";
import { cn } from "@/lib/utils";
import { BotaoConfirma, brDia, quandoPt, quemPt } from "./comum";

const nomeFaz = (c: string) => FAZENDAS.find((x) => x.codigo === c)?.nome ?? c;
const periodo = (r: RegraPeriodo) => (r.ini === r.fim ? brDia(r.ini) : `${brDia(r.ini)} a ${brDia(r.fim)}`);

/** Períodos que não contam. As regras valem também para dados que chegarem depois, por isso ficam sempre à vista. */
export function RegrasPeriodo({ podeEditar }: { podeEditar: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["ajustes-regras"], queryFn: listRegras, staleTime: 60_000, retry: false });
  const celular = useIsMobile();
  const [escolha, setEscolha] = useState<boolean | null>(null);
  const aberto = escolha ?? !celular; // no celular começa resumido, para a lista ficar perto
  const [verAntigas, setVerAntigas] = useState(false);
  const desfazer = useMutation({ mutationFn: desfazerRegra, onSuccess: () => { toast.success("Regra desfeita. Os dados do período voltaram a contar."); invalidarAjustes(qc); } });
  const vigentes = (q.data ?? []).filter((r) => !r.desfeitoEm), antigas = (q.data ?? []).filter((r) => r.desfeitoEm);

  if (q.isLoading) return null;
  if (q.error) return <p className="text-sm text-destructive">Não foi possível carregar as regras: {(q.error as Error).message}</p>;
  if (!vigentes.length && !antigas.length) return null;
  return (
    <section className="rounded-xl border bg-card shadow-sm">
      <button type="button" aria-expanded={aberto} onClick={() => setEscolha(!aberto)} className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2.5 text-left">
        <span className="min-w-0"><span className="block text-sm font-semibold text-secondary">Períodos fora da conta{vigentes.length ? ` (${vigentes.length})` : ""}</span>
          {!aberto && vigentes[0] && <span className="block truncate text-xs text-muted-foreground">{periodo(vigentes[0])} · {alcanceRegra(vigentes[0], nomeFaz)}{vigentes.length > 1 ? ` e mais ${vigentes.length - 1}` : ""}</span>}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberto && "rotate-180")} />
      </button>
      {aberto && <div className="border-t px-4 py-3">
      {vigentes.length === 0 && <p className="text-sm text-muted-foreground">Nenhum período fora da conta no momento.</p>}
      <ul className="divide-y">
        {vigentes.map((r) => (
          <li key={r.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-secondary">{periodo(r)}</div>
              <div className="text-sm">{alcanceRegra(r, nomeFaz)}{r.incluiMotor && <span className="text-muted-foreground"> · com as horas de motor</span>}</div>
              <div className="text-xs text-muted-foreground">{r.motivo}{r.observacao ? ` · ${r.observacao}` : ""}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">{r.linhas > 0 ? `${haPt(r.ha)} ha em ${r.linhas} ${r.linhas === 1 ? "linha" : "linhas"} fora da conta` : "nenhum dado nesse período até agora"} · {quemPt(r.criadoPor)}, {quandoPt(r.criadoEm)}</div>
            </div>
            {podeEditar && <BotaoConfirma confirmar="Toque de novo para desfazer" disabled={desfazer.isPending} onConfirmar={() => desfazer.mutate(r.id)} className="self-start sm:self-center"><Undo2 className="size-3.5" />Desfazer</BotaoConfirma>}
          </li>
        ))}
      </ul>
      {desfazer.error && <p className="mt-2 text-sm font-medium text-destructive">Não foi possível desfazer: {(desfazer.error as Error).message}</p>}
      {antigas.length > 0 && (
        <div className="mt-3 border-t pt-2">
          <button type="button" aria-expanded={verAntigas} onClick={() => setVerAntigas((v) => !v)} className="inline-flex min-h-10 items-center gap-1 text-xs text-muted-foreground hover:text-foreground md:min-h-8">
            <ChevronDown className={cn("size-3.5 transition-transform", verAntigas && "rotate-180")} />{antigas.length} {antigas.length === 1 ? "regra desfeita" : "regras desfeitas"}
          </button>
          {verAntigas && <ul className="space-y-1.5 pb-1 text-xs text-muted-foreground">{antigas.map((r) => <li key={r.id}>{periodo(r)} · {alcanceRegra(r, nomeFaz)} · {r.motivo} · desfeita por {quemPt(r.desfeitoPor)} em {quandoPt(r.desfeitoEm)}</li>)}</ul>}
        </div>
      )}
      </div>}
    </section>
  );
}
