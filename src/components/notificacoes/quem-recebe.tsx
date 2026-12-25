import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Smartphone } from "lucide-react";
import { nomeFazenda } from "@/lib/filtros";
import { listPessoasNotificadas, salvarPreferencias, type PessoaNotificada } from "@/lib/notificacoes";
import { cn } from "@/lib/utils";
import { TIPOS } from "./aparelho";

const CURTO = { graves: "Alertas", andamento: "Andamento", resumo: "Relatório" } as const;

/** Só para o administrador: quem já ligou o celular e o que cada um recebe. */
export function QuemRecebe() {
  const [aberto, setAberto] = useState(false);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["notif-equipe"], queryFn: listPessoasNotificadas, enabled: aberto, retry: false });
  const salva = useMutation({
    mutationFn: (p: PessoaNotificada) => salvarPreferencias({ resumo: p.resumo, graves: p.graves, andamento: p.andamento, fazendas: p.fazendas }, p.email),
    onSettled: () => qc.invalidateQueries({ queryKey: ["notif-equipe"] }),
  });
  return (
    <section className="mt-6 rounded-xl border bg-card shadow-sm">
      <button onClick={() => setAberto((v) => !v)} aria-expanded={aberto} className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold text-secondary">Quem recebe no celular<ChevronDown className={cn("size-4 transition-transform", aberto && "rotate-180")} /></button>
      {aberto && (
        <div className="divide-y border-t">
          {q.isLoading && <p className="p-4 text-sm text-muted-foreground">Carregando…</p>}
          {q.error && <p className="p-4 text-sm text-destructive">Lista indisponível agora.</p>}
          {salva.error && <p className="p-4 text-sm text-destructive">{(salva.error as Error).message}</p>}
          {(q.data ?? []).map((p) => (
            <div key={p.email} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4 text-sm">
              <div className="min-w-0 flex-1 basis-48">
                <div className="truncate font-medium">{p.nome || p.email}</div>
                <div className="truncate text-xs text-muted-foreground">{p.acesso ? p.acesso.map(nomeFazenda).join(", ") : "Todas as fazendas"}</div>
              </div>
              <span className={cn("inline-flex items-center gap-1.5 text-xs", p.aparelhos ? "font-semibold text-secondary" : "text-muted-foreground")}><Smartphone className="size-3.5" />{p.aparelhos ? `${p.aparelhos} ${p.aparelhos === 1 ? "aparelho" : "aparelhos"}` : "Ainda não ligou"}</span>
              <div className="flex w-full gap-1.5 sm:w-auto">
                {TIPOS.map((t) => <button key={t.id} aria-pressed={p[t.id]} disabled={salva.isPending} onClick={() => salva.mutate({ ...p, [t.id]: !p[t.id] })} className={cn("h-9 flex-1 rounded-full border px-3 text-xs font-medium disabled:opacity-60", p[t.id] ? "border-secondary bg-secondary text-secondary-foreground" : "bg-background")}>{CURTO[t.id]}</button>)}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
