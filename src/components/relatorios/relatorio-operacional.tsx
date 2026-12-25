import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { addDays, format, startOfWeek, subWeeks } from "date-fns";
import { listDiesel, precoNaData } from "@/lib/diesel";
import { listUtilizacao, listUtilizacaoColheita } from "@/lib/utilizacao";
import { listTalhoesPlantio, CULTURAS_PLANTIO } from "@/lib/plantio";
import { imprimirHtml } from "@/lib/relatorio-html";
import { CSS_SEMANAL } from "@/lib/relatorio-semanal";
import { CSS_OPERACIONAL, filtrarLinhas, htmlOperacional, listOperacaoMaquina, montarAndamento, montarGrupos, nomeArquivoOperacional, type Atividade } from "@/lib/relatorio-operacional";
import { andamentoColheita, baseDeColheita, montarTalhoesColheita } from "@/lib/colheita";
import { listAndamento } from "@/lib/andamento";
import { listGeoTalhoes } from "@/lib/adubacao";
import { useTerceiras } from "@/lib/terceiras";
import { fmt } from "@/components/gms/kit";
import { useIsMobile } from "@/hooks/use-mobile";
import { SAFRAS, janelaSafra, nomeFazenda, useFiltros } from "@/lib/filtros";

const f2 = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
type Modo = "acumulado" | "atual" | "semana" | "personalizado";

