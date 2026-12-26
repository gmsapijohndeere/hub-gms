import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { FileDown, Tv } from "lucide-react";
import { format, subDays } from "date-fns";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PageHeader } from "@/components/layout/page-header";
import { KpiCard, Painel, Progresso, fmt, dm } from "@/components/gms/kit";
import { listAndamento } from "@/lib/andamento";
import { listTrabalhoDia } from "@/lib/trabalho";
import { listUtilizacao, hhmm } from "@/lib/utilizacao";
import { useFiltros } from "@/lib/filtros";
import { PainelAlertasGraves } from "@/components/alertas/painel-graves";
import { PainelTv } from "@/components/painel/painel-tv";
import { deitarCelular } from "@/lib/palco-tv";
import { useFrota } from "@/lib/frota-uso";
import { CartaoColheita } from "@/components/colheita/cartao-colheita";
import { QuadroAcao } from "@/components/colheita/quadro-acao";
import { FazendasOnline } from "@/components/fazendas-online";
import { DIAS_COLHEITA_SEMANA, HA_DIA_MAQUINA, capacidadeSemanal, colheitadeirasDe, haAte, usePrevisaoColheita } from "@/lib/colheita-prevista";
import { ROTULO_PRAZO, usePrazosPlantio } from "@/lib/prazos";
import { META_UTILIZACAO, pctOcioso, pctUso, totalColheita } from "@/lib/frota";
import { COR_JD } from "@/lib/brand";
import { useEstadoDado } from "@/lib/pulso";
import { hojeCuiaba } from "@/lib/resumo-dia";
import { estadoMaquina, monitoradas, useMaquinasStatus } from "@/lib/status-maquinas";

export const Route = createFileRoute("/_app/visao-geral")({
  head: () => ({ meta: [{ title: "Visão geral — VAR GMS" }, { name: "description", content: "Resumo da safra e das operações de hoje." }] }),
  component: VisaoGeral,
});

const NOME: Record<string, string> = { PULVERIZACAO: "Pulverização", FERTILIZANTE: "Fertilizante", PREPARO_SOLO: "Preparo de solo", PLANTIO: "Plantio", COLHEITA: "Colheita" };
const COR: Record<string, string> = { PULVERIZACAO: "#5DB534", FERTILIZANTE: "#E1B75A", PREPARO_SOLO: "#6D4B16", PLANTIO: "#A0C64B", COLHEITA: "#3E5923" };
const CULT: Record<string, string> = { SOYBEANS: "Soja", CORN: "Milho", COTTON: "Algodão", RICE: "Arroz" };
const TIPO: Record<string, string> = { PLANTIO: "Plantio", COLHEITA: "Colheita", APLICACAO: "Aplicação" };

