import { COLUNAS_QUADRO, ordenarQuadro, textosDoQuadro, type TextoCelula } from "@/components/colheita/quadro-acao";
import type { LinhaQuadro, Nivel } from "@/lib/quadro-acao";
import { Cartao, OURO, VERMELHO, nomeFaz } from "./pecas-tv";

const COR: Record<Nivel, string> = { acao: VERMELHO, atencao: OURO, ok: "#F1F0E7", sem: "rgba(241,240,231,0.4)" };
function Celula({ c }: { c: TextoCelula }) {
  return (
    <td className="py-4 pr-6 align-top">
      <div className="flex items-center gap-4"><b className="whitespace-nowrap text-[42px] font-extrabold leading-none tabular-nums" style={{ color: COR[c.nivel] }}>{c.valor}</b>
        {c.acao && <span className="whitespace-nowrap rounded-full px-4 py-1 text-[19px] font-bold" style={{ background: VERMELHO, color: "#22110C" }}>{c.acao}</span>}</div>
      <div className="mt-1.5 text-[19px] opacity-70">{c.sub}</div>
    </td>
  );
}
/** Colheita e plantio: três perguntas por fazenda, com quem pede ação no topo. */
export function SlideAcao({ linhas, hoje, hora }: { linhas: LinhaQuadro[]; hoje: string; hora: number }) {
  return (
    <Cartao className="h-full">
      <table className="w-full">
        <thead><tr className="text-left text-[20px] uppercase opacity-60"><th className="pb-3 font-semibold" style={{ width: "15%" }}>Fazenda</th>{COLUNAS_QUADRO.map((c) => <th key={c} className="pb-3 font-semibold" style={{ width: "28.3%" }}>{c}</th>)}</tr></thead>
        <tbody>{ordenarQuadro(linhas).map((l) => <tr key={l.fazenda} className="border-t" style={{ borderColor: "rgba(255,255,255,0.12)" }}><td className="py-4 pr-6 align-top text-[30px] font-extrabold">{nomeFaz(l.fazenda)}</td>{textosDoQuadro(l, hoje, hora).map((c, i) => <Celula key={i} c={c} />)}</tr>)}</tbody>
      </table>
    </Cartao>
  );
}
