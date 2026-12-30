import { COR_OP } from "@/lib/cores-operacao";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { listTrabalhoDia, type TrabalhoDia } from "@/lib/trabalho";
import { agruparTrabalhos, deparaDe, temMapa, type TrabalhoTalhao } from "@/lib/trabalho-talhao";
import { listProdutosJd } from "@/lib/adubacao";
import { lerMapaDoEndereco, type MapaAberto } from "@/lib/mapa-pedido";
import { ExportarPdf } from "@/components/export-pdf";
import { RelatorioOperacao } from "@/components/relatorio-operacao";
import { PageHeader } from "@/components/layout/page-header";
import { AbasNav, BarraFiltros, FiltroSelect, KpiCard, Painel, Tabela, dm, fmt, fmtHa, type Coluna } from "@/components/gms/kit";
import { fmtUnid } from "@/lib/relatorio-html";
import { fmtTaxa } from "@/lib/relatorio-operacao";
import { prefetchMapa, prepararMapas } from "@/lib/mapa-operacao";
import { FAZENDAS, useFiltros } from "@/lib/filtros";
import { opcoesDe, useLimparSeInvalido } from "@/lib/cascata";

type Aba = "talhao" | "detalhe";
export const Route = createFileRoute("/_app/analisar-trabalho")({
  // `mapa`: trabalho de um talhão para abrir direto (é o endereço da notificação "Mapa pronto")
  validateSearch: (s: Record<string, unknown>): { aba?: Aba; mapa?: string } => ({ ...(s["aba"] === "detalhe" ? { aba: "detalhe" as const } : {}), ...(typeof s["mapa"] === "string" && s["mapa"] ? { mapa: s["mapa"] } : {}) }),
  head: () => ({ meta: [{ title: "Analisar Trabalho — VAR GMS" }, { name: "description", content: "Operações por talhão, máquina e operador." }] }),
  component: AnalisarTrabalho,
});

const NOME: Record<string, string> = { PULVERIZACAO: "Pulverização", FERTILIZANTE: "Fertilizante", PREPARO_SOLO: "Preparo de solo", PLANTIO: "Plantio", COLHEITA: "Colheita" };

type Aberto = MapaAberto;
const periodo = (t: TrabalhoTalhao) => (t.ini === t.fim ? dm(t.ini) : `${dm(t.ini)} a ${dm(t.fim)}`);

