import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { corFazenda, corTextoFazenda } from "@/lib/cores-fazenda";
import { nomeFazenda } from "@/lib/filtros";
import { lerGuardado } from "@/lib/guardado";
import { agruparPaginas, foraPadrao, marcar, type PaginaRel } from "@/lib/paginas-relatorio";

const ler = (chave: string): string[] | null => {
  try { const v: unknown = JSON.parse(lerGuardado(chave) ?? "null"); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : null; } catch { return null; }
};
/** Páginas marcadas de um relatório; a escolha fica guardada neste aparelho, por relatório e por fazenda do filtro. */
export function usePaginas(relatorio: string, paginas: PaginaRel[], fazenda = "") {
  const chave = `var-gms:paginas:${relatorio}:${fazenda || "todas"}`;
  const [escolha, setEscolha] = useState<{ chave: string; fora: string[] | null }>({ chave: "", fora: null });
  useEffect(() => { setEscolha({ chave, fora: ler(chave) }); }, [chave]);
  const salvo = escolha.chave === chave ? escolha.fora : null;
  const fora = useMemo(() => salvo ?? foraPadrao(paginas, fazenda), [salvo, paginas, fazenda]);
  const visiveis = useMemo(() => { const s = new Set(fora); return paginas.filter((p) => !s.has(p.id)); }, [fora, paginas]);
  const gravar = (nova: string[]) => {
    setEscolha({ chave, fora: nova });
    try { localStorage.setItem(chave, JSON.stringify(nova)); } catch { /* sem espaço no aparelho: vale só agora */ }
  };
  const mudar = (ids: string[], ligar: boolean) => gravar(marcar(fora, ids, ligar));
  /** só estas ficam marcadas */
  const definir = (ids: string[]) => gravar(marcar(marcar(fora, paginas.map((p) => p.id), false), ids, true));
  return { paginas, visiveis, mudar, definir };
}

function Marca({ ids, marcadas, mudar, children, className = "" }: { ids: string[]; marcadas: Set<string>; mudar: (ids: string[], ligar: boolean) => void; children: React.ReactNode; className?: string }) {
  const n = ids.filter((id) => marcadas.has(id)).length, ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = n > 0 && n < ids.length; }, [n, ids.length]);
  return (
    <label className={`flex min-h-10 cursor-pointer items-center gap-2.5 ${className}`}>
      <input ref={ref} type="checkbox" checked={n === ids.length} onChange={() => mudar(ids, n < ids.length)} className="size-5 shrink-0 accent-[#3E5923]" />
      {children}
    </label>
  );
}

/** Botão "Páginas": marca o que entra na tela e no PDF, com atalhos e uma linha por fazenda. */
export function EscolhaPaginas({ escolha, gerarPdf }: { escolha: ReturnType<typeof usePaginas>; gerarPdf: () => void }) {
  const [aberto, setAberto] = useState(false);
  const { paginas, visiveis, mudar, definir } = escolha, total = paginas.length, n = visiveis.length;
  const marcadas = useMemo(() => new Set(visiveis.map((p) => p.id)), [visiveis]);
  const { gerais, fazendas } = useMemo(() => agruparPaginas(paginas), [paginas]);
  const todos = paginas.map((p) => p.id), idsFaz = fazendas.flatMap((g) => g.paginas.map((p) => p.id)), idsGer = gerais.map((p) => p.id);
  const atalho = (nome: string, ids: string[]) => <button key={nome} type="button" onClick={() => definir(ids)} className="min-h-9 rounded-full border px-2.5 text-xs font-medium hover:bg-muted">{nome}</button>;
  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button type="button" disabled={!total} className="flex items-center gap-1.5 rounded border px-3 py-1 font-medium disabled:opacity-50" style={n < total ? { background: "#EEF3E0", borderColor: "#A0C64B" } : {}}>
          Páginas: {n === total ? `todas${total ? ` (${total})` : ""}` : `${n} de ${total}`}<ChevronDown className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={12} className="flex max-h-[min(75vh,var(--radix-popover-content-available-height))] w-[min(360px,calc(100vw-24px))] flex-col p-0">
        <div className="flex flex-wrap gap-1.5 border-b p-3">{atalho("Todas", todos)}{fazendas.length > 0 && atalho("Só gerais", idsGer)}{fazendas.length > 0 && atalho("Só fazendas", idsFaz)}{atalho("Limpar", [])}</div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-1 text-sm">
          {gerais.map((p) => <Marca key={p.id} ids={[p.id]} marcadas={marcadas} mudar={mudar}>{p.titulo}</Marca>)}
          {fazendas.map((g) => { const ids = g.paginas.map((p) => p.id); return (
            <div key={g.fazenda} className="border-t py-0.5">
              <Marca ids={ids} marcadas={marcadas} mudar={mudar}>
                <b className="grid h-5 w-8 shrink-0 place-items-center rounded text-[11px]" style={{ background: corFazenda(g.fazenda), color: corTextoFazenda(g.fazenda) }}>{g.fazenda}</b><b className="text-secondary">{nomeFazenda(g.fazenda)}</b>
              </Marca>
              {g.paginas.length > 1 && <div className="flex flex-wrap gap-x-5 pl-[30px]">{g.paginas.map((p) => <Marca key={p.id} ids={[p.id]} marcadas={marcadas} mudar={mudar}>{p.id.endsWith(":talhoes") ? "Talhões" : "Mapa e andamento"}</Marca>)}</div>}
            </div>
          ); })}
        </div>
        <div className="border-t p-3"><button type="button" disabled={!n} onClick={() => { setAberto(false); gerarPdf(); }} className="min-h-11 w-full rounded-md text-sm font-semibold disabled:opacity-50" style={{ background: "#3E5923", color: "#F1F0E7" }}>{n ? `Gerar PDF com ${n} ${n === 1 ? "página" : "páginas"}` : "Marque pelo menos uma página"}</button></div>
      </PopoverContent>
    </Popover>
  );
}
