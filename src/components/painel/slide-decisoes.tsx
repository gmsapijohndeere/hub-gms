import type { Decisao } from "@/lib/painel-tv";
import { COR_OP_ESCURO } from "@/lib/cores-operacao";
import { FiguraTv, OURO, VERDE, VERMELHO, nomeFaz } from "./pecas-tv";

const MAX = 7;
/** Uma lista só, do mais urgente para o menos: o que está acontecendo, por quê e o que fazer. */
export function SlideDecisoes({ lista, carregando }: { lista: Decisao[]; carregando: boolean }) {
  if (!lista.length) return <div className="grid h-full place-items-center text-center"><div><div className="text-[64px] font-extrabold" style={{ color: VERDE }}>{carregando ? "Carregando…" : "Tudo dentro do esperado"}</div>{!carregando && <p className="mt-3 text-[30px] opacity-70">Nenhuma operação ou máquina pede decisão agora.</p>}</div></div>;
  const resto = lista.length - MAX;
  return (
    <div className="flex h-full flex-col">
      <ul className="flex flex-1 flex-col gap-4">
        {lista.slice(0, MAX).map((d) => {
          const cor = d.peso === "acao" ? VERMELHO : OURO;
          return (
            <li key={d.chave} className="flex max-h-[150px] min-h-0 flex-1 items-center gap-7 rounded-[20px] px-7" style={{ background: d.peso === "acao" ? "rgba(255,122,92,0.14)" : "rgba(255,255,255,0.065)", borderLeft: `12px solid ${cor}` }}>
              <FiguraTv figura={d.figura} plataforma={d.atividade === "COLHEITA" ? "soja" : null} w={128} h={76} />
              <div className="w-[210px] shrink-0"><div className="text-[27px] font-extrabold leading-tight">{d.fazenda ? nomeFaz(d.fazenda) : "Todas"}</div><i className="mt-2 block h-1.5 w-16 rounded-full" style={{ background: COR_OP_ESCURO[d.atividade] ?? "#9aa" }} /></div>
              <div className="min-w-0 flex-1"><div className="truncate text-[33px] font-extrabold leading-tight">{d.titulo}</div><div className="mt-0.5 truncate text-[23px] opacity-75">{d.detalhe}</div></div>
              <span className="shrink-0 whitespace-nowrap rounded-full px-6 py-2.5 text-[24px] font-bold" style={{ background: cor, color: "#22110C" }}>{d.acao}</span>
            </li>
          );
        })}
      </ul>
      {resto > 0 && <p className="mt-3 text-[22px] opacity-70">+ {resto} {resto === 1 ? "ponto" : "pontos"} de atenção</p>}
    </div>
  );
}
