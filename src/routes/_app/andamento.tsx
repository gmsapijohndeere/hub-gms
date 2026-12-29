import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { ExportarPdf } from "@/components/export-pdf";
import { AndamentoAdubacao } from "@/components/andamento-adubacao";
import { AndamentoColheita } from "@/components/andamento-colheita";
import { AndamentoPlantio } from "@/components/andamento-plantio";
import { AjustesAba } from "@/components/ajustes/ajustes-aba";
import { FormLancamento } from "@/components/ajustes/form-lancamento";
import { PageHeader } from "@/components/layout/page-header";
import { AbasNav, BarraFiltros, FiltroSelect, KpiCard, Painel, Progresso, SITUACAO, StatusDot, Tabela, dm, fmt, fmtHa, type Coluna } from "@/components/gms/kit";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAuth } from "@/hooks/use-auth";
import { FAZENDAS, useFiltros } from "@/lib/filtros";
import { opcoesDe, useLimparSeInvalido } from "@/lib/cascata";
import { lancamentoVazio, type LancamentoForm } from "@/lib/ajustes";
import { encerrarPlanejamento, listAndamento, listForaPlano, type Andamento as Item, type ForaPlano, type Situacao } from "@/lib/andamento";

type Aba = "plano" | "ajustes" | "plantio" | "colheita" | "adub" | "fora";
const ABAS: Aba[] = ["ajustes", "plantio", "colheita", "adub", "fora"];
export const Route = createFileRoute("/_app/andamento")({
  validateSearch: (s: Record<string, unknown>): { aba?: Aba; talhao?: string } => {
    const aba = ABAS.find((a) => a === s["aba"]);
    // o talhão só vale na aba Ajustes: abre a lista já filtrada nele
    return { ...(aba ? { aba } : {}), ...(aba === "ajustes" && typeof s["talhao"] === "string" && s["talhao"] ? { talhao: s["talhao"] } : {}) };
  },
  head: () => ({ meta: [{ title: "Andamento da Atividade — VAR GMS" }, { name: "description", content: "Planejado × realizado por talhão." }] }),
  component: Andamento,
});

const CULT: Record<string, string> = { SOYBEANS: "Soja", CORN: "Milho", COTTON: "Algodão", RICE: "Arroz" };
const ATIV: Record<string, string> = { PLANTIO: "Plantio", COLHEITA: "Colheita", FERTILIZANTE: "Fertilizante (sólido)", APLICACAO: "Aplicação" };
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
/** Janela prevista; marca em vermelho quando já passou e a atividade não terminou. */
const janelaTxt = (d: Item) => (d.janelaIni ? (d.janelaIni === d.janelaFim || !d.janelaFim ? dm(d.janelaIni) : `${dm(d.janelaIni)}–${dm(d.janelaFim)}`) : "—");
const atrasado = (d: Item) => !!d.janelaFim && d.janelaFim < hojeISO() && d.situacao !== "CONCLUIDO" && d.situacao !== "ENCERRADO_MANUAL";
const CORES_PROG: Record<Situacao, string> = { CONCLUIDO: "#5DB534", EM_ANDAMENTO: "#EA7F31", NAO_INICIADO: "#B9B6A8", ENCERRADO_MANUAL: "#6D4B16" };

