import { dataHoje, nomeArquivoPdf } from "@/lib/brand";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { addDays, format, parseISO, subDays } from "date-fns";
import { listTrabalhoDia } from "@/lib/trabalho";
import { carregarMapa, gravarCache, lerCache, renderizarCamada, type Imagem, type MapaOperacao } from "@/lib/mapa-operacao";
import { fmt, htmlRelatorio, imprimirHtml, resumir } from "@/lib/relatorio-html";

interface Props { op: string; dia: string; titulo: string; onFechar: () => void }

export function RelatorioOperacao({ op, dia, titulo, onFechar }: Props) {
  const [fase, setFase] = useState("Iniciando…");
  const [pct, setPct] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [mapa, setMapa] = useState<MapaOperacao | null>(null);
  const [camada, setCamada] = useState(0);
  const [guardadas, setGuardadas] = useState<Imagem[] | null>(null);
  const [doCache, setDoCache] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const rowsQ = useQuery({
    queryKey: ["operacao-linhas", op],
    queryFn: async () => (await listTrabalhoDia(format(subDays(parseISO(dia), 20), "yyyy-MM-dd"), format(addDays(parseISO(dia), 20), "yyyy-MM-dd"))).filter((r) => r.operationId === op),
  });
  const resumo = useMemo(() => resumir(rowsQ.data ?? []), [rowsQ.data]);

  useEffect(() => {
    const ac = new AbortController();
    abortRef.current = ac;
    setFase("Verificando se o mapa já está pronto…");
    void (async () => {
      const c = await lerCache(op);
      if (ac.signal.aborted) return;
      if (c) { setGuardadas(c.imagens); setDoCache(true); setMapa(c.mapa); return; }
      try {
        const m = await carregarMapa(op, (msg, p) => { setFase(msg); if (p != null) setPct(p); }, ac.signal);
        if (ac.signal.aborted) return;
        setMapa(m);
        void gravarCache(op, m); // guarda para as próximas aberturas (só operações encerradas)
      } catch (e) {
        if (!ac.signal.aborted) setErro((e as Error).message);
      }
    })();
    return () => ac.abort();
  }, [op]);

  const img = useMemo(() => (mapa ? (guardadas ? (guardadas[camada] ?? null) : renderizarCamada(mapa, camada)) : null), [mapa, camada, guardadas]);

  function gerar() {
    if (!mapa || !img || !resumo) return;
    imprimirHtml(htmlRelatorio(resumo, mapa, img, camada), nomeArquivoPdf("Relatório de Operação", titulo, dataHoje()));
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg" style={{ background: "#F1F0E7" }}>
        <div className="flex items-center justify-between px-4 py-3" style={{ background: "#3E5923", color: "#F1F0E7" }}>
          <div><div className="font-semibold">Relatório da operação</div><div className="text-xs opacity-80">{titulo}</div></div>
          <button onClick={onFechar} className="rounded px-2 py-1 text-sm hover:bg-white/10" aria-label="Fechar">✕</button>
        </div>
        <div className="space-y-3 overflow-auto p-4 text-sm">
          {erro && (
            <div className="rounded border border-red-300 bg-red-50 p-3 text-red-700">
              Não foi possível montar o mapa: {erro}
            </div>
          )}
          {!erro && !mapa && (
            <div className="space-y-2">
              <div>{fase}</div>
              <div className="h-2 w-full overflow-hidden rounded" style={{ background: "#E3E2D6" }}><div className="h-2 transition-all" style={{ width: `${Math.round(pct * 100)}%`, background: "#A0C64B" }} /></div>
              <div className="text-xs text-muted-foreground">Primeira vez nesta operação: pode levar de 1 a 3 min. Nas próximas aberturas o mapa já estará pronto.</div>
            </div>
          )}
          {mapa && img && (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <label>Camada{" "}
                  <select value={camada} onChange={(e) => setCamada(Number(e.target.value))} className="ml-1 rounded border px-2 py-1">
                    {mapa.camadas.map((c, i) => <option key={c.chave} value={i}>{c.rotulo}{c.unidade ? ` (${c.unidade})` : ""}</option>)}
                  </select>
                </label>
                <button onClick={gerar} disabled={!resumo} className="rounded px-3 py-1.5" style={{ background: "#3E5923", color: "#F1F0E7" }}>
                  {resumo ? "Gerar PDF" : "Carregando totais…"}
                </button>
                <span className="text-xs text-muted-foreground">{doCache ? "Mapa já pronto · " : ""}Resolução {fmt(mapa.cellM, mapa.cellM < 10 ? 1 : 0)} m · {fmt(mapa.stats.validos, 0)} pontos</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
                <img src={img.dataUrl} alt="Mapa da operação" className="max-h-[60vh] w-auto max-w-full rounded border bg-white object-contain" />
                <div className="space-y-1 rounded border bg-white p-3">
                  <div className="text-xs font-semibold" style={{ color: "#3E5923" }}>Legenda{mapa.camadas[camada].unidade ? ` · ${mapa.camadas[camada].unidade}` : ""}</div>
                  {img.classes.map((c) => (
                    <div key={c.de} className="flex items-center gap-2 text-xs">
                      <i style={{ background: c.cor, width: 14, height: 10, display: "inline-block" }} />
                      <span className="w-10">{fmt(c.de, c.de >= 100 ? 0 : 1)}</span>
                      <span className="ml-auto">{fmt(c.pct, 0)} %</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
