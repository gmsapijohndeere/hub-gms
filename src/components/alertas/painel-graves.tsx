import { Link, useNavigate } from "@tanstack/react-router";
import { CheckCircle2, Siren } from "lucide-react";
import { Painel } from "@/components/gms/kit";
import { CartaoGrave } from "./pecas";
import { useFiltros } from "@/lib/filtros";
import { LIMITE_GRAVES, tituloPt, useAlertasGraves } from "@/lib/alertas";
import { useEstadoDado } from "@/lib/pulso";

const DIA = 86400000;

/** Visão geral: últimos alertas vermelhos (graves) das máquinas, respeitando a fazenda escolhida no topo. */
export function PainelAlertasGraves() {
  const f = useFiltros();
  const q = useAlertasGraves(LIMITE_GRAVES, 30);
  const nav = useNavigate();
  const dado = useEstadoDado();
  if (q.error) return null; // sem a coleta de alertas instalada, o painel some em vez de quebrar a tela
  const todos = (q.data ?? []).filter((a) => !f.fazenda || !a.fazenda || a.fazenda === f.fazenda); // máquina sem fazenda no cadastro aparece sempre
  const h24 = todos.filter((a) => Date.now() - new Date(a.inicio).getTime() <= DIA).length;
  const d7 = todos.filter((a) => Date.now() - new Date(a.inicio).getTime() <= 7 * DIA).length;
  const recentes = todos.filter((a) => Date.now() - new Date(a.inicio).getTime() <= 3 * DIA);
  const lista = recentes.slice(0, 6);
  const ir = () => void nav({ to: "/alertas" });

  return (
    <section className="overflow-hidden rounded-xl border shadow-sm" style={{ borderColor: h24 ? "#C23B22" : undefined, background: h24 ? "linear-gradient(135deg,#FFF5F2 0%,#FFFFFF 60%)" : undefined }}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3" style={{ borderColor: h24 ? "#C23B2233" : undefined }}>
        <div className="flex items-center gap-2">
          <span className="grid size-7 place-items-center rounded-full text-white" style={{ background: todos.length ? "#C23B22" : "#5DB534" }}>{todos.length ? <Siren className="size-4" /> : <CheckCircle2 className="size-4" />}</span>
          <h2 className="text-sm font-semibold text-secondary">Alertas graves das máquinas</h2>
          {h24 > 0 && <span className="rounded-full bg-[#C23B22] px-2 py-0.5 text-[11px] font-bold text-white">{h24} nas últimas 24 h</span>}
          {h24 === 0 && d7 > 0 && <span className="rounded-full bg-[#FBE9E5] px-2 py-0.5 text-[11px] font-semibold text-[#C23B22]">{d7} nos últimos 7 dias</span>}
        </div>
        <Link to="/alertas" className="text-xs text-secondary underline">Abrir painel de alertas</Link>
      </header>
      <div className="p-4">
        {q.isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p> : lista.length === 0 ? (
          <p className="text-sm text-muted-foreground">{dado.parado ? `Sem alerta novo${dado.ate ? ` desde ${dado.ate.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : ""}: a atualização da John Deere está parada.` : `Nenhum alerta vermelho nas últimas 72 horas${f.fazenda ? " nesta fazenda" : ""}.`}</p>
        ) : (
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {lista.map((a) => <CartaoGrave key={a.alertaId} a={a} onClick={ir} />)}
          </div>
        )}
        {todos.length > lista.length && <p className="mt-2 text-xs text-muted-foreground">+ {todos.length - lista.length} alertas graves nos últimos 30 dias. <Link to="/alertas" className="text-secondary underline">Ver todos</Link></p>}
      </div>
    </section>
  );
}

/** Faixa no topo de todas as telas quando há alerta grave nas últimas 24 h. */
export function FaixaAlertasGraves() {
  const f = useFiltros();
  const q = useAlertasGraves(40, 2);
  if (q.error) return null;
  const novos = (q.data ?? []).filter((a) => Date.now() - new Date(a.inicio).getTime() <= DIA && (!f.fazenda || !a.fazenda || a.fazenda === f.fazenda));
  if (!novos.length) return null;
  const nomes = [...new Set(novos.map((a) => `${a.maquina.split(" - ")[0]} (${a.fazenda || "S/F"})`))].slice(0, 4);
  const um = novos.length === 1 ? tituloPt(novos[0]!.descricao).texto : null;
  return (
    <div className="no-print flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2 text-sm" style={{ background: "#FBE9E5", borderColor: "#C23B22", color: "#8F2A16" }}>
      <Siren className="size-4 shrink-0" />
      <span className="min-w-0 flex-1"><b>{novos.length === 1 ? "Alerta grave" : `${novos.length} alertas graves`} em 24 h<span className="hidden sm:inline">:</span></b> <span className="hidden sm:inline">{nomes.join(", ")}{um ? `: ${um}` : ""}.</span></span>
      <Link to="/alertas" className="rounded px-3 py-1 font-semibold" style={{ background: "#C23B22", color: "#fff" }}>Ver alertas</Link>
    </div>
  );
}

/** Número vermelho no menu lateral (graves das últimas 24 h). */
export function useGravesRecentes(): number {
  const q = useAlertasGraves(40, 2);
  return (q.data ?? []).filter((a) => Date.now() - new Date(a.inicio).getTime() <= DIA).length;
}
