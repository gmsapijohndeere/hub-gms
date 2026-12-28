import type { ReactNode } from "react";
import { FAZENDAS } from "@/lib/filtros";
import { PROPORCAO, type FiguraMaquina, type Plataforma } from "@/lib/icones-relatorio";

/** Peças do painel da TV (palco de 1920×1080). */
export const VERDE = "#A0C64B", OURO = "#E1B75A", VERMELHO = "#FF7A5C", LARANJA = "#F2A65A";
export const fmt = (v: number | null | undefined, d = 0) => (v == null || !Number.isFinite(v) ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
export { fmtHa } from "@/components/gms/kit";
export const dm = (iso: string) => iso.slice(8, 10) + "/" + iso.slice(5, 7);
export const nomeFaz = (c: string) => FAZENDAS.find((x) => x.codigo === c)?.nome ?? (c || "Sem fazenda");

export function Cartao({ titulo, children, className = "", style }: { titulo?: ReactNode; children: ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <section className={`rounded-[22px] p-6 ${className}`} style={{ background: "rgba(255,255,255,0.065)", border: "1px solid rgba(255,255,255,0.09)", ...style }}>
      {titulo && <h2 className="mb-4 text-[24px] font-bold uppercase tracking-wide" style={{ color: VERDE }}>{titulo}</h2>}
      {children}
    </section>
  );
}
export function Grande({ titulo, valor, sub, cor = "#F1F0E7" }: { titulo: string; valor: ReactNode; sub?: ReactNode | undefined; cor?: string | undefined }) {
  return (
    <div className="rounded-[22px] px-7 py-5" style={{ background: "rgba(255,255,255,0.065)", border: "1px solid rgba(255,255,255,0.09)" }}>
      <div className="text-[22px] font-semibold opacity-75">{titulo}</div>
      <div className="mt-1 text-[74px] font-extrabold leading-none tabular-nums" style={{ color: cor }}>{valor}</div>
      {sub && <div className="mt-2 text-[20px] opacity-70">{sub}</div>}
    </div>
  );
}
/** Barra empilhada: cada parte tem valor e cor; `meta` (0–100) desenha um traço de referência. */
export function BarraPartes({ partes, alt = 26, meta }: { partes: [number, string][]; alt?: number; meta?: number }) {
  const t = partes.reduce((s, [v]) => s + v, 0);
  return (
    <div className="relative flex overflow-hidden rounded-md" style={{ height: alt, background: "rgba(255,255,255,0.1)" }}>
      {t > 0 && partes.map(([v, c], i) => <div key={i} style={{ width: `${(100 * v) / t}%`, background: c }} />)}
      {meta != null && <i className="absolute inset-y-0 w-[3px] bg-white/90" style={{ left: `${meta}%` }} />}
    </div>
  );
}
export function Barra({ pct, cor = VERDE, alt = 14 }: { pct: number; cor?: string; alt?: number }) {
  return <div className="overflow-hidden rounded-full" style={{ height: alt, background: "rgba(255,255,255,0.12)" }}><div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: cor }} /></div>;
}
/** Figura da máquina sobre um fundo claro: verde e amarelo da John Deere somem no fundo escuro do painel. */
export function FiguraTv({ figura, w = 96, h = 56, plataforma = null }: { figura: FiguraMaquina; w?: number; h?: number; plataforma?: Plataforma }) {
  const f = figura === "colheitadeira" && plataforma ? (`colheitadeira-${plataforma}` as const) : figura, alt = Math.min(h - 12, (w - 14) / PROPORCAO[f]);
  return <span className="grid shrink-0 place-items-center rounded-xl" style={{ width: w, height: h, background: "#F1F0E7" }}><img src={`/icones/maquinas/${f}.png?v=3`} width={Math.round(alt * PROPORCAO[f])} height={Math.round(alt)} alt="" style={{ maxWidth: "none" }} /></span>;
}
export const LINHA = { borderColor: "rgba(255,255,255,0.12)" };
export const Vazio = ({ children }: { children: ReactNode }) => <p className="text-[26px] opacity-65">{children}</p>;
