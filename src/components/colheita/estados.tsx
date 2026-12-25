import { totalColheita, type EstadosColheita } from "@/lib/frota";
import { COR_JD } from "@/lib/brand";

/** Estados da colheitadeira nas mesmas cores do relatório de máquinas. */
export const ESTADOS_COLHEITA: { chave: keyof EstadosColheita; nome: string; cor: string }[] = [
  { chave: "colhendo", nome: "Colhendo", cor: COR_JD.trabalho }, { chave: "manobra", nome: "Manobra", cor: "#2E8E9E" }, { chave: "descarga", nome: "Descarga parada", cor: "#B5CC3C" },
  { chave: "ocioso", nome: "Ocioso", cor: COR_JD.ocioso }, { chave: "deslocamento", nome: "Deslocamento", cor: COR_JD.transporte },
];
export const pctEstado = (e: EstadosColheita | null, k: keyof EstadosColheita) => { const t = e ? totalColheita(e) : 0; return e && t > 0 ? (100 * e[k]) / t : null; };

/** Barra dos estados no período, com as porcentagens embaixo. */
export function BarraEstadosColheita({ e }: { e: EstadosColheita | null }) {
  if (!e || totalColheita(e) <= 0) return <p className="text-xs text-muted-foreground">Sem dados de motor nos últimos 7 dias.</p>;
  return (
    <div>
      <div className="flex h-3 overflow-hidden rounded bg-muted">{ESTADOS_COLHEITA.map((x) => <div key={x.chave} style={{ width: `${pctEstado(e, x.chave)}%`, background: x.cor }} />)}</div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
        {ESTADOS_COLHEITA.map((x) => <span key={x.chave}><i className="mr-1 inline-block size-2 rounded-sm" style={{ background: x.cor }} />{x.nome} <b className="tabular-nums text-foreground">{Math.round(pctEstado(e, x.chave) ?? 0)}%</b></span>)}
      </div>
    </div>
  );
}
