import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Painel } from "@/components/gms/kit";
import { FAZENDAS } from "@/lib/filtros";
import { QK_PARCEIROS, listParceiros } from "@/lib/terceiras";
import { useAvisosSistema, useFrescor } from "@/lib/uso";
import { ChipConexao, ChipFonte, dataHora, haTempo } from "./pecas";

const erro = (oque: string, e: unknown) => <p className="text-sm text-destructive">Não foi possível ler {oque}: {(e as Error).message}.</p>;
const carregando = <p className="text-sm text-muted-foreground">Carregando…</p>;

/** De quando é o último dado de cada fonte da John Deere. */
export function DadosJohnDeere() {
  const q = useFrescor();
  return (
    <Painel titulo="Dados da John Deere">
      {q.isLoading ? carregando : q.error ? erro("as fontes", q.error) : (
        <ul className="divide-y">
          {(q.data ?? []).map((f) => (
            <li key={f.fonte} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto]">
              <div className="min-w-0"><div className="text-sm font-medium">{f.nome}</div><div className="text-xs text-muted-foreground">{f.detalhe}</div></div>
              <div className="col-start-1 row-start-2 text-xs text-muted-foreground sm:col-start-2 sm:row-start-1 sm:text-sm sm:text-foreground">{f.ultimo ? <>{dataHora(f.ultimo)} <span className="text-muted-foreground">· {haTempo(f.ultimo)}</span></> : "sem registro"}</div>
              <div className="col-start-2 row-span-2 row-start-1 justify-self-end sm:col-start-3 sm:row-span-1"><ChipFonte situacao={f.situacao} /></div>
            </li>
          ))}
        </ul>
      )}
    </Painel>
  );
}

const nomeFaz = (c: string) => FAZENDAS.find((x) => x.codigo === c)?.nome ?? c;

export function ConexoesParceiros() {
  const q = useQuery({ queryKey: QK_PARCEIROS, queryFn: listParceiros, staleTime: 10 * 60_000, retry: false });
  const lista = (q.data ?? []).filter((p) => p.codigo !== "outros");
  return (
    <Painel titulo="Parceiros de colheita" acoes={<Link to="/cadastros" search={{ tab: "parceiros" }} className="inline-flex min-h-10 items-center text-xs text-secondary underline md:min-h-0">Abrir cadastro</Link>}>
      {q.isLoading ? carregando : q.error ? erro("os parceiros", q.error) : lista.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum parceiro cadastrado.</p> : (
        <ul className="divide-y">
          {lista.map((p) => (
            <li key={p.codigo} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
              <div className="min-w-0"><div className="truncate text-sm font-medium">{p.nome}</div>
                <div className="text-xs text-muted-foreground">{p.fazendas.length ? p.fazendas.map(nomeFaz).join(", ") : "sem fazenda definida"} · {p.maquinas} máquinas, {p.emUso} na GMS agora</div></div>
              <ChipConexao conexao={p.conexao} />
            </li>
          ))}
        </ul>
      )}
    </Painel>
  );
}

export function HistoricoAvisos() {
  const q = useAvisosSistema();
  const lista = q.data ?? [];
  return (
    <Painel titulo="Histórico de avisos">
      {q.isLoading ? carregando : q.error ? erro("os avisos", q.error) : lista.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="size-4 text-[#5DB534]" />Nenhum aviso nos últimos 30 dias.</p>
      ) : (
        <ul className="divide-y">
          {lista.map((a) => {
            const aberto = !a.resolvidoEm;
            const cor = !aberto ? "#5DB534" : a.nivel === "CRITICO" ? "#C23B22" : "#B07A1E";
            return (
              <li key={a.id} className="flex gap-3 py-2.5 first:pt-0 last:pb-0">
                {aberto ? <AlertTriangle className="mt-0.5 size-4 shrink-0" style={{ color: cor }} /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0" style={{ color: cor }} />}
                <div className="min-w-0"><p className={aberto ? "text-sm font-medium" : "text-sm text-muted-foreground"}>{a.mensagem}</p>
                  <p className="text-xs text-muted-foreground">{aberto ? `Aberto desde ${dataHora(a.criadoEm)}` : `De ${dataHora(a.criadoEm)} a ${dataHora(a.resolvidoEm)} · resolvido`}</p></div>
              </li>
            );
          })}
        </ul>
      )}
    </Painel>
  );
}
