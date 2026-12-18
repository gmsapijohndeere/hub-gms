import { nomeArquivoPdf } from "@/lib/brand";
import { CSS_UTILIZACAO, htmlUtilizacaoMaquinas } from "@/lib/relatorio-utilizacao";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { listMaquinaDia, type MaquinaDia } from "@/lib/maquina";
import { listUtilizacao, hhmm, type UtilizacaoDia } from "@/lib/utilizacao";
import { listHorasOperacao } from "@/lib/horas-operacao";
import { LinhaTempoOperacao } from "@/components/gms/linha-tempo-operacao";
import { ExportarPdf } from "@/components/export-pdf";
import { RelatorioMaquinas } from "@/components/relatorios/relatorio-maquinas";
import { PageHeader } from "@/components/layout/page-header";
import { AbasNav, BarraFiltros, FiltroSelect, KpiCard, Painel, Tabela, dm, fmt, type Coluna } from "@/components/gms/kit";
import { FAZENDAS, useFiltros } from "@/lib/filtros";
import { useIsMobile } from "@/hooks/use-mobile";
import { useClassesMaquina } from "@/lib/maquina-classe";

type Aba = "analise" | "utilizacao" | "relatorio";
export const Route = createFileRoute("/_app/analisar-maquina")({
  validateSearch: (s: Record<string, unknown>): { aba?: Aba } => (s["aba"] === "utilizacao" || s["aba"] === "relatorio" ? { aba: s["aba"] } : {}),
  head: () => ({ meta: [{ title: "Analisar Máquinas — HUB GMS" }, { name: "description", content: "Horas, área, combustível e utilização por máquina." }] }),
  component: AnalisarMaquina,
});

// mesmas cores do Operations Center: trabalhando verde, transporte cinza, ocioso laranja
const C = { trabalho: "#4FB233", transporte: "#7A7A7A", ocioso: "#EE8A2E" };

/** 15120 s -> "4 h 12 min"; abaixo de 1 h -> "36 min" (formato do Operations Center) */
const hm = (seg: number) => { const m = Math.round(seg / 60), h = Math.floor(m / 60); return h > 0 ? `${h} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`; };

/** Resumo da utilização no padrão do Operations Center: barra empilhada com % + tabela de horas e combustível por estado. */
type Ops = { ha: number; h: number; l: number };

/** Quatro números de operação (área, horas, combustível em operação, L/ha), do mesmo jeito no resumo e no cartão de cada máquina. */
function FaixaOperacao({ o, compacto = false }: { o: Ops | undefined; compacto?: boolean }) {
  if (!o || (o.ha <= 0 && o.h <= 0)) return null;
  const itens = [
    { t: "Área", v: `${fmt(o.ha, 0)} ha` }, { t: compacto ? "Horas oper." : "Horas em operação", v: `${fmt(o.h)} h` },
    { t: compacto ? "Litros" : "Combustível em operação", v: `${fmt(o.l, 0)} L` }, { t: "L/ha", v: o.ha > 0 ? fmt(o.l / o.ha) : "—" },
  ];
  return (
    <div className={`mb-3 grid gap-2 ${compacto ? "grid-cols-4" : "grid-cols-2 sm:grid-cols-4"}`}>
      {itens.map((x) => (
        <div key={x.t} className={`min-w-0 rounded-lg bg-muted/50 ${compacto ? "px-2 py-1.5" : "px-3 py-2"}`}>
          <div className="truncate text-[10px] leading-tight text-muted-foreground sm:text-[11px]">{x.t}</div>
          <div className={`${compacto ? "text-sm sm:text-base" : "text-xl"} truncate font-bold tabular-nums text-secondary`}>{x.v}</div>
        </div>
      ))}
    </div>
  );
}

