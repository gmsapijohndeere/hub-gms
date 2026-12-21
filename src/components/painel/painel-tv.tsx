import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { Bar, BarChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts";
import { Maximize2, Pause, Play, X } from "lucide-react";
import { listAndamento } from "@/lib/andamento";
import { listTrabalhoDia } from "@/lib/trabalho";
import { listUtilizacao, hhmm } from "@/lib/utilizacao";
import { FAZENDAS, janelaSafra, useFiltros } from "@/lib/filtros";
import { LISTA_SISTEMAS, SISTEMAS, resumir, useEconomiaSeletiva, type ResumoSeletiva, type Sistema } from "@/lib/seletiva";
import { CAT, haQuanto, situacaoDe, tituloPt, useAlertasGraves, useAlertasGrupos } from "@/lib/alertas";
import { COR_JD } from "@/lib/brand";
import { META_UTILIZACAO, pctOcioso, pctUso, totalColheita } from "@/lib/frota";
import { useFrota } from "@/lib/frota-uso";
import { COLHEITADEIRAS, HA_DIA_MAQUINA, capacidadeDiaria, haAte, usePrevisaoColheita } from "@/lib/colheita-prevista";
import { ROTULO_PRAZO, usePrazosPlantio } from "@/lib/prazos";
import { COR_ESTADO, estadoMaquina, monitoradas, resumoPorFazenda, useMaquinasStatus, type MaquinaStatus } from "@/lib/status-maquinas";

/**
 * Painel para TV (16:9, horizontal): troca de slide sozinho e se atualiza a cada minuto.
 * O palco tem tamanho fixo de 1920×1080 e é escalado para caber na tela.
 */

const NOME: Record<string, string> = { PULVERIZACAO: "Pulverização", FERTILIZANTE: "Fertilizante", PREPARO_SOLO: "Preparo de solo", PLANTIO: "Plantio", COLHEITA: "Colheita" };
const COR_ATIV: Record<string, string> = { PULVERIZACAO: "#5DB534", FERTILIZANTE: "#E1B75A", PREPARO_SOLO: "#B98A4A", PLANTIO: "#A0C64B", COLHEITA: "#F1F0E7" };
const CULT: Record<string, string> = { SOYBEANS: "Soja", CORN: "Milho", COTTON: "Algodão", RICE: "Arroz" };
const TIPO: Record<string, string> = { PLANTIO: "Plantio", COLHEITA: "Colheita", APLICACAO: "Aplicação" };
const SLIDES = ["Resumo", "Fazendas", "Eficiência", "Disponibilidade", "Seletiva", "Metas", "Colheita", "Alertas", "Safra", "Produção"] as const;
const TITULOS = ["Resumo geral", "Fazendas e máquinas", "Eficiência da frota", "Disponibilidade da frota", "Pulverização seletiva", "Metas e prazos", "Previsão de colheita", "Alertas das máquinas", "Andamento da safra", "Produção"];
const DURACAO_S = 20;
const VERDE = "#A0C64B", OURO = "#E1B75A", VERMELHO = "#FF7A5C";

const fmt = (v: number | null | undefined, d = 0) => (v == null || !Number.isFinite(v) ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const dm = (iso: string) => iso.slice(8, 10) + "/" + iso.slice(5, 7);
const nomeFaz = (c: string) => FAZENDAS.find((x) => x.codigo === c)?.nome ?? (c || "Sem fazenda");

function Cartao({ titulo, children, className = "", style }: { titulo?: ReactNode; children: ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <section className={`rounded-[22px] p-6 ${className}`} style={{ background: "rgba(255,255,255,0.065)", border: "1px solid rgba(255,255,255,0.09)", ...style }}>
      {titulo && <h2 className="mb-4 text-[24px] font-bold uppercase tracking-wide" style={{ color: VERDE }}>{titulo}</h2>}
      {children}
    </section>
  );
}
function Grande({ titulo, valor, sub, cor = "#F1F0E7" }: { titulo: string; valor: ReactNode; sub?: ReactNode | undefined; cor?: string | undefined }) {
  return (
    <div className="rounded-[22px] px-7 py-5" style={{ background: "rgba(255,255,255,0.065)", border: "1px solid rgba(255,255,255,0.09)" }}>
      <div className="text-[22px] font-semibold opacity-75">{titulo}</div>
      <div className="mt-1 text-[74px] font-extrabold leading-none tabular-nums" style={{ color: cor }}>{valor}</div>
      {sub && <div className="mt-2 text-[20px] opacity-70">{sub}</div>}
    </div>
  );
}
/** Barra empilhada: cada parte tem valor e cor; `meta` (0–100) desenha um traço de referência. */
function BarraPartes({ partes, alt = 26, meta }: { partes: [number, string][]; alt?: number; meta?: number }) {
  const t = partes.reduce((s, [v]) => s + v, 0);
  return (
    <div className="relative flex overflow-hidden rounded-md" style={{ height: alt, background: "rgba(255,255,255,0.1)" }}>
      {t > 0 && partes.map(([v, c], i) => <div key={i} style={{ width: `${(100 * v) / t}%`, background: c }} />)}
      {meta != null && <i className="absolute inset-y-0 w-[3px] bg-white/90" style={{ left: `${meta}%` }} />}
    </div>
  );
}
function Barra({ pct, cor = VERDE, alt = 14 }: { pct: number; cor?: string; alt?: number }) {
  return <div className="overflow-hidden rounded-full" style={{ height: alt, background: "rgba(255,255,255,0.12)" }}><div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: cor }} /></div>;
}

