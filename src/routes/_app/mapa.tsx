import { dataHoje, nomeArquivoPdf } from "@/lib/brand";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import type * as L from "leaflet";
import { PageHeader } from "@/components/layout/page-header";
import { FiltroSelect, Progresso, StatusDot, SITUACAO, dm, fmt } from "@/components/gms/kit";
import { listAndamento, type Andamento } from "@/lib/andamento";
import { listGeoTalhoes } from "@/lib/adubacao";
import { useFiltros } from "@/lib/filtros";
import { CSS_PLANTIO, CULTURAS_PLANTIO, getCoresStatus, listTalhoesPlantio } from "@/lib/plantio";
import { CSS_MAPA_VARIEDADE, corPol, listPoligonosPlantio, localizar, paginasMapaVariedade } from "@/lib/plantio-geo";
import { imprimirHtml } from "@/lib/relatorio-html";

export const Route = createFileRoute("/_app/mapa")({
  head: () => ({ meta: [{ title: "Mapa — VAR GMS" }, { name: "description", content: "Talhões das fazendas GMS coloridos pelo andamento." }] }),
  component: Mapa,
});

const CULT: Record<string, string> = { SOYBEANS: "Soja", CORN: "Milho", COTTON: "Algodão", RICE: "Arroz" };
/** Cada aplicação de adubo é uma camada própria (KCL no pré-plantio, SAM aos 10 DAE…). */
const camadaDe = (d: { tipo: string; cultura: string; variedade: string }) => `${d.tipo}|${d.cultura}${d.tipo === "APLICACAO" ? `|${d.variedade}` : ""}`;
const TIPO: Record<string, string> = { PLANTIO: "Plantio", COLHEITA: "Colheita", APLICACAO: "Aplicação" };
const COR: Record<string, string> = { CONCLUIDO: "#5DB534", EM_ANDAMENTO: "#EA7F31", NAO_INICIADO: "#B9B6A8", ENCERRADO_MANUAL: "#6D4B16" };
const SEM_PLANO = "#6b6b6b";
const chaveT = (faz: string, t: string) => `${faz}|${t.replace(/\s+/g, "").toUpperCase()}`;