function ResumoUtilizacao({ r, escopo, periodo, md, maq, dias, ops }: { r: { t: number; tr: number; o: number; lt: number; ltr: number; lo: number; l: number; ate: string; prov: boolean }; escopo: string; periodo: string; /** máquina·dia com dados */ md: number; maq: number; dias: number; ops: Ops | undefined }) {
  const tot = r.t + r.tr + r.o;
  const grade = md > 1 ? "grid-cols-[1fr_auto_auto] sm:grid-cols-[1fr_auto_auto_auto]" : "grid-cols-[1fr_auto_auto]";
  const linhas = [
    { nome: "Trabalhando", cor: C.trabalho, seg: r.t, l: r.lt },
    { nome: "Transporte", cor: C.transporte, seg: r.tr, l: r.ltr },
    { nome: "Ocioso", cor: C.ocioso, seg: r.o, l: r.lo },
  ];
  const ate = r.ate ? new Date(r.ate) : null;
  const ateTxt = ate ? `${ate.toLocaleTimeString("pt-BR", { timeZone: "America/Cuiaba", hour: "2-digit", minute: "2-digit" })} de ${ate.toLocaleDateString("pt-BR", { timeZone: "America/Cuiaba", day: "2-digit", month: "2-digit" })}` : "";
  return (
    <Painel titulo={`Utilização${escopo ? ` · ${escopo}` : ""}`}>
      <p className="mb-3 text-xs text-muted-foreground">{periodo}{md > 0 ? ` · ${maq} ${maq === 1 ? "máquina" : "máquinas"} · ${dias} ${dias === 1 ? "dia" : "dias"} com dados` : ""}</p>
      <FaixaOperacao o={ops} />
      {tot > 0 ? (
        <div className="flex h-9 w-full gap-0.5 overflow-hidden rounded-md" role="img" aria-label={linhas.map((x) => `${x.nome} ${Math.round((100 * x.seg) / tot)}%`).join(", ")}>
          {linhas.filter((x) => x.seg > 0).map((x) => {
            const p = (100 * x.seg) / tot;
            return <div key={x.nome} style={{ width: `${p}%`, background: x.cor }} className="flex items-center justify-center text-sm font-semibold text-white">{p >= 6 ? `${Math.round(p)}%` : ""}</div>;
          })}
        </div>
      ) : <p className="text-sm text-muted-foreground">Sem dados de utilização neste período.</p>}
      <div className="mt-4 overflow-hidden rounded-md border text-sm">
        <div className={`grid ${grade} gap-x-3 border-b bg-muted/40 px-3 py-2 font-semibold sm:gap-x-6`}><span>Estado</span><span className="text-right">Horário</span>{md > 1 && <span className="hidden w-28 text-right sm:block" title="Média por máquina em cada dia com dados">Média/máq. · dia</span>}<span className="text-right sm:w-20">Combustível</span></div>
        {linhas.map((x) => (
          <div key={x.nome} className={`grid ${grade} items-center gap-x-3 border-b px-3 py-2 sm:gap-x-6`}>
            <span className="flex items-center gap-2"><i className="inline-block size-3 rounded-full" style={{ background: x.cor }} />{x.nome}</span>
            <span className="whitespace-nowrap text-right tabular-nums">{hm(x.seg)}</span>{md > 1 && <span className="hidden w-28 text-right tabular-nums text-muted-foreground sm:block">{hm(x.seg / md)}</span>}<span className="whitespace-nowrap text-right tabular-nums sm:w-20">{fmt(x.l, 1)} L</span>
          </div>
        ))}
        <div className={`grid ${grade} gap-x-3 px-3 py-2 font-semibold sm:gap-x-6`}><span>Total</span><span className="whitespace-nowrap text-right tabular-nums">{hm(tot)}</span>{md > 1 && <span className="hidden w-28 text-right tabular-nums sm:block">{hm(tot / md)}</span>}<span className="whitespace-nowrap text-right tabular-nums sm:w-20">{fmt(r.l, 1)} L</span></div>
      </div>
      {r.prov && ateTxt && <p className="mt-2 text-xs text-[#B35F14]">Dados da John Deere recebidos até {ateTxt}. A API pode atrasar algumas horas em relação ao aplicativo da John Deere; o Hub completa sozinho quando os dados chegam.</p>}
    </Painel>
  );
}

