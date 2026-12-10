import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { ExportarPdf } from "@/components/export-pdf";
import { AndamentoAdubacao } from "@/components/andamento-adubacao";
import { LancamentoManual } from "@/components/lancamento-manual";
import { useAuth } from "@/hooks/use-auth";
import { encerrarPlanejamento, listAndamento, listForaPlano, type Situacao } from "@/lib/andamento";

export const Route = createFileRoute("/_app/andamento")({
  head: () => ({
    meta: [
      { title: "Andamento da Atividade — HUB GMS" },
      { name: "description", content: "Planejado × realizado por talhão." },
    ],
  }),
  component: Andamento,
});

const SIT: Record<Situacao, { nome: string; cor: string }> = {
  CONCLUIDO: { nome: "Concluído", cor: "#5DB534" },
  EM_ANDAMENTO: { nome: "Em andamento", cor: "#EA7F31" },
  NAO_INICIADO: { nome: "Não iniciado", cor: "#7F7F7F" },
  ENCERRADO_MANUAL: { nome: "Encerrado (manual)", cor: "#6D4B16" },
};
const CULT: Record<string, string> = { SOYBEANS: "Soja", CORN: "Milho", COTTON: "Algodão", RICE: "Arroz" };
const ATIV: Record<string, string> = { PLANTIO: "Plantio", FERTILIZANTE: "Fertilizante (sólido)", APLICACAO: "Aplicação" };
const fmt = (v: number | null | undefined, d = 1) =>
  v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const dm = (d: string) => (d ? d.split("-").reverse().slice(0, 2).join("/") : "—");

