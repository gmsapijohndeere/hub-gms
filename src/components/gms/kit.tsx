import { casasHa } from "@/lib/area";
import { useMemo, useState, type ReactNode, type CSSProperties } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown, Download } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { useModoPdf } from "@/lib/modo-pdf";

/** Indicador (KPI) no padrão do VAR. `tom` colore o card para alertas. */
export function KpiCard({ titulo, valor, sub, tom = "neutro", icone, estilo }: { titulo: string; valor: ReactNode; sub?: ReactNode; tom?: "neutro" | "alerta" | "ok"; icone?: ReactNode; estilo?: CSSProperties }) {
  const cores = { neutro: "bg-card", alerta: "bg-accent/25 border-accent/60", ok: "bg-primary/15 border-primary/50" }[tom];
  return (
    <div className={cn("rounded-xl border p-4 shadow-sm", cores)} style={estilo}>
      <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">{titulo}{icone}</div>
      <div className="mt-1 text-2xl font-bold tracking-tight text-secondary">{valor}</div>
      {sub && <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

/** Painel branco com título e ações, para gráficos e tabelas. */
export function Painel({ titulo, acoes, children, className }: { titulo?: ReactNode; acoes?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-xl border bg-card shadow-sm", className)}>
      {(titulo || acoes) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <h2 className="text-sm font-semibold text-secondary">{titulo}</h2>
          <div className="flex items-center gap-2">{acoes}</div>
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export const SITUACAO: Record<string, { nome: string; cor: string }> = {
  CONCLUIDO: { nome: "Concluído", cor: "#5DB534" },
  EM_ANDAMENTO: { nome: "Em andamento", cor: "#EA7F31" },
  NAO_INICIADO: { nome: "Não iniciado", cor: "#7F7F7F" },
  ENCERRADO_MANUAL: { nome: "Encerrado (manual)", cor: "#6D4B16" },
  ATRASADO: { nome: "Atrasado", cor: "#C23B22" },
  PENDENTE: { nome: "Pendente", cor: "#7F7F7F" },
};

export function StatusDot({ situacao }: { situacao: string }) {
  const s = SITUACAO[situacao] ?? { nome: situacao, cor: "#7F7F7F" };
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium"><span className="size-2 rounded-full" style={{ background: s.cor }} />{s.nome}</span>;
}

export function Progresso({ pct, cor = "#5DB534", className }: { pct: number | null; cor?: string; className?: string }) {
  const v = Math.max(0, Math.min(pct ?? 0, 100));
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${v}%`, background: cor }} /></div>
      <span className="w-11 text-right text-xs tabular-nums text-muted-foreground">{pct == null ? "—" : `${pct.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%`}</span>
    </div>
  );
}

/** Abas com sublinhado (como no Operations Center). O estado normalmente vem da URL. */
export function AbasNav<T extends string>({ abas, valor, onChange }: { abas: { id: T; titulo: string; contagem?: number }[]; valor: T; onChange: (v: T) => void }) {
  return (
    <div className="no-print mb-4 flex gap-5 overflow-x-auto border-b">
      {abas.map((a) => (
        <button key={a.id} onClick={() => onChange(a.id)} className={cn("-mb-px whitespace-nowrap border-b-2 px-0.5 pb-2 text-sm transition-colors",
          a.id === valor ? "border-secondary font-semibold text-secondary" : "border-transparent text-muted-foreground hover:text-foreground")}>
          {a.titulo}{a.contagem != null && <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground">{a.contagem}</span>}
        </button>
      ))}
    </div>
  );
}

const ALL = "__todos__";
/** Filtro em lista (Radix Select) com opção "Todos". */
export function FiltroSelect({ valor, onChange, opcoes, todos, className }: { valor: string; onChange: (v: string) => void; opcoes: { value: string; label: string }[]; todos: string; className?: string }) {
  return (
    <Select value={valor || ALL} onValueChange={(v) => onChange(v === ALL ? "" : v)}>
      <SelectTrigger className={cn("h-9 w-auto min-w-36 gap-2 bg-card text-sm md:h-8", valor && "border-secondary text-secondary", className)}><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{todos}</SelectItem>
        {opcoes.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

export function BarraFiltros({ children }: { children: ReactNode }) {
  return <div className="no-print mb-4 flex flex-wrap items-center gap-2">{children}</div>;
}

export interface Coluna<T> {
  id: string; titulo: string; alinhar?: "left" | "right"; largura?: string;
  /** valor usado para ordenar e exportar; sem ele a coluna não ordena */
  valor?: (r: T) => string | number | null | undefined;
  celula?: (r: T) => ReactNode;
  oculta?: boolean; semExportar?: boolean;
}

/** Tabela com cabeçalho fixo, ordenação por coluna, linha clicável e exportação CSV. */
export function Tabela<T>({ colunas, linhas, chave, onLinha, linhaAtiva, altura = 560, exportar, vazio = "Nada para mostrar com esses filtros.", ordemInicial, cartao }: {
  colunas: Coluna<T>[]; linhas: T[]; chave: (r: T, i: number) => string; onLinha?: (r: T) => void; linhaAtiva?: (r: T) => boolean;
  altura?: number; exportar?: string; vazio?: string; ordemInicial?: { id: string; dir: "asc" | "desc" };
  /** No celular a tabela vira lista de cartões: título, destaque (à direita) e os campos (ids de coluna) mostrados abaixo. */
  cartao?: { titulo: (r: T) => ReactNode; destaque?: (r: T) => ReactNode; campos: string[]; /** se informado, substitui a grade de campos */ corpo?: (r: T) => ReactNode };
}) {
  const celular = useIsMobile(), pdf = useModoPdf();
  const [ord, setOrd] = useState<{ id: string; dir: "asc" | "desc" } | null>(ordemInicial ?? null);
  const cols = colunas.filter((c) => !c.oculta);
  const ordenadas = useMemo(() => {
    const c = ord && cols.find((x) => x.id === ord.id);
    if (!c?.valor) return linhas;
    const m = ord!.dir === "asc" ? 1 : -1;
    return [...linhas].sort((a, b) => {
      const x = c.valor!(a), y = c.valor!(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "pt-BR", { numeric: true })) * m;
    });
  }, [linhas, ord, cols]);

  const baixar = () => {
    const ex = cols.filter((c) => !c.semExportar && c.valor);
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [ex.map((c) => esc(c.titulo)).join(";"), ...ordenadas.map((r) => ex.map((c) => { const v = c.valor!(r); return esc(typeof v === "number" ? String(v).replace(".", ",") : v); }).join(";"))].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `${exportar}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  return (
    <div>
      {exportar && (
        <div className="no-print mb-2 flex items-center justify-between text-xs text-muted-foreground">
          <span>{ordenadas.length.toLocaleString("pt-BR")} {ordenadas.length === 1 ? "linha" : "linhas"}</span>
          <button onClick={baixar} className="inline-flex items-center gap-1 rounded-md border bg-card px-2 py-1 hover:bg-muted"><Download className="size-3.5" /> CSV</button>
        </div>
      )}
      {celular && cartao && !pdf ? (
        <div className="space-y-2">
          {ordenadas.slice(0, 200).map((r, i) => (
            <div key={chave(r, i)} onClick={onLinha ? () => onLinha(r) : undefined}
              className={cn("rounded-xl border bg-card p-3 shadow-sm", onLinha && "cursor-pointer active:bg-primary/10", linhaAtiva?.(r) && "border-secondary bg-primary/10")}>
              <div className="flex items-start justify-between gap-2"><div className="min-w-0 text-sm font-semibold text-secondary">{cartao.titulo(r)}</div>{cartao.destaque && <div className="shrink-0">{cartao.destaque(r)}</div>}</div>
              {cartao.corpo ? <div className="mt-2">{cartao.corpo(r)}</div> : <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
                {cartao.campos.map((id) => { const c = colunas.find((x) => x.id === id); if (!c) return null;
                  return <div key={id} className="min-w-0"><dt className="text-[11px] text-muted-foreground">{c.titulo}</dt><dd className="truncate text-sm">{c.celula ? c.celula(r) : (c.valor?.(r) ?? "—")}</dd></div>; })}
              </dl>}
            </div>
          ))}
          {ordenadas.length === 0 && <div className="rounded-xl border bg-card px-3 py-8 text-center text-sm text-muted-foreground">{vazio}</div>}
          {ordenadas.length > 200 && <p className="py-2 text-center text-xs text-muted-foreground">Mostrando 200 de {ordenadas.length}. Use os filtros ou o CSV para ver tudo.</p>}
        </div>
      ) : (
      <div className="overflow-auto rounded-lg border bg-card" style={{ maxHeight: altura }}>
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-[1] bg-muted text-xs text-muted-foreground">
            <tr>
              {cols.map((c) => {
                const ativo = ord?.id === c.id;
                const Seta = !c.valor ? null : ativo ? (ord!.dir === "asc" ? ArrowUp : ArrowDown) : ChevronsUpDown;
                return (
                  <th key={c.id} style={{ width: c.largura }} className={cn("whitespace-nowrap px-3 py-2 font-medium", c.alinhar === "right" ? "text-right" : "text-left")}>
                    {c.valor ? (
                      <button className={cn("inline-flex items-center gap-1 hover:text-foreground", ativo && "text-foreground")} onClick={() => setOrd(ativo && ord!.dir === "desc" ? null : { id: c.id, dir: ativo ? "desc" : "asc" })}>
                        {c.titulo}{Seta && <Seta className="size-3" />}
                      </button>
                    ) : c.titulo}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {ordenadas.map((r, i) => (
              <tr key={chave(r, i)} onClick={onLinha ? () => onLinha(r) : undefined}
                className={cn("border-t transition-colors", onLinha && "cursor-pointer hover:bg-primary/10", linhaAtiva?.(r) && "bg-primary/15")}>
                {cols.map((c) => (
                  <td key={c.id} className={cn("px-3 py-2", c.alinhar === "right" && "text-right tabular-nums")}>
                    {c.celula ? c.celula(r) : (c.valor?.(r) ?? "—")}
                  </td>
                ))}
              </tr>
            ))}
            {ordenadas.length === 0 && <tr><td colSpan={cols.length} className="px-3 py-8 text-center text-muted-foreground">{vazio}</td></tr>}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}

export const fmt = (v: number | null | undefined, d = 1) => (v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
/** Área em hectares, igual em todas as telas: uma casa até 100 ha, inteiro acima disso. */
export const fmtHa = (v: number | null | undefined) => fmt(v, casasHa(v));
export const dm = (d: string | null | undefined) => (d ? d.split("-").reverse().slice(0, 2).join("/") : "—");
