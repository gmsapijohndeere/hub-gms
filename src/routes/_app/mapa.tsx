import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import type * as L from "leaflet";
import { PageHeader } from "@/components/layout/page-header";
import { FiltroSelect, Progresso, StatusDot, SITUACAO, dm, fmt } from "@/components/gms/kit";
import { listAndamento, type Andamento } from "@/lib/andamento";
import { listGeoTalhoes } from "@/lib/adubacao";
import { useFiltros } from "@/lib/filtros";

export const Route = createFileRoute("/_app/mapa")({
  head: () => ({ meta: [{ title: "Mapa — HUB GMS" }, { name: "description", content: "Talhões das fazendas GMS coloridos pelo andamento." }] }),
  component: Mapa,
});

const CULT: Record<string, string> = { SOYBEANS: "Soja", CORN: "Milho", COTTON: "Algodão", RICE: "Arroz" };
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

  const camadas = useMemo(() => {
    const m = new Map<string, string>();
    (and.data ?? []).forEach((d) => m.set(`${d.tipo}|${d.cultura}`, `${TIPO[d.tipo] ?? d.tipo} · ${CULT[d.cultura] ?? d.cultura}`));
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  }, [and.data]);
  useEffect(() => { if (!camada && camadas.length) setCamada((camadas.find(([k]) => k === "PLANTIO|SOYBEANS") ?? camadas[0]!)[0]); }, [camadas, camada]);

  // andamento por talhão (todas as camadas) e da camada atual
  const porTalhao = useMemo(() => {
    const m = new Map<string, Andamento[]>();
    (and.data ?? []).forEach((d) => { const k = chaveT(d.fazenda, d.talhao); m.set(k, [...(m.get(k) ?? []), d]); });
    return m;
  }, [and.data]);
  const daCamada = (k: string) => (porTalhao.get(k) ?? []).find((d) => `${d.tipo}|${d.cultura}` === camada);

  const resumo = useMemo(() => {
    const c = { CONCLUIDO: 0, EM_ANDAMENTO: 0, NAO_INICIADO: 0, ENCERRADO_MANUAL: 0 } as Record<string, number>;
    let meta = 0, real = 0;
    (and.data ?? []).filter((d) => `${d.tipo}|${d.cultura}` === camada && (!f.fazenda || d.fazenda === f.fazenda)).forEach((d) => { c[d.situacao] = (c[d.situacao] ?? 0) + 1; meta += d.meta; real += Math.min(d.realizado, d.meta); });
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
    geo.data.filter((g) => g.aneis.length && (!f.fazenda || g.fazenda === f.fazenda)).forEach((g) => {
      const k = chaveT(g.fazenda, g.talhao);
      const a = daCamada(k);
      const cor = a ? COR[a.situacao] ?? SEM_PLANO : SEM_PLANO;
      const poly = lf.polygon(g.aneis.map((r) => [r.map(([x, y]) => [y!, x!] as L.LatLngTuple)]), {
        color: selKey === k ? "#ffffff" : "#222222", weight: selKey === k ? 3 : 1, fillColor: cor, fillOpacity: a ? 0.6 : 0.2,
      });
      poly.bindTooltip(`${g.talhao}${a ? ` · ${fmt(a.pct, 0)}%` : ""}`, { sticky: true });
      poly.on("click", () => setSelKey(k));
      poly.addTo(grupo);
      limites.push(poly.getBounds());
    });
    if (limites.length && !selKey) { const b = limites.reduce((acc, x) => acc.extend(x), limites[0]!); map.fitBounds(b, { padding: [24, 24] }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pronto, geo.data, and.data, camada, f.fazenda, selKey]);
  useEffect(() => { setSelKey(null); }, [f.fazenda]);

  const sel = selKey ? porTalhao.get(selKey) ?? [] : [];
  const selGeo = selKey ? geo.data?.find((g) => chaveT(g.fazenda, g.talhao) === selKey) : undefined;

  return (
    <div>
      <PageHeader title="Mapa" description="Talhões coloridos pelo andamento da atividade selecionada" />
      <div className="no-print mb-3 flex flex-wrap items-center gap-2">
        <FiltroSelect valor={camada} onChange={(v) => v && setCamada(v)} todos="Atividade…" opcoes={camadas.map(([k, n]) => ({ value: k, label: n }))} />
        <div className="inline-flex overflow-hidden rounded-md border bg-card text-sm">
          {(["sat", "mapa"] as const).map((b) => <button key={b} onClick={() => setBase(b)} className={`px-3 py-2 md:py-1 ${base === b ? "bg-secondary text-secondary-foreground" : "hover:bg-muted"}`}>{b === "sat" ? "Satélite" : "Mapa"}</button>)}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-3 text-xs">
          {(["CONCLUIDO", "EM_ANDAMENTO", "NAO_INICIADO"] as const).map((k) => (
            <span key={k} className="flex items-center gap-1.5"><span className="size-3 rounded-sm" style={{ background: COR[k] }} />{SITUACAO[k]!.nome} <b>{resumo.c[k] ?? 0}</b></span>
          ))}
          <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm" style={{ background: SEM_PLANO, opacity: 0.4 }} />Sem planejamento</span>
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="relative overflow-hidden rounded-xl border shadow-sm">
          <div ref={divRef} className="h-[60vh] min-h-80 md:h-[68vh] w-full bg-muted" />
          {(geo.isLoading || and.isLoading) && <div className="absolute inset-0 grid place-items-center bg-background/60 text-sm">Carregando talhões…</div>}
          {(geo.error || and.error) && <div className="absolute left-3 top-3 z-[500] rounded-md bg-destructive px-3 py-1.5 text-sm text-destructive-foreground">Erro: {((geo.error ?? and.error) as Error).message}</div>}
        </div>
        <aside className="rounded-xl border bg-card p-4 shadow-sm">
          {!sel.length && !selGeo ? (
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
