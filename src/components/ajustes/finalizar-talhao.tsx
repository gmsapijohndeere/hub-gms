import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, ChevronRight, PencilLine, Search, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusDot, fmt } from "@/components/gms/kit";
import { invalidarAjustes, lancamentoVazio, nomeCultura, textoPt, type LancamentoForm } from "@/lib/ajustes";
import { encerrarPlanejamento, listAndamento, type Andamento } from "@/lib/andamento";

const NOME: Record<string, string> = { PLANTIO: "Plantio", COLHEITA: "Colheita", APLICACAO: "Adubação" };
const oQue = (a: Andamento) => [NOME[a.tipo] ?? a.tipo, nomeCultura(a.cultura), a.tipo === "APLICACAO" ? a.variedade : ""].filter(Boolean).join(" · ");
const minus = (t: string) => t.toLowerCase().replace(/\s+/g, "");

/** Talhão terminado no campo sem todos os dados da máquina: completa a área à mão ou encerra com o que chegou. `aberto` pode trazer o item já escolhido. */
export function FinalizarTalhao({ aberto, safra, fazenda, item = null, busca = "", onFechar, onLancar }: {
  aberto: boolean; safra: string; fazenda: string; item?: Andamento | null; busca?: string; onFechar: () => void; onLancar: (f: LancamentoForm) => void;
}) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="flex max-h-[92dvh] w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-xl sm:max-w-lg" onOpenAutoFocus={(e) => e.preventDefault()}>
        {aberto && <Corpo safra={safra} fazenda={fazenda} inicial={item} buscaInicial={busca} onFechar={onFechar} onLancar={onLancar} />}
      </DialogContent>
    </Dialog>
  );
}

