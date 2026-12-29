import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PreviaPaginas } from "@/components/previa-paginas";
import { listGeoTalhoes } from "@/lib/adubacao";
import { dataHoje, nomeArquivoPdf } from "@/lib/brand";
import { SAFRAS, janelaSafra, nomeFazenda, useFiltros } from "@/lib/filtros";
import { listAndamento } from "@/lib/andamento";
import { CSS_COLHEITA, baseDeColheita, montarRelatorioColheita, montarTalhoesColheita, nomeArquivoColheita, periodosPrevistos, posicaoDaColheita, resumirColheita, type SitColh, type TalhaoColh } from "@/lib/colheita";
import { BarraFazenda } from "@/components/gms/barra-fazenda";
import { Tabela, dm, fmt, fmtHa, type Coluna } from "@/components/gms/kit";
import { useIsMobile } from "@/hooks/use-mobile";
import { CORES_PADRAO, CULTURAS_PLANTIO, getCoresStatus, listTalhoesPlantio, type CoresStatus } from "@/lib/plantio";
import { CoresMapa } from "@/components/cadastros/cores-mapa";
import { VariedadesRelatorio } from "@/components/variedades-relatorio";
import { listOperacaoMaquina } from "@/lib/relatorio-operacional";
import { listTrabalhoDia } from "@/lib/trabalho";
import { imprimirHtml } from "@/lib/relatorio-html";

const SIT: Record<SitColh, { nome: string; cor: string }> = { CONCLUIDO: { nome: "Concluído", cor: "#3E5923" }, EM_COLHEITA: { nome: "Em colheita", cor: "#2E9B3E" }, NAO_INICIADO: { nome: "Não iniciado", cor: "#8A8678" } };

