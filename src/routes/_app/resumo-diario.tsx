import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlarmClock, CalendarDays, Check, ChevronLeft, ChevronRight, FileDown, Siren } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Painel, fmt, fmtHa } from "@/components/gms/kit";
import { tituloPt } from "@/lib/alertas";
import { listGeoTalhoes, type GeoTalhao } from "@/lib/adubacao";
import { BarraFazenda } from "@/components/gms/barra-fazenda";
import { StatusOperacoes } from "@/components/status-operacoes";
import { listAndamento } from "@/lib/andamento";
import { abertosTexto, andamentoDoDia, descontarAte, faltaNoDia, faltaTexto, feitoTexto, pctTexto, rotuloAbertos, safraDoDia, talhoesTexto, tituloAndamento, geralDoDia, type AndamentoFazenda, type OperacaoGeral } from "@/lib/andamento-dia";
import { COR_JD } from "@/lib/brand";
import { imgMaquina, plataformaDe, svgTalhao } from "@/lib/icones-relatorio";
import { useFiltros } from "@/lib/filtros";
import { EVENTO_PDF, atenderPdfDiario } from "@/lib/pdf-pedido";
import { useEstadoDado } from "@/lib/pulso";
import { COR_OP, CSS_DIARIO, NOME_OP, ORDEM_OP, diaPorExtenso, horaCuiaba as hora, htmlRelatorioDiario, nomeOp, nomeRelatorioDiario } from "@/lib/relatorio-diario";
import { ehMovel, imprimirHtml } from "@/lib/relatorio-html";
import { META_USO, contraMedia, getResumoDia, hojeCuiaba, somaHa, somarDias, somarMotor, temDado, type MaquinaDia, type ResumoFazenda } from "@/lib/resumo-dia";
import { listTrabalhoDia } from "@/lib/trabalho";
import { SISTEMAS, detalheDia, listEconomiaSeletiva, resumir, useEconomiaSeletiva, type LinhaSeletiva } from "@/lib/seletiva";
import { hhmm } from "@/lib/utilizacao";
import { cn } from "@/lib/utils";

interface Busca { dia?: string; fazenda?: string }
export const Route = createFileRoute("/_app/resumo-diario")({
  validateSearch: (s: Record<string, unknown>): Busca => ({
    ...(/^\d{4}-\d{2}-\d{2}$/.test(String(s["dia"] ?? "")) ? { dia: String(s["dia"]) } : {}),
    ...(/^[A-Z]{2}$/.test(String(s["fazenda"] ?? "")) ? { fazenda: String(s["fazenda"]) } : {}),
  }),
  head: () => ({ meta: [{ title: "Relatório diário — VAR GMS" }, { name: "description", content: "O que cada fazenda fez no dia: área, talhões, máquinas e alertas." }] }),
  component: RelatorioDiario,
});

const curto = (m: string) => m.split(" - ")[0]!;
const abreviado = (d: string) => { const [sem, resto] = diaPorExtenso(d).split(", "); return `${sem!.slice(0, 3)}, ${resto}`; };
interface Curso { curso: AndamentoFazenda[]; geral: OperacaoGeral[] }
/** Antes do fim do expediente o dia ainda está pela metade: comparar com a média enganaria. */
const FIM_EXPEDIENTE = 18;
const horaAgora = () => Number(new Date().toLocaleTimeString("sv-SE", { timeZone: "America/Cuiaba" }).slice(0, 2));