/** Linha do tempo de horas de operação com estados de carregamento/erro (usada dentro dos quadros de utilização). */
function LinhaBloco({ h, dados, dias, diaFixo }: { h: { error: unknown; isLoading: boolean }; dados: Parameters<typeof LinhaTempoOperacao>[0]["dados"]; dias: string[]; diaFixo?: string }) {
  if (h.error) return <p className="text-sm text-muted-foreground">Linha do tempo indisponível: {(h.error as Error).message}. Rode o SQL <b>horas_operacao_v1</b> no Supabase.</p>;
  if (h.isLoading) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  return diaFixo ? <LinhaTempoOperacao dados={dados} dias={dias} diaFixo={diaFixo} /> : <LinhaTempoOperacao dados={dados} dias={dias} />;
}

/** Versão compacta (para o cartão de cada máquina/dia): barra de utilização com %, horas e combustível por estado. */
function BarraEstados({ d, dias = 1, children }: { d: UtilizacaoDia; /** dias somados em d (cartão da máquina no período) */ dias?: number; children?: ReactNode }) {
  const linhas = [
    { nome: "Trabalhando", cor: C.trabalho, seg: d.trabalhandoS, l: d.combTrabalhandoL ?? 0 },
    { nome: "Transporte", cor: C.transporte, seg: d.transporteS, l: d.combTransporteL ?? 0 },
    { nome: "Ocioso", cor: C.ocioso, seg: d.ociosoS, l: d.combOciosoL ?? 0 },
  ];
  const tot = linhas.reduce((a, x) => a + x.seg, 0), totL = linhas.reduce((a, x) => a + x.l, 0);
  if (tot <= 0) return <p className="text-sm text-muted-foreground">Sem dados de utilização.</p>;
  return (
    <div>
      <div className="flex h-8 w-full gap-0.5 overflow-hidden rounded-md" role="img" aria-label={linhas.map((x) => `${x.nome} ${Math.round((100 * x.seg) / tot)}%`).join(", ")}>
        {linhas.filter((x) => x.seg > 0).map((x) => { const p = (100 * x.seg) / tot;
          return <div key={x.nome} style={{ width: `${p}%`, background: x.cor }} className="flex items-center justify-center text-xs font-semibold text-white">{p >= 9 ? `${Math.round(p)}%` : ""}</div>; })}
      </div>
      <div className="mt-2 text-sm">
        {linhas.map((x) => (
          <div key={x.nome} className="flex items-center gap-2 py-0.5">
            <i className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: x.cor }} />
            <span className="flex-1">{x.nome}</span>
            <span className="whitespace-nowrap tabular-nums">{hm(x.seg)}</span>{dias > 1 && <span className="hidden w-24 text-right tabular-nums text-muted-foreground sm:block" title="Média por dia com dados">{hm(x.seg / dias)}/dia</span>}<span className="w-16 whitespace-nowrap text-right tabular-nums text-muted-foreground">{fmt(x.l, 1)} L</span>
          </div>
        ))}
        <div className="mt-1 flex items-center gap-2 border-t pt-1 font-semibold"><span className="flex-1">Total</span><span className="whitespace-nowrap tabular-nums">{hm(tot)}</span>{dias > 1 && <span className="hidden w-24 text-right tabular-nums sm:block">{hm(tot / dias)}/dia</span>}<span className="w-16 whitespace-nowrap text-right tabular-nums">{fmt(totL, 1)} L</span></div>
        <div className="mt-1 flex gap-4 text-xs text-muted-foreground"><span>Motor ligado {hm(d.motorS)}</span>{d.velTrabalhandoKmh != null && <span>{fmt(d.velTrabalhandoKmh)} km/h trab.</span>}</div>
      </div>
      {children && <div className="mt-3 border-t pt-2"><p className="mb-1 text-xs font-semibold">Horas de operação</p>{children}</div>}
    </div>
  );
}