function Andamento() {
  const qc = useQueryClient();
  const safra = "26/27";
  const [aba, setAba] = useState<"plano" | "fora" | "adub">("plano");
  const [fazenda, setFazenda] = useState("");
  const [cultura, setCultura] = useState("");
  const [situacao, setSituacao] = useState("");
  const areaRef = useRef<HTMLDivElement>(null);
  const { user } = useAuth();
  const podeEditar = user?.role === "admin" || user?.role === "editor";
  const [lanc, setLanc] = useState<{ id: number; titulo: string; meta: number; maquina: number | null } | null>(null);

  const a = useQuery({ queryKey: ["andamento", safra], queryFn: () => listAndamento(safra) });
  const fp = useQuery({ queryKey: ["fora-plano", safra], queryFn: () => listForaPlano(safra) });
  const enc = useMutation({
    mutationFn: (v: { id: number; concluir: boolean }) => encerrarPlanejamento(v.id, v.concluir),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["andamento", safra] }),
  });

  const dados = a.data ?? [];
  const fazendas = useMemo(() => [...new Set(dados.map((d) => d.fazenda))].sort(), [dados]);
  const culturas = useMemo(() => [...new Set(dados.map((d) => d.cultura))].sort(), [dados]);
  const f = dados.filter((d) => (!fazenda || d.fazenda === fazenda) && (!cultura || d.cultura === cultura) && (!situacao || d.situacao === situacao));

  const res = useMemo(() => {
    const meta = f.reduce((s, d) => s + d.meta, 0);
    const real = f.reduce((s, d) => s + Math.min(d.realizado, d.meta), 0);
    const sobre = f.reduce((s, d) => s + d.sobreposicao, 0);
    const cont = { CONCLUIDO: 0, EM_ANDAMENTO: 0, NAO_INICIADO: 0, ENCERRADO_MANUAL: 0 } as Record<Situacao, number>;
    f.forEach((d) => { cont[d.situacao] += 1; });
    return { meta, real, sobre, restante: Math.max(meta - real, 0), pct: meta > 0 ? (100 * real) / meta : null, cont };
  }, [f]);

  const aplicarEscopo = (e: string) => {
    const ant = { fazenda, cultura, situacao };
    setFazenda(e.startsWith("f:") ? e.slice(2) : ""); setCultura(""); setSituacao("");
    return () => { setFazenda(ant.fazenda); setCultura(ant.cultura); setSituacao(ant.situacao); };
  };
  const descAtual = [fazenda && `Fazenda ${fazenda}`, cultura && (CULT[cultura] ?? cultura), situacao && SIT[situacao as Situacao]?.nome, aba === "fora" ? "Fora do planejamento" : "Planejado × realizado"].filter(Boolean).join(" · ");
  const fora = (fp.data ?? []).filter((d) => !fazenda || d.fazenda === fazenda);

  return (
    <div ref={areaRef} className="space-y-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">Andamento da Atividade · Safra {safra}</h1>
        <p className="text-sm text-muted-foreground">
          Planejado × realizado (dados John Deere). Um talhão conclui quando a área trabalhada atinge 98% da área real; o excedente é sobreposição.
        </p>
      </div>
        <ExportarPdf titulo="Andamento da Atividade" areaRef={areaRef} aplicar={aplicarEscopo} descricaoAtual={descAtual}
          opcoes={fazendas.map((x) => ({ value: `f:${x}`, label: `Fazenda ${x}` }))} />
      </div>

      <div className="no-print flex flex-wrap gap-3 text-sm">
        {aba !== "adub" && <select value={fazenda} onChange={(e) => setFazenda(e.target.value)} className="rounded border px-2 py-1">
          <option value="">Todas as fazendas</option>
          {fazendas.map((t) => <option key={t}>{t}</option>)}
        </select>}
        {aba === "plano" && (
          <>
            <select value={cultura} onChange={(e) => setCultura(e.target.value)} className="rounded border px-2 py-1">
              <option value="">Todas as culturas</option>
              {culturas.map((t) => <option key={t} value={t}>{CULT[t] ?? t}</option>)}
            </select>
            <select value={situacao} onChange={(e) => setSituacao(e.target.value)} className="rounded border px-2 py-1">
              <option value="">Todas as situações</option>
              {(Object.keys(SIT) as Situacao[]).map((k) => <option key={k} value={k}>{SIT[k].nome}</option>)}
            </select>
          </>
        )}
        <div className="ml-auto flex gap-2">
          <button onClick={() => setAba("adub")} className="rounded border px-3 py-1" style={aba === "adub" ? { background: "#3E5923", color: "#F1F0E7" } : undefined}>Adubação sólida (mapa)</button>
          <button onClick={() => setAba("plano")} className="rounded border px-3 py-1" style={aba === "plano" ? { background: "#3E5923", color: "#F1F0E7" } : undefined}>Planejado × realizado</button>
          <button onClick={() => setAba("fora")} className="rounded border px-3 py-1" style={aba === "fora" ? { background: "#3E5923", color: "#F1F0E7" } : undefined}>
            Fora do planejamento ({fora.length})
          </button>
        </div>
      </div>

      {(a.isLoading || fp.isLoading) && <p>Carregando…</p>}
      {a.error && <p className="text-red-600">Erro: {(a.error as Error).message}</p>}
      {enc.error && <p className="text-red-600">Erro ao salvar: {(enc.error as Error).message}</p>}

      {aba === "plano" && (
        <>
          <div className="grid gap-4 sm:grid-cols-4">
            {[["Meta (ha)", fmt(res.meta, 0)], ["Realizado (ha)", fmt(res.real, 0)], ["Restante (ha)", fmt(res.restante, 0)], ["Sobreposição (ha)", fmt(res.sobre, 0)]].map(([k, v]) => (
              <div key={k} className="rounded-lg border p-4">
                <div className="text-xs text-muted-foreground">{k}</div>
                <div className="text-2xl font-bold" style={{ color: "#3E5923" }}>{v}</div>
              </div>
            ))}
          </div>

          <div className="rounded-lg border p-4">
            <div className="mb-2 flex justify-between text-sm">
              <span className="font-semibold">Avanço geral</span>
              <span>{fmt(res.pct)}%</span>
            </div>
            <div className="h-4 w-full overflow-hidden rounded bg-gray-200">
              <div className="h-4" style={{ width: `${Math.min(res.pct ?? 0, 100)}%`, background: "#5DB534" }} />
            </div>
            <div className="mt-3 flex flex-wrap gap-4 text-xs">
              {(Object.keys(SIT) as Situacao[]).map((k) => (
                <span key={k} className="flex items-center gap-1">
                  <span className="inline-block h-3 w-3 rounded" style={{ background: SIT[k].cor }} /> {SIT[k].nome}: <b>{res.cont[k]}</b>
                </span>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead style={{ background: "#3E5923", color: "#F1F0E7" }}>
                <tr>{["Faz.", "Talhão", "Cultura", "Variedade", "Meta ha", "Realizado ha", "Restante", "Sobrepos.", "%", "Período", "Situação", ""].map((h) => <th key={h} className="px-2 py-2 text-left">{h}</th>)}</tr>
              </thead>
              <tbody>
                {f.map((d) => (
                  <tr key={d.id} className="border-t">
                    <td className="px-2 py-1">{d.fazenda}</td>
                    <td className="px-2 py-1">{d.talhao}</td>
                    <td className="px-2 py-1">{CULT[d.cultura] ?? d.cultura ?? "—"}</td>
                    <td className="px-2 py-1">{d.variedade || "—"}</td>
                    <td className="px-2 py-1">{fmt(d.meta)}</td>
                    <td className="px-2 py-1">{fmt(d.realizado)}{d.fonte === "MANUAL" && <span title="Valor lançado manualmente (maior que o da máquina)" className="ml-1 rounded px-1 text-[10px] font-semibold" style={{ background: "#E1B75A", color: "#251C10" }}>manual</span>}</td>
                    <td className="px-2 py-1">{fmt(d.restante)}</td>
                    <td className="px-2 py-1">{d.sobreposicao > 0 ? fmt(d.sobreposicao) : "—"}</td>
                    <td className="px-2 py-1">{fmt(d.pct)}</td>
                    <td className="px-2 py-1">{d.primeiroDia ? `${dm(d.primeiroDia)}–${dm(d.ultimoDia)}` : "—"}</td>
                    <td className="px-2 py-1 font-medium" style={{ color: SIT[d.situacao].cor }}>{SIT[d.situacao].nome}</td>
                    <td className="whitespace-nowrap px-2 py-1">
                      <button
                        onClick={() => setLanc({ id: d.id, titulo: `${d.fazenda} ${d.talhao}`, meta: d.meta, maquina: d.maquinaHa })}
                        className="mr-1 rounded border px-2 py-0.5 text-xs"
                        title="Lançar área aplicada que a máquina não registrou"
                      >
                        {d.manualHa ? "Manual ✎" : "Lançar"}
                      </button>
                      {d.situacao !== "CONCLUIDO" && (
                        <button
                          disabled={enc.isPending}
                          onClick={() => enc.mutate({ id: d.id, concluir: !d.encerradoManual })}
                          className="rounded border px-2 py-0.5 text-xs"
                        >
                          {d.encerradoManual ? "Reabrir" : "Encerrar"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            O realizado é o maior entre a máquina e o lançamento manual: quando a máquina sincroniza e alcança o valor, ela passa a valer sozinha. Se a área atingir a meta, o talhão aparece como concluído mesmo sem encerramento manual. Milho e algodão (2ª safra) ainda não iniciados — plantio previsto após a colheita da soja.
          </p>
        </>
      )}

      {lanc && (
        <LancamentoManual planejamentoId={lanc.id} titulo={lanc.titulo} meta={lanc.meta} maquinaHa={lanc.maquina} podeEditar={podeEditar}
          onClose={() => setLanc(null)} onMudou={() => { void qc.invalidateQueries({ queryKey: ["andamento", safra] }); void qc.invalidateQueries({ queryKey: ["adubacao"] }); }} />
      )}

      {aba === "adub" && <AndamentoAdubacao safra={safra} />}

      {aba === "fora" && (
        <>
          <p className="text-sm text-muted-foreground">
            Operações registradas pela máquina em talhões sem planejamento correspondente (plantio e aplicação de sólidos).
          </p>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead style={{ background: "#3E5923", color: "#F1F0E7" }}>
                <tr>{["Faz.", "Talhão", "Atividade", "Cultura", "Produto", "ha", "Período", "Máquinas"].map((h) => <th key={h} className="px-2 py-2 text-left">{h}</th>)}</tr>
              </thead>
              <tbody>
                {fora.map((d) => (
                  <tr key={d.fazenda + d.talhao + d.atividade + d.cultura} className="border-t">
                    <td className="px-2 py-1">{d.fazenda}</td>
                    <td className="px-2 py-1">{d.talhao}</td>
                    <td className="px-2 py-1">{ATIV[d.atividade] ?? d.atividade}</td>
                    <td className="px-2 py-1">{CULT[d.cultura] ?? (d.cultura || "—")}</td>
                    <td className="px-2 py-1">{d.produtos || "—"}</td>
                    <td className="px-2 py-1">{fmt(d.ha)}</td>
                    <td className="px-2 py-1">{dm(d.primeiroDia)}–{dm(d.ultimoDia)}</td>
                    <td className="px-2 py-1 text-xs">{d.maquinas}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
