import { useEffect, useMemo, useRef, useState, type ReactNode, type TouchEvent } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { ChevronLeft, ChevronRight, Maximize2, Pause, Play, X } from "lucide-react";
import { listGeoTalhoes } from "@/lib/adubacao";
import { LIMITE_GRAVES, haQuanto, useAlertasGraves } from "@/lib/alertas";
import { resumirGraves } from "@/lib/alertas-tv";
import { listAndamento } from "@/lib/andamento";
import { CULTURA, culturasDe, emEvidencia, usePainelColheita } from "@/lib/colheita-painel";
import { useFiltros } from "@/lib/filtros";
import { useFrota } from "@/lib/frota-uso";
import { operacoesDeHoje } from "@/lib/operacoes-hoje";
import { colheitaDaSemana, montarDecisoes, montarFrentes, prazoVivo, usoPorMaquina } from "@/lib/painel-tv";
import { medirPalco } from "@/lib/palco-tv";
import { usePrazosPlantio } from "@/lib/prazos";
import { useEstadoDado } from "@/lib/pulso";
import { useQuadroAcao } from "@/lib/quadro-acao";
import { monitoradas, useMaquinasStatus } from "@/lib/status-maquinas";
import { listTrabalhoDia } from "@/lib/trabalho";
import { listUtilizacao } from "@/lib/utilizacao";
import { OURO, VERDE, dm } from "./pecas-tv";
import { SlideAlertas } from "./slide-alertas";
import { SlideColheita } from "./slide-colheita";
import { SlideDecisoes } from "./slide-decisoes";
import { SlideMaquinas } from "./slide-maquinas";
import { FRENTES_POR_QUADRO, LegendaOperacoes, SlideOperacoes } from "./slide-operacoes";
import { SlideSemana, type FrotaColheita } from "./slide-semana";

const BOTAO_CEL = "grid size-11 place-items-center rounded-full bg-white/15 active:bg-white/30";

/**
 * Painel para TV (16:9, horizontal): poucos quadros, cada um para uma decisão de campo. Troca sozinho e se atualiza quando chega dado novo (src/lib/pulso.ts).
 * Só entra o que é de hoje, da semana ou dos próximos dias. O palco tem tamanho fixo de 1920×1080 e é escalado para caber na tela.
 */
const DURACAO_S = 25;
const SEM_BANCO = "Sem conexão com o banco. O painel tenta de novo sozinho.";

