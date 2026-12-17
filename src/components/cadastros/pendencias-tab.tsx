import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { atualizarPendencias, conferirPendencia, ORDEM_PEND, TITULO_PEND, usePendencias, type Pendencia } from "@/lib/pendencias";
import { listVariedadesRows, salvarProduto, salvarVariedade, salvarVariedadeDepara } from "@/lib/cadastros";
import { definirMaquinaFazenda } from "@/lib/maquina";
import { cadastrarOperadorDoJd, listOperadores, salvarOperadorDepara } from "@/lib/operadores";
import { listFazendas } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";

const CULT: Record<string, string> = { SOYBEANS: "Soja", CORN: "Milho", COTTON: "Algodão", RICE: "Arroz" };
const dmy = (d: string) => (d ? new Date(d).toLocaleDateString("pt-BR", { timeZone: "America/Cuiaba" }) : "");

/** Itens novos que chegaram da John Deere e ainda não foram parametrizados. Resolver aqui some da lista e dos relatórios incompletos. */
export function PendenciasTab() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const podeEditar = user?.role === "admin" || user?.role === "editor";
  const q = usePendencias();
  const vars = useQuery({ queryKey: ["variedades-rows"], queryFn: listVariedadesRows });
  const faz = useQuery({ queryKey: ["fazendas-codigo"], queryFn: listFazendas });
  const opsQ = useQuery({ queryKey: ["operadores-rows"], queryFn: listOperadores, retry: false });
  const lista = q.data ?? [];

  const depois = async () => {
    try { await atualizarPendencias(); } catch { /* o agendamento atualiza em até 10 min */ }
    void qc.invalidateQueries({ queryKey: ["pendencias"] });
    void qc.invalidateQueries({ queryKey: ["variedades-rows"] });
    void qc.invalidateQueries({ queryKey: ["variedades"] });
    void qc.invalidateQueries({ queryKey: ["nomes-maquina"] });
    void qc.invalidateQueries({ queryKey: ["maquinas"] });
    void qc.invalidateQueries({ queryKey: ["plantio-talhoes"] });
  };
  const acao = useMutation({ mutationFn: (f: () => Promise<void>) => f(), onSuccess: depois });
  const atualizar = useMutation({ mutationFn: atualizarPendencias, onSuccess: () => void qc.invalidateQueries({ queryKey: ["pendencias"] }) });
  const ignora = (p: Pendencia) => acao.mutate(() => conferirPendencia(p.tipo, p.chave));

  if (q.error) return <p className="text-sm text-red-600">Pendências indisponíveis: {(q.error as Error).message}. Rode o SQL <b>pendencias_v1</b> no Supabase.</p>;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <p className="flex-1 text-muted-foreground">
          O Hub confere a John Deere a cada poucos minutos (catálogo de variedades e produtos a cada 6 h). O que aparece aqui chegou da máquina ou do Operations Center e ainda não tem cadastro no Hub.
        </p>
        <button onClick={() => atualizar.mutate()} disabled={atualizar.isPending} className="rounded border px-3 py-1">{atualizar.isPending ? "Conferindo…" : "Conferir agora"}</button>
      </div>
      {acao.error && <p className="text-sm text-red-600">Erro: {(acao.error as Error).message}</p>}
      {q.isLoading && <p className="text-sm">Carregando…</p>}
      {!q.isLoading && lista.length === 0 && <div className="rounded-lg border p-4 text-sm" style={{ background: "#EEF5DC" }}>Tudo parametrizado. Nenhuma pendência no momento.</div>}

      {ORDEM_PEND.map((tipo) => {
        const itens = lista.filter((p) => p.tipo === tipo);
        if (!itens.length) return null;
        return (
          <section key={tipo} className="space-y-2">
            <h3 className="font-semibold" style={{ color: "#3E5923" }}>{TITULO_PEND[tipo].titulo} <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs text-foreground">{itens.length}</span></h3>
            <div className="divide-y rounded-lg border">
              {itens.map((p) => (
                <div key={`${p.tipo}|${p.chave}`} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                  <div className="min-w-0 flex-1 basis-60">
                    <b>{p.nome}</b>{p.cultura && <span className="ml-2 text-xs text-muted-foreground">{CULT[p.cultura] ?? p.cultura}</span>}
                    <div className="text-xs text-muted-foreground">{p.detalhe}{p.primeiroVisto && ` · visto em ${dmy(p.primeiroVisto)}`}</div>
                  </div>
                  {podeEditar && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Acoes p={p} vars={(vars.data ?? []).filter((v) => v.ativo && v.cultura === p.cultura)} fazendas={faz.data ?? []} operadores={(opsQ.data ?? []).filter((o) => o.ativo)} busy={acao.isPending} run={(f) => acao.mutate(f)} />
                      <button disabled={acao.isPending} onClick={() => ignora(p)} className="rounded border px-2 py-1 text-xs text-muted-foreground" title="Tira da lista sem cadastrar">{tipo === "TALHAO" ? "Conferido" : "Ignorar"}</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Acoes({ p, vars, fazendas, operadores, busy, run }: { p: Pendencia; vars: { id: string; nome: string }[]; fazendas: { id: string; sigla: string; nome: string }[]; operadores: { id: number; nome: string }[]; busy: boolean; run: (f: () => Promise<void>) => void }) {
  const [sel, setSel] = useState("");
  const [tipoProd, setTipoProd] = useState(/defensivo/i.test(p.detalhe) ? "LIQUIDO" : "SOLIDO");
  const nomeJd = p.tipo === "VARIEDADE_USO" ? p.nome : p.nome;
  const btn = "rounded px-2 py-1 text-xs";
  const verde = { background: "#3E5923", color: "#F1F0E7" };

  if (p.tipo === "VARIEDADE_USO" || p.tipo === "VARIEDADE_NOVA") {
    return (
      <>
        <select value={sel} onChange={(e) => setSel(e.target.value)} className="max-w-48 rounded border px-2 py-1 text-xs">
          <option value="">É a mesma que…</option>
          {vars.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
        </select>
        <button disabled={!sel || busy} onClick={() => run(() => salvarVariedadeDepara(nomeJd, Number(sel)))} className={btn} style={{ ...verde, opacity: sel ? 1 : 0.5 }}>Associar</button>
        <button disabled={busy || !p.cultura} onClick={() => run(() => salvarVariedade("", p.nome, p.cultura, null, null, true))} className={`${btn} border`}>Cadastrar nova</button>
      </>
    );
  }
  if (p.tipo === "PRODUTO_NOVO") {
    return (
      <>
        <select value={tipoProd} onChange={(e) => setTipoProd(e.target.value)} className="rounded border px-2 py-1 text-xs">
          <option value="SOLIDO">Sólido</option><option value="LIQUIDO">Líquido</option><option value="SEMENTE">Semente</option><option value="OUTRO">Outro</option>
        </select>
        <button disabled={busy} onClick={() => run(() => salvarProduto("", p.nome, tipoProd, true))} className={btn} style={verde}>Cadastrar produto</button>
      </>
    );
  }
  if (p.tipo === "OPERADOR_NOVO") {
    return (
      <>
        <select value={sel} onChange={(e) => setSel(e.target.value)} className="max-w-48 rounded border px-2 py-1 text-xs">
          <option value="">É o mesmo que…</option>
          {operadores.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
        </select>
        <button disabled={!sel || busy} onClick={() => run(() => salvarOperadorDepara(p.chave, Number(sel)))} className={btn} style={{ ...verde, opacity: sel ? 1 : 0.5 }}>Associar</button>
        <button disabled={busy} onClick={() => run(() => cadastrarOperadorDoJd(p.chave))} className={`${btn} border`}>Cadastrar novo</button>
      </>
    );
  }
  if (p.tipo === "MAQUINA") {
    return (
      <>
        <select value={sel} onChange={(e) => setSel(e.target.value)} className="rounded border px-2 py-1 text-xs">
          <option value="">Fazenda…</option>
          {fazendas.map((f) => <option key={f.id} value={f.sigla}>{f.sigla} · {f.nome}</option>)}
        </select>
        <button disabled={!sel || busy} onClick={() => run(() => definirMaquinaFazenda(p.chave, sel))} className={btn} style={{ ...verde, opacity: sel ? 1 : 0.5 }}>Definir fazenda</button>
      </>
    );
  }
  return <Link to="/cadastros" search={{ tab: "talhoes", q: p.nome.split(" ").slice(-2).join(" ") }} className={`${btn} border`}>Abrir talhão</Link>;
}