function RelatorioDiario() {
  const { dia: pedido, fazenda: pedida } = Route.useSearch();
  const nav = useNavigate({ from: Route.fullPath });
  const f = useFiltros();
  const qc = useQueryClient();
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState(false);
  const [direto, setDireto] = useState(false);
  const hoje = hojeCuiaba(), ontem = somarDias(hoje, -1), dia = pedido && pedido <= hoje ? pedido : ontem;
  const dado = useEstadoDado();
  const ultimo = dado.ate ? dado.ate.toLocaleDateString("sv-SE", { timeZone: "America/Cuiaba" }) : null;
  const ate = dia === hoje && ultimo === hoje ? hora(dado.ate!.toISOString()) : null;
  const comparar = dia < hoje || horaAgora() >= FIM_EXPEDIENTE;

  // quem chega pela notificação cai na fazenda dela; depois disso vale a escolha da tela
  useEffect(() => {
    if (!pedida) return;
    if (f.fazendas.some((x) => x.codigo === pedida)) f.set({ fazenda: pedida });
    void nav({ search: { dia }, replace: true });
  }, [pedida]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = useQuery({ queryKey: ["resumo-dia", dia], queryFn: () => getResumoDia(dia), staleTime: dia < somarDias(hoje, -2) ? 3_600_000 : 300_000 });
  const escolher = (rs: ResumoFazenda[]) => rs.filter((r) => (!f.fazenda || r.fazenda === f.fazenda) && temDado(r));
  const and = useQuery({ queryKey: ["andamento", safraDoDia(dia)], queryFn: () => listAndamento(safraDoDia(dia)) });
  const cursoDe = async (novo: boolean) => {
    const safra = safraDoDia(dia), l = await qc.fetchQuery({ queryKey: ["andamento", safra], queryFn: () => listAndamento(safra), staleTime: novo ? 0 : 300_000 });
    const fim = descontarAte(l, dia), ini = somarDias(dia, 1);
    const curso = andamentoDoDia(l, fim ? await qc.fetchQuery({ queryKey: ["trabalho-dia", ini, fim], queryFn: () => listTrabalhoDia(ini, fim), staleTime: 300_000 }) : [], dia);
    return { curso, geral: geralDoDia(l, curso, dia) };
  };
  const curso = useQuery({ queryKey: ["andamento", "curso", dia, and.dataUpdatedAt], queryFn: () => cursoDe(false), enabled: !!and.data, placeholderData: (a: Curso | undefined, q0) => (q0?.queryKey[2] === dia ? a : undefined) });
  const linhas = faltaNoDia(escolher(q.data ?? []), curso.data?.curso ?? []);
  const geo = useQuery({ queryKey: ["geo-talhoes"], queryFn: listGeoTalhoes, staleTime: 3600_000, retry: 1 });
  const sel = useEconomiaSeletiva(dia, dia);
  const ir = (d: string) => { setErro(false); void nav({ search: { dia: d } }); };

  async function gerar() {
    setGerando(true); setErro(false);
    try {
      // no próprio dia busca de novo, para sair com o que a máquina acabou de mandar
      const rs = escolher(await qc.fetchQuery({ queryKey: ["resumo-dia", dia], queryFn: () => getResumoDia(dia), staleTime: dia === hoje ? 0 : 300_000 }));
      if (!rs.length) return;
      // sem o desenho dos talhões o relatório sai do mesmo jeito, só sem as figuras
      const contornos = geo.data ?? await qc.fetchQuery({ queryKey: ["geo-talhoes"], queryFn: listGeoTalhoes, staleTime: 3600_000 }).catch(() => [] as GeoTalhao[]);
      // sem o andamento o relatório também sai, só sem o total da fazenda
      const { curso: andamento, geral } = await cursoDe(dia === hoje).catch((): Curso => ({ curso: [], geral: [] }));
      const seletiva = await qc.fetchQuery({ queryKey: ["economia-seletiva", dia, dia], queryFn: () => listEconomiaSeletiva(dia, dia), staleTime: dia === hoje ? 0 : 300_000 }).catch((): LinhaSeletiva[] => []);
      const escopo = rs.length === 1 ? `Fazenda ${rs[0]!.nome}` : f.limitado ? "Suas fazendas" : "Todas as fazendas";
      const geradoEm = new Date().toLocaleString("pt-BR", { timeZone: "America/Cuiaba", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
      imprimirHtml(htmlRelatorioDiario(faltaNoDia(rs, andamento), { dia, ate, comparar, geradoEm, escopo, andamento, geral, geo: contornos, seletiva }), nomeRelatorioDiario(escopo, dia), CSS_DIARIO);
    } catch { setErro(true); } finally { setGerando(false); }
  }

  // veio da notificação, no celular: o PDF começa a ser montado sem precisar tocar em mais nada
  useEffect(() => {
    const ver = () => { if (atenderPdfDiario() && ehMovel()) setDireto(true); };
    ver(); window.addEventListener(EVENTO_PDF, ver);
    return () => window.removeEventListener(EVENTO_PDF, ver);
  }, []);
  const pronto = direto && !pedida && !q.isFetching && !gerando;
  useEffect(() => {
    if (!pronto) return;
    setDireto(false);
    if (linhas.length) void gerar();
  }, [pronto]); // eslint-disable-line react-hooks/exhaustive-deps

  const pilula = (on: boolean) => cn("h-10 shrink-0 rounded-full border px-4 text-sm font-medium", on ? "border-secondary bg-secondary text-secondary-foreground" : "bg-background");
  return (
    <div>
      <PageHeader title="Relatório diário" />

      <section className="no-print mb-4 rounded-xl border bg-card p-3 shadow-sm sm:p-4" aria-label="Escolher o dia e a fazenda">
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => ir(hoje)} aria-pressed={dia === hoje} className={pilula(dia === hoje)}>Hoje</button>
          <button onClick={() => ir(ontem)} aria-pressed={dia === ontem} className={pilula(dia === ontem)}>Ontem</button>
          <div className="flex min-w-0 flex-1 basis-52 items-center rounded-full border bg-background sm:max-w-xs">
            <button onClick={() => ir(somarDias(dia, -1))} aria-label="Dia anterior" className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-muted"><ChevronLeft className="size-5" /></button>
            <label className="relative flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 text-sm font-semibold text-secondary"><CalendarDays className="size-4 shrink-0 opacity-70" /><span className="truncate">{abreviado(dia)}</span>
              <input type="date" value={dia} max={hoje} min="2026-09-01" onChange={(e) => e.target.value && ir(e.target.value)} aria-label="Escolher o dia" className="absolute inset-0 size-full cursor-pointer opacity-0" />
            </label>
            <button onClick={() => ir(somarDias(dia, 1))} disabled={dia >= hoje} aria-label="Próximo dia" className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-muted disabled:opacity-30"><ChevronRight className="size-5" /></button>
          </div>
        </div>
        {f.fazendas.length > 1 && (
          <div className="-mx-3 mt-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0">
            {[{ codigo: "", nome: f.limitado ? "Minhas fazendas" : "Todas as fazendas" }, ...f.fazendas].map((x) => <button key={x.codigo} aria-pressed={f.fazenda === x.codigo} onClick={() => f.set({ fazenda: x.codigo })} className={pilula(f.fazenda === x.codigo)}>{x.nome}</button>)}
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button onClick={() => void gerar()} disabled={!linhas.length || gerando} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary px-6 text-base font-semibold text-primary-foreground shadow-sm disabled:opacity-50 sm:w-auto"><FileDown className="size-5" />{gerando ? "Gerando…" : `Gerar relatório${f.fazenda ? ` da ${f.rotuloFazenda}` : ""}`}</button>
          {ate && <span className="text-sm text-muted-foreground">Com dados até {ate}</span>}
          {erro && <span className="text-sm text-destructive" role="alert">Não consegui gerar agora. Tente de novo em instantes.</span>}
        </div>
      </section>

      {q.isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p>
        : q.error ? <p className="text-sm text-destructive">Relatório indisponível agora. O VAR tenta de novo sozinho.</p>
        : !linhas.length ? (
          <div className="flex flex-col items-center rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
            <img src="/var-agronomo-cabine.webp" alt="" className="mb-3 h-40" />
            {ultimo && dia > ultimo ? "A John Deere ainda não enviou dados deste dia." : "Nenhuma operação registrada neste dia."}
            {ultimo && dia > ultimo && <button onClick={() => ir(ultimo)} className="mt-3 block h-10 rounded-md bg-secondary px-4 font-medium text-secondary-foreground">Ver {ultimo.split("-").reverse().slice(0, 2).join("/")}, último dia com dados</button>}
          </div>
        ) : (
          <div className="space-y-4">
            {linhas.length > 1 && !!curso.data?.geral.length && <StatusOperacoes ops={curso.data.geral} nomeDe={(z) => f.fazendas.find((x) => x.codigo === z)?.nome ?? z} rotuloDia={dia === hoje ? "hoje" : "no dia"} abrir={(z) => f.set({ fazenda: z })}
              noDia={(a) => linhas.find((r) => r.fazenda === a.fazenda)?.atividades.reduce((t, x) => t + (x.atividade === a.atividade && x.cultura.split("_")[0] === a.cultura ? x.ha : 0), 0) ?? 0} />}
            {linhas.length > 1 && <Comparativo linhas={linhas} abrir={(z) => f.set({ fazenda: z })} />}
            {linhas.map((r) => <Fazenda key={r.fazenda} r={r} seletiva={(sel.data ?? []).filter((x) => x.fazenda === r.fazenda)} comparar={comparar} geo={geo.data ?? VAZIO} curso={(curso.data?.curso ?? []).filter((a) => a.fazenda === r.fazenda)} />)}
          </div>
        )}
    </div>
  );
}

const corUso = (v: number | null) => (v == null ? undefined : Math.round(v) >= META_USO ? "#3E5923" : v >= 50 ? "#8A5A00" : "#C23B22");

function Comparativo({ linhas, abrir }: { linhas: ResumoFazenda[]; abrir: (f: string) => void }) {
  const ops = ORDEM_OP.filter((o) => linhas.some((r) => somaHa(r, o) > 0));
  const total = somarMotor(linhas.flatMap((r) => r.maquinas)), graves = linhas.reduce((t, r) => t + r.alertas.length, 0);
  const td = "px-3 py-2.5 text-right tabular-nums";
  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="bg-secondary text-xs text-secondary-foreground"><th className="px-3 py-2.5 text-left font-semibold">Fazenda</th>{ops.map((o) => <th key={o} className="px-3 py-2.5 text-right font-semibold">{NOME_OP[o]} (ha)</th>)}<th className="px-3 py-2.5 text-right font-semibold">Utilização</th><th className="px-3 py-2.5 text-right font-semibold">Alertas graves</th></tr></thead>
          <tbody>
            {linhas.map((r) => { const m = somarMotor(r.maquinas); return (
              <tr key={r.fazenda} onClick={() => abrir(r.fazenda)} className="cursor-pointer border-t hover:bg-muted/50">
                <td className="whitespace-nowrap px-3 py-2.5 font-medium">{r.nome}</td>
                {ops.map((o) => { const v = somaHa(r, o); return <td key={o} className={td}>{v > 0 ? fmtHa(v) : <span className="text-muted-foreground">—</span>}</td>; })}
                <td className={cn(td, "font-semibold")} style={{ color: corUso(m.uso) }}>{m.uso == null ? "—" : `${fmt(m.uso, 0)}%`}</td>
                <td className={td}>{r.alertas.length ? <b className="text-[#C23B22]">{r.alertas.length}</b> : <span className="text-muted-foreground">0</span>}</td>
              </tr>); })}
            <tr className="border-t-2 bg-muted/60 font-semibold"><td className="px-3 py-2.5">Total</td>{ops.map((o) => <td key={o} className={td}>{fmtHa(linhas.reduce((t, r) => t + somaHa(r, o), 0))}</td>)}<td className={td}>{total.uso == null ? "—" : `${fmt(total.uso, 0)}%`}</td><td className={td}>{graves}</td></tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

const VAZIO: GeoTalhao[] = [];
/** Desenho gerado pelo próprio VAR (só números e cores), igual ao do PDF. */
const Figura = ({ svg, className }: { svg: string; className?: string }) => <span className={cn("shrink-0 leading-[0]", className)} dangerouslySetInnerHTML={{ __html: svg }} />;

/** Total da fazenda no plantio e na colheita em curso. */
function EmCurso({ a }: { a: AndamentoFazenda }) {
  const cor = COR_OP[a.atividade] ?? "#7F7F7F";
  return (
    <div className="relative overflow-hidden rounded-xl border bg-card p-4 pl-5 shadow-sm">
      <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: cor }} />
      <div className="text-xs font-medium text-muted-foreground">{tituloAndamento(a)}</div>
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3"><span className="text-3xl font-bold tracking-tight text-secondary">{pctTexto(a.pct)}</span><b className="text-lg" style={{ color: a.falta < 0.5 ? "#3E5923" : "#8A5A00" }}>{faltaTexto(a)}</b></div>
      <div className="mt-2"><BarraFazenda fazenda={a.fazenda} pct={a.pct} /></div>
      <div className="mt-2 flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground"><span>{feitoTexto(a)}</span><span>{talhoesTexto(a)}</span></div>
      {a.abertos.length > 0 && <div className="mt-2 border-t pt-2 text-sm"><span className="text-muted-foreground">{rotuloAbertos(a)}: </span><b>{abertosTexto(a)}</b></div>}
    </div>
  );
}

/** Operações de pulverização seletiva do dia na fazenda, com a economia de cada máquina. */
function Seletiva({ linhas }: { linhas: LinhaSeletiva[] }) {
  const t = resumir(linhas), pct = (v: number | null) => (v == null ? "—" : `${fmt(v, 1)}%`);
  return (
    <Painel titulo={`Pulverização seletiva · ${fmt(t.litrosEconomizados, 0)} L economizados (${pct(t.economiaPct)})`}>
      <div className={cn("grid gap-3", linhas.length > 1 && "lg:grid-cols-2")}>
        {linhas.map((l) => { const d = detalheDia(l), s = SISTEMAS[d.sistema]; return (
          <div key={`${d.maquina}${d.sistema}`} className="rounded-lg border border-l-4 p-3" style={{ borderLeftColor: s.cor, background: s.fundo }}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3"><b>{d.maquina}</b><span className="text-sm font-semibold" style={{ color: s.cor }}>{s.nome}</span></div>
            <div className="text-xs text-muted-foreground">{d.talhoes}</div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2"><span className="text-2xl font-bold" style={{ color: s.cor }}>{pct(d.economiaPct)}</span><span className="text-sm">{fmt(d.litrosEconomizados, 0)} L de economia</span></div>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm sm:grid-cols-3">
              {([["Área", `${fmtHa(d.ha)} ha`], ["Aplicada", `${fmtHa(d.haAplicada)} ha`], ["Horas", fmt(d.horas, 1)], ["Taxa alvo", d.taxaAlvo == null ? "—" : `${fmt(d.taxaAlvo, 0)} L/ha`], ["Taxa média", d.taxaMedia == null ? "—" : `${fmt(d.taxaMedia, 1)} L/ha`], ["Calda usada", `${fmt(d.litros, 0)} L`]] as const).map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-medium tabular-nums">{v}</dd></div>)}
            </dl>
          </div>); })}
      </div>
    </Painel>
  );
}

function Fazenda({ r, comparar, geo, curso, seletiva }: { r: ResumoFazenda; comparar: boolean; geo: GeoTalhao[]; curso: AndamentoFazenda[]; seletiva: LinhaSeletiva[] }) {
  const m = somarMotor(r.maquinas);
  const ociosas = r.maquinas.filter((x) => x.ociosoS >= 1800).sort((a, b) => b.ociosoS - a.ociosoS).slice(0, 5);
  const colheu = new Set(r.colheita.map((c) => c.maquina)), plataforma = plataformaDe(r.atividades);
  const tarde = r.colheita.filter((c) => c.ini != null).sort((a, b) => b.ini! - a.ini!);
  return (
    <section className="space-y-3">
      <h2 className="pt-2 text-xl font-bold text-secondary">Fazenda {r.nome}</h2>
      {curso.length > 0 && <div className={cn("grid gap-3", curso.length > 1 && "lg:grid-cols-2")}>{curso.map((a) => <EmCurso key={`${a.atividade}${a.cultura}`} a={a} />)}</div>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {r.atividades.map((a) => { const d = comparar ? contraMedia(a) : null; return (
          <div key={`${a.atividade}${a.cultura}`} className="relative overflow-hidden rounded-xl border bg-card p-4 pl-5 shadow-sm">
            <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: COR_OP[a.atividade] ?? "#7F7F7F" }} />
            <div className="text-xs font-medium text-muted-foreground">{nomeOp(a.atividade, a.cultura)}</div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2"><span className="text-2xl font-bold tracking-tight text-secondary">{fmtHa(a.ha)} ha</span>
              {d != null && <span className="text-xs font-semibold" style={{ color: d >= 0 ? "#3E5923" : "#C23B22" }}>{d === 0 ? "igual à" : `${d > 0 ? "▲" : "▼"} ${Math.abs(d)}% ${d > 0 ? "acima" : "abaixo"} da`} média de 7 dias</span>}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">{a.maquinas} {a.maquinas === 1 ? "máquina" : "máquinas"} · {hora(a.ini)} às {hora(a.fim)}</div>
          </div>); })}
        {m.motorS > 0 && (
          <div className="rounded-xl border bg-card p-4 shadow-sm">
            <div className="text-xs font-medium text-muted-foreground">Utilização das máquinas</div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2"><span className="text-2xl font-bold tracking-tight" style={{ color: corUso(m.uso) }}>{fmt(m.uso, 0)}%</span><span className="text-xs text-muted-foreground">meta {META_USO}%</span></div>
            <BarraMotor m={m} className="mt-2" />
            <div className="mt-1.5 text-xs text-muted-foreground">{m.maquinas} {m.maquinas === 1 ? "máquina" : "máquinas"} · {hhmm(m.ociosoS)} paradas ligadas{m.litrosOcioso >= 1 ? `\u00a0(${fmt(m.litrosOcioso, 0)}\u00a0L)` : ""}</div>
          </div>
        )}
      </div>

      {r.alertas.length > 0 && (
        <div className="rounded-xl border border-[#C23B22]/40 bg-[#FBE9E5] p-4">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-[#8F2A16]"><Siren className="size-4" />{r.alertas.length === 1 ? "1 alerta grave" : `${r.alertas.length} alertas graves`}</div>
          <ul className="space-y-1.5 text-sm">{r.alertas.map((a, i) => <li key={i} className="flex flex-wrap gap-x-2"><b>{curto(a.maquina)}</b><span className="min-w-0">{tituloPt(a.descricao).texto}</span><span className="text-muted-foreground">{hora(a.inicio)}{a.vezes > 1 ? ` · ${a.vezes} vezes` : ""}</span></li>)}</ul>
        </div>
      )}

      {seletiva.length > 0 && <Seletiva linhas={seletiva} />}

      <div className="grid gap-3 lg:grid-cols-2">
        {r.talhoes.length > 0 && (
          <Painel titulo="Talhões trabalhados">
            <ul className="-my-1.5 divide-y text-sm">
              {r.talhoes.map((t) => { const fig = svgTalhao(geo, r.fazenda, t.talhao, t.atividade, 34, 28); return (
                <li key={`${t.talhao}${t.atividade}${t.cultura}`} className="flex items-center gap-3 py-2">
                  {fig ? <Figura svg={fig} /> : <span className="size-2.5 shrink-0 rounded-full" style={{ background: COR_OP[t.atividade] ?? "#7F7F7F" }} />}
                  <span className="min-w-0 flex-1"><b>{t.talhao}</b> <span className="text-muted-foreground">{NOME_OP[t.atividade] ?? t.atividade}</span></span>
                  {t.concluido ? <span className="inline-flex items-center gap-1 rounded-full bg-primary/25 px-2 py-0.5 text-xs font-semibold text-secondary"><Check className="size-3" />Concluído</span>
                    : t.falta != null && t.falta >= 2 ? <span className="text-xs text-muted-foreground">faltam {fmtHa(t.falta)} ha</span> : null}
                  <span className="w-16 shrink-0 text-right font-semibold tabular-nums">{fmtHa(t.ha)} ha</span>
                </li>
              ); })}
            </ul>
          </Painel>
        )}
        {ociosas.length > 0 && (
          <Painel titulo="Mais tempo paradas com o motor ligado" className={r.talhoes.length ? "" : "lg:col-span-2"}>
            <ul className="space-y-3 text-sm">
              {ociosas.map((x) => (
                <li key={x.maquina}>
                  <div className="mb-1 flex items-baseline justify-between gap-3"><span className="flex min-w-0 items-center gap-2 font-medium"><Figura className="w-14 text-center" svg={imgMaquina(x.maquina, x.tipo, 56, 24, colheu.has(x.maquina) ? plataforma : null)} /><span className="truncate">{x.maquina}</span></span><span className="shrink-0 tabular-nums"><b style={{ color: "#B4590B" }}>{hhmm(x.ociosoS)}</b><span className="text-muted-foreground"> de {hhmm(x.motorS)}</span></span></div>
                  <BarraMotor m={x} />
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {([["Trabalhando", COR_JD.trabalho], ["Deslocando", COR_JD.transporte], ["Parada ligada", COR_JD.ocioso]] as const).map(([t, c]) => <span key={t} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: c }} />{t}</span>)}
            </div>
          </Painel>
        )}
        {tarde.length > 0 && (
          <Painel titulo={<span className="inline-flex items-center gap-2"><AlarmClock className="size-4" />Hora em que cada colheitadeira começou</span>} className="lg:col-span-2">
            <ul className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 xl:grid-cols-3">
              {tarde.map((c) => <li key={c.maquina} className="flex items-center justify-between gap-3 border-b pb-1.5"><span className="flex min-w-0 items-center gap-2"><Figura className="w-14 text-center" svg={imgMaquina(c.maquina, "Combine", 56, 24, plataforma)} /><span className="min-w-0 leading-tight"><span className="block truncate">{c.maquina}</span>{c.parceiro && <span className="block text-xs text-muted-foreground">terceiro</span>}</span></span><span className="shrink-0 tabular-nums"><b style={{ color: c.ini! >= 11 ? "#C23B22" : "#3E5923" }}>{c.ini}h</b><span className="text-muted-foreground"> · {fmtHa(c.ha)} ha</span></span></li>)}
            </ul>
          </Painel>
        )}
      </div>
    </section>
  );
}

function BarraMotor({ m, className }: { m: Pick<MaquinaDia, "trabS" | "transpS" | "ociosoS" | "motorS">; className?: string }) {
  const p = (v: number) => `${m.motorS > 0 ? (100 * v) / m.motorS : 0}%`;
  return (
    <div className={cn("flex h-2.5 overflow-hidden rounded-full bg-muted", className)}>
      <span style={{ width: p(m.trabS), background: COR_JD.trabalho }} /><span style={{ width: p(m.transpS), background: COR_JD.transporte }} /><span style={{ width: p(m.ociosoS), background: COR_JD.ocioso }} />
    </div>
  );
}
