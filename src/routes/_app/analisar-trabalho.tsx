import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { format, subDays } from "date-fns";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { listTrabalhoDia } from "@/lib/trabalho";
import { ExportarPdf } from "@/components/export-pdf";
import { RelatorioOperacao } from "@/components/relatorio-operacao";
import { fmtUnid } from "@/lib/relatorio-html";
import { prefetchMapa } from "@/lib/mapa-operacao";

export const Route = createFileRoute("/_app/analisar-trabalho")({
  component: AnalisarTrabalho,
});

const COR: Record<string, string> = {
  PULVERIZACAO: "#5DB534",
  FERTILIZANTE: "#E1B75A",
  PREPARO_SOLO: "#6D4B16",
  PLANTIO: "#A0C64B",
  COLHEITA: "#3E5923",
};
const NOME: Record<string, string> = {
  PULVERIZACAO: "Pulverização",
  FERTILIZANTE: "Fertilizante",
  PREPARO_SOLO: "Preparo de solo",
  PLANTIO: "Plantio",
  COLHEITA: "Colheita",
};
const fmt = (v: number | null | undefined, d = 1) =>
  v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const dm = (d: string) => d.split("-").reverse().slice(0, 2).join("/");

function AnalisarTrabalho() {
  const [ini, setIni] = useState(format(subDays(new Date(), 6), "yyyy-MM-dd"));
  const [fim, setFim] = useState(format(new Date(), "yyyy-MM-dd"));
  const [fazenda, setFazenda] = useState("");
  const [atividade, setAtividade] = useState("");
  const [maquina, setMaquina] = useState("");
  const areaRef = useRef<HTMLDivElement>(null);
  const [visao, setVisao] = useState<"detalhe" | "talhao">("detalhe");
  const [relat, setRelat] = useState<{ op: string; dia: string; titulo: string } | null>(null);

  const q = useQuery({ queryKey: ["trabalho-dia", ini, fim], queryFn: () => listTrabalhoDia(ini, fim) });
  const dados = q.data ?? [];
  const fazendas = useMemo(() => [...new Set(dados.map((d) => d.fazenda).filter(Boolean))].sort(), [dados]);
  const atividades = useMemo(() => [...new Set(dados.map((d) => d.atividade))].sort(), [dados]);
  const maquinas = useMemo(() => [...new Set(dados.map((d) => d.maquina).filter(Boolean))].sort(), [dados]);
  const f = dados.filter((d) => (!fazenda || d.fazenda === fazenda) && (!atividade || d.atividade === atividade) && (!maquina || d.maquina === maquina));
  const aplicarEscopo = (e: string) => {
    const ant = { fazenda, atividade, maquina };
    setFazenda(e.startsWith("f:") ? e.slice(2) : ""); setAtividade(""); setMaquina(e.startsWith("m:") ? e.slice(2) : "");
    return () => { setFazenda(ant.fazenda); setAtividade(ant.atividade); setMaquina(ant.maquina); };
  };
  const descAtual = [fazenda && `Fazenda ${fazenda}`, maquina && `Máquina ${maquina}`, atividade && (NOME[atividade] ?? atividade), `${dm(ini)} a ${dm(fim)}`].filter(Boolean).join(" · ");

  const kpi = useMemo(() => {
    const talhoes = new Set(f.map((d) => d.fazenda + d.talhao));
    const ha = f.reduce((s, d) => s + d.ha, 0);
    const horas = f.reduce((s, d) => s + d.horas, 0);
    const litros = f.reduce((s, d) => s + (d.litros ?? 0), 0);
    return { talhoes: talhoes.size, ha, horas, rend: horas > 0 ? ha / horas : null, lha: ha > 0 ? litros / ha : null };
  }, [f]);

  const porDia = useMemo(() => {
    const m = new Map<string, Record<string, number | string>>();
    f.forEach((d) => {
      const x = m.get(d.dia) ?? { dia: dm(d.dia), _k: d.dia };
      x[d.atividade] = ((x[d.atividade] as number) ?? 0) + d.ha;
      m.set(d.dia, x);
    });
    return [...m.values()].sort((a, b) => String(a._k).localeCompare(String(b._k)));
  }, [f]);

  const porTalhao = useMemo(() => {
    const m = new Map<string, { fazenda: string; talhao: string; atividade: string; ha: number; horas: number; litros: number; dias: Set<string>; maq: Set<string> }>();
    f.forEach((d) => {
      const k = [d.fazenda, d.talhao, d.atividade].join("|");
      const x = m.get(k) ?? { fazenda: d.fazenda, talhao: d.talhao, atividade: d.atividade, ha: 0, horas: 0, litros: 0, dias: new Set(), maq: new Set() };
      x.ha += d.ha; x.horas += d.horas; x.litros += d.litros ?? 0; x.dias.add(d.dia); x.maq.add(d.maquina);
      m.set(k, x);
    });
    return [...m.values()].sort((a, b) => a.fazenda.localeCompare(b.fazenda) || a.talhao.localeCompare(b.talhao));
  }, [f]);

  const usadas = atividades.filter((a) => porDia.some((r) => r[a] != null));

  return (
    <div ref={areaRef} className="space-y-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">Analisar Trabalho</h1>
        <p className="text-sm text-muted-foreground">Dados John Deere · operações por talhão, máquina e operador</p>
      </div>
        <ExportarPdf titulo="Analisar Trabalho" areaRef={areaRef} aplicar={aplicarEscopo} descricaoAtual={descAtual}
          opcoes={[...fazendas.map((x) => ({ value: `f:${x}`, label: `Fazenda ${x}` })), ...maquinas.map((x) => ({ value: `m:${x}`, label: `Máquina ${x}` }))]} />
      </div>

      <div className="no-print flex flex-wrap gap-3 text-sm">
        <label>De <input type="date" value={ini} onChange={(e) => setIni(e.target.value)} className="ml-1 rounded border px-2 py-1" /></label>
        <label>Até <input type="date" value={fim} onChange={(e) => setFim(e.target.value)} className="ml-1 rounded border px-2 py-1" /></label>
        <select value={fazenda} onChange={(e) => setFazenda(e.target.value)} className="rounded border px-2 py-1">
          <option value="">Todas as fazendas</option>
          {fazendas.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select value={maquina} onChange={(e) => setMaquina(e.target.value)} className="rounded border px-2 py-1">
          <option value="">Todas as máquinas</option>
          {maquinas.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select value={atividade} onChange={(e) => setAtividade(e.target.value)} className="rounded border px-2 py-1">
          <option value="">Todas as atividades</option>
          {atividades.map((t) => <option key={t} value={t}>{NOME[t] ?? t}</option>)}
        </select>
        <select value={visao} onChange={(e) => setVisao(e.target.value as "detalhe" | "talhao")} className="rounded border px-2 py-1">
          <option value="detalhe">Detalhe (dia × máquina)</option>
          <option value="talhao">Resumo por talhão</option>
        </select>
      </div>

      {q.isLoading && <p>Carregando…</p>}
      {q.error && <p className="text-red-600">Erro: {(q.error as Error).message}</p>}

      <div className="grid gap-4 sm:grid-cols-4">
        {[["Talhões trabalhados", String(kpi.talhoes)], ["Área trabalhada (ha)", fmt(kpi.ha, 0)], ["Rendimento (ha/h)", fmt(kpi.rend)], ["Combustível (L/ha)", fmt(kpi.lha, 2)]].map(([k, v]) => (
          <div key={k} className="rounded-lg border p-4">
            <div className="text-xs text-muted-foreground">{k}</div>
            <div className="text-2xl font-bold" style={{ color: "#3E5923" }}>{v}</div>
          </div>
        ))}
      </div>

      {porDia.length > 0 && (
        <div className="rounded-lg border p-4">
          <h2 className="mb-2 font-semibold">Área por dia (ha)</h2>
          <div style={{ height: 260 }}>
            <ResponsiveContainer>
              <BarChart data={porDia}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="dia" /><YAxis /><Tooltip /><Legend />
                {usadas.map((a) => <Bar key={a} dataKey={a} name={NOME[a] ?? a} stackId="a" fill={COR[a] ?? "#7F7F7F"} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border">
        {visao === "detalhe" ? (
          <table className="w-full text-sm">
            <thead style={{ background: "#3E5923", color: "#F1F0E7" }}>
              <tr>{["Dia", "Faz.", "Talhão", "Atividade", "Máquina", "Operador", "Produto", "ha", "h", "ha/h", "km/h", "L/ha", "Taxa (aplic./alvo)", "Desvio", ""].map((h) => <th key={h} className="px-2 py-2 text-left">{h}</th>)}</tr>
            </thead>
            <tbody>
              {f.map((d, i) => (
                <tr key={`${d.operationId}|${d.dia}|${d.maquina}|${d.produto}|${i}`} className="border-t">
                  <td className="px-2 py-1">{dm(d.dia)}</td>
                  <td className="px-2 py-1">{d.fazenda}</td>
                  <td className="px-2 py-1">{d.talhao}</td>
                  <td className="px-2 py-1">{NOME[d.atividade] ?? d.atividade}</td>
                  <td className="px-2 py-1">{d.maquina}</td>
                  <td className="px-2 py-1">{d.operador || "—"}</td>
                  <td className="px-2 py-1">{d.produto || "—"}</td>
                  <td className="px-2 py-1">{fmt(d.ha)}</td>
                  <td className="px-2 py-1">{fmt(d.horas)}</td>
                  <td className="px-2 py-1">{fmt(d.haPorHora)}</td>
                  <td className="px-2 py-1">{fmt(d.velocidade)}</td>
                  <td className="px-2 py-1">{fmt(d.lPorHa, 2)}</td>
                  <td className="px-2 py-1">{d.taxaAplicada != null ? `${fmt(d.taxaAplicada)} / ${fmt(d.taxaAlvo)} ${fmtUnid(d.taxaUnid)}` : "—"}</td>
                  <td className="px-2 py-1 font-medium" style={{ color: d.alertaTaxa ? "#EA7F31" : undefined }}>{d.desvioPct != null ? `${fmt(d.desvioPct)}%` : "—"}</td>
                  <td className="no-print px-2 py-1">
                    {d.operationId && (
                      <button onMouseEnter={() => prefetchMapa(d.operationId)} onFocus={() => prefetchMapa(d.operationId)} onClick={() => setRelat({ op: d.operationId, dia: d.dia, titulo: `${d.fazenda} · ${d.talhao} · ${NOME[d.atividade] ?? d.atividade}` })}
                        className="whitespace-nowrap rounded px-2 py-0.5 text-xs" style={{ background: "#A0C64B", color: "#222222" }} title="Mapa e PDF da operação (dados da máquina)">
                        Mapa/PDF
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-sm">
            <thead style={{ background: "#3E5923", color: "#F1F0E7" }}>
              <tr>{["Faz.", "Talhão", "Atividade", "ha", "Horas", "ha/h", "L/ha", "Dias", "Máquinas"].map((h) => <th key={h} className="px-2 py-2 text-left">{h}</th>)}</tr>
            </thead>
            <tbody>
              {porTalhao.map((t) => (
                <tr key={t.fazenda + t.talhao + t.atividade} className="border-t">
                  <td className="px-2 py-1">{t.fazenda}</td>
                  <td className="px-2 py-1">{t.talhao}</td>
                  <td className="px-2 py-1">{NOME[t.atividade] ?? t.atividade}</td>
                  <td className="px-2 py-1">{fmt(t.ha)}</td>
                  <td className="px-2 py-1">{fmt(t.horas)}</td>
                  <td className="px-2 py-1">{fmt(t.horas > 0 ? t.ha / t.horas : null)}</td>
                  <td className="px-2 py-1">{fmt(t.ha > 0 ? t.litros / t.ha : null, 2)}</td>
                  <td className="px-2 py-1">{t.dias.size}</td>
                  <td className="px-2 py-1">{t.maq.size}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {relat && <RelatorioOperacao op={relat.op} dia={relat.dia} titulo={relat.titulo} onFechar={() => setRelat(null)} />}
      <p className="text-xs text-muted-foreground">Desvio em laranja = taxa aplicada fora da tolerância em relação ao alvo. “ha” = área trabalhada; no resumo, a soma de passadas repetidas pode superar a área do talhão (sobreposição).</p>
    </div>
  );
}