function Corpo({ safra, fazenda, inicial, buscaInicial, onFechar, onLancar }: { safra: string; fazenda: string; inicial: Andamento | null; buscaInicial: string; onFechar: () => void; onLancar: (f: LancamentoForm) => void }) {
  const qc = useQueryClient();
  const [sel, setSel] = useState<Andamento | null>(inicial);
  const [busca, setBusca] = useState(buscaInicial);
  const q = useQuery({ queryKey: ["andamento", safra], queryFn: () => listAndamento(safra) });
  const m = useMutation({
    mutationFn: (v: { a: Andamento; concluir: boolean }) => encerrarPlanejamento(v.a.id, v.concluir),
    onSuccess: (_d, v) => { toast.success(v.concluir ? `${v.a.talhao} finalizado: ${oQue(v.a)}.` : `${v.a.talhao} reaberto.`); invalidarAjustes(qc); onFechar(); },
  });
  const lista = useMemo(() => {
    const b = minus(busca);
    return (q.data ?? [])
      .filter((a) => (!fazenda || a.fazenda === fazenda || b !== "") && a.situacao !== "CONCLUIDO" && (b ? minus(`${a.talhao} ${oQue(a)}`).includes(b) : a.situacao === "EM_ANDAMENTO"))
      .sort((x, y) => Number(y.situacao === "EM_ANDAMENTO") - Number(x.situacao === "EM_ANDAMENTO") || y.ultimoDia.localeCompare(x.ultimoDia) || (y.pct ?? 0) - (x.pct ?? 0));
  }, [q.data, busca, fazenda]);

  if (!sel) return (
    <>
      <DialogHeader className="pr-6 text-left">
        <DialogTitle className="text-secondary">Finalizar talhão</DialogTitle>
        <DialogDescription>Para o que terminou no campo e ficou aberto no VAR por falta de dado da máquina. Escolha o talhão.</DialogDescription>
      </DialogHeader>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar: VS 01, colheita…" aria-label="Buscar talhão" className="h-10 w-full rounded-md border bg-card pl-9 pr-3 text-base outline-none focus:ring-2 focus:ring-ring md:text-sm" />
      </div>
      <div className="-mx-1 min-h-0 flex-1 space-y-2 overflow-y-auto px-1 pb-1">
        {q.isLoading && <p className="py-4 text-sm text-muted-foreground">Carregando…</p>}
        {q.error && <p className="py-4 text-sm text-destructive">Não foi possível carregar: {(q.error as Error).message}</p>}
        {q.data && lista.length === 0 && <p className="py-4 text-sm text-muted-foreground">{busca ? "Nada em aberto com essa busca." : "Nenhum talhão em andamento."}</p>}
        {lista.slice(0, 60).map((a) => (
          <button key={a.id} type="button" onClick={() => setSel(a)} className="flex w-full items-center gap-3 rounded-lg border bg-card p-3 text-left hover:bg-muted">
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline gap-x-2"><b className="text-secondary">{a.talhao}</b><span className="text-sm">{oQue(a)}</span></span>
              <span className="block text-xs text-muted-foreground">{fmt(a.realizado)} de {fmt(a.meta)} ha · {a.situacao === "ENCERRADO_MANUAL" ? "já encerrado" : `faltam ${fmt(a.restante)} ha`}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </button>
        ))}
      </div>
    </>
  );

  const opcao = "flex w-full items-start gap-3 rounded-lg border bg-card p-3.5 text-left hover:bg-muted disabled:opacity-50";
  return (
    <>
      <DialogHeader className="pr-6 text-left">
        <DialogTitle className="text-secondary">Finalizar {sel.talhao}</DialogTitle>
        <DialogDescription>{oQue(sel)}</DialogDescription>
      </DialogHeader>
      <div className="flex items-center justify-between rounded-lg border bg-card p-3 text-sm"><span><b>{fmt(sel.realizado)}</b> de {fmt(sel.meta)} ha{sel.pct != null ? ` (${fmt(sel.pct)}%)` : ""}</span><StatusDot situacao={sel.situacao} /></div>
      {sel.encerradoManual ? (
        <button type="button" className={opcao} disabled={m.isPending} onClick={() => m.mutate({ a: sel, concluir: false })}><Undo2 className="mt-0.5 size-5 shrink-0 text-secondary" /><span><b className="block">Reabrir</b><span className="text-sm text-muted-foreground">O talhão volta a contar como em andamento.</span></span></button>
      ) : (
        <div className="space-y-2">
          {sel.restante > 0 && (
            <button type="button" className={opcao} disabled={m.isPending} onClick={() => {
              onLancar(lancamentoVazio({ dia: sel.ultimoDia, fazenda: sel.fazenda, talhao: sel.talhao, atividade: sel.tipo === "APLICACAO" ? "FERTILIZANTE" : sel.tipo, cultura: sel.tipo === "APLICACAO" ? "" : sel.cultura, ha: textoPt(sel.restante), observacao: "Área sem dado da máquina" }));
              onFechar();
            }}>
              <PencilLine className="mt-0.5 size-5 shrink-0 text-secondary" />
              <span><b className="block">Completar os {fmt(sel.restante)} ha que faltam</b><span className="text-sm text-muted-foreground">O talhão fecha em 100%. Abre o lançamento já preenchido: confira o dia e salve.</span></span>
            </button>
          )}
          <button type="button" className={opcao} disabled={m.isPending} onClick={() => m.mutate({ a: sel, concluir: true })}>
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-secondary" />
            <span><b className="block">{m.isPending ? "Salvando…" : `Encerrar com ${fmt(sel.realizado)} ha`}</b><span className="text-sm text-muted-foreground">Fica como finalizado, sem aumentar a área feita. Dá para reabrir depois.</span></span>
          </button>
        </div>
      )}
      {m.error && <p className="text-sm font-medium text-destructive">Não foi possível salvar: {(m.error as Error).message}</p>}
      <button type="button" className="inline-flex min-h-10 items-center gap-1.5 self-start text-sm text-muted-foreground underline underline-offset-2" onClick={() => setSel(null)}><ArrowLeft className="size-4" />Escolher outro talhão</button>
    </>
  );
}
