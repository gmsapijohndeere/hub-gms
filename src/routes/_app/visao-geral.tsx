import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { FileDown, PlusCircle, Tv } from "lucide-react";
import { format, subDays } from "date-fns";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PageHeader } from "@/components/layout/page-header";
import { KpiCard, Painel, fmt, fmtHa, dm } from "@/components/gms/kit";
import { listTrabalhoDia } from "@/lib/trabalho";
import { listUtilizacao, hhmm } from "@/lib/utilizacao";
import { COR_OP } from "@/lib/cores-operacao";
import { useFiltros } from "@/lib/filtros";
import { PainelTv } from "@/components/painel/painel-tv";
import { deitarCelular } from "@/lib/palco-tv";
import { REABRIR_TV } from "@/lib/atualizacao";
import { useAuth } from "@/hooks/use-auth";
import { podeLancar } from "@/lib/lancar";
import { useFrota } from "@/lib/frota-uso";
import { FazendasOnline } from "@/components/fazendas-online";
import { StatusOperacoes } from "@/components/status-operacoes";
import { listAndamento } from "@/lib/andamento";
import { andamentoDoDia, geralDoDia, safraDoDia } from "@/lib/andamento-dia";
import { META_UTILIZACAO, pctOcioso, pctUso, totalColheita } from "@/lib/frota";
import { COR_JD } from "@/lib/brand";
import { useEstadoDado } from "@/lib/pulso";
import { operacoesDeHoje } from "@/lib/operacoes-hoje";
import { hojeCuiaba } from "@/lib/resumo-dia";
import { estadoMaquina, monitoradas, useMaquinasStatus } from "@/lib/status-maquinas";

export const Route = createFileRoute("/_app/visao-geral")({
  head: () => ({ meta: [{ title: "Visão geral — VAR GMS" }, { name: "description", content: "Resumo da safra e das operações de hoje." }] }),
  component: VisaoGeral,
});

