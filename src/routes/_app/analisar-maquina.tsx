import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { format, subDays } from "date-fns";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";
import { listMaquinaDia } from "@/lib/maquina";
import { ExportarPdf } from "@/components/export-pdf";
import { RelatorioMaquinas } from "@/components/relatorios/relatorio-maquinas";

export const Route = createFileRoute("/_app/analisar-maquina")({
  component: AnalisarMaquina,
});

const C = { verde: "#5DB534", cinza: "#7F7F7F", laranja: "#EA7F31", oliva: "#A0C64B", profundo: "#3E5923", preto: "#222222" };
const fmt = (v: number | null | undefined, d = 1) =>
  v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });

function AnalisarMaquina() {
  const hoje = format(new Date(), "yyyy-MM-dd");
  const [ini, setIni] = useState(format(subDays(new Date(), 6), "yyyy-MM-dd"));
  const [fim, setFim] = useState(hoje);
  const [tipo, setTipo] = useState("");
  const [fazenda, setFazenda] = useState("");
  const [maquina, setMaquina] = useState("");
  const areaRef = useRef<HTMLDivElement>(null);
  const [aba, setAba] = useState<"analise" | "relatorio">("analise");

  const q = useQuery({ queryKey: ["maquina-dia", ini, fim], queryFn: () => listMaquinaDia(ini, fim) });
  const dados = q.data ?? [];
  const tipos = useMemo(() => [...new Set(dados.map((d) => d.tipo))].sort(), [dados]);
  const fazendas = useMemo(() => [...new Set(dados.map((d) => d.fazenda).filter(Boolean))].sort(), [dados]);
  const maquinas = useMemo(() => [...new Set(dados.map((d) => d.maquina).filter(Boolean))].sort(), [dados]);
  const filtrado = dados.filter((d) => (!tipo || d.tipo === tipo) && (!fazenda || d.fazenda === fazenda) && (!maquina || d.maquina === maquina));
  const aplicarEscopo = (e: string) => {
    const ant = { tipo, fazenda, maquina };
    setTipo(""); setFazenda(e.startsWith("f:") ? e.slice(2) : ""); setMaquina(e.startsWith("m:") ? e.slice(2) : "");
    return () => { setTipo(ant.tipo); setFazenda(ant.fazenda); setMaquina(ant.maquina); };
  };
  const dmy = (d: string) => d.split("-").reverse().slice(0, 2).join("/");
  const descAtual = [fazenda && `Fazenda ${fazenda}`, maquina && `Máquina ${maquina}`, tipo, `${dmy(ini)} a ${dmy(fim)}`].filter(Boolean).join(" · ");

  const resumo = useMemo(() => {
    const s = { ha: 0, hDentro: 0, litros: 0 };
    filtrado.forEach((d) => { s.ha += d.haDentro; s.hDentro += d.horasDentro; s.litros += d.litrosDentro; });
    return s;
  }, [filtrado]);

  const porDia = useMemo(() => {
    const m = new Map<string, { dia: string; trabalho: number; transporte: number; ocioso: number }>();
    filtrado.forEach((d) => {
      if (d.horasTotal == null) return;
      const x = m.get(d.dia) ?? { dia: d.dia.slice(5), trabalho: 0, transporte: 0, ocioso: 0 };
      const ocioso = d.horasOciosas ?? 0;
      x.trabalho += d.horasDentro;
      x.ocioso += ocioso;
      x.transporte += Math.max(0, d.horasTotal - d.horasDentro - ocioso);
      m.set(d.dia, x);
    });
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, v]) => v);
  }, [filtrado]);

  if (aba === "relatorio") {
    return (
      <div className="space-y-4 p-6">
        <button onClick={() => setAba("analise")} className="rounded border px-3 py-1 text-sm">← Voltar para a análise</button>
        <RelatorioMaquinas />
      </div>
    );
  }

  return (
    <div ref={areaRef} className="space-y-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Analisar Máquina</h1>
          <p className="text-sm text-muted-foreground">Dados John Deere · horas, área e combustível por máquina/dia</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <ExportarPdf titulo="Analisar Máquina" areaRef={areaRef} aplicar={aplicarEscopo} descricaoAtual={descAtual}
          opcoes={[...fazendas.map((x) => ({ value: `f:${x}`, label: `Fazenda ${x}` })), ...maquinas.map((x) => ({ value: `m:${x}`, label: `Máquina ${x}` }))]} />
        <button onClick={() => setAba("relatorio")} className="rounded px-3 py-2 text-sm no-print" style={{ background: "#3E5923", color: "#F1F0E7" }}>
          Relatório semanal (impressão)
        </button>
        </div>
      </div>

      <div className="no-print flex flex-wrap gap-3 text-sm">
        <label>De <input type="date" value={ini} onChange={(e) => setIni(e.target.value)} className="ml-1 rounded border px-2 py-1" /></label>
        <label>Até <input type="date" value={fim} onChange={(e) => setFim(e.target.value)} className="ml-1 rounded border px-2 py-1" /></label>
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="rounded border px-2 py-1">
          <option value="">Todos os tipos</option>
          {tipos.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select value={fazenda} onChange={(e) => setFazenda(e.target.value)} className="rounded border px-2 py-1">
          <option value="">Todas as fazendas</option>
          {fazendas.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select value={maquina} onChange={(e) => setMaquina(e.target.value)} className="rounded border px-2 py-1">
          <option value="">Todas as máquinas</option>
          {maquinas.map((t) => <option key={t}>{t}</option>)}
        </select>
      </div>

      {q.isLoading && <p>Carregando…</p>}
      {q.error && <p className="text-red-600">Erro: {(q.error as Error).message}</p>}

      <div className="grid gap-4 sm:grid-cols-3">
        {[["Área trabalhada (ha)", fmt(resumo.ha, 0)], ["Horas em operação", fmt(resumo.hDentro)], ["Combustível em operação (L)", fmt(resumo.litros, 0)]].map(([k, v]) => (
          <div key={k} className="rounded-lg border p-4">
            <div className="text-xs text-muted-foreground">{k}</div>
            <div className="text-2xl font-bold" style={{ color: C.profundo }}>{v}</div>
          </div>
        ))}
      </div>

      {porDia.length > 0 && (
        <div className="rounded-lg border p-4">
          <h2 className="mb-2 font-semibold">Utilização por dia (h)</h2>
          <p className="mb-2 text-xs text-muted-foreground">Somente dias com horas totais do AEMP. Transporte/ocioso é aproximado.</p>
          <div style={{ height: 260 }}>
            <ResponsiveContainer>
              <BarChart data={porDia}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="dia" /><YAxis /><Tooltip /><Legend />
                <Bar dataKey="trabalho" name="Trabalho" stackId="a" fill={C.verde} />
                <Bar dataKey="transporte" name="Transporte" stackId="a" fill={C.laranja} />
                <Bar dataKey="ocioso" name="Ocioso" stackId="a" fill={C.cinza} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead style={{ background: C.profundo, color: "#F1F0E7" }}>
            <tr>{["Dia", "Máquina", "Tipo", "Faz.", "ha", "h oper.", "h total", "L oper.", "L total", "L/ha", "L/h"].map((h) => <th key={h} className="px-2 py-2 text-left">{h}</th>)}</tr>
          </thead>
          <tbody>
            {filtrado.map((d) => (
              <tr key={d.dia + d.serial} className="border-t">
                <td className="px-2 py-1">{d.dia.split("-").reverse().slice(0, 2).join("/")}</td>
                <td className="px-2 py-1">{d.maquina}</td>
                <td className="px-2 py-1">{d.tipo}</td>
                <td className="px-2 py-1">{d.fazenda || "—"}</td>
                <td className="px-2 py-1">{fmt(d.haDentro)}</td>
                <td className="px-2 py-1">{fmt(d.horasDentro)}</td>
                <td className="px-2 py-1">{fmt(d.horasTotal)}{d.parcial ? "*" : ""}</td>
                <td className="px-2 py-1">{fmt(d.litrosDentro, 0)}</td>
                <td className="px-2 py-1">{fmt(d.litrosTotal, 0)}</td>
                <td className="px-2 py-1">{fmt(d.lPorHa)}</td>
                <td className="px-2 py-1">{fmt(d.lPorHora)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">* total parcial do dia (AEMP ainda acumulando). “—” = sem dado AEMP.</p>
    </div>
  );
}
