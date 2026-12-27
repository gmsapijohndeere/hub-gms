import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { MapPin, Search } from "lucide-react";
import { ExportarPdf } from "@/components/export-pdf";
import { PageHeader } from "@/components/layout/page-header";
import { BarraFiltros, FiltroSelect, Painel, Tabela, type Coluna } from "@/components/gms/kit";
import { dataHora, haQuanto, tipoMaquina, urlMapa } from "@/lib/alertas";
import { FAIXAS, contarFaixas, faixaDe, paradaLonga, useConectividade, type Conexao, type Faixa } from "@/lib/conectividade";
import { nomeFazenda, useFiltros } from "@/lib/filtros";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/conectividade")({
  head: () => ({ meta: [{ title: "Conectividade — VAR GMS" }, { name: "description", content: "Última comunicação de cada máquina com a John Deere." }] }),
  component: Conectividade,
});

const corDe = (f: Faixa) => FAIXAS.find((x) => x.id === f)?.cor ?? "#8A8A7D";
/** "há 3 dias" com a data embaixo; traço quando nunca houve. */
const Quando = ({ em, extra }: { em: string; extra?: string }) => (em ? <span className="whitespace-nowrap">{dataHora(em)}<span className="block text-xs text-muted-foreground">{haQuanto(em)}{extra ? ` · ${extra}` : ""}</span></span> : <span className="text-muted-foreground">—</span>);

