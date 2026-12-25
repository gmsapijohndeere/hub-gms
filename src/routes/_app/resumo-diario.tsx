import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlarmClock, Check, ChevronLeft, ChevronRight, FileDown, Siren } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Painel, fmt } from "@/components/gms/kit";
import { imprimirElemento } from "@/components/export-pdf";
import { abrirJanelaImpressao } from "@/lib/relatorio-html";
import { nomeCultura } from "@/lib/ajustes";
import { tituloPt } from "@/lib/alertas";
import { COR_JD } from "@/lib/brand";
import { useFiltros } from "@/lib/filtros";
import { useEstadoDado } from "@/lib/pulso";
import { META_USO, contraMedia, getResumoDia, hojeCuiaba, somaHa, somarDias, somarMotor, temDado, type MaquinaDia, type ResumoFazenda } from "@/lib/resumo-dia";
import { hhmm } from "@/lib/utilizacao";
import { cn } from "@/lib/utils";

interface Busca { dia?: string; fazenda?: string }
export const Route = createFileRoute("/_app/resumo-diario")({
  validateSearch: (s: Record<string, unknown>): Busca => ({
    ...(/^\d{4}-\d{2}-\d{2}$/.test(String(s["dia"] ?? "")) ? { dia: String(s["dia"]) } : {}),
    ...(/^[A-Z]{2}$/.test(String(s["fazenda"] ?? "")) ? { fazenda: String(s["fazenda"]) } : {}),
  }),
  head: () => ({ meta: [{ title: "Resumo diário — HUB GMS" }, { name: "description", content: "O que cada fazenda fez no dia: área, talhões, máquinas e alertas." }] }),
  component: ResumoDiario,
});

