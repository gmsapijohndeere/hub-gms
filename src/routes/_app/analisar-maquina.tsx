import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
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
function ResumoUtilizacao({ r, escopo, periodo }: { r: { t: number; tr: number; o: number; lt: number; ltr: number; lo: number; l: number; ate: string; prov: boolean }; escopo: string; periodo: string }) {
  const tot = r.t + r.tr + r.o;
  const linhas = [
    { nome: "Trabalhando", cor: C.trabalho, seg: r.t, l: r.lt },
    { nome: "Transporte", cor: C.transporte, seg: r.tr, l: r.ltr },
    { nome: "Ocioso", cor: C.ocioso, seg: r.o, l: r.lo },
  ];
  const ate = r.ate ? new Date(r.ate) : null;
  const ateTxt = ate ? `${ate.toLocaleTimeString("pt-BR", { timeZone: "America/Cuiaba", hour: "2-digit", minute: "2-digit" })} de ${ate.toLocaleDateString("pt-BR", { timeZone: "America/Cuiaba", day: "2-digit", month: "2-digit" })}` : "";
  return (
    <Painel titulo={`Utilização${escopo ? ` · ${escopo}` : ""}`}>
      <p className="mb-3 text-xs text-muted-foreground">{periodo}</p>
      {tot > 0 ? (
        <div className="flex h-9 w-full gap-0.5 overflow-hidden rounded-md" role="img" aria-label={linhas.map((x) => `${x.nome} ${Math.round((100 * x.seg) / tot)}%`).join(", ")}>
          {linhas.filter((x) => x.seg > 0).map((x) => {
            const p = (100 * x.seg) / tot;
            return <div key={x.nome} style={{ width: `${p}%`, background: x.cor }} className="flex items-center justify-center text-sm font-semibold text-white">{p >= 6 ? `${Math.round(p)}%` : ""}</div>;
          })}
        </div>
      ) : <p className="text-sm text-muted-foreground">Sem dados de utilização neste período.</p>}
      <div className="mt-4 overflow-hidden rounded-md border text-sm">
        <div className="grid grid-cols-[1fr_auto_auto] gap-x-6 border-b bg-muted/40 px-3 py-2 font-semibold"><span>Estado de trabalho</span><span className="text-right">Horário</span><span className="w-20 text-right">Combustível</span></div>
        {linhas.map((x) => (
          <div key={x.nome} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-6 border-b px-3 py-2">
            <span className="flex items-center gap-2"><i className="inline-block size-3 rounded-full" style={{ background: x.cor }} />{x.nome}</span>
            <span className="text-right tabular-nums">{hm(x.seg)}</span><span className="w-20 text-right tabular-nums">{fmt(x.l, 1)} L</span>
          </div>
        ))}
        <div className="grid grid-cols-[1fr_auto_auto] gap-x-6 px-3 py-2 font-semibold"><span>Total</span><span className="text-right tabular-nums">{hm(tot)}</span><span className="w-20 text-right tabular-nums">{fmt(r.l, 1)} L</span></div>
      </div>
      {r.prov && ateTxt && <p className="mt-2 text-xs text-[#B35F14]">Dados da John Deere recebidos até {ateTxt}. A API pode atrasar algumas horas em relação ao aplicativo da John Deere; o Hub completa sozinho quando os dados chegam.</p>}
    </Painel>
  );
}