type GrupoMaq = { principalId: string; serial: string; maquina: string; modelo: string; tipo: string; fazenda: string; dias: UtilizacaoDia[] };

/** Cartão de uma máquina: utilização do período (barra, horas e média por dia) e, logo abaixo, a linha do tempo de horas de operação do dia escolhido. */
function CartaoMaquina({ g, ops }: { g: GrupoMaq; ops: Ops | undefined }) {
  const diasOrd = useMemo(() => g.dias.map((d) => d.dia).sort(), [g.dias]);
  const ultimo = diasOrd[diasOrd.length - 1] ?? "";
  const [dia, setDia] = useState(ultimo);
  useEffect(() => { if (!diasOrd.includes(dia)) setDia(ultimo); }, [diasOrd, dia, ultimo]);
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Cuiaba" });
  const h = useQuery({ queryKey: ["horas-operacao", dia, dia], queryFn: () => listHorasOperacao(dia, dia), enabled: !!dia, retry: false, staleTime: 120_000, refetchInterval: dia === hoje ? 5 * 60_000 : false });
  const dados = useMemo(() => (h.data ?? []).filter((x) => x.principalId === g.principalId), [h.data, g.principalId]);
  const soma = useMemo((): UtilizacaoDia => {
    const base = g.dias[0]!;
    const acc = { ...base, trabalhandoS: 0, transporteS: 0, ociosoS: 0, motorS: 0, combTrabalhandoL: null as number | null, combTransporteL: null as number | null, combOciosoL: null as number | null, provisorio: false };
    let vel = 0;
    const mais = (a: number | null, b: number | null) => (b == null ? a : (a ?? 0) + b);
    for (const d of g.dias) {
      acc.trabalhandoS += d.trabalhandoS; acc.transporteS += d.transporteS; acc.ociosoS += d.ociosoS; acc.motorS += d.motorS;
      acc.combTrabalhandoL = mais(acc.combTrabalhandoL, d.combTrabalhandoL); acc.combTransporteL = mais(acc.combTransporteL, d.combTransporteL); acc.combOciosoL = mais(acc.combOciosoL, d.combOciosoL);
      if (d.velTrabalhandoKmh != null) vel += d.velTrabalhandoKmh * d.trabalhandoS;
      if (d.provisorio) acc.provisorio = true;
    }
    return { ...acc, velTrabalhandoKmh: acc.trabalhandoS > 0 && vel > 0 ? vel / acc.trabalhandoS : null };
  }, [g.dias]);
  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <b className="text-base">{g.maquina}</b>
        <span className="text-xs text-muted-foreground">{[g.modelo, g.tipo, g.fazenda].filter(Boolean).join(" · ")}</span>
        <span className="ml-auto text-xs text-muted-foreground">{g.dias.length === 1 ? dm(g.dias[0]!.dia) : `${g.dias.length} dias com dados`}</span>
      </div>
      <FaixaOperacao o={ops} compacto />
      <BarraEstados d={soma} dias={g.dias.length} />
      <div className="mt-3 border-t pt-2">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <p className="text-xs font-semibold">Horas de operação</p>
          {diasOrd.length > 1 && (
            <label className="ml-auto text-xs">Dia{" "}
              <select value={dia} onChange={(e) => setDia(e.target.value)} className="ml-1 rounded border px-1.5 py-0.5">
                {[...diasOrd].reverse().map((x) => <option key={x} value={x}>{dm(x)}</option>)}
              </select>
            </label>
          )}
        </div>
        <LinhaBloco h={h} dados={dados} dias={[dia]} diaFixo={dia} />
      </div>
    </div>
  );
}