function Mapa() {
  const f = useFiltros();
  const and = useQuery({ queryKey: ["andamento", f.safra], queryFn: () => listAndamento(f.safra) });
  const geo = useQuery({ queryKey: ["geo-talhoes"], queryFn: listGeoTalhoes, staleTime: 3600_000 });
  const [camada, setCamada] = useState("");
  const [base, setBase] = useState<"sat" | "mapa">("sat");
  const [selKey, setSelKey] = useState<string | null>(null);
  const [modo, setModo] = useState<"andamento" | "variedade">("andamento");
  const [varSel, setVarSel] = useState<string | null>(null);
  const [gps, setGps] = useState<{ lon: number; lat: number; prec: number } | null>(null);
  const [gpsOn, setGpsOn] = useState(false);
  const [gpsErro, setGpsErro] = useState("");

  const camadas = useMemo(() => {
    const m = new Map<string, string>();
    (and.data ?? []).forEach((d) => m.set(camadaDe(d), [TIPO[d.tipo] ?? d.tipo, CULT[d.cultura] ?? d.cultura, d.tipo === "APLICACAO" ? d.variedade : ""].filter(Boolean).join(" · ")));
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  }, [and.data]);
  useEffect(() => { if (!camada && camadas.length) setCamada((camadas.find(([k]) => k === "PLANTIO|SOYBEANS") ?? camadas[0]!)[0]); }, [camadas, camada]);

  const ehPlantio = camada.startsWith("PLANTIO|");
  const cultura = camada.split("|")[1] ?? "";
  const emVariedade = ehPlantio && modo === "variedade";
  const polQ = useQuery({ queryKey: ["plantio-poligonos", f.safra, cultura], queryFn: () => listPoligonosPlantio(f.safra, cultura), enabled: emVariedade, retry: false, staleTime: 300_000 });
  const talQ = useQuery({ queryKey: ["plantio-talhoes", f.safra, cultura], queryFn: () => listTalhoesPlantio(f.safra, cultura), enabled: emVariedade, staleTime: 300_000 });
  const pols = useMemo(() => (polQ.data ?? []).filter((p) => !f.fazenda || p.fazenda === f.fazenda), [polQ.data, f.fazenda]);
  // área por variedade (soma dos polígonos) para a legenda
  const porVariedade = useMemo(() => {
    const m = new Map<string, { nome: string; cor: string; ha: number; tals: Set<string> }>();
    for (const p of pols) { const a = m.get(p.variedade) ?? { nome: p.variedade, cor: corPol(p), ha: 0, tals: new Set<string>() }; a.ha += p.ha; a.tals.add(`${p.fazenda}|${p.talhao}`); m.set(p.variedade, a); }
    return [...m.values()].sort((a, b) => b.ha - a.ha);
  }, [pols]);
  const haVar = porVariedade.reduce((a, v) => a + v.ha, 0);

  // andamento por talhão (todas as camadas) e da camada atual
  const porTalhao = useMemo(() => {
    const m = new Map<string, Andamento[]>();
    (and.data ?? []).forEach((d) => { const k = chaveT(d.fazenda, d.talhao); m.set(k, [...(m.get(k) ?? []), d]); });
    return m;
  }, [and.data]);
  const daCamada = (k: string) => (porTalhao.get(k) ?? []).find((d) => camadaDe(d) === camada);

  const resumo = useMemo(() => {
    const c = { CONCLUIDO: 0, EM_ANDAMENTO: 0, NAO_INICIADO: 0, ENCERRADO_MANUAL: 0 } as Record<string, number>;
    let meta = 0, real = 0;
    (and.data ?? []).filter((d) => camadaDe(d) === camada && (!f.fazenda || d.fazenda === f.fazenda)).forEach((d) => { c[d.situacao] = (c[d.situacao] ?? 0) + 1; meta += d.meta; real += Math.min(d.realizado, d.meta); });
    return { c, meta, real, pct: meta > 0 ? (100 * real) / meta : null };
  }, [and.data, camada, f.fazenda]);

  const divRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const lfRef = useRef<typeof L | null>(null);
  const baseRef = useRef<L.TileLayer | null>(null);
  const polysRef = useRef<L.LayerGroup | null>(null);
  const [pronto, setPronto] = useState(false);

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const lf = (await import("leaflet")).default as typeof L;
      await import("leaflet/dist/leaflet.css");
      if (!vivo || !divRef.current || mapRef.current) return;
      lfRef.current = lf;
      mapRef.current = lf.map(divRef.current, { zoomControl: true, preferCanvas: true }).setView([-13.2, -55.9], 8);
      polysRef.current = lf.layerGroup().addTo(mapRef.current);
      setPronto(true);
    })();
    return () => { vivo = false; mapRef.current?.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    const lf = lfRef.current, map = mapRef.current;
    if (!pronto || !lf || !map) return;
    baseRef.current?.remove();
    baseRef.current = (base === "sat"
      ? lf.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "Imagem: Esri, Maxar, Earthstar Geographics" })
      : lf.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" })).addTo(map);
    baseRef.current.bringToBack();
  }, [pronto, base]);

  useEffect(() => {
    const lf = lfRef.current, map = mapRef.current, grupo = polysRef.current;
    if (!pronto || !lf || !map || !grupo || !geo.data) return;
    grupo.clearLayers();
    const limites: L.LatLngBounds[] = [];
    const todos: L.LatLngBounds[] = [];
    const temPol = new Set(pols.map((p) => chaveT(p.fazenda, p.talhao)));
    geo.data.filter((g) => g.aneis.length && (!f.fazenda || g.fazenda === f.fazenda)).forEach((g) => {
      const k = chaveT(g.fazenda, g.talhao);
      const a = daCamada(k);
      const cor = a ? COR[a.situacao] ?? SEM_PLANO : SEM_PLANO;
      const aneis = g.aneis.map((r) => [r.map(([x, y]) => [y!, x!] as L.LatLngTuple)]);
      const poly = emVariedade
        ? lf.polygon(aneis, { color: selKey === k ? "#ffffff" : "#222222", weight: selKey === k ? 3 : 1.2, fillColor: "#E4E2D6", fillOpacity: a ? 0.25 : 0.1 })
        : lf.polygon(aneis, { color: selKey === k ? "#ffffff" : "#222222", weight: selKey === k ? 3 : 1, fillColor: cor, fillOpacity: a ? 0.6 : 0.2 });
      if (emVariedade && temPol.has(k)) {
        const dele = pols.filter((p) => chaveT(p.fazenda, p.talhao) === k);
        const soma = new Map<string, number>();
        dele.forEach((p) => soma.set(p.variedade, (soma.get(p.variedade) ?? 0) + p.ha));
        const ord = [...soma.entries()].sort((x, y) => y[1] - x[1]);
        poly.bindTooltip(`<b>${g.talhao}</b><br>${ord[0]![0]}${ord.length > 1 ? ` +${ord.length - 1}` : ""}`, { permanent: true, direction: "center", className: "lbl-talhao" });
      } else poly.bindTooltip(`${g.talhao}${a && !emVariedade ? ` · ${fmt(a.pct, 0)}%` : ""}`, { sticky: true });
      poly.on("click", () => setSelKey(k));
      poly.addTo(grupo);
      todos.push(poly.getBounds());
      if (emVariedade ? temPol.has(k) || !!a : !!a) limites.push(poly.getBounds());
    });
    if (emVariedade) {
      // área plantada de cada variedade; as menores por cima (replantios ficam visíveis)
      [...pols].sort((x, y) => y.ha - x.ha).forEach((p) => {
        const apagada = varSel && varSel !== p.variedade;
        const q = lf.polygon(p.aneis.map((r) => [r.map(([x, y]) => [y!, x!] as L.LatLngTuple)]), { stroke: false, fillColor: corPol(p), fillOpacity: apagada ? 0.12 : 0.85, interactive: true });
        q.bindTooltip(`${p.talhao} · ${p.variedade}<br>${fmt(p.ha, 1)} ha · plantado em ${dm(p.dia)}`, { sticky: true });
        q.on("click", () => setSelKey(chaveT(p.fazenda, p.talhao)));
        q.addTo(grupo);
      });
    }
    // enquadra só o que tem dado (plantio/andamento); sem isso o mapa abre afastado, com as seis fazendas
    const alvo = limites.length ? limites : todos;
    if (alvo.length && !selKey) { const bb = alvo.reduce((acc, x) => acc.extend(x), alvo[0]!); map.fitBounds(bb, { padding: [24, 24] }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pronto, geo.data, and.data, camada, f.fazenda, selKey, emVariedade, pols, varSel]);

  // posição do GPS (para se localizar no campo): marca no mapa e diz em que talhão/variedade está
  const gpsRef = useRef<L.LayerGroup | null>(null);
  useEffect(() => {
    if (!gpsOn) { setGps(null); return; }
    if (!("geolocation" in navigator)) { setGpsErro("Este aparelho não informa a localização."); setGpsOn(false); return; }
    setGpsErro("");
    const id = navigator.geolocation.watchPosition(
      (pos) => setGps({ lon: pos.coords.longitude, lat: pos.coords.latitude, prec: pos.coords.accuracy }),
      (e) => { setGpsErro(e.code === 1 ? "Localização bloqueada: permita o acesso no navegador." : "Não foi possível obter a localização."); setGpsOn(false); },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [gpsOn]);
  useEffect(() => {
    const lf = lfRef.current, map = mapRef.current;
    if (!pronto || !lf || !map) return;
    gpsRef.current?.remove(); gpsRef.current = null;
    if (!gps) return;
    const g = lf.layerGroup();
    lf.circle([gps.lat, gps.lon], { radius: Math.min(gps.prec, 200), color: "#1F4FE0", weight: 1, fillColor: "#1F4FE0", fillOpacity: 0.12, interactive: false }).addTo(g);
    lf.circleMarker([gps.lat, gps.lon], { radius: 7, color: "#fff", weight: 2, fillColor: "#1F4FE0", fillOpacity: 1, interactive: false }).addTo(g);
    g.addTo(map); gpsRef.current = g;
  }, [pronto, gps]);
  const aqui = useMemo(() => (gps && geo.data ? localizar(gps.lon, gps.lat, geo.data, polQ.data ?? []) : null), [gps, geo.data, polQ.data]);
  const centrarGps = () => { if (gps && mapRef.current) mapRef.current.setView([gps.lat, gps.lon], Math.max(mapRef.current.getZoom(), 16)); };

  const exportarPdf = () => {
    if (!talQ.data || !geo.data || !polQ.data) return;
    void getCoresStatus().then((cores) => {
      const pags = paginasMapaVariedade({ cultura, safra: f.safra, talhoes: talQ.data!, geo: geo.data!, poligonos: polQ.data!, cores, fazenda: f.fazenda || undefined });
      imprimirHtml(`<div class="adb">${pags.map((x) => x.html).join("")}</div>`, nomeArquivoPdf("Mapa de Variedades", CULTURAS_PLANTIO[cultura] ?? cultura, `Safra ${f.safra}`, f.fazenda ? `Fazenda ${f.fazenda}` : "", dataHoje()), CSS_PLANTIO + CSS_MAPA_VARIEDADE);
    });
  };
  useEffect(() => { setSelKey(null); }, [f.fazenda]);

  const sel = selKey ? porTalhao.get(selKey) ?? [] : [];
  const selGeo = selKey ? geo.data?.find((g) => chaveT(g.fazenda, g.talhao) === selKey) : undefined;

  useEffect(() => {
    const map = mapRef.current; if (!pronto || !map) return;
    const ajustar = () => map.getContainer().classList.toggle("zoom-rotulos", map.getZoom() >= 14);
    ajustar(); map.on("zoomend", ajustar);
    return () => { map.off("zoomend", ajustar); };
  }, [pronto]);

  return (
    <div>
      <style>{`.lbl-talhao{display:none;background:rgba(255,255,255,.85);border:0;box-shadow:none;font-size:10px;line-height:1.15;text-align:center;padding:1px 4px;color:#111}.lbl-talhao:before{display:none}.zoom-rotulos .lbl-talhao{display:block}`}</style>
      <PageHeader title="Mapa" description="Talhões coloridos pelo andamento da atividade selecionada" />
      <div className="no-print mb-3 flex flex-wrap items-center gap-2">
        <FiltroSelect valor={camada} onChange={(v) => v && setCamada(v)} todos="Atividade…" opcoes={camadas.map(([k, n]) => ({ value: k, label: n }))} />
        <div className="inline-flex overflow-hidden rounded-md border bg-card text-sm">
          {(["sat", "mapa"] as const).map((b) => <button key={b} onClick={() => setBase(b)} className={`px-3 py-2 md:py-1 ${base === b ? "bg-secondary text-secondary-foreground" : "hover:bg-muted"}`}>{b === "sat" ? "Satélite" : "Mapa"}</button>)}
        </div>
        {ehPlantio && (
          <div className="inline-flex overflow-hidden rounded-md border bg-card text-sm">
            {(["andamento", "variedade"] as const).map((m) => <button key={m} onClick={() => { setModo(m); setVarSel(null); }} className={`px-3 py-2 md:py-1 ${modo === m ? "bg-secondary text-secondary-foreground" : "hover:bg-muted"}`}>{m === "andamento" ? "Andamento" : "Variedade"}</button>)}
          </div>
        )}
        <button onClick={() => setGpsOn((v) => !v)} className={`rounded-md border px-3 py-2 text-sm md:py-1 ${gpsOn ? "bg-secondary text-secondary-foreground" : "bg-card hover:bg-muted"}`}>{gpsOn ? "Parar localização" : "Minha posição"}</button>
        {gps && <button onClick={centrarGps} className="rounded-md border bg-card px-3 py-2 text-sm hover:bg-muted md:py-1">Centrar em mim</button>}
        {emVariedade && <button disabled={!polQ.data?.length || !talQ.data} onClick={exportarPdf} className="rounded-md px-3 py-2 text-sm md:py-1" style={{ background: "#3E5923", color: "#F1F0E7", opacity: polQ.data?.length && talQ.data ? 1 : 0.5 }}>Exportar PDF</button>}
        <div className="ml-auto flex flex-wrap items-center gap-3 text-xs">
          {!emVariedade && (["CONCLUIDO", "EM_ANDAMENTO", "NAO_INICIADO"] as const).map((k) => (
            <span key={k} className="flex items-center gap-1.5"><span className="size-3 rounded-sm" style={{ background: COR[k] }} />{SITUACAO[k]!.nome} <b>{resumo.c[k] ?? 0}</b></span>
          ))}
          {!emVariedade && <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm" style={{ background: SEM_PLANO, opacity: 0.4 }} />Sem planejamento</span>}
          {emVariedade && <span className="text-muted-foreground">{porVariedade.length} variedades · <b>{fmt(haVar, 0)}</b> ha plantados{f.fazenda ? ` · fazenda ${f.fazenda}` : ""}</span>}
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="relative overflow-hidden rounded-xl border shadow-sm">
          <div ref={divRef} className="h-[60vh] min-h-80 md:h-[68vh] w-full bg-muted" />
          {(gpsErro || gpsOn) && (
            <div className="absolute left-3 right-3 top-3 z-[500] rounded-md bg-background/95 px-3 py-2 text-sm shadow md:right-auto md:max-w-md">
              {gpsErro ? <span className="text-destructive">{gpsErro}</span> : !gps ? "Obtendo sua posição…" : aqui ? (
                <span>Você está no talhão <b>{aqui.talhao}</b> ({aqui.fazenda}){aqui.variedade ? <> · variedade <b style={{ color: aqui.cor ?? undefined }}>{aqui.variedade}</b>{aqui.dia ? <> (plantada em {dm(aqui.dia)})</> : null}</> : emVariedade && polQ.data ? " · sem plantio registrado neste ponto" : ""}{!emVariedade && ehPlantio ? " · mude para “Variedade” para ver a variedade" : ""}</span>
              ) : <span>Fora dos talhões cadastrados (precisão ~{Math.round(gps.prec)} m)</span>}
            </div>
          )}
          {emVariedade && polQ.isLoading && <div className="absolute inset-0 z-[400] grid place-items-center bg-background/50 text-sm">Carregando polígonos de plantio…</div>}
          {(geo.isLoading || and.isLoading) && <div className="absolute inset-0 grid place-items-center bg-background/60 text-sm">Carregando talhões…</div>}
          {(geo.error || and.error) && <div className="absolute left-3 top-3 z-[500] rounded-md bg-destructive px-3 py-1.5 text-sm text-destructive-foreground">Erro: {((geo.error ?? and.error) as Error).message}</div>}
        </div>
        <aside className="rounded-xl border bg-card p-4 shadow-sm">
          {emVariedade && !selGeo ? (
            <div className="space-y-3">
              <div className="text-sm font-semibold text-secondary">Variedades plantadas · {CULTURAS_PLANTIO[cultura] ?? cultura}</div>
              {polQ.error ? (
                <p className="text-sm text-muted-foreground">Os polígonos de plantio não estão disponíveis agora. O VAR tenta de novo sozinho.</p>
              ) : !polQ.isLoading && !porVariedade.length ? (
                <p className="text-sm text-muted-foreground">Nenhum polígono coletado ainda{f.fazenda ? " nesta fazenda" : ""}. Eles aparecem conforme o coletor lê os arquivos de plantio da John Deere.</p>
              ) : (
                <ul className="space-y-1.5">
                  {porVariedade.map((v) => (
                    <li key={v.nome}>
                      <button onClick={() => setVarSel(varSel === v.nome ? null : v.nome)} className={`w-full rounded-md border p-2 text-left text-sm ${varSel === v.nome ? "ring-2 ring-secondary" : "hover:bg-muted"}`}>
                        <div className="flex items-center gap-2"><span className="size-3 shrink-0 rounded-sm" style={{ background: v.cor }} /><b className="flex-1 truncate">{v.nome}</b><span className="text-xs">{fmt(v.ha, 0)} ha · {haVar > 0 ? fmt((100 * v.ha) / haVar, 0) : "—"}%</span></div>
                        <div className="mt-0.5 text-xs text-muted-foreground">{v.tals.size} talhões</div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="pt-1 text-xs text-muted-foreground">Toque numa variedade para destacar no mapa; toque num talhão para ver o detalhe. “Minha posição” mostra o talhão e a variedade onde você está.</p>
            </div>
          ) : !sel.length && !selGeo ? (
            <div className="space-y-3">
              <div className="text-sm font-semibold text-secondary">{camadas.find(([k]) => k === camada)?.[1] ?? "Atividade"}</div>
              <Progresso pct={resumo.pct} />
              <div className="text-xs text-muted-foreground">{fmt(resumo.real, 0)} de {fmt(resumo.meta, 0)} ha{f.fazenda ? ` · fazenda ${f.fazenda}` : ""}</div>
              <p className="pt-2 text-sm text-muted-foreground">Clique em um talhão para ver o andamento de cada atividade.</p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-start justify-between">
                <div><div className="text-lg font-bold text-secondary">{selGeo?.talhao ?? selKey}</div><div className="text-xs text-muted-foreground">{selGeo?.areaHa != null ? `${fmt(selGeo.areaHa)} ha` : ""}</div></div>
                <button className="text-xs text-muted-foreground underline" onClick={() => setSelKey(null)}>Fechar</button>
              </div>
              {emVariedade && (() => {
                const doT = pols.filter((p) => selKey && chaveT(p.fazenda, p.talhao) === selKey);
                if (!doT.length) return <p className="text-sm text-muted-foreground">Sem polígono de plantio neste talhão.</p>;
                return (
                  <div className="space-y-1.5 rounded-lg border p-3">
                    <div className="text-sm font-medium">Variedades no talhão</div>
                    {[...doT].sort((x, y) => y.ha - x.ha).map((p) => (
                      <div key={`${p.variedade}|${p.dia}`} className="flex items-center gap-2 text-sm"><span className="size-3 shrink-0 rounded-sm" style={{ background: corPol(p) }} /><span className="flex-1 truncate">{p.variedade}</span><span className="text-xs text-muted-foreground">{fmt(p.ha, 1)} ha · {dm(p.dia)}</span></div>
                    ))}
                  </div>
                );
              })()}
              {sel.length === 0 && <p className="text-sm text-muted-foreground">Sem planejamento para este talhão na safra {f.safra}.</p>}
              {sel.map((d) => (
                <div key={d.id} className="space-y-1.5 rounded-lg border p-3">
                  <div className="flex items-center justify-between text-sm font-medium"><span>{TIPO[d.tipo] ?? d.tipo} · {CULT[d.cultura] ?? d.cultura}</span><StatusDot situacao={d.situacao} /></div>
                  {d.variedade && <div className="text-xs text-muted-foreground">{d.variedade}</div>}
                  <Progresso pct={d.pct} cor={COR[d.situacao] ?? "#7F7F7F"} />
                  <div className="text-xs text-muted-foreground">{fmt(d.realizado)} de {fmt(d.meta)} ha{d.primeiroDia ? ` · ${dm(d.primeiroDia)}–${dm(d.ultimoDia)}` : ""}</div>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
