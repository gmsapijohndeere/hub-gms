import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { format, subDays } from "date-fns";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PageHeader } from "@/components/layout/page-header";
import { KpiCard, Painel, Tabela, fmt, fmtHa, type Coluna } from "@/components/gms/kit";
import { FiltroSelect } from "@/components/gms/kit";
import { FAZENDAS, janelaSafra, useFiltros } from "@/lib/filtros";
import { listTrabalhoDia } from "@/lib/trabalho";
import { LISTA_SISTEMAS, SISTEMAS, agrupar, participacaoPct, porSemana, resumir, useEconomiaSeletiva, type LinhaSeletiva, type ResumoSeletiva, type Sistema } from "@/lib/seletiva";

export const Route = createFileRoute("/_app/seletiva")({
  head: () => ({ meta: [{ title: "Pulverização seletiva — VAR GMS" }, { name: "description", content: "Uso do SaveFarm e do See & Spray e economia de calda por sistema, fazenda e máquina." }] }),
  component: Seletiva,
});

const nomeFaz = (c: string) => FAZENDAS.find((x) => x.codigo === c)?.nome ?? (c || "—");
const pct = (v: number | null, d = 1) => (v == null ? "—" : `${fmt(v, d)}%`);
const PERIODOS = [{ value: "30", label: "Últimos 30 dias" }, { value: "7", label: "Últimos 7 dias" }];

interface LinhaMaq { chave: string; maquina: string; fazenda: string; sistema: Sistema; r: ResumoSeletiva }

/** Logos de cada sistema: a da SaveFarm é a do site oficial (letras brancas, por isso o fundo azul escuro). */
function Marca({ s }: { s: Sistema }) {
  if (s === "SAVEFARM") return <img src="https://www.savefarm.com.br/front/images/logos/logo_savefarm.svg" alt="SaveFarm" className="h-8 w-auto" />;
  return <span className="flex items-center gap-2"><img src="/logos/johndeere.svg" alt="John Deere" className="size-8" /><span className="text-base font-bold" style={{ color: SISTEMAS[s].cor }}>See &amp; Spray</span></span>;
}

function KpisSistema({ s, r }: { s: Sistema; r: ResumoSeletiva }) {
  const ss = s === "SEA_SPRAY";
  const { cor, fundo } = SISTEMAS[s];
  const estilo = { background: fundo, borderColor: `${cor}66` };
  return (
    <section className="overflow-hidden rounded-xl border-2 bg-card shadow-sm" style={{ borderColor: cor }} aria-label={SISTEMAS[s].nome}>
      <header className="flex min-h-14 items-center px-4 py-2" style={{ background: ss ? fundo : "#0B2F5E", borderBottom: `3px solid ${cor}` }}><Marca s={s} /></header>
      <div className="p-4">
        {r.ha === 0 ? <p className="text-sm text-muted-foreground">Sem operações no período.</p> : (
          <div className="grid grid-cols-2 gap-3">
            <KpiCard estilo={estilo} titulo="Economia de calda" valor={<span style={{ color: cor }}>{pct(r.economiaPct)}</span>} sub={`${fmt(r.litrosEconomizados, 0)} L de ${fmt(r.litrosPrevistos, 0)} L previstos`} />
            <KpiCard estilo={estilo} titulo="Área trabalhada" valor={`${fmtHa(r.ha)} ha`} sub={ss ? `${pct(r.naoAplicadaPct, 0)} sem calda · ${fmtHa(r.haAplicada)} ha aplicados` : `${fmtHa(r.haAplicada)} ha aplicados`} />
            <KpiCard estilo={estilo} titulo="Uso das máquinas" valor={`${r.maquinas} máq.`} sub={`${r.diasMaquina} dias-máquina · ${fmt(r.horas, 0)} h`} />
            <KpiCard estilo={estilo} titulo="Rendimento" valor={r.haPorHora == null ? "—" : `${fmt(r.haPorHora, 1)} ha/h`} sub={r.coberturaPct == null ? undefined : `taxa alvo registrada em ${fmt(r.coberturaPct, 0)}% da área`} />
          </div>
        )}
      </div>
    </section>
  );
}