/** Versão compacta (para o cartão de cada máquina/dia): barra de utilização com %, horas e combustível por estado. */
function BarraEstados({ d }: { d: UtilizacaoDia }) {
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
            <span className="tabular-nums">{hm(x.seg)}</span><span className="w-16 text-right tabular-nums text-muted-foreground">{fmt(x.l, 1)} L</span>
          </div>
        ))}
        <div className="mt-1 flex items-center gap-2 border-t pt-1 font-semibold"><span className="flex-1">Total</span><span className="tabular-nums">{hm(tot)}</span><span className="w-16 text-right tabular-nums">{fmt(totL, 1)} L</span></div>
        <div className="mt-1 flex gap-4 text-xs text-muted-foreground"><span>Motor ligado {hm(d.motorS)}</span>{d.velTrabalhandoKmh != null && <span>{fmt(d.velTrabalhandoKmh)} km/h trab.</span>}</div>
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

  const q = useQuery({ queryKey: ["maquina-dia", f.ini, f.fim], queryFn: () => listMaquinaDia(f.ini, f.fim), enabled: aba === "analise" });
  const u = useQuery({ queryKey: ["utilizacao", f.ini, f.fim], queryFn: () => listUtilizacao(f.ini, f.fim), enabled: aba === "utilizacao", retry: false });

  const dados = useMemo(() => (q.data ?? []).filter((d) => !f.fazenda || d.fazenda === f.fazenda), [q.data, f.fazenda]);
  const tipos = useMemo(() => [...new Set(dados.map((d) => d.tipo))].sort(), [dados]);
  const maquinas = useMemo(() => [...new Set(dados.map((d) => d.maquina).filter(Boolean))].sort(), [dados]);
  const lista = useMemo(() => dados.filter((d) => (!tipo || d.tipo === tipo) && (!maquina || d.maquina === maquina)), [dados, tipo, maquina]);

  const h = useQuery({ queryKey: ["horas-operacao", f.ini, f.fim], queryFn: () => listHorasOperacao(f.ini, f.fim), enabled: aba === "utilizacao", retry: false, refetchInterval: 5 * 60_000 });

  const dU = useMemo(() => (u.data ?? []).filter((d) => !f.fazenda || d.fazenda === f.fazenda), [u.data, f.fazenda]);
  const tiposU = useMemo(() => [...new Set(dU.map((d) => d.tipo).filter(Boolean))].sort(), [dU]);
  const maquinasU = useMemo(() => [...new Set(dU.map((d) => d.maquina).filter(Boolean))].sort(), [dU]);
  const listaU = useMemo(() => dU.filter((d) => (!tipo || d.tipo === tipo) && (!maquina || d.maquina === maquina)), [dU, tipo, maquina]);

  const resumo = useMemo(() => {
    const s = { ha: 0, hDentro: 0, litros: 0 };
    lista.forEach((d) => { s.ha += d.haDentro; s.hDentro += d.horasDentro; s.litros += d.litrosDentro; });
    return s;
  }, [lista]);

  const horasOp = useMemo(() => (h.data ?? []).filter((x) => (!f.fazenda || x.fazenda === f.fazenda) && (!tipo || x.tipo === tipo) && (!maquina || x.maquina === maquina)), [h.data, f.fazenda, tipo, maquina]);
  const diasHoras = useMemo(() => {
    const out: string[] = [];
    for (let t = Date.parse(`${f.ini}T12:00:00Z`); t <= Date.parse(`${f.fim}T12:00:00Z`) && out.length < 62; t += 86400000) out.push(new Date(t).toISOString().slice(0, 10));
    const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Cuiaba" });
    return out.filter((d) => d <= hoje);
  }, [f.ini, f.fim]);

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
  const porDiaU = useMemo(() => {
    const m = new Map<string, { dia: string; _k: string; trabalhando: number; transporte: number; ocioso: number }>();
    listaU.forEach((d) => {
      const x = m.get(d.dia) ?? { dia: dm(d.dia), _k: d.dia, trabalhando: 0, transporte: 0, ocioso: 0 };
      x.trabalhando += d.trabalhandoS / 3600; x.transporte += d.transporteS / 3600; x.ocioso += d.ociosoS / 3600; m.set(d.dia, x);
    });
    return [...m.values()].sort((a, b) => a._k.localeCompare(b._k)).map((x) => ({ ...x, trabalhando: +x.trabalhando.toFixed(1), transporte: +x.transporte.toFixed(1), ocioso: +x.ocioso.toFixed(1) }));
  }, [listaU]);

  const aplicarEscopo = (e: string) => {
    const ant = { fazenda: f.fazenda, tipo, maquina };
    f.set({ fazenda: e.startsWith("f:") ? e.slice(2) : "" }); setTipo(""); setMaquina(e.startsWith("m:") ? e.slice(2) : "");
    return () => { f.set({ fazenda: ant.fazenda }); setTipo(ant.tipo); setMaquina(ant.maquina); };
  };
  const nomeFaz = FAZENDAS.find((x) => x.codigo === f.fazenda)?.nome;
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
        <ExportarPdf titulo="Analisar Máquinas" areaRef={areaRef} aplicar={aplicarEscopo} descricaoAtual={descAtual}
          opcoes={[...FAZENDAS.map((x) => ({ value: `f:${x.codigo}`, label: `Fazenda ${x.nome}` })), ...maquinas.map((x) => ({ value: `m:${x}`, label: `Máquina ${x}` }))]} />
      </PageHeader>
      <AbasNav<Aba> valor={aba} onChange={(v) => void navigate({ search: v === "analise" ? {} : { aba: v }, replace: true })}
        abas={[{ id: "analise", titulo: "Horas, área e combustível" }, { id: "utilizacao", titulo: "Utilização por estado" }, { id: "relatorio", titulo: "Relatório semanal" }]} />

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
          {!(celular && listaU.length === 1) && <ResumoUtilizacao r={resU} escopo={maquina || (resU.n.size === 1 ? listaU[0]?.maquina : `${resU.n.size} máquinas`) || ""} periodo={f.rotuloPeriodo} />}
          <Painel titulo="Horas de operação (motor ligado)">
            {h.error ? <p className="text-sm text-muted-foreground">Linha do tempo indisponível: {(h.error as Error).message}. Rode o SQL <b>horas_operacao_v1</b> no Supabase.</p>
              : h.isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p>
              : <LinhaTempoOperacao dados={horasOp} dias={diasHoras} />}
          </Painel>
          {porDiaU.length > 0 && (
            <Painel titulo="Utilização por dia (h)">
              <div style={{ height: 240 }}>
                <ResponsiveContainer>
                  <BarChart data={porDiaU}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="dia" /><YAxis /><Tooltip /><Legend />
                    <Bar dataKey="trabalhando" name="Trabalhando" stackId="a" fill={C.trabalho} />
                    <Bar dataKey="transporte" name="Transporte" stackId="a" fill={C.transporte} />
                    <Bar dataKey="ocioso" name="Ocioso" stackId="a" fill={C.ocioso} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Painel>
          )}
          {filtros(tiposU, maquinasU)}
          <Tabela colunas={colUtil} linhas={listaU} chave={(d) => `${d.dia}|${d.principalId}`} exportar="utilizacao-maquinas" altura={560} ordemInicial={{ id: "dia", dir: "desc" }}
            cartao={{ titulo: (d) => <>{d.maquina}</>, destaque: (d) => <span className="text-sm font-medium">{dm(d.dia)}</span>, campos: ["trab", "transp", "ocioso", "motor", "ltr", "vel"], corpo: (d) => <BarraEstados d={d} /> }} vazio="Sem dados de utilização neste período. A coleta começou em 15/12 e preenche os últimos 3 dias a cada rodada." />
          <p className="text-xs text-muted-foreground">
            Dia de Cuiabá (UTC−4). “Trabalhando” bate com o Operations Center. A divisão entre Transporte e Ocioso segue a API da John Deere, que não reclassifica o transporte lento como o Operations Center faz; a soma dos dois confere. * dia em fechamento: a John Deere ainda pode enviar dados atrasados.
          </p>
        </div>
      )}

      {aba === "relatorio" && <RelatorioMaquinas />}
    </div>
  );
}