/** Relatório operacional de plantio ou colheita: acumulado da operação (padrão), semana passada ou período livre. */
export function RelatorioOperacional({ atividade }: { atividade: Atividade }) {
  const { safra: safraGlobal } = useFiltros();
  const celular = useIsMobile();
  const [folha, setFolha] = useState(false);
  const [safra, setSafra] = useState(safraGlobal); // safra própria do relatório; começa na safra do filtro global
  const { ini: inicioSafra, fim: fimSafraHoje } = janelaSafra(safra);
  const [cultura, setCultura] = useState("SOYBEANS");
  const [modo, setModo] = useState<Modo>("acumulado");
  const seg = startOfWeek(subWeeks(new Date(), 1), { weekStartsOn: 1 });
  const [de, setDe] = useState(format(seg, "yyyy-MM-dd"));
  const [ate, setAte] = useState(format(addDays(seg, 6), "yyyy-MM-dd"));
  const [manual, setManual] = useState<number | null>(null);

  const seg0 = startOfWeek(new Date(), { weekStartsOn: 1 });
  const [ini, fim] = modo === "acumulado" ? [inicioSafra, fimSafraHoje] : modo === "atual" ? [format(seg0, "yyyy-MM-dd"), format(new Date(), "yyyy-MM-dd")] : modo === "semana" ? [format(seg, "yyyy-MM-dd"), format(addDays(seg, 6), "yyyy-MM-dd")] : [de, ate];

  const dz = useQuery({ queryKey: ["diesel"], queryFn: listDiesel });
  const precoCad = precoNaData(dz.data ?? [], fim);
  const diesel = manual ?? precoCad ?? 0;
  const bruto = useQuery({ queryKey: ["op-maq", atividade, cultura, ini, fim], queryFn: () => listOperacaoMaquina(atividade, cultura, ini, fim) });
  const { porSerial } = useTerceiras();
  const linhas = { ...bruto, data: useMemo(() => bruto.data?.map((r) => ({ ...r, terceiro: porSerial.has(r.serial) })), [bruto.data, porSerial]) };
  const plano = useQuery({ queryKey: ["andamento", safra], queryFn: () => listAndamento(safra), enabled: atividade === "COLHEITA" });
  const geo = useQuery({ queryKey: ["geo-talhoes"], queryFn: listGeoTalhoes, enabled: atividade === "COLHEITA" });
  const util = useQuery({ queryKey: ["util-op", ini, fim], queryFn: () => listUtilizacao(ini, fim) });
  const utilColh = useQuery({ queryKey: ["util-colh", ini, fim], queryFn: () => listUtilizacaoColheita(ini, fim), enabled: atividade === "COLHEITA" });
  const tal = useQuery({ queryKey: ["plantio-talhoes", safra, cultura], queryFn: () => listTalhoesPlantio(safra, cultura) });

  const html = useMemo(() => {
    if (!linhas.data || !util.data || !tal.data || (atividade === "COLHEITA" && (utilColh.isLoading || !plano.data || !geo.data))) return "";
    const primeiro = linhas.data.filter((r) => r.serial && r.ha > 0).map((r) => r.dia).sort()[0] ?? ini;
    // acumulado e andamento só fazem sentido dentro da safra selecionada
    const dentroDaSafra = ini >= inicioSafra;
    // colheita: a mesma conta do relatório de andamento da colheita (plano de colheita, sem somar sobreposição)
    const and = !dentroDaSafra ? null : atividade === "COLHEITA"
      ? andamentoColheita(montarTalhoesColheita(linhas.data, geo.data ?? [], baseDeColheita(cultura, plano.data ?? null, tal.data, geo.data ?? [])))
      : montarAndamento(atividade, tal.data, linhas.data.filter((r) => r.serial));
    return htmlOperacional({ atividade, cultura, ini: modo === "acumulado" ? primeiro : ini, fim, inicioOperacao: primeiro, diesel, andamento: and }, linhas.data, util.data, utilColh.data ?? []);
  }, [linhas.data, util.data, utilColh.data, utilColh.isLoading, tal.data, plano.data, geo.data, atividade, cultura, ini, fim, modo, diesel, inicioSafra]);
  const grupos = useMemo(() => (celular && linhas.data ? montarGrupos(filtrarLinhas(linhas.data, atividade), atividade, diesel) : []), [celular, linhas.data, atividade, diesel]);

  const [escala, setEscala] = useState(1);
  useEffect(() => {
    const ajusta = () => setEscala(Math.min(1, ((document.querySelector("main")?.clientWidth ?? window.innerWidth) - 72) / 1123));
    ajusta();
    window.addEventListener("resize", ajusta);
    return () => window.removeEventListener("resize", ajusta);
  }, []);

  const carregando = bruto.isLoading || util.isLoading || (atividade === "COLHEITA" && (utilColh.isLoading || plano.isLoading || geo.isLoading)) || tal.isLoading;
  const erro = (bruto.error ?? util.error ?? tal.error ?? plano.error ?? geo.error) as Error | null;
  const vazio = !carregando && !erro && !html;
  const nome = nomeArquivoOperacional({ atividade, cultura, ini, fim });

  return (
    <div>
      <style>{CSS_SEMANAL.replace(/@page[^}]*}/, "").replace(/html, body \{[^}]*\}/, "") + CSS_OPERACIONAL + ".sem .sp{margin-bottom:12px}"}</style>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
        <label>Safra <select className="rounded border px-1.5 py-0.5" value={safra} onChange={(e) => setSafra(e.target.value)}>{SAFRAS.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
        <label>Cultura <select className="rounded border px-1.5 py-0.5" value={cultura} onChange={(e) => setCultura(e.target.value)}>
          {Object.entries(CULTURAS_PLANTIO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Período <select className="rounded border px-1.5 py-0.5" value={modo} onChange={(e) => setModo(e.target.value as Modo)}>
          <option value="acumulado">Acumulado da operação</option><option value="atual">Esta semana</option><option value="semana">Semana passada</option><option value="personalizado">Personalizado</option></select></label>
        {modo === "personalizado" && <>
          <label>De <input className="rounded border px-1.5 py-0.5" type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
          <label>Até <input className="rounded border px-1.5 py-0.5" type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label></>}
        <label>Diesel R$/l (cadastro: {f2(precoCad ?? 0)}) <input className="w-20 rounded border px-1.5 py-0.5" type="number" step="0.01" value={diesel} onChange={(e) => setManual(Number(e.target.value))} /></label>
        {manual != null && <button className="text-xs underline" onClick={() => setManual(null)}>Usar preço do cadastro</button>}
        <button disabled={!html} className="rounded-md bg-[#3E5923] px-3 py-1.5 text-[#F1F0E7] disabled:opacity-50"
          onClick={() => imprimirHtml(html, nome, CSS_SEMANAL + CSS_OPERACIONAL)}>Imprimir / salvar PDF</button>
      </div>
      {carregando && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {erro && <p className="text-sm text-destructive">Não foi possível carregar agora. O Hub tenta de novo sozinho.</p>}
      {vazio && <p className="text-sm text-muted-foreground">Sem operações de {atividade === "PLANTIO" ? "plantio" : "colheita"} neste período.</p>}
      {celular && grupos.map((g) => (
        <section key={g.rotulo} className="mb-4 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-secondary">{g.rotulo}</h3>
          {g.maqs.map((m) => (
            <div key={`${m.fazenda}|${m.serial}`} className="rounded-xl border bg-card p-3 shadow-sm">
              <div className="flex items-baseline justify-between gap-2"><b className="text-sm text-secondary">{m.nome}</b><span className="text-sm font-bold tabular-nums">{fmt(m.ha)} ha</span></div>
              <div className="text-xs text-muted-foreground">{nomeFazenda(m.fazenda)}</div>
              <div className="mt-1 flex justify-between text-xs"><span><b>{fmt(m.ef)}</b> ha/h</span><span><b>{fmt(m.lha)}</b> l/ha</span><span><b>{fmt(m.vel)}</b> km/h</span></div>
            </div>
          ))}
        </section>
      ))}
      {celular && html && <button className="w-full rounded-md border bg-card py-2 text-sm" onClick={() => setFolha((v) => !v)}>{folha ? "Esconder a folha do relatório" : "Ver a folha do relatório"}</button>}
      {html && (!celular || folha) && (
        <div className="overflow-auto rounded-md bg-[#d9d8cf] p-3">
          <div style={{ zoom: escala }} dangerouslySetInnerHTML={{ __html: html }} />
        </div>
      )}
    </div>
  );
}
