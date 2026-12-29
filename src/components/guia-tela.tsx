import { useState } from "react";
import { ChevronDown, CircleHelp, Lightbulb, X } from "lucide-react";
import { useRouterState } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { guiaDaTela, type Guia } from "@/lib/guias";
import { useLido } from "@/lib/lido";

/** Guia da tela aberta: aparece sozinho no primeiro acesso e volta pelo botão "Como usar". */
export function useGuiaTela() {
  const { user } = useAuth();
  const caminho = useRouterState({ select: (r) => r.location.pathname });
  const lido = useLido(user?.email ?? "");
  const guia = user ? guiaDaTela(caminho, { daFazenda: user.fazendas != null, edita: user.role !== "leitor" }) : undefined;
  const [pedido, setPedido] = useState(false);
  const novo = !!guia && !lido.viuGuia(guia.tela);
  const fechar = () => { setPedido(false); if (guia && novo) lido.marcarGuia(guia.tela); };
  return { guia, aberto: !!guia && (novo || pedido), novo, abrir: () => setPedido(true), fechar, desligar: () => { setPedido(false); lido.desligarGuias(); } };
}

export function BotaoGuia({ aberto, onClick }: { aberto: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={aberto} className="no-print inline-flex min-h-9 items-center gap-1 rounded-full border bg-card px-2.5 text-xs font-medium text-secondary hover:bg-muted md:min-h-7">
      <CircleHelp className="size-3.5" />Como usar
    </button>
  );
}

export function CartaoGuia({ guia, novo, onFechar, onDesligar }: { guia: Guia; novo: boolean; onFechar: () => void; onDesligar: () => void }) {
  // no celular o passo a passo começa recolhido, para a tela não sumir embaixo do guia
  const [detalhe, setDetalhe] = useState(() => !novo || (typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches));
  return (
    <section aria-label={`Como usar: ${guia.nome}`} className="no-print relative mb-5 overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="relative overflow-hidden bg-secondary px-4 py-3 pr-12 text-secondary-foreground">
        <svg className="pointer-events-none absolute inset-y-0 right-0 h-full w-24 opacity-25 sm:w-64" viewBox="0 0 256 80" preserveAspectRatio="xMaxYMid slice" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <circle cx="128" cy="40" r="30" /><circle cx="128" cy="40" r="2" fill="currentColor" /><path d="M128 0v80M256 8h-56v64h56M256 24h-24v32h24M200 26a18 18 0 0 0 0 28" />
        </svg>
        <div className="relative flex items-center gap-3">
          <img src="/var-agronomo-rosto.webp" alt="" className="size-12 shrink-0 rounded-full border-2 border-primary" />
          <div className="min-w-0"><p className="text-[11px] font-semibold uppercase tracking-wider text-primary">Cabine do VAR</p><h2 className="text-base font-bold leading-snug">{guia.lance}</h2></div>
        </div>
      </div>
      <button type="button" onClick={onFechar} aria-label="Fechar o guia" className="absolute right-1.5 top-1.5 grid size-10 place-items-center rounded-full text-secondary-foreground hover:bg-white/15"><X className="size-5" /></button>
      <div className="p-4">
        <p className="max-w-3xl text-sm">{guia.fala}</p>
        {detalhe && (
          <>
            <ul className="mt-3 grid gap-x-8 gap-y-2.5 sm:grid-cols-2">
              {guia.itens.map((i) => <li key={i.nome} className="border-l-2 border-primary pl-3 text-sm"><b className="block text-secondary">{i.nome}</b><span className="text-muted-foreground">{i.texto}</span></li>)}
            </ul>
            <p className="mt-3 flex max-w-3xl items-start gap-2 rounded-lg bg-accent/20 px-3 py-2 text-sm"><Lightbulb className="mt-0.5 size-4 shrink-0 text-secondary" /><span><b>Dica do VAR:</b> {guia.dica}</span></p>
          </>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" onClick={onFechar} className="h-10 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90">Entendi, segue o jogo</button>
          {!detalhe && <button type="button" onClick={() => setDetalhe(true)} className="inline-flex h-10 items-center gap-1 rounded-md border px-3 text-sm font-medium text-secondary hover:bg-muted">Como navegar<ChevronDown className="size-4" /></button>}
          {novo && <button type="button" onClick={onDesligar} className="ml-auto min-h-10 text-xs text-muted-foreground underline underline-offset-2">Não mostrar guias</button>}
        </div>
      </div>
    </section>
  );
}