export function PainelTv({ aoFechar }: { aoFechar: () => void }) {
  const filtros = useFiltros();
  // o painel da TV sempre mostra a safra em andamento (01/09 a 31/08), seja qual for o filtro salvo no navegador
  const f = useMemo(() => { const h = new Date(); const a = h.getFullYear() % 100; const [x, y] = h.getMonth() >= 8 ? [a, a + 1] : [a - 1, a]; return { ...filtros, safra: `${String(x).padStart(2, "0")}/${String(y).padStart(2, "0")}` }; }, [filtros]);
  const [agora, setAgora] = useState(() => Date.now());
  const [idx, setIdx] = useState(0);
  const [pausa, setPausa] = useState(false);
  const [escala, setEscala] = useState(1);
  const [progresso, setProgresso] = useState(0);
  const raiz = useRef<HTMLDivElement>(null);

  // dados — todos se atualizam sozinhos
  const hojeS = format(new Date(agora), "yyyy-MM-dd");
  const ini7 = format(subDays(new Date(agora), 6), "yyyy-MM-dd");
  const and = useQuery({ queryKey: ["andamento", f.safra], queryFn: () => listAndamento(f.safra), refetchInterval: 120_000, staleTime: 60_000 });
  const trab = useQuery({ queryKey: ["trabalho-dia", ini7, hojeS], queryFn: () => listTrabalhoDia(ini7, hojeS), refetchInterval: 60_000, staleTime: 30_000 });
  const uti = useQuery({ queryKey: ["utilizacao", hojeS, hojeS], queryFn: () => listUtilizacao(hojeS, hojeS), refetchInterval: 60_000, staleTime: 30_000, retry: false });
  const st = useMaquinasStatus();
  const grupos = useAlertasGrupos(60);
  const graves = useAlertasGraves(40, 30);
  const fr = useFrota(agora);
  const prazos = usePrazosPlantio(f.safra, and.data, hojeS);
  const colh = usePrevisaoColheita(and.data).previsao;
  const sel = useEconomiaSeletiva(janelaSafra(f.safra).ini, hojeS);

  // relógio e troca de slide
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (pausa) return;
    const t = setInterval(() => {
      setProgresso((p) => {
        if (p + 1 >= DURACAO_S * 4) { setIdx((i) => (i + 1) % SLIDES.length); return 0; }
        return p + 1;
      });
    }, 250);
    return () => clearInterval(t);
  }, [pausa]);
  const ir = (n: number) => { setIdx((n + SLIDES.length) % SLIDES.length); setProgresso(0); };

  // escala do palco e teclas
  useEffect(() => {
    const ajustar = () => setEscala(Math.min(window.innerWidth / 1920, window.innerHeight / 1080));
    ajustar(); window.addEventListener("resize", ajustar);
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") aoFechar();
      else if (e.key === "ArrowRight") ir(idx + 1);
      else if (e.key === "ArrowLeft") ir(idx - 1);
      else if (e.key === " ") { e.preventDefault(); setPausa((p) => !p); }
      else if (e.key.toLowerCase() === "f") tela();
    };
    window.addEventListener("keydown", tecla);
    return () => { window.removeEventListener("resize", ajustar); window.removeEventListener("keydown", tecla); };
  });
  function tela() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void raiz.current?.requestFullscreen?.().catch(() => undefined);
  }

  // ---- cálculos ----
  const maq = useMemo(() => monitoradas(st.data ?? [], agora), [st.data, agora]);
  const porFaz = useMemo(() => resumoPorFazenda(st.data ?? [], agora), [st.data, agora]);
  const nOnline = maq.filter((m) => estadoMaquina(m.lidoEm, agora) === "online").length;
  const nHoje = maq.filter((m) => estadoMaquina(m.lidoEm, agora) === "hoje").length;
  const trabSerial = useMemo(() => new Set((uti.data ?? []).filter((u) => u.trabalhandoS > 0).map((u) => u.serial)), [uti.data]);

  const dias = useMemo(() => [...new Set((trab.data ?? []).filter((d) => d.ha > 0).map((d) => d.dia))].sort(), [trab.data]);
  const diaRef = dias.includes(hojeS) ? hojeS : dias[dias.length - 1] ?? hojeS;
  const doDia = useMemo(() => (trab.data ?? []).filter((d) => d.dia === diaRef), [trab.data, diaRef]);
  const haDia = doDia.reduce((s, d) => s + d.ha, 0);
  const temHoje = diaRef === hojeS;
  const rotuloDia = temHoje ? "hoje" : dm(diaRef);
  const porAtivDia = useMemo(() => {
    const m = new Map<string, { ha: number; talhoes: Set<string>; maquinas: Set<string> }>();
    doDia.forEach((d) => { const x = m.get(d.atividade) ?? { ha: 0, talhoes: new Set(), maquinas: new Set() }; x.ha += d.ha; x.talhoes.add(`${d.fazenda}|${d.talhao}`); x.maquinas.add(d.maquina); m.set(d.atividade, x); });
    return [...m.entries()].sort((a, b) => b[1].ha - a[1].ha);
  }, [doDia]);
  const areaFazDia = useMemo(() => {
    const m = new Map<string, { ha: number; talhoes: Set<string> }>();
    doDia.forEach((d) => { const x = m.get(d.fazenda) ?? { ha: 0, talhoes: new Set() }; x.ha += d.ha; x.talhoes.add(d.talhao); m.set(d.fazenda, x); });
    return m;
  }, [doDia]);

  const porDia = useMemo(() => {
    const m = new Map<string, Record<string, number | string>>();
    (trab.data ?? []).forEach((d) => { const x = m.get(d.dia) ?? { dia: dm(d.dia), _k: d.dia }; x[d.atividade] = ((x[d.atividade] as number) ?? 0) + d.ha; m.set(d.dia, x); });
    return [...m.values()].sort((a, b) => String(a["_k"]).localeCompare(String(b["_k"])));
  }, [trab.data]);
  const ativs = [...new Set((trab.data ?? []).map((d) => d.atividade))];

  const camadas = useMemo(() => {
    const m = new Map<string, { nome: string; meta: number; real: number; faz: Map<string, { meta: number; real: number }> }>();
    (and.data ?? []).forEach((d) => {
      const k = `${d.tipo}|${d.cultura}`;
      const x = m.get(k) ?? { nome: `${TIPO[d.tipo] ?? d.tipo} · ${CULT[d.cultura] ?? d.cultura}`, meta: 0, real: 0, faz: new Map() };
      const r = Math.min(d.realizado, d.meta);
      x.meta += d.meta; x.real += r;
      const z = x.faz.get(d.fazenda) ?? { meta: 0, real: 0 }; z.meta += d.meta; z.real += r; x.faz.set(d.fazenda, z);
      m.set(k, x);
    });
    return [...m.values()].filter((v) => v.meta > 0).sort((a, b) => b.real - a.real);
  }, [and.data]);

  const alertas = useMemo(() => {
    const lim = agora - 7 * 86400000;
    const base = (grupos.data ?? []).filter((g) => new Date(g.ultimo).getTime() >= lim).map((g) => ({ g, s: situacaoDe(g, agora) }));
    const porF = new Map<string, { GRAVE: number; MEDIO: number; INFO: number; ativos: number; pers: number; maq: Set<string> }>();
    base.forEach(({ g, s }) => {
      const x = porF.get(g.fazenda) ?? { GRAVE: 0, MEDIO: 0, INFO: 0, ativos: 0, pers: 0, maq: new Set() };
      x[g.categoria]++; if (s.ativo && g.categoria !== "INFO") x.ativos++; if (s.persistente) x.pers++; x.maq.add(g.principalId); porF.set(g.fazenda, x);
    });
    return { porF, total: base.length };
  }, [grupos.data, agora]);
  const gravesLista = graves.data ?? [];
  const graves24 = gravesLista.filter((a) => agora - new Date(a.inicio).getTime() <= 86400000).length;
  const ativosNaoInfo = [...alertas.porF.values()].reduce((s, x) => s + x.ativos, 0);

  const atualizado = Math.max(fr.atualizado, and.dataUpdatedAt, trab.dataUpdatedAt, uti.dataUpdatedAt, st.dataUpdatedAt, grupos.dataUpdatedAt, graves.dataUpdatedAt);

  // ---- slides ----
  const slideResumo = (
    <div className="grid h-full grid-rows-[auto_1fr] gap-6">
      <div className="grid grid-cols-4 gap-6">
        <Grande titulo="Área trabalhada hoje" valor={<>{fmt(temHoje ? haDia : 0)}<span className="ml-2 text-[34px] font-bold opacity-70">ha</span></>} sub={temHoje ? `${new Set(doDia.map((d) => d.talhao)).size} talhões · ${new Set(doDia.map((d) => d.maquina)).size} máquinas` : dias.length ? `sem operação hoje · ${dm(diaRef)}: ${fmt(haDia)} ha` : "sem operação nos últimos 7 dias"} cor={VERDE} />
        <Grande titulo="Máquinas online agora" valor={st.error ? "—" : <>{nOnline}<span className="ml-2 text-[34px] font-bold opacity-70">/ {maq.length}</span></>} sub={`${nHoje} vistas nas últimas 24 h`} cor={COR_ESTADO.online} />
        <Grande titulo="Trabalhando hoje" valor={uti.error ? "—" : trabSerial.size} sub={uti.error ? undefined : `${hhmm((uti.data ?? []).reduce((s, d) => s + d.trabalhandoS, 0))} de trabalho somadas`} cor={OURO} />
        <Grande titulo="Alertas graves · 24 h" valor={graves.error ? "—" : graves24} sub={`${ativosNaoInfo} alertas médios/graves ativos`} cor={graves24 ? VERMELHO : "#F1F0E7"} />
      </div>
      <div className="grid min-h-0 grid-cols-[1.05fr_1fr] gap-6">
        <Cartao titulo={`Andamento da safra ${f.safra}`}>
          <div className="space-y-5">
            {camadas.slice(0, 5).map((c) => (
              <div key={c.nome}>
                <div className="mb-1.5 flex items-baseline justify-between text-[26px]"><b>{c.nome}</b><span className="text-[22px] opacity-75">{fmt(c.real)} de {fmt(c.meta)} ha · <b style={{ color: VERDE }}>{fmt((100 * c.real) / c.meta)}%</b></span></div>
                <Barra pct={(100 * c.real) / c.meta} alt={18} />
              </div>
            ))}
            {!camadas.length && <p className="text-[24px] opacity-60">Carregando…</p>}
          </div>
        </Cartao>
        <Cartao titulo={temHoje ? "Área trabalhada hoje" : `Último dia com operação · ${rotuloDia}`} className="flex min-h-0 flex-col">
          <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${Math.max(1, Math.min(4, porAtivDia.length))}, minmax(0, 1fr))` }}>
            {porAtivDia.slice(0, 4).map(([a, x]) => (
              <div key={a} className="rounded-2xl px-4 py-3" style={{ background: "rgba(255,255,255,0.07)", borderLeft: `6px solid ${COR_ATIV[a] ?? "#9aa"}` }}>
                <div className="text-[20px] font-semibold opacity-80">{NOME[a] ?? a}</div>
                <div className="text-[46px] font-extrabold leading-none tabular-nums">{fmt(x.ha)}<span className="ml-1 text-[22px] font-bold opacity-65">ha</span></div>
                <div className="mt-1 text-[17px] opacity-70">{x.talhoes.size} {x.talhoes.size === 1 ? "talhão" : "talhões"} · {x.maquinas.size} máq.</div>
              </div>
            ))}
            {porAtivDia.length === 0 && <p className="text-[22px] opacity-60">Sem operação registrada.</p>}
          </div>
          <div className="mt-3 grid grid-cols-6 gap-3">
            {FAZENDAS.map((fz) => {
              const x = areaFazDia.get(fz.codigo);
              return (
                <div key={fz.codigo} className="rounded-xl px-3 py-2 text-center" style={{ background: "rgba(255,255,255,0.05)" }}>
                  <div className="text-[18px] font-bold opacity-85">{fz.codigo}</div>
                  <div className="text-[30px] font-extrabold leading-tight tabular-nums" style={{ color: x ? "#F1F0E7" : "rgba(241,240,231,0.35)" }}>{x ? fmt(x.ha) : "—"}</div>
                  <div className="text-[15px] opacity-60">{x ? `${x.talhoes.size} ${x.talhoes.size === 1 ? "talhão" : "talhões"}` : "sem operação"}</div>
                </div>
              );
            })}
          </div>
          <div className="mt-3 text-[18px] font-semibold uppercase tracking-wide opacity-70">Últimos 7 dias (ha)</div>
          <BarChart width={800} height={225} data={porDia} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.12)" vertical={false} />
            <XAxis dataKey="dia" tick={{ fill: "#F1F0E7", fontSize: 18 }} stroke="rgba(255,255,255,0.3)" />
            <YAxis tick={{ fill: "#F1F0E7", fontSize: 18 }} stroke="rgba(255,255,255,0.3)" width={64} />
            {ativs.map((a) => <Bar key={a} dataKey={a} name={NOME[a] ?? a} stackId="a" fill={COR_ATIV[a] ?? "#9aa"} isAnimationActive={false} />)}
          </BarChart>
        </Cartao>
      </div>
    </div>
  );

  const ordemEstado = { online: 0, hoje: 1, offline: 2 } as const;
  const slideFazendas = (
    <div className="grid h-full grid-cols-3 grid-rows-2 gap-5">
      {FAZENDAS.map((fz) => {
        const r = porFaz.get(fz.codigo) ?? { online: 0, hoje: 0, offline: 0, total: 0 };
        const lista = maq.filter((m) => m.fazenda === fz.codigo).sort((a, b) => ordemEstado[estadoMaquina(a.lidoEm, agora)] - ordemEstado[estadoMaquina(b.lidoEm, agora)] || Number(trabSerial.has(b.serial)) - Number(trabSerial.has(a.serial)) || a.maquina.localeCompare(b.maquina));
        const visiveis = lista.filter((m) => estadoMaquina(m.lidoEm, agora) !== "offline");
        const mostrar = visiveis.slice(0, 16);
        return (
          <Cartao key={fz.codigo} className="flex min-h-0 flex-col !p-5">
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-3 text-[32px] font-extrabold"><span className="size-4 rounded-full" style={{ background: r.online ? COR_ESTADO.online : r.hoje ? COR_ESTADO.hoje : COR_ESTADO.offline, boxShadow: r.online ? `0 0 14px ${COR_ESTADO.online}` : undefined }} />{fz.nome}</div>
                <div className="mt-0.5 text-[20px] opacity-70">{r.total} máquinas acompanhadas</div>
              </div>
              <div className="text-right"><div className="text-[58px] font-extrabold leading-none tabular-nums" style={{ color: r.online ? COR_ESTADO.online : "#F1F0E7" }}>{r.online}</div><div className="text-[18px] opacity-70">online agora</div></div>
            </div>
            <div className="mt-3 flex gap-4 text-[20px]"><span style={{ color: COR_ESTADO.hoje }}>● {r.hoje} vistas hoje</span><span style={{ color: "#B9B9AD" }}>● {r.offline} offline</span></div>
            <div className="mt-3 flex flex-wrap content-start gap-2 overflow-hidden">
              {mostrar.map((m: MaquinaStatus) => {
                const e = estadoMaquina(m.lidoEm, agora), tr = trabSerial.has(m.serial);
                return (
                  <span key={m.serial} className="flex items-center gap-2 rounded-full px-3.5 py-1 text-[19px] font-semibold" style={{ background: "rgba(255,255,255,0.09)", outline: tr ? `2px solid ${VERDE}` : undefined }}>
                    <i className="size-3 rounded-full" style={{ background: COR_ESTADO[e] }} />{m.maquina}
                  </span>
                );
              })}
              {visiveis.length > mostrar.length && <span className="px-2 py-1 text-[19px] opacity-70">+{visiveis.length - mostrar.length}</span>}
              {!visiveis.length && <span className="py-1 text-[20px] opacity-60">Nenhuma máquina com leitura nas últimas 24 h</span>}
            </div>
          </Cartao>
        );
      })}
    </div>
  );


  const pctF = (v: number | null | undefined) => (v == null ? "—" : `${fmt(v)}%`);
  const usoGeral = fr.geral ? pctUso(fr.geral) : null;
  const ociosoGeral = fr.geral ? pctOcioso(fr.geral) : null;
  const colhTot = fr.colhGeral ? totalColheita(fr.colhGeral) : 0;
  const colhP = (v: number) => (colhTot > 0 ? (100 * v) / colhTot : null);
  const ESTADOS_COLH: [string, string, keyof NonNullable<typeof fr.colhGeral>][] = [["Colhendo", "#4FB233", "colhendo"], ["Manobra", "#E1B75A", "manobra"], ["Deslocamento", "#7A7A7A", "deslocamento"], ["Parada em descarga", "#EE8A2E", "descarga"], ["Ocioso", "#C23B22", "ocioso"]];
  const slideEficiencia = (
    <div className="grid h-full grid-rows-[auto_1fr] gap-6">
      <div className="grid grid-cols-4 gap-6">
        <Grande titulo={`Utilização da frota · 7 dias`} valor={<>{pctF(usoGeral)}</>} sub={`meta ${META_UTILIZACAO}% do tempo ligado trabalhando`} cor={usoGeral == null ? undefined : usoGeral >= META_UTILIZACAO ? COR_ESTADO.online : OURO} />
        <Grande titulo="Tempo ocioso (ligada parada)" valor={pctF(ociosoGeral)} sub={fr.geral ? `${fmt(fr.geral.ociosoL)} l de diesel · ${hhmm(fr.geral.ocioso)}` : undefined} cor={ociosoGeral != null && ociosoGeral > 100 - META_UTILIZACAO - 5 ? "#F2A65A" : undefined} />
        <Grande titulo="Colheitadeiras colhendo" valor={pctF(colhP(fr.colhGeral?.colhendo ?? 0))} sub={fr.colhGeral ? `${fr.colhGeral.maquinas} máquinas · ${hhmm(colhTot)} ligadas` : "sem dados no período"} cor={VERDE} />
        <Grande titulo="Parada em descarga" valor={pctF(colhP(fr.colhGeral?.descarga ?? 0))} sub="espera de caminhão ou descarga" cor="#F2A65A" />
      </div>
      <div className="grid min-h-0 grid-cols-2 gap-6">
        <Cartao titulo="Utilização · fazendas e tipos de máquina" className="min-h-0">
          <div className="space-y-3.5">
            {FAZENDAS.map((fz) => {
              const x = fr.porFazenda.get(fz.codigo);
              return (
                <div key={fz.codigo} className="flex items-center gap-4 text-[24px]">
                  <span className="w-40 font-bold">{fz.nome}</span>
                  <div className="flex-1"><BarraPartes partes={x ? [[x.trabalhando, COR_JD.trabalho], [x.transporte, COR_JD.transporte], [x.ocioso, COR_JD.ocioso]] : []} meta={META_UTILIZACAO} /></div>
                  <span className="w-20 text-right font-extrabold tabular-nums">{x ? pctF(pctUso(x)) : "—"}</span>
                </div>
              );
            })}
          </div>
          <div className="my-4 h-px bg-white/15" />
          <div className="space-y-2.5">
            {fr.porTipo.slice(0, 5).map((x) => (
              <div key={x.chave} className="flex items-center gap-4 text-[21px]">
                <span className="w-52 truncate font-semibold opacity-90">{x.nome}</span>
                <div className="flex-1"><BarraPartes alt={16} partes={[[x.trabalhando, COR_JD.trabalho], [x.transporte, COR_JD.transporte], [x.ocioso, COR_JD.ocioso]]} meta={META_UTILIZACAO} /></div>
                <span className="w-20 text-right font-bold tabular-nums">{pctF(pctUso(x))}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-6 text-[19px] opacity-80"><span><i className="mr-2 inline-block size-3 rounded-sm" style={{ background: COR_JD.trabalho }} />Trabalhando</span><span><i className="mr-2 inline-block size-3 rounded-sm" style={{ background: COR_JD.transporte }} />Transporte</span><span><i className="mr-2 inline-block size-3 rounded-sm" style={{ background: COR_JD.ocioso }} />Ocioso</span><span>| meta {META_UTILIZACAO}%</span></div>
        </Cartao>
        <div className="grid min-h-0 grid-rows-[auto_1fr] gap-6">
          <Cartao titulo="Colheitadeiras por estado · 7 dias">
            {fr.colhGeral && colhTot > 0 ? (
              <>
                <BarraPartes alt={34} partes={ESTADOS_COLH.map(([, c, k]) => [fr.colhGeral![k] as number, c])} />
                <div className="mt-4 grid grid-cols-5 gap-3 text-center">
                  {ESTADOS_COLH.map(([n, c, k]) => <div key={n}><div className="text-[34px] font-extrabold tabular-nums" style={{ color: c }}>{pctF(colhP(fr.colhGeral![k] as number))}</div><div className="text-[17px] leading-tight opacity-75">{n}</div></div>)}
                </div>
              </>
            ) : <p className="text-[24px] opacity-60">{fr.carregando ? "Carregando…" : "Sem dados de colheitadeira no período."}</p>}
          </Cartao>
          <Cartao titulo="Máquinas mais ociosas · 7 dias" className="min-h-0">
            {fr.ociosas.length === 0 && <p className="text-[24px] opacity-60">{fr.carregando ? "Carregando…" : "Sem dados de utilização no período."}</p>}
            <table className="w-full text-[22px]"><tbody>
              {fr.ociosas.slice(0, 4).map((m) => (
                <tr key={m.principalId} className="border-t first:border-0" style={{ borderColor: "rgba(255,255,255,0.1)" }}>
                  <td className="py-2 font-bold">{m.maquina}</td><td className="text-[18px] opacity-70">{nomeFaz(m.fazenda)}</td>
                  <td className="text-right font-extrabold tabular-nums" style={{ color: "#F2A65A" }}>{fmt(m.ociosoPct)}%</td><td className="w-44 text-right text-[18px] opacity-75">{hhmm(m.ociosoS)} · {fmt(m.ociosoL)} l</td>
                </tr>
              ))}
            </tbody></table>
          </Cartao>
        </div>
      </div>
    </div>
  );

  const slideDisponibilidade = (
    <div className="grid h-full grid-rows-[auto_1fr] gap-6">
      <div className="grid grid-cols-4 gap-6">
        <Grande titulo="Online agora" valor={fr.erroStatus ? "—" : <>{fr.disp.online}<span className="ml-2 text-[34px] font-bold opacity-70">/ {fr.disp.total}</span></>} sub="leitura nas últimas 3 h" cor={COR_ESTADO.online} />
        <Grande titulo="Vistas nas últimas 24 h" valor={fr.erroStatus ? "—" : fr.disp.online + fr.disp.hoje} sub={`${fr.disp.offline} offline`} cor={OURO} />
        <Grande titulo="Frota em risco" valor={fr.risco.length} sub="alerta grave (7 dias) ou médio que se repete" cor={fr.risco.length ? VERMELHO : undefined} />
        <Grande titulo="Sem sinal há 7+ dias" valor={fr.erroStatus ? "—" : fr.sem7.length} sub="sem leitura entre 7 e 30 dias" cor={fr.sem7.length ? "#F2A65A" : undefined} />
      </div>
      <div className="grid min-h-0 grid-cols-[1fr_1.15fr] gap-6">
        <Cartao titulo="Disponibilidade por fazenda" className="min-h-0">
          <table className="w-full text-[24px]">
            <thead><tr className="text-[18px] uppercase opacity-60"><th className="pb-2 text-left font-semibold">Fazenda</th><th className="pb-2 text-left font-semibold" style={{ width: "34%" }}>Situação</th><th className="pb-2 font-semibold">Online</th><th className="pb-2 font-semibold">Em risco</th><th className="pb-2 font-semibold">Sem sinal</th></tr></thead>
            <tbody>
              {FAZENDAS.map((fz) => {
                const r = porFaz.get(fz.codigo) ?? { online: 0, hoje: 0, offline: 0, total: 0 };
                const risco = fr.risco.filter((x) => x.fazenda === fz.codigo).length;
                const sem = fr.sem7.filter((x) => x.fazenda === fz.codigo).length;
                return (
                  <tr key={fz.codigo} className="border-t" style={{ borderColor: "rgba(255,255,255,0.1)" }}>
                    <td className="py-3.5 font-bold">{fz.nome}</td>
                    <td><BarraPartes alt={18} partes={[[r.online, COR_ESTADO.online], [r.hoje, COR_ESTADO.hoje], [r.offline, COR_ESTADO.offline]]} /></td>
                    <td className="text-center font-extrabold tabular-nums">{r.online}<span className="text-[18px] opacity-60">/{r.total}</span></td>
                    <td className="text-center font-bold tabular-nums" style={{ color: risco ? VERMELHO : undefined }}>{risco}</td>
                    <td className="text-center tabular-nums" style={{ color: sem ? "#F2A65A" : undefined }}>{sem}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Cartao>
        <Cartao titulo="Frota em risco de parar" className="min-h-0" style={{ borderColor: fr.risco.length ? VERMELHO : undefined }}>
          {fr.risco.length === 0 && <p className="text-[26px] opacity-70">{grupos.isLoading ? "Carregando…" : "Nenhuma máquina em risco no momento."}</p>}
          <ul className="space-y-3">
            {fr.risco.slice(0, 6).map((r) => (
              <li key={r.principalId} className="flex items-center gap-4 rounded-2xl px-5 py-3" style={{ background: "rgba(255,255,255,0.06)", borderLeft: `8px solid ${r.graves ? CAT.GRAVE.cor : CAT.MEDIO.cor}` }}>
                <div className="min-w-0 flex-1"><div className="truncate text-[25px] font-bold">{r.maquina} <span className="text-[19px] font-medium opacity-70">· {nomeFaz(r.fazenda)}</span></div><div className="truncate text-[20px] opacity-80">{r.falha}</div></div>
                <div className="shrink-0 text-right text-[19px] font-semibold">{r.ativo && <div style={{ color: VERMELHO }}>● ativo agora</div>}{r.persistente && <div className="opacity-80">persistente</div>}{!r.ativo && !r.persistente && <div className="opacity-70">{haQuanto(r.ultimo)}</div>}</div>
              </li>
            ))}
          </ul>
          {fr.risco.length > 6 && <p className="mt-3 text-[20px] opacity-70">+ {fr.risco.length - 6} máquinas</p>}
        </Cartao>
      </div>
    </div>
  );

  const dmPrazo = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  // ---- pulverização seletiva: cartões por fazenda ----
  const selRows = sel.data ?? [];
  const selTotal = useMemo(() => resumir(selRows), [selRows]);
  const selSist = useMemo(() => Object.fromEntries(LISTA_SISTEMAS.map((s) => [s, resumir(selRows.filter((r) => r.sistema === s))])) as Record<Sistema, ResumoSeletiva>, [selRows]);
  const selFaz = useMemo(() => FAZENDAS.map((fz) => {
    const rs = selRows.filter((r) => r.fazenda === fz.codigo);
    const ult = [...rs].sort((a, b) => b.dia.localeCompare(a.dia) || b.ha - a.ha).slice(0, 3);
    return { fz, r: resumir(rs), sf: resumir(rs.filter((r) => r.sistema === "SAVEFARM")), ss: resumir(rs.filter((r) => r.sistema === "SEA_SPRAY")), ult };
  }), [selRows]);
  const pctS = (v: number | null) => (v == null ? "—" : `${fmt(v, 0)}%`);
  const corEc = (v: number | null) => (v == null ? undefined : v >= 50 ? VERDE : OURO);
  const slideSeletiva = (
    <div className="grid h-full grid-rows-[auto_1fr] gap-6">
      <div className="grid grid-cols-4 gap-6">
        <div className="rounded-[22px] px-7 py-3" style={{ background: "rgba(255,255,255,0.065)", border: "1px solid rgba(255,255,255,0.09)" }}>
          <div className="text-[21px] font-semibold opacity-75">Hectares aplicados</div>
          <div className="text-[58px] font-extrabold leading-none tabular-nums">{fmt(selTotal.ha)}</div>
          <div className="mt-1 text-[19px] opacity-70">{selTotal.maquinas} máquinas · desde 01/09</div>
        </div>
        <div className="rounded-[22px] px-7 py-3" style={{ background: "rgba(255,255,255,0.065)", border: "1px solid rgba(255,255,255,0.09)" }}>
          <div className="text-[21px] font-semibold opacity-75">Economia média</div>
          <div className="text-[58px] font-extrabold leading-none tabular-nums" style={{ color: VERDE }}>{pctS(selTotal.economiaPct)}</div>
          <div className="mt-1 text-[19px] opacity-70">de calda sobre o previsto</div>
        </div>
        <div className="rounded-[22px] px-7 py-3" style={{ background: "rgba(255,255,255,0.065)", border: "1px solid rgba(255,255,255,0.09)" }}>
          <div className="text-[21px] font-semibold opacity-75">Calda economizada</div>
          <div className="text-[58px] font-extrabold leading-none tabular-nums" style={{ color: OURO }}>{fmt(selTotal.litrosEconomizados / 1e6, 2)} <span className="text-[30px]">mi L</span></div>
          <div className="mt-1 text-[19px] opacity-70">{fmt(selTotal.litrosUsados / 1e6, 2)} mi L usados de {fmt(selTotal.litrosPrevistos / 1e6, 2)} mi L</div>
        </div>
        <div className="rounded-[22px] px-7 py-3" style={{ background: "rgba(255,255,255,0.065)", border: "1px solid rgba(255,255,255,0.09)" }}>
          <div className="text-[21px] font-semibold opacity-75">Por sistema</div>
          <div className="mt-1 space-y-1 whitespace-nowrap text-[21px]">
            {LISTA_SISTEMAS.map((s) => (
              <div key={s} className="flex items-baseline justify-between gap-3">
                <span className="flex items-center gap-2 font-bold"><i className="inline-block size-3.5 rounded-sm" style={{ background: SISTEMAS[s].cor }} />{SISTEMAS[s].nome}</span>
                <span className="tabular-nums opacity-85">{fmt(selSist[s].ha)} ha · <b style={{ color: corEc(selSist[s].economiaPct) }}>{pctS(selSist[s].economiaPct)}</b></span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="grid min-h-0 grid-cols-3 grid-rows-2 gap-6">
        {selFaz.map(({ fz, r, sf, ss, ult }) => (
          <Cartao key={fz.codigo} className="flex min-h-0 flex-col !p-4">
            <div className="flex items-baseline justify-between">
              <h3 className="text-[28px] font-extrabold uppercase tracking-wide">{fz.nome}</h3>
              <span className="text-[18px] opacity-60">{r.ha > 0 ? `${r.maquinas} máq. · ${r.dias} dias` : "sem aplicação"}</span>
            </div>
            {r.ha === 0 ? <p className="mt-6 text-[22px] opacity-55">Nenhuma aplicação seletiva no período.</p> : (
              <>
                <div className="mt-1 grid grid-cols-2 gap-4">
                  <div><div className="text-[44px] font-extrabold leading-none tabular-nums">{fmt(r.ha)}</div><div className="text-[18px] opacity-70">ha aplicados</div></div>
                  <div><div className="text-[44px] font-extrabold leading-none tabular-nums" style={{ color: corEc(r.economiaPct) }}>{pctS(r.economiaPct)}</div><div className="text-[18px] opacity-70">economia média</div></div>
                </div>
                <div className="mt-1 text-[17px] opacity-65">
                  {sf.ha > 0 && <span>SaveFarm {fmt(sf.ha)} ha · {pctS(sf.economiaPct)}</span>}{sf.ha > 0 && ss.ha > 0 && "   |   "}{ss.ha > 0 && <span>See &amp; Spray {fmt(ss.ha)} ha · {pctS(ss.economiaPct)}</span>}
                </div>
                <div className="mt-2 border-t pt-1.5 text-[16px] font-bold uppercase tracking-wide opacity-60" style={{ borderColor: "rgba(255,255,255,0.12)" }}>Últimas aplicações</div>
                <div className="mt-0.5 space-y-0 text-[18px]">
                  {ult.map((u, i) => {
                    const e = resumir([u]).economiaPct;
                    return (
                      <div key={i} className="flex items-baseline justify-between gap-2">
                        <span className="truncate"><b className="tabular-nums">{dm(u.dia)}</b> · {u.talhao ? `${u.talhao} · ` : ""}{u.maquina.split(" - ")[0]} · <i className="not-italic" style={{ color: SISTEMAS[u.sistema].cor }}>{u.sistema === "SAVEFARM" ? "SaveFarm" : "S&S"}</i></span>
                        <span className="shrink-0 tabular-nums">{fmt(u.ha)} ha · <b style={{ color: corEc(e) }}>{pctS(e)}</b></span>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </Cartao>
        ))}
      </div>
    </div>
  );

  const slideMetas = (
    <div className="grid h-full grid-cols-[1.05fr_1fr] gap-6">
      <Cartao titulo="Prazos de plantio" className="flex min-h-0 flex-col">
        <div className="flex flex-1 flex-col justify-around gap-3">
          {prazos.length === 0 && <p className="text-[24px] opacity-60">Sem plantio planejado na safra {f.safra}.</p>}
          {prazos.map((a) => {
            const r = ROTULO_PRAZO[a.status];
            const feito = a.status === "concluido" || a.status === "concluido-atrasado";
            return (
              <div key={a.cultura}>
                <div className="flex items-baseline justify-between">
                  <div className="text-[34px] font-extrabold">{a.nome} <span className="text-[22px] font-semibold opacity-70">· prazo {dmPrazo(a.prazo)}</span></div>
                  <span className="rounded-full px-4 py-1 text-[20px] font-bold" style={{ background: `${r.cor}33`, color: r.cor }}>{r.texto}</span>
                </div>
                <div className="my-2"><Barra pct={a.pct} cor={r.cor} alt={18} /></div>
                <div className="flex justify-between text-[21px] opacity-85">
                  <span><b className="tabular-nums">{fmt(a.realizado, 0)}</b> de {fmt(a.meta, 0)} ha · {fmt(a.pct)}%</span>
                  {a.diasRestantes < 0 || feito
                    ? <span style={{ color: feito ? undefined : VERMELHO }}>{fmt(a.pctAtePrazo)}% plantado até {dmPrazo(a.prazo)}{a.restante > 0.5 ? ` · faltam ${fmt(a.restante, 0)} ha` : a.haAposPrazo > 0.5 ? ` · ${fmt(a.haAposPrazo, 0)} ha após o prazo` : ""}</span>
                    : <span>faltam {fmt(a.restante, 0)} ha · {a.diasRestantes} dias{a.haPorDiaNecessario ? ` · precisa de ${fmt(a.haPorDiaNecessario, 0)} ha/dia` : ""}{a.ritmoAtual ? ` (ritmo ${fmt(a.ritmoAtual, 0)})` : ""}</span>}
                </div>
              </div>
            );
          })}
        </div>
      </Cartao>
      <Cartao titulo={`Máquinas abaixo de ${META_UTILIZACAO}% de utilização · 7 dias`} className="flex min-h-0 flex-col">
        <div className="mb-3 flex items-baseline gap-4"><span className="text-[64px] font-extrabold leading-none tabular-nums" style={{ color: fr.meta.lista.length ? "#F2A65A" : VERDE }}>{fr.meta.lista.length}</span><span className="text-[22px] opacity-75">de {fr.meta.avaliadas} máquinas avaliadas (4 h+ ligadas)</span></div>
        {fr.meta.lista.length === 0 && <p className="text-[24px] opacity-60">{fr.carregando ? "Carregando…" : "Todas as máquinas avaliadas estão na meta."}</p>}
        <table className="w-full text-[22px]"><tbody>
          {fr.meta.lista.slice(0, 9).map((m) => (
            <tr key={m.principalId} className="border-t first:border-0" style={{ borderColor: "rgba(255,255,255,0.1)" }}>
              <td className="py-2 font-bold">{m.maquina}</td><td className="text-[18px] opacity-70">{nomeFaz(m.fazenda)}</td>
              <td className="w-44 text-[18px] opacity-70">{m.tipo}</td>
              <td className="text-right font-extrabold tabular-nums" style={{ color: m.usoPct < META_UTILIZACAO - 20 ? VERMELHO : "#F2A65A" }}>{fmt(m.usoPct, 0)}%</td>
              <td className="w-32 text-right text-[18px] opacity-75">faltou {hhmm(m.faltaS)}</td>
            </tr>
          ))}
        </tbody></table>
      </Cartao>
    </div>
  );

  const COR_FAZ: Record<string, string> = { AL: "#A0C64B", CR: "#E1B75A", MJ: "#5DB534", SM: "#F2A65A", UI: "#6FB7C9", VS: "#C9A0DC" };
  const MES = ["", "janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const dmv = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "—");
  const corteAno = `${2000 + Number(f.safra.slice(3, 5))}-01-20`;
  const slideColheita = (
    <div className="grid h-full grid-cols-[1.7fr_1fr] gap-6">
      <Cartao titulo="Hectares previstos por semana de colheita" className="flex min-h-0 flex-col">
        {!colh ? <p className="text-[24px] opacity-60">Carregando previsão…</p> : (
          <>
            <BarChart width={1080} height={640} data={colh.semanas.map((w) => ({ rotulo: w.rotulo, ...Object.fromEntries(FAZENDAS.map((fz) => [fz.codigo, Math.round(w.porFazenda[fz.codigo] ?? 0)])) }))} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.12)" vertical={false} />
              <XAxis dataKey="rotulo" tick={{ fill: "#F1F0E7", fontSize: 19 }} stroke="rgba(255,255,255,0.3)" />
              <YAxis tick={{ fill: "#F1F0E7", fontSize: 20 }} stroke="rgba(255,255,255,0.3)" width={80} />
              <ReferenceLine y={capacidadeDiaria() * 7} stroke={VERMELHO} strokeDasharray="8 6" strokeWidth={2} />
              {FAZENDAS.map((fz) => <Bar key={fz.codigo} dataKey={fz.codigo} name={fz.nome} stackId="c" fill={COR_FAZ[fz.codigo]} isAnimationActive={false} />)}
            </BarChart>
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[20px] opacity-85">{FAZENDAS.map((fz) => <span key={fz.codigo} className="flex items-center gap-2"><i className="inline-block size-3.5 rounded-sm" style={{ background: COR_FAZ[fz.codigo] }} />{fz.nome}</span>)}<span style={{ color: VERMELHO }}>- - capacidade da frota na semana ({fmt(capacidadeDiaria() * 7)} ha)</span></div>
          </>
        )}
      </Cartao>
      <div className="grid min-h-0 grid-rows-[auto_1fr] gap-6">
        <div className="grid grid-cols-2 gap-6">
          <Grande titulo="Início previsto" valor={dmv(colh?.inicio ?? null)} sub={`fim ${dmv(colh?.fim ?? null)}`} cor={VERDE} />
          <Grande titulo={`Colhido até ${dmv(corteAno)}`} valor={colh ? `${fmt((100 * haAte(colh, corteAno)) / Math.max(1, colh.totalHa))}%` : "—"} sub={colh ? `${fmt(haAte(colh, corteAno))} de ${fmt(colh.totalHa)} ha` : undefined} cor={OURO} />
        </div>
        <Cartao titulo="Previsão por mês e por fazenda" className="min-h-0">
          {colh && (
            <>
              <div className="mb-3 flex gap-6">{colh.porMes.map((m) => <div key={m.mes}><div className="text-[40px] font-extrabold leading-none tabular-nums">{fmt(m.ha)}</div><div className="text-[19px] opacity-75">ha em {MES[Number(m.mes.slice(5, 7))]}</div></div>)}</div>
              <table className="w-full text-[21px]"><tbody>
                {FAZENDAS.map((fz) => {
                  const ts = colh.talhoes.filter((t) => t.fazenda === fz.codigo); if (!ts.length) return null;
                  const ds = ts.map((t) => t.data).sort(); const ha = ts.reduce((s, t) => s + t.ha, 0);
                  const picoW = colh.semanas.reduce((m, w) => Math.max(m, w.porFazenda[fz.codigo] ?? 0), 0);
                  const dias = picoW / ((COLHEITADEIRAS[fz.codigo] ?? 1) * HA_DIA_MAQUINA);
                  return (
                    <tr key={fz.codigo} className="border-t first:border-0" style={{ borderColor: "rgba(255,255,255,0.1)" }}>
                      <td className="py-2 font-bold"><i className="mr-2 inline-block size-3 rounded-sm" style={{ background: COR_FAZ[fz.codigo] }} />{fz.nome}</td>
                      <td className="text-right tabular-nums">{fmt(ha)} ha</td>
                      <td className="w-36 text-right text-[19px] opacity-80">{dmv(ds[0] ?? null)} a {dmv(ds[ds.length - 1] ?? null)}</td>
                      <td className="w-40 text-right text-[18px] font-bold tabular-nums" style={{ color: dias > 7 ? VERMELHO : undefined }}>pico {fmt(dias, 1)} d/sem</td>
                    </tr>
                  );
                })}
              </tbody></table>
            </>
          )}
        </Cartao>
      </div>
    </div>
  );

  const slideAlertas = (
    <div className="grid h-full grid-cols-[1fr_1.1fr] gap-6">
      <Cartao titulo="Alertas por fazenda · últimos 7 dias">
        <table className="w-full text-[24px]">
          <thead><tr className="text-[19px] uppercase opacity-60"><th className="pb-2 text-left font-semibold">Fazenda</th><th className="pb-2 font-semibold">Graves</th><th className="pb-2 font-semibold">Médios</th><th className="pb-2 font-semibold">Ativos</th><th className="pb-2 font-semibold">Persist.</th></tr></thead>
          <tbody>
            {[...FAZENDAS.map((x) => x.codigo), ""].map((c) => {
              const x = alertas.porF.get(c); if (!x && c === "") return null;
              return (
                <tr key={c || "sem"} className="border-t" style={{ borderColor: "rgba(255,255,255,0.1)" }}>
                  <td className="py-3 text-left font-bold">{nomeFaz(c)}</td>
                  <td className="text-center font-extrabold tabular-nums" style={{ color: x?.GRAVE ? VERMELHO : "#F1F0E7" }}>{x?.GRAVE ?? 0}</td>
                  <td className="text-center tabular-nums" style={{ color: x?.MEDIO ? "#F2A65A" : undefined }}>{x?.MEDIO ?? 0}</td>
                  <td className="text-center tabular-nums">{x?.ativos ?? 0}</td>
                  <td className="text-center tabular-nums">{x?.pers ?? 0}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Cartao>
      <Cartao titulo="Últimos alertas graves" style={{ borderColor: graves24 ? VERMELHO : undefined }}>
        {gravesLista.length === 0 && <p className="text-[26px] opacity-70">{graves.isLoading ? "Carregando…" : "Nenhum alerta grave nos últimos 30 dias."}</p>}
        <ul className="space-y-3">
          {gravesLista.slice(0, 7).map((a) => {
            const novo = agora - new Date(a.inicio).getTime() <= 86400000;
            return (
              <li key={a.alertaId} className="flex items-center gap-4 rounded-2xl px-5 py-3" style={{ background: novo ? "rgba(255,122,92,0.16)" : "rgba(255,255,255,0.06)", borderLeft: `8px solid ${CAT.GRAVE.cor}` }}>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[26px] font-bold">{tituloPt(a.descricao).texto}</div>
                  <div className="text-[21px] opacity-75">{a.maquina} · {nomeFaz(a.fazenda)}</div>
                </div>
                <div className="shrink-0 text-right text-[21px] font-semibold" style={{ color: novo ? VERMELHO : undefined }}>{haQuanto(a.inicio)}</div>
              </li>
            );
          })}
        </ul>
      </Cartao>
    </div>
  );

  const slideAndamento = (
    <div className="grid h-full grid-cols-2 gap-6 overflow-hidden">
      {camadas.slice(0, 4).map((c) => (
        <Cartao key={c.nome} titulo={c.nome} className="min-h-0">
          <div className="mb-4 flex items-end justify-between"><div className="text-[64px] font-extrabold leading-none" style={{ color: VERDE }}>{fmt((100 * c.real) / c.meta)}%</div><div className="text-[24px] opacity-75">{fmt(c.real)} de {fmt(c.meta)} ha</div></div>
          <Barra pct={(100 * c.real) / c.meta} alt={20} />
          <div className="mt-5 grid grid-cols-2 gap-x-8 gap-y-2">
            {[...c.faz.entries()].sort().map(([fz, v]) => (
              <div key={fz} className="flex items-center gap-3 text-[21px]"><span className="w-36 truncate font-semibold">{nomeFaz(fz)}</span><div className="flex-1"><Barra pct={v.meta > 0 ? (100 * v.real) / v.meta : 0} cor={OURO} alt={11} /></div><span className="w-14 text-right tabular-nums">{v.meta > 0 ? fmt((100 * v.real) / v.meta) : "—"}%</span></div>
            ))}
          </div>
        </Cartao>
      ))}
    </div>
  );

  const porFazDia = useMemo(() => { const m = new Map<string, number>(); doDia.forEach((d) => m.set(d.fazenda, (m.get(d.fazenda) ?? 0) + d.ha)); return m; }, [doDia]);
  const topMaq = useMemo(() => {
    const m = new Map<string, { ha: number; h: number; faz: string; ativ: string }>();
    doDia.forEach((d) => { const x = m.get(d.maquina) ?? { ha: 0, h: 0, faz: d.fazenda, ativ: d.atividade }; x.ha += d.ha; x.h += d.horas; m.set(d.maquina, x); });
    return [...m.entries()].sort((a, b) => b[1].ha - a[1].ha).slice(0, 10);
  }, [doDia]);
  const maxFaz = Math.max(1, ...porFazDia.values());
  const slideProducao = (
    <div className="grid h-full grid-cols-2 gap-6">
      <Cartao titulo={`Área por fazenda · ${rotuloDia}`}>
        <div className="space-y-7">
          {FAZENDAS.map((fz) => (
            <div key={fz.codigo} className="flex items-center gap-4 text-[30px]"><span className="w-44 font-bold">{fz.nome}</span><div className="flex-1"><Barra pct={(100 * (porFazDia.get(fz.codigo) ?? 0)) / maxFaz} alt={24} /></div><span className="w-40 text-right font-extrabold tabular-nums">{fmt(porFazDia.get(fz.codigo) ?? 0)} ha</span></div>
          ))}
        </div>
      </Cartao>
      <Cartao titulo={`Máquinas que mais renderam · ${rotuloDia}`}>
        {topMaq.length === 0 && <p className="text-[26px] opacity-70">Sem operações registradas.</p>}
        <table className="w-full text-[24px]">
          <tbody>
            {topMaq.map(([nome, x], i) => (
              <tr key={nome} className="border-t first:border-0" style={{ borderColor: "rgba(255,255,255,0.1)" }}>
                <td className="w-10 py-3.5 text-[20px] opacity-60">{i + 1}</td><td className="font-bold">{nome}</td><td className="text-[20px] opacity-70">{nomeFaz(x.faz)} · {NOME[x.ativ] ?? x.ativ}</td>
                <td className="text-right font-extrabold tabular-nums">{fmt(x.ha)} ha</td><td className="w-36 text-right text-[20px] opacity-70">{x.h > 0 ? `${fmt(x.ha / x.h, 1)} ha/h` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Cartao>
    </div>
  );

  const slides = [slideResumo, slideFazendas, slideEficiencia, slideDisponibilidade, slideSeletiva, slideMetas, slideColheita, slideAlertas, slideAndamento, slideProducao];
  const relogio = new Date(agora).toLocaleTimeString("pt-BR", { timeZone: "America/Cuiaba" });
  const data = new Date(agora).toLocaleDateString("pt-BR", { timeZone: "America/Cuiaba", weekday: "long", day: "2-digit", month: "long" });

  const painel = (
    <div ref={raiz} className="fixed inset-0 z-[100] overflow-hidden text-[#F1F0E7]" style={{ background: "radial-gradient(ellipse at 20% 0%, #2A3E17 0%, #16210C 70%)" }} onDoubleClick={tela}>
      <div style={{ width: 1920, height: 1080, position: "absolute", left: "50%", top: "50%", transform: `translate(-50%,-50%) scale(${escala})`, fontFamily: "Gilroy, Montserrat, Poppins, Arial, sans-serif" }} className="flex flex-col px-14 py-9">
        {/* cabeçalho */}
        <header className="mb-6 flex items-center gap-8">
          <img src="/gms-logo-branca.png" alt="GMS Agronegócios" style={{ height: 64 }} />
          <div className="h-14 w-px bg-white/25" />
          <div className="flex-1">
            <div className="whitespace-nowrap text-[44px] font-extrabold uppercase leading-none tracking-wide">{TITULOS[idx] ?? SLIDES[idx]}</div>
            <div className="mt-1.5 text-[22px] opacity-70">Painel de operações · safra {f.safra}</div>
          </div>
          <div className="flex gap-4">
            {FAZENDAS.map((fz) => {
              const r = porFaz.get(fz.codigo);
              const cor = r?.online ? COR_ESTADO.online : r?.hoje ? COR_ESTADO.hoje : COR_ESTADO.offline;
              return <div key={fz.codigo} className="rounded-2xl px-4 py-2 text-center" style={{ background: "rgba(255,255,255,0.07)", minWidth: 96 }}><div className="flex items-center justify-center gap-2 text-[20px] font-bold"><i className="size-3 rounded-full" style={{ background: cor }} />{fz.codigo}</div><div className="text-[22px] font-extrabold tabular-nums" style={{ color: cor }}>{r?.online ?? 0}<span className="text-[16px] opacity-60">/{r?.total ?? 0}</span></div></div>;
            })}
          </div>
          <div className="text-right">
            <div className="text-[52px] font-extrabold leading-none tabular-nums">{relogio}</div>
            <div className="mt-1 text-[20px] opacity-70 first-letter:uppercase">{data}</div>
          </div>
        </header>

        <main className="min-h-0 flex-1">{slides[idx]}</main>

        {/* rodapé */}
        <footer className="mt-5 flex items-center gap-6">
          <div className="flex flex-1 gap-3">
            {SLIDES.map((nome, i) => (
              <button key={nome} onClick={() => ir(i)} className="flex-1 text-left">
                <div className="h-1.5 overflow-hidden rounded-full" style={{ background: "rgba(255,255,255,0.14)" }}><div className="h-full" style={{ width: i < idx ? "100%" : i === idx ? `${(100 * progresso) / (DURACAO_S * 4)}%` : "0%", background: VERDE }} /></div>
                <div className="mt-1.5 whitespace-nowrap text-[17px] font-semibold" style={{ opacity: i === idx ? 1 : 0.5 }}>{nome}</div>
              </button>
            ))}
          </div>
          <div className="flex shrink-0 items-center gap-5 whitespace-nowrap text-[18px] opacity-80">
            <span className="flex items-center gap-4"><i className="inline-block size-3 rounded-full" style={{ background: COR_ESTADO.online }} />online (3 h)<i className="inline-block size-3 rounded-full" style={{ background: COR_ESTADO.hoje }} />visto hoje<i className="inline-block size-3 rounded-full" style={{ background: COR_ESTADO.offline }} />offline</span>
            <span>Atualizado {atualizado ? new Date(atualizado).toLocaleTimeString("pt-BR", { timeZone: "America/Cuiaba", hour: "2-digit", minute: "2-digit" }) : "—"}</span>
          </div>
          <div className="no-print flex items-center gap-2">
            <button onClick={() => setPausa((p) => !p)} className="grid size-11 place-items-center rounded-xl bg-white/10 hover:bg-white/20" aria-label={pausa ? "Retomar" : "Pausar"}>{pausa ? <Play className="size-5" /> : <Pause className="size-5" />}</button>
            <button onClick={tela} className="grid size-11 place-items-center rounded-xl bg-white/10 hover:bg-white/20" aria-label="Tela cheia"><Maximize2 className="size-5" /></button>
            <button onClick={aoFechar} className="grid size-11 place-items-center rounded-xl bg-white/10 hover:bg-white/20" aria-label="Fechar painel"><X className="size-5" /></button>
          </div>
        </footer>
      </div>
    </div>
  );
  return typeof document === "undefined" ? null : createPortal(painel, document.body);
}
