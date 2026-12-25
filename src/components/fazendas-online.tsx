import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Painel } from "@/components/gms/kit";
import { haQuanto, tipoMaquina } from "@/lib/alertas";
import { FAZENDAS, nomeFazenda, useFiltros } from "@/lib/filtros";
import { COR_ESTADO, NOME_ESTADO, estadoMaquina, monitoradas, type MaquinaStatus } from "@/lib/status-maquinas";
import { useTerceiras } from "@/lib/terceiras";
import { cn } from "@/lib/utils";

const ORDEM = { offline: 0, hoje: 1, online: 2 } as const;

/** Um cartão por fazenda com as máquinas online; tocar no cartão abre a lista com a última leitura de cada uma (as paradas primeiro). */
export function FazendasOnline({ maquinas, agora }: { maquinas: MaquinaStatus[]; agora: number }) {
  const f = useFiltros();
  const { ehTerceira } = useTerceiras();
  const [aberta, setAberta] = useState<string | null>(null);
  const lista = useMemo(() => monitoradas(maquinas, agora).map((m) => ({ ...m, estado: estadoMaquina(m.lidoEm, agora) })), [maquinas, agora]);
  const semFazenda = lista.some((m) => !m.fazenda);
  const cartoes = [...FAZENDAS.filter((x) => !f.fazenda || x.codigo === f.fazenda).map((x) => x.codigo), ...(semFazenda ? [""] : [])];
  const daAberta = aberta == null ? [] : lista.filter((m) => m.fazenda === aberta).sort((a, b) => ORDEM[a.estado] - ORDEM[b.estado] || a.lidoEm.localeCompare(b.lidoEm));
  return (
    <Painel titulo="Fazendas e máquinas online" acoes={<span className="text-xs text-muted-foreground">toque na fazenda para ver as máquinas</span>}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {cartoes.map((c) => {
          const l = lista.filter((m) => m.fazenda === c), n = { online: 0, hoje: 0, offline: 0 };
          for (const m of l) n[m.estado]++;
          return (
            <button key={c || "sem"} onClick={() => setAberta(aberta === c ? null : c)} aria-expanded={aberta === c} className={cn("rounded-xl border p-3 text-left transition hover:border-secondary", aberta === c && "border-secondary ring-2 ring-secondary/30")}>
              <div className="flex items-center gap-2 text-sm font-bold text-secondary"><span className="size-2.5 rounded-full" style={{ background: n.online ? COR_ESTADO.online : n.hoje ? COR_ESTADO.hoje : COR_ESTADO.offline }} />{nomeFazenda(c)}<ChevronDown className={cn("ml-auto size-4 opacity-60 transition", aberta === c && "rotate-180")} /></div>
              <div className="mt-1 text-2xl font-bold tabular-nums" style={{ color: n.online ? "#3E7F1F" : undefined }}>{n.online}<span className="text-sm font-medium text-muted-foreground"> / {l.length}</span></div>
              <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-muted">{l.length > 0 && (["online", "hoje", "offline"] as const).map((k) => <div key={k} style={{ width: `${(100 * n[k]) / l.length}%`, background: COR_ESTADO[k] }} />)}</div>
              <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground"><span>{n.hoje} hoje</span><span>{n.offline} offline</span></div>
            </button>
          );
        })}
      </div>
      {aberta != null && (
        <ul className="mt-3 grid gap-x-6 border-t pt-2 text-sm sm:grid-cols-2 xl:grid-cols-3">
          {daAberta.map((m) => (
            <li key={m.serial} className="flex items-center justify-between gap-3 border-b py-1.5">
              <span className="min-w-0 truncate"><i className="mr-2 inline-block size-2 rounded-full" style={{ background: COR_ESTADO[m.estado] }} title={NOME_ESTADO[m.estado]} /><b>{m.maquina}</b> <span className="text-xs text-muted-foreground">{tipoMaquina(m.tipoJd)}{ehTerceira(m) ? " · terceiro" : ""}</span></span>
              <span className="shrink-0 text-xs text-muted-foreground">{haQuanto(m.lidoEm)}</span>
            </li>
          ))}
          {!daAberta.length && <li className="py-2 text-muted-foreground">Nenhuma máquina com leitura nos últimos 30 dias.</li>}
        </ul>
      )}
    </Painel>
  );
}
