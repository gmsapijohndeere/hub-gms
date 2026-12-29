import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, CalendarOff, CheckCircle2, PencilLine, Plus, Search, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { BarraFiltros, FiltroSelect, KpiCard, dm, fmt } from "@/components/gms/kit";
import { useAuth } from "@/hooks/use-auth";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  ATIVIDADES, ajustarLinhas, estaContando, estaFora, excluirLancamento, haPt, invalidarAjustes, lancamentoDaLinha, lancamentoVazio, listLinhasAjuste, nomeAtividade, nomeCultura, passaBusca, passaSituacao, refsDe,
  resumir, situacaoPt, somaHa, type FiltroSituacao, type LancamentoForm, type LinhaAjuste,
} from "@/lib/ajustes";
import { FAZENDAS, janelaSafra, useFiltros } from "@/lib/filtros";
import { cn } from "@/lib/utils";
import { useMaquinasCadastro } from "./campo-maquina";
import { BotaoConfirma, COR_TOM, Selo, hojeCuiaba, quandoPt, quemPt, somaDiasIso } from "./comum";
import { DialogoMotivo } from "./dialogo-motivo";
import { FinalizarTalhao } from "./finalizar-talhao";
import { FormLancamento } from "./form-lancamento";
import { FormPeriodo } from "./form-periodo";
import { RegrasPeriodo } from "./regras";

type Janela = "7" | "15" | "30" | "safra" | "datas";
type Ordem = "dia" | "talhao" | "maquina" | "ha";
const PASSO = 100;
const btn = "inline-flex min-h-10 items-center justify-center gap-1 whitespace-nowrap rounded-md border bg-card px-2.5 text-xs font-medium hover:bg-muted disabled:opacity-50 md:min-h-8";

