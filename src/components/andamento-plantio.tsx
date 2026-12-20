import { dataHoje, nomeArquivoPdf } from "@/lib/brand";
import { PreviaPaginas } from "@/components/previa-paginas";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listGeoTalhoes } from "@/lib/adubacao";
import { CORES_PADRAO, CSS_PLANTIO, CULTURAS_PLANTIO, corVariedade, getCoresStatus, listDiasPlantio, listTalhoesPlantio, montarRelatorioPlantio, montarTalhoesPlantioSemPlano, posicionarEm, type CoresStatus } from "@/lib/plantio";
import { salvarVariedadeCor } from "@/lib/cadastros";
import { listTurnoCfg, listTurnosPlantio } from "@/lib/turnos";
import { imprimirHtml } from "@/lib/relatorio-html";
import { listPoligonosPlantio } from "@/lib/plantio-geo";
import { CoresMapa } from "@/components/cadastros/cores-mapa";
import { useAuth } from "@/hooks/use-auth";
import { SAFRAS } from "@/lib/filtros";

/** Aba "Relatório de plantio": visão geral, linha do tempo, uma página por fazenda (mapa por variedade junto dos dados) e eficiência. Tela e PDF A4 paisagem. */
export function AndamentoPlantio({ safra: safraInicial }: { safra: string }) {
  const [safra, setSafra] = useState(safraInicial); // safra própria do relatório; começa na safra do filtro global
  const qc = useQueryClient();
  const { user } = useAuth();
  const podeEditar = user?.role === "admin" || user?.role === "editor";
  const [cultura, setCultura] = useState("SOYBEANS");
  const [pagina, setPagina] = useState("");
  const [painel, setPainel] = useState<"" | "cores" | "variedades">("");
  const [previa, setPrevia] = useState<CoresStatus | null>(null);
  const [posicao, setPosicao] = useState(""); // vazio = hoje (todos os dados)

  const tal = useQuery({ queryKey: ["plantio-talhoes", safra, cultura], queryFn: () => listTalhoesPlantio(safra, cultura) });
  const dias = useQuery({ queryKey: ["plantio-dias", safra, cultura], queryFn: () => listDiasPlantio(safra, cultura) });
  const geo = useQuery({ queryKey: ["geo-talhoes"], queryFn: listGeoTalhoes, staleTime: 3600_000 });
  const coresQ = useQuery({ queryKey: ["cores-status"], queryFn: getCoresStatus, staleTime: 60_000 });
  const cores = previa ?? coresQ.data ?? CORES_PADRAO;
  // turnos são opcionais: sem o SQL turnos_v1 ou com turno único, o relatório segue sem a página "Por turno"
  const turnoCfgQ = useQuery({ queryKey: ["turnos-cfg"], queryFn: listTurnoCfg, retry: false, staleTime: 60_000 });
  const turnoCfg = (turnoCfgQ.data ?? []).find((c) => c.cultura === cultura && c.atividade === "PLANTIO");
  const turnosQ = useQuery({ queryKey: ["plantio-turnos", cultura, turnoCfg?.t1Inicio, turnoCfg?.t2Inicio], queryFn: () => listTurnosPlantio(cultura), enabled: !!turnoCfg?.doisTurnos, retry: false });

  const polQ = useQuery({ queryKey: ["plantio-poligonos", safra, cultura], queryFn: () => listPoligonosPlantio(safra, cultura), retry: false, staleTime: 300_000 });
  const CSS = CSS_PLANTIO;

  const paginas = useMemo(() => {
    if (!tal.data || !dias.data || !geo.data) return [];
    // safra sem planejamento (ex.: 25/26): o relatório mostra o que as máquinas plantaram, com a área do talhão como meta
    const talhoesBase = tal.data.some((t) => t.meta > 0) || !dias.data.length ? tal.data : montarTalhoesPlantioSemPlano(dias.data, geo.data);
    const base = posicao ? posicionarEm(talhoesBase, dias.data, posicao) : { talhoes: talhoesBase, dias: dias.data };
    // o mapa de variedade fica só na página de cada fazenda, junto dos demais dados (sem páginas separadas)
    return montarRelatorioPlantio({ cultura, safra, talhoes: base.talhoes, dias: base.dias, geo: geo.data, cores, poligonos: polQ.data, posicao: posicao || undefined, turnos: turnoCfg?.doisTurnos ? turnosQ.data : undefined, turnoCfg });
  }, [tal.data, dias.data, geo.data, cultura, safra, cores, posicao, turnoCfg, turnosQ.data, polQ.data]);
  const visiveis = paginas.filter((p) => !pagina || p.id === pagina);
  const html = visiveis.map((p) => p.html).join("");
  const nomeCultura = CULTURAS_PLANTIO[cultura] ?? cultura;

  const usadas = useMemo(() => {
    const m = new Map<number, { id: number; nome: string; cor: string | null; ha: number }>();
    for (const t of tal.data ?? []) for (const v of t.variedades) if (v.id != null) { const a = m.get(v.id) ?? { id: v.id, nome: v.nome, cor: v.cor, ha: 0 }; a.ha += v.ha; m.set(v.id, a); }
    return [...m.values()].sort((a, b) => b.ha - a.ha);
  }, [tal.data]);
  const cor = useMutation({ mutationFn: (v: { id: number; cor: string }) => salvarVariedadeCor(String(v.id), v.cor), onSuccess: () => void qc.invalidateQueries({ queryKey: ["plantio-talhoes"] }) });

  const erro = (tal.error ?? dias.error ?? geo.error) as Error | null;
  const faltaSql = !!erro && /app_plantio|function|does not exist|schema cache/i.test(erro.message);
  const carregando = tal.isLoading || dias.isLoading || geo.isLoading;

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
        <label>Páginas{" "}
          <select value={pagina} onChange={(e) => setPagina(e.target.value)} className="ml-1 rounded border px-2 py-1">
            <option value="">Todas</option>
            {paginas.map((p) => <option key={p.id} value={p.id}>{p.titulo}</option>)}
          </select>
        </label>
        <label>Posição em{" "}
          <input type="date" value={posicao} onChange={(e) => setPosicao(e.target.value)} className="ml-1 rounded border px-2 py-1" />
          {posicao && <button onClick={() => setPosicao("")} className="ml-1 text-xs underline">hoje</button>}
        </label>
        <button onClick={() => setPainel(painel === "cores" ? "" : "cores")} className="rounded border px-3 py-1" style={painel === "cores" ? { background: "#3E5923", color: "#F1F0E7" } : {}}>Cores por situação</button>
        <button onClick={() => setPainel(painel === "variedades" ? "" : "variedades")} className="rounded border px-3 py-1" style={painel === "variedades" ? { background: "#3E5923", color: "#F1F0E7" } : {}}>Cores das variedades</button>
        <button disabled={!html} onClick={() => imprimirHtml(`<div class="adb">${html}</div>`, nomeArquivoPdf("Relatório de Plantio", nomeCultura, `Safra ${safra}`, posicao ? `posição ${posicao.split("-").reverse().join("-")}` : dataHoje()), CSS)}
          className="rounded px-3 py-1.5" style={{ background: "#3E5923", color: "#F1F0E7", opacity: html ? 1 : 0.5 }}>Exportar PDF</button>
      </div>

      {painel === "cores" && <CoresMapa onPreview={setPrevia} />}
      {painel === "variedades" && (
        <div className="no-print rounded-lg border p-3 text-sm">
          <p className="mb-2 text-muted-foreground">Variedades plantadas em {nomeCultura.toLowerCase()}. A cor vale para todos os relatórios. Nomes com lote/código são agrupados em <b>Cadastros › Variedades › Nomes da máquina</b>.</p>
          {cor.error && <p className="text-red-600">Erro ao salvar: {(cor.error as Error).message}</p>}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {usadas.map((v) => (
              <label key={v.id} className="flex items-center gap-2 rounded border p-2">
                <input type="color" defaultValue={corVariedade({ nome: v.nome, cor: v.cor, id: v.id })} disabled={!podeEditar} onBlur={(e) => { if (e.target.value.toUpperCase() !== (v.cor ?? "").toUpperCase()) cor.mutate({ id: v.id, cor: e.target.value.toUpperCase() }); }} className="h-8 w-10 cursor-pointer rounded border" />
                <span className="flex-1"><b>{v.nome}</b><br /><span className="text-xs text-muted-foreground">{v.ha.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} ha{v.cor ? "" : " · cor automática"}</span></span>
              </label>
            ))}
            {usadas.length === 0 && <p className="text-muted-foreground">Nenhuma variedade plantada ainda.</p>}
          </div>
        </div>
      )}

      {carregando && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {faltaSql && (
        <div className="rounded-lg border p-4 text-sm" style={{ background: "#F7F4E6" }}>
          Este relatório precisa do SQL <b>plantio_v3</b> no banco (de-para de variedades, cores e dados do relatório). Rode o arquivo no SQL Editor do Supabase e recarregue.
        </div>
      )}
      {erro && !faltaSql && <p className="text-sm text-red-600">Erro: {erro.message}</p>}
      {html && (
        <PreviaPaginas css={CSS} html={html} />
      )}
    </div>
  );
}
