import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PreviaPaginas } from "@/components/previa-paginas";
import { listGeoTalhoes } from "@/lib/adubacao";
import { dataHoje, nomeArquivoPdf } from "@/lib/brand";
import { SAFRAS, janelaSafra } from "@/lib/filtros";
import { CSS_COLHEITA, montarRelatorioColheita, montarTalhoesColheita, nomeArquivoColheita } from "@/lib/colheita";
import { CULTURAS_PLANTIO, listTalhoesPlantio } from "@/lib/plantio";
import { listOperacaoMaquina } from "@/lib/relatorio-operacional";
import { imprimirHtml } from "@/lib/relatorio-html";

/** Aba "Relatório de colheita": visão geral e uma página por fazenda, com área colhida × área do talhão. Tela e PDF A4 paisagem. */
export function AndamentoColheita({ safra: safraInicial }: { safra: string }) {
  const [safra, setSafra] = useState(safraInicial); // safra própria do relatório; começa na safra do filtro global
  const { ini: inicioSafra, fim: fimSafraHoje } = janelaSafra(safra);
  const [cultura, setCultura] = useState("SOYBEANS");
  const [pagina, setPagina] = useState("");
  const [modo, setModo] = useState<"safra" | "personalizado">("safra");
  const [de, setDe] = useState(inicioSafra);
  const [ate, setAte] = useState(fimSafraHoje);
  const [ini, fim] = modo === "safra" ? [inicioSafra, fimSafraHoje] : [de, ate];
  const dentroDaSafra = ini >= inicioSafra;

  const linhas = useQuery({ queryKey: ["colheita-op", cultura, ini, fim], queryFn: () => listOperacaoMaquina("COLHEITA", cultura, ini, fim) });
  const geo = useQuery({ queryKey: ["geo-talhoes"], queryFn: listGeoTalhoes, staleTime: 3600_000 });
  const tal = useQuery({ queryKey: ["plantio-talhoes", safra, cultura], queryFn: () => listTalhoesPlantio(safra, cultura), enabled: dentroDaSafra });

  const nomeCultura = CULTURAS_PLANTIO[cultura] ?? cultura;
  const paginas = useMemo(() => {
    if (!linhas.data || !geo.data || (dentroDaSafra && !tal.data)) return [];
    const talhoes = montarTalhoesColheita(linhas.data, geo.data, dentroDaSafra ? tal.data ?? null : null);
    return montarRelatorioColheita({ cultura, nomeCultura, safra, ini, fim, talhoes, rows: linhas.data });
  }, [linhas.data, geo.data, tal.data, dentroDaSafra, cultura, nomeCultura, safra, ini, fim]);
  const visiveis = paginas.filter((p) => !pagina || p.id === pagina);
  const html = visiveis.map((p) => p.html).join("");

  const erro = (linhas.error ?? geo.error ?? tal.error) as Error | null;
  const carregando = linhas.isLoading || geo.isLoading || (dentroDaSafra && tal.isLoading);

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-end gap-3 text-sm">
<label>Safra{" "}
          <select value={safra} onChange={(e) => { setSafra(e.target.value); setPagina(""); }} className="ml-1 rounded border px-2 py-1">
            {SAFRAS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label>Cultura{" "}
          <select value={cultura} onChange={(e) => { setCultura(e.target.value); setPagina(""); }} className="ml-1 rounded border px-2 py-1">
            {Object.entries(CULTURAS_PLANTIO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>Período{" "}
          <select value={modo} onChange={(e) => { setModo(e.target.value as "safra" | "personalizado"); setPagina(""); }} className="ml-1 rounded border px-2 py-1">
            <option value="safra">Safra {safra} (01/09 a 31/08)</option><option value="personalizado">Personalizado</option>
          </select>
        </label>
        {modo === "personalizado" && <>
          <label>De <input type="date" value={de} onChange={(e) => setDe(e.target.value)} className="rounded border px-2 py-1" /></label>
          <label>Até <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className="rounded border px-2 py-1" /></label>
        </>}
        <label>Páginas{" "}
          <select value={pagina} onChange={(e) => setPagina(e.target.value)} className="ml-1 rounded border px-2 py-1">
            <option value="">Todas</option>
            {paginas.map((p) => <option key={p.id} value={p.id}>{p.titulo}</option>)}
          </select>
        </label>
        <button disabled={!html} onClick={() => imprimirHtml(`<div class="adb">${html}</div>`, nomeArquivoPdf(nomeArquivoColheita(nomeCultura, safra), dataHoje()), CSS_COLHEITA)}
          className="rounded px-3 py-1.5" style={{ background: "#3E5923", color: "#F1F0E7", opacity: html ? 1 : 0.5 }}>Exportar PDF</button>
      </div>
      {carregando && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {erro && <p className="text-sm text-red-600">Erro: {erro.message}</p>}
      {html && <PreviaPaginas css={CSS_COLHEITA} html={html} />}
    </div>
  );
}