const NOME: Record<string, string> = { COLHEITA: "Colheita", PLANTIO: "Plantio", PULVERIZACAO: "Pulverização", FERTILIZANTE: "Adubação", PREPARO_SOLO: "Preparo de solo" };
const COR: Record<string, string> = { COLHEITA: "#E1B75A", PLANTIO: "#A0C64B", PULVERIZACAO: "#3E5923", FERTILIZANTE: "#6D4B16", PREPARO_SOLO: "#251C10" };
const ORDEM = Object.keys(NOME);
const hora = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Cuiaba" }) : "—");
const curto = (m: string) => m.split(" - ")[0]!;
const porExtenso = (d: string) => { const t = new Date(`${d}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", timeZone: "UTC" }); return t[0]!.toUpperCase() + t.slice(1); };
const abreviado = (d: string) => { const [sem, resto] = porExtenso(d).split(", "); return `${sem!.slice(0, 3)}, ${resto}`; };

function ResumoDiario() {
  const { dia: pedido, fazenda: pedida } = Route.useSearch();
  const nav = useNavigate({ from: Route.fullPath });
  const f = useFiltros();
  const area = useRef<HTMLDivElement>(null);
  const hoje = hojeCuiaba(), dia = pedido && pedido <= hoje ? pedido : somarDias(hoje, -1);
  const dado = useEstadoDado();
  const ultimo = dado.ate ? dado.ate.toLocaleDateString("sv-SE", { timeZone: "America/Cuiaba" }) : null;

  // quem chega pela notificação cai na fazenda dela; depois disso vale o filtro do topo
  useEffect(() => {
    if (!pedida) return;
    if (f.fazendas.some((x) => x.codigo === pedida)) f.set({ fazenda: pedida });
    void nav({ search: { dia }, replace: true });
  }, [pedida]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = useQuery({ queryKey: ["resumo-dia", dia], queryFn: () => getResumoDia(dia), staleTime: dia < somarDias(hoje, -2) ? 3_600_000 : 300_000 });
  const todas = (q.data ?? []).filter((r) => !f.fazenda || r.fazenda === f.fazenda), linhas = todas.filter(temDado);
  const ir = (d: string) => void nav({ search: { dia: d } });
  const pdf = () => { if (area.current) imprimirElemento(area.current, "Resumo diário", `${porExtenso(dia)} · ${f.fazenda ? f.rotuloFazenda : f.limitado ? "suas fazendas" : "todas as fazendas"}`, abrirJanelaImpressao()); };

  return (
    <div>
      <PageHeader title="Resumo diário" />

      <div className="no-print mb-4 flex items-stretch gap-2">
      <div className="flex flex-1 items-center gap-1 rounded-xl border bg-card p-1 shadow-sm sm:flex-none">
        <button onClick={() => ir(somarDias(dia, -1))} aria-label="Dia anterior" className="grid size-10 shrink-0 place-items-center rounded-lg hover:bg-muted"><ChevronLeft className="size-5" /></button>
        <label className="relative flex-1 cursor-pointer px-2 text-center text-sm font-semibold text-secondary sm:min-w-64">
          <span className="hidden sm:inline">{porExtenso(dia)}</span><span className="sm:hidden">{abreviado(dia)}</span>
          <input type="date" value={dia} max={hoje} min="2026-09-01" onChange={(e) => e.target.value && ir(e.target.value)} aria-label="Escolher o dia" className="absolute inset-0 size-full cursor-pointer opacity-0" />
        </label>
        <button onClick={() => ir(somarDias(dia, 1))} disabled={dia >= hoje} aria-label="Próximo dia" className="grid size-10 shrink-0 place-items-center rounded-lg hover:bg-muted disabled:opacity-30"><ChevronRight className="size-5" /></button>
      </div>
      <button onClick={pdf} disabled={!linhas.length} aria-label="Exportar PDF" className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-secondary px-3.5 text-sm font-medium text-secondary-foreground shadow-sm disabled:opacity-50"><FileDown className="size-5" /><span className="hidden sm:inline">Exportar PDF</span></button>
      </div>

      {q.isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p>
        : q.error ? <p className="text-sm text-destructive">Resumo indisponível agora. O Hub tenta de novo sozinho.</p>
        : !linhas.length ? (
          <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
            {ultimo && dia > ultimo ? "A John Deere ainda não enviou dados deste dia." : "Nenhuma operação registrada neste dia."}
            {ultimo && dia > ultimo && <button onClick={() => ir(ultimo)} className="mt-3 block h-10 rounded-md bg-secondary px-4 font-medium text-secondary-foreground">Ver {ultimo.split("-").reverse().slice(0, 2).join("/")}, último dia com dados</button>}
          </div>
        ) : (
          <div ref={area} className="space-y-4">
            {linhas.length > 1 && <Comparativo linhas={linhas} abrir={(z) => f.set({ fazenda: z })} />}
            {linhas.map((r) => <Fazenda key={r.fazenda} r={r} titulo={linhas.length > 1} />)}
          </div>
        )}
    </div>
  );
}

const corUso = (v: number | null) => (v == null ? undefined : Math.round(v) >= META_USO ? "#3E5923" : v >= 50 ? "#8A5A00" : "#C23B22");

function Comparativo({ linhas, abrir }: { linhas: ResumoFazenda[]; abrir: (f: string) => void }) {
  const ops = ORDEM.filter((o) => linhas.some((r) => somaHa(r, o) > 0));
  const total = somarMotor(linhas.flatMap((r) => r.maquinas)), graves = linhas.reduce((t, r) => t + r.alertas.length, 0);
  const td = "px-3 py-2.5 text-right tabular-nums";
  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="bg-secondary text-xs text-secondary-foreground"><th className="px-3 py-2.5 text-left font-semibold">Fazenda</th>{ops.map((o) => <th key={o} className="px-3 py-2.5 text-right font-semibold">{NOME[o]} (ha)</th>)}<th className="px-3 py-2.5 text-right font-semibold">Utilização</th><th className="px-3 py-2.5 text-right font-semibold">Alertas graves</th></tr></thead>
          <tbody>
            {linhas.map((r) => { const m = somarMotor(r.maquinas); return (
              <tr key={r.fazenda} onClick={() => abrir(r.fazenda)} className="cursor-pointer border-t hover:bg-muted/50">
                <td className="whitespace-nowrap px-3 py-2.5 font-medium">{r.nome}</td>
                {ops.map((o) => { const v = somaHa(r, o); return <td key={o} className={td}>{v > 0 ? fmt(v, 0) : <span className="text-muted-foreground">—</span>}</td>; })}
                <td className={cn(td, "font-semibold")} style={{ color: corUso(m.uso) }}>{m.uso == null ? "—" : `${fmt(m.uso, 0)}%`}</td>
                <td className={td}>{r.alertas.length ? <b className="text-[#C23B22]">{r.alertas.length}</b> : <span className="text-muted-foreground">0</span>}</td>
              </tr>); })}
            <tr className="border-t-2 bg-muted/60 font-semibold"><td className="px-3 py-2.5">Total</td>{ops.map((o) => <td key={o} className={td}>{fmt(linhas.reduce((t, r) => t + somaHa(r, o), 0), 0)}</td>)}<td className={td}>{total.uso == null ? "—" : `${fmt(total.uso, 0)}%`}</td><td className={td}>{graves}</td></tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Fazenda({ r, titulo }: { r: ResumoFazenda; titulo: boolean }) {
  const m = somarMotor(r.maquinas);
  const ociosas = r.maquinas.filter((x) => x.ociosoS >= 1800).sort((a, b) => b.ociosoS - a.ociosoS).slice(0, 5);
  const tarde = r.colheita.filter((c) => c.ini != null).sort((a, b) => b.ini! - a.ini!);
  return (
    <section className="space-y-3">
      {titulo && <h2 className="pt-2 text-lg font-bold text-secondary">{r.nome}</h2>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {r.atividades.map((a) => { const d = contraMedia(a); return (
          <div key={`${a.atividade}${a.cultura}`} className="relative overflow-hidden rounded-xl border bg-card p-4 pl-5 shadow-sm">
            <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: COR[a.atividade] ?? "#7F7F7F" }} />
            <div className="text-xs font-medium text-muted-foreground">{NOME[a.atividade] ?? a.atividade}{a.cultura ? ` de ${nomeCultura(a.cultura).toLowerCase()}` : ""}</div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2"><span className="text-2xl font-bold tracking-tight text-secondary">{fmt(a.ha, 0)} ha</span>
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

      <div className="grid gap-3 lg:grid-cols-2">
        {r.talhoes.length > 0 && (
          <Painel titulo="Talhões trabalhados">
            <ul className="-my-1.5 divide-y text-sm">
              {r.talhoes.map((t) => (
                <li key={`${t.talhao}${t.atividade}${t.cultura}`} className="flex items-center gap-3 py-2">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: COR[t.atividade] ?? "#7F7F7F" }} />
                  <span className="min-w-0 flex-1"><b>{t.talhao}</b> <span className="text-muted-foreground">{NOME[t.atividade] ?? t.atividade}</span></span>
                  {t.concluido ? <span className="inline-flex items-center gap-1 rounded-full bg-primary/25 px-2 py-0.5 text-xs font-semibold text-secondary"><Check className="size-3" />Concluído</span>
                    : t.falta != null && t.falta >= 2 ? <span className="text-xs text-muted-foreground">faltam {fmt(t.falta, 0)} ha</span> : null}
                  <span className="w-16 shrink-0 text-right font-semibold tabular-nums">{fmt(t.ha, 0)} ha</span>
                </li>
              ))}
            </ul>
          </Painel>
        )}
        {ociosas.length > 0 && (
          <Painel titulo="Mais tempo paradas com o motor ligado" className={r.talhoes.length ? "" : "lg:col-span-2"}>
            <ul className="space-y-3 text-sm">
              {ociosas.map((x) => (
                <li key={x.maquina}>
                  <div className="mb-1 flex items-baseline justify-between gap-3"><span className="min-w-0 truncate font-medium">{x.maquina}</span><span className="shrink-0 tabular-nums"><b style={{ color: "#B4590B" }}>{hhmm(x.ociosoS)}</b><span className="text-muted-foreground"> de {hhmm(x.motorS)}</span></span></div>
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
              {tarde.map((c) => <li key={c.maquina} className="flex items-baseline justify-between gap-3 border-b pb-1.5"><span className="min-w-0 truncate">{c.maquina}{c.parceiro ? <span className="text-muted-foreground"> · terceiro</span> : ""}</span><span className="shrink-0 tabular-nums"><b style={{ color: c.ini! >= 11 ? "#C23B22" : "#3E5923" }}>{c.ini}h</b><span className="text-muted-foreground"> · {fmt(c.ha, 0)} ha</span></span></li>)}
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