/** Aba Ajustes: o que conta e o que não conta, linha por linha, para todas as operações. */
export function AjustesAba({ safra, talhao, onLimparTalhao }: { safra: string; talhao: string; onLimparTalhao: () => void }) {
  const qc = useQueryClient();
  const celular = useIsMobile();
  const { user } = useAuth();
  const podeEditar = user?.role === "admin" || user?.role === "editor";
  const { fazenda } = useFiltros();
  const hoje = hojeCuiaba();

  // com um talhão escolhido a janela é a safra toda (o banco devolve só as linhas dele); sem talhão, os últimos 7 dias
  const [escolha, setEscolha] = useState<Janela | null>(null);
  const janela: Janela = escolha && !(escolha === "safra" && !talhao) ? escolha : talhao ? "safra" : "7";
  const [de, setDe] = useState(somaDiasIso(hoje, -6));
  const [ate, setAte] = useState(hoje);
  const [ini, fim] = janela === "datas" ? [de, ate] : janela === "safra" ? [janelaSafra(safra).ini, janelaSafra(safra).fim] : [somaDiasIso(hoje, 1 - Number(janela)), hoje];
  const datasOk = !!ini && !!fim && ini <= fim && (Date.parse(fim) - Date.parse(ini)) / 86400000 <= (talhao ? 400 : 62);

  const [atividade, setAtividade] = useState("");
  const [situacao, setSituacao] = useState<FiltroSituacao>("");
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<{ por: Ordem; desc: boolean }>({ por: "dia", desc: true });
  const [mostrar, setMostrar] = useState(PASSO);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [motivoDe, setMotivoDe] = useState<LinhaAjuste[]>([]);
  const [lanc, setLanc] = useState<LancamentoForm | null>(null);
  const [periodo, setPeriodo] = useState(false);
  const [finalizar, setFinalizar] = useState(false);

  const fazServidor = talhao ? "" : fazenda;
  const q = useQuery({
    queryKey: ["ajustes-linhas", ini, fim, fazServidor, talhao], enabled: datasOk, staleTime: 60_000, retry: false,
    queryFn: () => listLinhasAjuste(ini, fim, { fazenda: fazServidor, talhao }),
  });
  const { porSerial } = useMaquinasCadastro();
  // enquanto o cadastro não carregou, vale o formato da série; depois, só série que existe no cadastro
  const preencher = (l: LinhaAjuste, modo: "corrigir" | "editar") => (porSerial.size ? lancamentoDaLinha(l, modo, (x) => porSerial.has(x)) : lancamentoDaLinha(l, modo));

  const base = useMemo(() => q.data ?? [], [q.data]);
  const filtradas = useMemo(() => {
    const m = ordem.desc ? -1 : 1;
    const valor = (l: LinhaAjuste) => (ordem.por === "dia" ? l.dia : ordem.por === "talhao" ? l.talhao : l.maquina);
    return base.filter((l) => (!atividade || l.atividade === atividade) && passaSituacao(l, situacao) && passaBusca(l, busca))
      .sort((a, b) => (ordem.por === "ha" ? a.ha - b.ha : valor(a).localeCompare(valor(b), "pt-BR", { numeric: true })) * m || b.dia.localeCompare(a.dia) || a.talhao.localeCompare(b.talhao, "pt-BR", { numeric: true }));
  }, [base, atividade, situacao, busca, ordem]);
  const r = useMemo(() => resumir(filtradas), [filtradas]);
  const selecionaveis = useMemo(() => filtradas.filter((l) => l.origem === "MAQUINA"), [filtradas]);
  const escolhidas = useMemo(() => selecionaveis.filter((l) => marcadas.has(l.chave)), [selecionaveis, marcadas]);
  const contando = escolhidas.filter(estaContando), fora = escolhidas.filter(estaFora);
  const todas = selecionaveis.length > 0 && escolhidas.length === selecionaveis.length;

  const concluir = (texto: string) => { toast.success(texto); setMarcadas(new Set()); setMotivoDe([]); invalidarAjustes(qc); };
  const tirar = useMutation({ mutationFn: (v: { linhas: LinhaAjuste[]; motivo: string; obs: string }) => ajustarLinhas(refsDe(v.linhas), false, v.motivo, v.obs), onSuccess: (n) => concluir(n === 1 ? "Linha fora da conta." : `${n} linhas fora da conta.`) });
  const voltar = useMutation({ mutationFn: (linhas: LinhaAjuste[]) => ajustarLinhas(refsDe(linhas), true), onSuccess: (n) => concluir(n === 1 ? "A linha voltou a contar." : `${n} linhas voltaram a contar.`), onError: (e) => toast.error(`Não foi possível salvar: ${(e as Error).message}`) });
  const retirar = useMutation({ mutationFn: (l: LinhaAjuste) => excluirLancamento(l.lancamentoId!), onSuccess: () => concluir("Lançamento retirado."), onError: (e) => toast.error(`Não foi possível retirar: ${(e as Error).message}`) });
  const ocupado = tirar.isPending || voltar.isPending || retirar.isPending;

  const marcar = (chave: string) => setMarcadas((a) => { const n = new Set(a); if (n.has(chave)) n.delete(chave); else n.add(chave); return n; });
  const marcarTodas = () => setMarcadas(todas ? new Set() : new Set(selecionaveis.map((l) => l.chave)));
  const limparFiltros = () => { setAtividade(""); setSituacao(""); setBusca(""); };
  const temFiltro = !!(atividade || situacao || busca);

  const Acoes = ({ l }: { l: LinhaAjuste }) => {
    if (!podeEditar) return null;
    if (l.origem === "MANUAL") return (
      <>
        <button type="button" className={btn} disabled={ocupado} onClick={() => setLanc(preencher(l, "editar"))}><PencilLine className="size-3.5" />Editar</button>
        <BotaoConfirma confirmar="Confirmar?" disabled={ocupado} onConfirmar={() => retirar.mutate(l)} className="px-2.5">Retirar</BotaoConfirma>
      </>
    );
    if (estaFora(l)) return <button type="button" className={btn} disabled={ocupado} onClick={() => voltar.mutate([l])}><Undo2 className="size-3.5" />{l.situacao === "DESCARTADO" ? "Voltar a contar" : "Contar"}</button>;
    return (
      <>
        <button type="button" className={btn} disabled={ocupado} onClick={() => setMotivoDe([l])}>Não contar</button>
        {/* a seletiva tem conta própria (litros previstos × usados), que o lançamento à mão não cobre: ali só dá para tirar da conta */}
        {!l.seletiva && <button type="button" className={btn} disabled={ocupado} onClick={() => setLanc(preencher(l, "corrigir"))}><PencilLine className="size-3.5" />Corrigir</button>}
      </>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <p className="max-w-2xl text-sm text-muted-foreground">Tire da conta testes e registros errados, lance o que a máquina não enviou ou finalize o talhão que já terminou. Vale para todas as operações, nos relatórios e no VAR, e sempre dá para desfazer.</p>
        {podeEditar && (
          <div className="no-print flex shrink-0 flex-col gap-2 sm:flex-row">
            <Button variant="outline" className="h-11 bg-card md:h-9" onClick={() => setFinalizar(true)}><CheckCircle2 />Finalizar talhão</Button>
            <Button variant="outline" className="h-11 bg-card md:h-9" onClick={() => setPeriodo(true)}><CalendarOff />Não contar um período</Button>
            <Button variant="secondary" className="h-11 md:h-9" onClick={() => setLanc(lancamentoVazio({ fazenda: talhao ? talhao.split(" ")[0]! : fazenda, talhao }))}><Plus />Lançar dados à mão</Button>
          </div>
        )}
      </div>

      <RegrasPeriodo podeEditar={podeEditar} />

      <div>
        <BarraFiltros>
          <div role="group" aria-label="Período" className="flex w-full overflow-x-auto rounded-md border bg-card text-sm sm:w-auto">
            {([["7", "7 dias"], ["15", "15 dias"], ["30", "30 dias"], ...(talhao ? [["safra", "Safra"]] : []), ["datas", "Datas"]] as [Janela, string][]).map(([k, t]) => (
              <button key={k} type="button" aria-pressed={janela === k} onClick={() => { setEscolha(k); setMostrar(PASSO); setMarcadas(new Set()); }}
                className={cn("min-h-10 flex-1 whitespace-nowrap border-r px-3 last:border-r-0 md:min-h-8", janela === k ? "bg-secondary font-semibold text-secondary-foreground" : "hover:bg-muted")}>{t}</button>
            ))}
          </div>
          {janela === "datas" && (
            <div className="flex w-full items-center gap-2 text-sm sm:w-auto">
              <input type="date" aria-label="De" value={de} max={ate} onChange={(e) => setDe(e.target.value)} className="h-10 min-w-0 flex-1 rounded-md border bg-card px-2 md:h-8" /><span className="text-muted-foreground">a</span>
              <input type="date" aria-label="Até" value={ate} min={de} max={hoje} onChange={(e) => setAte(e.target.value)} className="h-10 min-w-0 flex-1 rounded-md border bg-card px-2 md:h-8" />
            </div>
          )}
          <FiltroSelect valor={atividade} onChange={setAtividade} todos="Todas as operações" opcoes={ATIVIDADES.map((a) => ({ value: a.id, label: a.nome }))} className="h-10 flex-1 sm:flex-none md:h-8" />
          <FiltroSelect valor={situacao} onChange={(v) => setSituacao(v as FiltroSituacao)} todos="Todas as situações" opcoes={[{ value: "CONTANDO", label: "Contando" }, { value: "FORA", label: "Fora da conta" }, { value: "MANUAL", label: "Lançado à mão" }]} className="h-10 flex-1 sm:flex-none md:h-8" />
          <div className="relative w-full sm:w-auto">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Talhão, máquina ou operador" aria-label="Buscar" className="h-10 w-full rounded-md border bg-card pl-8 pr-2 text-base outline-none focus:ring-2 focus:ring-ring sm:w-60 md:h-8 md:text-sm" />
          </div>
          {talhao && <button type="button" onClick={onLimparTalhao} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-secondary bg-secondary/10 px-3 text-sm font-medium text-secondary md:min-h-8">Talhão {talhao}<X className="size-3.5" /><span className="sr-only">Limpar talhão</span></button>}
          {temFiltro && <button type="button" className="min-h-10 text-xs text-muted-foreground underline md:min-h-8" onClick={limparFiltros}>Limpar filtros</button>}
        </BarraFiltros>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiCard titulo="Contando" valor={`${fmt(r.contando, 0)} ha`} sub={r.seletiva > 0 ? `+ ${fmt(r.seletiva, 0)} ha na Seletiva` : "nos relatórios e no VAR"} tom="ok" />
          <KpiCard titulo="Fora da conta" valor={`${fmt(r.fora, 0)} ha`} sub={`${r.nFora} ${r.nFora === 1 ? "linha" : "linhas"}`} />
          <KpiCard titulo="Lançado à mão" valor={`${fmt(r.manual, 0)} ha`} sub={`${r.nManual} ${r.nManual === 1 ? "lançamento" : "lançamentos"}`} />
          <KpiCard titulo="Linhas na lista" valor={r.linhas.toLocaleString("pt-BR")} sub={`${dm(ini)} a ${dm(fim)}${fazServidor ? ` · ${FAZENDAS.find((x) => x.codigo === fazServidor)?.nome ?? fazServidor}` : ""}`} />
        </div>
      </div>

      {!datasOk && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Confira as datas: o período tem no máximo 62 dias.</p>}
      {q.isLoading && <p className="p-6 text-center text-sm text-muted-foreground">Carregando os dados das máquinas…</p>}
      {q.error && <p className="rounded-xl border border-destructive/40 p-4 text-sm text-destructive">Não foi possível carregar: {(q.error as Error).message}</p>}
      {datasOk && q.data && filtradas.length === 0 && (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          {base.length === 0 ? "Nenhuma operação nesse período." : "Nenhuma linha com esses filtros."}{" "}
          {base.length > 0 && temFiltro ? <button type="button" className="underline" onClick={limparFiltros}>Limpar filtros</button> : podeEditar && base.length === 0 ? "Se a máquina trabalhou e não enviou, use Lançar dados à mão." : null}
        </div>
      )}

      {filtradas.length > 0 && (celular ? (
        <div className="space-y-2">
          {podeEditar && selecionaveis.length > 0 && <label className="flex min-h-10 items-center gap-3 px-1 text-sm"><Checkbox checked={todas} onCheckedChange={marcarTodas} className="size-5" />Selecionar as {selecionaveis.length} linhas da lista</label>}
          {filtradas.slice(0, mostrar).map((l) => <CartaoLinha key={l.chave} l={l} marcada={marcadas.has(l.chave)} onMarcar={podeEditar && l.origem === "MAQUINA" ? () => marcar(l.chave) : undefined} acoes={<Acoes l={l} />} />)}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted text-xs text-muted-foreground">
              <tr>
                {podeEditar && <th className="w-10 px-3 py-2"><Checkbox checked={todas} onCheckedChange={marcarTodas} aria-label="Selecionar todas as linhas da lista" className="size-4 align-middle" /></th>}
                <Cab id="dia" ordem={ordem} setOrdem={setOrdem}>Dia</Cab><Cab id="talhao" ordem={ordem} setOrdem={setOrdem}>Talhão</Cab><th className="px-3 py-2 text-left font-medium">Operação</th>
                <Cab id="maquina" ordem={ordem} setOrdem={setOrdem}>Máquina e operador</Cab><Cab id="ha" direita ordem={ordem} setOrdem={setOrdem}>ha</Cab><th className="px-3 py-2 text-right font-medium">Horas</th>
                <th className="px-3 py-2 text-left font-medium">Situação</th>{podeEditar && <th className="px-3 py-2"><span className="sr-only">Ações</span></th>}
              </tr>
            </thead>
            <tbody>
              {filtradas.slice(0, mostrar).map((l) => {
                const apagada = estaFora(l);
                return (
                  <tr key={l.chave} className={cn("border-t align-top", marcadas.has(l.chave) && "bg-primary/10")}>
                    {podeEditar && <td className="px-3 py-2.5">{l.origem === "MAQUINA" && <Checkbox checked={marcadas.has(l.chave)} onCheckedChange={() => marcar(l.chave)} aria-label={`Selecionar ${l.talhao}, ${l.maquina}, ${dm(l.dia)}`} className="mt-0.5 size-4" />}</td>}
                    <td className={cn("whitespace-nowrap px-3 py-2 tabular-nums", apagada && "text-muted-foreground")}>{dm(l.dia)}</td>
                    <td className={cn("whitespace-nowrap px-3 py-2 font-semibold", apagada && "text-muted-foreground")}>{l.talhao || <span className="font-normal text-muted-foreground">Sem talhão</span>}</td>
                    <td className={cn("px-3 py-2", apagada && "text-muted-foreground")}>{nomeAtividade(l.atividade)}{l.cultura && nomeCultura(l.cultura) && ` · ${nomeCultura(l.cultura)}`}{l.item && <span className="block max-w-44 truncate text-xs text-muted-foreground" title={l.item}>{l.item}</span>}</td>
                    <td className={cn("px-3 py-2", apagada && "text-muted-foreground")}><Maquina l={l} />{l.operador && <span className="block max-w-56 truncate text-xs text-muted-foreground">{l.operador}</span>}</td>
                    <td className={cn("whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums", apagada && "text-muted-foreground line-through")}>{fmt(l.ha)}</td>
                    <td className={cn("whitespace-nowrap px-3 py-2 text-right tabular-nums", apagada && "text-muted-foreground")}>{l.horas == null ? "—" : fmt(l.horas)}</td>
                    <td className="min-w-40 px-3 py-2"><SituacaoTxt l={l} /></td>
                    {podeEditar && <td className="px-3 py-1.5"><div className="flex justify-end gap-1.5"><Acoes l={l} /></div></td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}
      {filtradas.length > mostrar && <div className="text-center"><Button variant="outline" className="h-11 bg-card md:h-9" onClick={() => setMostrar((m) => m + PASSO)}>Mostrar mais {Math.min(PASSO, filtradas.length - mostrar)} de {filtradas.length - mostrar}</Button></div>}

      {escolhidas.length > 0 && (
        <div className="no-print sticky bottom-3 z-20 flex flex-col gap-2 rounded-xl border border-secondary bg-secondary p-3 text-secondary-foreground shadow-lg sm:flex-row sm:items-center">
          <div className="flex flex-1 items-center justify-between gap-3 text-sm"><span><b>{escolhidas.length}</b> {escolhidas.length === 1 ? "linha" : "linhas"} · <b>{haPt(somaHa(escolhidas))} ha</b></span>
            <button type="button" className="min-h-10 px-1 text-xs underline underline-offset-2 md:min-h-8" onClick={() => setMarcadas(new Set())}>Limpar seleção</button></div>
          <div className="flex gap-2">
            {fora.length > 0 && <Button className="h-11 flex-1 bg-card text-foreground hover:bg-muted md:h-9" disabled={ocupado} onClick={() => voltar.mutate(fora)}><Undo2 />Voltar a contar{contando.length ? ` ${fora.length}` : ""}</Button>}
            {contando.length > 0 && <Button className="h-11 flex-1 md:h-9" disabled={ocupado} onClick={() => setMotivoDe(contando)}>Não contar{fora.length ? ` ${contando.length}` : ""}</Button>}
          </div>
        </div>
      )}

      <DialogoMotivo linhas={motivoDe} salvando={tirar.isPending} erro={tirar.error ? (tirar.error as Error).message : ""} onFechar={() => { setMotivoDe([]); tirar.reset(); }} onConfirmar={(motivo, obs) => tirar.mutate({ linhas: motivoDe, motivo, obs })} />
      <FinalizarTalhao aberto={finalizar} safra={safra} fazenda={fazenda} busca={talhao} onFechar={() => setFinalizar(false)} onLancar={setLanc} />
      <FormLancamento inicial={lanc} onFechar={() => setLanc(null)} />
      <FormPeriodo aberto={periodo} fazendaInicial={fazenda} onFechar={() => setPeriodo(false)} />
    </div>
  );
}

function Cab({ id, ordem, setOrdem, children, direita = false }: { id: Ordem; ordem: { por: Ordem; desc: boolean }; setOrdem: (o: { por: Ordem; desc: boolean }) => void; children: string; direita?: boolean }) {
  const ativo = ordem.por === id;
  return (
    <th className={cn("whitespace-nowrap px-3 py-2 font-medium", direita ? "text-right" : "text-left")} aria-sort={ativo ? (ordem.desc ? "descending" : "ascending") : "none"}>
      <button type="button" onClick={() => setOrdem({ por: id, desc: ativo ? !ordem.desc : id === "dia" || id === "ha" })} className={cn("inline-flex items-center gap-1 hover:text-foreground", ativo && "text-foreground")}>{children}{ativo && (ordem.desc ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />)}</button>
    </th>
  );
}

function Maquina({ l }: { l: LinhaAjuste }) {
  return <span className="inline-flex flex-wrap items-center gap-1.5">{l.maquina || (l.origem === "MANUAL" ? "Sem máquina definida" : "Máquina sem nome")}{l.parceiro && <Selo>Terceiro</Selo>}</span>;
}

function SituacaoTxt({ l }: { l: LinhaAjuste }) {
  const s = situacaoPt(l);
  const quem = l.ajustePor ? `${quemPt(l.ajustePor)}${l.ajusteEm ? `, ${quandoPt(l.ajusteEm)}` : ""}` : "";
  return (
    <div>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium"><i className="size-2 rounded-full" style={{ background: COR_TOM[s.tom] }} />{s.texto}</span>
      {s.detalhe && <span className="block text-xs text-muted-foreground">{s.detalhe}</span>}
      {(l.origem === "MANUAL" || (l.situacao === "DESCARTADO" && !l.ajusteRegra)) && l.observacao && <span className="block text-xs text-muted-foreground">{l.observacao}</span>}
      {quem && !l.ajusteRegra && <span className="block text-[11px] text-muted-foreground">{quem}</span>}
    </div>
  );
}

function CartaoLinha({ l, marcada, onMarcar, acoes }: { l: LinhaAjuste; marcada: boolean; onMarcar: (() => void) | undefined; acoes: React.ReactNode }) {
  const apagada = estaFora(l);
  return (
    <div className={cn("rounded-xl border bg-card p-3 shadow-sm", marcada && "border-secondary bg-primary/10")}>
      <div className="flex items-start gap-3">
        {onMarcar && <label className="-m-2 grid size-10 shrink-0 place-items-center"><Checkbox checked={marcada} onCheckedChange={onMarcar} aria-label={`Selecionar ${l.talhao}, ${l.maquina}, ${dm(l.dia)}`} className="size-5" /></label>}
        <div className={cn("min-w-0 flex-1", apagada && "text-muted-foreground")}>
          <div className="flex items-baseline justify-between gap-2"><span className="font-semibold text-secondary">{l.talhao || "Sem talhão"} <span className="text-xs font-normal text-muted-foreground">{dm(l.dia)}</span></span><span className={cn("shrink-0 font-semibold tabular-nums", apagada && "line-through")}>{fmt(l.ha)} ha</span></div>
          <div className="text-sm">{nomeAtividade(l.atividade)}{l.cultura && nomeCultura(l.cultura) && ` · ${nomeCultura(l.cultura)}`}{l.item && <span className="text-muted-foreground"> · {l.item}</span>}</div>
          <div className="mt-0.5 text-sm"><Maquina l={l} /></div>
          <div className="text-xs text-muted-foreground">{[l.operador, l.horas == null ? "" : `${fmt(l.horas)} h`].filter(Boolean).join(" · ")}</div>
          <div className="mt-1.5"><SituacaoTxt l={l} /></div>
        </div>
      </div>
      <div className="mt-2.5 flex gap-2 [&>*]:flex-1 empty:hidden">{acoes}</div>
    </div>
  );
}
