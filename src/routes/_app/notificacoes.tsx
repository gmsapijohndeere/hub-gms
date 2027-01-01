import { createFileRoute, useRouter } from "@tanstack/react-router";
import { pedirPdfDiario } from "@/lib/pdf-pedido";
import { pedirAlerta } from "@/lib/alerta-aviso";
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BellRing, CheckCheck, ChevronRight, ClipboardList, ListChecks, Siren } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { CartaoAparelho } from "@/components/notificacoes/aparelho";
import { QuemRecebe } from "@/components/notificacoes/quem-recebe";
import { useAuth } from "@/hooks/use-auth";
import { nomeFazenda, useFiltros } from "@/lib/filtros";
import { lerNotificacoes, montarCentral, useNotificacoes, type LinhaCentral, type Notificacao, type TipoNotificacao } from "@/lib/notificacoes";
import { hojeCuiaba, somarDias } from "@/lib/resumo-dia";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/notificacoes")({
  head: () => ({ meta: [{ title: "Notificações — VAR GMS" }, { name: "description", content: "Alertas, andamento e resumo diário das fazendas." }] }),
  component: Notificacoes,
});

const VISUAL: Record<TipoNotificacao, { icone: typeof BellRing; fundo: string; cor: string }> = {
  GRAVE: { icone: Siren, fundo: "#C23B22", cor: "#FFFFFF" }, ANDAMENTO: { icone: ListChecks, fundo: "#E1B75A", cor: "#251C10" },
  RESUMO: { icone: ClipboardList, fundo: "#3E5923", cor: "#F1F0E7" }, TESTE: { icone: BellRing, fundo: "#A0C64B", cor: "#222222" },
};
const FILTROS: { id: "" | TipoNotificacao; nome: string }[] = [{ id: "", nome: "Todas" }, { id: "GRAVE", nome: "Alertas vermelhos" }, { id: "ANDAMENTO", nome: "Andamento" }, { id: "RESUMO", nome: "Relatório diário" }];
const titulo = (dia: string) => {
  const hoje = hojeCuiaba();
  if (dia === hoje) return "Hoje";
  if (dia === somarDias(hoje, -1)) return "Ontem";
  const t = new Date(`${dia}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "UTC" });
  return t[0]!.toUpperCase() + t.slice(1);
};

function Notificacoes() {
  const { user } = useAuth();
  const f = useFiltros();
  const qc = useQueryClient();
  const router = useRouter();
  const q = useNotificacoes();
  const [tipo, setTipo] = useState<"" | TipoNotificacao>("");
  const dias = useMemo(() => montarCentral((q.data ?? []).filter((n) => (!tipo || n.tipo === tipo) && (!f.fazenda || !n.fazenda || n.fazenda === f.fazenda))), [q.data, tipo, f.fazenda]);
  const naoLidas = (q.data ?? []).filter((n) => !n.lida).length;

  const ler = useMutation({
    mutationFn: lerNotificacoes,
    onMutate: (ids) => { qc.setQueryData<Notificacao[]>(["notificacoes"], (a) => a?.map((n) => (!ids || ids.includes(n.id) ? { ...n, lida: true } : n))); },
    onSettled: () => { void qc.invalidateQueries({ queryKey: ["pulso"] }); },
  });
  const abrir = (l: LinhaCentral) => { if (!l.lida) ler.mutate(l.ids); if (l.tipo === "RESUMO") pedirPdfDiario(); if (l.tipo === "GRAVE") pedirAlerta(l.ids); if (l.url !== "/notificacoes") router.history.push(l.url); };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Notificações">
        {naoLidas > 0 && <button onClick={() => ler.mutate(null)} className="inline-flex h-10 items-center gap-2 rounded-md border bg-card px-3 text-sm font-medium"><CheckCheck className="size-4" />Marcar todas como lidas</button>}
      </PageHeader>

      <CartaoAparelho />

      <div className="no-print -mx-4 mb-3 flex gap-1.5 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
        {FILTROS.map((x) => <button key={x.id} aria-pressed={tipo === x.id} onClick={() => setTipo(x.id)} className={cn("h-9 shrink-0 rounded-full border px-3.5 text-xs font-medium", tipo === x.id ? "border-secondary bg-secondary text-secondary-foreground" : "bg-card")}>{x.nome}</button>)}
      </div>

      {q.isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p>
        : q.error ? <p className="text-sm text-destructive">Notificações indisponíveis agora. O VAR tenta de novo sozinho.</p>
        : dias.length === 0 ? <div className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground"><img src="/var-agronomo-cabine.webp" alt="" className="mx-auto mb-3 h-40" />Nenhuma notificação nos últimos 30 dias{f.fazenda ? ` em ${nomeFazenda(f.fazenda)}` : ""}.</div>
        : dias.map((d) => (
          <section key={d.dia} className="mb-5">
            <h2 className="mb-2 text-sm font-semibold text-secondary">{titulo(d.dia)}</h2>
            <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
              {d.linhas.map((l) => { const v = VISUAL[l.tipo]; return (
                <li key={l.chave}>
                  <button onClick={() => abrir(l)} className={cn("flex w-full items-start gap-3 p-4 text-left hover:bg-muted/50", !l.lida && "bg-primary/10")}>
                    <span className="relative grid size-10 shrink-0 place-items-center rounded-full" style={{ background: v.fundo, color: v.cor }}><v.icone className="size-5" />{!l.lida && <span className="absolute -right-0.5 -top-0.5 size-3 rounded-full bg-[#C23B22] ring-2 ring-card" aria-label="não lida" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3"><span className={cn("text-sm", l.lida ? "font-medium" : "font-bold")}>{l.titulo}</span><span className="shrink-0 text-xs tabular-nums text-muted-foreground">{new Date(l.quando).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Cuiaba" })}</span></span>
                      {l.corpo && <span className="mt-0.5 block text-sm text-muted-foreground">{l.corpo}</span>}
                      {l.fazendas.length > 0 && l.tipo !== "RESUMO" && <span className="mt-1.5 inline-block rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{l.fazendas.map(nomeFazenda).join(", ")}</span>}
                    </span>
                    {l.url !== "/notificacoes" && <ChevronRight className="mt-2.5 size-4 shrink-0 text-muted-foreground" />}
                  </button>
                </li>); })}
            </ul>
          </section>
        ))}

      {user?.role === "admin" && <QuemRecebe />}
    </div>
  );
}