/** Falta menor que isto é sobra de bordadura ou de medida, não serviço por terminar. */
const SOBRA_HA = 2;
const LISTA_PARADOS = 8;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function VisaoGeral() {
  const f = useFiltros();
  const [tv, setTv] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("painel") === "1");
  const st = useMaquinasStatus();
  const [agoraMs, setAgoraMs] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setAgoraMs(Date.now()), 60_000); return () => clearInterval(t); }, []);
  const monit = useMemo(() => monitoradas(st.data ?? [], agoraMs).filter((m) => !f.fazenda || m.fazenda === f.fazenda), [st.data, f.fazenda, agoraMs]);
  const online = monit.filter((m) => estadoMaquina(m.lidoEm, agoraMs) === "online").length;
  const fr = useFrota(agoraMs);
  const hoje = format(new Date(), "yyyy-MM-dd");
  const ini7 = format(subDays(new Date(), 6), "yyyy-MM-dd");
  const and = useQuery({ queryKey: ["andamento", f.safra], queryFn: () => listAndamento(f.safra) });
  const prazos = usePrazosPlantio(f.safra, and.data, hoje);
  const colh = usePrevisaoColheita(and.data?.filter((d) => !f.fazenda || d.fazenda === f.fazenda)).previsao;
  const trab = useQuery({ queryKey: ["trabalho-dia", ini7, hoje], queryFn: () => listTrabalhoDia(ini7, hoje) });
  const uti = useQuery({ queryKey: ["utilizacao", hoje, hoje], queryFn: () => listUtilizacao(hoje, hoje), retry: false });

  const dAnd = useMemo(() => (and.data ?? []).filter((d) => !f.fazenda || d.fazenda === f.fazenda), [and.data, f.fazenda]);
  const dTrab = useMemo(() => (trab.data ?? []).filter((d) => !f.fazenda || d.fazenda === f.fazenda), [trab.data, f.fazenda]);
  const dUti = useMemo(() => (uti.data ?? []).filter((d) => !f.fazenda || d.fazenda === f.fazenda), [uti.data, f.fazenda]);

  const hojeT = dTrab.filter((d) => d.dia === hoje);
  const haHoje = hojeT.reduce((s, d) => s + d.ha, 0);
  const trabalhando = dUti.filter((d) => d.trabalhandoS > 0);

  const camadas = useMemo(() => {
    const m = new Map<string, { nome: string; meta: number; real: number; ult: string; faz: Map<string, { meta: number; real: number }> }>();
    dAnd.forEach((d) => {
      const k = `${d.tipo}|${d.cultura}`;
      const x = m.get(k) ?? { nome: `${TIPO[d.tipo] ?? d.tipo} · ${CULT[d.cultura] ?? d.cultura}`, meta: 0, real: 0, ult: "", faz: new Map() };
      const r = Math.min(d.realizado, d.meta);
      x.meta += d.meta; x.real += r; if (d.ultimoDia > x.ult) x.ult = d.ultimoDia;
      const z = x.faz.get(d.fazenda) ?? { meta: 0, real: 0 }; z.meta += d.meta; z.real += r; x.faz.set(d.fazenda, z);
      m.set(k, x);
    });
    const viva = (v: { ult: string; meta: number; real: number }) => Number(v.ult >= ini7 && v.meta - v.real > 0.5); // o que está andando nesta semana vem primeiro
    return [...m.entries()].filter(([, v]) => v.real > 0 || v.meta > 0).sort((a, b) => viva(b[1]) - viva(a[1]) || b[1].real - a[1].real);
  }, [dAnd, ini7]);

  const porDia = useMemo(() => {
    const m = new Map<string, Record<string, number | string>>();
    dTrab.forEach((d) => { const x = m.get(d.dia) ?? { dia: dm(d.dia), _k: d.dia }; x[d.atividade] = ((x[d.atividade] as number) ?? 0) + d.ha; m.set(d.dia, x); });
    return [...m.values()].sort((a, b) => String(a["_k"]).localeCompare(String(b["_k"])));
  }, [dTrab]);
  const ativs = [...new Set(dTrab.map((d) => d.atividade))];

  const dado = useEstadoDado();
  const diaDado = dado.ate ? format(dado.ate, "yyyy-MM-dd") : "";
  const semHoje = dado.parado && diaDado < hoje; // a coleta parou: hoje não é zero, é sem dado
  const semDado = `sem dado novo desde ${dm(diaDado)}`;

  // serviço começado e sem operação de 3 a 30 dias antes do último dado; sobra de medida e talhão largado há meses ficam só no Andamento
  const parados = useMemo(() => {
    const ref = new Date(`${diaDado && diaDado < hoje ? diaDado : hoje}T12:00:00`), ate = format(subDays(ref, 3), "yyyy-MM-dd"), de = format(subDays(ref, 30), "yyyy-MM-dd");
    return dAnd.filter((d) => d.situacao === "EM_ANDAMENTO" && d.restante >= SOBRA_HA && d.ultimoDia >= de && d.ultimoDia <= ate).sort((a, b) => b.restante - a.restante);
  }, [dAnd, diaDado, hoje]);

  return (
    <div className="space-y-5">
      {tv && <PainelTv aoFechar={() => setTv(false)} />}
      <PageHeader title="Visão geral" description={`Safra ${f.safra} · ${f.rotuloFazenda}`}>
        <Link to="/resumo-diario" search={{ dia: hojeCuiaba() }} className="inline-flex h-11 items-center gap-2 rounded-md border bg-card px-3 text-sm font-medium text-secondary md:h-9"><FileDown className="size-4" />Relatório do dia</Link>
        {!f.limitado && <button onClick={() => { setTv(true); void deitarCelular(); }} className="inline-flex h-11 items-center gap-2 rounded-md px-3 text-sm font-medium md:h-9" style={{ background: "#3E5923", color: "#F1F0E7" }}><Tv className="size-4" /><span className="md:hidden">Painel TV</span><span className="hidden md:inline">Abrir painel (TV)</span></button>}
      </PageHeader>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KpiCard titulo="Máquinas online agora" valor={!st.data || semHoje ? "—" : `${online}`} sub={semHoje ? semDado : !st.data ? (st.error ? "sem conexão com o banco" : "carregando") : `de ${monit.length} acompanhadas · leitura nas últimas 3 h`} tom={online && !semHoje ? "ok" : "neutro"} />
        <KpiCard titulo="Área trabalhada hoje" valor={trab.data && !semHoje ? `${fmt(haHoje, 0)} ha` : "—"} sub={semHoje ? semDado : trab.data ? `${plural(new Set(hojeT.map((d) => d.talhao)).size, "talhão", "talhões")} · ${plural(new Set(hojeT.map((d) => d.maquina)).size, "máquina", "máquinas")}` : trab.error ? "sem conexão com o banco" : "carregando"} />
        <KpiCard titulo="Máquinas trabalhando hoje" valor={!uti.data || semHoje ? "—" : String(trabalhando.length)} sub={semHoje ? semDado : !uti.data ? (uti.error ? "sem conexão com o banco" : "carregando") : `de ${dUti.length} com sinal`} />
        <KpiCard titulo="Horas trabalhando hoje" valor={!uti.data || semHoje ? "—" : hhmm(dUti.reduce((s, d) => s + d.trabalhandoS, 0))} sub={semHoje ? semDado : "soma das máquinas, parcial do dia"} />
        <KpiCard titulo="Talhões parados" valor={and.data ? String(parados.length) : "—"} sub={parados.length ? `faltam ${fmt(parados.reduce((s, d) => s + d.restante, 0), 0)} ha, sem operação há 3+ dias` : "em andamento, sem operação há 3+ dias"} tom={!and.data ? "neutro" : parados.length ? "alerta" : "ok"} />
      </div>

      <QuadroAcao agora={agoraMs} />
      <CartaoColheita />
      <PainelAlertasGraves />
      {st.data && <FazendasOnline maquinas={st.data} agora={agoraMs} />}

      {prazos.length > 0 && (
        <Painel titulo={`Metas da safra ${f.safra} · prazos de plantio`} acoes={<Link to="/andamento" className="text-xs text-secondary underline">Abrir andamento</Link>}>
          <div className="grid gap-4 md:grid-cols-3">
            {prazos.map((a) => {
              const r = ROTULO_PRAZO[a.status];
              const feito = a.status === "concluido" || a.status === "concluido-atrasado";
              return (
                <div key={a.cultura} className="rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-2"><b>{a.nome}</b><span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: `${r.cor}33`, color: "#222" }}>{r.texto}</span></div>
                  <div className="mb-1 mt-0.5 text-xs text-muted-foreground">prazo {a.prazo.slice(8, 10)}/{a.prazo.slice(5, 7)}/{a.prazo.slice(0, 4)}</div>
                  <Progresso pct={a.pct} />
                  <div className="mt-1.5 text-xs text-muted-foreground">
                    {fmt(a.realizado, 0)} de {fmt(a.meta, 0)} ha
                    {feito || a.diasRestantes < 0 ? ` · ${fmt(a.pctAtePrazo)}% plantado até o prazo${a.restante > 0.5 ? `, faltam ${fmt(a.restante, 0)} ha` : a.haAposPrazo > 0.5 ? `, ${fmt(a.haAposPrazo, 0)} ha depois` : ""}`
                      : ` · faltam ${fmt(a.restante, 0)} ha em ${a.diasRestantes} dias${a.haPorDiaNecessario ? ` (precisa de ${fmt(a.haPorDiaNecessario, 0)} ha/dia${a.ritmoAtual ? `, ritmo atual ${fmt(a.ritmoAtual, 0)}` : ""})` : ""}`}
                  </div>
                </div>
              );
            })}
          </div>
        </Painel>
      )}

      {colh && colh.talhoes.length > 0 && (() => {
        const corte = `${2000 + Number(f.safra.slice(3, 5))}-01-20`;
        const ha20 = haAte(colh, corte);
        const dmx = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "—");
        const mx = Math.max(1, ...colh.semanas.map((w) => w.total));
        const quais = f.fazenda || f.fazendas.map((x) => x.codigo), cap = capacidadeSemanal(quais), maqs = colheitadeirasDe(quais);
        return (
          <Painel titulo={`Previsão de colheita da soja ${f.safra}`}>
            <div className="grid gap-4 lg:grid-cols-[1fr_1.6fr]">
              <div className="grid grid-cols-2 gap-3">
                <KpiCard titulo="Início → fim previsto" valor={`${dmx(colh.inicio)} → ${dmx(colh.fim)}`} sub={`${fmt(colh.totalHa, 0)} ha de soja`} />
                <KpiCard titulo={`Previsto até ${dmx(corte)}`} valor={`${fmt((100 * ha20) / Math.max(1, colh.totalHa), 0)}%`} sub={`${fmt(ha20, 0)} ha`} />
                <KpiCard titulo="Semana de pico" valor={colh.picoSemana ? `${fmt(colh.picoSemana.total, 0)} ha` : "—"} sub={colh.picoSemana ? `${dmx(colh.picoSemana.ini)} a ${dmx(colh.picoSemana.fim)} · capacidade ${fmt(cap, 0)} ha` : undefined} tom={colh.picoSemana && colh.picoSemana.total > cap ? "alerta" : "neutro"} />
                <KpiCard titulo="Por mês" valor={colh.porMes.map((m) => fmt(m.ha, 0)).join(" · ")} sub={colh.porMes.map((m) => ["", "jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(m.mes.slice(5, 7))]).join(" · ")} />
              </div>
              <div className="space-y-1.5">
                {colh.semanas.map((w) => (
                  <div key={w.ini} className="flex items-center gap-3 text-xs">
                    <span className="w-24 shrink-0 text-muted-foreground">{w.rotulo}</span>
                    <div className="relative h-3.5 flex-1 overflow-hidden rounded bg-muted"><div className="h-full" style={{ width: `${(100 * w.total) / mx}%`, background: w.total > cap ? "#E8744F" : "#A0C64B" }} /></div>
                    <span className="w-28 shrink-0 text-right tabular-nums"><b>{fmt(w.total, 0)}</b> ha · {fmt((100 * w.acum) / Math.max(1, colh.totalHa), 0)}%</span>
                  </div>
                ))}
                <div className="pt-1 text-[11px] text-muted-foreground">Barra vermelha = semana acima da capacidade de {fmt(cap, 0)} ha ({maqs} colheitadeiras × {fmt(HA_DIA_MAQUINA)} ha × {fmt(DIAS_COLHEITA_SEMANA)} dias de colheita por semana). Datas por talhão vêm das planilhas de semente{colh.haEstimada > 0 ? `; ${fmt(colh.haEstimada, 0)} ha fora das planilhas foram estimados pelo plantio` : ""}.</div>
              </div>
            </div>
          </Painel>
        );
      })()}

      {!fr.erroUso && (
        <Painel titulo={`Eficiência da frota GMS · últimos 7 dias${f.fazenda && !f.limitado ? " · todas as fazendas" : ""}`} acoes={<Link to="/analisar-maquina" className="text-xs text-secondary underline">Analisar máquinas</Link>}>
          <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
            <div className="grid grid-cols-2 gap-3">
              <KpiCard titulo="Utilização da frota" valor={fr.geral ? `${fmt(pctUso(fr.geral), 0)}%` : "—"} sub={`meta ${META_UTILIZACAO}% do tempo ligado`} tom={fr.geral && (pctUso(fr.geral) ?? 0) >= META_UTILIZACAO ? "ok" : "neutro"} />
              <KpiCard titulo="Tempo ocioso" valor={fr.geral ? `${fmt(pctOcioso(fr.geral), 0)}%` : "—"} sub={fr.geral ? `${fmt(fr.geral.ociosoL, 0)} l de diesel parado` : undefined} />
              <KpiCard titulo="Colheitadeiras colhendo" valor={fr.colhGeral && totalColheita(fr.colhGeral) > 0 ? `${fmt((100 * fr.colhGeral.colhendo) / totalColheita(fr.colhGeral), 0)}%` : "—"} sub={fr.colhGeral && totalColheita(fr.colhGeral) > 0 ? `${fmt((100 * fr.colhGeral.descarga) / totalColheita(fr.colhGeral), 0)}% parada em descarga` : "sem dados no período"} />
              <KpiCard titulo="Frota em risco" valor={String(fr.risco.length)} sub={`${fr.sem7.length} sem sinal há 7+ dias`} tom={fr.risco.length ? "alerta" : "ok"} />
            </div>
            <div className="space-y-2.5">
              {f.fazendas.map((fz) => {
                const x = fr.porFazenda.get(fz.codigo);
                const t = x ? x.trabalhando + x.transporte + x.ocioso : 0;
                return (
                  <div key={fz.codigo} className="flex items-center gap-3 text-sm">
                    <span className="w-24 shrink-0 font-medium text-secondary">{fz.nome}</span>
                    <div className="relative flex h-3.5 flex-1 overflow-hidden rounded bg-muted">
                      {x && t > 0 && ([[x.trabalhando, COR_JD.trabalho], [x.transporte, COR_JD.transporte], [x.ocioso, COR_JD.ocioso]] as [number, string][]).map(([v, c], i) => <div key={i} style={{ width: `${(100 * v) / t}%`, background: c }} />)}
                      <i className="absolute inset-y-0 w-0.5 bg-foreground/70" style={{ left: `${META_UTILIZACAO}%` }} />
                    </div>
                    <span className="w-32 shrink-0 whitespace-nowrap text-right tabular-nums text-muted-foreground"><b className="text-foreground">{x ? `${fmt(pctUso(x), 0)}%` : "—"}</b> · {x?.maquinas ?? 0} máq.</span>
                  </div>
                );
              })}
              <div className="flex gap-4 pt-1 text-[11px] text-muted-foreground"><span><i className="mr-1 inline-block size-2 rounded-sm" style={{ background: COR_JD.trabalho }} />Trabalhando</span><span><i className="mr-1 inline-block size-2 rounded-sm" style={{ background: COR_JD.transporte }} />Transporte</span><span><i className="mr-1 inline-block size-2 rounded-sm" style={{ background: COR_JD.ocioso }} />Ocioso</span><span>| meta {META_UTILIZACAO}%</span></div>
            </div>
          </div>
          {fr.meta.avaliadas > 0 && (
            <div className="mt-4 border-t pt-3">
              <div className="mb-2 text-sm"><b>{fr.meta.lista.length}</b> de {fr.meta.avaliadas} máquinas abaixo da meta de {META_UTILIZACAO}% <span className="text-xs text-muted-foreground">(ligadas 4 h+ na semana)</span></div>
              <div className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2 xl:grid-cols-3">
                {fr.meta.lista.slice(0, 9).map((m) => (
                  <div key={m.principalId} className="flex items-center justify-between gap-2"><span className="truncate"><b>{m.maquina}</b> <span className="text-muted-foreground">· {m.fazenda || "—"}</span></span><span className="tabular-nums" style={{ color: m.usoPct < META_UTILIZACAO - 20 ? "#C0392B" : "#B9741A" }}>{fmt(m.usoPct, 0)}% <span className="text-muted-foreground">· faltou {hhmm(m.faltaS)}</span></span></div>
                ))}
              </div>
            </div>
          )}
        </Painel>
      )}

      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <Painel titulo="Andamento da safra" acoes={<Link to="/andamento" className="text-xs text-secondary underline">Abrir andamento</Link>}>
          {and.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
          <div className="space-y-4">
            {camadas.map(([k, c]) => (
              <div key={k}>
                <div className="mb-1 flex items-baseline justify-between text-sm"><b>{c.nome}</b><span className="text-xs text-muted-foreground">{fmt(c.real, 0)} de {fmt(c.meta, 0)} ha</span></div>
                <Progresso pct={c.meta > 0 ? (100 * c.real) / c.meta : null} />
                {!f.fazenda && c.faz.size > 1 && (
                  <div className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-3">
                    {[...c.faz.entries()].sort().map(([fz, v]) => (
                      <div key={fz} className="flex items-center gap-2 text-xs text-muted-foreground"><span className="w-6">{fz}</span><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full bg-secondary/70" style={{ width: `${v.meta > 0 ? Math.min(100, (100 * v.real) / v.meta) : 0}%` }} /></div><span className="w-8 text-right tabular-nums">{v.meta > 0 ? fmt((100 * v.real) / v.meta, 0) : "—"}%</span></div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </Painel>

        <Painel titulo="Talhões parados" acoes={<Link to="/andamento" className="text-xs text-secondary underline">Abrir andamento</Link>}>
          {!and.data ? <p className="text-sm text-muted-foreground">{and.error ? "Sem conexão com o banco." : "Carregando…"}</p> : parados.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum talhão parado no momento.</p> : (
            <>
            <ul className="divide-y text-sm">
              {parados.slice(0, LISTA_PARADOS).map((d) => (
                <li key={d.id} className="flex items-center justify-between py-1.5"><span><b>{d.talhao}</b> <span className="text-xs text-muted-foreground">{TIPO[d.tipo] ?? d.tipo} · {CULT[d.cultura] ?? d.cultura}</span></span><span className="text-right text-xs text-muted-foreground">faltam <b className="text-foreground">{fmt(d.restante, 0)} ha</b> · parado desde {dm(d.ultimoDia)}</span></li>
              ))}
            </ul>
            {parados.length > LISTA_PARADOS && <p className="mt-2 text-xs text-muted-foreground">+ {parados.length - LISTA_PARADOS} talhões</p>}
            </>
          )}
        </Painel>
      </div>

      <Painel titulo="Área trabalhada nos últimos 7 dias (ha)" acoes={<Link to="/analisar-trabalho" className="text-xs text-secondary underline">Analisar trabalho</Link>}>
        <div style={{ height: 250 }}>
          <ResponsiveContainer>
            <BarChart data={porDia}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="dia" /><YAxis /><Tooltip /><Legend formatter={(v) => <span style={{ color: "#222222" }}>{v}</span>} />
              {ativs.map((a) => <Bar key={a} dataKey={a} name={NOME[a] ?? a} stackId="a" fill={COR[a] ?? "#7F7F7F"} />)}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Painel>
    </div>
  );
}