function AnalisarTrabalho() {
  const f = useFiltros();
  const { aba = "talhao", mapa: mapaPedido } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [atividade, setAtividade] = useState("");
  const [maquina, setMaquina] = useState("");
  const areaRef = useRef<HTMLDivElement>(null);
  const [relat, setRelat] = useState<Aberto | null>(null);
  // chegou pela notificação "Mapa pronto": abre o mapa do talhão pedido
  useEffect(() => { const m = lerMapaDoEndereco(mapaPedido); if (m) setRelat(m); }, [mapaPedido]);
  const fecharMapa = () => { setRelat(null); if (mapaPedido) void navigate({ search: aba === "talhao" ? {} : { aba }, replace: true }); };

  const q = useQuery({ queryKey: ["trabalho-dia", f.ini, f.fim], queryFn: () => listTrabalhoDia(f.ini, f.fim) });
  const dados = q.data ?? [];
  const noFaz = useMemo(() => dados.filter((d) => !f.fazenda || d.fazenda === f.fazenda), [dados, f.fazenda]);
  const atividades = useMemo(() => [...new Set(noFaz.map((d) => d.atividade))].sort(), [noFaz]);
  const maquinasTodas = useMemo(() => [...new Set(noFaz.map((d) => d.maquina).filter(Boolean))].sort(), [noFaz]);
  // filtros em cascata: fazenda (cabeçalho) e atividade restringem as máquinas oferecidas ao lado
  const maquinas = useMemo(() => opcoesDe(noFaz, (d) => d.maquina, (d) => !atividade || d.atividade === atividade), [noFaz, atividade]);
  useLimparSeInvalido(atividade, atividades, () => setAtividade(""), dados.length > 0);
  useLimparSeInvalido(maquina, maquinas, () => setMaquina(""), dados.length > 0);
  const lista = useMemo(() => noFaz.filter((d) => (!atividade || d.atividade === atividade) && (!maquina || d.maquina === maquina)), [noFaz, atividade, maquina]);
  // último ponto de cada operação: diz se o mapa guardado ainda vale e quais operações já pararam
  const ultimoDaOp = useMemo(() => { const m = new Map<string, string>(); for (const d of dados) if (d.operationId && d.ultimoPonto && d.ultimoPonto > (m.get(d.operationId) ?? "")) m.set(d.operationId, d.ultimoPonto); return m; }, [dados]);
  // operações paradas há mais de 2 h (as mais recentes da lista): já pede os dados do mapa à John Deere, para abrir sem espera
  useEffect(() => {
    const limite = new Date(Date.now() - 2 * 3600_000).toISOString(), desde = new Date(Date.now() - 3 * 86400_000).toISOString();
    const paradas = [...new Set(lista.filter((d) => temMapa(d.operationId) && d.ha >= 1).map((d) => d.operationId))]
      .map((id) => [id, ultimoDaOp.get(id) ?? ""] as const)
      .filter(([, u]) => u && new Date(u).toISOString() < limite && new Date(u).toISOString() > desde)
      .sort((a, b) => b[1].localeCompare(a[1])).slice(0, 8).map(([id]) => id);
    if (paradas.length) prepararMapas(paradas);
  }, [lista, ultimoDaOp]);

  const aplicarEscopo = (e: string) => {
    const ant = { fazenda: f.fazenda, atividade, maquina };
    f.set({ fazenda: e.startsWith("f:") ? e.slice(2) : "" }); setAtividade(""); setMaquina(e.startsWith("m:") ? e.slice(2) : "");
    return () => { f.set({ fazenda: ant.fazenda }); setAtividade(ant.atividade); setMaquina(ant.maquina); };
  };
  const nomeFaz = FAZENDAS.find((x) => x.codigo === f.fazenda)?.nome;
  const descAtual = [nomeFaz && `Fazenda ${nomeFaz}`, maquina && `Máquina ${maquina}`, atividade && (NOME[atividade] ?? atividade), f.rotuloPeriodo].filter(Boolean).join(" · ");

  const kpi = useMemo(() => {
    const ha = lista.reduce((s, d) => s + d.ha, 0);
    const horas = lista.reduce((s, d) => s + d.horas, 0);
    const litros = lista.reduce((s, d) => s + (d.litros ?? 0), 0);
    return { talhoes: new Set(lista.map((d) => d.fazenda + d.talhao)).size, ha, horas, rend: horas > 0 ? ha / horas : null, lha: ha > 0 ? litros / ha : null };
  }, [lista]);

  const porDia = useMemo(() => {
    const m = new Map<string, Record<string, number | string>>();
    lista.forEach((d) => { const x = m.get(d.dia) ?? { dia: dm(d.dia), _k: d.dia }; x[d.atividade] = ((x[d.atividade] as number) ?? 0) + d.ha; m.set(d.dia, x); });
    return [...m.values()].sort((a, b) => String(a["_k"]).localeCompare(String(b["_k"])));
  }, [lista]);
  const usadas = atividades.filter((a) => porDia.some((r) => r[a] != null));

  // um cartão por trabalho no talhão (mesma operação e produto, todas as máquinas e dias juntos); o de-para do cadastro une os nomes do adubo
  const comAdubo = useMemo(() => lista.some((d) => d.atividade === "FERTILIZANTE"), [lista]);
  const deparaQ = useQuery({ queryKey: ["produtos-jd"], queryFn: listProdutosJd, staleTime: 3600_000, retry: false, enabled: comAdubo });
  const depara = useMemo(() => deparaDe(deparaQ.data), [deparaQ.data]);
  const porTalhao = useMemo(() => agruparTrabalhos(lista, depara), [lista, depara]);

  const colDetalhe: Coluna<TrabalhoDia>[] = [
    { id: "dia", titulo: "Dia", valor: (d) => d.dia, celula: (d) => dm(d.dia) },
    { id: "fazenda", titulo: "Faz.", valor: (d) => d.fazenda },
    { id: "talhao", titulo: "Talhão", valor: (d) => d.talhao, celula: (d) => <b>{d.talhao}</b> },
    { id: "atividade", titulo: "Atividade", valor: (d) => NOME[d.atividade] ?? d.atividade },
    { id: "maquina", titulo: "Máquina", valor: (d) => d.maquina },
    { id: "operador", titulo: "Operador", valor: (d) => d.operador, celula: (d) => d.operador || "—" },
    { id: "produto", titulo: "Produto", valor: (d) => d.produto, celula: (d) => d.produto || "—" },
    { id: "ha", titulo: "ha", alinhar: "right", valor: (d) => d.ha, celula: (d) => fmt(d.ha) },
    { id: "h", titulo: "h", alinhar: "right", valor: (d) => d.horas, celula: (d) => fmt(d.horas) },
    { id: "hah", titulo: "ha/h", alinhar: "right", valor: (d) => d.haPorHora, celula: (d) => fmt(d.haPorHora) },
    { id: "kmh", titulo: "km/h", alinhar: "right", valor: (d) => d.velocidade, celula: (d) => fmt(d.velocidade) },
    { id: "lha", titulo: "L/ha", alinhar: "right", valor: (d) => d.lPorHa, celula: (d) => fmt(d.lPorHa, 2) },
    { id: "taxa", titulo: "Taxa (aplic./alvo)", valor: (d) => d.taxaAplicada, celula: (d) => (d.taxaAplicada != null ? `${fmt(d.taxaAplicada)} / ${fmt(d.taxaAlvo)} ${fmtUnid(d.taxaUnid)}` : "—") },
    { id: "desvio", titulo: "Desvio", alinhar: "right", valor: (d) => d.desvioPct, celula: (d) => <span className={d.alertaTaxa ? "font-semibold text-[#EA7F31]" : ""}>{d.desvioPct != null ? `${fmt(d.desvioPct)}%` : "—"}</span> },
    { id: "mapa", titulo: "", semExportar: true, celula: (d) => temMapa(d.operationId) ? (
      <button onMouseEnter={() => prefetchMapa(d.operationId)} onFocus={() => prefetchMapa(d.operationId)}
        onClick={(e) => { e.stopPropagation(); setRelat({ dia: d.dia, fazenda: d.fazenda, talhao: d.talhao, atividade: d.atividade, produto: d.produto }); }}
        className="no-print whitespace-nowrap rounded-md bg-primary px-2 py-0.5 text-xs font-medium text-foreground hover:brightness-95" title="Mapa e PDF do trabalho neste talhão (todas as máquinas)">Mapa/PDF</button>) : null },
  ];
  const colTalhao: Coluna<TrabalhoTalhao>[] = [
    { id: "fazenda", titulo: "Faz.", valor: (t) => t.fazenda },
    { id: "talhao", titulo: "Talhão", valor: (t) => t.talhao, celula: (t) => <b>{t.talhao}</b> },
    { id: "atividade", titulo: "Atividade", valor: (t) => NOME[t.atividade] ?? t.atividade },
    { id: "produto", titulo: "Produto", valor: (t) => t.produto, celula: (t) => t.produto || "—" },
    { id: "periodo", titulo: "Período", valor: (t) => t.fim, celula: (t) => periodo(t) },
    { id: "ha", titulo: "ha", alinhar: "right", valor: (t) => t.ha, celula: (t) => fmt(t.ha) },
    { id: "h", titulo: "Horas", alinhar: "right", valor: (t) => t.horas, celula: (t) => fmt(t.horas) },
    { id: "hah", titulo: "ha/h", alinhar: "right", valor: (t) => (t.horas > 0 ? t.ha / t.horas : null), celula: (t) => fmt(t.horas > 0 ? t.ha / t.horas : null) },
    { id: "lha", titulo: "L/ha", alinhar: "right", valor: (t) => (t.ha > 0 ? t.litros / t.ha : null), celula: (t) => fmt(t.ha > 0 ? t.litros / t.ha : null, 2) },
    { id: "taxa", titulo: "Taxa (aplic./alvo)", valor: (t) => t.taxa, celula: (t) => (t.taxa != null ? `${fmtTaxa(t.taxa)} / ${fmtTaxa(t.alvo)} ${fmtUnid(t.unid)}` : "—") },
    { id: "dias", titulo: "Dias", alinhar: "right", valor: (t) => t.dias },
    { id: "maq", titulo: "Máquinas", alinhar: "right", valor: (t) => t.maquinas.length, celula: (t) => (t.maquinas.length === 1 ? t.maquinas[0] : `${t.maquinas.length} máquinas`) },
    { id: "mapa", titulo: "", semExportar: true, celula: (t) => t.ops.length ? (
      <button onMouseEnter={() => prepararMapas(t.ops)} onFocus={() => prepararMapas(t.ops)}
        onClick={(e) => { e.stopPropagation(); setRelat({ dia: t.fim, fazenda: t.fazenda, talhao: t.talhao, atividade: t.atividade, produto: t.linhas.find((l) => l.produto)?.produto ?? "" }); }}
        className="no-print whitespace-nowrap rounded-md bg-primary px-2 py-0.5 text-xs font-medium text-foreground hover:brightness-95" title="Mapa e PDF do trabalho neste talhão (todas as máquinas)">Mapa/PDF</button>) : null },
  ];

  return (
    <div ref={areaRef}>
      <PageHeader grupo="Analisar" title="Trabalho" description={`Operações por talhão, máquina e operador · ${f.rotuloPeriodo}`}>
        <ExportarPdf titulo="Analisar Trabalho" areaRef={areaRef} aplicar={aplicarEscopo} descricaoAtual={descAtual}
          opcoes={[...f.fazendas.map((x) => ({ value: `f:${x.codigo}`, label: `Fazenda ${x.nome}` })), ...maquinasTodas.map((x) => ({ value: `m:${x}`, label: `Máquina ${x}` }))]} />
      </PageHeader>

      {q.isLoading && <p className="mb-3 text-sm text-muted-foreground">Carregando…</p>}
      {q.error && <p className="mb-3 text-sm text-destructive">Erro: {(q.error as Error).message}</p>}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard titulo="Talhões trabalhados" valor={String(kpi.talhoes)} />
        <KpiCard titulo="Área trabalhada" valor={`${fmtHa(kpi.ha)} ha`} />
        <KpiCard titulo="Rendimento" valor={`${fmt(kpi.rend)} ha/h`} sub={`${fmt(kpi.horas, 0)} h de operação`} />
        <KpiCard titulo="Combustível" valor={`${fmt(kpi.lha, 2)} L/ha`} />
      </div>

      {porDia.length > 0 && (
        <Painel titulo="Área por dia (ha)" className="mb-4">
          <div style={{ height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={porDia}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="dia" /><YAxis /><Tooltip /><Legend formatter={(v) => <span style={{ color: "#222222" }}>{v}</span>} />
                {usadas.map((a) => <Bar key={a} dataKey={a} name={NOME[a] ?? a} stackId="a" fill={COR_OP[a] ?? "#7F7F7F"} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Painel>
      )}

      <AbasNav<Aba> valor={aba} onChange={(v) => void navigate({ search: v === "talhao" ? {} : { aba: v }, replace: true })}
        abas={[{ id: "talhao", titulo: "Por talhão" }, { id: "detalhe", titulo: "Detalhe (dia × máquina)" }]} />
      <BarraFiltros>
        <FiltroSelect valor={atividade} onChange={setAtividade} todos="Todas as atividades" opcoes={atividades.map((a) => ({ value: a, label: NOME[a] ?? a }))} />
        <FiltroSelect valor={maquina} onChange={setMaquina} todos="Todas as máquinas" opcoes={maquinas.map((m) => ({ value: m, label: m }))} />
        {(atividade || maquina) && <button className="text-xs text-muted-foreground underline" onClick={() => { setAtividade(""); setMaquina(""); }}>Limpar filtros</button>}
      </BarraFiltros>

      {aba === "detalhe"
        ? <Tabela colunas={colDetalhe} linhas={lista} chave={(d, i) => `${d.operationId}|${d.dia}|${d.maquina}|${d.produto}|${i}`} exportar="trabalho-dia" altura={620} ordemInicial={{ id: "dia", dir: "desc" }}
          cartao={{ titulo: (d) => <>{dm(d.dia)} · {d.fazenda} {d.talhao}</>, destaque: (d) => <span className="text-sm font-medium">{fmt(d.ha)} ha</span>, campos: ["atividade", "maquina", "operador", "produto", "h", "hah", "desvio", "mapa"] }} />
        : <Tabela colunas={colTalhao} linhas={porTalhao} chave={(t) => t.chave} exportar="trabalho-por-talhao" altura={620} ordemInicial={{ id: "periodo", dir: "desc" }}
          cartao={{ titulo: (t) => <>{t.talhao} · {NOME[t.atividade] ?? t.atividade}{t.produto ? ` · ${t.produto}` : ""}</>, destaque: (t) => <span className="text-sm font-medium">{fmt(t.ha)} ha</span>, campos: ["periodo", "h", "taxa", "maq", "mapa"] }} />}
      {relat && <RelatorioOperacao key={[relat.fazenda, relat.talhao, relat.atividade, relat.produto, relat.dia].join("|")} {...relat} onFechar={fecharMapa} />}
      <p className="no-print mt-3 text-xs text-muted-foreground">Por talhão: cada linha junta todas as máquinas e dias da mesma operação no talhão; o que cada máquina fez está no Mapa/PDF. Desvio em laranja = taxa aplicada fora da tolerância em relação ao alvo. “ha” = área trabalhada; a soma de passadas repetidas pode superar a área do talhão (sobreposição).</p>
    </div>
  );
}