function Andamento() {
  const qc = useQueryClient();
  const { aba: abaUrl = "plano", talhao = "" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const f = useFiltros();
  const safra = f.safra;
  const aba: Aba = f.limitado && (abaUrl === "ajustes" || abaUrl === "fora") ? "plano" : abaUrl; // correções e conferência são da equipe
  const [cultura, setCultura] = useState("");
  const [atividade, setAtividade] = useState("");
  const [situacao, setSituacao] = useState("");
  const [busca, setBusca] = useState("");
  const areaRef = useRef<HTMLDivElement>(null);
  const { user } = useAuth();
  const podeEditar = user?.role === "admin" || user?.role === "editor";
  const [sel, setSel] = useState<Item | null>(null);
  const [lanc, setLanc] = useState<LancamentoForm | null>(null);

  const a = useQuery({ queryKey: ["andamento", safra], queryFn: () => listAndamento(safra) });
  const fp = useQuery({ queryKey: ["fora-plano", safra], queryFn: () => listForaPlano(safra) });
  const enc = useMutation({
    mutationFn: (v: { id: number; concluir: boolean }) => encerrarPlanejamento(v.id, v.concluir),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["andamento", safra] }); setSel(null); },
  });

  const dados = a.data ?? [];
  // filtros em cascata: cada lista mostra só o que existe com os outros filtros (e a fazenda do cabeçalho) já aplicados
  const noFaz = (d: Item) => !f.fazenda || d.fazenda === f.fazenda;
  const culturas = useMemo(() => opcoesDe(dados, (d) => d.cultura, noFaz, (d) => !atividade || d.tipo === atividade, (d) => !situacao || d.situacao === situacao), [dados, f.fazenda, atividade, situacao]); // eslint-disable-line react-hooks/exhaustive-deps
  const atividades = useMemo(() => opcoesDe(dados, (d) => d.tipo, noFaz, (d) => !cultura || d.cultura === cultura, (d) => !situacao || d.situacao === situacao), [dados, f.fazenda, cultura, situacao]); // eslint-disable-line react-hooks/exhaustive-deps
  const situacoes = useMemo(() => opcoesDe(dados, (d) => d.situacao, noFaz, (d) => !cultura || d.cultura === cultura, (d) => !atividade || d.tipo === atividade), [dados, f.fazenda, cultura, atividade]); // eslint-disable-line react-hooks/exhaustive-deps
  useLimparSeInvalido(cultura, culturas, () => setCultura(""), dados.length > 0);
  useLimparSeInvalido(atividade, atividades, () => setAtividade(""), dados.length > 0);
  useLimparSeInvalido(situacao, situacoes, () => setSituacao(""), dados.length > 0);
  const lista = useMemo(() => dados.filter((d) =>
    (!f.fazenda || d.fazenda === f.fazenda) && (!cultura || d.cultura === cultura) && (!atividade || d.tipo === atividade) && (!situacao || d.situacao === situacao) &&
    (!busca || `${d.fazenda} ${d.talhao} ${d.variedade}`.toLowerCase().includes(busca.toLowerCase()))), [dados, f.fazenda, cultura, atividade, situacao, busca]);

  const res = useMemo(() => {
    const meta = lista.reduce((s, d) => s + d.meta, 0);
    const real = lista.reduce((s, d) => s + Math.min(d.realizado, d.meta), 0);
    const sobre = lista.reduce((s, d) => s + d.sobreposicao, 0);
    const cont = { CONCLUIDO: 0, EM_ANDAMENTO: 0, NAO_INICIADO: 0, ENCERRADO_MANUAL: 0 } as Record<Situacao, number>;
    lista.forEach((d) => { cont[d.situacao] += 1; });
    return { meta, real, sobre, restante: Math.max(meta - real, 0), pct: meta > 0 ? (100 * real) / meta : null, cont };
  }, [lista]);

  const fora = useMemo(() => (fp.data ?? []).filter((d) => !f.fazenda || d.fazenda === f.fazenda), [fp.data, f.fazenda]);

  const aplicarEscopo = (e: string) => {
    const ant = f.fazenda;
    f.set({ fazenda: e.startsWith("f:") ? e.slice(2) : "" });
    return () => f.set({ fazenda: ant });
  };
  const nomeFaz = FAZENDAS.find((x) => x.codigo === f.fazenda)?.nome;
  const descAtual = [nomeFaz && `Fazenda ${nomeFaz}`, cultura && (CULT[cultura] ?? cultura), situacao && SITUACAO[situacao]?.nome, aba === "fora" ? "Fora do planejamento" : "Planejado × realizado"].filter(Boolean).join(" · ");

  const colunas: Coluna<Item>[] = [
    { id: "fazenda", titulo: "Faz.", valor: (d) => d.fazenda },
    { id: "talhao", titulo: "Talhão", valor: (d) => d.talhao, celula: (d) => <b>{d.talhao}</b> },
    { id: "tipo", titulo: "Atividade", valor: (d) => ATIV[d.tipo] ?? d.tipo },
    { id: "cultura", titulo: "Cultura", valor: (d) => CULT[d.cultura] ?? d.cultura },
    { id: "variedade", titulo: "Variedade / produto", valor: (d) => d.variedade, celula: (d) => d.variedade || "—" },
    { id: "meta", titulo: "Meta ha", alinhar: "right", valor: (d) => d.meta, celula: (d) => fmt(d.meta) },
    { id: "real", titulo: "Realizado ha", alinhar: "right", valor: (d) => d.realizado, celula: (d) => (
      <span>{fmt(d.realizado)}{(d.manualHa ?? 0) > 0 && <span title={`${fmt(d.manualHa)} ha lançados à mão`} className="ml-1 rounded bg-accent px-1 text-[10px] font-semibold text-accent-foreground">manual</span>}</span>) },
    { id: "prog", titulo: "Avanço", valor: (d) => d.pct, largura: "170px", celula: (d) => <Progresso pct={d.pct} cor={CORES_PROG[d.situacao]} /> },
    { id: "restante", titulo: "Restante", alinhar: "right", valor: (d) => d.restante, celula: (d) => fmt(d.restante) },
    { id: "sobre", titulo: "Sobrepos.", alinhar: "right", valor: (d) => d.sobreposicao, celula: (d) => (d.sobreposicao > 0 ? fmt(d.sobreposicao) : "—") },
    { id: "janela", titulo: "Previsto", valor: (d) => d.janelaIni, celula: (d) => <span className={atrasado(d) ? "font-medium text-destructive" : ""} title={atrasado(d) ? "Janela prevista já passou e a atividade não terminou" : undefined}>{janelaTxt(d)}{atrasado(d) && " ⚠"}</span> },
    { id: "periodo", titulo: "Realizado em", valor: (d) => d.primeiroDia, celula: (d) => (d.primeiroDia ? `${dm(d.primeiroDia)}–${dm(d.ultimoDia)}` : "—") },
    { id: "sit", titulo: "Situação", valor: (d) => SITUACAO[d.situacao]!.nome, celula: (d) => <StatusDot situacao={d.situacao} /> },
  ];
  const colunasFora: Coluna<ForaPlano>[] = [
    { id: "fazenda", titulo: "Faz.", valor: (d) => d.fazenda },
    { id: "talhao", titulo: "Talhão", valor: (d) => d.talhao, celula: (d) => <b>{d.talhao}</b> },
    { id: "atividade", titulo: "Atividade", valor: (d) => ATIV[d.atividade] ?? d.atividade },
    { id: "cultura", titulo: "Cultura", valor: (d) => CULT[d.cultura] ?? d.cultura, celula: (d) => CULT[d.cultura] ?? (d.cultura || "—") },
    { id: "produtos", titulo: "Produto", valor: (d) => d.produtos, celula: (d) => d.produtos || "—" },
    { id: "ha", titulo: "ha", alinhar: "right", valor: (d) => d.ha, celula: (d) => fmt(d.ha) },
    { id: "periodo", titulo: "Período", valor: (d) => d.primeiroDia, celula: (d) => `${dm(d.primeiroDia)}–${dm(d.ultimoDia)}` },
    { id: "maq", titulo: "Máquinas", valor: (d) => d.maquinas, celula: (d) => <span className="text-xs">{d.maquinas}</span> },
  ];

  return (
    <div ref={areaRef}>
      <PageHeader grupo="Planejar" title="Andamento" description={`Safra ${safra} · planejado × realizado com dados John Deere`}>
        {(aba === "plano" || aba === "fora") && (
          <ExportarPdf titulo="Andamento da Atividade" areaRef={areaRef} aplicar={aplicarEscopo} descricaoAtual={descAtual}
            opcoes={f.fazendas.map((x) => ({ value: `f:${x.codigo}`, label: `Fazenda ${x.nome}` }))} />
        )}
      </PageHeader>

      <AbasNav<Aba> valor={aba} onChange={(v) => void navigate({ search: v === "plano" ? {} : { aba: v }, replace: true })}
        abas={[{ id: "plano", titulo: "Planejado × realizado" }, { id: "ajustes", titulo: "Ajustes" }, { id: "plantio", titulo: "Relatório de plantio" }, { id: "colheita", titulo: "Relatório de colheita" }, { id: "adub", titulo: "Adubação sólida" }, { id: "fora", titulo: "Fora do planejamento", contagem: fora.length }].filter((x) => !f.limitado || (x.id !== "ajustes" && x.id !== "fora")) as { id: Aba; titulo: string; contagem?: number }[]} />

      {aba !== "ajustes" && (a.isLoading || fp.isLoading) && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {aba !== "ajustes" && a.error && <p className="text-sm text-destructive">Erro: {(a.error as Error).message}</p>}
      {enc.error && <p className="text-sm text-destructive">Erro ao salvar: {(enc.error as Error).message}</p>}

      {aba === "ajustes" && <AjustesAba safra={safra} talhao={talhao} onLimparTalhao={() => void navigate({ search: { aba: "ajustes" }, replace: true })} />}

      {aba === "plano" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <KpiCard titulo="Meta" valor={`${fmtHa(res.meta)} ha`} sub={`${new Set(lista.map((d) => d.talhao)).size} talhões${atividades.length > 1 && !atividade ? " · soma das atividades" : ""}`} />
            <KpiCard titulo="Realizado" valor={`${fmtHa(res.real)} ha`} sub={`${fmt(res.pct)}% da meta`} tom="ok" />
            <KpiCard titulo="Restante" valor={`${fmtHa(res.restante)} ha`} />
            <KpiCard titulo="Concluídos" valor={`${res.cont.CONCLUIDO + res.cont.ENCERRADO_MANUAL}`} sub={`${res.cont.EM_ANDAMENTO} em andamento · ${res.cont.NAO_INICIADO} não iniciados`} />
            {!f.limitado && <KpiCard titulo="Sobreposição" valor={`${fmtHa(res.sobre)} ha`} sub="área passada além do talhão" />}
          </div>

          <BarraFiltros>
            <div className="relative w-full sm:w-auto">
              <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar talhão, variedade ou produto" className="h-9 w-full rounded-md border bg-card pl-8 pr-2 text-sm outline-none focus:ring-2 focus:ring-ring sm:w-56 md:h-8" />
            </div>
            <FiltroSelect valor={atividade} onChange={setAtividade} todos="Todas as atividades" opcoes={atividades.map((t) => ({ value: t, label: ATIV[t] ?? t }))} />
            <FiltroSelect valor={cultura} onChange={setCultura} todos="Todas as culturas" opcoes={culturas.map((c) => ({ value: c, label: CULT[c] ?? c }))} />
            <FiltroSelect valor={situacao} onChange={setSituacao} todos="Todas as situações" opcoes={Object.keys(SITUACAO).slice(0, 4).filter((k) => situacoes.includes(k)).map((k) => ({ value: k, label: SITUACAO[k]!.nome }))} />
            {(cultura || atividade || situacao || busca) && <button className="text-xs text-muted-foreground underline" onClick={() => { setCultura(""); setAtividade(""); setSituacao(""); setBusca(""); }}>Limpar filtros</button>}
          </BarraFiltros>

          <Tabela colunas={colunas} linhas={lista} chave={(d) => String(d.id)} onLinha={setSel} linhaAtiva={(d) => d.id === sel?.id} exportar={`andamento-${safra.replace("/", "-")}`} altura={620}
            cartao={{ titulo: (d) => d.talhao, destaque: (d) => <StatusDot situacao={d.situacao} />, campos: ["tipo", "cultura", "variedade", "janela", "meta", "real", "prog", "restante"] }} />
          {!f.limitado && <p className="no-print text-xs text-muted-foreground">
            Concluído quando a área trabalhada chega a 98% da área real do talhão; o excedente é sobreposição. Clique numa linha para ver detalhes, lançar área à mão ou encerrar. Para tirar testes da conta, use a aba Ajustes.
          </p>}
        </div>
      )}

      {aba === "adub" && <AndamentoAdubacao safra={safra} />}
      {aba === "plantio" && <AndamentoPlantio safra={safra} />}
      {aba === "colheita" && <AndamentoColheita safra={safra} />}

      {aba === "fora" && (
        <Painel titulo="Operações da máquina sem planejamento correspondente">
          <p className="mb-3 text-sm text-muted-foreground">Plantio e aplicação de sólidos registrados pela máquina em talhões sem planejamento.</p>
          <Tabela colunas={colunasFora} linhas={fora} chave={(d) => d.fazenda + d.talhao + d.atividade + d.cultura} exportar="fora-do-planejamento"
            cartao={{ titulo: (d) => d.talhao, destaque: (d) => <span className="text-sm font-medium">{fmt(d.ha)} ha</span>, campos: ["atividade", "cultura", "produtos", "periodo"] }} />
        </Painel>
      )}

      <Sheet open={!!sel} onOpenChange={(o) => !o && setSel(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          {sel && (
            <>
              <SheetHeader className="pr-8 text-left">
                <SheetTitle className="text-secondary">{sel.talhao}</SheetTitle>
                <SheetDescription>{ATIV[sel.tipo] ?? sel.tipo} · {CULT[sel.cultura] ?? sel.cultura}{sel.variedade ? ` · ${sel.variedade}` : ""}</SheetDescription>
              </SheetHeader>
              <div className="mt-5 space-y-4 pb-6">
                <div className="flex items-center justify-between"><StatusDot situacao={sel.situacao} /><span className="text-xs text-muted-foreground">{sel.primeiroDia ? `${dm(sel.primeiroDia)} a ${dm(sel.ultimoDia)}` : "sem operação"}</span></div>
                <Progresso pct={sel.pct} cor={CORES_PROG[sel.situacao]} />
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border bg-card p-3 text-sm">
                  {([["Meta", `${fmt(sel.meta)} ha`], ["Realizado", `${fmt(sel.realizado)} ha`], ["Máquina", sel.maquinaHa == null ? "—" : `${fmt(sel.maquinaHa)} ha`],
                    ["Lançado à mão", sel.manualHa ? `${fmt(sel.manualHa)} ha` : "—"], ["Restante", `${fmt(sel.restante)} ha`], ["Sobreposição", sel.sobreposicao > 0 ? `${fmt(sel.sobreposicao)} ha` : "—"],
                    ["Previsto", janelaTxt(sel)], ["Área real do talhão", sel.areaReal == null ? "—" : `${fmt(sel.areaReal)} ha`], ["De onde vem", sel.manualHa ? (sel.maquinaHa ? "Máquina e lançamento" : "Lançamento à mão") : "Máquina"]] as const).map(([k, v]) => (
                    <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>
                  ))}
                </dl>
                <div className="grid gap-2 sm:grid-cols-2">
                  {podeEditar && (
                    <Button variant="secondary" className="h-10" onClick={() => {
                      // o plano chama toda aplicação de "Aplicação"; aqui ela é adubação sólida, e o produto é escolhido no formulário
                      setLanc(lancamentoVazio({ fazenda: sel.fazenda, talhao: sel.talhao, atividade: sel.tipo === "APLICACAO" ? "FERTILIZANTE" : sel.tipo, cultura: sel.tipo === "APLICACAO" ? "" : sel.cultura }));
                      setSel(null);
                    }}>Lançar área à mão</Button>
                  )}
                  {!f.limitado && <Button variant="outline" className="h-10" onClick={() => { const alvo = sel.talhao; setSel(null); void navigate({ search: { aba: "ajustes", talhao: alvo } }); }}>Ver dados da máquina</Button>}
                  {podeEditar && sel.situacao !== "CONCLUIDO" && (
                    <Button variant="outline" className="h-10" disabled={enc.isPending} onClick={() => enc.mutate({ id: sel.id, concluir: !sel.encerradoManual })}>{sel.encerradoManual ? "Reabrir" : "Encerrar manualmente"}</Button>
                  )}
                </div>
                {!f.limitado && <p className="text-xs text-muted-foreground">{podeEditar ? "Em Ver dados da máquina você tira da conta um teste ou registro errado deste talhão, corrige ou retira um lançamento." : "Seu perfil é de leitura: lançamentos e encerramentos ficam com editores e admins."}</p>}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <FormLancamento inicial={lanc} onFechar={() => setLanc(null)} />
    </div>
  );
}
