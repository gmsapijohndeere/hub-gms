import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Gauge, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useEstadoDado } from "@/lib/pulso";
import { useAvisosSistema } from "@/lib/uso";

// avisos fechados nesta sessão (volta a aparecer ao recarregar ou quando surge outro aviso)
const fechados = new Set<number>();

/** Admin e editor veem limites do banco e coletas; quem só consulta vê apenas quando os dados param de chegar. */
export function FaixaAvisos() {
  const { user } = useAuth();
  if (!user) return null;
  return user.role === "admin" || user.role === "editor" ? <Faixa /> : <FaixaDadoParado />;
}

function FaixaDadoParado() {
  const { ate, parado } = useEstadoDado();
  if (!parado) return null;
  return (
    <div className="no-print flex items-center gap-x-3 border-b px-4 py-2 text-sm" style={{ background: "#FFF4D6", borderColor: "#E1B75A", color: "#6D4B16" }} role="status">
      <Gauge className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">Sem dados novos da John Deere{ate ? ` desde ${ate.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : ""}. O trabalho feito depois ainda não aparece aqui.</span>
    </div>
  );
}

function Faixa() {
  const q = useAvisosSistema();
  const [, redesenhar] = useState(0);
  const abertos = (q.data ?? []).filter((a) => !a.resolvidoEm && !fechados.has(a.id));
  if (!abertos.length) return null;
  const critico = abertos.some((a) => a.nivel === "CRITICO");
  const principal = abertos.find((a) => a.nivel === "CRITICO") ?? abertos[0]!;
  const cores = critico ? { background: "#FBE9E5", borderColor: "#C23B22", color: "#8F2A16" } : { background: "#FFF4D6", borderColor: "#E1B75A", color: "#6D4B16" };
  return (
    <div className="no-print flex items-center gap-x-3 border-b px-4 py-1.5 text-sm" style={cores} role="status">
      <Gauge className="size-4 shrink-0" />
      <span className="line-clamp-2 min-w-0 flex-1">{abertos.length > 1 && <b>{abertos.length} avisos: </b>}{principal.mensagem}</span>
      <Link to="/sistema" className="inline-flex min-h-10 shrink-0 items-center font-semibold underline md:min-h-0">Ver</Link>
      <button onClick={() => { abertos.forEach((a) => fechados.add(a.id)); redesenhar((n) => n + 1); }} aria-label="Fechar aviso" className="grid size-10 shrink-0 place-items-center rounded-md hover:bg-black/5 md:size-8"><X className="size-4" /></button>
    </div>
  );
}