export function PainelTv({ aoFechar }: { aoFechar: () => void }) {
  const filtros = useFiltros();
  // o painel da TV sempre mostra a safra em andamento (01/09 a 31/08), seja qual for o filtro salvo no navegador
  const f = useMemo(() => { const h = new Date(); const a = h.getFullYear() % 100; const [x, y] = h.getMonth() >= 8 ? [a, a + 1] : [a - 1, a]; return { ...filtros, safra: `${String(x).padStart(2, "0")}/${String(y).padStart(2, "0")}` }; }, [filtros]);
  const codigos = useMemo(() => f.fazendas.map((x) => x.codigo), [f.fazendas]); // todas, ou só as de quem tem acesso limitado
  const [agora, setAgora] = useState(() => Date.now());
  const [idx, setIdx] = useState(0);
  const [pausa, setPausa] = useState(false);
  const [palco, setPalco] = useState(() => medirPalco(typeof window === "undefined" ? 1920 : window.innerWidth, typeof window === "undefined" ? 1080 : window.innerHeight));
  const [progresso, setProgresso] = useState(0);
  const raiz = useRef<HTMLDivElement>(null);

  // dados — as mesmas consultas das outras telas, todas se atualizam sozinhas
  const hojeS = format(new Date(agora), "yyyy-MM-dd"), ini7 = format(subDays(new Date(agora), 6), "yyyy-MM-dd"), ini8 = format(subDays(new Date(agora), 7), "yyyy-MM-dd");
  const and = useQuery({ queryKey: ["andamento", f.safra], queryFn: () => listAndamento(f.safra) });
  const trab = useQuery({ queryKey: ["trabalho-dia", ini8, hojeS], queryFn: () => listTrabalhoDia(ini8, hojeS) });
  const uti = useQuery({ queryKey: ["utilizacao", ini7, hojeS], queryFn: () => listUtilizacao(ini7, hojeS), retry: false });
  const geo = useQuery({ queryKey: ["geo-talhoes"], queryFn: listGeoTalhoes, staleTime: 3600_000, retry: 1 });
  const st = useMaquinasStatus();
  const pc = usePainelColheita(f.safra);
  const dado = useEstadoDado();
  const quadro = useQuadroAcao({ safra: f.safra, fazendas: codigos, agora });
  const fr = useFrota(agora);
  const gv = useAlertasGraves(LIMITE_GRAVES, 30);
  const minuto = Math.floor(agora / 60000);
  const graves = useMemo(() => resumirGraves(gv.data ?? [], minuto * 60000), [gv.data, minuto]);
  const prazosTodos = usePrazosPlantio(f.safra, and.data, hojeS);

  // iPhone: a faixa ao lado do recorte da câmera mostra o fundo da página, que precisa acompanhar o painel
  useEffect(() => {
    const el = [document.documentElement, document.body], antes = el.map((x) => x.style.backgroundColor);
    const meta = document.querySelector('meta[name="theme-color"]'), cor = meta?.getAttribute("content");
    el.forEach((x) => { x.style.backgroundColor = "#1C290F"; });
    meta?.setAttribute("content", "#1C290F");
    return () => { el.forEach((x, i) => { x.style.backgroundColor = antes[i]!; }); if (cor) meta?.setAttribute("content", cor); };
  }, []);

  // relógio e troca de slide
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (pausa) return;
    const t = setInterval(() => {
      setProgresso((p) => {
        if (p + 1 >= DURACAO_S * 4) { setIdx((i) => i + 1); return 0; }
        return p + 1;
      });
    }, 250);
    return () => clearInterval(t);
  }, [pausa]);
  const ir = (n: number) => { setIdx(n); setProgresso(0); };

  // escala do palco e teclas
  useEffect(() => {
    const ajustar = () => {
      const w = raiz.current?.clientWidth || window.innerWidth, h = raiz.current?.clientHeight || window.innerHeight;
      const novo = medirPalco(w, h);
      setPalco((p) => (p.larg === novo.larg && p.alt === novo.alt && p.girar === novo.girar ? p : novo));
    };
    ajustar(); window.addEventListener("resize", ajustar);
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") fechar();
      else if (e.key === "ArrowRight") ir(idx + 1);
      else if (e.key === "ArrowLeft") ir(idx - 1);
      else if (e.key === " ") { e.preventDefault(); setPausa((p) => !p); }
      else if (e.key.toLowerCase() === "f") tela();
    };
    window.addEventListener("keydown", tecla);
    return () => { window.removeEventListener("resize", ajustar); window.removeEventListener("keydown", tecla); };
  });
  // no celular: arrastar para o lado troca o slide (com o palco girado, o lado é o eixo vertical do aparelho)
  const toque = useRef<{ x: number; y: number } | null>(null);
  const aoTocar = (e: TouchEvent) => { toque.current = e.touches.length === 1 ? { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY } : null; };
  const aoSoltar = (e: TouchEvent) => {
    const t = toque.current, u = e.changedTouches[0]; toque.current = null;
    if (!t || !u || (window.visualViewport?.scale ?? 1) > 1.05) return;
    const dx = u.clientX - t.x, dy = u.clientY - t.y, ao = palco.girar ? dy : dx, outro = palco.girar ? dx : dy;
    if (Math.abs(ao) > 50 && Math.abs(ao) > 1.5 * Math.abs(outro)) ir(idx + (ao < 0 ? 1 : -1));
  };
  function fechar() {
    if (palco.celular && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    aoFechar();
  }
  function tela() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void raiz.current?.requestFullscreen?.().catch(() => undefined);
  }

  // ---- cálculos ----
  const linhas = useMemo(() => trab.data ?? [], [trab.data]), usos = useMemo(() => uti.data ?? [], [uti.data]);
  const dias = useMemo(() => [...new Set(linhas.filter((d) => d.ha > 0).map((d) => d.dia))].sort(), [linhas]);
  // de manhã, antes do primeiro dado do dia, o quadro mostra o último dia com operação
  const dia = dias.includes(hojeS) ? hojeS : dias[dias.length - 1] ?? hojeS;
  const rotulo = dia === hojeS ? "hoje" : dia === format(subDays(new Date(agora), 1), "yyyy-MM-dd") ? "ontem" : `em ${dm(dia)}`;
  const operacoes = useMemo(() => operacoesDeHoje(linhas, dia).filter((o) => o.ha > 0), [linhas, dia]);
  const frentes = useMemo(() => montarFrentes({ trabalho: linhas, dia, andamento: and.data ?? [], areas: geo.data ?? [], utilizacao: usos, risco: fr.risco }), [linhas, dia, and.data, geo.data, usos, fr.risco]);
  const semana = useMemo(() => colheitaDaSemana(and.data ?? [], codigos, hojeS), [and.data, codigos, hojeS]);
  const prazos = prazosTodos.filter(prazoVivo);
  const decisoes = montarDecisoes({ hoje: hojeS, frentes, quadro: quadro.linhas, semana, prazos, andamento: and.data ?? [], utilizacao: usos, dia, quando: haQuanto });
  const uso7 = useMemo(() => usoPorMaquina(usos), [usos]);
  const trabalhando = uti.data ? new Set(usos.filter((u) => u.dia === hojeS && u.trabalhandoS > 0).map((u) => u.principalId)).size : null;
  const plantadeiras = new Set(linhas.filter((d) => d.atividade === "PLANTIO" && d.ha >= 1 && d.dia >= format(subDays(new Date(agora), 3), "yyyy-MM-dd")).map((d) => d.maquina)).size;
  const frota = useMemo(() => {
    const m = new Map<string, FrotaColheita>();
    for (const x of monitoradas(st.data ?? [])) {
      if (x.tipoJd !== "Combine") continue;
      const r = m.get(x.fazenda) ?? { total: 0, comFalha: 0 };
      r.total++; if (fr.risco.some((k) => k.maquina === x.maquina && k.graves > 0)) r.comFalha++; m.set(x.fazenda, r);
    }
    return m;
  }, [st.data, fr.risco]);
  const dadosAte = dado.ate?.getTime() ?? 0;

  // colheita em andamento, ou começando em até 7 dias, ganha o seu quadro
  const cultColh = pc.data ? culturasDe(pc.data).find((c) => emEvidencia(pc.data!, c)) : undefined;
  const vazio = trab.error && !trab.data ? SEM_BANCO : trab.isLoading ? "Carregando…" : "Nenhuma operação registrada nos últimos 7 dias.";
  const paginas = Math.max(1, Math.ceil(frentes.length / FRENTES_POR_QUADRO));
  const slides: { nome: string; titulo: string; el: ReactNode; legenda?: ReactNode }[] = [
    ...Array.from({ length: paginas }, (_, i) => ({
      nome: paginas > 1 ? `Operações ${i + 1}` : "Operações", titulo: `Operações de ${dia === hojeS ? "hoje" : rotulo === "ontem" ? "ontem" : dm(dia)}${paginas > 1 ? ` · ${i + 1} de ${paginas}` : ""}`, legenda: <LegendaOperacoes />,
      el: <SlideOperacoes operacoes={operacoes} frentes={frentes.slice(i * FRENTES_POR_QUADRO, (i + 1) * FRENTES_POR_QUADRO)} geo={geo.data ?? []} rotulo={rotulo} vazio={vazio} />,
    })),
    { nome: "Decisões", titulo: "O que decidir agora", el: <SlideDecisoes lista={decisoes} carregando={and.isLoading || trab.isLoading} /> },
    ...(pc.data && cultColh ? [{ nome: "Colheita", titulo: `Colheita de ${(CULTURA[cultColh] ?? cultColh).toLowerCase()}`, el: <SlideColheita p={pc.data} cultura={cultColh} uso={uso7} /> }] : []),
    ...(semana.length || prazos.length ? [{ nome: "Próximos 7 dias", titulo: "Próximos 7 dias", el: <SlideSemana semana={semana} ate={format(subDays(new Date(agora), -7), "yyyy-MM-dd")} frota={frota} prazos={prazos} plantadeiras={plantadeiras} esperandoHa={quadro.linhas.reduce((s, l) => s + l.espera.ha, 0)} /> }] : []),
    { nome: "Máquinas", titulo: "Máquinas na semana", el: <SlideMaquinas fr={fr} trabalhando={trabalhando} /> },
    { nome: "Alertas", titulo: "Alertas vermelhos", el: <SlideAlertas r={graves} carregando={gv.isLoading} erro={!!gv.error && !gv.data} quando={haQuanto} /> },
  ];
  const pos = ((idx % slides.length) + slides.length) % slides.length, atual = slides[pos]!;
  const relogio = new Date(agora).toLocaleTimeString("pt-BR", { timeZone: "America/Cuiaba" });
  const data = new Date(agora).toLocaleDateString("pt-BR", { timeZone: "America/Cuiaba", weekday: "long", day: "2-digit", month: "long" });

  const painel = (
    <div ref={raiz} data-painel-tv className="fixed inset-0 z-[100] overflow-hidden text-[#F1F0E7]" style={{ background: "radial-gradient(ellipse at 20% 0%, #2A3E17 0%, #16210C 70%)" }} onDoubleClick={palco.celular ? undefined : tela} onTouchStart={palco.celular ? aoTocar : undefined} onTouchEnd={palco.celular ? aoSoltar : undefined}>
     <div style={{ position: "absolute", left: "50%", top: "50%", width: palco.larg, height: palco.alt, transform: `translate(-50%,-50%)${palco.girar ? " rotate(90deg)" : ""}`, touchAction: palco.celular ? "pinch-zoom" : undefined }}>
      <div style={{ width: 1920, height: 1080, position: "absolute", left: (palco.larg - palco.coluna) / 2, top: "50%", transform: `translate(-50%,-50%) scale(${palco.escala})`, fontFamily: "Gilroy, Montserrat, Poppins, Arial, sans-serif" }} className="flex flex-col px-14 py-9">
        {/* cabeçalho */}
        <header className="mb-6 flex items-center gap-8">
          <img src="/gms-logo-branca.png" alt="GMS Agronegócios" style={{ height: 64 }} />
          <div className="h-14 w-px bg-white/25" />
          <div className="flex-1">
            <div className="whitespace-nowrap text-[40px] font-extrabold uppercase leading-none tracking-wide">{atual.titulo}</div>
            <div className="mt-1.5 text-[22px] opacity-70">Painel de operações · safra {f.safra}</div>
          </div>
          <div className="text-right">
            <div className="text-[52px] font-extrabold leading-none tabular-nums">{relogio}</div>
            <div className="mt-1 whitespace-nowrap text-[19px] opacity-70 first-letter:uppercase">{data}</div>
          </div>
        </header>

        <main className="min-h-0 flex-1">{atual.el}</main>

        {/* rodapé */}
        <footer className="mt-5 flex items-center gap-6">
          <div className="flex flex-1 gap-3">
            {slides.map(({ nome }, i) => (
              <button key={nome} onClick={() => ir(i)} className="min-w-0 flex-1 text-left">
                <div className="h-1.5 overflow-hidden rounded-full" style={{ background: "rgba(255,255,255,0.14)" }}><div className="h-full" style={{ width: i < pos ? "100%" : i === pos ? `${(100 * progresso) / (DURACAO_S * 4)}%` : "0%", background: VERDE }} /></div>
                <div className="mt-1.5 truncate text-[16px] font-semibold" style={{ opacity: i === pos ? 1 : 0.5 }}>{nome}</div>
              </button>
            ))}
          </div>
          <div className="flex shrink-0 items-center gap-5 whitespace-nowrap text-[18px] opacity-80">
            {atual.legenda}
            <span style={dado.parado ? { color: OURO } : undefined}>Dados até <b>{dadosAte ? new Date(dadosAte).toLocaleString("pt-BR", { timeZone: "America/Cuiaba", ...(agora - dadosAte > 86400000 ? { day: "2-digit", month: "2-digit" } : {}), hour: "2-digit", minute: "2-digit" }) : "—"}</b></span>
          </div>
          {!palco.celular && <div className="no-print flex items-center gap-2">
            <button onClick={() => setPausa((p) => !p)} className="grid size-11 place-items-center rounded-xl bg-white/10 hover:bg-white/20" aria-label={pausa ? "Retomar" : "Pausar"}>{pausa ? <Play className="size-5" /> : <Pause className="size-5" />}</button>
            <button onClick={tela} className="grid size-11 place-items-center rounded-xl bg-white/10 hover:bg-white/20" aria-label="Tela cheia"><Maximize2 className="size-5" /></button>
            <button onClick={aoFechar} className="grid size-11 place-items-center rounded-xl bg-white/10 hover:bg-white/20" aria-label="Fechar painel"><X className="size-5" /></button>
          </div>}
        </footer>
      </div>
      {palco.celular && (
        <div className="absolute inset-y-0 right-0 flex flex-col items-center justify-between py-3" style={{ width: palco.coluna }}>
          <button onClick={fechar} className={BOTAO_CEL} aria-label="Fechar painel"><X className="size-5" /></button>
          <button onClick={() => setPausa((p) => !p)} className={BOTAO_CEL} aria-label={pausa ? "Retomar" : "Pausar"}>{pausa ? <Play className="size-5" /> : <Pause className="size-5" />}</button>
          <div className="flex flex-col gap-3">
            <button onClick={() => ir(idx - 1)} className={BOTAO_CEL} aria-label="Slide anterior"><ChevronLeft className="size-6" /></button>
            <button onClick={() => ir(idx + 1)} className={BOTAO_CEL} aria-label="Próximo slide"><ChevronRight className="size-6" /></button>
          </div>
        </div>
      )}
     </div>
    </div>
  );
  return typeof document === "undefined" ? null : createPortal(painel, document.body);
}