/** No celular a folha A4 fica ilegível: mostra o resumo por fazenda e um cartão por talhão. */
function ColheitaNoCelular({ talhoes, rows, base, fazenda }: { talhoes: TalhaoColh[]; rows: Parameters<typeof resumirColheita>[1]; base: string; fazenda: string }) {
  const ts = useMemo(() => talhoes.filter((t) => !fazenda || t.fazenda === fazenda), [talhoes, fazenda]);
  const res = useMemo(() => [...resumirColheita(ts, rows, base).values()], [ts, rows, base]);
  const ordem = { EM_COLHEITA: 0, NAO_INICIADO: 1, CONCLUIDO: 2 } as const;
  const lista = useMemo(() => [...ts].sort((a, b) => ordem[a.situacao] - ordem[b.situacao] || a.talhao.localeCompare(b.talhao, "pt-BR", { numeric: true })), [ts]); // eslint-disable-line react-hooks/exhaustive-deps
  const colunas: Coluna<TalhaoColh>[] = [
    { id: "talhao", titulo: "Talhão", valor: (t) => t.talhao }, { id: "sit", titulo: "Situação", valor: (t) => SIT[t.situacao].nome }, { id: "area", titulo: "Área (ha)", alinhar: "right", valor: (t) => t.area, celula: (t) => fmt(t.area) },
    { id: "colhido", titulo: "Colhido (ha)", alinhar: "right", valor: (t) => t.colhido, celula: (t) => fmt(t.colhido) }, { id: "falta", titulo: "Falta (ha)", alinhar: "right", valor: (t) => t.area - t.colhido, celula: (t) => fmt(Math.max(0, t.area - t.colhido)) },
    { id: "periodo", titulo: "Período", valor: (t) => t.inicio, celula: (t) => (t.inicio ? `${dm(t.inicio)}${t.fim !== t.inicio ? ` a ${dm(t.fim)}` : ""}` : "—") }, { id: "maq", titulo: "Colheitadeiras", alinhar: "right", valor: (t) => t.colhedoras, celula: (t) => t.colhedoras || "—" },
  ];
  return (
    <div className="space-y-3">
      {res.map((r) => (
        <div key={r.fazenda} className="rounded-xl border bg-card p-3 shadow-sm">
          <div className="flex items-baseline justify-between"><b className="text-secondary">{nomeFazenda(r.fazenda)}</b><span className="text-lg font-bold tabular-nums text-secondary">{fmt(r.pct, 1)}%</span></div>
          <div className="my-1.5"><BarraFazenda fazenda={r.fazenda} pct={r.pct} /></div>
          <div className="text-sm"><b className="tabular-nums">{fmtHa(r.colhido)}</b> de {fmtHa(r.area)} ha · faltam {fmtHa(r.restante)} ha</div>
          <div className="text-xs text-muted-foreground">{r.concluidos} de {r.talhoes} talhões concluídos{r.projecao ? ` · término previsto ${dm(r.projecao)}` : ""}</div>
        </div>
      ))}
      <Tabela colunas={colunas} linhas={lista} chave={(t) => `${t.fazenda}|${t.talhao}`} vazio="Sem talhões para mostrar."
        cartao={{ titulo: (t) => t.talhao, destaque: (t) => <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-white" style={{ background: SIT[t.situacao].cor }}>{t.situacao === "EM_COLHEITA" ? `${fmt(t.pct, 0)}% colhido` : SIT[t.situacao].nome}</span>, campos: ["area", "colhido", "falta", "periodo"] }} />
    </div>
  );
}

/** Aba "Relatório de colheita": visão geral e uma página por fazenda, com área colhida × área do talhão. Tela e PDF A4 paisagem. */
export function AndamentoColheita({ safra: safraInicial }: { safra: string }) {
  const { fazenda, limitado } = useFiltros();
  const celular = useIsMobile();
  const [folha, setFolha] = useState(false);
  const [safra, setSafra] = useState(safraInicial); // segue a safra do topo; dá para trocar só aqui
  useEffect(() => { setSafra(safraInicial); setPagina(""); }, [safraInicial]);
  const { ini: inicioSafra, fim: fimSafraHoje } = janelaSafra(safra);
  const [cultura, setCultura] = useState("SOYBEANS");
  const [pagina, setPagina] = useState("");
  const [painel, setPainel] = useState<"" | "cores" | "variedades">("");
  const [previa, setPrevia] = useState<CoresStatus | null>(null);
  const coresQ = useQuery({ queryKey: ["cores-status"], queryFn: getCoresStatus, staleTime: 60_000 });
  const cores = previa ?? coresQ.data ?? CORES_PADRAO; // as mesmas do relatório de plantio
  const [modo, setModo] = useState<"safra" | "personalizado">("safra");
  const [de, setDe] = useState(inicioSafra);
  const [ate, setAte] = useState(fimSafraHoje);
  const [ini, fim] = modo === "safra" ? [inicioSafra, fimSafraHoje] : [de, ate];
  const dentroDaSafra = ini >= inicioSafra;

  const linhas = useQuery({ queryKey: ["colheita-op", cultura, ini, fim], queryFn: () => listOperacaoMaquina("COLHEITA", cultura, ini, fim) });
  const geo = useQuery({ queryKey: ["geo-talhoes"], queryFn: listGeoTalhoes, staleTime: 3600_000 });
  const tal = useQuery({ queryKey: ["plantio-talhoes", safra, cultura], queryFn: () => listTalhoesPlantio(safra, cultura), enabled: dentroDaSafra });

  const plano = useQuery({ queryKey: ["andamento", safra], queryFn: () => listAndamento(safra), enabled: dentroDaSafra });

  // operadores: só os dias que tiveram colheita; se não vier, o relatório sai do mesmo jeito
  const dColh = useMemo(() => (linhas.data ?? []).filter((l) => l.ha > 0).map((l) => l.dia).sort(), [linhas.data]), d1 = dColh[0] ?? "", d2 = dColh[dColh.length - 1] ?? "";
  const oper = useQuery({ queryKey: ["trabalho-dia", d1, d2], queryFn: () => listTrabalhoDia(d1, d2), enabled: !!d1, staleTime: 300_000, retry: false });
  const previstos = useMemo(() => periodosPrevistos(plano.data ?? [], cultura), [plano.data, cultura]);

  const nomeCultura = CULTURAS_PLANTIO[cultura] ?? cultura;
  const talhoes = useMemo(() => {
    if (!linhas.data || !geo.data || (dentroDaSafra && (!tal.data || !plano.data))) return null;
    return montarTalhoesColheita(linhas.data, geo.data, dentroDaSafra ? baseDeColheita(cultura, plano.data ?? null, tal.data ?? null, geo.data) : null);
  }, [linhas.data, geo.data, tal.data, plano.data, dentroDaSafra, cultura]);
  const paginas = useMemo(() => (talhoes && linhas.data && geo.data ? montarRelatorioColheita({ cultura, nomeCultura, safra, ini, fim, talhoes, rows: linhas.data, geo: geo.data, plantados: tal.data, previstos, operadores: oper.data, cores }) : []), [talhoes, linhas.data, geo.data, tal.data, previstos, oper.data, cores, cultura, nomeCultura, safra, ini, fim]);
  // fazenda escolhida no topo: abre só as páginas dela
  const daFazenda = fazenda ? paginas.filter((p) => p.id === `faz:${fazenda}` || p.id.startsWith(`faz:${fazenda}:`)) : [];
  const visiveis = pagina ? paginas.filter((p) => p.id === pagina) : daFazenda.length ? daFazenda : paginas;
  const html = visiveis.map((p) => p.html).join("");

  const erro = (linhas.error ?? geo.error ?? tal.error ?? plano.error) as Error | null;
  const carregando = linhas.isLoading || geo.isLoading || (dentroDaSafra && (tal.isLoading || plano.isLoading));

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
            <option value="">{daFazenda.length ? nomeFazenda(fazenda) : "Todas"}</option>
            {paginas.map((p) => <option key={p.id} value={p.id}>{p.titulo}</option>)}
          </select>
        </label>
        {!limitado && ([["cores", "Cores por situação"], ["variedades", "Variedades e cores"]] as const).map(([k, nome]) => (
          <button key={k} onClick={() => setPainel(painel === k ? "" : k)} className="rounded border px-3 py-1" style={painel === k ? { background: "#3E5923", color: "#F1F0E7" } : {}}>{nome}</button>
        ))}
        <button disabled={!html} onClick={() => imprimirHtml(`<div class="adb">${html}</div>`, nomeArquivoPdf(nomeArquivoColheita(nomeCultura, safra), dataHoje()), CSS_COLHEITA)}
          className="rounded px-3 py-1.5" style={{ background: "#3E5923", color: "#F1F0E7", opacity: html ? 1 : 0.5 }}>Exportar PDF</button>
      </div>
      {painel === "cores" && <CoresMapa onPreview={setPrevia} colheita />}
      {painel === "variedades" && tal.data && <VariedadesRelatorio cultura={cultura} nomeCultura={nomeCultura} talhoes={tal.data} />}
      {carregando && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {erro && <p className="text-sm text-red-600">Não foi possível carregar agora. O VAR tenta de novo sozinho.</p>}
      {celular && talhoes && linhas.data && (
        <>
          <ColheitaNoCelular talhoes={talhoes} rows={linhas.data} base={posicaoDaColheita(linhas.data, fim)} fazenda={fazenda} />
          <button className="no-print w-full rounded-md border bg-card py-2 text-sm" onClick={() => setFolha((v) => !v)}>{folha ? "Esconder a folha do relatório" : "Ver a folha do relatório"}</button>
        </>
      )}
      {html && (!celular || folha) && <PreviaPaginas css={CSS_COLHEITA} html={html} />}
    </div>
  );
}