function Conectividade() {
  const f = useFiltros();
  const q = useConectividade();
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 60_000); return () => clearInterval(t); }, []);
  const [faixa, setFaixa] = useState<Faixa | "">("");
  const [tipo, setTipo] = useState("");
  const [busca, setBusca] = useState("");
  const areaRef = useRef<HTMLDivElement>(null);

  const daFazenda = useMemo(() => (q.data ?? []).filter((c) => !f.fazenda || c.fazenda === f.fazenda), [q.data, f.fazenda]);
  const tipos = useMemo(() => [...new Set(daFazenda.map((c) => c.tipoJd))].sort().map((t) => ({ value: t, label: tipoMaquina(t) })), [daFazenda]);
  const base = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return daFazenda.filter((c) => (!tipo || c.tipoJd === tipo) && (!b || `${c.maquina} ${c.modelo}`.toLowerCase().includes(b)));
  }, [daFazenda, tipo, busca]);
  const cont = contarFaixas(base, agora);
  const lista = useMemo(() => base.filter((c) => c.ultimo && (!faixa || faixaDe(c.ultimo, agora) === faixa)).sort((a, b) => a.ultimo.localeCompare(b.ultimo)), [base, faixa, agora]);
  const nunca = base.filter((c) => !c.ultimo);
  const comSinal = base.length - cont.nunca;

  const aplicar = (e: string) => { const ant = f.fazenda; f.set({ fazenda: e.startsWith("f:") ? e.slice(2) : "" }); return () => f.set({ fazenda: ant }); };

  const colunas: Coluna<Conexao>[] = [
    { id: "maquina", titulo: "Máquina", valor: (c) => c.maquina, celula: (c) => <span><b>{c.maquina}</b><span className="block text-xs text-muted-foreground">{tipoMaquina(c.tipoJd)}{c.terceiro ? " · terceiro" : ""}</span></span> },
    { id: "fazenda", titulo: "Fazenda", valor: (c) => nomeFazenda(c.fazenda) },
    { id: "sem", titulo: "Última comunicação", valor: (c) => c.ultimo, celula: (c) => <span className="flex items-center gap-2"><i className="size-2.5 shrink-0 rounded-full" style={{ background: corDe(faixaDe(c.ultimo, agora)) }} /><Quando em={c.ultimo} /></span> },
    { id: "tele", titulo: "Telemetria", valor: (c) => c.telemetria, celula: (c) => <Quando em={c.telemetria} /> },
    { id: "trab", titulo: "Trabalho no talhão", valor: (c) => c.trabalho, celula: (c) => <Quando em={c.trabalho} extra={c.talhao} /> },
    { id: "motor", titulo: "Último uso (motor)", valor: (c) => c.motor, celula: (c) => <Quando em={c.motor} /> },
    { id: "obs", titulo: "Observação", valor: (c) => (paradaLonga(c, agora) ? "Parada longa" : ""), celula: (c) => (paradaLonga(c, agora) ? <span className="whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-xs font-medium">Parada longa</span> : "—") },
    { id: "local", titulo: "Local", semExportar: true, celula: (c) => (c.lat != null && c.lon != null ? <a href={urlMapa(c.lat, c.lon)} target="_blank" rel="noreferrer" title={`Posição de ${dataHora(c.posicaoEm)}`} className="no-print inline-flex min-h-9 whitespace-nowrap items-center gap-1 text-xs text-secondary underline"><MapPin className="size-3.5" />Ver no mapa</a> : "—") },
  ];

  return (
    <div ref={areaRef} className="space-y-4">
      <PageHeader grupo="Analisar" title="Conectividade" description="Última vez que cada máquina mandou dado: telemetria ou trabalho no talhão">
        <ExportarPdf titulo="Conectividade das Máquinas" areaRef={areaRef} aplicar={aplicar} descricaoAtual={[f.fazenda ? `Fazenda ${nomeFazenda(f.fazenda)}` : "Todas as fazendas", faixa && FAIXAS.find((x) => x.id === faixa)?.nome].filter(Boolean).join(" · ")}
          opcoes={f.fazendas.map((x) => ({ value: `f:${x.codigo}`, label: `Fazenda ${x.nome}` }))} />
      </PageHeader>
      {q.error && <p className="text-sm text-destructive">Conectividade indisponível agora. O VAR tenta de novo sozinho.</p>}
      {q.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}

      {q.data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {FAIXAS.map((x) => (
              <button key={x.id} aria-pressed={faixa === x.id} onClick={() => setFaixa(faixa === x.id ? "" : x.id)} className={cn("rounded-xl border border-l-4 bg-card p-3 text-left shadow-sm transition hover:shadow-md", faixa === x.id && "ring-2 ring-secondary/40")} style={{ borderLeftColor: x.cor }}>
                <div className="text-xs font-medium text-muted-foreground">{x.id === "dia" ? "Comunicaram nas últimas 24 h" : `Sem comunicar: ${x.nome.toLowerCase()}`}</div>
                <div className="mt-1 text-2xl font-bold tabular-nums text-secondary">{cont[x.id]}<span className="text-sm font-medium text-muted-foreground"> de {comSinal}</span></div>
              </button>
            ))}
          </div>

          {!f.fazenda && f.fazendas.length > 1 && (
            <Painel titulo="Por fazenda">
              <div className="space-y-2">
                {f.fazendas.map((z) => {
                  const l = base.filter((c) => c.fazenda === z.codigo && c.ultimo), n = contarFaixas(l, agora);
                  return (
                    <button key={z.codigo} onClick={() => f.set({ fazenda: z.codigo })} className="flex min-h-9 w-full items-center gap-3 text-left text-sm">
                      <span className="w-24 shrink-0 font-medium text-secondary">{z.nome}</span>
                      <span className="flex h-3.5 flex-1 overflow-hidden rounded bg-muted">{l.length > 0 && FAIXAS.map((x) => <span key={x.id} style={{ width: `${(100 * n[x.id]) / l.length}%`, background: x.cor }} />)}</span>
                      <span className="w-20 shrink-0 text-right tabular-nums text-muted-foreground"><b className="text-foreground">{n.dia}</b> de {l.length}</span>
                    </button>
                  );
                })}
                <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-[11px] text-muted-foreground">{FAIXAS.map((x) => <span key={x.id}><i className="mr-1 inline-block size-2 rounded-sm" style={{ background: x.cor }} />{x.nome}</span>)}</div>
              </div>
            </Painel>
          )}

          <BarraFiltros>
            <div className="relative w-full sm:w-auto"><Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar máquina" className="h-9 w-full rounded-md border bg-card pl-8 pr-2 text-sm sm:w-56 md:h-8" /></div>
            <FiltroSelect valor={tipo} onChange={setTipo} opcoes={tipos} todos="Todos os tipos" />
            <FiltroSelect valor={faixa} onChange={(v) => setFaixa(v as Faixa | "")} opcoes={FAIXAS.map((x) => ({ value: x.id, label: x.nome }))} todos="Qualquer tempo" />
            {(faixa || tipo || busca) && <button onClick={() => { setFaixa(""); setTipo(""); setBusca(""); }} className="text-xs text-secondary underline">Limpar filtros</button>}
          </BarraFiltros>

          <Tabela colunas={colunas} linhas={lista} chave={(c) => c.serial} exportar="conectividade-maquinas" altura={640} vazio="Nenhuma máquina com esses filtros."
            cartao={{ titulo: (c) => <span className="flex items-center gap-2"><i className="size-2.5 shrink-0 rounded-full" style={{ background: corDe(faixaDe(c.ultimo, agora)) }} />{c.maquina}</span>, destaque: (c) => <span className="text-sm font-semibold">{haQuanto(c.ultimo)}</span>, campos: [],
              corpo: (c) => (
                <div className="text-sm">
                  <div className="-mt-1 mb-1.5 text-xs text-muted-foreground">{nomeFazenda(c.fazenda)} · {tipoMaquina(c.tipoJd)}{c.terceiro ? " · terceiro" : ""}{paradaLonga(c, agora) && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 font-medium text-foreground">Parada longa</span>}</div>
                  <div className="flex justify-between gap-3"><span className="text-muted-foreground">Telemetria</span><span className="tabular-nums">{c.telemetria ? dataHora(c.telemetria) : "—"}</span></div>
                  <div className="flex justify-between gap-3"><span className="text-muted-foreground">Trabalho</span><span className="tabular-nums">{c.trabalho ? `${c.talhao ? `${c.talhao} · ` : ""}${dataHora(c.trabalho)}` : "—"}</span></div>
                  {c.lat != null && c.lon != null && <a href={urlMapa(c.lat, c.lon)} target="_blank" rel="noreferrer" className="no-print mt-1 inline-flex min-h-9 items-center gap-1 text-xs text-secondary underline"><MapPin className="size-3.5" />Última posição no mapa</a>}
                </div>
              ) }} />
          <p className="text-xs text-muted-foreground"><b>Parada longa:</b> desligada há mais de uma semana. O modem manda sinal por cerca de 7 dias depois de desligar a máquina e então entra em repouso.</p>

          {nunca.length > 0 && !faixa && (
            <Painel titulo={`Sem nenhum registro na John Deere (${nunca.length})`}>
              <ul className="grid gap-x-6 text-sm sm:grid-cols-2 xl:grid-cols-3">{nunca.map((c) => <li key={c.serial} className="flex justify-between gap-3 border-b py-1.5"><b>{c.maquina}</b><span className="text-xs text-muted-foreground">{nomeFazenda(c.fazenda)}{c.terceiro ? " · terceiro" : ""}</span></li>)}</ul>
            </Painel>
          )}
        </>
      )}
    </div>
  );
}
