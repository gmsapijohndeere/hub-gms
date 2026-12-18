import { useEffect, useMemo, useRef, useState } from "react";
import type { HoraOp } from "@/lib/horas-operacao";

const ROXO = "#53105F";
const DIA_MIN = 1440;
const MIN_ZOOM = 8; // menor janela visível, em minutos
const TZ = "America/Cuiaba";
const inicioDia = (dia: string) => Date.parse(`${dia}T00:00:00-04:00`);
const hojeCuiaba = () => new Date().toLocaleDateString("sv-SE", { timeZone: TZ });
const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(Math.floor(min % 60)).padStart(2, "0")}`;
const dur = (min: number) => { const m = Math.round(min), h = Math.floor(m / 60); return h > 0 ? `${h} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`; };
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

/**
 * Linha do tempo "Horas de Operação" (motor ligado) de um dia, uma linha por máquina — igual ao Operations Center.
 * Zoom: roda do mouse, pinça no celular ou botões; arraste para deslocar; toque/passe o mouse numa barra para ver o horário.
 */
export function LinhaTempoOperacao({ dados, dias, diaFixo }: { dados: HoraOp[]; dias: string[]; /** cartão de uma máquina/dia: sem seletor de dia nem rótulo da máquina */ diaFixo?: string }) {
  const [diaSel, setDia] = useState(dias[dias.length - 1] ?? hojeCuiaba());
  const dia = diaFixo ?? diaSel;
  const [vis, setVis] = useState<[number, number]>([0, DIA_MIN]);
  const [dica, setDica] = useState<{ x: number; y: number; txt: string } | null>(null);
  const [largura, setLargura] = useState(300);
  const areaRef = useRef<HTMLDivElement>(null);
  const ponteiros = useRef(new Map<number, { x: number; y: number }>());
  const gesto = useRef<{ v: [number, number]; x0: number; dist0: number } | null>(null);

  useEffect(() => { if (!diaFixo && !dias.includes(dia)) setDia(dias[dias.length - 1] ?? hojeCuiaba()); }, [dias, dia, diaFixo]);
  useEffect(() => { setVis([0, DIA_MIN]); }, [dia]);
  useEffect(() => {
    const el = areaRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setLargura(el.clientWidth || 300)); ro.observe(el); setLargura(el.clientWidth || 300);
    return () => ro.disconnect();
  }, []);

  const t0 = inicioDia(dia), t1 = t0 + DIA_MIN * 60000;
  const linhas = useMemo(() => {
    const m = new Map<string, { nome: string; ivs: [number, number][]; total: number }>();
    for (const d of dados) {
      if (d.fim <= t0 || d.inicio >= t1) continue;
      const a = (Math.max(d.inicio, t0) - t0) / 60000, b = (Math.min(d.fim, t1) - t0) / 60000;
      const x = m.get(d.principalId) ?? { nome: d.maquina, ivs: [], total: 0 };
      x.ivs.push([a, b]); x.total += b - a; m.set(d.principalId, x);
    }
    return [...m.values()].sort((p, q) => p.nome.localeCompare(q.nome));
  }, [dados, t0, t1]);

  const agoraMin = (Date.now() - t0) / 60000;
  const hoje = dia === hojeCuiaba();
  const ultimoFim = linhas.reduce((mx, l) => Math.max(mx, ...l.ivs.map((i) => i[1])), 0);

  const span = vis[1] - vis[0];
  const px = (min: number) => ((min - vis[0]) / span) * largura;
  const aplicar = (a: number, b: number) => {
    let s = clamp(b - a, MIN_ZOOM, DIA_MIN);
    let ini = a; if (ini < 0) ini = 0; if (ini + s > DIA_MIN) ini = DIA_MIN - s;
    setVis([ini, ini + s]);
  };
  const zoomEm = (fator: number, ancora: number) => { // ancora: minuto fixo na tela
    const novo = clamp(span * fator, MIN_ZOOM, DIA_MIN);
    const f = (ancora - vis[0]) / span;
    aplicar(ancora - f * novo, ancora - f * novo + novo);
  };

  // roda do mouse (precisa de listener não passivo para impedir a rolagem da página)
  useEffect(() => {
    const el = areaRef.current; if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomEm(Math.exp(e.deltaY * 0.0015), vis[0] + ((e.clientX - r.left) / r.width) * span);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  const onDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    ponteiros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const ps = [...ponteiros.current.values()];
    gesto.current = { v: vis, x0: ps[0]!.x, dist0: ps.length > 1 ? Math.hypot(ps[0]!.x - ps[1]!.x, ps[0]!.y - ps[1]!.y) : 0 };
  };
  const onMove = (e: React.PointerEvent) => {
    const r = areaRef.current!.getBoundingClientRect();
    if (ponteiros.current.has(e.pointerId)) ponteiros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesto.current, ps = [...ponteiros.current.values()];
    if (g && ps.length >= 2 && g.dist0 > 0) {
      const dist = Math.hypot(ps[0]!.x - ps[1]!.x, ps[0]!.y - ps[1]!.y);
      const cx = (ps[0]!.x + ps[1]!.x) / 2 - r.left, sp0 = g.v[1] - g.v[0], novo = clamp((sp0 * g.dist0) / dist, MIN_ZOOM, DIA_MIN);
      const anc = g.v[0] + (cx / r.width) * sp0, f = cx / r.width;
      let ini = anc - f * novo; ini = clamp(ini, 0, DIA_MIN - novo); setVis([ini, ini + novo]);
    } else if (g && ps.length === 1 && Math.abs(e.clientX - g.x0) > 3) {
      const sp0 = g.v[1] - g.v[0], d = ((e.clientX - g.x0) / r.width) * sp0;
      let ini = g.v[0] - d; ini = clamp(ini, 0, DIA_MIN - sp0); setVis([ini, ini + sp0]);
    }
  };
  const onUp = (e: React.PointerEvent) => { ponteiros.current.delete(e.pointerId); gesto.current = null; };

  const mostrarDica = (e: React.MouseEvent | React.PointerEvent, a: number, b: number, nome: string) => {
    const r = areaRef.current!.getBoundingClientRect();
    setDica({ x: clamp(e.clientX - r.left, 60, r.width - 60), y: e.clientY - r.top, txt: `${nome} · ${hhmm(a)} → ${hhmm(b)} · ${dur(b - a)}` });
  };

  // marcações do eixo
  const passos = [1, 5, 10, 15, 30, 60, 120, 180, 360];
  const passo = passos.find((p) => span / p <= Math.max(largura / 56, 3)) ?? 360;
  const marcas: number[] = [];
  for (let m = Math.ceil(vis[0] / passo) * passo; m <= vis[1]; m += passo) marcas.push(m);
  const ALT = 30, LABEL = diaFixo ? 0 : largura < 520 ? 84 : 130;
  const totalGeral = linhas.reduce((s, l) => s + l.total, 0);
  const btn = "rounded border px-2 py-0.5 text-sm hover:bg-muted";
  const dm = (d: string) => d.split("-").reverse().slice(0, 2).join("/");

  return (
    <div className="min-w-0 max-w-full space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {!diaFixo && <label>Dia{" "}
          <select value={dia} onChange={(e) => setDia(e.target.value)} className="ml-1 rounded border px-2 py-1">
            {[...dias].reverse().map((d) => <option key={d} value={d}>{dm(d)}</option>)}
          </select>
        </label>}
        <span className="ml-auto flex items-center gap-1">
          <button className={btn} aria-label="Reduzir zoom" onClick={() => zoomEm(1.6, (vis[0] + vis[1]) / 2)}>−</button>
          <button className={btn} aria-label="Aumentar zoom" onClick={() => zoomEm(1 / 1.6, (vis[0] + vis[1]) / 2)}>+</button>
          <button className={btn} onClick={() => setVis([0, DIA_MIN])}>Dia todo</button>
          {hoje && <button className={btn} onClick={() => aplicar(agoraMin - 120, agoraMin + 30)}>Agora</button>}
        </span>
      </div>

      {linhas.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">Sem horas de operação neste dia.</p> : (
        <div className="flex min-w-0 select-none">
          <div className="shrink-0" style={{ width: LABEL, paddingRight: LABEL ? 8 : 0 }}>
            <div style={{ height: 22 }} />
            {linhas.map((l) => (
              <div key={l.nome} className="flex flex-col justify-center overflow-hidden text-xs leading-tight" style={{ height: ALT }} title={l.nome}>
                <b className="truncate">{l.nome}</b><span className="text-muted-foreground">{dur(l.total)}</span>
              </div>
            ))}
          </div>
          <div ref={areaRef} className="relative min-w-0 flex-1 cursor-grab active:cursor-grabbing" style={{ touchAction: "pan-y" }}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={() => setDica(null)}>
            <svg width={largura} height={22 + linhas.length * ALT} className="block max-w-full">
              <defs><pattern id="hachura" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#B8B8B8" strokeWidth="2.5" /></pattern></defs>
              {marcas.map((m) => (
                <g key={m}>
                  <text x={px(m)} y={13} fontSize="11" textAnchor="middle" fill="#777">{passo >= 60 ? String(Math.floor(m / 60) % 24).padStart(2, "0") : hhmm(m)}</text>
                  <line x1={px(m)} x2={px(m)} y1={17} y2={22 + linhas.length * ALT} stroke="#E4E2D8" />
                </g>
              ))}
              {linhas.map((l, i) => (
                <g key={l.nome} transform={`translate(0 ${22 + i * ALT})`}>
                  <rect x={0} y={4} width={largura} height={ALT - 8} rx={4} fill="#fff" stroke="#DAD7CA" />
                  {hoje && ultimoFim > 0 && agoraMin > ultimoFim && <rect x={px(ultimoFim)} y={4} width={Math.max(px(Math.min(agoraMin, DIA_MIN)) - px(ultimoFim), 0)} height={ALT - 8} fill="url(#hachura)" />}
                  {l.ivs.map(([a, b], k) => (
                    <rect key={k} x={px(a)} y={4} width={Math.max(px(b) - px(a), 1)} height={ALT - 8} fill={ROXO}
                      onPointerEnter={(e) => mostrarDica(e, a, b, l.nome)} onPointerMove={(e) => mostrarDica(e, a, b, l.nome)} onPointerDown={(e) => mostrarDica(e, a, b, l.nome)} />
                  ))}
                </g>
              ))}
            </svg>
            {dica && <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded bg-black/85 px-2 py-1 text-xs text-white" style={{ left: dica.x, top: Math.max(dica.y - 8, 18) }}>{dica.txt}</div>}
          </div>
        </div>
      )}
      {!diaFixo && <p className="text-xs text-muted-foreground">
        Motor ligado ({dm(dia)}, horário de Cuiabá){linhas.length > 1 ? ` · ${linhas.length} máquinas, ${dur(totalGeral)} no total` : ""}. Role o mouse ou use a pinça para ampliar; arraste para deslocar. Faixa listrada: ainda sem dados da John Deere.
      </p>}
    </div>
  );
}
