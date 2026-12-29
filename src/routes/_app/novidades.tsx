import { useEffect, useMemo, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { useAuth } from "@/hooks/use-auth";
import { guiasPara } from "@/lib/guias";
import { useLido } from "@/lib/lido";
import { cn } from "@/lib/utils";
import { VERSAO_ATUAL, versoesPara, type TipoMudanca } from "@/lib/versoes";

export const Route = createFileRoute("/_app/novidades")({
  head: () => ({ meta: [{ title: "Novidades — VAR GMS" }, { name: "description", content: "Versões do VAR e o que mudou em cada uma." }] }),
  component: Novidades,
});

const TIPO: Record<TipoMudanca, { nome: string; plural: string; fundo: string; cor: string }> = {
  novo: { nome: "Novo", plural: "Novos", fundo: "#A0C64B", cor: "#222222" }, melhoria: { nome: "Melhoria", plural: "Melhorias", fundo: "#E1B75A", cor: "#251C10" }, correcao: { nome: "Correção", plural: "Correções", fundo: "#6D4B16", cor: "#F1F0E7" },
};
const PRIMEIRAS = 4;
const br = (d: string) => d.split("-").reverse().join("/");

function Novidades() {
  const { user } = useAuth();
  const daFazenda = user?.fazendas != null;
  const lido = useLido(user?.email ?? "");
  const [tipo, setTipo] = useState<TipoMudanca | "">("");
  const [todas, setTodas] = useState(false);
  const { marcarVersao } = lido;
  useEffect(() => { if (user) marcarVersao(); }, [user, marcarVersao]);
  const versoes = useMemo(() => versoesPara(daFazenda).map((v) => ({ ...v, itens: v.itens.filter((i) => !tipo || i.tipo === tipo) })).filter((v) => v.itens.length > 0), [daFazenda, tipo]);
  const guias = useMemo(() => guiasPara({ daFazenda, edita: user?.role !== "leitor" }).filter((g) => g.tela !== "/usuarios" || user?.role === "admin").filter((g) => g.tela !== "/sistema" || user?.role !== "leitor"), [daFazenda, user?.role]);
  const mostrar = todas || tipo ? versoes : versoes.slice(0, PRIMEIRAS);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Novidades" description="O que mudou no VAR, lance a lance" />

      <section className="mb-5 flex items-center gap-4 overflow-hidden rounded-xl bg-secondary p-4 text-secondary-foreground sm:gap-6 sm:px-6">
        <img src="/var-agronomo-cabine.webp" alt="" className="h-28 w-auto shrink-0 sm:h-36" />
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">Em campo agora</p>
          <p className="text-3xl font-bold sm:text-4xl">VAR {VERSAO_ATUAL}</p>
          <p className="mt-1 text-sm opacity-90">Confirmado pela cabine: lance legal, segue o jogo. Cada melhoria publicada entra nesta lista.</p>
        </div>
      </section>

      <div className="-mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
        {([["", "Tudo"], ...Object.entries(TIPO).map(([k, t]) => [k, t.plural])] as [TipoMudanca | "", string][]).map(([k, nome]) => (
          <button key={k} type="button" aria-pressed={tipo === k} onClick={() => setTipo(k)} className={cn("h-10 shrink-0 rounded-full border px-4 text-sm font-medium md:h-9", tipo === k ? "border-secondary bg-secondary text-secondary-foreground" : "bg-card")}>{nome}</button>
        ))}
      </div>

      <ol className="space-y-4">
        {mostrar.map((v) => (
          <li key={v.numero} className="rounded-xl border bg-card p-4 shadow-sm">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h2 className="text-lg font-bold text-secondary">{v.numero} · {v.nome}</h2>
              <span className="text-xs tabular-nums text-muted-foreground">{br(v.data)}</span>
              {v.numero === VERSAO_ATUAL && <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">versão atual</span>}
            </div>
            <p className="text-sm text-muted-foreground">{v.resumo}</p>
            <ul className="mt-3 space-y-2.5">
              {v.itens.map((i) => (
                <li key={i.texto} className="flex flex-col items-start gap-1 text-sm sm:flex-row sm:gap-3">
                  <span className="w-[74px] shrink-0 rounded-full py-0.5 text-center text-[11px] font-semibold" style={{ background: TIPO[i.tipo].fundo, color: TIPO[i.tipo].cor }}>{TIPO[i.tipo].nome}</span>
                  <span>{i.texto}{i.tela && i.tela !== "/novidades" && <> <Link to={i.tela} className="inline-flex items-center gap-0.5 whitespace-nowrap font-medium text-secondary underline underline-offset-2">Ver<ArrowRight className="size-3.5" /></Link></>}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {mostrar.length < versoes.length && <button type="button" onClick={() => setTodas(true)} className="mt-4 h-11 w-full rounded-md border bg-card text-sm font-medium text-secondary hover:bg-muted">Ver as {versoes.length - mostrar.length} versões anteriores</button>}

      <section className="mt-8">
        <h2 className="text-lg font-bold text-secondary">Regras do jogo: como usar cada tela</h2>
        <p className="mb-3 text-sm text-muted-foreground">O guia aparece no primeiro acesso a cada tela. Para rever um, abra a tela e toque em Como usar.</p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {guias.map((g) => <li key={g.tela}><Link to={g.tela} className="flex min-h-14 items-center gap-3 rounded-lg border bg-card px-4 py-2 hover:bg-muted"><span className="min-w-0 flex-1"><b className="block text-sm text-secondary">{g.nome}</b><span className="block text-xs text-muted-foreground">{g.lance}</span></span><ArrowRight className="size-4 shrink-0 text-muted-foreground" /></Link></li>)}
        </ul>
        <button type="button" onClick={lido.reverGuias} className="mt-3 min-h-10 text-sm font-medium text-secondary underline underline-offset-2">Mostrar todos os guias de novo</button>
      </section>
    </div>
  );
}