function AnalisarMaquina() {
  const f = useFiltros();
  const celular = useIsMobile();
  const { aba = "analise" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [tipo, setTipo] = useState("");
  const [maquina, setMaquina] = useState("");
  const areaRef = useRef<HTMLDivElement>(null);

  const q = useQuery({ queryKey: ["maquina-dia", f.ini, f.fim], queryFn: () => listMaquinaDia(f.ini, f.fim), enabled: aba === "analise" || aba === "utilizacao" });
  const u = useQuery({ queryKey: ["utilizacao", f.ini, f.fim], queryFn: () => listUtilizacao(f.ini, f.fim), enabled: aba === "utilizacao", retry: false });

  const { classes, tipoDe } = useClassesMaquina();
  const ordemTipos = (xs: string[]) => { const o = new Map(classes.map((c, i) => [c.nome, i])); return [...new Set(xs.filter(Boolean))].sort((a, b) => (o.get(a) ?? 99) - (o.get(b) ?? 99)); };
  const dados = useMemo(() => (q.data ?? []).filter((d) => !f.fazenda || d.fazenda === f.fazenda).map((d) => ({ ...d, tipo: d.maquina ? tipoDe({ serial: d.serial, nome: d.maquina }) : "" })), [q.data, f.fazenda, tipoDe]);
  const tipos = useMemo(() => ordemTipos(dados.map((d) => d.tipo)), [dados, classes]); // eslint-disable-line react-hooks/exhaustive-deps
  const maquinas = useMemo(() => [...new Set(dados.map((d) => d.maquina).filter(Boolean))].sort(), [dados]);
  const lista = useMemo(() => dados.filter((d) => (!tipo || d.tipo === tipo) && (!maquina || d.maquina === maquina)), [dados, tipo, maquina]);


  const dU = useMemo(() => (u.data ?? []).filter((d) => !f.fazenda || d.fazenda === f.fazenda).map((d) => ({ ...d, tipo: tipoDe({ serial: d.serial, nome: d.maquina, modelo: d.modelo }) })), [u.data, f.fazenda, tipoDe]);
  const tiposU = useMemo(() => ordemTipos(dU.map((d) => d.tipo)), [dU, classes]); // eslint-disable-line react-hooks/exhaustive-deps
  const maquinasU = useMemo(() => [...new Set(dU.map((d) => d.maquina).filter(Boolean))].sort(), [dU]);
  const listaU = useMemo(() => dU.filter((d) => (!tipo || d.tipo === tipo) && (!maquina || d.maquina === maquina)), [dU, tipo, maquina]);

  const resumo = useMemo(() => {
    const s = { ha: 0, hDentro: 0, litros: 0 };
    lista.forEach((d) => { s.ha += d.haDentro; s.hDentro += d.horasDentro; s.litros += d.litrosDentro; });
    return s;
  }, [lista]);

  const resU = useMemo(() => {
    const s = { t: 0, tr: 0, o: 0, l: 0, lt: 0, ltr: 0, lo: 0, ate: "", prov: false, n: new Set<string>() };
    listaU.forEach((d) => {
      s.t += d.trabalhandoS; s.tr += d.transporteS; s.o += d.ociosoS; s.lt += d.combTrabalhandoL ?? 0; s.ltr += d.combTransporteL ?? 0; s.lo += d.combOciosoL ?? 0;
      if (d.ultimoDado && d.ultimoDado > s.ate) s.ate = d.ultimoDado;
      if (d.provisorio) s.prov = true;
      s.n.add(d.principalId);
    });
    s.l = s.lt + s.ltr + s.lo;
    return s;
  }, [listaU]);

  const grupos = useMemo(() => {
    const m = new Map<string, GrupoMaq>();
    for (const d of listaU) { const g = m.get(d.principalId) ?? { principalId: d.principalId, serial: d.serial, maquina: d.maquina, modelo: d.modelo, tipo: d.tipo, fazenda: d.fazenda, dias: [] }; g.dias.push(d); m.set(d.principalId, g); }
    return [...m.values()].sort((a, b) => a.maquina.localeCompare(b.maquina, "pt-BR", { numeric: true }));
  }, [listaU]);
  /** área, horas e combustível em operação por máquina (mesmo período), para juntar ao cartão de utilização */
  const opsPorSerial = useMemo(() => {
    const m = new Map<string, Ops>();
    for (const d of dados) { if (!d.serial) continue; const o = m.get(d.serial) ?? { ha: 0, h: 0, l: 0 }; o.ha += d.haDentro; o.h += d.horasDentro; o.l += d.litrosDentro; m.set(d.serial, o); }
    return m;
  }, [dados]);
  const opsResumo = useMemo((): Ops | undefined => {
    const seriais = new Set(listaU.map((d) => d.serial));
    const o: Ops = { ha: 0, h: 0, l: 0 }; let achou = false;
    for (const [sr, v] of opsPorSerial) if (seriais.has(sr)) { o.ha += v.ha; o.h += v.h; o.l += v.l; achou = true; }
    return achou ? o : undefined;
  }, [opsPorSerial, listaU]);
  const nDias = useMemo(() => new Set(listaU.map((d) => d.dia)).size, [listaU]);
  const [verTodas, setVerTodas] = useState(false);

  const aplicarEscopo = (e: string) => {
    const ant = { fazenda: f.fazenda, tipo, maquina };
    f.set({ fazenda: e.startsWith("f:") ? e.slice(2) : "" }); setTipo(e.startsWith("t:") ? e.slice(2) : ""); setMaquina(e.startsWith("m:") ? e.slice(2) : "");
    return () => { f.set({ fazenda: ant.fazenda }); setTipo(ant.tipo); setMaquina(ant.maquina); };
  };
  const nomeFaz = FAZENDAS.find((x) => x.codigo === f.fazenda)?.nome;
  const gerarPdfUtilizacao = (escopo: string) => (listaU.length === 0 ? null : {
    html: htmlUtilizacaoMaquinas(listaU, { ini: f.ini, fim: f.fim, escopo }), css: CSS_UTILIZACAO,
    nome: nomeArquivoPdf("Utilização das Máquinas", escopo, `${f.ini.split("-").reverse().join("-")} a ${f.fim.split("-").reverse().join("-")}`),
  });
  const descAtual = [nomeFaz && `Fazenda ${nomeFaz}`, maquina && `Máquina ${maquina}`, tipo, f.rotuloPeriodo].filter(Boolean).join(" · ");

  const colAnalise: Coluna<MaquinaDia>[] = [
    { id: "dia", titulo: "Dia", valor: (d) => d.dia, celula: (d) => dm(d.dia) },
    { id: "maquina", titulo: "Máquina", valor: (d) => d.maquina, celula: (d) => <b>{d.maquina}</b> },
    { id: "tipo", titulo: "Tipo", valor: (d) => d.tipo },
    { id: "fazenda", titulo: "Faz.", valor: (d) => d.fazenda, celula: (d) => d.fazenda || "—" },
    { id: "ha", titulo: "ha", alinhar: "right", valor: (d) => d.haDentro, celula: (d) => fmt(d.haDentro) },
    { id: "hop", titulo: "h oper.", alinhar: "right", valor: (d) => d.horasDentro, celula: (d) => fmt(d.horasDentro) },
    { id: "htot", titulo: "h total", alinhar: "right", valor: (d) => d.horasTotal, celula: (d) => `${fmt(d.horasTotal)}${d.parcial ? "*" : ""}` },
    { id: "lop", titulo: "L oper.", alinhar: "right", valor: (d) => d.litrosDentro, celula: (d) => fmt(d.litrosDentro, 0) },
    { id: "ltot", titulo: "L total", alinhar: "right", valor: (d) => d.litrosTotal, celula: (d) => fmt(d.litrosTotal, 0) },
    { id: "lha", titulo: "L/ha", alinhar: "right", valor: (d) => d.lPorHa, celula: (d) => fmt(d.lPorHa) },
    { id: "lh", titulo: "L/h", alinhar: "right", valor: (d) => d.lPorHora, celula: (d) => fmt(d.lPorHora) },
  ];
  const colUtil: Coluna<UtilizacaoDia>[] = [
    { id: "dia", titulo: "Dia", valor: (d) => d.dia, celula: (d) => <span>{dm(d.dia)}{d.provisorio && <span title="Dia ainda pode receber dados atrasados da John Deere" className="ml-1 text-[#EA7F31]">*</span>}</span> },
    { id: "maquina", titulo: "Máquina", valor: (d) => d.maquina, celula: (d) => <b>{d.maquina}</b> },
    { id: "tipo", titulo: "Tipo", valor: (d) => d.tipo, celula: (d) => d.tipo || "—" },
    { id: "fazenda", titulo: "Faz.", valor: (d) => d.fazenda, celula: (d) => d.fazenda || "—" },
    { id: "trab", titulo: "Trabalhando", alinhar: "right", valor: (d) => d.trabalhandoS / 3600, celula: (d) => hhmm(d.trabalhandoS) },
    { id: "transp", titulo: "Transporte", alinhar: "right", valor: (d) => d.transporteS / 3600, celula: (d) => hhmm(d.transporteS) },
    { id: "ocioso", titulo: "Ocioso", alinhar: "right", valor: (d) => d.ociosoS / 3600, celula: (d) => hhmm(d.ociosoS) },
    { id: "motor", titulo: "Motor ligado", alinhar: "right", valor: (d) => d.motorS / 3600, celula: (d) => hhmm(d.motorS) },
    { id: "ltr", titulo: "L trabalhando", alinhar: "right", valor: (d) => d.combTrabalhandoL, celula: (d) => fmt(d.combTrabalhandoL, 0) },
    { id: "vel", titulo: "km/h trabalhando", alinhar: "right", valor: (d) => d.velTrabalhandoKmh, celula: (d) => fmt(d.velTrabalhandoKmh) },
  ];

  const filtros = (tp: string[], mq: string[]) => (
    <BarraFiltros>
      <FiltroSelect valor={tipo} onChange={setTipo} todos="Todos os tipos" opcoes={tp.map((t) => ({ value: t, label: t }))} />
      <FiltroSelect valor={maquina} onChange={setMaquina} todos="Todas as máquinas" opcoes={mq.map((m) => ({ value: m, label: m }))} />
      {(tipo || maquina) && <button className="text-xs text-muted-foreground underline" onClick={() => { setTipo(""); setMaquina(""); }}>Limpar filtros</button>}
    </BarraFiltros>
  );

  return (
    <div ref={areaRef}>
      <PageHeader grupo="Analisar" title="Máquinas" description={`Dados John Deere · ${f.rotuloPeriodo}`}>
        <ExportarPdf titulo="Analisar Máquinas" areaRef={areaRef} aplicar={aplicarEscopo} descricaoAtual={descAtual} gerar={aba === "utilizacao" ? gerarPdfUtilizacao : undefined}
          opcoes={[...FAZENDAS.map((x) => ({ value: `f:${x.codigo}`, label: `Fazenda ${x.nome}` })), ...ordemTipos(aba === "utilizacao" ? tiposU : tipos).map((x) => ({ value: `t:${x}`, label: `Tipo ${x}` })), ...maquinas.map((x) => ({ value: `m:${x}`, label: `Máquina ${x}` }))]} />
      </PageHeader>
      <AbasNav<Aba> valor={aba} onChange={(v) => void navigate({ search: v === "analise" ? {} : { aba: v }, replace: true })}
        abas={[{ id: "analise", titulo: "Horas, área e combustível" }, { id: "utilizacao", titulo: "Utilização" }, { id: "relatorio", titulo: "Relatório semanal" }]} />

      {aba === "analise" && (
        <div className="space-y-4">
          {q.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
          {q.error && <p className="text-sm text-destructive">Erro: {(q.error as Error).message}</p>}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <KpiCard titulo="Área trabalhada" valor={`${fmt(resumo.ha, 0)} ha`} />
            <KpiCard titulo="Horas em operação" valor={`${fmt(resumo.hDentro)} h`} />
            <KpiCard titulo="Combustível em operação" valor={`${fmt(resumo.litros, 0)} L`} />
          </div>
          {filtros(tipos, maquinas)}
          <Tabela colunas={colAnalise} linhas={lista} chave={(d, i) => `${d.dia}|${d.serial}|${i}`} exportar="maquinas-dia" altura={600} ordemInicial={{ id: "dia", dir: "desc" }}
            cartao={{ titulo: (d) => <>{d.maquina}</>, destaque: (d) => <span className="text-sm font-medium">{dm(d.dia)}</span>, campos: ["tipo", "fazenda", "ha", "hop", "lop", "lha"] }} />
          <p className="text-xs text-muted-foreground">* total parcial do dia (AEMP ainda acumulando). “—” = sem dado AEMP.</p>
        </div>
      )}

      {aba === "utilizacao" && (
        <div className="space-y-4">
          {u.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
          {u.error && <p className="text-sm text-destructive">Erro: {(u.error as Error).message}</p>}
          {!(celular && listaU.length === 1) && <ResumoUtilizacao r={resU} escopo={maquina || (resU.n.size === 1 ? listaU[0]?.maquina : `${resU.n.size} máquinas`) || ""} periodo={f.rotuloPeriodo} md={listaU.length} maq={resU.n.size} dias={nDias} ops={opsResumo} />}
          {filtros(tiposU, maquinasU)}
          {grupos.length > 0 && (
            <div className="grid gap-3 lg:grid-cols-2">
              {(verTodas ? grupos : grupos.slice(0, 24)).map((g) => <CartaoMaquina key={g.principalId} g={g} ops={opsPorSerial.get(g.serial)} />)}
            </div>
          )}
          {!verTodas && grupos.length > 24 && <button className="rounded-md border bg-card px-3 py-2 text-sm hover:bg-muted" onClick={() => setVerTodas(true)}>Mostrar as {grupos.length - 24} máquinas restantes</button>}
          <details open={!celular && grupos.length === 0} className="rounded-xl border bg-card p-3">
            <summary className="cursor-pointer text-sm font-semibold">Detalhe por dia (tabela)</summary>
            <div className="mt-3">
              <Tabela colunas={colUtil} linhas={listaU} chave={(d) => `${d.dia}|${d.principalId}`} exportar="utilizacao-maquinas" altura={560} ordemInicial={{ id: "dia", dir: "desc" }}
                cartao={{ titulo: (d) => <>{d.maquina}</>, destaque: (d) => <span className="text-sm font-medium">{dm(d.dia)}</span>, campos: ["trab", "transp", "ocioso", "motor", "ltr", "vel"], corpo: (d) => <BarraEstados d={d} /> }} vazio="Sem dados de utilização neste período." />
            </div>
          </details>
          <p className="text-xs text-muted-foreground">
            Dia de Cuiabá (UTC−4). “Trabalhando” bate com o Operations Center. A divisão entre Transporte e Ocioso segue a API da John Deere, que não reclassifica o transporte lento como o Operations Center faz; a soma dos dois confere. * dia em fechamento: a John Deere ainda pode enviar dados atrasados.
          </p>
        </div>
      )}

      {aba === "relatorio" && <RelatorioMaquinas />}
    </div>
  );
}
