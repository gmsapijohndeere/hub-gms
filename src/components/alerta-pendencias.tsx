import { Link } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { ORDEM_PEND, TITULO_PEND, usePendencias } from "@/lib/pendencias";

/** Faixa em todas as telas: itens novos da John Deere que ainda não foram parametrizados no Hub. */
export function AlertaPendencias() {
  const { user } = useAuth();
  const q = usePendencias();
  const lista = q.data ?? [];
  if (!lista.length || user?.role === "leitor") return null; // o leitor não consegue resolver
  const partes = ORDEM_PEND.map((t) => ({ t, n: lista.filter((p) => p.tipo === t).length })).filter((x) => x.n > 0)
    .map(({ t, n }) => `${n} ${n === 1 ? TITULO_PEND[t].singular : TITULO_PEND[t].plural}`);
  return (
    <div className="no-print flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2 text-sm" style={{ background: "#FFF4D6", borderColor: "#E1B75A", color: "#6D4B16" }}>
      <AlertTriangle className="size-4 shrink-0" />
      <span className="min-w-0 flex-1"><b>Não parametrizado:</b> {partes.join(" · ")}.<span className="hidden sm:inline"> Relatórios podem sair incompletos até serem ajustados.</span></span>
      <Link to="/cadastros" search={{ tab: "pendencias" }} className="rounded px-3 py-1 font-semibold" style={{ background: "#3E5923", color: "#F1F0E7" }}>Resolver</Link>
    </div>
  );
}