const NOME: Record<string, string> = { PULVERIZACAO: "Pulverização", FERTILIZANTE: "Fertilizante", PREPARO_SOLO: "Preparo de solo", PLANTIO: "Plantio", COLHEITA: "Colheita" };

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function VisaoGeral() {
  const f = useFiltros();
  const [tv, setTv] = useState(() => typeof window !== "undefined" && (new URLSearchParams(window.location.search).get("painel") === "1" || sessionStorage.getItem(REABRIR_TV) === "1"));
  useEffect(() => sessionStorage.removeItem(REABRIR_TV), []);
  const { user } = useAuth();
  const st = useMaquinasStatus();
  const [agoraMs, setAgoraMs] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setAgoraMs(Date.now()), 60_000); return () => clearInterval(t); }, []);
  const monit = useMemo(() => monitoradas(st.data ?? [], agoraMs).filter((m) => !f.fazenda || m.fazenda === f.fazenda), [st.data, f.fazenda, agoraMs]);
  const online = monit.filter((m) => estadoMaquina(m.lidoEm, agoraMs) === "online").length;
  const fr = useFrota(agoraMs);
  const hoje = format(new Date(), "yyyy-MM-dd");
  const ini7 = format(subDays(new Date(), 6), "yyyy-MM-dd");
  const ini8 = format(subDays(new Date(), 7), "yyyy-MM-dd"); // os 7 dias anteriores, para a média, e hoje
  const trab = useQuery({ queryKey: ["trabalho-dia", ini8, hoje], queryFn: () => listTrabalhoDia(ini8, hoje) });
  const uti = useQuery({ queryKey: ["utilizacao", hoje, hoje], queryFn: () => listUtilizacao(hoje, hoje), retry: false });

  const dTrab = useMemo(() => (trab.data ?? []).filter((d) => !f.fazenda || d.fazenda === f.fazenda), [trab.data, f.fazenda]);
  const dUti = useMemo(() => (uti.data ?? []).filter((d) => !f.fazenda || d.fazenda === f.fazenda), [uti.data, f.fazenda]);

  const safraHoje = safraDoDia(hoje);
  const and = useQuery({ queryKey: ["andamento", safraHoje], queryFn: () => listAndamento(safraHoje) });
  const status = useMemo(() => { const l = (and.data ?? []).filter((a) => !f.fazenda || a.fazenda === f.fazenda); return geralDoDia(l, andamentoDoDia(l, [], hoje), hoje); }, [and.data, f.fazenda, hoje]);

  const operacoes = useMemo(() => operacoesDeHoje(dTrab, hoje), [dTrab, hoje]);
  const trabalhando = dUti.filter((d) => d.trabalhandoS > 0);

  const horasS = dUti.reduce((t, d) => t + d.trabalhandoS, 0);

  const porDia = useMemo(() => {
    const m = new Map<string, Record<string, number | string>>();
    dTrab.filter((d) => d.dia >= ini7).forEach((d) => { const x = m.get(d.dia) ?? { dia: dm(d.dia), _k: d.dia }; x[d.atividade] = ((x[d.atividade] as number) ?? 0) + d.ha; m.set(d.dia, x); });
    return [...m.values()].sort((a, b) => String(a["_k"]).localeCompare(String(b["_k"])));
  }, [dTrab, ini7]);
  const totais = useMemo(() => {
    const m = new Map<string, number>();
    dTrab.filter((d) => d.dia >= ini7).forEach((d) => m.set(d.atividade, (m.get(d.atividade) ?? 0) + d.ha));
    return [...m].filter(([, ha]) => ha > 0).sort((a, b) => b[1] - a[1]);
  }, [dTrab, ini7]);
  const ativs = totais.map(([a]) => a);

  const dado = useEstadoDado();
  const diaDado = dado.ate ? format(dado.ate, "yyyy-MM-dd") : "";
  const semHoje = dado.parado && diaDado < hoje; // a coleta parou: hoje não é zero, é sem dado
  const semDado = `sem dado novo desde ${dm(diaDado)}`;

  return (
    <div className="space-y-5">
      {tv && <PainelTv aoFechar={() => setTv(false)} />}
      <PageHeader title="Visão geral" description={`Safra ${f.safra} · ${f.rotuloFazenda}`}>
        {podeLancar(user) && <Link to="/lancar" className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-3 text-sm font-semibold text-foreground md:h-9"><PlusCircle className="size-4" />Lançar hectares</Link>}
        <Link to="/resumo-diario" search={{ dia: hojeCuiaba() }} className="inline-flex h-11 items-center gap-2 rounded-md border bg-card px-3 text-sm font-medium text-secondary md:h-9"><FileDown className="size-4" />Relatório do dia</Link>
        {!f.limitado && <button onClick={() => { setTv(true); void deitarCelular(); }} className="inline-flex h-11 items-center gap-2 rounded-md px-3 text-sm font-medium md:h-9" style={{ background: "#3E5923", color: "#F1F0E7" }}><Tv className="size-4" /><span className="md:hidden">Painel TV</span><span className="hidden md:inline">Abrir painel (TV)</span></button>}
      </PageHeader>
      {status.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-3"><h2 className="text-sm font-semibold text-secondary">Plantio e colheita em andamento</h2><Link to="/andamento" className="text-xs text-secondary underline">Ver andamento</Link></div>
          <StatusOperacoes ops={status} nomeDe={(z) => f.fazendas.find((x) => x.codigo === z)?.nome ?? z} noDia={(a) => dTrab.reduce((t, d) => t + (d.dia === hoje && d.fazenda === a.fazenda && d.atividade === a.atividade && d.cultura.split("_")[0] === a.cultura ? d.ha : 0), 0)} />
        </div>
      )}
      <Painel titulo="Operações de hoje" acoes={<Link to="/analisar-trabalho" className="text-xs text-secondary underline">Analisar trabalho</Link>}>
        {!trab.data || semHoje ? <p className="text-sm text-muted-foreground">{semHoje ? `Sem dado novo desde ${dm(diaDado)}.` : trab.error ? "Sem conexão com o banco." : "Carregando…"}</p> : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {operacoes.map((o) => (
              <div key={o.chave} className="rounded-xl border border-l-4 p-3" style={{ borderLeftColor: COR_OP[o.atividade] ?? "#7F7F7F" }}>
                <div className="text-xs font-medium text-muted-foreground">{o.nome}</div>
                <div className={`mt-1 text-2xl font-bold tabular-nums tracking-tight ${o.ha > 0 ? "text-secondary" : "text-muted-foreground"}`}>{fmtHa(o.ha)} <span className="text-sm font-medium">ha</span></div>
                <div className="mt-0.5 text-xs text-muted-foreground">{o.ha > 0 ? `${plural(o.talhoes, "talhão", "talhões")} · ${plural(o.maquinas, "máquina", "máquinas")}` : "nada hoje"}</div>
                {o.ha > 0 && !f.fazenda && <div className="mt-0.5 text-xs text-muted-foreground">{o.porFazenda.map((x) => `${x.fazenda} ${fmtHa(x.ha)}`).join(" · ")}</div>}
                {(o.media != null || o.haPorHora != null) && (
                  <div className="mt-2 space-y-0.5 border-t pt-1.5 text-xs">
                    {o.media != null && <div>Média <b>{fmtHa(o.media)}</b> ha/dia</div>}
                    {o.haPorHora != null && <div>Rende <b>{fmt(o.haPorHora)}</b> ha/h por máquina</div>}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        <div className="mt-3 text-[11px] text-muted-foreground">Média: dias com a operação nos 7 dias anteriores</div>
      </Painel>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard titulo="Total de máquinas" valor={st.data ? String(monit.length) : "—"} sub={st.data ? "com sinal nos últimos 30 dias" : st.error ? "sem conexão com o banco" : "carregando"} />
        <KpiCard titulo="Online agora" valor={!st.data || semHoje ? "—" : String(online)} sub={semHoje ? semDado : "sinal nas últimas 3 h"} tom={online && !semHoje ? "ok" : "neutro"} />
        <KpiCard titulo="Trabalhando hoje" valor={!uti.data || semHoje ? "—" : String(trabalhando.length)} sub={semHoje ? semDado : !uti.data ? (uti.error ? "sem conexão com o banco" : "carregando") : `de ${dUti.length} com sinal hoje`} />
        <KpiCard titulo="Horas trabalhando hoje" valor={!uti.data || semHoje ? "—" : hhmm(horasS)} sub={semHoje ? semDado : trabalhando.length ? `média de ${hhmm(Math.round(horasS / trabalhando.length))} por máquina` : "soma das máquinas"} />
      </div>

      {st.data && <FazendasOnline maquinas={st.data} agora={agoraMs} />}

      {!fr.erroUso && (
        <Painel titulo={`${f.limitado ? "Eficiência das máquinas" : "Eficiência da frota GMS"} · últimos 7 dias${f.fazenda && !f.limitado ? " · todas as fazendas" : ""}`} acoes={<Link to="/analisar-maquina" className="text-xs text-secondary underline">Analisar máquinas</Link>}>
          <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
            <div className="grid grid-cols-2 gap-3">
              <KpiCard titulo="Utilização da frota" valor={fr.geral ? `${fmt(pctUso(fr.geral), 0)}%` : "—"} sub={`meta ${META_UTILIZACAO}% do tempo ligado`} tom={fr.geral && (pctUso(fr.geral) ?? 0) >= META_UTILIZACAO ? "ok" : "neutro"} />
              <KpiCard titulo="Tempo ocioso" valor={fr.geral ? `${fmt(pctOcioso(fr.geral), 0)}%` : "—"} sub={fr.geral ? `${fmt(fr.geral.ociosoL, 0)} l de diesel parado` : undefined} />
              {!f.limitado && <><KpiCard titulo="Colheitadeiras colhendo" valor={fr.colhGeral && totalColheita(fr.colhGeral) > 0 ? `${fmt((100 * fr.colhGeral.colhendo) / totalColheita(fr.colhGeral), 0)}%` : "—"} sub={fr.colhGeral && totalColheita(fr.colhGeral) > 0 ? `${fmt((100 * fr.colhGeral.descarga) / totalColheita(fr.colhGeral), 0)}% parada em descarga` : "sem dados no período"} />
              <KpiCard titulo="Frota em risco" valor={String(fr.risco.length)} sub={`${fr.sem7.length} sem sinal há 7+ dias`} tom={fr.risco.length ? "alerta" : "ok"} /></>}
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
                  <div key={m.principalId} className="flex items-center justify-between gap-2"><span className="min-w-0 truncate"><b>{m.maquina}</b>{!f.limitado && <span className="text-muted-foreground"> · {m.fazenda || "—"}</span>}</span><span className="shrink-0 whitespace-nowrap tabular-nums" style={{ color: m.usoPct < META_UTILIZACAO - 20 ? "#C0392B" : "#B9741A" }}>{fmt(m.usoPct, 0)}% <span className="text-muted-foreground">· {hhmm(m.faltaS)} abaixo da meta</span></span></div>
                ))}
              </div>
            </div>
          )}
        </Painel>
      )}

      <Painel titulo={`Área trabalhada nos últimos 7 dias (ha) · ${f.rotuloFazenda}`} acoes={<Link to="/analisar-trabalho" className="text-xs text-secondary underline">Analisar trabalho</Link>}>
        <div style={{ height: 250 }}>
          <ResponsiveContainer>
            <BarChart data={porDia}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="dia" /><YAxis /><Tooltip formatter={(v, n) => [`${fmtHa(Number(v))} ha`, n]} />
              {ativs.map((a) => <Bar key={a} dataKey={a} name={NOME[a] ?? a} stackId="a" fill={COR_OP[a] ?? "#7F7F7F"} />)}
            </BarChart>
          </ResponsiveContainer>
        </div>
        <ul className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {totais.map(([a, ha]) => <li key={a} className="flex items-center gap-2"><i className="size-3 shrink-0 rounded-sm" style={{ background: COR_OP[a] ?? "#7F7F7F" }} /><span className="flex-1">{NOME[a] ?? a}</span><b className="whitespace-nowrap tabular-nums">{fmtHa(ha)} ha</b></li>)}
        </ul>
      </Painel>
    </div>
  );
}