function Seletiva() {
  const f = useFiltros();
  const [janela, setJanela] = useState("");
  const hoje = format(new Date(), "yyyy-MM-dd");
  const j = janelaSafra(f.safra);
  const ini = janela ? format(subDays(new Date(), Number(janela) - 1), "yyyy-MM-dd") : j.ini;
  const fim = janela ? hoje : j.fim;
  const q = useEconomiaSeletiva(ini, fim);
  // todos os hectares pulverizados no mesmo período, para a participação da seletiva
  const conv = useQuery({ queryKey: ["trabalho-dia", ini, fim], queryFn: () => listTrabalhoDia(ini, fim), staleTime: 10 * 60_000, retry: false });

  const rows = useMemo(() => (q.data ?? []).filter((r) => !f.fazenda || r.fazenda === f.fazenda), [q.data, f.fazenda]);
  const porSist = useMemo(() => Object.fromEntries(LISTA_SISTEMAS.map((s) => [s, resumir(rows.filter((r) => r.sistema === s))])) as Record<Sistema, ResumoSeletiva>, [rows]);
  const total = useMemo(() => resumir(rows), [rows]);
  const semanas = useMemo(() => porSemana(rows), [rows]);
  const haPulv = (conv.data ?? []).filter((d) => d.atividade === "PULVERIZACAO" && (!f.fazenda || d.fazenda === f.fazenda)).reduce((s, d) => s + d.ha, 0);
  const particip = conv.data ? participacaoPct(total.ha, haPulv) : null;

  const maquinas = useMemo<LinhaMaq[]>(() => [...agrupar(rows, (r) => `${r.fazenda}|${r.maquina}|${r.sistema}`).entries()].map(([chave, rs]) => ({ chave, maquina: rs[0]!.maquina, fazenda: rs[0]!.fazenda, sistema: rs[0]!.sistema, r: resumir(rs) })), [rows]);
  const fazendas = useMemo(() => [...agrupar(rows, (r) => r.fazenda).entries()].map(([fz, rs]) => ({ fazenda: fz, r: resumir(rs), sf: resumir(rs.filter((x) => x.sistema === "SAVEFARM")), ss: resumir(rs.filter((x) => x.sistema === "SEA_SPRAY")) })).sort((a, b) => b.r.ha - a.r.ha), [rows]);

  const colMaq: Coluna<LinhaMaq>[] = [
    { id: "maq", titulo: "Máquina", valor: (x) => x.maquina },
    { id: "faz", titulo: "Fazenda", valor: (x) => nomeFaz(x.fazenda) },
    { id: "sis", titulo: "Sistema", valor: (x) => SISTEMAS[x.sistema].nome },
    { id: "dias", titulo: "Dias de uso", alinhar: "right", valor: (x) => x.r.diasMaquina, celula: (x) => fmt(x.r.diasMaquina, 0) },
    { id: "ha", titulo: "Área (ha)", alinhar: "right", valor: (x) => Math.round(x.r.ha), celula: (x) => fmt(x.r.ha, 0) },
    { id: "h", titulo: "Horas", alinhar: "right", valor: (x) => Math.round(x.r.horas * 10) / 10, celula: (x) => fmt(x.r.horas, 1) },
    { id: "hah", titulo: "ha/h", alinhar: "right", valor: (x) => (x.r.haPorHora == null ? null : Math.round(x.r.haPorHora * 10) / 10), celula: (x) => fmt(x.r.haPorHora, 1) },
    { id: "ec", titulo: "Economia", alinhar: "right", valor: (x) => (x.r.economiaPct == null ? null : Math.round(x.r.economiaPct * 10) / 10), celula: (x) => pct(x.r.economiaPct) },
    { id: "lt", titulo: "Economizado (L)", alinhar: "right", valor: (x) => Math.round(x.r.litrosEconomizados), celula: (x) => fmt(x.r.litrosEconomizados, 0) },
    { id: "sem", titulo: "Sem calda (%)", alinhar: "right", valor: (x) => (x.r.naoAplicadaPct == null ? null : Math.round(x.r.naoAplicadaPct)), celula: (x) => (x.sistema === "SEA_SPRAY" ? pct(x.r.naoAplicadaPct, 0) : "—") },
  ];

  return (
    <div>
      <PageHeader grupo="Analisar" title="Pulverização seletiva" description={`Safra ${f.safra} · ${f.rotuloFazenda} · ${ini.split("-").reverse().join("/")} a ${fim.split("-").reverse().join("/")}`}>
        <FiltroSelect valor={janela} onChange={setJanela} opcoes={PERIODOS} todos="Safra inteira (desde 01/09)" />
      </PageHeader>

      {q.error && <div className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">Não foi possível carregar os dados da pulverização seletiva.</div>}
      {q.isLoading && <p className="mb-4 text-sm text-muted-foreground">Carregando…</p>}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard titulo="Área com seletiva" valor={`${fmtHa(total.ha)} ha`} sub={`${total.maquinas} máquinas · ${total.dias} dias com operação`} />
        <KpiCard titulo="Economia de calda" valor={pct(total.economiaPct)} sub={`${fmt(total.litrosEconomizados, 0)} L economizados`} />
        <KpiCard titulo="Participação na pulverização" valor={pct(particip, 0)} sub={conv.error ? "área pulverizada indisponível" : "da área pulverizada já é seletiva"} />
        <KpiCard titulo="Calda utilizada" valor={`${fmt(total.litrosUsados / 1000, 1)} mil L`} sub={`previstos ${fmt(total.litrosPrevistos / 1000, 1)} mil L`} />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        {LISTA_SISTEMAS.map((s) => <KpisSistema key={s} s={s} r={porSist[s]} />)}
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Painel titulo="Área trabalhada por semana (ha)">
          <div style={{ height: 250 }}>
            <ResponsiveContainer>
              <BarChart data={semanas}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="rotulo" /><YAxis /><Tooltip /><Legend formatter={(v) => <span style={{ color: "#222222" }}>{v}</span>} />
                {LISTA_SISTEMAS.map((s) => <Bar key={s} dataKey={s} name={SISTEMAS[s].nome} stackId="a" fill={SISTEMAS[s].cor} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Painel>
        <Painel titulo="Economia de calda por semana (%)">
          <div style={{ height: 250 }}>
            <ResponsiveContainer>
              <LineChart data={semanas.map((w) => ({ rotulo: w.rotulo, SAVEFARM: w.econSAVEFARM == null ? null : Math.round(w.econSAVEFARM * 10) / 10, SEA_SPRAY: w.econSEA_SPRAY == null ? null : Math.round(w.econSEA_SPRAY * 10) / 10 }))}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="rotulo" /><YAxis unit="%" /><Tooltip /><Legend formatter={(v) => <span style={{ color: "#222222" }}>{v}</span>} />
                {LISTA_SISTEMAS.map((s) => <Line key={s} type="monotone" dataKey={s} name={SISTEMAS[s].nome} stroke={SISTEMAS[s].cor} strokeWidth={2.5} dot={{ r: 3 }} connectNulls />)}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Painel>
      </div>

      <Painel titulo="Por fazenda" className="mb-4">
        <Tabela<(typeof fazendas)[number]> chave={(x) => x.fazenda} altura={320} exportar="seletiva-por-fazenda"
          colunas={[
            { id: "faz", titulo: "Fazenda", valor: (x) => nomeFaz(x.fazenda) },
            { id: "ha", titulo: "Área (ha)", alinhar: "right", valor: (x) => Math.round(x.r.ha), celula: (x) => fmt(x.r.ha, 0) },
            { id: "sf", titulo: "SaveFarm (ha)", alinhar: "right", valor: (x) => Math.round(x.sf.ha), celula: (x) => fmt(x.sf.ha, 0) },
            { id: "sfe", titulo: "SaveFarm economia", alinhar: "right", valor: (x) => (x.sf.economiaPct == null ? null : Math.round(x.sf.economiaPct * 10) / 10), celula: (x) => pct(x.sf.economiaPct) },
            { id: "ss", titulo: "See & Spray (ha)", alinhar: "right", valor: (x) => Math.round(x.ss.ha), celula: (x) => fmt(x.ss.ha, 0) },
            { id: "sse", titulo: "See & Spray economia", alinhar: "right", valor: (x) => (x.ss.economiaPct == null ? null : Math.round(x.ss.economiaPct * 10) / 10), celula: (x) => pct(x.ss.economiaPct) },
            { id: "lt", titulo: "Economizado (L)", alinhar: "right", valor: (x) => Math.round(x.r.litrosEconomizados), celula: (x) => fmt(x.r.litrosEconomizados, 0) },
          ]}
          linhas={fazendas}
          cartao={{ titulo: (x) => nomeFaz(x.fazenda), destaque: (x) => pct(x.r.economiaPct), campos: ["ha", "sf", "ss", "lt"] }}
        />
      </Painel>

      <Painel titulo="Por máquina">
        <Tabela<LinhaMaq> colunas={colMaq} linhas={maquinas} chave={(x) => x.chave} exportar="seletiva-por-maquina" ordemInicial={{ id: "ha", dir: "desc" }}
          cartao={{ titulo: (x) => x.maquina, destaque: (x) => pct(x.r.economiaPct), campos: ["faz", "sis", "dias", "ha", "h", "hah"] }} />
      </Painel>
    </div>
  );
}

export type { LinhaSeletiva };
